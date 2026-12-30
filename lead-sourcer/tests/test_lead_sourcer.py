"""
Offline tests for the FX lead sourcer. Every Companies House call, bulk
download and document fetch is faked, so these run anywhere:

    python3 -m unittest discover -s tests
"""

import base64
import csv
from collections import Counter
import importlib.util
import io
import json
import os
import random
import re
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
import zipfile
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from http.server import HTTPServer
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import main  # noqa: E402
import server  # noqa: E402
from sourcer import accounts, banks, bulk, companies_house, confirm, currency, excel, fx_notes, group, filings, hmrc, hooks, incumbent, matching, people, profiles, qualify, register_cache, registries, roles, news, pdf, signals, timing, triggers, website  # noqa: E402

# api/ is a Vercel functions folder, not a package — load run.py by path.
_spec = importlib.util.spec_from_file_location("api_run", os.path.join(ROOT, "api", "run.py"))
api_run = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(api_run)

NICHES = {"niches": [
    {"id": "generic-wholesalers", "name": "Generic Wholesalers", "sic_codes": ["46900"],
     "currency_pairs": ["USD/GBP"], "exposure_reason": "Generic wholesale.", "call_angle": "Generic angle."},
    {"id": "european-wine-importers", "name": "European Wine Importers", "sic_codes": ["46342", "46900"],
     "currency_pairs": ["EUR/GBP"], "exposure_reason": "Buys wine from EU producers in EUR.",
     "call_angle": "Your EUR invoices cost more in sterling."},
    {"id": "craft-beer-importers", "name": "Craft Beer Importers", "sic_codes": ["46341"],
     "currency_pairs": ["EUR/GBP"], "exposure_reason": "Buys beer in EUR.", "call_angle": "Beer angle."},
]}

# --- Bulk file fixture: the real BasicCompanyData header, stray spaces and all. ---

BULK_HEADER = (
    "CompanyName, CompanyNumber,RegAddress.CareOf,RegAddress.POBox,RegAddress.AddressLine1, RegAddress.AddressLine2,"
    "RegAddress.PostTown,RegAddress.County,RegAddress.Country,RegAddress.PostCode,CompanyCategory,CompanyStatus,"
    "CountryOfOrigin,DissolutionDate,IncorporationDate,Accounts.AccountRefDay,Accounts.AccountRefMonth,"
    "Accounts.NextDueDate,Accounts.LastMadeUpDate,Accounts.AccountCategory,Returns.NextDueDate,Returns.LastMadeUpDate,"
    "Mortgages.NumMortCharges,Mortgages.NumMortOutstanding,Mortgages.NumMortPartSatisfied,Mortgages.NumMortSatisfied,"
    "SICCode.SicText_1,SICCode.SicText_2,SICCode.SicText_3,SICCode.SicText_4,LimitedPartnerships.NumGenPartners,"
    "LimitedPartnerships.NumLimPartners,URI,PreviousName_1.CONDATE, PreviousName_1.CompanyName,"
    "ConfStmtNextDueDate, ConfStmtLastMadeUpDate"
).split(",")

SIC_TEXT = {
    "46342": "46342 - Wholesale of wine, beer, spirits and other alcoholic beverages",
    "46341": "46341 - Wholesale of fruit and vegetable juices, mineral water and soft drinks",
    "46900": "46900 - Non-specialised wholesale trade",
    "62010": "62010 - Computer programming activities",
    "10890": "10890 - Manufacture of other food products n.e.c.",
}


def _bulk_row(number, name, sics, category, status="Active", company_type="Private Limited Company", postcode="BS1 1AA",
             incorporated="15/03/2004"):
    row = dict.fromkeys(h.strip() for h in BULK_HEADER)
    row = {k: "" for k in row}
    row.update({
        "CompanyName": name, "CompanyNumber": number, "RegAddress.AddressLine1": "1 Dock Road",
        "RegAddress.PostTown": "BRISTOL", "RegAddress.PostCode": postcode, "CompanyCategory": company_type,
        "CompanyStatus": status, "CountryOfOrigin": "United Kingdom", "IncorporationDate": incorporated,
        "Accounts.LastMadeUpDate": "31/12/2024", "Accounts.AccountCategory": category,
    })
    for i, sic in enumerate(sics, start=1):
        row[f"SICCode.SicText_{i}"] = SIC_TEXT[sic]
    return [row[h.strip()] for h in BULK_HEADER]


BULK_ROWS = [
    _bulk_row("01", "WINE CO LIMITED", ["46342", "46900"], "MEDIUM"),
    _bulk_row("02", "BIG WINE GROUP LIMITED", ["46342"], "GROUP"),
    _bulk_row("03", "TINY WINES LIMITED", ["46342"], "MICRO ENTITY"),
    _bulk_row("04", "BEER IMPORTS LIMITED", ["46341"], "FULL"),
    _bulk_row("05", "PLAIN WHOLESALE LIMITED", ["46900"], "MEDIUM"),
    _bulk_row("06", "SUB WINES LIMITED", ["46342"], "AUDIT EXEMPTION SUBSIDIARY"),
    _bulk_row("07", "DEAD WINES LIMITED", ["46342"], "MEDIUM", status="Dissolved"),
    _bulk_row("08", "WINE TRADE ASSOCIATION", ["46342"], "FULL",
              company_type="PRI/LTD BY GUAR/NSC (Private, limited by guarantee, no share capital)"),
    _bulk_row("09", "SOFTWARE LIMITED", ["62010"], "FULL"),
    _bulk_row("10", "STRIKE OFF WINES LIMITED", ["46342"], "MEDIUM", status="Active - Proposal to Strike off"),
    _bulk_row("11", "SMALL WINES LIMITED", ["46342"], "SMALL"),
    # Outside the niche SIC codes and small-accounts: only in via HMRC customs records.
    _bulk_row("12", "PATEL FINE FOODS LIMITED", ["10890"], "TOTAL EXEMPTION FULL", postcode="LE4 5AB", incorporated="01/06/1989"),
    _bulk_row("13", "ONE OFF TRADING LIMITED", ["10890"], "SMALL", postcode="LE4 9ZZ"),
]


def write_bulk_zip(directory, rows=BULK_ROWS, header=BULK_HEADER):
    path = os.path.join(directory, "BasicCompanyDataAsOneFile-2026-10-01.zip")
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(header)
    writer.writerows(rows)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("BasicCompanyDataAsOneFile-2026-10-01.csv", buf.getvalue())
    return path


# --- iXBRL fixture: current + prior year, a regional breakdown, figures in £000. ---

def ixbrl(current="23,412", prior="19,870", scale="3", fmt="ixt2:numdotdecimal", measure="iso4217:GBP",
          concept="core:TurnoverRevenue"):
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:ix="http://www.xbrl.org/2013/inlineXBRL"
      xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:xbrldi="http://xbrl.org/2006/xbrldi">
<head><title>Annual accounts</title></head><body>
<div style="display:none"><ix:header><ix:resources>
 <xbrli:context id="FY2024"><xbrli:entity><xbrli:identifier scheme="http://www.companieshouse.gov.uk/">01</xbrli:identifier></xbrli:entity>
  <xbrli:period><xbrli:startDate>2024-01-01</xbrli:startDate><xbrli:endDate>2024-12-31</xbrli:endDate></xbrli:period></xbrli:context>
 <xbrli:context id="FY2023"><xbrli:entity><xbrli:identifier scheme="http://www.companieshouse.gov.uk/">01</xbrli:identifier></xbrli:entity>
  <xbrli:period><xbrli:startDate>2023-01-01</xbrli:startDate><xbrli:endDate>2023-12-31</xbrli:endDate></xbrli:period></xbrli:context>
 <xbrli:context id="FY2024-EU"><xbrli:entity><xbrli:identifier scheme="http://www.companieshouse.gov.uk/">01</xbrli:identifier>
  <xbrli:segment><xbrldi:explicitMember dimension="core:GeographicalAreasDimension">core:Europe</xbrldi:explicitMember></xbrli:segment></xbrli:entity>
  <xbrli:period><xbrli:startDate>2024-01-01</xbrli:startDate><xbrli:endDate>2024-12-31</xbrli:endDate></xbrli:period></xbrli:context>
 <xbrli:context id="BS2024"><xbrli:entity><xbrli:identifier scheme="http://www.companieshouse.gov.uk/">01</xbrli:identifier></xbrli:entity>
  <xbrli:period><xbrli:instant>2024-12-31</xbrli:instant></xbrli:period></xbrli:context>
 <xbrli:unit id="CUR"><xbrli:measure>{measure}</xbrli:measure></xbrli:unit>
 <xbrli:unit id="shares"><xbrli:measure>xbrli:shares</xbrli:measure></xbrli:unit>
</ix:resources></ix:header></div>
<table>
 <tr><td>Turnover</td>
  <td><ix:nonFraction name="{concept}" contextRef="FY2024" unitRef="CUR" decimals="-3" scale="{scale}" format="{fmt}"><span>{current}</span></ix:nonFraction></td>
  <td><ix:nonFraction name="{concept}" contextRef="FY2023" unitRef="CUR" decimals="-3" scale="{scale}" format="{fmt}">{prior}</ix:nonFraction></td></tr>
 <tr><td>of which Europe</td>
  <td><ix:nonFraction name="{concept}" contextRef="FY2024-EU" unitRef="CUR" scale="{scale}" format="{fmt}">9,001</ix:nonFraction></td></tr>
 <tr><td>Bankers</td><td>Barclays Bank PLC, 1 Churchill Place, London</td></tr>
 <tr><td>Auditors</td><td>Haysmacintyre LLP, 10 Queen Street Place</td></tr>
 <tr><td>FX loss</td>
  <td><ix:nonFraction name="core:GainLossDueToForeignExchangeDifferencesRecognisedInProfitOrLoss" contextRef="FY2024" unitRef="CUR" scale="{scale}" sign="-" format="{fmt}">420</ix:nonFraction></td>
  <td><ix:nonFraction name="core:GainLossDueToForeignExchangeDifferencesRecognisedInProfitOrLoss" contextRef="FY2023" unitRef="CUR" scale="{scale}" sign="-" format="{fmt}">90</ix:nonFraction></td></tr>
 <tr><td>Cash</td><td><ix:nonFraction name="core:CashBankOnHand" contextRef="BS2024" unitRef="CUR" scale="{scale}" format="{fmt}">3,100</ix:nonFraction></td></tr>
 <tr><td>Cost of sales</td>
  <td>(<ix:nonFraction name="core:CostSales" contextRef="FY2024" unitRef="CUR" scale="{scale}" sign="-" format="{fmt}">17,000</ix:nonFraction>)</td></tr>
</table></body></html>""".encode()


def _filing(document_id, paper=False):
    return {"type": "AA", "date": "2025-09-01", "paper_filed": paper,
            "links": {"document_metadata": f"https://frontend-doc-api.company-information.service.gov.uk/document/{document_id}"}}


FILINGS = {
    "01": [{"type": "AA01", "links": {}}, _filing("doc01")],   # change of accounting date first, then the accounts
    "02": [_filing("doc02")],
    "04": [_filing("doc04", paper=True)],
    "05": [_filing("doc05")],
    "06": [_filing("doc06")],
}
DOCUMENTS = {
    "doc01": ixbrl(current="23,412", scale="3"),       # £23.4m — confirmed
    "doc02": ixbrl(current="8,000", scale="3"),        # £8.0m — under the minimum
    "doc05": None,                                     # PDF-only filing
    "doc06": ixbrl(current="12,000,000", prior="11,000,000", scale="0"),
}
# Text of company 05's PDF-only accounts, as pdftotext -layout gives it.
PDF_TEXT_05 = """Profit and loss account for the year ended 31 December 2024
                                   Note      2024        2023
                                             £'000       £'000
Turnover                             3     31,500      28,000
Cost of sales                               (24,000)    (21,000)
\fBankers  HSBC UK Bank plc
The company is exposed to foreign currency risk on purchases from suppliers."""
PDFS = {"doc05": b"%PDF-1.4 doc05"}


def make_pdf(lines):
    """A minimal one-page PDF with `lines` of text (Helvetica), built by hand."""
    stream = "BT /F1 11 Tf 50 760 Td 14 TL " + " ".join(
        "(" + l.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") + ") '" for l in lines) + " ET"
    objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
               "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
               "/Resources << /Font << /F1 5 0 R >> >> >>",
               f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream",
               "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, offsets = "%PDF-1.4\n", []
    for i, body in enumerate(objects, 1):
        offsets.append(len(out.encode("latin-1")))
        out += f"{i} 0 obj\n{body}\nendobj\n"
    xref = len(out.encode("latin-1"))
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n" + "".join(f"{o:010d} 00000 n \n" for o in offsets)
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n"
    return out.encode("latin-1")


OFFICERS = {
    "01": [
        {"name": "JONES, Bob", "officer_role": "director", "occupation": "Managing Director", "appointed_on": "2010-01-01"},
        {"name": "SMITH, Jane", "officer_role": "director", "occupation": "Finance Director", "appointed_on": "2020-05-01"},
        {"name": "GONE, Old", "officer_role": "director", "occupation": "Chief Financial Officer",
         "appointed_on": "2005-01-01", "resigned_on": "2019-01-01"},
        {"name": "HOLDCO LIMITED", "officer_role": "corporate-director", "appointed_on": "2000-01-01"},
    ],
    "02": [{"name": "BIG, Boss", "officer_role": "director", "occupation": "Director", "appointed_on": "2001-01-01"}],
    "04": [
        {"name": "NEW, Newer", "officer_role": "director", "occupation": "Company Director", "appointed_on": "2015-01-01"},
        {"name": "FOUNDING, Fran", "officer_role": "director", "occupation": "Company Director", "appointed_on": "2003-01-01"},
        {"name": "SEC, Sally", "officer_role": "secretary", "appointed_on": "2012-01-01"},
    ],
    "05": [],
    "06": [
        {"name": "COUNT, Cara", "officer_role": "director", "occupation": "Chartered Accountant", "appointed_on": "2012-01-01"},
        {"name": "LEAD, Lou", "officer_role": "director", "occupation": "Managing Director", "appointed_on": "2011-01-01"},
    ],
}


OFFICERS["12"] = [
    {"name": "PATEL, Ramesh", "officer_role": "director", "appointed_on": "1989-06-01",
     "date_of_birth": {"year": 1956, "month": 3}, "nationality": "British", "country_of_residence": "England"},
    {"name": "PATEL, Anjali", "officer_role": "director", "appointed_on": "2015-01-01",
     "date_of_birth": {"year": 1988, "month": 7}, "nationality": "British", "country_of_residence": "England"},
]
OWNERS = {
    "12": [{"kind": "individual-person-with-significant-control", "name": "Mr Ramesh Patel", "country_of_residence": "England"}],
    "01": [{"kind": "corporate-entity-person-with-significant-control", "name": "VINI HOLDING SPA",
            "notified_on": "2026-02-10", "identification": {"country_registered": "Italy", "registration_number": "IT998"}},
           {"kind": "individual-person-with-significant-control", "name": "Mr Old Owner",
            "notified_on": "2016-04-06", "ceased_on": "2026-02-10"}],
    "02": [{"kind": "corporate-entity-person-with-significant-control", "name": "WINE CO LIMITED",
            "notified_on": "2016-04-06", "identification": {"country_registered": "England", "registration_number": "01"}}],
}
CHARGES = {
    "12": [{"status": "outstanding", "created_on": "2022-04-02", "persons_entitled": [{"name": "HSBC UK Bank PLC"}]}],
    "01": [{"status": "fully-satisfied", "created_on": "2015-01-01", "satisfied_on": "2026-03-01",
            "persons_entitled": [{"name": "Lloyds Bank PLC"}]}],
}


class FakeCompaniesHouse:
    """Stands in for companies_house._get, routing by URL; records every call."""

    def __init__(self, search=None, profiles=None):
        self.calls = []
        self.search = search or {}
        self.profiles = profiles or {}

    def __call__(self, url, params, api_key, retries=3):
        self.calls.append(url)
        if url == companies_house.CH_SEARCH:
            items = self.search.get(params["sic_codes"], [])
            start = params["start_index"]
            return {"items": items[start:start + params["size"]], "hits": len(items)}
        parts = url.rstrip("/").split("/")
        if parts[-1] == "filing-history":
            return {"items": FILINGS.get(parts[-2], [])}
        if parts[-1] == "officers":
            return {"items": OFFICERS.get(parts[-2], [])}
        if parts[-1] == "persons-with-significant-control":
            return {"items": OWNERS.get(parts[-2], [])}
        if parts[-1] == "charges":
            return {"items": CHARGES.get(parts[-2], [])}
        return self.profiles.get(parts[-1])

    def count(self, suffix):
        return sum(url.endswith(suffix) for url in self.calls)


SITES = {
    "https://www.plainwholesale.co.uk/": (
        "https://www.plainwholesale.co.uk/",
        '<html><body><a href="/about-us/our-team">Our team</a><a href="https://linkedin.com/company/x">LinkedIn</a>'
        '<a href="/contact">Contact</a><footer>Plain Wholesale Limited, registered in England</footer></body></html>'),
    "https://www.plainwholesale.co.uk/about-us/our-team": (
        "https://www.plainwholesale.co.uk/about-us/our-team",
        "<h3>Mark Lee</h3><p>Financial Controller</p><h3>Pat Kim</h3><p>Sales Director</p>"),
    "https://www.plainwholesale.co.uk/contact": (
        "https://www.plainwholesale.co.uk/contact",
        "<p>info@plainwholesale.co.uk | mark.lee@plainwholesale.co.uk | sales@gmail.com</p>"),
}


NEWS_FEEDS = {
    news.feed_url("BEER IMPORTS LIMITED"): """<rss><channel>
<item><title>Beer Imports appoints Nina Patel as finance director - Insider Media</title>
<pubDate>Tue, 03 Mar 2026 09:00:00 GMT</pubDate><source>Insider Media</source></item>
<item><title>Other Brewing names Bob Ray CFO</title><pubDate>Tue, 03 Mar 2026 09:00:00 GMT</pubDate></item>
</channel></rss>""",
}


REGISTRY_FILES = {
    registries.GPG_URL.format(year=2026): (
        "EmployerName,CompanyNumber,ResponsiblePerson,DateSubmitted\n"
        "WINE CO LIMITED,00000001,Mrs Jane Smith (Finance Director),2026/03/30 10:00:00\n"
        "OTHER LIMITED,09999999,Pat Other (HR Director),2026/03/30 10:00:00\n"),
    registries.MSS_URL.format(year=2026): (
        "OrganisationName,CompanyNumber,ApprovingPerson,DateApproved\n"
        "BEER IMPORTS LIMITED,04,Sally Sec (HR Director),2026-06-01\n"),
}


class PipelineTestCase(unittest.TestCase):
    def setUp(self):
        self.fake = FakeCompaniesHouse()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.bulk_path = write_bulk_zip(self.tmp.name)
        self.niches_path = os.path.join(self.tmp.name, "niches.json")
        with open(self.niches_path, "w", encoding="utf-8") as f:
            json.dump(NICHES, f)
        for patcher in (
            mock.patch.object(companies_house, "_get", self.fake),
            mock.patch.object(companies_house, "_throttle", lambda: None),
            mock.patch.object(accounts, "fetch_ixbrl", lambda doc_id, key: DOCUMENTS.get(doc_id)),
            mock.patch.object(website, "fetch", SITES.get),   # never the real internet
            mock.patch.object(accounts, "fetch_pdf", lambda doc_id, key: PDFS.get(doc_id)),
            mock.patch.object(pdf, "available", lambda: True),
            mock.patch.object(pdf, "to_text", lambda data: (PDF_TEXT_05, "pdf") if data == PDFS["doc05"] else ("", "")),
            mock.patch.object(website, "PAUSE_SECONDS", 0),
            mock.patch.object(news, "fetch", NEWS_FEEDS.get),
            mock.patch.object(registries, "fetch", REGISTRY_FILES.get),
            mock.patch.object(profiles, "CACHE_DIR", os.path.join(self.tmp.name, "search")),   # never the real cache
            mock.patch.dict(os.environ, {"COMPANIES_HOUSE_API_KEY": "test-key"}),
            mock.patch("sys.stdout"),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def run_bulk(self, **kwargs):
        kwargs.setdefault("hmrc_files", [])  # no customs evidence unless a test supplies it
        kwargs.setdefault("stats_files", [])
        kwargs.setdefault("min_turnover", 2_000_000)  # the fixtures are small companies
        kwargs.setdefault("today", date(2026, 10, 19))
        return main.run_pipeline(niches_path=self.niches_path, bulk_file=self.bulk_path, **kwargs)


class TestEndToEnd(PipelineTestCase):
    """
    The finder workflow's whole chain on the fixtures: main.py's list -> its CSV -> tools/confirm_contacts.py ->
    tools/to_accounts_json.py, the file uploaded to the Accounts page. Each step's own tests passed when the chain
    broke (a row with a column the CSV writer refused): this one runs them as the workflow does.
    """

    def test_finder_list_to_accounts_page_file(self):
        tools = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools")
        out = self.tmp.name
        # one pick contradicted (as a registry or search would): the finder moves it to the clues — the path that
        # once added a column the CSV writer refused
        real = people.corroborate

        def contradicted(contact, *args, **kwargs):
            proof = real(contact, *args, **kwargs)
            if contact and contact["name"] == "Jane Smith":
                return {**proof, "confidence": people.GUESS, "evidence": proof["evidence"] + ["but a filing lists them as HR Director"]}
            return proof

        with mock.patch.object(people, "corroborate", contradicted):
            rows = self.run_bulk(news_check=False)        # also a secretary-only company: a research clue
        self.assertTrue(any(r["finance_contact_clues"].startswith("Jane Smith (Finance Director) — not confirmed") for r in rows))
        self.assertTrue(any(r["finance_contact_clues"].startswith("Sally Sec") for r in rows))
        found_csv = os.path.join(out, "fx_companies.csv")
        main.write_output(rows, found_csv)
        # the two tools as the workflow runs them: separate processes, no search key (no searches), own cache dir
        env = {k: v for k, v in os.environ.items() if not k.endswith("_API_KEY")}
        env["HOME"] = out
        run = lambda *args: subprocess.run([sys.executable, *args], cwd=os.path.dirname(tools), env=env,
                                           capture_output=True, text=True, timeout=120)
        done = run(os.path.join(tools, "confirm_contacts.py"), found_csv, "--output", os.path.join(out, "fx.xlsx"),
                   "--csv-out", os.path.join(out, "confirmed.csv"))
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])
        done = run(os.path.join(tools, "to_accounts_json.py"), os.path.join(out, "confirmed.csv"),
                   "--output", os.path.join(out, "accounts.json"))
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])
        with open(os.path.join(out, "accounts.json"), encoding="utf-8") as f:
            page = json.load(f)
        checked = [r for r in rows if r["untapped_reasons"] != "not checked"]
        self.assertEqual(page["count"], len(checked))
        by_number = {r["company_number"]: r for r in page["rows"]}       # numbers padded to 8, as on the register
        self.assertEqual(by_number["00000004"]["finance_contact_clues"], "Sally Sec — company secretary")
        self.assertNotIn("finance_contact", by_number["00000004"])         # nobody presented on a guess
        self.assertIn("turnover_source", by_number["00000005"])            # turnover with where it came from
        self.assertEqual([r["rank"] for r in page["rows"]], list(range(1, len(page["rows"]) + 1)))

        # the search step's re-grading, in-process with a fake search, then the strict CSV writer
        confirmed, _ = confirm.confirm_rows([dict(r) for r in rows], fetcher=lambda q, k: [], pause=0, key="k")
        strict = os.path.join(out, "strict.csv")
        with open(strict, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=confirm.fields_with_confirmation(main.CSV_FIELDS))
            writer.writeheader()
            writer.writerows(people.weak_contact_to_clue(r) for r in confirmed)


class TestLookupCache(PipelineTestCase):
    def test_websites_and_news_reused_for_a_week(self):
        fetched, headlines = [], []
        with mock.patch.object(register_cache, "CACHE_DIR", os.path.join(self.tmp.name, "register")), \
                mock.patch.object(register_cache, "CACHE_DAYS", 7), \
                mock.patch.object(website, "fetch", lambda url: fetched.append(url) or SITES.get(url)), \
                mock.patch.object(news, "fetch", lambda url: headlines.append(url) or NEWS_FEEDS.get(url)):
            first = self.run_bulk()
            sites_read, news_read = len(fetched), len(headlines)
            self.assertGreater(sites_read, 0)
            self.assertGreater(news_read, 0)
            again = self.run_bulk()
            self.assertEqual(again, first)
            self.assertEqual((len(fetched), len(headlines)), (sites_read, news_read))   # nothing fetched again
            # a week on, they're read afresh
            with mock.patch.object(register_cache, "LOOKUP_DAYS", 0.0):
                self.run_bulk()
            self.assertGreater(len(fetched), sites_read)
        found, value = register_cache.load_lookup("website", "01")   # outside the patched cache: nothing
        self.assertEqual((found, value), (False, None))


    def test_no_website_looked_up_again_when_a_new_address_turns_up(self):
        calls = []

        def look_up_many(todo):
            calls.append([item[0] for item in todo])
            return {item[0]: {"website": "", "tried": list(item[2])} for item in todo}
        stale = lambda item, cached: not cached.get("website") and bool(set(item[2]) - set(cached.get("tried", [])))
        with mock.patch.object(register_cache, "CACHE_DIR", os.path.join(self.tmp.name, "register")), \
                mock.patch.object(register_cache, "CACHE_DAYS", 7):
            register_cache.cached_many("website", [("01", "A LTD", [])], look_up_many, stale=stale)
            _, hits = register_cache.cached_many("website", [("01", "A LTD", [])], look_up_many, stale=stale)
            self.assertEqual((calls, hits), ([["01"]], 1))   # nothing new to try: the cached answer stands
            _, hits = register_cache.cached_many("website", [("01", "A LTD", ["https://a.co.uk/"])], look_up_many,
                                                 stale=stale)
            self.assertEqual((calls, hits), ([["01"], ["01"]], 0))   # a new address: looked up again
            _, hits = register_cache.cached_many("website", [("01", "A LTD", ["https://a.co.uk/"])], look_up_many,
                                                 stale=stale)
            self.assertEqual(hits, 1)


class TestSlotsGoToCompaniesStillInTheRunning(PipelineTestCase):
    def test_a_company_known_to_be_out_frees_its_slot(self):
        looked_up = lambda since: sorted({re.search(r"/company/(\w+)", u).group(1)
                                          for u in self.fake.calls[since:] if "/company/" in u})
        with mock.patch.object(register_cache, "CACHE_DIR", os.path.join(self.tmp.name, "register")), \
                mock.patch.object(register_cache, "CACHE_DAYS", 7):
            first = self.run_bulk(news_check=False, max_enrich=2, min_turnover=25_000_000)
            self.assertEqual(looked_up(0), ["01", "05"])        # 01 files £23.4m: under the floor, so dropped
            self.assertNotIn("01", {r["company_number"] for r in first})
            since = len(self.fake.calls)
            self.run_bulk(news_check=False, max_enrich=2, min_turnover=25_000_000)
            # next run: 01 is known to be out (no calls, no slot), 05 comes from the cache, and the freed slot
            # goes to the next candidate in line
            self.assertEqual(looked_up(since), ["02"])
            # a reader upgrade (FACTS_VERSION) doesn't put 01 back in line: it's still out, its slot still free
            since = len(self.fake.calls)
            with mock.patch.object(accounts, "FACTS_VERSION", "a-newer-reader"):
                self.run_bulk(news_check=False, max_enrich=2, min_turnover=25_000_000)
            self.assertNotIn("01", looked_up(since))


class TestFxFilingsFirst(PipelineTestCase):
    def test_the_filings_scans_strongest_finds_are_checked_first(self):
        looked_up = lambda: list(dict.fromkeys(re.search(r"/company/(\w+)", u).group(1)
                                              for u in self.fake.calls if "/company/" in u))
        # 09 (software, outside every niche, no customs record) only comes in through the filings scan — and goes first
        rows = self.run_bulk(news_check=False, max_enrich=2, priority={"09": 80.0})
        self.assertEqual(looked_up()[0], "09")
        self.assertIn("09", looked_up())
        software = next((r for r in rows if r["company_number"] == "09"), None)
        if software:
            self.assertEqual(software["fx_niche"], main.FILINGS_NICHE["name"])

    def test_priority_from_the_filings_list(self):
        path = os.path.join(self.tmp.name, "filings.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"rows": [{"company_number": "01", "filed_fx_score": 65},
                                {"company_number": "02", "filed_fx_score": 20, "moved_up": "Moved up from small accounts (…)"},
                                {"company_number": "03", "filed_fx_score": 30}]}, f)
        self.assertEqual(main.priority_from_filings(path), {"01": 65.0, "02": 45.0})
        with open(path, "w", encoding="utf-8") as f:   # a £100k+ FX loss comes in whatever its score, 20 higher
            json.dump({"rows": [{"company_number": "04", "filed_fx_score": 25, "fx_gain_loss_gbp": "-250000"},
                                {"company_number": "05", "filed_fx_score": 25, "fx_gain_loss_gbp": "-40000"}]}, f)
        self.assertEqual(main.priority_from_filings(path), {"04": 45.0})
        self.assertEqual(main.priority_from_filings(os.path.join(self.tmp.name, "missing.json")), {})

    def test_priority_from_customs_moments(self):
        path = os.path.join(self.tmp.name, "filings.json")
        moments = os.path.join(self.tmp.name, "moments.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"rows": []}, f)
        with open(moments, "w", encoding="utf-8") as f:
            json.dump({"items": [{"company_number": "11", "kind": "new_trader", "tracked": False},
                                 {"company_number": "12", "kind": "new_export", "tracked": False},
                                 {"company_number": "13", "kind": "trade_up", "tracked": False},
                                 {"company_number": "14", "kind": "new_trader", "tracked": True}]}, f)
        with mock.patch.dict(os.environ, {"MOMENTS_FILE": moments}):
            # new to customs: a source few bankers see, ahead of the FX filings scan's finds (FRESH_LIFT)
            self.assertEqual(main.priority_from_filings(path), {"11": 155.0, "12": 150.0})

    def test_priority_from_new_fd_and_pe_moves(self):
        # 30 Dec 2026: a new FD or a PE buyer in the last 60 days goes ahead of everything (MOVE_LIFT), from the alerts
        # and the ownership deals — 232 of the tab's 306 such companies were never checked
        path = os.path.join(self.tmp.name, "filings.json")
        alerts = os.path.join(self.tmp.name, "alerts.json")
        deals = os.path.join(self.tmp.name, "deals.json")
        today = date.today()
        day = lambda n: (today - timedelta(days=n)).isoformat()  # noqa: E731
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"rows": [{"company_number": "40", "filed_fx_score": 90}]}, f)
        with open(alerts, "w", encoding="utf-8") as f:
            json.dump({"items": [{"company_number": "41", "kind": "news_fd", "at": day(3) + "T07:00:00", "title": "In the news: new finance director"},
                                 {"company_number": "42", "kind": "hiring_fd", "at": day(20)},
                                 {"company_number": "43", "kind": "news_fd", "at": day(90)},          # too old
                                 {"company_number": "44", "kind": "accounts_filed", "at": day(1)},     # not a move
                                 {"company_number": "45", "kind": "new_owner", "at": day(2), "title": "New individual with significant control"}]}, f)
        with open(deals, "w", encoding="utf-8") as f:
            json.dump({"items": [{"company_number": "46", "kind": "pe_buyout", "date": day(10)},
                                 {"company_number": "47", "kind": "acquired", "date": day(10)}]}, f)
        with mock.patch.dict(os.environ, {"ALERTS_FILE": alerts, "DEALS_FILE": deals}):
            got = main.priority_from_filings(path)
        lifted = {n for n, s in got.items() if s >= main.MOVE_LIFT}
        self.assertEqual(lifted, {"41", "42", "46"})
        self.assertEqual(got["40"], 90.0)
        self.assertNotIn("43", got)
        self.assertNotIn("45", got)
        self.assertEqual(main.FOUND_VIA["41"]["source"], "move")
        self.assertEqual(main.MOVES, {"41", "42", "46"})

    def test_priority_from_niche_search_and_lookalikes(self):
        # 21 Nov 2026: sized companies found by the Niche search or as lookalikes of good leads, not on the lists yet
        path = os.path.join(self.tmp.name, "filings.json")
        found = os.path.join(self.tmp.name, "search_results.json")
        alike = os.path.join(self.tmp.name, "lookalikes.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"rows": []}, f)
        with open(found, "w", encoding="utf-8") as f:
            json.dump({"results": {"s1": {"text": "marble", "rows": [
                {"company_number": "21", "accounts_category": "full", "tracked": False, "months": 8, "share": 40},
                {"company_number": "22", "accounts_category": "small", "tracked": False},
                {"company_number": "23", "accounts_category": "group", "tracked": True}]}}}, f)
        with open(alike, "w", encoding="utf-8") as f:
            json.dump({"items": [{"company_number": "31", "like_name": "ACME LTD", "shared_n": 3, "tracked": False},
                                 {"company_number": "32", "like_name": "ACME LTD", "tracked": True}]}, f)
        with mock.patch.dict(os.environ, {"NICHE_SEARCH_FILE": found, "LOOKALIKES_FILE": alike}):
            self.assertEqual(main.priority_from_filings(path), {"21": 155.0, "31": 155.0})
        self.assertEqual(main.SEARCH_FOUND["21"]["name"], "Niche search: marble")
        self.assertEqual(main.FOUND_VIA["31"]["source"], "lookalike")
        self.assertIn("ACME LTD", main.SEARCH_FOUND["31"]["name"])

    def test_job_advert_finds_come_before_the_filings_scan(self):
        # 22 Nov 2026: Zac's picks came from sources few bankers see, none from the FX filings scan
        path = os.path.join(self.tmp.name, "filings.json")
        found = os.path.join(self.tmp.name, "discoveries.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"rows": [{"company_number": "41", "filed_fx_score": 95, "fx_gain_loss_gbp": "-400000"},
                                {"company_number": "42", "filed_fx_score": 60}]}, f)
        with open(found, "w", encoding="utf-8") as f:
            json.dump({"rows": [{"company_number": "43", "filed_fx_score": 55, "discovered_by": "Job advert", "source": "job_advert"},
                                {"company_number": "44", "filed_fx_score": 55, "discovered_by": "News", "source": "news"},
                                {"company_number": "42", "filed_fx_score": 50, "discovered_by": "Charge", "source": "charge"}]}, f)
        with mock.patch.dict(os.environ, {"DISCOVERIES_FILE": found}):
            got = main.priority_from_filings(path)
        self.assertEqual(sorted(got, key=lambda n: -got[n]), ["43", "41", "42", "44"])
        self.assertEqual(got["42"], 60.0)   # in two sources: its best

    def test_fx_probably_run_abroad_ranks_lower(self):
        path = os.path.join(self.tmp.name, "filings.json")
        abroad = "Owned by CLOETTA AB (Sweden) — overseas parent"
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"rows": [{"company_number": "01", "filed_fx_score": 80, "owner": abroad},
                                {"company_number": "02", "filed_fx_score": 60, "owner": abroad},
                                {"company_number": "03", "filed_fx_score": 60, "owner": abroad,
                                 "fx_forwards": "to purchase US$5.2m"}]}, f)
        # each owned from abroad is 10 lower (02 still clears the bar at 50); 03 runs its own forwards, so it isn't
        self.assertEqual(main.priority_from_filings(path), {"01": 70.0, "02": 50.0, "03": 60.0})


class TestRegisterCache(PipelineTestCase):
    def test_second_run_reuses_the_lookups(self):
        with mock.patch.object(register_cache, "CACHE_DIR", os.path.join(self.tmp.name, "register")), \
                mock.patch.object(register_cache, "CACHE_DAYS", 7):
            first = self.run_bulk(news_check=False)
            calls = len(self.fake.calls)
            again = self.run_bulk(news_check=False)
            self.assertEqual(again, first)                       # same list, read from the cache
            self.assertTrue(any(u.endswith("/officers") for u in self.fake.calls[:calls]))
            self.assertFalse(any(u.endswith(("/officers", "/filing-history", "/charges"))
                                 for u in self.fake.calls[calls:]))
            # newer accounts in the bulk file: that company is looked up again
            self.assertIsNone(register_cache.load("01", "2099-12-31"))
            self.assertIsNotNone(register_cache.load("01", "2024-12-31"))


class TestBulkFile(PipelineTestCase):
    def test_finds_active_trading_companies_in_frame(self):
        found = bulk.find_candidates(self.bulk_path, {"46342", "46341", "46900"}, set(main.CANDIDATE_CATEGORIES))
        self.assertEqual(sorted(c["company_number"] for c in found), ["01", "02", "04", "05", "06"])
        wine = next(c for c in found if c["company_number"] == "01")
        self.assertEqual(wine, {
            "company_number": "01", "company_name": "WINE CO LIMITED", "sic_codes": ["46342", "46900"],
            "accounts_category": "medium", "accounts_made_up_to": "2024-12-31", "incorporated_on": "2004-03-15",
            "postcode": "BS1 1AA", "registered_address": "1 Dock Road, BRISTOL",
        })

    def test_registry_counts_companies_at_each_postcode(self):
        # the weekly gift send-out flags a registered office shared by many companies (an accountant's or a service)
        registry: dict = {}
        bulk.scan(self.bulk_path, set(), set(), numbers={"01", "12"}, registry=registry)
        self.assertEqual(registry["01"]["postcode_companies"], 11)   # every fixture company but two is at BS1 1AA
        self.assertEqual(registry["12"]["postcode_companies"], 1)
        self.assertEqual(registry["01"]["address"], "1 Dock Road, BRISTOL")

    def test_unexpected_format_fails_loudly(self):
        path = write_bulk_zip(self.tmp.name, rows=[], header=["CompanyName", "CompanyNumber"])
        with self.assertRaises(ValueError) as ctx:
            bulk.find_candidates(path, {"46342"}, {"medium"})
        self.assertIn("missing columns", str(ctx.exception))

    def test_helpers(self):
        self.assertEqual(bulk.normalise_category("AUDIT EXEMPTION SUBSIDIARY"), "audit-exemption-subsidiary")
        self.assertEqual(bulk.sic_code("None Supplied"), "")
        self.assertEqual(bulk.snapshot_dates(date(2026, 1, 3)), ["2026-01-01", "2025-12-01"])

    def test_download_uses_cache_and_falls_back_a_month(self):
        def fake_fetch(url, path):
            if "2026-10-01" in url:
                raise urllib.error.HTTPError(url, 404, "Not Found", {}, None)
            with open(path, "wb") as f:
                f.write(b"zip")
        cache = os.path.join(self.tmp.name, "cache")
        with mock.patch.object(bulk, "_fetch_to", side_effect=fake_fetch) as fetch:
            path = bulk.download(cache, today=date(2026, 10, 2))
            self.assertTrue(path.endswith("BasicCompanyDataAsOneFile-2026-09-01.zip"))
            self.assertEqual(fetch.call_count, 2)  # October not out yet (404), so September
            self.assertEqual(bulk.download(cache, today=date(2026, 10, 2)), path)
            self.assertEqual(fetch.call_count, 3)  # tried October again, then used the cached September


class TestIxbrlTurnover(unittest.TestCase):
    def test_latest_whole_company_figure_in_gbp(self):
        # Not last year's 19.87m, not the 9.0m Europe breakdown; scale 3 = thousands.
        self.assertEqual(accounts.extract_turnover(ixbrl()), {"turnover": 23_412_000.0, "period_end": "2024-12-31"})

    def test_old_uk_gaap_concept(self):
        doc = ixbrl(concept="uk-gaap:TurnoverGrossOperatingRevenue", current="15,000,000", scale="0")
        self.assertEqual(accounts.extract_turnover(doc)["turnover"], 15_000_000.0)

    def test_comma_decimal_and_zero_formats(self):
        doc = ixbrl(current="12.500.000,00", prior="1,00", scale="0", fmt="ixt4:num-comma-decimal")
        self.assertEqual(accounts.extract_turnover(doc)["turnover"], 12_500_000.0)
        self.assertEqual(accounts._fact_value({"text": "-", "format": "ixt2:zerodash"}), 0.0)
        self.assertEqual(accounts._fact_value({"text": "1.2", "scale": "6"}), 1_200_000.0)

    def test_non_gbp_or_untagged_is_unknown(self):
        self.assertIsNone(accounts.extract_turnover(ixbrl(measure="iso4217:EUR")))
        self.assertIsNone(accounts.extract_turnover(b"<html><body>PDF-style accounts, nothing tagged</body></html>"))

    def test_accounts_kept_in_another_currency(self):
        # A UK company keeping its accounts in dollars: turnover isn't taken as pounds, the dollar figure is kept as
        # filed with a rough pounds estimate for the band test, and it scores as FX proof.
        facts = accounts.extract_facts(ixbrl(measure="iso4217:USD"))
        self.assertIsNone(facts["turnover"])
        self.assertEqual(facts["reporting_currency"], "USD")
        self.assertEqual(facts["turnover_foreign"], 23_412_000.0)
        self.assertEqual(facts["turnover_foreign_gbp"], round(23_412_000 * accounts.APPROX_GBP_PER["USD"]))
        self.assertEqual(accounts.extract_facts(ixbrl())["reporting_currency"], "")
        cols = fx_notes.columns(facts, "ACME LIMITED")
        self.assertEqual(cols["reporting_currency"], "Accounts kept in dollars (turnover US$23.4m)")
        band = filings.foreign_band(facts)
        self.assertEqual(round(band["low"]), round(facts["turnover_foreign_gbp"] * 0.9))
        self.assertIn("at about £0.78 per USD", band["basis"])

    def test_fetch_follows_redirect_without_sending_credentials_to_s3(self):
        seen = {}

        def fake_open(request, timeout):
            seen["api"] = request
            raise urllib.error.HTTPError(request.full_url, 302, "Found", {"Location": "https://s3.example/doc?sig=x"}, None)

        def fake_urlopen(request, timeout):
            seen["s3"] = request
            return io.BytesIO(b"<html>ixbrl</html>")

        with mock.patch.object(accounts._no_redirect_opener, "open", fake_open), \
             mock.patch("urllib.request.urlopen", fake_urlopen), \
             mock.patch.object(companies_house, "_throttle", lambda: None):
            self.assertEqual(accounts.fetch_ixbrl("doc1", "key"), b"<html>ixbrl</html>")
        self.assertEqual(seen["api"].full_url,
                         "https://document-api.company-information.service.gov.uk/document/doc1/content")
        self.assertEqual(seen["api"].get_header("Accept"), "application/xhtml+xml")
        self.assertTrue(seen["api"].get_header("Authorization").startswith("Basic "))
        self.assertEqual(seen["s3"].full_url, "https://s3.example/doc?sig=x")
        self.assertIsNone(seen["s3"].get_header("Authorization"))

    def test_fetch_pdf_only_is_none(self):
        def not_acceptable(request, timeout):
            raise urllib.error.HTTPError(request.full_url, 406, "Not Acceptable", {}, None)
        with mock.patch.object(accounts._no_redirect_opener, "open", not_acceptable), \
             mock.patch.object(companies_house, "_throttle", lambda: None):
            self.assertIsNone(accounts.fetch_ixbrl("doc1", "key"))


class TestSourceLinks(PipelineTestCase):
    def test_accounts_document_and_fx_page(self):
        filing = {"links": {"self": "/company/01234567/filing-history/MzQ1Njc4"}}
        url = accounts.filing_document_url("01234567", filing)
        self.assertEqual(url, "https://find-and-update.company-information.service.gov.uk/company/01234567/"
                              "filing-history/MzQ1Njc4/document?format=pdf&download=0")
        links = accounts.accounts_links("01234567", {"accounts_url": url, "fx_gain_loss": 11_677,
                                                     "fx_gain_loss_evidence": 'scanned accounts p22: "Exchange differences (11,677)"'})
        self.assertEqual(links["fx_gain_loss_url"], url + "#page=22")
        # tagged figure: the document itself; no FX figure: no FX link
        self.assertEqual(accounts.accounts_links("01234567", {"accounts_url": url, "fx_gain_loss": -5}, )["fx_gain_loss_url"], url)
        self.assertEqual(accounts.accounts_links("01234567", {"accounts_url": url})["fx_gain_loss_url"], "")
        # read before links were kept: the company's accounts filings
        self.assertEqual(accounts.accounts_links("01234567", {"fx_gain_loss": -5})["accounts_url"],
                         "https://find-and-update.company-information.service.gov.uk/company/01234567/filing-history?category=accounts")

    def test_rows_link_their_sources(self):
        wine = {r["company_number"]: r for r in self.run_bulk(news_check=False)}["01"]
        self.assertTrue(wine["accounts_url"].startswith("https://find-and-update.company-information.service.gov.uk/company/01"))
        self.assertTrue(wine["fx_gain_loss_url"])          # it has an FX figure
        if wine["incumbent_bank"]:
            self.assertIn("/company/01/charges", wine["incumbent_bank_url"])


class TestRecentFxLoss(unittest.TestCase):
    def test_loss_in_accounts_filed_lately(self):
        today = date(2026, 10, 28)
        self.assertEqual(main.recent_fx_loss(-150_512, "2026-09-12", today),
                         "£150,512 FX loss, accounts filed 2026-09-12")
        self.assertEqual(main.recent_fx_loss(-150_512, "2025-12-01", today), "")   # filed too long ago
        self.assertEqual(main.recent_fx_loss(150_512, "2026-09-12", today), "")    # a gain
        self.assertEqual(main.recent_fx_loss(-20_000, "2026-09-12", today), "")    # under the hook threshold
        self.assertEqual(main.recent_fx_loss(None, "2026-09-12", today), "")
        self.assertEqual(main.recent_fx_loss(-150_512, "", today), "")


class TestFinderTimeBudget(PipelineTestCase):
    def test_budget_used_marks_the_list_partial(self):
        os.chdir(self.tmp.name)
        self.addCleanup(os.chdir, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        with mock.patch.object(main, "FINDER_BUDGET_MIN", 1e-9):
            rows = self.run_bulk(news_check=False)
        self.assertEqual(rows, [])
        with open(main.PARTIAL_FILE) as f:
            self.assertGreater(int(f.read()), 0)
        self.run_bulk(news_check=False)            # no budget: a full list, marker gone
        self.assertFalse(os.path.exists(main.PARTIAL_FILE))

    def test_accounts_kept_longer_than_the_register(self):
        with mock.patch.object(register_cache, "CACHE_DIR", os.path.join(self.tmp.name, "register")), \
                mock.patch.object(register_cache, "CACHE_DAYS", 7):
            self.run_bulk(news_check=False)
            reads = sum(1 for c in self.fake.calls if "filing-history" in c)
            with mock.patch.object(register_cache, "CACHE_DAYS", 1e-9):   # register stale, accounts still fresh
                with mock.patch.object(register_cache, "FACTS_DAYS", 90):
                    self.run_bulk(news_check=False)
            self.assertEqual(sum(1 for c in self.fake.calls if "filing-history" in c), reads)
            # past FACTS_DAYS from when they were read (not from the file's date, which each refresh resets): read again
            with mock.patch.object(register_cache, "CACHE_DAYS", 1e-9), mock.patch.object(register_cache, "FACTS_DAYS", 1e-9):
                self.run_bulk(news_check=False)
            self.assertGreater(sum(1 for c in self.fake.calls if "filing-history" in c), reads)


class TestPipeline(PipelineTestCase):
    def test_keeps_in_frame_companies_and_names_directors(self):
        rows = {r["company_number"]: r for r in self.run_bulk()}
        self.assertEqual(sorted(rows), ["01", "02", "04", "05", "06"])
        wine = rows["01"]
        self.assertEqual(wine["section"], main.SECTION_CORE)  # £23.4m filed: in the £20m–£300m core band
        self.assertEqual((wine["main_bank"], wine["bank_type"]), ("Barclays", "high-street"))  # "Bankers" line in the accounts
        self.assertEqual(wine["cost_of_sales_gbp"], "17000000")
        self.assertEqual(wine["fx_wallet_basis"], "no customs records")
        self.assertIn("accounts: foreign exchange loss of £420k (year before: loss of £90k)", wine["fx_evidence"])
        self.assertEqual((wine["fx_gain_loss_gbp"], wine["fx_gain_loss_prior_gbp"]), ("-420000", "-90000"))
        self.assertEqual((wine["turnover_growth"], wine["cash_gbp"]), ("+18%", "3100000"))
        self.assertEqual((wine["auditor"], wine["auditor_tier"]), ("Haysmacintyre", "mid-tier"))
        self.assertEqual(wine["triggers"], "new owner VINI HOLDING SPA (2026-02) | "
                                           "paid off charge to Lloyds Bank PLC (2026-03) — refinanced or left that lender")
        self.assertEqual((wine["when_to_call"], wine["planning_window_now"]), ("year-end 31 Dec: planning Sep–Nov", "yes"))
        self.assertEqual(wine["owners"], "VINI HOLDING SPA (corporate, Italy)")  # the ceased owner isn't listed
        # BIG WINE GROUP is owned by WINE CO (company 01), which is also listed: one group.
        group = {r["company_number"]: r for r in self.run_bulk()}["02"]
        self.assertEqual((group["group_parent"], group["group_companies_in_list"]), ("WINE CO LIMITED (01)", 2))
        self.assertEqual(group["parent_finance_contact"], "Jane Smith (Finance Director) at WINE CO LIMITED")

        self.assertIn("owned by VINI HOLDING SPA (Italy)", wine["fx_evidence"])
        self.assertIn("accounts: turnover split by country/region", wine["fx_evidence"])
        self.assertEqual(wine["fx_niche"], "European Wine Importers")  # 2 shared SIC codes beats generic's 1
        self.assertEqual(wine["currency_pairs"], "EUR/GBP")
        self.assertEqual(wine["fx_exposure"], "Buys wine from EU producers in EUR.")
        self.assertEqual(wine["turnover_gbp"], "23412000")
        self.assertEqual(wine["turnover_period_end"], "2024-12-31")
        self.assertEqual(wine["size_basis"], "filed turnover £23.4m (accounts to 2024-12-31)")
        self.assertEqual((wine["finance_contact"], wine["finance_contact_role"], wine["finance_contact_source"]),
                         ("Jane Smith", "Finance Director", "Companies House occupation"))
        self.assertEqual(wine["website"], "")  # finance person already named: no website lookup
        self.assertEqual((wine["lead_director"], wine["lead_director_occupation"]), ("Bob Jones", "Managing Director"))
        self.assertEqual(wine["all_directors"], "Jane Smith (Finance Director); Bob Jones (Managing Director)")
        self.assertEqual(wine["sic_codes"], "46342|46900")
        self.assertEqual((wine["postcode"], wine["incorporated_on"]), ("BS1 1AA", "2004-03-15"))
        self.assertTrue(wine["companies_house_url"].endswith("/company/01"))

    def test_company_website_names_finance_person_when_nothing_else_does(self):
        plain = {r["company_number"]: r for r in self.run_bulk()}["05"]   # no officers, PDF accounts
        self.assertEqual((plain["finance_contact"], plain["finance_contact_role"], plain["finance_contact_source"]),
                         ("Mark Lee", "Financial Controller", "company website: listed as Financial Controller"))
        self.assertEqual(plain["website"], "https://www.plainwholesale.co.uk/")
        self.assertEqual(plain["generic_emails"], "info@plainwholesale.co.uk")  # not the personal one, not gmail
        offline = {r["company_number"]: r for r in self.run_bulk(websites=False)}["05"]
        self.assertEqual((offline["website"], offline["finance_contact"]), ("", ""))

    def test_turnover_floor_sections_and_unknown_turnover(self):
        rows = {r["company_number"]: r for r in self.run_bulk()}
        self.assertEqual(rows["02"]["section"], main.SECTION_BELOW)  # filed £8.0m: over the £2m floor
        self.assertEqual(rows["04"]["section"], main.SECTION_CORE)   # large ("full") accounts, turnover not filed
        self.assertNotIn("02", {r["company_number"] for r in self.run_bulk(min_turnover=10_000_000)})
        # Default floor is the band's lower end (£20m): the £23.4m filer and the unconfirmed medium/large ones stay.
        self.assertEqual(sorted(r["company_number"] for r in self.run_bulk(min_turnover=main.DEFAULT_MIN_TURNOVER)),
                         ["01", "04", "05"])
        self.assertEqual(sorted(r["company_number"] for r in self.run_bulk(min_turnover=25_000_000)), ["04", "05"])
        banded = {r["company_number"]: r["section"] for r in self.run_bulk(band_min=5_000_000, band_max=20_000_000)}
        self.assertEqual((banded["01"], banded["02"]), ("Above (£20m+)", "Core (£5m–£20m)"))
        with self.assertRaises(ValueError):
            self.run_bulk(band_min=20_000_000, band_max=5_000_000)
        self.assertEqual(rows["04"]["size_basis"], "last accounts filed as full; turnover not in the filing")  # paper filing
        self.assertEqual(rows["05"]["size_basis"], "filed turnover (company) £31.5m (accounts to 2024-12-31)")  # from the PDF
        # where it came from: the profit and loss page, its unit and line, and a link to that page
        self.assertEqual(rows["05"]["turnover_source"],
                         "accounts p1: company profit and loss account, £'000 — \"Turnover 3 31,500 28,000\"")
        self.assertTrue(rows["05"]["turnover_url"].endswith("/company/05/filing-history?category=accounts"))  # no doc link
        self.assertEqual((rows["01"]["turnover_source"], rows["01"]["turnover_check"]), ("tagged in the accounts (iXBRL)", ""))
        self.assertEqual((rows["05"]["accounts_format"], rows["05"]["cost_of_sales_gbp"], rows["05"]["turnover_growth"]),
                         ("pdf", "24000000", "+12%"))
        self.assertEqual(rows["05"]["main_bank"], "HSBC")
        self.assertIn("accounts: foreign-exchange risk discussed", rows["05"]["fx_evidence"])
        self.assertEqual(rows["01"]["accounts_format"], "ixbrl")
        self.assertEqual(rows["04"]["turnover_gbp"], "")

    def test_audit_exempt_subsidiary_needs_confirmed_turnover(self):
        sub = {r["company_number"]: r for r in self.run_bulk()}["06"]
        self.assertEqual(sub["turnover_gbp"], "12000000")
        self.assertEqual(sub["finance_contact"], "Cara Count")  # "Chartered Accountant" counts as finance
        self.assertEqual(sub["lead_director"], "Lou Lead")
        rows = self.run_bulk(turnover_check=False)
        self.assertNotIn("06", {r["company_number"] for r in rows})

    def test_lead_director_falls_back_to_longest_serving(self):
        beer = {r["company_number"]: r for r in self.run_bulk()}["04"]
        # The news names Beer Imports' new FD (a headline about another company is ignored) ...
        self.assertEqual((beer["finance_contact"], beer["finance_contact_source"], beer["finance_contact_confidence"]),
                         ("Nina Patel", "news: listed as Finance Director — Insider Media, 2026-03", "Confirmed"))
        self.assertIn("new finance lead Nina Patel (2026-03, news)", beer["triggers"])
        self.assertTrue(beer["verify_finance_contact_url"].endswith("?q=Beer+Imports+finance+director"))
        self.assertEqual(beer["company_secretary"], "Sally Sec")
        # ... without it, nobody is named: the company secretary alone is a research clue, not the finance contact.
        beer = {r["company_number"]: r for r in self.run_bulk(news_check=False)}["04"]
        self.assertEqual((beer["finance_contact"], beer["finance_contact_source"], beer["finance_contact_confidence"]),
                         ("", "", ""))
        self.assertEqual(beer["finance_contact_clues"], "Sally Sec — company secretary")
        self.assertNotIn("Sally Sec", beer["all_directors"])
        self.assertEqual((beer["lead_director"], beer["lead_director_occupation"]), ("Fran Founding", "Company Director"))

    def test_registry_filings_verify_or_contradict_the_pick(self):
        rows = {r["company_number"]: r for r in self.run_bulk()}
        # Register says Finance Director; the gender pay gap report (2026) names her with that title: two sources.
        self.assertEqual((rows["01"]["finance_contact_confidence"], rows["01"]["finance_contact_evidence"]),
                         ("Verified", "Companies House: director since 2020; gender pay gap report: Finance Director (2026-03)"))
        # The secretary (named in a modern slavery statement as HR Director) is never picked: she stays a clue.
        beer = {r["company_number"]: r for r in self.run_bulk(news_check=False)}["04"]
        self.assertEqual((beer["finance_contact"], beer["finance_contact_clues"]), ("", "Sally Sec — company secretary"))
        plain = {r["company_number"]: r for r in self.run_bulk(registry_check=False)}["01"]
        self.assertEqual(plain["finance_contact_confidence"], "Confirmed")

    def test_min_turnover_is_configurable(self):
        rows = {r["company_number"] for r in self.run_bulk(min_turnover=5_000_000)}
        self.assertIn("02", rows)

    def test_max_enrich_checks_the_top_of_the_queue_only(self):
        rows = self.run_bulk(max_enrich=1)
        # Only PLAIN WHOLESALE (first niche) was checked; the rest ship unchecked on category,
        # and the subsidiary drops out because nothing confirmed its size.
        self.assertEqual(sorted(r["company_number"] for r in rows), ["01", "02", "04", "05"])
        self.assertEqual(self.fake.count("/filing-history"), 1)
        self.assertEqual(self.fake.count("/officers"), 1)
        self.assertEqual({r["company_number"]: r["size_basis"] for r in rows}["01"],
                         "last accounts filed as medium; turnover not checked")

    def test_without_api_key_lists_candidates_only(self):
        with mock.patch.dict(os.environ, {"COMPANIES_HOUSE_API_KEY": ""}):
            rows = self.run_bulk()
        self.assertEqual(sorted(r["company_number"] for r in rows), ["01", "02", "04", "05"])
        self.assertEqual(self.fake.calls, [])
        self.assertTrue(all(r["all_directors"] == "" for r in rows))

    def test_unknown_niche_fails_before_any_work(self):
        with self.assertRaises(ValueError):
            self.run_bulk(niche_ids=["no-such-niche"])
        self.assertEqual(self.fake.calls, [])

    def test_api_source(self):
        search = {
            "46342": [
                {"company_number": "01", "company_name": "WINE CO LIMITED", "company_type": "ltd", "sic_codes": ["46342", "46900"],
                 "date_of_creation": "2004-03-15", "registered_office_address": {"address_line_1": "1 Dock Road", "locality": "Bristol", "postal_code": "BS1 1AA"}},
                {"company_number": "03", "company_name": "TINY WINES LIMITED", "company_type": "ltd", "sic_codes": ["46342"]},
                {"company_number": "08", "company_name": "WINE TRADE ASSOCIATION", "company_type": "private-limited-guarant-nsc", "sic_codes": ["46342"]},
            ],
        }
        profiles = {"01": {"accounts": {"last_accounts": {"type": "medium", "made_up_to": "2024-12-31"}}},
                    "03": {"accounts": {"last_accounts": {"type": "micro-entity"}}}}
        fake = FakeCompaniesHouse(search=search, profiles=profiles)
        with mock.patch.object(companies_house, "_get", fake):
            rows = main.run_pipeline(niches_path=self.niches_path, niche_ids=["european-wine-importers"], source="api",
                                     min_turnover=2_000_000)
        self.assertEqual([r["company_number"] for r in rows], ["01"])
        self.assertEqual((rows[0]["registered_address"], rows[0]["postcode"]), ("1 Dock Road, Bristol", "BS1 1AA"))
        self.assertEqual(rows[0]["turnover_gbp"], "23412000")
        self.assertFalse(any(url.endswith("/08") for url in fake.calls))  # guarantee company never profiled

    def test_api_source_needs_key(self):
        with mock.patch.dict(os.environ, {"COMPANIES_HOUSE_API_KEY": ""}), self.assertRaises(ValueError):
            main.run_pipeline(niches_path=self.niches_path, source="api")


# --- HMRC trader files: real layout (tab-separated; period, flag, name, address x5, postcode, codes) ---

def hmrc_line(period, name, address1, postcode, codes):
    return "\t".join([period, "1", name, f'"""{address1}"""', "DOCK ROAD", "BRISTOL", "", "", postcode]
                     + codes + [""] * (50 - len(codes)))


def stats_line(period, code, country, value, flow="imp"):
    """A trade-statistics row in the published fixed-width layout."""
    origin = "     " if flow == "exp" else f"001{country}"
    return f"{period}1202610{code}00150001{country}007DOV{origin}6{value:013d}{0:013d}{0:012d}{flow}0"


def write_stats_zip(directory, period, lines):
    path = os.path.join(directory, f"bdsimp{period[2:]}.zip")
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr(f"BDSimp{period[2:]}.txt", "\r\n".join(lines) + "\r\n")
    return path


def write_hmrc_zip(directory, flow, period, lines):
    path = os.path.join(directory, f"{flow}s{period[2:]}.zip")
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr(f"{flow}s{period[2:]}.txt", "\r\n".join(lines) + "\r\n")
    return path


class TestHmrc(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_parse_and_aggregate_months(self):
        paths = [write_hmrc_zip(self.tmp.name, "import", f"2026{m:02d}",
                                [hmrc_line(f"2026{m:02d}", "WINE CO LTD", "UNIT 4", "BS1 1AA", ["22042138", "22042179"])])
                 for m in (6, 7, 8)]
        paths.append(write_hmrc_zip(self.tmp.name, "export", "202608",
                                    [hmrc_line("202608", "Wine Co Limited", "UNIT 4", "BS1 1AA", ["22042138"])]))
        rec = next(hmrc.iter_records(paths[0]))
        self.assertEqual((rec["flow"], rec["period"], rec["name"], rec["postcode"]), ("import", "202606", "WINE CO LTD", "BS1 1AA"))
        self.assertEqual(rec["codes"], ["22042138", "22042179"])
        self.assertEqual(rec["address"], "UNIT 4, DOCK ROAD, BRISTOL")
        traders = hmrc.build_traders(paths)
        self.assertEqual(list(traders), [("WINE", "BS11AA")])   # "WINE CO LTD" and "Wine Co Limited" are one trader
        t = traders[("WINE", "BS11AA")]
        self.assertEqual(sorted(t["import_months"]), ["202606", "202607", "202608"])
        self.assertEqual(t["export_months"], {"202608"})
        self.assertEqual(hmrc.chapters(t["import_codes"]), ["22 beverages, spirits & wine"])

    def test_list_files_reads_monthly_and_archive_links(self):
        page = (b'<a href="/media/xyzl4prn/importers2608.zip">Importer details: August 2026</a>'
                b'<a href="/media/3vrhrwag/exporters2608.zip">Exporter details</a><a href="/media/q/bdsimp2608.zip">x</a>'
                b'<a href="/media/vx5cajmw/importers_jan-jun26archive.zip">a</a>'
                b'<a href="/media/oowkbyeh/importers_jul-dec25archive.zip">a</a>'
                b'<a href="/media/bu4pxiwz/importers_jan-jun2023archive.zip">a</a>'
                b'<a href="/media/4ttmeady/exporters_2025archive.zip">a</a>'
                b'<a href="/media/dtahkxbm/exporters2021_archive.zip">a</a>'
                b'<a href="/media/c5vdgxeu/bdsexp_26archive.zip">not a trader file</a>')
        with mock.patch.object(hmrc, "_get", return_value=page):
            files = hmrc.list_files(["https://www.uktradeinfo.com/trade-data/latest-bulk-data-sets/"])
        self.assertEqual(sorted(files), [("export", "A2021"), ("export", "A2025"), ("export", "M2608"),
                                         ("import", "A2023-H1"), ("import", "A2025-H2"), ("import", "A2026-H1"),
                                         ("import", "M2608")])
        self.assertEqual(files[("import", "M2608")], "https://www.uktradeinfo.com/media/xyzl4prn/importers2608.zip")

    def test_twelve_month_window(self):
        keys = ["M2608", "M2607", "A2026-H1", "A2025-H2", "A2025-H1", "A2026", "A2025", "A2024"]
        since, wanted = hmrc.window(keys, 12)
        self.assertEqual(since, "202509")
        self.assertEqual(wanted, {"M2608", "M2607", "A2026-H1", "A2025-H2", "A2026", "A2025"})

    def test_archive_bundle_with_nested_monthly_zips_and_window(self):
        inner = io.BytesIO()
        with zipfile.ZipFile(inner, "w") as zf:
            zf.writestr("importers2508.txt", hmrc_line("202508", "OLD LTD", "U1", "BS1 1AA", ["22042138"]) + "\r\n")
            zf.writestr("importers2510.txt", hmrc_line("202510", "WINE CO LTD", "U4", "BS1 1AA", ["22042138"]) + "\r\n")
        bundle = os.path.join(self.tmp.name, "imports-A2025-H2.zip")
        with zipfile.ZipFile(bundle, "w") as zf:
            zf.writestr("importers_jul-dec25.zip", inner.getvalue())
        traders = hmrc.build_traders([bundle], since="202509")
        self.assertEqual(list(traders), [("WINE", "BS11AA")])  # August is before the window
        self.assertEqual(traders[("WINE", "BS11AA")]["import_months"], {"202510"})


class TestMatching(unittest.TestCase):
    def test_normalise(self):
        self.assertEqual(matching.normalise_name("The Acme Wine Co. (UK) Limited"), "ACME WINE")
        self.assertEqual(matching.normalise_name("Smith & Sons Ltd T/A Smiths Wines"), "SMITH AND SONS")
        self.assertEqual(matching.normalise_postcode(" bs1 1aa "), "BS11AA")

    def test_match_rules(self):
        here = [{"company_number": "01", "company_name": "ACME WINE IMPORTERS LIMITED"},
                {"company_number": "02", "company_name": "BRISTOL ACCOUNTANTS LLP"}]
        self.assertEqual(matching.match_trader("Acme Wine Importers Ltd", here), (here[0], "high"))
        self.assertEqual(matching.match_trader("ACME WINE IMPORTER LTD", here), (here[0], "medium"))
        self.assertIsNone(matching.match_trader("ACME TRADING LTD", here))
        twins = [{"company_number": "03", "company_name": "ACME WINE IMPORTERS NORTH LIMITED"},
                 {"company_number": "04", "company_name": "ACME WINE IMPORTERS SOUTH LIMITED"}]
        self.assertIsNone(matching.match_trader("ACME WINE IMPORTERS LTD", twins))  # too close to call

    def test_crowded_postcode_needs_exact_name(self):
        crowd = [{"company_number": str(i), "company_name": f"CLIENT {i} LIMITED"} for i in range(400)]
        crowd.append({"company_number": "X", "company_name": "ACME WINE IMPORTERS LIMITED"})
        self.assertEqual(matching.match_trader("ACME WINE IMPORTERS LTD", crowd)[1], "high")
        self.assertIsNone(matching.match_trader("ACME WINE IMPORTER LTD", crowd))  # near-miss at an accountant's address

    def test_name_unique_fallback_when_postcodes_differ(self):
        traders = {("ACME WINE", "LS11AA"): {"name": "ACME WINE LTD", "import_months": {"202608"}, "export_months": set(),
                                             "import_codes": Counter({"22042138": 1}), "export_codes": Counter()}}
        company = {"company_number": "01", "company_name": "ACME WINE LIMITED"}
        self.assertEqual(matching.match_all(traders, {}, {"ACME WINE": [company]})["01"]["confidence"], "medium")
        self.assertEqual(matching.match_all(traders, {}, {"ACME WINE": [company, dict(company, company_number="02")]}), {})


class TestSignals(unittest.TestCase):
    def test_family(self):
        directors = [{"name": "Ramesh Patel", "birth_year": 1956}, {"name": "Anjali Patel", "birth_year": 1988},
                     {"name": "Sam Jones", "birth_year": 1970}]
        self.assertEqual(signals.family_run(directors, []), (True, "2 directors/owners named Patel across two generations"))
        self.assertEqual(signals.family_run(directors[2:], []), (False, ""))
        # a group's subsidiary: directors sharing a surname, owned by a company — not family-run
        parent = [{"kind": "corporate", "name": "ACME HOLDINGS INC", "country": "United States", "nationality": ""}]
        self.assertEqual(signals.family_run(directors, parent), (False, ""))

    def test_untapped(self):
        score, level, reasons = signals.untapped(
            [{"kind": "individual", "name": "R Patel", "country": "England", "nationality": ""}],
            True, {"hedging_disclosed": False}, "1989-06-01", today=date(2026, 10, 19))
        self.assertEqual((score, level), (85, "High"))
        self.assertIn("no hedging disclosed in accounts", reasons)
        foreign = [{"kind": "corporate", "name": "X GMBH", "country": "Germany", "nationality": ""}]
        self.assertEqual(signals.untapped(foreign, False, None, "")[0], 0)
        # a foreign group's UK arm isn't marked down (12 Dec 2026): the same as a company with no owners on record
        self.assertEqual(signals.untapped(foreign, False, {"hedging_disclosed": False}, "1989-06-01", today=date(2026, 10, 19))[0], 35)
        self.assertIn("foreign parent company — ask where FX is decided", signals.untapped(foreign, False, None, "")[2])

    def test_one_month_is_proof_not_regularity(self):
        trade = {"import_months": {"202608"}, "export_months": set(), "import_codes": Counter({"22042138": 1}),
                 "export_codes": Counter(), "confidence": "high"}
        self.assertEqual(signals.fx_evidence(trade, 1, None, [], [], niche_match=False)[:2], (21, "Low"))

    def test_fx_evidence(self):
        trade = {"import_months": {f"2026{m:02d}" for m in range(1, 13)}, "export_months": set(),
                 "import_codes": Counter({"22042138": 12}), "export_codes": Counter(), "confidence": "high"}
        score, level, lines = signals.fx_evidence(trade, 12, {"fx_gain_loss": -180_000}, [], [], niche_match=False)
        self.assertEqual((score, level), (55, "Medium"))
        self.assertEqual(lines, ["HMRC customs: imported in 12 of 12 months (22 beverages, spirits & wine)",
                                 "accounts: foreign exchange loss of £180k"])


class TestPipelineWithCustoms(PipelineTestCase):
    def test_customs_evidence_brings_in_family_firm_and_ranks_proven_traders(self):
        d = self.tmp.name
        files = []
        for m in range(3, 9):
            p = f"2026{m:02d}"
            lines = [hmrc_line(p, "WINE CO LTD", "UNIT 4", "BS1 1AA", ["22042138"]),
                     hmrc_line(p, "PATEL FINE FOODS LTD", "UNIT 9", "LE4 5AB", ["09042110", "20019065"])]
            if m == 8:
                lines.append(hmrc_line(p, "ONE OFF TRADING LTD", "UNIT 1", "LE4 9ZZ", ["85171300"]))
            files.append(write_hmrc_zip(d, "import", p, lines))
        stats = write_stats_zip(d, "202608", [
            stats_line("202608", "22042138", "FR", 6_000_000), stats_line("202608", "22042138", "IT", 4_000_000),
            stats_line("202608", "09042110", "IN", 3_000_000), stats_line("202608", "09042110", "ES", 1_000_000),
            stats_line("202608", "20019010", "IT", 2_000_000),   # 20019065 isn't listed: falls back to 200190
            stats_line("202608", "22042138", "US", 9_000_000, flow="exp")])
        rows = {r["company_number"]: r for r in self.run_bulk(hmrc_files=files, stats_files=[stats])}

        self.assertNotIn("13", rows)               # small accounts, customs records in only 1 month
        family = rows["12"]                        # small accounts, but 6 months of customs records
        self.assertEqual(family["section"], main.SECTION_BELOW)
        self.assertEqual(family["fx_niche"], "Proven trader: 09 coffee, tea & spices, 20 prepared fruit & veg")
        self.assertEqual((family["hmrc_import_months"], family["hmrc_match"]), (6, "high"))
        self.assertEqual(family["family_run"], "2 directors/owners named Patel across two generations")
        self.assertEqual(family["untapped_level"], "High")
        self.assertEqual((family["main_bank"], family["bank_type"]), ("HSBC", "high-street"))
        self.assertEqual(family["banking_relationships"], "HSBC (charge 2022-04)")
        self.assertIn("HSBC facility from 2022-04 — on a 3–5 year term, renewal is near", family["triggers"])
        # Year-end from the register's last accounts date (no iXBRL); imports seen Mar–Aug.
        self.assertEqual(family["when_to_call"], "year-end 31 Dec: planning Sep–Nov | imports Mar–Aug (next: Mar)")
        self.assertEqual(family["import_currencies"], "EUR 62%, USD 38%")  # 09 spices: IN 75% / ES 25%; 20: IT
        self.assertEqual(family["currency_pairs"], "GBP/EUR|GBP/USD")
        self.assertEqual(family["trade_countries"], "from IT 50%, IN 38%, ES 12%")
        wine = rows["01"]
        self.assertTrue(wine["fx_evidence"].startswith("HMRC customs: imported in 6 of 6 months"))
        self.assertEqual((wine["import_currencies"], wine["currency_pairs"]), ("EUR 100%", "GBP/EUR"))
        # £17m cost of sales x 15–40% (customs records in 3–8 months)
        self.assertEqual((wine["fx_wallet_low_gbp"], wine["fx_wallet_high_gbp"]), ("2600000", "6800000"))
        self.assertIn("imports 15–40% of cost of sales (6 months in customs)", wine["fx_wallet_basis"])
        # At the default £25m floor, small-accounts firms are out of range and not brought in.
        at_default = self.run_bulk(hmrc_files=files, stats_files=[stats], min_turnover=main.DEFAULT_MIN_TURNOVER)
        self.assertNotIn("12", {r["company_number"] for r in at_default})
        # Sized on FX, not turnover (Zac, 25 Nov 2026: "it doesn't have to be 25 mill turnover, it's 5 mil FX"): under a
        # £25m floor the £23.4m wine importer stays in, its customs records putting its FX at up to £6.8m a year …
        floor = {r["company_number"]: r for r in self.run_bulk(hmrc_files=files, stats_files=[stats], min_turnover=25_000_000)}
        self.assertIn("01", floor)
        self.assertEqual(floor["01"]["section"], main.SECTION_CORE)
        # … but not when its FX can't reach £5m, or with the rule off
        strict = self.run_bulk(hmrc_files=files, stats_files=[stats], min_turnover=25_000_000, fx_size_min=7_000_000)
        self.assertNotIn("01", {r["company_number"] for r in strict})
        off = self.run_bulk(hmrc_files=files, stats_files=[stats], min_turnover=25_000_000, fx_size_min=0)
        self.assertNotIn("01", {r["company_number"] for r in off})

    def test_capped_run_checks_proven_traders_first(self):
        files = [write_hmrc_zip(self.tmp.name, "import", "202608",
                                [hmrc_line("202608", "BEER IMPORTS LTD", "UNIT 2", "BS1 1AA", ["22030001"])])]
        rows = {r["company_number"]: r for r in self.run_bulk(hmrc_files=files, max_enrich=1)}
        self.assertNotEqual(rows["04"]["untapped_reasons"], "not checked")  # the customs-proven one got the budget
        self.assertEqual(rows["01"]["untapped_reasons"], "not checked")


class TestFxSized(unittest.TestCase):
    """Kept under the turnover floor on its FX (Zac, 25 Nov 2026): £10m+ turnover and up to £5m+ FX a year."""

    def trade(self, imports=0, exports=0):
        return {"import_months": {f"2026{m:02d}" for m in range(1, imports + 1)},
                "export_months": {f"2026{m:02d}" for m in range(1, exports + 1)}}

    def test_year_round_importer_is_big_enough_on_fx(self):
        wallet = main.fx_sized(12_000_000, {"cost_of_sales": 9_000_000}, self.trade(imports=12))
        self.assertEqual((wallet["low"], wallet["high"]), (3_600_000, 7_200_000))   # 40–80% of £9m cost of sales
        self.assertIn("imports 40–80% of cost of sales (12 months in customs)", wallet["basis"])

    def test_sales_abroad_count_too(self):
        self.assertEqual(main.fx_sized(12_000_000, {"overseas_share": 0.5}, None)["high"], 6_000_000)

    def test_too_little_fx_too_small_or_switched_off(self):
        self.assertIsNone(main.fx_sized(12_000_000, {"cost_of_sales": 9_000_000}, self.trade(imports=2)))   # up to £1.35m
        self.assertIsNone(main.fx_sized(8_000_000, {"overseas_share": 0.9}, None))   # under the £10m floor
        self.assertIsNone(main.fx_sized(12_000_000, {"overseas_share": 0.5}, None, fx_size_min=0))
        self.assertIsNone(main.fx_sized(None, {"overseas_share": 0.5}, None))
        self.assertIsNone(main.fx_sized(15_000_000, {}, None))   # nothing to estimate its FX from


class TestCurrency(unittest.TestCase):
    def test_currency_for_country(self):
        self.assertEqual([currency.currency_for(c) for c in ("FR", "BG", "PL", "CH", "US", "CN", "JP", "GB", "QV")],
                         ["EUR", "EUR", "EUR", "CHF", "USD", "USD", "JPY", None, None])

    def test_stats_layout(self):
        line = "20260812026100101210000150001FR007DOV001FR600000149546390000000187000000000000370imp0"  # published row
        self.assertEqual(stats_line("202608", "01012100", "FR", 14_954_639)[:56], line[:56])
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "s.zip")
            with zipfile.ZipFile(path, "w") as zf:
                zf.writestr("BDSimp2608.txt", line + "\r\n" + stats_line("202607", "01012100", "DE", 5) + "\r\n")
            self.assertEqual(list(currency.iter_stats(path, since="202608")), [("import", "01012100", "FR", 14_954_639)])

    def test_mix_falls_back_to_wider_code_group(self):
        model = currency.TradeByCountry()
        for code, country, value in (("84212100", "DE", 70), ("84212100", "CN", 30), ("84219900", "CH", 100),
                                     ("84212100", "GB", 999)):   # returned goods: ignored
            model.add("import", code, country, value)
        cur, countries = currency.mix(model, "import", Counter({"84212100": 3, "84213900": 1}))
        # 84213900 isn't listed: its 6-digit group 842139 isn't either, so 4-digit 8421 (DE 70, CN 30, CH 100).
        self.assertEqual(currency.describe(cur), "EUR 61%, USD 26%, CHF 13%")  # DE 3x0.7+0.35, CN 3x0.3+0.15, CH 0.5 of 4
        self.assertAlmostEqual(cur["CHF"], 0.125)
        self.assertEqual(currency.pairs(cur, Counter()), ["GBP/EUR", "GBP/USD"])
        self.assertEqual(currency.mix(model, "export", Counter({"84212100": 1})), (Counter(), Counter()))

    def test_dollar_priced_goods_count_as_usd_whatever_the_country(self):
        model = currency.TradeByCountry()
        for code, country, value in (("74031100", "DE", 60), ("74031100", "CL", 40),   # copper cathode
                                     ("22042109", "FR", 100)):                        # wine: EUR from France
            model.add("import", code, country, value)
        cur, countries = currency.mix(model, "import", Counter({"74031100": 3, "22042109": 1}))
        self.assertEqual(currency.describe(cur), "USD 75%, EUR 25%")   # German copper is still a dollar price
        self.assertEqual(currency.describe(countries), "DE 45%, CL 30%, FR 25%")
        self.assertEqual(currency.dollar_priced("74031100"), "copper")
        self.assertEqual(currency.dollar_priced("10019900"), "")   # wheat trades in EUR in Europe: not on the list
        self.assertEqual(currency.dollar_goods(Counter({"74031100": 3, "22042109": 1, "09011100": 0})), ["copper"])
        self.assertEqual(currency.dollar_goods(Counter({"74031100": 1, "22042109": 19})), [])   # under 10%: not named

    def test_wallet(self):
        w = currency.wallet(40_000_000, None, 12, 4)
        # purchases assumed 70% of £40m = £28m x 40–80%, plus £40m x 10–25% exports
        self.assertEqual((round(w["low"]), round(w["high"])), (15_200_000, 32_400_000))
        self.assertIn("70% of turnover as purchases", w["basis"])
        self.assertIsNone(currency.wallet(None, None, 12, 0))
        self.assertIsNone(currency.wallet(40_000_000, None, 0, 0))


class TestBanks(unittest.TestCase):
    def test_classify(self):
        self.assertEqual(banks.classify("Lombard North Central PLC"), ("NatWest", "high-street"))
        self.assertEqual(banks.classify("Close Brothers Limited"), ("Close Brothers", "challenger"))
        self.assertEqual(banks.classify("Acme Invoice Finance Ltd"), ("Acme Invoice Finance Ltd", "specialist lender"))
        self.assertIsNone(banks.classify("John Smith"))

    def test_bankers_from_accounts_text(self):
        self.assertEqual(banks.bankers_from_text("Solicitors X LLP Bankers The Royal Bank of Scotland plc Auditors Y"),
                         ["NatWest"])
        self.assertEqual(banks.bankers_from_text("BANKERS: Bank of Cyprus UK Limited, 27 Charles St"),
                         ["Bank of Cyprus UK Limited"])
        self.assertEqual(banks.bankers_from_text("the bankers have security over the stock"), [])

    def test_relationships(self):
        lenders = [{"name": "Close Brothers Invoice Finance", "created_on": "2026-05-01"},
                   {"name": "Acme Asset Finance Ltd", "created_on": "2026-08-01"},
                   {"name": "Lloyds Bank PLC", "created_on": "2014-02-10"}]
        rel = banks.relationships(lenders, ["HSBC"], own_bank="Lloyds Banking Group")
        self.assertEqual(rel["main"], "HSBC")  # named as bankers beats any charge
        self.assertEqual(rel["summary"], "HSBC (named as bankers); Close Brothers (charge 2026-05); "
                                         "Lloyds (charge 2014-02); Acme Asset Finance Ltd (charge 2026-08)")
        self.assertTrue(rel["own_bank"])
        rel = banks.relationships(lenders, [])
        self.assertEqual((rel["main"], rel["main_type"]), ("Close Brothers", "challenger"))  # newest bank, not the financier
        self.assertFalse(rel["own_bank"])
        self.assertEqual(banks.relationships([], [])["summary"], "")


class TestThrottle(unittest.TestCase):
    def test_calls_stay_spaced_across_threads(self):
        with mock.patch.object(companies_house, "RATE_LIMIT_SECONDS", 0.05), \
             mock.patch.object(companies_house, "_next_call", 0.0):
            started = time.monotonic()
            threads = [threading.Thread(target=companies_house._throttle) for _ in range(5)]
            for t in threads:
                t.start()
            for t in threads:
                t.join()
            self.assertGreaterEqual(time.monotonic() - started, 0.19)  # 5 calls, 4 gaps of 0.05s


class TestTriggers(unittest.TestCase):
    TODAY = date(2026, 10, 19)

    def test_owner_change_and_private_equity(self):
        owners = [{"kind": "corporate", "name": "Acme Bidco Limited", "notified_on": "2026-01-15", "ceased_on": ""},
                  {"kind": "individual", "name": "Jo Founder", "notified_on": "2016-04-06", "ceased_on": "2026-01-15"}]
        self.assertEqual(triggers.find(owners, [], [], self.TODAY),
                         ["new owner Acme Bidco Limited (2026-01) — looks private-equity backed"])
        self.assertEqual(triggers.investor_owner(owners), "Acme Bidco Limited")
        self.assertEqual(triggers.find(owners[1:], [], [], self.TODAY), ["owner Jo Founder stepped back (2026-01)"])
        original = [{"kind": "individual", "name": "Jo Founder", "notified_on": "2016-04-06", "ceased_on": ""}]
        self.assertEqual(triggers.find(original, [], [], date(2016, 10, 1)), [])  # register's first filings aren't news

    def test_charges_and_directors(self):
        charges = [{"name": "Barclays Bank PLC", "created_on": "2022-06-01", "status": "outstanding", "satisfied_on": ""},
                   {"name": "Close Brothers Limited", "created_on": "2026-05-01", "status": "outstanding", "satisfied_on": ""}]
        lines = triggers.find([], charges, [{"name": "New Fd", "appointed_on": "2026-04-01"},
                                            {"name": "Old Hand", "appointed_on": "2001-01-01"}], self.TODAY)
        self.assertEqual(lines, ["new charge to Close Brothers Limited (2026-05) — new borrowing or a new bank",
                                 "new director New Fd (2026-04) — new people review providers"])
        lines = triggers.find([], charges[:1], [], self.TODAY)
        self.assertEqual(lines, ["Barclays facility from 2022-06 — on a 3–5 year term, renewal is near"])


class TestTiming(unittest.TestCase):
    def test_when_to_call(self):
        trade = {"import_months": {"202603", "202604", "202605", "202606", "202609"}, "export_months": set()}
        self.assertEqual(timing.when_to_call(trade, "2024-12-31", date(2026, 10, 19)),
                         ("year-end 31 Dec: planning Sep–Nov | imports Mar–Jun, Sep (next: Mar)", True))
        self.assertEqual(timing.when_to_call(None, "2025-03-31", date(2026, 10, 19)), ("year-end 31 Mar: planning Dec–Feb", False))
        every = {"import_months": {f"2026{m:02d}" for m in range(1, 13)}, "export_months": set()}
        self.assertEqual(timing.when_to_call(every, "", date(2026, 10, 19)), ("imports every month", False))
        self.assertEqual(timing.next_year_end("2024-02-29", date(2026, 1, 10)), date(2026, 2, 28))


class TestAccountsExtras(unittest.TestCase):
    def test_overseas_share_needs_parts_to_add_up(self):
        doc = ixbrl().decode()
        self.assertIsNone(accounts.extract_facts(doc.encode())["overseas_share"])  # Europe alone is 9.0m of 23.4m
        split = doc.replace("</xbrli:unit>\n <xbrli:unit id=\"shares\">", "</xbrli:unit>\n <xbrli:unit id=\"shares\">", 1)
        extra = """ <xbrli:context id="FY2024-UK"><xbrli:entity><xbrli:identifier scheme="x">01</xbrli:identifier>
  <xbrli:segment><xbrldi:explicitMember dimension="core:GeographicalAreasDimension">core:UnitedKingdom</xbrldi:explicitMember></xbrli:segment></xbrli:entity>
  <xbrli:period><xbrli:startDate>2024-01-01</xbrli:startDate><xbrli:endDate>2024-12-31</xbrli:endDate></xbrli:period></xbrli:context>
"""
        split = split.replace("</ix:resources>", extra + "</ix:resources>").replace(
            "</table>", '<tr><td><ix:nonFraction name="core:TurnoverRevenue" contextRef="FY2024-UK" unitRef="CUR" '
                        'scale="3">14,411</ix:nonFraction></td></tr></table>')
        self.assertAlmostEqual(accounts.extract_facts(split.encode())["overseas_share"], 9_001 / 23_412, places=3)
        # a "total of all regions" member is the whole, not a region (seen in real filings)
        total = split.replace("</ix:resources>", extra.replace("FY2024-UK", "FY2024-ALL").replace(
            "core:UnitedKingdom", "core:TotalGeographicSegmentsIncludingAnyUnallocatedAmount") + "</ix:resources>").replace(
            "</table>", '<tr><td><ix:nonFraction name="core:TurnoverRevenue" contextRef="FY2024-ALL" unitRef="CUR" '
                        'scale="3">23,412</ix:nonFraction></td></tr></table>')
        facts = accounts.extract_facts(total.encode())
        self.assertNotIn("Total", " ".join(r["region"] for r in facts["regions"]))
        self.assertAlmostEqual(facts["overseas_share"], 9_001 / 23_412, places=3)

    def test_overseas_share_last_year(self):
        doc = ixbrl().decode()
        self.assertIsNone(accounts.extract_facts(doc.encode())["overseas_share_prior"])   # no regions tagged for 2023
        ctx = lambda cid, end, member: (
            f' <xbrli:context id="{cid}"><xbrli:entity><xbrli:identifier scheme="x">01</xbrli:identifier>'
            f'<xbrli:segment><xbrldi:explicitMember dimension="core:GeographicalAreasDimension">{member}</xbrldi:explicitMember>'
            f'</xbrli:segment></xbrli:entity><xbrli:period><xbrli:startDate>{end[:4]}-01-01</xbrli:startDate>'
            f'<xbrli:endDate>{end}</xbrli:endDate></xbrli:period></xbrli:context>\n')
        cell = lambda cid, v: (f'<tr><td><ix:nonFraction name="core:TurnoverRevenue" contextRef="{cid}" unitRef="CUR" '
                               f'scale="3">{v}</ix:nonFraction></td></tr>')
        more = doc.replace("</ix:resources>", ctx("FY2024-UK", "2024-12-31", "core:UnitedKingdom")
                           + ctx("FY2023-UK", "2023-12-31", "core:UnitedKingdom") + ctx("FY2023-EU", "2023-12-31", "core:Europe")
                           + "</ix:resources>").replace(
            "</table>", cell("FY2024-UK", "14,411") + cell("FY2023-UK", "15,870") + cell("FY2023-EU", "4,000") + "</table>")
        facts = accounts.extract_facts(more.encode())
        self.assertAlmostEqual(facts["overseas_share"], 9_001 / 23_412, places=3)
        self.assertAlmostEqual(facts["overseas_share_prior"], 4_000 / 19_870, places=3)   # 20% -> 38%: growing abroad

    def test_auditor(self):
        self.assertEqual(accounts.auditor_from_text("Statutory Auditor KPMG LLP 1 Sovereign Square"), ("KPMG", "Big Four"))
        self.assertEqual(accounts.auditor_from_text("AUDITORS: Smith Cooper LLP, St Helens House"),
                         ("Smith Cooper LLP", "independent"))
        self.assertIsNone(accounts.auditor_from_text("REPORT OF THE INDEPENDENT AUDITORS TO THE MEMBERS OF ACME LIMITED"))

    def test_wallet_uses_filed_overseas_share(self):
        w = currency.wallet(40_000_000, 30_000_000, 0, 12, overseas_share=0.25)
        self.assertEqual((w["low"], w["high"]), (10_000_000, 10_000_000))  # replaces the 20–50% export band
        self.assertEqual(w["basis"], "sales abroad 25% of turnover (filed split by region)")


class TestPeople(unittest.TestCase):
    def test_corroborate(self):
        officers = [{"name": "Jane Smith", "role": "Company Secretary", "occupation": "", "appointed_on": "2019-01-01"}]
        guess = {"name": "Jane Smith", "role": "Company Secretary", "confidence": people.GUESS}
        today = date(2026, 10, 19)
        site = [{"name": "Jane Smith", "title": "Finance Director"}]
        self.assertEqual(people.corroborate(guess, officers, website_people=site, today=today),
                         {"confidence": "Verified", "sources": 2,
                          "evidence": ["Companies House: company secretary since 2019", "company website: Finance Director"]})
        # Secretary of 40 unrelated companies: a professional secretary, not the FD.
        pro = people.corroborate(guess, officers, appointments={"active": 40, "related": 1}, today=today)
        self.assertEqual(pro["confidence"], "Guess")
        self.assertIn("looks like a professional company secretary", pro["evidence"][-1])
        group = people.corroborate(guess, officers, appointments={"active": 6, "related": 5}, today=today)
        self.assertEqual(group["evidence"][-1], "officer of 5 group companies")
        # One source alone, however good, is not Verified; an old filing alone isn't current either.
        confirmed = {"name": "Jane Smith", "role": "Finance Director", "confidence": people.CONFIRMED}
        self.assertEqual(people.corroborate(confirmed, [], website_people=site, today=today)["confidence"], "Confirmed")
        old = [{"name": "Jane Smith", "title": "Finance Director", "date": "2023-01-05", "source": "gender pay gap report"}]
        self.assertEqual(people.corroborate(confirmed, [], accounts_people=site, registry_people=old,
                                            today=today)["confidence"], "Confirmed")

    def test_registry_parsing(self):
        self.assertEqual(registries.split_person("Mrs Jane Smith (Chief Financial Officer)"),
                         ("Mrs Jane Smith", "Chief Financial Officer"))
        self.assertEqual(registries.split_person("Jane Smith"), ("Jane Smith", ""))
        self.assertEqual((registries.company_number("725104"), registries.company_number("sc017664")),
                         ("00725104", "SC017664"))
        found = registries.load(date(2026, 10, 19), REGISTRY_FILES.get)
        self.assertEqual(found["00000001"], [{"name": "Mrs Jane Smith", "title": "Finance Director",
                                               "date": "2026-03-30", "source": "gender pay gap report"}])
        self.assertEqual(found["00000004"][0]["date"], "2026-06-01")

    def test_organisations_are_not_people(self):
        # Seen in a real run: an address, a news outlet, headline words and the company itself next to a title.
        for text, not_names in (("Albex House\nGroup Finance Director\nMarlow", ""),
                                ("Jollibee Group CFO conducts media briefings", ""),
                                ("Golden Acre Foods appoints new Finance Director", "Golden Acre Foods Food Manufacture"),
                                ("Ex-Tyson Foods CFO joins Acme", "Tyson Foods just-food.com"),
                                ("JBS Global CFO says prices rise", "JBS GLOBAL (UK) LIMITED TradingView")):
            with self.subTest(text=text):
                self.assertEqual(people.finance_people(text, not_names), [])
        self.assertEqual(people.finance_people("Brightwell names Jane Brightwell as CFO", "Brightwell"),
                         [{"name": "Jane Brightwell", "title": "CFO"}])

    def test_finance_people_in_text(self):
        self.assertEqual(people.finance_people("Directors J A Smith (Chairman) Jane Doe (Finance Director) Bob Jones (MD)"),
                         [{"name": "Jane Doe", "title": "Finance Director"}])
        self.assertEqual(people.finance_people("Bob Jones Managing Director Jane Smith Group CFO Ann Lee"),
                         [{"name": "Jane Smith", "title": "Group CFO"}])
        self.assertEqual(people.finance_people("Chief Financial Officer: Mr Peter O'Neil"),
                         [{"name": "Peter O'Neil", "title": "Chief Financial Officer"}])
        self.assertEqual(people.finance_people("MEET THE TEAM JOHN BROWN FINANCIAL CONTROLLER"),
                         [{"name": "John Brown", "title": "Financial Controller"}])
        self.assertEqual(people.finance_people("Head of Finance\nKaren Patel\nKaren joined us in 2019"),
                         [{"name": "Karen Patel", "title": "Head of Finance"}])
        self.assertEqual(people.finance_people("approved by the board and the Finance Director reviewed it"), [])

    def test_signatory_and_ranking(self):
        self.assertEqual(people.signatory_from_text("and signed on its behalf by: J Smith Director"), "J Smith")
        officers = [{"name": "Bob Jones", "role": "Director", "occupation": "", "appointed_on": "2001-01-01"},
                    {"name": "Jane Smith", "role": "Director", "occupation": "", "appointed_on": "2015-01-01"},
                    {"name": "Jane Smith", "role": "Company Secretary", "occupation": "", "appointed_on": "2015-01-01"}]
        accounts_people = [{"name": "J Smith", "title": "Finance Director"}]
        pick = people.choose_finance_contact(officers, accounts_people, [])
        self.assertEqual((pick["name"], pick["source"], pick["confidence"]),
                         ("Jane Smith", "filed accounts: listed as Finance Director (also a director)", "Confirmed"))
        # A company secretary or the director who signed the accounts is not a finance contact on that alone,
        # even both together: they're research clues.
        self.assertIsNone(people.choose_finance_contact(officers, [], []))
        self.assertIsNone(people.choose_finance_contact(officers, [], [], signatory="J Smith"))
        self.assertIsNone(people.choose_finance_contact(officers[:2], [], [], signatory="J Smith"))
        self.assertEqual(people.research_clues(officers, "J Smith"),
                         ["Jane Smith — company secretary and director, signed the accounts"])
        self.assertEqual(people.research_clues(officers[:2], "J Smith"), ["Jane Smith — signed the accounts"])
        # a qualified accountant on the board still counts (Likely), and isn't repeated as a clue
        pick = people.choose_finance_contact(officers[:2], [], [], qualified=[{"name": "Bob Jones", "letters": "FCA"}])
        self.assertEqual((pick["name"], pick["role"], pick["confidence"]), ("Bob Jones", "Director (FCA)", "Likely"))
        md = [{"name": "Bob Jones", "role": "Director", "occupation": "Managing Director", "appointed_on": ""}]
        self.assertEqual(people.research_clues(md, "Bob Jones"), [])   # the MD signing isn't a finance clue
        pick = people.choose_finance_contact(officers, [], [], qualified=[{"name": "Jane Smith", "letters": "ACA"}])
        self.assertEqual(people.research_clues(officers, "J Smith", pick), [])

    def test_finance_occupations_filed_on_the_register(self):
        # job titles finance people file at Companies House, all of which the role reader used to miss
        cases = {"Chief Finance Officer": "CFO", "Director Of Finance": "Finance Director",
                 "Director (Finance)": "Finance Director", "Director - Finance": "Finance Director",
                 "Finance & Operations Director": "Finance Director", "Finance And Commercial Director": "Finance Director",
                 "Financial Controller": "Financial Controller", "Group Financial Controller": "Financial Controller"}
        for occupation, label in cases.items():
            with self.subTest(occupation):
                director = {"name": "Ann Lee", "role": "Director", "occupation": occupation, "appointed_on": "2020-01-01"}
                self.assertEqual(roles.classify_role(occupation)[1], label)
                pick = people.choose_finance_contact([director], [], [])
                self.assertEqual((pick["name"], pick["source"], pick["confidence"]),
                                 ("Ann Lee", "Companies House occupation", people.CONFIRMED))
        for not_finance in ("Commercial Director", "Operations Director", "Company Director"):
            self.assertIsNone(people.choose_finance_contact(
                [{"name": "Ann Lee", "role": "Director", "occupation": not_finance, "appointed_on": ""}], [], []))

    def test_weak_contact_becomes_a_clue(self):
        row = {"finance_contact": "Ann Lee", "finance_contact_role": "Director (FCA)", "finance_contact_source": "x",
               "finance_contact_confidence": "Guess", "finance_contact_linkedin": "",
               "finance_contact_evidence": "Companies House: director since 2019; but modern slavery statement lists them as HR Director",
               "finance_contact_clues": "Sam Roe — signed the accounts"}
        out = people.weak_contact_to_clue(row)
        self.assertEqual((out["finance_contact"], out["finance_contact_confidence"], out["finance_contact_evidence"]), ("", "", ""))
        self.assertEqual(out["finance_contact_clues"], "Ann Lee (Director (FCA)) — not confirmed: modern slavery statement "
                                                       "lists them as HR Director | Sam Roe — signed the accounts")
        # a finder row (no LinkedIn column until the search step) keeps exactly its columns: the CSV writer refuses others
        finder_row = main.new_row(finance_contact="Ann Lee", finance_contact_role="Director (FCA)",
                                  finance_contact_confidence="Guess",
                                  finance_contact_evidence="but modern slavery statement lists them as HR Director")
        demoted = people.weak_contact_to_clue(finder_row)
        self.assertEqual(set(demoted), set(finder_row))
        out_path = os.path.join(tempfile.mkdtemp(), "rows.csv")
        main.write_csv([demoted], out_path)
        self.assertIn("not confirmed: modern slavery statement", open(out_path, encoding="utf-8").read())
        for keep in ("Likely", "Confirmed", "Verified"):
            self.assertEqual(people.weak_contact_to_clue({**row, "finance_contact_confidence": keep}), {**row, "finance_contact_confidence": keep})

    def test_qualified_accountants_and_news_style_names(self):
        self.assertEqual(people.qualified_people("Directors\nJ A Smith FCA\nJane Doe BSc (Hons), ACMA\nBob Jones"),
                         [{"name": "J A Smith", "letters": "FCA"}, {"name": "Jane Doe", "letters": "ACMA"}])
        self.assertEqual(people.finance_people("Acme Wines appoints Jane Smith as finance director"),
                         [{"name": "Jane Smith", "title": "Finance Director"}])
        self.assertEqual(people.finance_people("Peter Brown has been appointed Group CFO at Acme"),
                         [{"name": "Peter Brown", "title": "Group CFO"}])

    def test_news_appointments_must_name_the_company_and_be_recent(self):
        feed = """<rss><channel>
<item><title>Acme Wine appoints Jane Smith as CFO</title><pubDate>Mon, 02 Mar 2026 09:00:00 GMT</pubDate></item>
<item><title>Acme Wine hires Old Guy as finance director</title><pubDate>Mon, 02 Mar 2020 09:00:00 GMT</pubDate></item>
<item><title>Rival Ltd names Bob Ray CFO</title><pubDate>Mon, 02 Mar 2026 09:00:00 GMT</pubDate></item>
<item><title>Acme Wine: Ann Lee joins as financial controller</title><pubDate>Mon, 02 Mar 2023 09:00:00 GMT</pubDate></item>
</channel></rss>"""
        found = news.appointments("ACME WINE LIMITED", lambda url: feed, today=date(2026, 10, 20))
        self.assertEqual([(p["name"], p["confidence"]) for p in found], [("Jane Smith", "Confirmed"), ("Ann Lee", "Likely")])
        self.assertEqual(news.appointments("ACME WINE LIMITED", lambda url: None), [])

    def test_accounts_name_signatory_and_finance_people(self):
        doc = ixbrl().replace(b"</table>", b"<p>Directors: Jane Doe (Finance Director)</p><p>Signed on its behalf by "
                                           b"Jane Doe</p></table>")
        facts = accounts.extract_facts(doc)
        self.assertEqual((facts["finance_people"], facts["signatory"]),
                         ([{"name": "Jane Doe", "title": "Finance Director"}], "Jane Doe"))


class TestFxSanity(unittest.TestCase):
    def test_wanis_shaped_figure_is_a_check_not_a_fact(self):
        # Wanis Ltd (00795535), y/e 2025-06-30: "FX loss" £113.0m on £156.4m turnover, £100.5m the year before.
        doc = ixbrl(current="156,366", prior="139,600").replace(b">420<", b">113,050<").replace(b">90<", b">100,460<")
        f = accounts.extract_facts(doc)
        self.assertIsNone(f["fx_gain_loss"])
        self.assertIsNone(f["fx_gain_loss_prior"])
        self.assertIn("72% of turnover", f["fx_gain_loss_check"])
        self.assertIn("-£113.0m", f["fx_gain_loss_check"])
        self.assertNotIn("fx", [h["kind"] for h in hooks.find_hooks(f, [], [], [], today=date(2026, 10, 26))])

    def test_ordinary_figure_passes(self):
        f = accounts.extract_facts(ixbrl())   # £420k loss on £23.4m: 1.8%
        self.assertEqual((f["fx_gain_loss"], f["fx_gain_loss_check"]), (-420_000, ""))

    def test_cached_facts_are_checked_too(self):
        f = accounts.check_fx({"turnover": 10_000_000, "fx_gain_loss": 2_500_000, "fx_gain_loss_prior": None})
        self.assertIsNone(f["fx_gain_loss"])
        self.assertIn("25% of turnover", f["fx_gain_loss_check"])


class TestPdfAccounts(unittest.TestCase):
    def test_facts_from_layout_text(self):
        f = accounts.extract_facts_from_text(PDF_TEXT_05 + """
Balance sheet               2024     2023
                            £'000    £'000
Cash at bank and in hand    3,100    2,050
Net assets                 (1,400)   1,000
Turnover   2024   2023
Turnover increased by 12,000 thanks to growth in Europe and Asia markets
Auditors  Haysmacintyre LLP
Directors  Jane Smith  Finance Director
Signed on behalf of the board by J Smith Director""")
        self.assertEqual((f["turnover"], f["turnover_prior"], f["cost_of_sales"]), (31_500_000, 28_000_000, 24_000_000))
        self.assertEqual((f["cash"], f["net_assets"], f["period_end"]), (3_100_000, -1_400_000, "2024-12-31"))
        self.assertEqual((f["bankers"], f["auditor"], f["signatory"]), (["HSBC"], "Haysmacintyre", "J Smith"))
        self.assertEqual(f["finance_people"], [{"name": "Jane Smith", "title": "Finance Director"}])
        self.assertTrue(f["fx_risk_disclosed"])
        self.assertFalse(f["hedging_disclosed"])
        self.assertIsNone(accounts.extract_facts_from_text("Turnover 3 45 41\nNothing else")["turnover"])

    def test_millions_and_other_currencies(self):
        self.assertEqual(accounts.extract_facts_from_text("£m\nRevenue  4  182.4  170.1")["turnover"], 182_400_000)
        self.assertIsNone(accounts.extract_facts_from_text("€'000\nRevenue  4  82,400  70,100")["turnover"])

    @unittest.skipUnless(pdf.available(), "pdftotext not installed")
    def test_pdftotext_reads_a_real_pdf(self):
        text, how = pdf.to_text(make_pdf(["Profit and loss account for the year ended 31 March 2025", "",
                                          "                    2025       2024", "                   GBP'000    GBP'000",
                                          "Turnover      3     45,123     41,000"] + ["Notes to the accounts"] * 30))
        self.assertEqual(how, "pdf")
        self.assertIn("45,123", text)
        self.assertEqual(accounts.extract_facts_from_text(text.replace("GBP", "£"))["turnover"], 45_123_000)
        self.assertEqual(pdf.to_text(b"not a pdf"), ("", ""))


class TestWebsite(unittest.TestCase):
    def test_domains_and_confirmation(self):
        self.assertEqual(website.candidate_domains("ACME WINE IMPORTERS LIMITED")[:3],
                         ["https://www.acmewineimporters.co.uk/", "https://www.acmewineimporters.com/",
                          "https://www.acme-wine-importers.co.uk/"])
        self.assertEqual(website.confirms_company("Registered in England No. 1234567", "01234567", "X LTD"), "high")
        self.assertEqual(website.confirms_company("Tel 0123 4567 or 01234567890", "01234567", "X LTD"), "")
        self.assertEqual(website.confirms_company("(c) Acme Wine Importers Limited", "09", "ACME WINE IMPORTERS LIMITED"),
                         "medium")

    def test_address_printed_in_accounts_is_tried_first(self):
        self.assertEqual(website.addresses_in_text("Registered office ... www.Acme-Group.co.uk | www.gov.uk/x | "
                                                    "visit www.acme-group.co.uk"), ["https://www.acme-group.co.uk/"])
        sites = {"https://www.acme-group.co.uk/": ("https://www.acme-group.co.uk/", "Acme Wine Limited, company 1234567")}
        found = website.look_up_many([("01234567", "ACME WINE LIMITED", ["https://www.acme-group.co.uk/"])], sites.get)
        self.assertEqual(found["01234567"]["website"], "https://www.acme-group.co.uk/")  # not guessable from the name

    def test_lookalike_domain_is_rejected_and_robots_respected(self):
        sites = {"https://www.acmewine.co.uk/": ("https://www.acmewine.co.uk/",
                                                 '<a href="/team">Team</a> Some other Acme, Tel 01234 567890'),
                 "https://www.acmewine.co.uk/team": ("https://www.acmewine.co.uk/team", "Jo Bloggs, Finance Director")}
        self.assertEqual(website.look_up("01234567", "ACME WINE LIMITED", sites.get, pause=0)["website"], "")
        sites["https://www.acmewine.co.uk/"] = ("https://www.acmewine.co.uk/", '<a href="/team">Team</a> Company no 1234567')
        sites["https://www.acmewine.co.uk/robots.txt"] = ("https://www.acmewine.co.uk/robots.txt", "User-agent: *\nDisallow: /team")
        found = website.look_up("01234567", "ACME WINE LIMITED", sites.get, pause=0)
        self.assertEqual((found["website"], found["confidence"], found["people"]), ("https://www.acmewine.co.uk/", "high", []))


class TestWebsiteSitemap(unittest.TestCase):
    def test_team_page_found_through_the_sitemap(self):
        home = "https://www.acmewine.co.uk/"
        index = ('<sitemapindex><sitemap><loc>https://www.acmewine.co.uk/post-sitemap.xml</loc></sitemap>'
                 '<sitemap><loc>https://www.acmewine.co.uk/page-sitemap.xml</loc></sitemap></sitemapindex>')
        pages = ('<urlset><url><loc>https://www.acmewine.co.uk/shop</loc></url>'
                 '<url><loc>https://acmewine.co.uk/about-us/our-leadership-team/</loc></url></urlset>')
        sites = {home: (home, "Acme Wine Limited, company 1234567. <a href='/shop'>Shop</a>"),
                 home + "robots.txt": (home + "robots.txt", "User-agent: *\nSitemap: https://www.acmewine.co.uk/sitemap_index.xml"),
                 home + "sitemap_index.xml": ("", index), home + "page-sitemap.xml": ("", pages),
                 "https://acmewine.co.uk/about-us/our-leadership-team/": ("", "Jo Bloggs, Finance Director")}
        asked = []
        fetcher = lambda url: asked.append(url) or sites.get(url)
        found = website.look_up("01234567", "ACME WINE LIMITED", fetcher, pause=0)
        self.assertEqual(found["people"], [{"name": "Jo Bloggs", "title": "Finance Director"}])
        self.assertNotIn(home + "post-sitemap.xml", asked)        # only the pages sitemap of the index
        # a team page linked from the homepage: no sitemap read
        sites[home] = (home, "Acme Wine Limited, company 1234567. <a href='/our-team'>Our team</a>")
        asked.clear()
        website.look_up("01234567", "ACME WINE LIMITED", fetcher, pause=0)
        self.assertFalse(any("sitemap" in u for u in asked))


class TestWebsiteNeverStopsTheRun(unittest.TestCase):
    def test_relative_sitemap_address_and_bad_sites(self):
        # The 29 and 30 Oct finder runs died on "Sitemap: /sitemap.xml" in a robots.txt ("unknown url type").
        self.assertIsNone(website.fetch("/sitemap.xml"))
        home = "https://www.acmewine.co.uk/"
        sites = {home: (home, "Acme Wine Limited, company 1234567"),
                 home + "robots.txt": (home + "robots.txt", "User-agent: *\nSitemap: /sitemap.xml"),
                 home + "sitemap.xml": ("", "<urlset><url><loc>/about/our-team</loc></url></urlset>"),
                 home + "about/our-team": ("", "Jo Bloggs, Finance Director")}
        asked = []
        found = website.look_up("01234567", "ACME WINE LIMITED", lambda u: asked.append(u) or sites.get(u), pause=0)
        self.assertIn(home + "sitemap.xml", asked)
        self.assertEqual(found["people"], [{"name": "Jo Bloggs", "title": "Finance Director"}])

        def broken(url):
            raise ValueError(f"unknown url type: {url!r}")
        out = website.look_up_many([("01234567", "ACME WINE LIMITED")], broken)
        self.assertEqual(out["01234567"]["website"], "")             # that company skipped, the run carries on

    def test_malformed_links_relative_child_sitemaps_and_robots(self):
        home = "https://www.acmewine.co.uk/"
        # a link urllib can't parse is skipped, not fatal for the company
        self.assertEqual(website.team_links("<a href='http://[oops'>Team</a><a href='/team'>Team</a>", home),
                         [home + "team"])
        sites = {home: (home, "Acme Wine Limited, company 1234567"),
                 home + "robots.txt": (home + "robots.txt", "User-agent: *\nSitemap: /maps/index.xml"),
                 home + "maps/index.xml": (home + "maps/index.xml",
                                           "<sitemapindex><sitemap><loc>pages.xml</loc></sitemap></sitemapindex>"),
                 home + "maps/pages.xml": ("", "<urlset><url><loc>/about/our-team?a=1&amp;b=2</loc></url></urlset>"),
                 home + "about/our-team?a=1&b=2": ("", "Jo Bloggs, Finance Director")}
        found = website.look_up("01234567", "ACME WINE LIMITED", sites.get, pause=0)
        self.assertEqual(found["people"], [{"name": "Jo Bloggs", "title": "Finance Director"}])
        # /sitemap.xml (not named by robots.txt) is not read when robots.txt disallows it
        sites[home + "robots.txt"] = (home + "robots.txt", "User-agent: *\nDisallow: /sitemap.xml")
        asked = []
        website.look_up("01234567", "ACME WINE LIMITED", lambda u: asked.append(u) or sites.get(u), pause=0)
        self.assertNotIn(home + "sitemap.xml", asked)


class TestReviewFixes(unittest.TestCase):
    def test_royal_bank_of_scotland_is_natwest(self):
        self.assertEqual(banks.classify("THE ROYAL BANK OF SCOTLAND PLC"), ("NatWest", "high-street"))
        self.assertEqual(banks.classify("BANK OF SCOTLAND PLC"), ("Lloyds", "high-street"))

    def test_uk_parent_registered_at_companies_house_is_not_abroad(self):
        for country in ("Companies House", "Register Of Companies For England And Wales",
                        "United Kingdom (England And Wales)", "England, United Kingdom"):
            parent = [{"kind": "corporate", "name": "ACME HOLDINGS LIMITED", "country": country}]
            got = qualify.assess(parent, {}, {"confidence": "High"}, "", 6, False, "", "")
            self.assertNotEqual(got["qualified"], "Out", country)
        abroad = [{"kind": "corporate", "name": "ACME GMBH", "country": "Germany"}]
        self.assertEqual(qualify.assess(abroad, {}, {"confidence": "High"}, "", 6, False, "", "")["qualified"], "Check")
        self.assertFalse(signals.is_uk("New South Wales, Australia"))

    def test_fx_provider_charge_in_capitals(self):
        charge = {"name": "EBURY PARTNERS UK LIMITED", "created_on": "2025-01-01", "status": "outstanding",
                  "classification": "", "particulars": "", "floating_all": False, "floating": False}
        self.assertEqual(incumbent.columns({}, [charge], date(2026, 10, 30))["fx_today"], "Uses an FX provider: Ebury")
        self.assertIsNone(incumbent._PROVIDER_RE.search("we keep a clear currency policy"))   # prose: proper names only

    def test_companies_house_timeouts_never_escape(self):
        with mock.patch.object(companies_house.urllib.request, "urlopen", side_effect=TimeoutError("read timed out")), \
                mock.patch.object(companies_house.time, "sleep"):
            self.assertIsNone(companies_house._get("https://api.example/x", {}, "k"))

    def test_news_headline_must_name_the_company(self):
        feed = """<rss><channel><item><title>Rival Ltd appoints Jane Smith as CFO</title>
<description>Rival Ltd appoints Jane Smith as CFO - Acme Wine results out</description>
<pubDate>Mon, 02 Mar 2026 09:00:00 GMT</pubDate></item></channel></rss>"""
        self.assertEqual(news.appointments("ACME WINE LIMITED", lambda url: feed, today=date(2026, 10, 20)), [])

    def test_accountant_on_the_board_is_likely_and_after_named_titles(self):
        accountant = [{"name": "Pat Jones", "role": "Director", "occupation": "Chartered Accountant", "appointed_on": "2015"}]
        alone = people.choose_finance_contact(accountant, [], [])
        self.assertEqual((alone["name"], alone["confidence"]), ("Pat Jones", "Likely"))
        self.assertEqual(people.choose_finance_contact(accountant, [], [{"name": "Jo Bell", "title": "Finance Manager"}])["name"],
                         "Jo Bell")


class TestRenewalWindowOneRule(unittest.TestCase):
    def test_hook_and_trigger_agree(self):
        today = date(2026, 10, 30)
        self.assertFalse(triggers.in_renewal_window("2024-10-01", today))   # 2 years: too new
        self.assertTrue(triggers.in_renewal_window("2023-06-01", today))    # 3.4 years
        self.assertTrue(triggers.in_renewal_window("2021-05-01", today))    # 5.5 years: overdue, still in
        self.assertFalse(triggers.in_renewal_window("2019-01-01", today))   # 7.8 years: long since renewed
        self.assertFalse(triggers.in_renewal_window("", today))
        hsbc = {"name": "HSBC UK BANK PLC", "created_on": "2021-05-01", "status": "outstanding", "classification": "",
                "particulars": "", "floating_all": True, "floating": True}
        events = triggers.find([], [hsbc], [], today)
        hooks_found = [h["kind"] for h in hooks.find_hooks({}, [], [hsbc], [], today=today)]
        self.assertTrue(any("renewal is near" in e for e in events))
        self.assertIn("bank_since", hooks_found)


class TestFormerFinanceDirector(unittest.TestCase):
    def test_kept_from_the_same_officers_call(self):
        items = {"items": [
            {"name": "ROE, Sam", "officer_role": "director", "occupation": "Managing Director", "appointed_on": "2001-01-01"},
            {"name": "LEE, Amy", "officer_role": "director", "occupation": "Finance Director", "appointed_on": "2015-01-01",
             "resigned_on": "2026-03-31"},
            {"name": "OLD, Bob", "officer_role": "director", "occupation": "Sales Director", "resigned_on": "2025-01-01"},
            {"name": "SEC, Pat", "officer_role": "secretary", "occupation": "Chief Financial Officer", "resigned_on": "2024-01-01"},
        ]}
        with mock.patch.object(companies_house, "_get", return_value=items), mock.patch.object(companies_house, "_throttle"):
            active, former = companies_house.get_officers_and_former("01234567", "k")
        self.assertEqual([o["name"] for o in active], ["Sam Roe"])
        self.assertEqual(former, [{"name": "Amy Lee", "occupation": "Finance Director", "resigned_on": "2026-03-31"}])
        # the no-FD flag stands down when the company had an FD on the board
        row = {"finance_contact_role": "Finance Manager", "turnover_gbp": "30000000"}
        self.assertTrue(confirm.no_fd_reason(row))
        self.assertEqual(confirm.no_fd_reason({**row, "former_finance_director": "Amy Lee (Finance Director), left the board 2026-03-31"}), "")


class TestRoles(unittest.TestCase):
    PEOPLE = [
        {"name": "A", "occupation": "Company Director", "appointed_on": "2001-01-01"},
        {"name": "B", "occupation": "Managing Director", "appointed_on": "2010-01-01"},
        {"name": "C", "occupation": "Chief Financial Officer", "appointed_on": "2022-01-01"},
    ]

    def test_classify(self):
        self.assertEqual(roles.classify_role("Finance Director"), (1, "Finance Director"))
        self.assertEqual(roles.classify_role("Chartered Accountant"), (1, "Accountant"))
        self.assertEqual(roles.classify_role("Company Director"), (3, "Director"))
        self.assertIsNone(roles.classify_role(""))

    def test_finance_and_lead(self):
        finance = roles.pick_finance_director(self.PEOPLE)
        self.assertEqual(finance["name"], "C")
        self.assertEqual(roles.pick_lead_director(self.PEOPLE, exclude=finance)["name"], "B")
        self.assertIsNone(roles.pick_finance_director(self.PEOPLE[:2]))
        self.assertEqual(roles.pick_lead_director([self.PEOPLE[0]])["name"], "A")
        self.assertIsNone(roles.pick_lead_director([]))


class TestRequestOptions(unittest.TestCase):
    def test_valid(self):
        opts = main.options_from_request({"niches": "european-wine-importers, spirits-importers", "max_per_sic": "5",
                                          "min_turnover": 20_000_000, "turnover_check": False, "max_enrich": 50})
        self.assertEqual(opts, {"niche_ids": ["european-wine-importers", "spirits-importers"], "max_per_sic": 5,
                                "min_turnover": 20_000_000, "turnover_check": False, "max_enrich": 50})
        self.assertEqual(main.options_from_request({})["min_turnover"], 20_000_000)
        self.assertEqual(main.options_from_request({"own_bank": " Barclays "})["own_bank"], "Barclays")

    def test_invalid(self):
        for body in ([], {"niches": ["no-such-niche"]}, {"max_per_sic": 0}, {"max_enrich": "lots"},
                     {"min_turnover": -1}, {"niches": 7}):
            with self.subTest(body=body), self.assertRaises(ValueError):
                main.options_from_request(body)


def search_answer(*results):
    """A Search1API JSON answer: (url, title, snippet) results, in its REST shape."""
    return json.dumps({"results": [{"title": t, "link": u, "snippet": s} for u, t, s in results]})


BRIGHTWELL = "L.J. BRIGHTWELL AND SON LIMITED"
ALAN = ("https://uk.linkedin.com/in/whitfieldsam", "Sam Whitfield - Finance Director at LJ Brightwell & Son Limited",
        "I am involved in a wide range of corporate finance transactions.")
DANIEL = ("https://uk.linkedin.com/in/daniel-brightwell-1", "Daniel Brightwell - Managing Director, Farmer at LJ ...",
          "Managing Director. LJ Brightwell & Son Ltd. Jan 2000 - Present")
COMPANY_PAGE = ("https://uk.linkedin.com/company/l-j-brightwell", "L J Brightwell & Son Limited | LinkedIn",
                "Nina Turner. Head of Finance, L J Brightwell & So Ltd ; Sam Whitfield. Finance Director at LJ Brightwell & Son…")


class TestMostSeniorFinanceContact(unittest.TestCase):
    def test_titles_and_order(self):
        for title in ("VP, Finance", "V.P. Finance", "Director – Finance", "Group FD", "Finance & Operations Director"):
            self.assertTrue(people.is_finance_director(title), title)
        for title in ("Financial Controller", "Chief Accountant", "Finance Manager", "Director", "Accountant"):
            self.assertFalse(people.is_finance_director(title), title)
        self.assertTrue(people.is_finance_title("Chief Accountant"))
        page = "Our team: Jane Smith, Finance Manager. John Brown, Finance Director. Amy Lee, Financial Controller."
        self.assertEqual([p["name"] for p in people.finance_people(page)], ["John Brown", "Amy Lee", "Jane Smith"])

    def test_most_senior_across_sources_not_the_first_source(self):
        officers = [{"name": "Pat Jones", "role": "Director", "occupation": "Finance Manager", "appointed_on": "2015-01-01"},
                    {"name": "Sam Roe", "role": "Director", "occupation": "Managing Director", "appointed_on": "2001-01-01"}]
        website = [{"name": "John Brown", "title": "Finance Director"}]
        accounts = [{"name": "Amy Lee", "title": "Financial Controller"}]
        # the board "Finance Manager" no longer stops the search: the website's FD wins
        pick = people.choose_finance_contact(officers, accounts, website)
        self.assertEqual((pick["name"], pick["role"], pick["source"]), ("John Brown", "Finance Director", "company website: listed as Finance Director"))
        # a controller elsewhere ties with a board director filed with a finance occupation: the board director stays
        pick = people.choose_finance_contact(officers, accounts, [])
        self.assertEqual((pick["name"], pick["source"]), ("Pat Jones", "Companies House occupation"))
        # a board FD is taken straight away
        fd = [{**officers[0], "occupation": "Finance Director"}, officers[1]]
        self.assertEqual(people.choose_finance_contact(fd, accounts, website)["name"], "Pat Jones")
        # with no finance director on the board, the most senior title any source gives
        plain = [{**officers[0], "occupation": "Director"}, officers[1]]
        self.assertEqual(people.choose_finance_contact(plain, accounts, [{"name": "Jo Bell", "title": "Finance Manager"}])["name"],
                         "Amy Lee")


class TestConfirmation(unittest.TestCase):
    ROW = {"company_number": "01182857", "company_name": BRIGHTWELL, "untapped_reasons": "x",
           "finance_contact": "Daniel James Brightwell", "finance_contact_role": "Director",
           "finance_contact_confidence": "Guess", "finance_contact_evidence": "Companies House: director since 2001"}

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        patcher = mock.patch.object(profiles, "CACHE_DIR", tmp.name)  # never the real cache
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_reading_search_results(self):
        results = profiles.parse(search_answer(ALAN, DANIEL, COMPANY_PAGE,
                                               ("https://pe.linkedin.com/company/l-j-brightwell", COMPANY_PAGE[1], COMPANY_PAGE[2]),
                                               ("https://uk.linkedin.com/in/jeff", "Jeff Brightwell - Chief Executive - Berkeley DeVeer", "")))
        self.assertEqual(len(results), 4)  # the second country copy of the company page is dropped
        found = {p["name"]: p for p in profiles.people_in_results(results, BRIGHTWELL)}
        self.assertEqual(sorted(found), ["Daniel Brightwell", "Nina Turner", "Sam Whitfield"])  # not the namesake
        self.assertEqual((found["Sam Whitfield"]["title"], found["Sam Whitfield"]["url"]), ("Finance Director", ALAN[0]))
        self.assertEqual(found["Daniel Brightwell"]["title"], "Managing Director, Farmer")
        self.assertEqual(found["Nina Turner"]["title"], "Head of Finance")
        # The MCP's shape (url/text) reads the same; something else is not a results answer.
        mcp = json.dumps({"results": [{"title": ALAN[1], "url": ALAN[0], "text": ALAN[2]}]})
        self.assertEqual(profiles.parse(mcp), [ALAN])
        self.assertIsNone(profiles.parse('{"error": "insufficient credits"}'))
        self.assertEqual(profiles.queries_for(BRIGHTWELL)[0], "L.J. Brightwell And Son finance director")

    def test_other_sites_and_roles(self):
        board = ("https://www.cjlang.co.uk/about-us/directors", "Board of Directors & Executives - CJ Lang",
                 "Finance Director Chris Hale Finance Director Frank McCarron, Company Owned Stores Director")
        org = ("https://rocketreach.co/cj-lang", "CJ Lang & Son Limited Management Team",
               "The CJ Lang & Son Limited management team includes. Chris Hale (Financial Director), and Paula Middleton.")
        found = profiles.people_in_results(profiles.parse(search_answer(board, org)), "C.J. LANG & SON LIMITED")
        self.assertEqual([(p["name"], p["sites"]) for p in found], [("Chris Hale", ["cjlang.co.uk", "rocketreach.co"])])
        about = ("https://forrestfoods.com/about-us", "About Us - Forrest Fresh Foods",
                 "Chris Dalton. Managing Director ; Shona Dalton. Accounts Director")
        mine = ("https://uk.linkedin.com/in/chris-dalton", "Chris Dalton - Forrest Fresh Foods Ltd | LinkedIn", "")
        found = {p["name"]: p for p in profiles.people_in_results(profiles.parse(search_answer(mine, about)),
                                                                  "FORREST FRESH FOODS LIMITED")}
        self.assertEqual(found["Chris Dalton"]["title"], "Managing Director")  # headline was only the employer

    def test_namesakes_and_headline_words_are_not_people(self):
        # The company's name must appear as a phrase: "Forrest" alone is another firm.
        self.assertEqual(profiles.company_phrases("MORRIS & SON (LEEDS) LIMITED"), ["morris and son"])
        self.assertEqual(profiles.company_phrases(BRIGHTWELL), ["lj brightwell"])
        self.assertEqual(profiles.company_phrases("DUNNS FOOD & DRINKS LIMITED"), ["dunns food and drinks", "dunns food"])
        self.assertTrue(profiles.mentions_company("Finance Director at L J Brightwell & Son", BRIGHTWELL))
        self.assertTrue(profiles.mentions_company("Our team", "BRINDISA LIMITED", "https://www.brindisa.com/team"))
        other = ("https://www.linkedin.com/in/sg", "Scott Harlow - Chief Financial Officer - Forrest Lumber | LinkedIn", "")
        abroad = ("https://kr.linkedin.com/in/jr", "Jisoo Han - CFO at Korea Foods | LinkedIn", "")
        junk = ("https://news.example.com/x", "Brand Factory IPO Divisional CFO",
                "Brand Factory Vice President, Chief Financial Officer")
        dunns = ("https://news.example.com/y", "Scottish wholesale moves",
                 "Dunns Food & Drinks Gordon Wallace, Finance Manager. " + "Elsewhere in the trade... " * 6 +
                 "Brand Factory named Jane Doe as Finance Director.")
        ron = ("https://www.linkedin.com/in/ray-holt", "Ray Holt, MBA - Chief Financial Officer - Lomond Fine Foods", "")
        stop = ("https://uk.linkedin.com/company/brindisa", "Brindisa | LinkedIn",
                "Finance Director Ratnesh Bagdai. Linton Rees, Head Chef")
        results = profiles.parse(search_answer(other, abroad, junk, dunns, ron, stop))
        self.assertEqual(profiles.people_in_results(results, "FORREST FRESH FOODS LIMITED"), [])
        self.assertEqual(profiles.people_in_results(results, "KOREA FOODS COMPANY LIMITED"), [])
        self.assertEqual([p["name"] for p in profiles.people_in_results(results, "BRAND FACTORY LIMITED")],
                         ["Jane Doe"])  # not the Dunns person named earlier in the same round-up
        self.assertEqual([p["name"] for p in profiles.people_in_results(results, "DUNNS FOOD & DRINKS LIMITED")],
                         ["Gordon Wallace"])
        self.assertEqual([p["name"] for p in profiles.people_in_results(results, "LOMOND FINE FOODS LIMITED")],
                         ["Ray Holt"])
        self.assertEqual([p["name"] for p in profiles.people_in_results(results, "BRINDISA LIMITED")],
                         ["Ratnesh Bagdai"])

    def test_trading_name_sites_letters_and_past_jobs(self):
        own = ("https://www.brightwellseggs.co.uk/news", "News - Brightwell´s Eggs",
               "Brightwell’s Eggs finance director scoops top award. Sam Whitfield, our finance director, has been recognised")
        self.assertEqual([(p["name"], p["title"]) for p in profiles.people_in_results([own], BRIGHTWELL)],
                         [("Sam Whitfield", "Finance Director")])   # the company's site under its trading name
        cff = "CLASSIC FINE FOODS UK LIMITED"
        site = ("https://classicfinefoods.co.uk/about-us", "Classic Fine Foods",
                "#### Kolitha Wickramasekera Finance & Administration Director Kolitha brings over 20 years")
        leaver = ("https://uk.linkedin.com/in/hg", "Arjun Mehta -FCCA - Director of Finance and ...",
                  "Headline: Director of Finance and Administration at Classic Fine Foods UK Ltd Available "
                  "Immediately Location: London")
        moved = ("https://uk.linkedin.com/in/mi", "Petra K. - Petra Kovacs FCCA",
                 "## Experience - Financial Controller at Finalto (Feb 2025 to present) - Finance Manager at "
                 "Classic Fine Foods UK (2019 to 2021)")
        moved2 = ("https://uk.linkedin.com/in/mi2", "Jo Smith - Accountant",
                  "## Experience - Financial Controller at Finalto (Feb 2025 to present) - Finance Manager at "
                  "Classic Fine Foods UK (2019 to 2021)")
        found = {p["name"]: p for p in profiles.people_in_results(profiles.parse(search_answer(site, leaver, moved, moved2)), cff)}
        self.assertEqual(sorted(found), ["Arjun Mehta", "Jo Smith", "Kolitha Wickramasekera"])  # not "Petra I"
        self.assertEqual(found["Kolitha Wickramasekera"]["title"], "Finance & Administration Director")
        self.assertFalse(found["Arjun Mehta"]["current"])   # open to work
        self.assertFalse(found["Jo Smith"]["current"])          # works elsewhere now
        directory = ("https://leadiq.com/c/hyperama", "Hyperama Company Overview",
                     "Mobile Phone Email Finance Director at Hyperama F. P. Finance Director")
        self.assertEqual(profiles.people_in_results([directory], "HYPERAMA PLC"), [])
        self.assertEqual(profiles.clean_person("Photo' Chris Hale", "C.J. LANG & SON LIMITED"), "Chris Hale")
        self.assertEqual(profiles.clean_person("Jim Rowan Jim Rowan", "DUNNS FOOD & DRINKS LIMITED"), "Jim Rowan")
        self.assertEqual(people.finance_people("Mr. Joaquim Bauló Miralles - Chief Financial Officer"),
                         [{"name": "Joaquim Bauló Miralles", "title": "Chief Financial Officer"}])

    def test_finance_director_over_controller(self):
        fc = ("https://uk.linkedin.com/in/ds", "Ravi Sandhu - Financial Controller at Natco Foods", "")
        fd = ("https://www.natcofoods.com/team", "Our team - Natco Foods", "Amit Parekh, Finance Director")
        asked = []

        def fetcher(query, key):
            asked.append(query)
            return search_answer(fc, fc) if len(asked) == 1 else search_answer(fd)
        found, _ = profiles.finance_team_many([("00782674", "NATCO FOODS LIMITED")], fetcher=fetcher, pause=0, key="k")
        self.assertEqual(len(asked), 2)   # a controller alone: the second wording looks for the FD
        row = {**self.ROW, "company_name": "NATCO FOODS LIMITED"}
        row, _ = confirm.confirm_row(row, found["00782674"])
        self.assertEqual((row["finance_contact"], row["finance_contact_role"]), ("Amit Parekh", "Finance Director"))
        row, _ = confirm.confirm_row({**self.ROW, "company_name": "NATCO FOODS LIMITED"},
                                     profiles.people_in_results(profiles.parse(search_answer(fc)), "NATCO FOODS LIMITED"))
        self.assertIn("no finance director named", row["search_check"])
        self.assertTrue(people.is_finance_director("Finance & Administration Director"))
        self.assertFalse(people.is_finance_director("Financial Controller"))

    def test_trading_names(self):
        tradelink = "THE TRADELINK INTERNATIONAL GROUP LIMITED"
        about = ("The TradeLink International Group Ltd, trading as The BakeRite Company, is an experienced importer "
                 "and distributor.")
        self.assertEqual(profiles.trading_names(about, tradelink), ["The BakeRite Company"])
        self.assertEqual(profiles.trading_names("Acme Foods Ltd t/a Sunny Snacks Ltd.", "ACME FOODS LIMITED"),
                         ["Sunny Snacks"])
        self.assertEqual(profiles.trading_names("Acme Foods Limited, trading as Acme Foods.", "ACME FOODS LIMITED"), [])
        self.assertEqual(profiles.trading_names("trading as normal throughout the year", "ACME FOODS LIMITED"), [])
        # the auditor's trading name is not the company's; a name stops at a line break
        self.assertEqual(profiles.trading_names("Sterling Audit Services Limited trading as Sterling Chartered "
                                                "Accountants and Statutory Auditors", "SHANA FOODS LIMITED"), [])
        self.assertEqual(profiles.trading_names("trading as Noble\n\t\tStrategic Report", "VILLAGE LIMITED"), ["Noble"])

    def test_common_first_word_is_not_the_companys_website(self):
        def own(name, site):
            return profiles._own_site(f"https://{site}", profiles.company_phrases(name))
        self.assertFalse(own("VILLAGE QUALITY PRODUCTS LIMITED", "villagemd.com"))   # a US healthcare firm
        self.assertFalse(own("HT DRINKS LTD", "drinks.com"))
        self.assertTrue(own("L.J. BRIGHTWELL AND SON LIMITED", "brightwellseggs.co.uk"))
        self.assertTrue(own("FAYREFIELD FOODS LIMITED", "fayrefield.com"))

    def test_search_under_the_trading_name(self):
        tradelink = "THE TRADELINK INTERNATIONAL GROUP LIMITED"
        about = ("https://bakerite.co.uk/about-us/", "About Us - The BakeRite Company",
                 "The TradeLink International Group Ltd, trading as The BakeRite Company, is an experienced importer.")
        fd = ("https://uk.linkedin.com/in/pat-lane", "Pat Lane - Finance Director at The BakeRite Company", "")
        left = ("https://uk.linkedin.com/in/sam-moss", "Sam Moss - Finance & Operations Director at Plant Plan",
                "Experience: Plant Plan ... Group Chief Financial Officer. The BakeRite Company. Apr 2025 - Jul 2026")
        asked = []

        def fetcher(query, key):
            asked.append(query)
            return search_answer(about) if len(asked) == 1 else search_answer(fd, left)
        found, _ = profiles.finance_team_many([("06629663", tradelink)], fetcher=fetcher, pause=0, key="k")
        self.assertEqual(asked[1], "The BakeRite Company finance director")
        self.assertEqual(len(asked), 2)   # the FD turned up under the trading name: no third search
        team = {p["name"]: p for p in found["06629663"]}
        self.assertTrue(team["Pat Lane"]["current"])
        self.assertFalse(team["Sam Moss"]["current"])   # the headline puts them at another company now
        row, outcome = confirm.confirm_row({**self.ROW, "company_name": tradelink, "finance_contact": "",
                                            "finance_contact_confidence": ""}, found["06629663"])
        self.assertEqual((row["finance_contact"], outcome), ("Pat Lane", "found where we had nobody"))
        self.assertIn("under trading name The BakeRite Company", row["search_check"])
        # a trading name from the accounts is searched even when the first results don't mention it
        asked.clear()
        found, _ = profiles.finance_team_many([("1", "ACME FOODS LIMITED", ["Sunny Snacks"])],
                                              fetcher=lambda q, k: asked.append(q) or search_answer(), pause=0, key="k")
        self.assertEqual(asked, ["Acme Foods finance director", "Sunny Snacks finance director",
                                 '"Acme Foods" CFO OR FD OR "director of finance" OR "head of finance"',
                                 # nobody in finance: the controller / finance manager wording, after every company
                                 '"Acme Foods" "financial controller" OR "finance manager" OR "chief accountant" '
                                 'OR "head of accounts"'])

    def test_controller_wording_only_after_every_company_had_its_searches(self):
        asked = []
        controller = ("https://uk.linkedin.com/in/kim-roe", "Kim Roe - Financial Controller at Acme Foods Limited", "")

        def fetcher(query, key):
            asked.append(query)
            return search_answer(controller) if "financial controller" in query and "Acme" in query else search_answer()
        companies = [("1", "ACME FOODS LIMITED"), ("2", "BETA BAKES LIMITED")]
        found, status = profiles.finance_team_many(companies, fetcher=fetcher, pause=0, key="k")
        self.assertEqual([q.split('"')[1] if q.startswith('"') else q for q in asked],
                         ["Acme Foods finance director", "Acme Foods", "Beta Bakes finance director", "Beta Bakes",
                          "Acme Foods", "Beta Bakes"])
        self.assertIn("financial controller", asked[4])
        self.assertEqual([p["name"] for p in found["1"]], ["Kim Roe"])
        self.assertEqual(found["2"], [])
        # a tight budget goes on each company's own searches first: no controller wording at all
        asked.clear()
        for f in os.listdir(profiles.CACHE_DIR):
            os.remove(os.path.join(profiles.CACHE_DIR, f))
        found, status = profiles.finance_team_many(companies, fetcher=fetcher, pause=0, key="k", max_searches=4)
        self.assertEqual(len(asked), 4)
        self.assertFalse(any("financial controller" in q for q in asked))
        self.assertEqual(status, "budget of 4 searches reached")

    def test_own_website_from_earlier_search_results(self):
        profiles._store("Acme Foods finance director", search_answer(
            ("https://uk.linkedin.com/in/kim-roe", "Kim Roe - Acme Foods Limited", ""),
            ("https://find-and-update.company-information.service.gov.uk/company/1", "ACME FOODS LIMITED", ""),
            ("https://www.endole.co.uk/company/1/acme-foods", "Acme Foods Limited - Endole", ""),
            ("https://www.acmefoods.co.uk/about/team", "Our team", ""),
            ("https://www.snackdistributors.com/brands", "Acme Foods Limited - brands we carry", "")))
        # a stockist's page naming the company isn't its website
        self.assertEqual(profiles.own_sites_in_cache("ACME FOODS LIMITED"), ["https://www.acmefoods.co.uk/"])
        self.assertEqual(profiles.own_sites_in_cache("BETA BAKES LIMITED"), [])   # nothing cached: no search made

    def test_provider_checks_say_why_without_results(self):
        answers = {"api.search1api.com": (200, '{"error": "Invalid API key"}'), "api.tavily.com": (401, ""),
                   "api.exa.ai": (200, json.dumps({"results": [{"title": "t", "url": "u", "text": "s"}]}))}
        env = {"SEARCH1API_KEY": "a", "TAVILY_API_KEY": "b", "EXA_API_KEY": "c"}
        with mock.patch.dict(os.environ, env), \
                mock.patch.object(profiles, "_post", lambda url, h, b: answers[url.split("/")[2]]):
            status = profiles.check_providers()
        self.assertEqual(status, {"search1api": "HTTP 200 without results (keys: error; Invalid API key)",
                                  "tavily": "HTTP 401", "exa": "ok (1 results)"})
        self.assertEqual(profiles.describe_failure(0, ""), "timeout or network error")
        self.assertEqual(profiles.describe_failure(403, '{"message": "Invalid API key"}'), "HTTP 403 (Invalid API key)")
        self.assertIn("likely blocked", profiles.describe_failure(403, "<!DOCTYPE html><html><title>Attention</title>"))

    def test_most_named_person_replaces_a_guess(self):
        found = [{"name": "Old Cfo", "title": "Chief Financial Officer", "url": "", "current": True,
                  "sites": ["news.example.com"], "source": "news.example.com"},
                 {"name": "Sam Whitfield", "title": "Finance Director", "url": ALAN[0], "current": True,
                  "sites": ["linkedin.com", "ljbrightwell.co.uk"], "source": profiles.LINKEDIN}]
        row, outcome = confirm.confirm_row(dict(self.ROW), found)
        self.assertEqual((row["finance_contact"], row["finance_contact_confidence"], outcome),
                         ("Sam Whitfield", "Verified", "replaced the guess"))

    def test_providers_rotate_retry_and_keep_allowances(self):
        calls = []
        blips = iter([(0, ""), (503, "")])      # Tavily: a timeout and a server error, then fine

        def post(url, headers, body):
            calls.append(url.split("/")[2])
            if "search1api" in url:
                return 200, '{"error": "insufficient credits"}'   # out of credit: next provider, no retries
            if "tavily" in url:
                return next(blips, (200, json.dumps({"results": [{"title": ALAN[1], "url": ALAN[0], "content": ALAN[2]}]})))
            return 200, json.dumps({"organic": [{"title": ALAN[1], "link": ALAN[0], "snippet": ALAN[2]}]})
        env = {"SEARCH1API_KEY": "a", "TAVILY_API_KEY": "b", "TAVILY_MONTHLY": "1", "SERPER_API_KEY": "c"}
        with mock.patch.dict(os.environ, env), mock.patch.object(profiles, "_post", post), \
                mock.patch.object(profiles, "_failed", set()), mock.patch.object(profiles, "_strikes", {}), \
                mock.patch.object(profiles, "RETRY_PAUSE", 0):
            self.assertEqual(profiles.parse(profiles.fetch_any("q1")), [ALAN])   # Search1API out -> Tavily, after 2 retries
            self.assertEqual(profiles.parse(profiles.fetch_any("q2")), [ALAN])   # Tavily's 1/month used -> Serper
        self.assertEqual(calls, ["api.search1api.com", "api.tavily.com", "api.tavily.com", "api.tavily.com",
                                 "google.serper.dev"])
        self.assertEqual(profiles.usage(), {"tavily": 1, "serper": 1})  # only answered searches count

    def test_search_problems_only_when_no_provider_can_search(self):
        # The Accounts page's strip turns amber only when every provider with a key is stuck: a rejected key, no
        # credits or the month's allowance used. While one can still search, nothing is blocked.
        env = {"SEARCH1API_KEY": "a", "TAVILY_API_KEY": "b", "TAVILY_MONTHLY": "1"}
        with mock.patch.dict(os.environ, env), mock.patch.object(profiles, "_failed", {"search1api"}), \
                mock.patch.object(profiles, "_why", {"search1api": "HTTP 401 (Unauthorized)"}):
            self.assertEqual(profiles.search_problems(), [])
            profiles._count("tavily")
            self.assertEqual(profiles.search_problems(), [{"name": "search1api", "why": "HTTP 401 (Unauthorized)"},
                                                          {"name": "tavily", "why": "monthly allowance of 1 used"}])

    def test_flaky_provider_still_fills_the_daily_budget(self):
        rnd = random.Random(3)

        def post(url, headers, body):
            x = rnd.random()
            if x < 0.1:
                return 0, ""                      # timeout
            if x < 0.15:
                return 503, ""                    # server error
            return 200, json.dumps({"results": [{"title": ALAN[1], "url": ALAN[0], "content": ""}]})
        rows = [{**self.ROW, "company_number": str(i), "company_name": f"ACME {i} TRADING LIMITED"} for i in range(60)]
        with mock.patch.dict(os.environ, {"TAVILY_API_KEY": "b"}), mock.patch.object(profiles, "_post", post), \
                mock.patch.object(profiles, "_failed", set()), mock.patch.object(profiles, "_strikes", {}), \
                mock.patch.object(profiles, "RETRY_PAUSE", 0):
            _, stats = confirm.confirm_rows(rows, pause=0, max_searches=90)
        self.assertEqual(stats["search budget of 90 searches reached"], 1)
        self.assertEqual(profiles.usage(), {"tavily": 90})

    def test_confirm_row_outcomes(self):
        team = profiles.people_in_results(profiles.parse(search_answer(ALAN, DANIEL, COMPANY_PAGE)), BRIGHTWELL)
        # The search shows our "Director" guess is the MD, and names the FD: he replaces it.
        row, outcome = confirm.confirm_row(dict(self.ROW), team)
        self.assertEqual((row["finance_contact"], row["finance_contact_confidence"], outcome),
                         ("Sam Whitfield", "Confirmed", "replaced a wrong pick"))
        self.assertIn("earlier pick: Daniel James Brightwell (Director)", row["finance_contact_evidence"])
        self.assertIn("finance+director", row["verify_finance_contact_url"])
        self.assertEqual(row["finance_contact_linkedin"], ALAN[0])
        row, outcome = confirm.confirm_row({**self.ROW, "finance_contact": "Sam Whitfield"}, team)
        self.assertEqual((row["finance_contact_confidence"], outcome), ("Verified", "agrees"))
        row, outcome = confirm.confirm_row({**self.ROW, "finance_contact": "Nina Turner",
                                            "finance_contact_confidence": "Confirmed"}, team)
        self.assertEqual(outcome, "agrees")  # a Head of Finance pick agreeing is kept, not swapped
        row, outcome = confirm.confirm_row({**self.ROW, "finance_contact": "Pat Jones"}, team)
        self.assertEqual((row["finance_contact"], outcome), ("Sam Whitfield", "replaced the guess"))  # FD beats Head of Finance
        row, outcome = confirm.confirm_row(dict(self.ROW), [])
        self.assertEqual((row["search_check"], outcome), ("no finance person found", "nobody found"))
        # A Confirmed controller / manager we picked gives way when the search names a current FD; kept in the evidence.
        for role in ("Financial Controller", "Finance Manager"):
            row, outcome = confirm.confirm_row({**self.ROW, "finance_contact": "Pat Jones", "finance_contact_role": role,
                                                "finance_contact_confidence": "Confirmed"}, team)
            self.assertEqual((row["finance_contact"], outcome), ("Sam Whitfield", "replaced a controller / manager with the FD"))
            self.assertIn(f"earlier pick: Pat Jones ({role})", row["finance_contact_evidence"])
        row, outcome = confirm.confirm_row({**self.ROW, "finance_contact": "Pat Jones", "finance_contact_role": "CFO",
                                            "finance_contact_confidence": "Confirmed"}, team)
        self.assertEqual((row["finance_contact"], outcome), ("Pat Jones", "kept our pick, search names another"))  # an FD stays

    def test_group_fd_found_under_the_parent(self):
        controller = ("https://uk.linkedin.com/in/kim", "Kim Hart - Financial Controller at Brindle Foods", "")
        group_fd = ("https://uk.linkedin.com/in/lee", "Lee Park - Group Finance Director at Halden Holdings", "")
        asked = []

        def fetcher(query, key):
            asked.append(query)
            return search_answer(group_fd) if "Halden" in query else search_answer(controller)
        row = {**self.ROW, "company_name": "BRINDLE FOODS LIMITED", "finance_contact": "", "finance_contact_role": "",
               "finance_contact_confidence": "", "group_parent": "HALDEN HOLDINGS LIMITED (01234567)"}
        out, stats = confirm.confirm_rows([row], fetcher=fetcher, pause=0, key="k")
        self.assertEqual(len(asked), 3)                              # two wordings, then one under the parent
        self.assertIn("Halden Holdings finance director", asked[-1])
        self.assertEqual((out[0]["finance_contact"], out[0]["finance_contact_role"]), ("Lee Park", "Group Finance Director"))
        self.assertIn("at the parent company HALDEN HOLDINGS LIMITED", out[0]["search_check"])
        self.assertEqual(confirm.parent_name("HALDEN HOLDINGS LIMITED (01234567)"), "HALDEN HOLDINGS LIMITED")
        # an FD at the company itself: no parent search
        asked.clear()
        fd_here = ("https://uk.linkedin.com/in/ann", "Ann Cole - Finance Director at Tarrant Foods", "")
        profiles_fetch = lambda query, key: asked.append(query) or search_answer(fd_here)
        out, _ = confirm.confirm_rows([{**row, "company_number": "99", "company_name": "TARRANT FOODS LIMITED"}],
                                      fetcher=profiles_fetch, pause=0, key="k")
        self.assertEqual((len(asked), out[0]["finance_contact"]), (1, "Ann Cole"))

    def test_probably_no_fd(self):
        row = {"finance_contact": "Jo Bell", "finance_contact_role": "Finance Manager", "turnover_gbp": "32000000",
               "family_run": "same surname on the board"}
        self.assertEqual(confirm.no_fd_reason(row),
                         "no finance director in the register, accounts, website or search; £32m turnover, no parent company; "
                         "family-run; the MD likely decides on FX — Jo Bell (Finance Manager) likely makes the payments")
        self.assertEqual(confirm.no_fd_reason({**row, "finance_contact_role": "Finance Director"}), "")   # an FD
        self.assertEqual(confirm.no_fd_reason({**row, "turnover_gbp": "80000000"}), "")                  # too big
        self.assertEqual(confirm.no_fd_reason({**row, "group_parent": "HALDEN HOLDINGS LIMITED"}), "")    # group FD
        self.assertEqual(confirm.no_fd_reason({**row, "turnover_gbp": ""}), "")                           # size unknown
        self.assertTrue(confirm.no_fd_reason({"turnover_gbp": "30000000"}).endswith("the MD likely decides on FX"))

    def test_neediest_first_and_confirmed_fds_skipped(self):
        rows = [{**self.ROW, "company_number": "1", "company_name": "TARRANT FOODS LIMITED",   # its own search (not cached)
                 "finance_contact": "Pat Jones", "finance_contact_role": "Finance Manager",
                 "finance_contact_confidence": "Confirmed"},
                {**self.ROW, "company_number": "2"},                                          # a Guess
                {**self.ROW, "company_number": "3", "finance_contact": "Kim Fox", "finance_contact_role": "Finance Director",
                 "finance_contact_confidence": "Confirmed"}]
        asked = []
        fetcher = lambda query, key: asked.append(query) or search_answer(ALAN)
        out, stats = confirm.confirm_rows(rows, fetcher=fetcher, pause=0, key="k", max_searches=1)
        self.assertEqual(len(asked), 1)
        self.assertEqual([r["finance_contact"] for r in out], ["Pat Jones", "Sam Whitfield", "Kim Fox"])   # the guess went first
        self.assertEqual((stats["to check"], stats["not searched: FD already confirmed"]), (2, 1))

    def test_sized_companies_searched_first_and_contradicted_picks_become_clues(self):
        rows = [{**self.ROW, "company_number": "1", "finance_contact": "", "finance_contact_confidence": ""},  # no turnover
                {**self.ROW, "company_number": "2", "company_name": "TARRANT FOODS LIMITED", "turnover_gbp": "41000000",
                 "finance_contact": "Pat Jones", "finance_contact_role": "Finance Manager",
                 "finance_contact_confidence": "Likely"}]                       # turnover passes: searched first
        asked = []
        fetcher = lambda query, key: asked.append(query) or search_answer(ALAN)
        _, stats = confirm.confirm_rows(rows, fetcher=fetcher, pause=0, key="k", max_searches=1)
        self.assertEqual(len(asked), 1)
        self.assertIn("TARRANT", asked[0].upper())
        self.assertEqual((stats["to check: filed turnover passes"], stats["checked: filed turnover passes"]), (1, 1))
        # the search shows our pick as MD: a Guess, so the name moves to the clues and nobody is presented
        row = {**self.ROW, "finance_contact": "Sam Whitfield", "finance_contact_role": "Director",
               "finance_contact_confidence": "Likely"}
        found = [{"name": "Sam Whitfield", "title": "Managing Director", "current": True, "sites": ["linkedin.com"],
                  "url": "https://uk.linkedin.com/in/x"}]
        out, outcome = confirm.confirm_row(row, found)
        self.assertEqual((outcome, out["finance_contact_confidence"]), ("pick is not finance (other title)", "Guess"))
        out = people.weak_contact_to_clue(out)
        self.assertEqual(out["finance_contact"], "")
        self.assertTrue(out["finance_contact_clues"].startswith("Sam Whitfield (Director) — not confirmed: shown as Managing Director"))

    def test_cached_companies_still_checked_when_the_budget_runs_out(self):
        fetcher = lambda query, key: search_answer(ALAN)
        confirm.confirm_rows([dict(self.ROW)], fetcher=fetcher, pause=0, key="k")          # yesterday: searched, cached
        rows = [{**self.ROW, "company_number": "9", "company_name": "TARRANT FOODS LIMITED"},   # new: needs a search
                dict(self.ROW)]
        out, stats = confirm.confirm_rows(rows, fetcher=fetcher, pause=0, key="k", max_searches=0)
        self.assertEqual([r["finance_contact"] for r in out], ["Daniel James Brightwell", "Sam Whitfield"])
        self.assertEqual((stats["checked"], stats["search budget of 0 searches reached"]), (1, 1))

    def test_confirm_rows_budget_cache_and_skips(self):
        rows = [dict(self.ROW), {**self.ROW, "company_number": "2", "untapped_reasons": "not checked"},
                {**self.ROW, "company_number": "3", "finance_contact_confidence": "Verified"},
                {**self.ROW, "company_number": "4", "qualified": "Out"}]
        asked = []
        fetcher = lambda query, key: asked.append(query) or search_answer(ALAN, DANIEL)
        out, stats = confirm.confirm_rows(rows, fetcher=fetcher, pause=0, key="k")
        self.assertEqual([r["finance_contact"] for r in out],
                         ["Sam Whitfield", "Daniel James Brightwell", "Daniel James Brightwell", "Daniel James Brightwell"])
        self.assertEqual(stats["to check"], 1)   # not checked, already Verified and qualified Out are skipped
        self.assertEqual(len(asked), 1)  # one company; the first wording found the FD
        self.assertEqual((stats["replaced a wrong pick"], stats["Guess -> Confirmed"]), (1, 1))
        confirm.confirm_rows([dict(self.ROW)], fetcher=fetcher, pause=0, key="k")
        self.assertEqual(len(asked), 1)  # cached: no second credit spent
        _, stats = confirm.confirm_rows([{**self.ROW, "company_name": "OTHER CO LIMITED"}], fetcher=fetcher, pause=0,
                                        key="k", max_searches=0)
        self.assertEqual(stats["search budget of 0 searches reached"], 1)
        self.assertEqual(profiles.finance_team_many([("1", BRIGHTWELL)], key="")[1], "no search API key")
        self.assertEqual(confirm.fields_with_confirmation(["a", "finance_contact_evidence", "b"]),
                         ["a", "finance_contact_evidence", "search_check", "finance_contact_linkedin", "no_fd_likely", "b"])


class TestCsvAndConfig(unittest.TestCase):
    def test_csv_columns(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "out.csv")
            main.write_csv([main.new_row(company_name="WINE CO LIMITED", finance_contact="Jane Smith")], path)
            with open(path, newline="", encoding="utf-8") as f:
                reader = csv.DictReader(f)
                self.assertEqual(reader.fieldnames, main.CSV_FIELDS)
                self.assertEqual(next(reader)["finance_contact"], "Jane Smith")
        for gone in ("email", "phone", "tier"):  # no personal emails or phone numbers
            self.assertNotIn(gone, main.CSV_FIELDS)

    def test_excel_workbook(self):
        rows = [main.new_row(section=main.SECTION_CORE, company_name="ACME & WINES LIMITED", company_number="01234567",
                             finance_contact="Jane Smith", turnover_gbp="45000000", untapped_reasons="family-run",
                             verify_finance_contact_url="https://www.google.com/search?q=%22a%22&x=1", triggers="new\x0bowner"),
                main.new_row(section=main.SECTION_ABOVE, company_name="BIG CO LIMITED", company_number="SC123456",
                             untapped_reasons="not checked")]
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "out.xlsx")
            main.write_output(rows, path)
            with zipfile.ZipFile(path) as z:
                parts = {name: z.read(name).decode() for name in z.namelist()}
        for name, xml in parts.items():
            if name.endswith((".xml", ".rels")):
                ET.fromstring(xml)  # well-formed (control characters stripped, & escaped)
        sheets = re.findall(r'<sheet name="([^"]+)"', parts["xl/workbook.xml"])
        self.assertEqual(sheets, ["Checked", main.SECTION_CORE, main.SECTION_ABOVE, "About"])
        checked = parts["xl/worksheets/sheet1.xml"]
        self.assertIn("ACME &amp; WINES LIMITED", checked)
        self.assertNotIn("BIG CO", checked)  # unchecked rows only on their section tab
        self.assertIn("<v>45000000</v>", checked)  # money is a number, not text
        self.assertIn("Google check", checked)
        self.assertIn('Target="https://www.google.com/search?q=%22a%22&amp;x=1"', parts["xl/worksheets/_rels/sheet1.xml.rels"])
        self.assertEqual(excel.header("fx_wallet_high_gbp"), "FX wallet high (£)")

    def test_niches_copy_matches_call_list_generator(self):
        source = os.path.join(ROOT, "..", "call-list-generator", "niches.json")
        if not os.path.exists(source):
            self.skipTest("call-list-generator/niches.json not alongside (standalone deploy)")
        with open(source, "rb") as a, open(main.DEFAULT_NICHES_FILE, "rb") as b:
            self.assertEqual(a.read(), b.read(), "config/fx_niches.json has drifted — copy it across again")


def _serve(test, handler_class):
    """Serve handler_class on a free localhost port for the test's lifetime; returns the base URL."""
    httpd = HTTPServer(("127.0.0.1", 0), handler_class)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    test.addCleanup(httpd.server_close)
    test.addCleanup(httpd.shutdown)  # cleanups run last-in first-out: stop serving, then close
    return f"http://127.0.0.1:{httpd.server_address[1]}"


def _request(url, body=None):
    """(status, parsed JSON or raw bytes) — straight to localhost, ignoring any proxy env."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
    try:
        with opener.open(req, timeout=10) as resp:
            status, raw, ctype = resp.status, resp.read(), resp.headers.get("Content-Type", "")
    except urllib.error.HTTPError as e:
        status, raw, ctype = e.code, e.read(), e.headers.get("Content-Type", "")
    return status, json.loads(raw) if "json" in ctype else raw


class TestHttpFrontEnds(unittest.TestCase):
    def setUp(self):
        for patcher in (mock.patch.dict(os.environ, {"TRIGGER_TOKEN": "", "CH_BULK_FILE": ""}),
                        mock.patch.object(server.Handler, "log_message", lambda *a: None),
                        mock.patch.object(api_run.handler, "log_message", lambda *a: None)):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_server_niches_validation_and_run(self):
        base = _serve(self, server.Handler)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        out = os.path.join(tmp.name, "leads.csv")
        row = main.new_row(company_name="WINE CO LIMITED")
        with mock.patch.object(server, "OUTPUT_DIR", tmp.name), mock.patch.object(server, "OUTPUT_PATH", out), \
             mock.patch.object(main, "run_pipeline", return_value=[row]) as run:
            status, body = _request(base + "/niches")
            self.assertEqual(status, 200)
            self.assertEqual(len(body["niches"]), 144)

            status, body = _request(base + "/run", {"niches": ["no-such-niche"]})
            self.assertEqual(status, 400)
            self.assertIn("no-such-niche", body["error"])

            status, _ = _request(base + "/run", {"niches": ["european-wine-importers"]})
            self.assertEqual(status, 202)
            for _ in range(50):
                if _request(base + "/status")[1]["status"] != "running":
                    break
                time.sleep(0.05)
            self.assertEqual(_request(base + "/status")[1]["status"], "done")
            run.assert_called_once_with(niche_ids=["european-wine-importers"], max_per_sic=None, min_turnover=20_000_000,
                                        turnover_check=True, max_enrich=None, source="api")
            status, csv_bytes = _request(base + "/leads.csv")
            self.assertEqual(status, 200)
            self.assertTrue(csv_bytes.decode().startswith(",".join(main.CSV_FIELDS)))

    def test_api_requires_niches_and_uses_search_source(self):
        base = _serve(self, api_run.handler)
        with mock.patch.object(main, "run_pipeline", return_value=[]) as run:
            status, body = _request(base + "/api/run")
            self.assertEqual(status, 200)
            self.assertEqual(len(body["niches"]), 144)

            status, body = _request(base + "/api/run", {"min_turnover": 20_000_000})
            self.assertEqual(status, 400)
            self.assertIn("name the niches", body["error"])
            run.assert_not_called()

            status, _ = _request(base + "/api/run", {"niches": ["spirits-importers"]})
            self.assertEqual(status, 200)
            run.assert_called_once_with(niche_ids=["spirits-importers"], max_per_sic=api_run.SERVERLESS_DEFAULT_MAX_PER_SIC,
                                        min_turnover=20_000_000, turnover_check=True, max_enrich=None, source="api")


if __name__ == "__main__":
    unittest.main()


class TestAccountsJson(unittest.TestCase):
    def test_only_checked_companies_in_order(self):
        from tools.to_accounts_json import accounts
        rows = [{"company_name": "A LTD", "section": "Core (£25m–£250m)", "untapped_reasons": "family-run", "website": ""},
                {"company_name": "B LTD", "section": "Core (£25m–£250m)", "untapped_reasons": "not checked"},
                {"company_name": "C LTD", "section": "Above (£250m+)", "untapped_reasons": "x"}]
        data = accounts(rows, made_at="2026-10-21T06:00:00+00:00")
        self.assertEqual([(r["company_name"], r["rank"]) for r in data["rows"]], [("A LTD", 1), ("C LTD", 2)])
        self.assertNotIn("website", data["rows"][0])          # empty fields left out
        self.assertEqual(data["sections"], ["Core (£25m–£250m)", "Above (£250m+)"])
        self.assertEqual(data["count"], 2)


class TestHooks(unittest.TestCase):
    TODAY = date(2026, 10, 21)
    NICHE = {"id": "chinese-electronics", "name": "Asian Electronics Importers", "currency_pairs": ["USD/GBP"],
             "exposure_reason": "UK distributors buy components from Chinese factories in USD."}
    FACTS = {"format": "ixbrl", "period_end": "2026-03-31", "filed_on": "2026-10-03",
             "turnover": 58_123_456, "turnover_prior": 46_900_000, "fx_gain_loss": -312_456, "fx_gain_loss_prior": 5_100}

    def test_hooks_in_priority_order_with_sources(self):
        officers = [{"name": "Sarah Jones", "role": "Director", "occupation": "Chief Financial Officer",
                     "appointed_on": "2026-09-02"},
                    {"name": "Old Hand", "role": "Director", "occupation": "Finance Director", "appointed_on": "2019-01-01"}]
        charges = [{"name": "HSBC UK Bank PLC", "created_on": "2026-01-14", "status": "outstanding"}]
        owners = [{"kind": "corporate", "name": "Fresh Holdings BV", "country": "Netherlands", "ceased_on": ""}]
        found = hooks.find_hooks(self.FACTS, officers, charges, owners, today=self.TODAY)
        self.assertEqual([h["kind"] for h in found], ["charge", "officer", "fx", "growth", "group", "filed"])  # bank first
        self.assertIn("HSBC UK Bank PLC (Companies House charges register)", found[0]["detail"])
        self.assertEqual(found[1]["detail"], "Sarah Jones appointed director 2 Sep 2026, occupation Chief Financial Officer "
                                             "(Companies House officers)")
        self.assertEqual(found[2]["detail"], "£312,456 foreign exchange loss, year to 31 Mar 2026; year before: £5,100 gain "
                                             "(filed accounts, year to 31 Mar 2026, tagged figure)")
        self.assertIn("up 23% from £46,900,000", found[3]["detail"])          # 23.9% is rounded down, never up
        self.assertIn("registered in Netherlands (Companies House PSC register)", found[4]["detail"])
        self.assertEqual(found[5]["detail"], "Accounts for the year to 31 Mar 2026 filed 3 Oct 2026 (Companies House filing history)")
        cols = hooks.columns("ACME ELECTRONICS LIMITED", self.FACTS, officers, charges, owners, self.NICHE, today=self.TODAY)
        # bank fact first, then the FX figure (the pitch in two facts), and an opener that leads with the bank
        self.assertEqual((cols["fact_1"], cols["fact_2"]), (found[0]["detail"], found[2]["detail"]))
        self.assertEqual(cols["opener"], "Saw a new charge to HSBC UK Bank PLC went on the register in January 2026, and "
                                         "your accounts show a £312k FX loss for the year to March 2026 — worth looking "
                                         "at the FX alongside the banking.")

    def test_incumbent_bank_facility_and_fx_today(self):
        text = ("The company has a revolving credit facility of £10m with HSBC UK Bank plc which expires on 31 March 2027. "
                "The facility was renewed in March 2024. The company uses forward foreign exchange contracts to hedge "
                "its US dollar purchases.")
        facts = {"format": "ixbrl", "period_end": "2025-12-31", **incumbent.text_evidence(text)}
        debenture = {"name": "HSBC UK Bank PLC", "created_on": "2022-10-14", "status": "outstanding",
                     "classification": "A registered charge", "particulars": "", "floating_all": True, "floating": True}
        forklifts = {"name": "Close Brothers Limited", "created_on": "2024-06-01", "status": "outstanding",
                     "classification": "A registered charge", "particulars": "Plant and machinery",
                     "floating_all": False, "floating": False}
        cols = incumbent.columns(facts, [debenture, forklifts], self.TODAY)
        self.assertEqual(cols["incumbent_bank"], "HSBC: all-assets debenture since 14 Oct 2022 (Companies House charges register)")
        self.assertIn("Close Brothers Limited: asset finance, registered 1 Jun 2024", cols["lenders"])
        self.assertEqual(cols["facility_ends"], "31 Mar 2027")
        self.assertIn("which expires on 31 March 2027", cols["facility_ends_evidence"])
        self.assertEqual(cols["fx_today"], "Uses forward contracts")
        found = hooks.find_hooks(facts, [], [debenture, forklifts], [], today=self.TODAY)
        self.assertEqual([h["kind"] for h in found], ["facility_end", "bank_since"])
        self.assertEqual(found[0]["lead"], "Saw in your accounts the facility runs to 31 March 2027")
        self.assertIn("HSBC UK Bank PLC has held an all-assets debenture since 14 Oct 2022, 4 years ago", found[1]["detail"])
        # how they do FX today: the FD's own words, negations respected; a broker holding a charge wins
        self.assertEqual(incumbent.text_evidence("The company does not use forward contracts to hedge.")["fx_policy"]["policy"],
                         "Doesn't hedge")
        invoice_arm = {**debenture, "name": "HSBC Invoice Finance (UK) Ltd", "created_on": "2024-01-01"}
        self.assertIn("since 14 Oct 2022", incumbent.columns(facts, [invoice_arm, debenture], self.TODAY)["incumbent_bank"])
        supplier = {**debenture, "name": "Lifecycle Oils LTD (In Administration)", "created_on": "2025-12-12"}
        person = {**debenture, "name": "Raymond Paul Cornelius", "created_on": "2026-02-02"}
        self.assertEqual([h["kind"] for h in hooks.find_hooks({}, [], [supplier, person], [], today=self.TODAY)], [])
        ebury = {**forklifts, "name": "Ebury Partners UK Limited", "particulars": ""}
        self.assertEqual(incumbent.columns(facts, [ebury], self.TODAY)["fx_today"], "Uses an FX provider: Ebury")
        self.assertIn("Estimate, not a filed figure: roughly £43.7m–£94.4m",
                      hooks.size_estimate(43_700_000, 94_400_000, "imports 40–80% of cost of sales"))

    def test_thresholds_and_blanks(self):
        small = {**self.FACTS, "fx_gain_loss": -49_999, "turnover_prior": 50_000_000, "filed_on": "2026-08-01"}
        old = [{"name": "A B", "role": "Director", "occupation": "Finance Director", "appointed_on": "2026-07-01"}]
        stale = [{"name": "Bank", "created_on": "2025-10-01", "status": "outstanding"}]
        self.assertEqual(hooks.find_hooks(small, old, stale, [], today=self.TODAY), [])   # each just outside its rule
        with mock.patch.dict(hooks.HOOK_RULES, {"fx_gain_loss_min_gbp": 40_000}):
            self.assertEqual([h["kind"] for h in hooks.find_hooks(small, [], [], [], today=self.TODAY)], ["fx"])
        blank = hooks.columns("X LTD", None, [], [], [], {"id": "_hmrc_trader", "currency_pairs": []}, today=self.TODAY)
        self.assertEqual(set(blank.values()), {""})                                       # nothing qualifies: all blank
        self.assertEqual(set(blank), set(hooks.COLUMNS))

    def test_main_currency_from_regions_only_when_its_the_biggest_real_share(self):
        """FX filings test, 5 Nov: Connected Care (£22k of Europe beside £31.6m UK) and Broadway Malyan (Europe behind
        £21m from the Middle East and Asia) were labelled EUR."""
        tiny = {"turnover": 32_842_246, "regions": [{"region": "United Kingdom", "value": 31_600_000},
                                                    {"region": "Rest of Europe", "value": 22_556}]}
        self.assertNotEqual(hooks.currency_exposure("CONNECTED CARE LTD", tiny, [], {})["rule"], "geography")
        behind = {"turnover": 46_989_606, "regions": [{"region": "Middle East and Asia", "value": 21_300_000},
                                                      {"region": "United Kingdom", "value": 11_400_000},
                                                      {"region": "Rest of Europe", "value": 7_363_706}]}
        self.assertNotEqual(hooks.currency_exposure("BROADWAY MALYAN LTD", behind, [], {})["rule"], "geography")
        real = {"turnover": 50e6, "regions": [{"region": "United Kingdom", "value": 30e6}, {"region": "North America", "value": 20e6}]}
        self.assertEqual(hooks.currency_exposure("X LTD", real, [], {})["currency"], "USD")

    def test_sensitivity_is_a_currency_move_not_growth(self):
        growth = ("As a result of the Group's strategic acquisitions programme statutory gross revenue increased "
                  "significantly by 25% to €157m, and the profit for the year rose.")
        self.assertEqual(fx_notes.read([growth])["fx_sensitivity"], [])   # Milo Topco
        real = ("If the US dollar and euro had weakened 10% against sterling with all other variables held constant, "
                "post-tax losses would have been reduced by £9,086k (2024 - £6,648k).")
        self.assertEqual([(x["pct"], x["amount"]) for x in fx_notes.read([real])["fx_sensitivity"]], [(10.0, 9_086_000)])
        moved = "A 5% movement in the sterling exchange rate would change profit before tax by £120,000."
        self.assertEqual(len(fx_notes.read([moved])["fx_sensitivity"]), 1)

    def test_currency_rules_strongest_first(self):
        text = ("Purchases from suppliers in China are denominated in US dollars. The company also pays some US dollar "
                "freight. Sales are made in sterling. Euro Quality Lambs Limited trades. ")
        facts = {**self.FACTS, **hooks.text_evidence(text)}
        exp = hooks.currency_exposure("EURO QUALITY LAMBS LIMITED", facts, [], self.NICHE)
        self.assertEqual((exp["currency"], exp["direction"], exp["confidence"], exp["rule"]),
                         ("USD", hooks.BUYS, hooks.HIGH, "text"))
        self.assertIn('"Purchases from suppliers in China are denominated in US dollars"', exp["evidence"])
        regions = {**facts, "regions": [{"region": "United Kingdom", "value": 40e6}, {"region": "Europe", "value": 12_345_678}]}
        exp = hooks.currency_exposure("X LTD", regions, [], self.NICHE)
        self.assertEqual((exp["currency"], exp["direction"], exp["confidence"]), ("EUR", hooks.SELLS, hooks.HIGH))
        self.assertIn("Turnover from Europe: £12,345,678 of £58,123,456 total", exp["evidence"])
        owners = [{"kind": "corporate", "name": "Nippon Parts KK", "country": "Japan", "ceased_on": ""}]
        exp = hooks.currency_exposure("X LTD", {"format": "pdf"}, owners, self.NICHE)
        self.assertEqual((exp["currency"], exp["confidence"], exp["direction"]), ("JPY", hooks.MEDIUM, hooks.UNKNOWN))
        customs = {"imports": "EUR 64%, USD 21%", "exports": "EUR 58%", "import_months": 12, "export_months": 1}
        exp = hooks.currency_exposure("X LTD", {}, [], self.NICHE, customs)
        self.assertEqual((exp["currency"], exp["direction"], exp["confidence"], exp["rule"]),
                         ("EUR", hooks.BOTH, hooks.MEDIUM, "customs"))   # customs beat the niche default
        self.assertIn("imports EUR 64%, USD 21% (12 of the last 12 months)", exp["evidence"])
        self.assertNotIn("counted as USD", exp["evidence"])
        exp = hooks.currency_exposure("X LTD", {}, [], self.NICHE, {**customs, "dollar_goods": ["copper", "aluminium"]})
        self.assertIn("; copper, aluminium counted as USD — priced in US dollars wherever they come from)",
                      exp["evidence"])
        self.assertEqual(hooks.opener([], exp), "Saw from the customs records that you've imported every month and "
                                                "exported in 1 of the last 12 months, so the pound's moves hit you either "
                                                "way.")   # each flow's own count; no (estimated) currency named
        exp = hooks.currency_exposure("X LTD", {}, [], self.NICHE)
        self.assertEqual((exp["currency"], exp["direction"], exp["confidence"]), ("USD", hooks.BUYS, hooks.LOW))
        group = hooks.text_evidence("The ultimate parent undertaking is Fresh BV, a company incorporated in the "
                                    "Netherlands. Its subsidiaries are registered in England and Wales.")
        self.assertEqual([(g["relation"], g["country"]) for g in group["group_abroad"]], [("parent", "Netherlands")])
        self.assertEqual(hooks.text_evidence("<xbrli:measure>iso4217:USD</xbrli:measure>")["currency_mentions"], [])
        self.assertEqual(hooks.text_evidence("All vehicles are EURO 6 standard.")["currency_mentions"], [])
        self.assertEqual([m["code"] for m in hooks.text_evidence("Paid in Euro 500,000 and €2m.")["currency_mentions"]],
                         ["EUR", "EUR"])

    def test_opener_uses_only_detail_facts(self):
        found = hooks.find_hooks({**self.FACTS, "turnover_prior": None, "filed_on": ""}, [], [], [], today=self.TODAY)
        exposure = {"currency": "USD", "direction": hooks.BUYS, "confidence": hooks.HIGH, "rule": "text"}
        self.assertEqual(hooks.opener(found, exposure),
                         "Saw your accounts show a £312k FX loss for the year to March 2026, and with dollar purchases "
                         "in the mix, a falling pound makes every invoice dearer.")
        low = {**exposure, "confidence": hooks.LOW}                     # a niche guess never reaches the opener
        self.assertNotIn("dollar", hooks.opener(found, low))
        sells = {**exposure, "direction": hooks.SELLS}
        self.assertIn("a rising pound", hooks.opener([], sells))       # exporters worry about the pound rising
        self.assertEqual(hooks.opener([], low), "")
        self.assertEqual(hooks.short(58_199_999), "£58.1m")             # rounded down, never up

    def test_accounts_evidence_from_pdf_text(self):
        text = ("Strategic report\nPurchases are mainly invoiced in euros.\n                £'000     £'000\n"
                "Turnover         57,423    51,100\n"
                "Turnover by geographical market\n                 2026      2025\n"
                "United Kingdom   45,123    41,000\nEurope           12,300    10,100\nAsia                856     1,234\n"
                "United Kingdom corporation tax   1,234   1,100\n")
        facts = accounts.extract_facts_from_text(text, "2026-03-31")
        self.assertEqual(facts["regions"][1], {"region": "Europe", "value": 12_300_000})
        self.assertEqual([m["code"] for m in facts["currency_mentions"]], ["EUR"])
        exp = hooks.currency_exposure("X LTD", facts, [], self.NICHE)
        self.assertEqual((exp["rule"], exp["currency"]), ("geography", "EUR"))   # rule 1 beats rule 2
        self.assertEqual(facts["regions"][2], {"region": "Asia", "value": 856_000})   # 3-digit cell, this year's column
        self.assertEqual(len(facts["regions"]), 3)                                 # the tax line isn't a region
        self.assertEqual(accounts._regions_from_text(text.split("\f"), turnover=None), [])   # no total: no regions
        self.assertEqual(accounts._regions_from_text(text.split("\f"), turnover=1_000_000), [])  # region > company

    def test_review_fixes(self):
        ev = hooks.text_evidence
        self.assertEqual([m["code"] for m in ev("Purchases are paid in Chinese yuan. Also renminbi.")["currency_mentions"]],
                         ["CNY", "CNY"])
        self.assertEqual([m["code"] for m in ev("The company paid euros 2 million to suppliers.")["currency_mentions"]],
                         ["EUR"])
        self.assertEqual(ev("All vehicles are Euro VI standard.")["currency_mentions"], [])
        owned = ev("The company is a wholly owned subsidiary of Foo GmbH, a company incorporated in Germany.")
        self.assertEqual([(g["relation"], g["country"]) for g in owned["group_abroad"]], [("parent", "Germany")])
        theirs = ev("The parent company's subsidiaries are incorporated in France.")
        self.assertEqual(theirs["group_abroad"], [])
        long = "Word " * 120 + "Purchases are denominated in        US dollars" + " and more" * 80 + ". Next."
        self.assertIn("US dollars", ev(long)["currency_mentions"][0]["sentence"])   # the match survives trimming
        usa = [{"kind": "corporate", "name": "Acme Inc", "country": "USA", "ceased_on": ""}]
        self.assertIn("registered in USA", hooks.find_hooks({}, [], [], usa, today=self.TODAY)[0]["detail"])


class TestFxNotes(unittest.TestCase):
    def test_discovery_signals_in_the_notes(self):
        pages = ["""The functional and presentation currency of the company is the US dollar.
The group has a US$20m term loan with its bank. The ultimate parent company is incorporated in Germany.
Subsidiary undertakings
Name                      Country of incorporation   Holding
Acme Trading GmbH         Germany                    100% Ordinary
Acme Inc.                 United States              100% Ordinary
Acme (Shanghai) Co., Ltd  China                      100% Ordinary
Acme Services Limited     England                    100% Ordinary
The company also has a subsidiary incorporated in the Netherlands."""]
        out = fx_notes.read(pages)
        self.assertEqual(out["fx_own_currency"][0]["code"], "USD")
        self.assertEqual([(x["country"], x["code"]) for x in out["fx_subsidiaries"]],
                         [("Germany", "EUR"), ("United States", "USD"), ("China", "CNY"), ("Netherlands", "EUR")])
        self.assertEqual((out["fx_borrowings"][0]["amount"], out["fx_borrowings"][0]["ccy"]), (20_000_000, "USD"))
        cols = fx_notes.columns(out, "ACME LIMITED")
        self.assertEqual(cols["reporting_currency"], "Accounts kept in dollars")
        self.assertEqual(cols["subsidiaries_abroad"], "Germany (EUR), United States (USD), China (CNY), Netherlands (EUR)")
        self.assertEqual(cols["fx_borrowings"], "Borrowings of US$20m")
        score, lines = fx_notes.filed_proof(cols)
        self.assertEqual(score, 35 + 20 + 20)
        # pounds sterling isn't another currency; a parent abroad isn't a subsidiary abroad
        quiet = fx_notes.read(["The functional and presentation currency is pounds sterling. The ultimate parent "
                               "undertaking is incorporated in the United States."])
        self.assertEqual((quiet["fx_own_currency"], quiet["fx_subsidiaries"]), ([], []))

    """What the accounts' currency notes say: forwards with their size, currencies, balances, sensitivity."""
    NOTE = ("Foreign currency risk\nThe company's principal foreign currency exposures are to the US dollar and the "
            "euro, as purchases from overseas suppliers are invoiced in US dollars. At 31 December 2024 the company had "
            "outstanding forward foreign exchange contracts to purchase US$5.2m (2023: US$3.1m). Included in trade "
            "debtors are amounts of £2,345,000 denominated in euros. If sterling had weakened by 10% against the US "
            "dollar, profit before tax would have been £450,000 lower.\nTransactions in foreign currencies are "
            "translated at the rate ruling at the date of the transaction.")

    def test_reading_the_currency_note(self):
        found = fx_notes.read(["Directors' report", self.NOTE])
        fwd = found["fx_forwards"][0]
        self.assertEqual((fwd["amount"], fwd["ccy"], fwd["direction"], fwd["prior"], fwd["page"]),
                         (5_200_000, "USD", "buy", 3_100_000, 2))
        self.assertEqual([c["code"] for c in found["fx_currencies"]], ["USD", "EUR"])   # forwards count extra
        self.assertIn("principal foreign currency exposures", found["fx_currencies"][0]["sentence"])
        bal = found["fx_balances"][0]
        self.assertEqual((bal["what"], bal["amount"], bal["in"]), ("receivables", 2_345_000, "EUR"))
        sens = found["fx_sensitivity"][0]
        self.assertEqual((sens["pct"], sens["codes"], sens["amount"]), (10, ["USD"], 450_000))
        cols = fx_notes.columns({**found, "format": "pdf", "period_end": "2024-12-31"}, "ACME LTD", "https://doc")
        self.assertEqual(cols["fx_forwards"], "Forward contracts to buy US$5.2m (prior year US$3.1m)")
        self.assertEqual(cols["currencies_in_accounts"], "USD (buys), EUR")
        self.assertEqual(cols["fx_notes_url"], "https://doc#page=2")
        self.assertTrue(cols["fx_sensitivity"].startswith("10% move in sterling against USD: £450k on profit"))
        score, lines = fx_notes.filed_proof({**cols, "fx_today": "Uses forward contracts", "fx_gain_loss_gbp": "-75000"})
        self.assertEqual(score, 40 + 25 + 25 + 15 + 15)   # forwards (policy not counted twice), sensitivity, FX loss…
        self.assertIn("FX loss £75k (+25)", lines)
        exposure = hooks.currency_exposure("ACME LTD", {**found, "format": "pdf"}, [], {})
        self.assertEqual((exposure["currency"], exposure["direction"], exposure["rule"]), ("USD", hooks.BUYS, "forwards"))

    def test_what_isnt_a_forward_contract(self):
        for text in ["The company does not use forward foreign exchange contracts of any size, £1m or more.",
                     "Derivatives, including forward foreign exchange contracts of £2m, are initially recognised at "
                     "fair value.",
                     "The company holds forward contracts for freight of £2,000,000 with its shipping line.",
                     "A loss of £120,000 on forward foreign exchange contracts was recognised in the year."]:
            self.assertEqual(fx_notes.read([text])["fx_forwards"], [], text)
        valued = fx_notes.read(["The fair value of forward foreign exchange contracts was a liability of £45,000."])
        self.assertEqual([(f["what"], f["amount"]) for f in valued["fx_forwards"]], [("fair value", 45_000)])
        # the translation policy every company has names no currency of its own
        self.assertEqual(fx_notes.read(["Assets denominated in US dollars are translated at the closing rate."])
                         ["fx_currencies"], [])

    def test_real_cases_from_the_sample(self):
        """Sentences from real filings (tools/fx_notes_sample.py, Nov 2026)."""
        def forwards(text):
            return [(x["what"], x["amount"], x["ccy"], x["direction"], x["prior"]) for x in fx_notes.read([text])["fx_forwards"]]
        # a pension line before a numbered note heading isn't the contracts' size
        self.assertEqual(forwards("Contributions totalling £12,342 (2024 - £8,728) were payable to the fund at the balance "
                                  "sheet date and are included in creditors. 20.Other financial commitments The Company has "
                                  "entered into forward currency contracts to purchase US dollars and euros totalling "
                                  "£11,600,000 (2024 - £2,900,000)."),
                         [("contracts", 11_600_000, "GBP", "buy", 2_900_000)])
        # last year's figure in "(At 31 December 2024, there were … €2,400,000)"
        self.assertEqual(forwards("At 31 December 2025, there were EURO forward foreign currency contracts in place which "
                                  "all matured within nine months of the period end amounting to €2,269,479 (At 31 December "
                                  "2024, there were Euro forward foreign currency contracts in place amounting to €2,400,000)."),
                         [("contracts", 2_269_479, "EUR", "", 2_400_000)])
        self.assertEqual(forwards("The fair value of the forward-foreign currency contracts at 31 December 2025 is $92,741, "
                                  "and is included within other creditors."), [("fair value", 92_741, "USD", "", None)])
        # a profit or loss on the contracts taken to the P&L isn't their size (Jeroboams); nor is a table run together
        # by OCR (Needwood)
        self.assertEqual(forwards("The fair value profit on forward exchange contracts taken to the statement of "
                                  "comprehensive income was £1,984 (2024 loss: £40,249)."), [])
        self.assertEqual(forwards("Trade creditors 3,941,358 3,644,726 Other creditors 143,196 116,513 Accruals and "
                                  "deferred income 86,193 $2,715 Financial instruments loss on forward contracts 54,891 -"), [])
        # a fair value given as a gain is still the contracts' value (D.R. Wakefield)
        self.assertEqual(forwards("The fair value of the forward foreign currency contracts at 31 January 2026 was a gain "
                                  "of £530,752 (2025: loss of £172,023)."), [("fair value", 530_752, "GBP", "", 172_023)])
        # "outstanding contracts" in the sentence after the one naming forward contracts
        self.assertEqual(forwards("The Company enters into forward exchange contracts to hedge certain portions of forecasted "
                                  "cash flows denominated in foreign currencies. At the year end the company had outstanding "
                                  "contracts to sell US$1,250,000 (2024: US$900,000)."),
                         [("contracts", 1_250_000, "USD", "sell", 900_000)])

    def test_tables_in_the_notes(self):
        page = ("Financial instruments\n                                      Note    2024     2023\n"
                "                                              £'000    £'000\n"
                "Forward foreign exchange contracts    21     (123)       45\n\n"
                "Currency profile\n                     £'000\nUS dollars          1,234\nEuro                  567\n"
                "Sterling            9,999\n")
        found = fx_notes.read([page])
        self.assertEqual([(f["what"], f["amount"], f["prior"]) for f in found["fx_forwards"]], [("table", 123_000, 45_000)])
        self.assertEqual([(b["in"], b["amount"]) for b in found["fx_balances"]], [("USD", 1_234_000), ("EUR", 567_000)])

    def test_forward_sizes_from_the_forwards_sample(self):
        """Real lines from companies the list said use forwards but showed no size for (FX notes sample, 5 Nov)."""
        # BJA Trading: the dates and the rate aren't amounts — the sentence isn't a table run together.
        bja = fx_notes.read(["Hedging Contracts\nThe company entered into a Barclays Forward Exchange Contract for "
                             "$250,000 at a rate of 1.338116 for delivery between 29/12/2025 and 16/03/2026. The company "
                             "entered into a Barclays Forward Exchange Contract for $500,000 at a rate of 1.345271 for "
                             "delivery between 12/01/2026 and 30/03/2026."])
        self.assertEqual([(f["what"], f["amount"], f["ccy"]) for f in bja["fx_forwards"]],
                         [("contracts", 250_000, "USD"), ("contracts", 500_000, "USD")])
        # … and the bank they buy them from is their FX provider today.
        named = incumbent.text_evidence("The company entered into a Barclays Forward Exchange Contract for $250,000 at "
                                        "a rate of 1.338116.")["fx_providers"]
        self.assertEqual([p["name"] for p in named], ["Barclays (forward contracts)"])
        self.assertEqual([p["name"] for p in incumbent.text_evidence(
            "Forward foreign exchange contracts are arranged with HSBC UK Bank plc.")["fx_providers"]],
                         ["HSBC (forward contracts)"])
        self.assertEqual(incumbent.text_evidence("The company banks with Barclays. It uses forward contracts to buy "
                                                 "euros.")["fx_providers"], [])   # the bank isn't named for them
        # Jeroboams: the creditors row is the contracts' value; the P&L line above it ("Loss on derivative ⏎
        # forward contracts (1,984)") is not.
        jeroboams = ("PROFIT AND LOSS ACCOUNT 2025 2024 £ £\nLoss on derivative\nforward contracts 6 (1,984 ) 40,249\n"
                     "Interest payable and similar expenses 7 (32,961 ) 37,770\n"
                     "12. CREDITORS: AMOUNTS FALLING DUE WITHIN ONE YEAR 2025 2024 £ £\n"
                     "Derivative forward contracts 43,393 45,377\nAccruals and deferred income 981,507 1,373,662\n"
                     "The company uses forward foreign exchange contracts to fix the cost of wine bought in euros.")
        found = fx_notes.read([jeroboams])["fx_forwards"]
        self.assertEqual([(f["what"], f["amount"], f["prior"]) for f in found], [("table", 43_393, 45_377)])
        self.assertEqual(fx_notes._forward_line(found[0]), "forward contracts £43k in the notes' tables (prior year £45k)")
        self.assertEqual(fx_notes.read(["Freight\nForward contracts 43,393 45,377\n"])["fx_forwards"], [])   # not currency
        # Community Foods: the hedging reserve is the open currency hedges' value…
        community = ("The company uses forward foreign exchange contracts to hedge its US dollar purchases.\n"
                     "Capital and reserves Note 2025 2024\nHedging reserve 20 710,411 (537,081)\n"
                     "Retained earnings 20 2,828,474 1,007,216\n")
        found = fx_notes.read([community])["fx_forwards"]
        self.assertEqual([(f["what"], f["amount"], f["prior"]) for f in found], [("hedge reserve", 710_411, 537_081)])
        self.assertEqual(fx_notes._forward_line(found[0]),
                         "hedging reserve £710k (the open currency hedges' value) (prior year £537k)")
        # … but not when interest rate swaps share it, nor without currency forwards.
        self.assertEqual(fx_notes.read([community + "The group also holds interest rate swaps.\n"])["fx_forwards"], [])
        self.assertEqual(fx_notes.read(["Capital and reserves\nHedging reserve 20 710,411 (537,081)\n"])["fx_forwards"], [])

    def test_turnover_by_region_from_text(self):
        page = ("Turnover\nAn analysis of turnover by geographical market is given below:\n"
                "                         2025     2024\n                          £m       £m\n"
                "United Kingdom            40.1     38.0\nEurope (excluding UK)      12.0     11.5\n"
                "USA and Canada             8.0      6.0\n")
        regions, number = accounts.regions_from_pages(["Strategic report", page], turnover=60_100_000)
        self.assertEqual(number, 2)
        self.assertEqual(regions[1:], [{"region": "Europe", "value": 12_000_000},
                                       {"region": "USA and Canada", "value": 8_000_000}])
        self.assertEqual(accounts.overseas_share_from(regions, 60_100_000), round(20_000_000 / 60_100_000, 3))
        self.assertIsNone(accounts.overseas_share_from(regions, 90_000_000))   # rows don't add up to turnover
        cols = fx_notes.columns({"regions": regions, "regions_page": 2, "format": "pdf"}, "X LTD", "https://doc")
        self.assertEqual(cols["turnover_regions"], "United Kingdom £40.1m · Europe £12m · USA and Canada £8m")
        self.assertEqual(cols["turnover_regions_url"], "https://doc#page=2")
        self.assertEqual(fx_notes.filed_proof(cols)[0], 20)

    def test_run_summary_counts_the_fx_facts(self):
        rows = [main.new_row(untapped_reasons="x", fx_forwards="Forward contracts to buy US$5m", fx_today="Uses forward contracts",
                             currency_source="forward contracts in the accounts", filed_fx_score="40", fx_gain_loss_gbp="-60000"),
                main.new_row(untapped_reasons="x", currency_source="HMRC customs (estimated mix)", filed_fx_score="0")]
        with mock.patch.object(excel, "is_checked", lambda r: True):
            lines = main.fx_summary(rows)
        self.assertIn("forward contracts with a size 1", lines[0])
        self.assertIn("how they handle FX Uses forward contracts 1", lines[0])
        self.assertIn("FX gain/loss 1 (£50k+ 1)", lines[0])
        self.assertIn("HMRC customs (estimated mix) 1", lines[1])
        self.assertIn("50+ 0, 1-49 1, none 1", lines[3])


class TestGroupAccounts(unittest.TestCase):
    """A subsidiary's UK parent's accounts: size and FX from the group (sourcer/group.py)."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for patcher in (mock.patch.object(register_cache, "CACHE_DIR", tmp.name),
                        mock.patch.object(register_cache, "CACHE_DAYS", 7),
                        mock.patch.dict(group.stats, {"read": 0, "cached": 0, "skipped": 0})):
            patcher.start()
            self.addCleanup(patcher.stop)

    @staticmethod
    def owner(name, number, country="England", ceased=""):
        return {"kind": "corporate", "name": name, "registration_number": number, "country": country, "ceased_on": ceased}

    def test_uk_parent(self):
        self.assertEqual(group.uk_parent([self.owner("VINI HOLDING SPA", "IT998", "Italy"),
                                          self.owner("OLD HOLDCO LTD", "123", ceased="2024-01-01"),
                                          self.owner("ACME HOLDINGS LIMITED", "1234567")]),
                         ("01234567", "ACME HOLDINGS LIMITED"))
        self.assertEqual(group.uk_parent([self.owner("SCOT HOLDINGS LTD", "SC123456", "Scotland")]),
                         ("SC123456", "SCOT HOLDINGS LTD"))
        self.assertIsNone(group.uk_parent([{"kind": "individual", "name": "Mr A", "registration_number": ""}]))

    def test_up_to_the_parent_that_files_turnover_read_once(self):
        read = []
        facts = {"00000100": {"turnover": None}, "00000200": {"turnover": 80_000_000, "period_end": "2025-12-31",
                                                                 "turnover_basis": "group", "fx_forwards": [],
                                                                 "format": "ixbrl"}}
        with mock.patch.object(accounts, "facts_from_latest_accounts", lambda n, k: read.append(n) or facts[n]), \
                mock.patch.object(companies_house, "get_owners",
                                  lambda n, k: [self.owner("TOP GROUP LIMITED", "200")] if n == "00000100" else []):
            found = group.parent_accounts([self.owner("MID HOLDCO LIMITED", "100")], "key")
            again = group.parent_accounts([self.owner("MID HOLDCO LIMITED", "100")], "key")
        self.assertEqual((found["number"], found["name"], found["turnover"], found["hops"]),
                         ("00000200", "TOP GROUP LIMITED", 80_000_000, 2))
        self.assertEqual(again["number"], "00000200")
        self.assertEqual(read, ["00000100", "00000200"])   # each parent read once; the second subsidiary uses the cache
        self.assertEqual(group.label(found), "TOP GROUP LIMITED (00000200) — the parent's parent")

    def test_a_holding_companys_own_turnover_isnt_the_groups(self):
        """Cromwell's parent filed £5.8m of its own over a £240m business; Caribbean Trading's £0 (FX notes sample)."""
        self.assertFalse(group.is_group_figure({"turnover": 5_800_000, "turnover_basis": "company"}, 239_700_000))
        self.assertFalse(group.is_group_figure({"turnover": 0, "turnover_basis": "group"}))
        self.assertFalse(group.is_group_figure({"turnover": 30_000_000, "turnover_basis": "company"}))   # size unknown
        self.assertTrue(group.is_group_figure({"turnover": 63_700_000, "turnover_basis": "group"}, 43_400_000))
        self.assertTrue(group.is_group_figure({"turnover": 80_300_000, "turnover_basis": ""}, 80_300_000))
        # the holding company isn't the group: one level up to its own UK parent, which is
        facts = {"00000100": {"turnover": 5_800_000, "turnover_basis": "company"},
                 "00000200": {"turnover": 300_000_000, "turnover_basis": "group"}}
        with mock.patch.object(accounts, "facts_from_latest_accounts", lambda n, k: facts[n]), \
                mock.patch.object(companies_house, "get_owners",
                                  lambda n, k: [self.owner("TOP GROUP LIMITED", "200")] if n == "00000100" else []):
            found = group.parent_accounts([self.owner("HOLDCO LIMITED", "100")], "key", own_turnover=239_700_000)
        self.assertEqual((found["number"], found["hops"]), ("00000200", 2))

    def test_parent_reads_are_capped_a_run(self):
        with mock.patch.object(group, "READS_MAX_PER_RUN", 0), \
                mock.patch.object(accounts, "facts_from_latest_accounts", lambda n, k: self.fail("read over budget")):
            self.assertIsNone(group.parent_accounts([self.owner("ACME HOLDINGS LIMITED", "1234567")], "key"))
        self.assertEqual(group.stats["skipped"], 1)

    def test_subsidiary_row_sized_and_scored_by_its_group(self):
        g = {"number": "01234567", "name": "ACME HOLDINGS LIMITED", "turnover": 120_000_000, "hops": 1,
             "facts": {"turnover": 120_000_000, "period_end": "2025-12-31", "format": "pdf", "turnover_page": 12,
                       "accounts_url": "https://doc", "turnover_source": "accounts p12: group profit and loss account",
                       "fx_gain_loss": -250_000,
                       "fx_forwards": [{"what": "contracts", "amount": 5_000_000, "ccy": "USD", "direction": "buy",
                                        "prior": None, "sentence": "contracts to buy US$5m", "page": 30}]}}
        company = {"company_name": "ACME TRADING LIMITED", "company_number": "07654321",
                   "accounts_category": "audit-exemption-subsidiary", "sic_codes": ["46900"]}
        row = main.company_row({"id": "x", "name": "N", "currency_pairs": []}, company, None, [], True,
                               facts={}, owners=[], charges=[], today=date(2026, 11, 4), group=g)
        self.assertEqual((row["turnover_gbp"], row["turnover_basis"]), ("120000000", "group"))
        self.assertTrue(row["turnover_source"].startswith("group turnover: parent ACME HOLDINGS LIMITED (01234567)'s accounts"))
        self.assertEqual(row["turnover_url"], "https://doc#page=12")
        self.assertEqual(row["group_parent_accounts"], "ACME HOLDINGS LIMITED (01234567): group turnover £120m")
        self.assertEqual(row["group_fx"], "Forward contracts to buy US$5m; FX loss £250k")
        self.assertEqual(row["group_fx_url"], "https://doc#page=30")
        self.assertEqual(row["group_fx_score"], "65")                     # forwards 40 + FX loss 25
        self.assertEqual(row["filed_fx_score"], "32")                     # half of the group's, none of its own
        self.assertIn("group (ACME HOLDINGS LIMITED)", row["filed_fx"])
        self.assertTrue(row["section"].startswith("Core"))


class TestGroupInThePipeline(PipelineTestCase):
    def test_audit_exempt_subsidiary_kept_when_its_group_is_in_the_band(self):
        parent = {"kind": "corporate-entity-person-with-significant-control", "name": "PLAIN WHOLESALE LIMITED",
                  "notified_on": "2016-04-06", "identification": {"country_registered": "England", "registration_number": "05"}}
        with mock.patch.object(register_cache, "CACHE_DAYS", 7), \
                mock.patch.dict(FILINGS, {"06": [], "00000005": FILINGS["05"]}), \
                mock.patch.object(pdf, "to_text", lambda data: (PDF_TEXT_05.replace(   # the parent's group accounts
                    "Profit and loss account", "Consolidated profit and loss account"), "pdf")):   # SUB WINES: no figures
            with mock.patch.object(register_cache, "CACHE_DIR", os.path.join(self.tmp.name, "one")):
                alone = {r["company_number"] for r in self.run_bulk(news_check=False, min_turnover=25_000_000)}
            self.assertNotIn("06", alone)                       # nothing confirms its size: dropped, as before
            with mock.patch.dict(OWNERS, {"06": [parent]}), \
                    mock.patch.object(register_cache, "CACHE_DIR", os.path.join(self.tmp.name, "two")):
                rows = {r["company_number"]: r for r in self.run_bulk(news_check=False, min_turnover=25_000_000)}
                calls = len(self.fake.calls)
                again = {r["company_number"]: r for r in self.run_bulk(news_check=False, min_turnover=25_000_000)}
            self.assertEqual(again["06"]["turnover_gbp"], "31500000")   # next run: from the cache…
            self.assertFalse([u for u in self.fake.calls[calls:] if "/00000005/" in u])   # …no parent calls
        sub = rows["06"]
        self.assertEqual((sub["turnover_gbp"], sub["turnover_basis"]), ("31500000", "group"))   # its parent's £31.5m
        self.assertTrue(sub["group_parent_accounts"].startswith("PLAIN WHOLESALE LIMITED (00000005)"))


class TestQualify(unittest.TestCase):
    def test_out_check_yes_and_warm_routes(self):
        from sourcer import qualify
        german = [{"kind": "corporate", "name": "Acme GmbH", "country": "Germany", "ceased_on": ""}]
        q = qualify.assess(german, {}, {"confidence": "High"}, "", 12, False, "", "")
        self.assertEqual((q["qualified"], q["qualify_reason"]),
                         ("Check", "owned by Acme GmbH (Germany): pitch the UK team; ask whether FX is run here or by "
                                   "the parent"))
        # its own accounts show FX handled locally: the UK team is the buyer
        self.assertEqual(qualify.assess(german, {}, {"confidence": "High"}, "Uses forward contracts", 12, False, "", "")
                         ["qualified"], "Yes")
        q = qualify.assess([], {}, {"confidence": "Low"}, "", 0, False, "", "")
        self.assertEqual(q["qualified"], "Out")                                   # niche default only
        self.assertEqual(qualify.assess([], {}, {"confidence": "Low"}, "", 6, False, "", "")["qualified"], "Yes")  # customs
        big4 = {"auditor": "KPMG", "auditor_tier": "Big Four"}
        q = qualify.assess([], big4, {"confidence": "High"}, "Uses forward contracts", 12, False, "", "")
        self.assertEqual(q["qualified"], "Check")
        self.assertEqual(qualify.assess([], {"net_assets": -250_000}, {"confidence": "High"}, "", 12, False, "", "")
                         ["qualify_reason"], "net liabilities of £250,000 in the latest accounts")
        with mock.patch.dict(os.environ, {"WARM_AUDITORS": "Shaw Gibbs, Menzies"}):
            q = qualify.assess([], {"auditor": "Shaw Gibbs"}, {"confidence": "High"}, "", 12, True, "Investec", "Lmuk Bidco Limited")
        self.assertEqual(q["warm_route"], "existing Investec relationship (charge or bankers line); private-equity backed "
                                          "(Lmuk Bidco Limited): route in through the sponsor; auditor Shaw Gibbs is an introducer")
        with mock.patch.dict(qualify.QUALIFY_RULES, {"check_foreign_parent": False}):
            self.assertEqual(qualify.assess(german, {}, {"confidence": "High"}, "", 12, False, "", "")["qualified"], "Yes")


class TestReviewFixesIncumbent(unittest.TestCase):
    TODAY = date(2026, 10, 22)

    def test_going_concern_until_is_not_a_facility_end(self):
        text = ("The directors have prepared cash flow forecasts for the period until 31 December 2027 which show that "
                "the company can operate within its existing banking facilities.")
        self.assertEqual(incumbent.text_evidence(text)["facility_dates"], [])
        real = "The revolving credit facility expires on 31 March 2027."
        self.assertEqual([d["date"] for d in incumbent.text_evidence(real)["facility_dates"]], ["2027-03-31"])

    def test_hedgers_with_speculative_boilerplate_still_use_forwards(self):
        text = ("The company uses forward foreign exchange contracts to manage currency risk; these are not used for "
                "speculative purposes. The company does not use derivative financial instruments for speculative purposes.")
        self.assertEqual(incumbent.text_evidence(text)["fx_policy"]["policy"], "Uses forward contracts")
        only_boilerplate = "The company does not use derivative financial instruments for speculative purposes."
        self.assertEqual(incumbent.text_evidence(only_boilerplate)["fx_policy"], {})
        self.assertEqual(incumbent.text_evidence("Forward contracts are not used.")["fx_policy"], {})

    def test_everyday_words_are_not_fx_providers(self):
        self.assertEqual(incumbent.text_evidence("We aim to extend our global reach across Europe.")["fx_providers"], [])
        self.assertEqual(incumbent.text_evidence("Payments are made through Ebury.")["fx_providers"][0]["name"], "Ebury")

    def test_past_and_vague_dates_dont_open_a_call(self):
        def facts(when):
            return {"facility_dates": [{"date": when, "written": when, "sentence": "The RCF expires"}]}
        self.assertIsNone(incumbent.next_facility_end(facts("2026-10-01"), self.TODAY))          # already passed
        self.assertIsNone(incumbent.next_facility_end(facts("2026-09"), self.TODAY))
        self.assertIsNotNone(incumbent.next_facility_end(facts("2026-10"), self.TODAY))         # runs to 31 Oct
        self.assertIsNone(incumbent.next_facility_end(facts("2026"), self.TODAY))                # this year: may have passed
        self.assertEqual(hooks.find_hooks(facts("2028"), [], [], [], today=self.TODAY), [])      # a bare year never opens
        self.assertEqual(incumbent.text_evidence("The loan facility is repayable on 15/31/2027.")["facility_dates"], [])
        self.assertEqual([d["date"] for d in incumbent.text_evidence(
            "The loan facility is repayable on 31/03/2027.")["facility_dates"]], ["2027-03-31"])

    def test_accounting_policy_wording_is_not_using_forwards(self):
        policy = ("Other financial liabilities Derivatives, including interest rate swaps and forward foreign exchange "
                  "contracts, are not basic financial instruments.")
        self.assertEqual(incumbent.text_evidence(policy)["fx_policy"], {})
        used = policy + " The group manages its euro purchases with forward foreign exchange contracts."
        self.assertIn("euro purchases", incumbent.text_evidence(used)["fx_policy"]["sentence"])

    def test_bare_forward_contracts_need_currency_context(self):
        shipping = ("The group has entered forward contracts that fix the costs of shipping sea containers from China "
                    "at least three months in advance.")
        self.assertEqual(incumbent.text_evidence(shipping)["fx_policy"], {})
        materials = "Forward contracts for raw materials, diesel and natural gas have been used to limit cost increases."
        self.assertEqual(incumbent.text_evidence(materials)["fx_policy"], {})
        fx = ("Foreign currency risk. The group buys stock in US dollars. The exposure is monitored by the board and "
              "managed using forward contracts.")
        self.assertEqual(incumbent.text_evidence(fx)["fx_policy"]["policy"], "Uses forward contracts")
        self.assertEqual(incumbent.text_evidence(
            "Using forward contracts to mitigate exchange variances.")["fx_policy"]["policy"], "Uses forward contracts")

    def test_interest_rate_wording_and_negated_natural_hedge(self):
        interest = ("The company does not use derivative financial instruments to manage interest rate costs and as such, "
                    "no hedge accounting is applied.")
        self.assertEqual(incumbent.text_evidence(interest)["fx_policy"], {})
        fx = "The company does not use derivative financial instruments to manage foreign currency transactions."
        self.assertEqual(incumbent.text_evidence(fx)["fx_policy"]["policy"], "Doesn't hedge")
        negated = "Sterling flows are not naturally hedged at company level but are managed at group level."
        self.assertEqual(incumbent.text_evidence(negated)["fx_policy"], {})

    def test_intercompany_loan_is_not_a_bank_facility(self):
        text = ("In respect of Intercompany loan notes becoming due for repayment on 31 July 2025; the repayment date has "
                "been renegotiated after the year end and extended to 31 July 2030.")
        self.assertEqual(incumbent.text_evidence(text)["facility_dates"], [])

    def test_charge_holder_initialisms(self):
        self.assertEqual(companies_house.holder_name("Hsbc UK Bank PLC"), "HSBC UK Bank PLC")
        self.assertEqual(companies_house.holder_name("Rbs  Invoice Finance Limited"), "RBS Invoice Finance Limited")
        self.assertEqual(companies_house.holder_name("Lloyds Bank PLC"), "Lloyds Bank PLC")

    def test_old_debenture_is_outside_the_renewal_window(self):
        old = {"name": "HSBC UK Bank PLC", "created_on": "2004-03-01", "status": "outstanding", "classification": "",
               "particulars": "", "floating_all": True, "floating": True}
        self.assertEqual(hooks.find_hooks({}, [], [old], [], today=self.TODAY), [])
        recent = {**old, "created_on": "2022-06-01"}
        self.assertEqual([h["kind"] for h in hooks.find_hooks({}, [], [recent], [], today=self.TODAY)], ["bank_since"])

    def test_a_finance_director_leaving_the_board_is_a_trigger(self):
        company = {"company_name": "ACME LIMITED", "company_number": "01234567", "accounts_category": "full",
                   "sic_codes": ["46900"]}
        left = [{"name": "Amy Lee", "occupation": "Finance Director", "resigned_on": "2026-03-31"}]
        row = main.company_row({"id": "x", "name": "N", "currency_pairs": []}, company, None, [], True,
                               facts={}, owners=[], charges=[], today=date(2026, 10, 28), former_fd=left)
        self.assertIn("finance director Amy Lee left the board 2026-03", row["triggers"])
        self.assertEqual(row["former_finance_director"], "Amy Lee (Finance Director), left the board 2026-03-31")
        long_ago = [{**left[0], "resigned_on": "2024-01-31"}]
        row = main.company_row({"id": "x", "name": "N", "currency_pairs": []}, company, None, [], True,
                               facts={}, owners=[], charges=[], today=date(2026, 10, 28), former_fd=long_ago)
        self.assertNotIn("left the board", row["triggers"])
        self.assertTrue(row["former_finance_director"])

    def test_warm_route_names_the_runs_own_bank(self):
        company = {"company_name": "ACME LIMITED", "company_number": "01234567", "accounts_category": "full",
                   "sic_codes": ["46900"]}
        with mock.patch.dict(os.environ, {"OWN_BANK": "Investec"}):
            row = main.company_row({"id": "x", "name": "N", "currency_pairs": []}, company, None, [], True,
                                   facts={}, owners=[], charges=[], today=self.TODAY,
                                   bank={"own_bank": True}, own_bank_name="Barclays")
        self.assertIn("existing Barclays relationship", row["warm_route"])


class TestUploadSenseChecks(unittest.TestCase):
    def test_the_last_gate_clears_implausible_figures_and_lines_built_on_them(self):
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
        import to_accounts_json
        row = {"turnover_gbp": "89700000", "fx_gain_loss_gbp": "-597", "employees": "1",
               "fact_1": "Saw turnover grew 12000% to £38.5m", "fact_2": "FX gain £20k", "opener": "Hi"}
        self.assertEqual(to_accounts_json.sanity(row),
                         ["FX under £1,000", "fact_1: growth over 500%", "holding company's staff"])
        self.assertEqual((row["fx_gain_loss_gbp"], row["fact_1"], row["fact_2"], row["employees"]),
                         ("", "", "FX gain £20k", ""))
        big = {"turnover_gbp": "40000000000", "fx_wallet_high_gbp": "9000000000"}
        self.assertEqual(to_accounts_json.sanity(big), ["turnover over £5bn"])
        self.assertEqual(big["fx_wallet_high_gbp"], "")
        regions = {"turnover_gbp": "36946000", "turnover_regions": "United Kingdom £30m · Europe £12.8m"}
        self.assertEqual(to_accounts_json.sanity(regions), ["regions over turnover"])
        sens = {"turnover_gbp": "32900000", "fx_sensitivity": "12% move in sterling against USD: £35.1m on profit — growth"}
        self.assertEqual(to_accounts_json.sanity(sens), ["sensitivity over half of turnover"])
        fine = {"turnover_gbp": "50000000", "fx_gain_loss_gbp": "-250000", "employees": "300",
                "fx_sensitivity": "10% move in sterling: £450k on profit — …",
                "fact_1": "Saw turnover grew 25% to £50m"}
        self.assertEqual(to_accounts_json.sanity(fine), [])


class TestFxFilings(unittest.TestCase):
    def test_an_unscaled_fx_tag_in_thousands_accounts_is_scaled_like_the_rest(self):
        doc = re.sub(rb'(GainLossDueToForeignExchange[^>]*?)scale="3"', rb'\1scale="0"', ixbrl(scale="3"))
        facts = accounts.extract_facts(doc)
        self.assertEqual(facts["turnover"], 23_412_000)
        self.assertEqual((facts["fx_gain_loss"], facts["fx_gain_loss_prior"]), (-420_000, -90_000))
        self.assertIn("the tag carried no scale", facts["fx_gain_loss_evidence"])
        pounds = accounts.extract_facts(re.sub(rb'scale="3"', b'scale="0"', ixbrl(scale="3")))
        self.assertEqual(pounds["fx_gain_loss"], -420)   # £ accounts, £23k turnover: nothing to borrow, small firm

    def test_a_headcount_is_the_figure_shown_whatever_its_scale(self):
        for scale in ("-2", "0", "3"):
            doc = ixbrl().replace(b"</table>", (
                '<tr><td>Employees</td><td><ix:nonFraction name="core:AverageNumberEmployeesDuringPeriod" '
                f'contextRef="FY2024" unitRef="shares" scale="{scale}">104</ix:nonFraction></td></tr></table>').encode(), 1)
            self.assertEqual(accounts.extract_facts(doc)["employees"], 104, scale)
        holding = ixbrl(current="247,200", scale="3").replace(b"</table>", (
            '<tr><td>Employees</td><td><ix:nonFraction name="core:AverageNumberEmployeesDuringPeriod" '
            'contextRef="FY2024" unitRef="shares" scale="0">6</ix:nonFraction></td></tr></table>').encode(), 1)
        self.assertIsNone(accounts.extract_facts(holding)["employees"])   # £247m and 6 staff: the parent's own

    def test_implausible_figures_on_the_list_move_to_a_check(self):
        rows = [{"company_name": "LISTER", "turnover_gbp": "89700000", "fx_gain_loss_gbp": "-597",
                 "fx_gain_loss_evidence": "tagged in the accounts", "filed_fx_score": 10, "fx_in_filing": True},
                {"company_name": "ELAND", "turnover_gbp": "317766100000000000", "employees": "40", "filed_fx_score": 20},
                {"company_name": "SCHAEFFLER", "turnover_gbp": "163400000", "filed_fx_score": 105,
                 "fx_forwards": "Forward contracts £464k in the notes' tables (prior year £59.4m)",
                 "fx_forwards_evidence": '"Foreign exchange forward contract 49 464 59,476 48,690" (filed accounts)',
                 "hmrc_trade": "HMRC customs records: imports in 12 of the last 12 months (matched on the registered name)"},
                {"company_name": "FINE", "turnover_gbp": "50000000", "fx_gain_loss_gbp": "-250000", "filed_fx_score": 25,
                 "fx_forwards": "Forward contracts of €1m", "fx_forwards_evidence": '"forward contracts of €1m to buy euros"'}]
        rows.append({"company_name": "MANTON", "employees": "1072000", "size_estimate": "Size likely £107bn–£322bn",
                     "size_estimate_basis": "from 1,072,000 staff — not filed turnover", "filed_fx_score": 30})
        rows.append({"company_name": "EXOL", "employees": "1", "turnover_gbp": "89400000", "filed_fx_score": 30})
        self.assertEqual(filings.tidy(rows), 5)
        self.assertEqual((rows[4]["employees"], rows[4]["size_estimate"]), ("1072", "likely £107.2m–£321.6m"))
        self.assertEqual(rows[5]["employees"], "")
        self.assertEqual(rows[0]["fx_gain_loss_gbp"], "")
        self.assertIn("probably in £'000", rows[0]["fx_gain_loss_check"])
        self.assertEqual(rows[1]["turnover_gbp"], "")
        self.assertIn("too big to be right", rows[1]["turnover_check"])
        self.assertEqual(rows[2]["fx_forwards"], "")
        self.assertIn("HMRC customs: imports in 12 of the last 12 months (+20)", rows[2]["filed_fx"])
        self.assertEqual((rows[3]["fx_gain_loss_gbp"], rows[3]["filed_fx_score"]), ("-250000", 25))   # untouched

    def test_owned_abroad_without_local_fx_is_marked_and_ranked_lower(self):
        rows = [{"filed_fx_score": 60, "owner": "Owned by CLOETTA AB (Sweden) — overseas parent"},
                {"filed_fx_score": 60, "owner": "Owned by ACME GMBH (Germany) — overseas parent",
                 "incumbent_bank": "HSBC UK Bank plc: all-assets debenture since 3 Mar 2021"},
                {"filed_fx_score": 60, "owner": "Owned by ACME (HOLDINGS) LIMITED (Jersey) — overseas parent"},
                {"filed_fx_score": 60, "owner": "Owned by ACME HOLDINGS LIMITED (UK, 01234567)"},
                {"filed_fx_score": 60}]
        self.assertEqual(filings.mark_abroad(rows), 1)
        self.assertIn("Owned from Sweden (CLOETTA AB) — pitch the UK team", rows[0]["run_from_abroad"])
        self.assertEqual([r["rank_score"] for r in rows], [50, 60, 60, 60, 60])
        self.assertEqual(filings.owner_abroad(rows[2]), ("", ""))     # Jersey: a UK owner's holding company

    def test_overseas_owner_and_local_fx_signs(self):
        owners = [{"kind": "individual", "name": "A", "country": "France"},
                  {"kind": "corporate", "name": "OLD BV", "country": "Netherlands", "ceased_on": "2020-01-01"},
                  {"kind": "corporate", "name": "BARENTZ BV", "country": "NETHERLANDS"}]
        self.assertEqual(hooks.overseas_owner(owners)["name"], "BARENTZ BV")
        self.assertIsNone(hooks.overseas_owner([{"kind": "corporate", "name": "X", "country": "England"}]))
        self.assertIn("Netherlands", hooks.run_from_abroad("BARENTZ BV", "NETHERLANDS", {}))
        self.assertEqual(hooks.run_from_abroad("BARENTZ BV", "NETHERLANDS", {"fx_today": "Uses forward contracts"}), "")

    """The Recent FX filings scanner over a bulk accounts zip laid out like Companies House's."""

    def _zip(self, folder, docs):
        path = os.path.join(folder, "Accounts_Bulk_Data-2026-11-04.zip")
        with zipfile.ZipFile(path, "w") as zf:
            for name, body in docs.items():
                zf.writestr(name, body)
        return path

    def test_screen_read_and_keep_big_companies_whose_filing_shows_fx(self):
        named = ixbrl(current="45,000").replace(
            b"<table>", b'<p><ix:nonNumeric name="bus:EntityCurrentLegalOrRegisteredName" contextRef="FY2024">'
                        b"ACME &amp; SONS LIMITED</ix:nonNumeric></p><table>")
        tiny = b"<html><body>Micro-entity accounts. Turnover not shown.</body></html>"
        small = ixbrl(current="900", prior="800")   # £0.9m tagged: screened out without being read
        with tempfile.TemporaryDirectory() as d:
            path = self._zip(d, {"Prod223_0001_01234567_20241231.html": named,
                                 "Prod223_0002_07654321_20241231.html": tiny,
                                 "Prod223_0003_SC123456_20241231.html": small,
                                 "readme.txt": b"not accounts"})
            filings.stats.update(files=0, read=0, hits=0, seconds=0.0)
            hits = filings.scan(path, workers=1)
        self.assertEqual(filings.stats["files"], 3)
        self.assertEqual(filings.stats["read"], 1)   # only the £45m filing passed the quick screen
        self.assertEqual(len(hits), 1)
        row = hits[0]
        self.assertEqual((row["company_number"], row["company_name"], row["filed"], row["turnover_gbp"]),
                         ("01234567", "ACME & SONS LIMITED", "2026-11-04", "45000000"))
        self.assertEqual(row["fx_gain_loss_gbp"], "-420000")
        self.assertIn("FX loss £420k", row["filed_fx"])
        self.assertTrue(row["accounts_url"].endswith("/company/01234567/filing-history"))
        # the floor decides: under it, read but not kept
        with tempfile.TemporaryDirectory() as d:
            path = self._zip(d, {"Prod223_0001_01234567_20241231.html": ixbrl()})   # £23.4m
            self.assertEqual(filings.scan(path, workers=1, min_turnover=25_000_000), [])
            self.assertEqual(len(filings.scan(path, workers=1)), 1)   # the £20m default floor

    def test_what_counts_as_fx_and_one_row_per_group(self):
        uk_only = {"turnover": 27e6, "regions": [{"region": "United Kingdom", "value": 27e6}]}
        self.assertFalse(filings.shows_fx(uk_only, "Doesn't hedge"))                    # ACS Technology
        self.assertFalse(filings.shows_fx({"turnover": 34e6, "fx_balances": [{"amount": 304_000, "ccy": "GBP", "in": ""}]}, ""))
        self.assertTrue(filings.shows_fx({"turnover": 34e6, "fx_balances": [{"amount": 304_000, "ccy": "GBP", "in": "USD"}]}, ""))
        self.assertFalse(filings.shows_fx({"turnover": 32.8e6, "regions": [{"region": "United Kingdom", "value": 32.8e6},
                                                                          {"region": "Rest of Europe", "value": 22_556}]}, ""))
        self.assertTrue(filings.shows_fx({"turnover": 46.9e6, "regions": [{"region": "Middle East and Asia", "value": 21.3e6}]}, ""))
        self.assertTrue(filings.shows_fx({"fx_gain_loss": -958_000}, ""))
        self.assertTrue(filings.shows_fx({}, "Uses forward contracts"))
        # Burnley: the club and its holding company file the same year's figures — one row, the group's, naming the other
        club = {"company_number": "00054222", "company_name": "THE BURNLEY FOOTBALL & ATHLETIC COMPANY LIMITED",
                "filed": "2026-11-05", "period_end": "2026-07-31", "turnover_gbp": "144500000", "fx_gain_loss_gbp": "-958000",
                "turnover_basis": "company", "filed_fx_score": 25}
        holding = {**club, "company_number": "08335231", "company_name": "BURNLEY FC HOLDINGS LIMITED", "turnover_basis": "group"}
        merged = filings.merge([], [club, holding], today=date(2026, 11, 6))
        self.assertEqual([(r["company_number"], r.get("also_filed")) for r in merged],
                         [("08335231", "THE BURNLEY FOOTBALL & ATHLETIC COMPANY LIMITED (00054222)")])
        # LRS Broadhurst and its subsidiary: turnover a little different, the same FX loss to the pound
        lrs = {"company_number": "11691121", "company_name": "LRS BROADHURST HOLDINGS LIMITED", "filed": "2026-11-04",
               "period_end": "2026-03-31", "turnover_gbp": "36200000", "fx_gain_loss_gbp": "-22990",
               "turnover_basis": "group", "filed_fx_score": 45}
        spar = {**lrs, "company_number": "00666952", "company_name": "THE LONG RAKE SPAR CO LIMITED",
                "turnover_gbp": "35900000", "turnover_basis": "company"}
        other = {**lrs, "company_number": "01111111", "company_name": "OTHER LTD", "fx_gain_loss_gbp": "-500",
                 "turnover_gbp": "40000000"}   # a different company with a tiny FX line: never joined on it
        merged = filings.merge([], [spar, lrs, other], today=date(2026, 11, 6))
        self.assertEqual(sorted((r["company_number"], r.get("also_filed", "")) for r in merged),
                         [("01111111", ""), ("11691121", "THE LONG RAKE SPAR CO LIMITED (00666952)")])

    def test_size_from_staff_and_debtors_when_no_turnover_is_filed(self):
        band = filings.size_band({"employees": 85, "trade_debtors": 4_000_000})
        self.assertEqual((band["low"], band["high"]), (16_000_000, 25_500_000))   # debtors x4–8 ∩ staff x£100–300k
        self.assertEqual(filings.size_label(band), "likely £16m–£25.5m")
        self.assertEqual(band["basis"], "£4m owed by customers and 85 staff")
        apart = filings.size_band({"employees": 10, "trade_debtors": 10_000_000})   # they disagree: the whole span
        self.assertEqual((apart["low"], apart["high"]), (1_000_000, 80_000_000))
        self.assertIn("different sizes", apart["basis"])
        self.assertIsNone(filings.size_band({}))
        doc = ixbrl().replace(b"</table>", b'<tr><td>Trade debtors</td><td><ix:nonFraction name="core:TradeDebtorsTradeReceivables" '
                              b'contextRef="BS2024" unitRef="CUR" scale="3">4,200</ix:nonFraction></td></tr><tr><td>Staff</td><td>'
                              b'<ix:nonFraction name="core:AverageNumberEmployeesDuringPeriod" contextRef="FY2024" unitRef="shares" '
                              b'scale="0">85</ix:nonFraction></td></tr></table>')
        facts = accounts.extract_facts(doc)
        self.assertEqual((facts["trade_debtors"], facts["employees"]), (4_200_000, 85))
        # FRS 102 notes tag trade debtors "due within one year": a maturity, still the whole company's figure
        within = ixbrl().replace(b"</ix:resources>", b'<xbrli:context id="BS2024-1Y"><xbrli:entity><xbrli:identifier scheme="x">01'
                                 b'</xbrli:identifier><xbrli:segment><xbrldi:explicitMember dimension="core:MaturitiesOrExpirationPeriodsDimension">'
                                 b'core:WithinOneYear</xbrldi:explicitMember></xbrli:segment></xbrli:entity><xbrli:period><xbrli:instant>'
                                 b'2024-12-31</xbrli:instant></xbrli:period></xbrli:context></ix:resources>').replace(
            b"</table>", b'<tr><td>Trade debtors</td><td><ix:nonFraction name="core:TradeDebtorsTradeReceivables" contextRef="BS2024-1Y" '
                         b'unitRef="CUR" scale="3">3,900</ix:nonFraction></td></tr></table>')
        self.assertEqual(accounts.extract_facts(within)["trade_debtors"], 3_900_000)

    def test_small_company_filings_without_turnover_are_left_out(self):
        self.assertEqual(filings.accounts_regime("These financial statements have been prepared in accordance with the "
                                                 "provisions applicable to companies subject to the small companies regime."), "small")
        self.assertEqual(filings.accounts_regime("prepared under FRS 102 Section 1A"), "small")
        self.assertEqual(filings.accounts_regime("exemptions available to medium-sized companies"), "medium")
        self.assertEqual(filings.accounts_regime("Independent auditor's report to the members"), "")
        filleted = (b'<html><body><ix:nonFraction name="core:AverageNumberEmployeesDuringPeriod" contextRef="c" unitRef="u">'
                    b'400</ix:nonFraction><p>Foreign currency translation</p>'
                    b'<p>prepared in accordance with the small companies regime</p></body></html>')
        row, why = filings.assess(filleted, "01234567", "2025-12-31", "2026-11-05")
        self.assertIsNone(row)
        self.assertEqual(why, "read: no turnover filed, accounts prepared as a small company")
        # not filed as small, no turnover, too small on its own staff — FX in the filing: kept for a group check
        sub = (b'<html><body><ix:nonFraction name="core:AverageNumberEmployeesDuringPeriod" contextRef="c" unitRef="u">'
               b'20</ix:nonFraction><p>The principal exposures are to the US dollar and the euro; the company buys '
               b'its stock from suppliers in Germany.</p></body></html>')
        row, why = filings.assess(sub, "07654321", "2025-12-31", "2026-11-05")
        self.assertEqual((row["group_check"], why), (filings.GROUP_PENDING, "kept for a group check: no turnover filed, FX in the filing"))
        plain = b'<html><body><ix:nonFraction name="core:AverageNumberEmployeesDuringPeriod" contextRef="c" unitRef="u">20</ix:nonFraction></body></html>'
        self.assertIsNone(filings.assess(plain, "07654321", "2025-12-31", "2026-11-05")[0])

    def test_moved_up_bank_debt_and_fx_mentions(self):
        aa = lambda kind, made: {"type": "AA", "description": f"accounts-with-accounts-type-{kind}",
                                 "description_values": {"made_up_date": made}}
        history = [aa("medium", "2025-12-31"), aa("small", "2024-12-31"), aa("small", "2023-12-31")]   # BJA Trading
        self.assertEqual(filings.moved_up(history), "Moved up from small accounts (31 Dec 2024: small → 31 Dec 2025: medium-sized)")
        self.assertEqual(filings.moved_up([aa("full", "2025-12-31"), aa("full", "2024-12-31"), aa("small", "2023-12-31")]),
                         "Moved up from small accounts (31 Dec 2023: small → 31 Dec 2025: full)")
        self.assertEqual(filings.moved_up([aa("full", "2025-12-31"), aa("full", "2024-12-31")]), "")
        self.assertEqual(filings.moved_up([aa("small", "2025-12-31"), aa("medium", "2024-12-31")]), "")   # moved down
        self.assertEqual(filings.moved_up([{"type": "CS01", "description": "confirmation-statement"}]), "")
        self.assertEqual(filings.bank_debt({"bank_borrowings": 3_200_000}, ""), "Bank loans and overdrafts £3.2m (tagged in the accounts)")
        self.assertEqual(filings.bank_debt({}, "The group has a Revolving Credit Facility of £10m and bank loans secured on property."),
                         "Mentions revolving credit facility, bank loans")
        self.assertEqual(filings.bank_debt({}, "No borrowings."), "")
        text = ("Transactions in foreign currencies are translated at the rate ruling at the date of the transaction. "
                "The company buys most of its stock from suppliers in China, paid in US dollars. "
                "Turnover rose 12%. Sales to overseas customers grew strongly.")
        mentions, n = filings.fx_mentions(text)
        self.assertEqual(n, 3)
        self.assertTrue(mentions[0].startswith("The company buys most of its stock"))   # the business's own words first
        self.assertTrue(mentions[-1].startswith("Transactions in foreign currencies"))  # policy boilerplate last

    def test_mini_research_from_the_register(self):
        directors = [{"name": "Jane Smith", "appointed_on": "2026-06-01", "role": "director"},
                     {"name": "John Doe", "appointed_on": "2015-01-01", "role": "director"}]
        charges = [{"name": "HSBC UK BANK PLC", "status": "outstanding", "created_on": "2021-03-03",
                    "classification": "A registered charge", "particulars": "", "floating_all": True,
                    "url": "https://find-and-update.company-information.service.gov.uk/company/01/charges/x"}]
        owners = [{"kind": "corporate", "name": "ACME GMBH", "country": "Germany", "notified_on": "2016-04-06",
                   "ceased_on": "", "registration_number": "HRB 1"}]
        with mock.patch.object(companies_house, "get_active_directors", return_value=directors), \
                mock.patch.object(companies_house, "get_charges", return_value=charges), \
                mock.patch.object(companies_house, "get_owners", return_value=owners):
            got = filings.research("01234567", "ACME UK LIMITED", "key", today=date(2026, 11, 6))
        self.assertEqual(got["incumbent_bank"], "HSBC: all-assets debenture since 3 Mar 2021")
        self.assertTrue(got["incumbent_bank_url"].endswith("/charges/x"))
        self.assertEqual(got["owner"], "Owned by ACME GMBH (Germany) — overseas parent")
        self.assertIn("Jane Smith (appointed 1 Jun 2026)", got["directors"])
        self.assertIn("Jane Smith", got["triggers"])   # a director appointed in the last 12 months
        self.assertIn("google.com/search", got["fd_search_url"])
        self.assertEqual(filings.owner_line([{"kind": "individual", "name": "A", "ceased_on": ""},
                                             {"kind": "individual", "name": "B", "ceased_on": ""}]), "Owned by 2 individuals")
        self.assertEqual(filings.owner_line([{"kind": "corporate", "name": "PARENT LIMITED", "country": "England",
                                              "registration_number": "01111111", "ceased_on": ""}]),
                         "Owned by PARENT LIMITED (UK, 01111111)")

    def test_customs_records_decide_for_a_filing_without_fx(self):
        quiet = {"company_number": "00450581", "company_name": "CASTOLIN EUTECTIC LIMITED", "fx_in_filing": False,
                 "filed_fx_score": 0, "filed_fx": "", "size_estimate": "likely £16m–£32m"}
        loud = {"company_number": "01", "company_name": "ACME LIMITED", "fx_in_filing": True, "filed_fx_score": 25,
                "filed_fx": "FX loss £420k (+25)"}
        nothing = {"company_number": "02", "company_name": "PLAIN LIMITED", "fx_in_filing": False, "filed_fx_score": 0}
        trade = {"import_months": {"2026-0%d" % m for m in range(1, 10)}, "export_months": {"2026-01"},
                 "import_codes": Counter({"83111000": 9}), "export_codes": Counter()}
        kept, why = filings.finalise([quiet, loud, nothing], {"CASTOLIN EUTECTIC": trade})
        self.assertEqual([r["company_number"] for r in kept], ["00450581", "01"])
        self.assertTrue(kept[0]["hmrc_trade"].startswith("HMRC customs records: imports in 9 of the last 24 months, exports in 1"))
        self.assertEqual(kept[0]["filed_fx_score"], filings.CUSTOMS_POINTS)
        self.assertEqual(why["dropped: big, but no FX in the filing or customs records"], 1)
        self.assertEqual(filings.finalise([quiet], None)[0], [])   # no customs lists: a filing without FX isn't kept

    def test_quick_screen(self):
        self.assertEqual(filings.tagged_turnover(ixbrl(current="45,000")), 45_000_000)   # inside a <span>, £'000
        self.assertIsNone(filings.tagged_turnover(b"<p>Turnover 45,000</p>"))
        # The September 2026 archive: a filing showing turnover the continental way stopped the whole month
        euro = b'<ix:nonFraction name="core:TurnoverRevenue" contextRef="c" unitRef="u" format="ixt:numcommadecimal">1.157.778</ix:nonFraction>'
        self.assertEqual(filings.tagged_turnover(euro), 1_157_778)
        self.assertEqual(filings.tagged_turnover(b'<ix:nonFraction name="core:TurnoverRevenue" scale="3">1.234,5</ix:nonFraction>'), 1_234_500)
        self.assertIsNone(filings.tagged_turnover(b'<ix:nonFraction name="core:TurnoverRevenue">..</ix:nonFraction>'))
        big_untagged = b"<p>Foreign exchange losses</p>" + b" " * filings.MIN_BYTES_UNTAGGED
        self.assertTrue(filings.worth_reading(big_untagged))
        self.assertFalse(filings.worth_reading(b"<p>Foreign exchange losses</p>"))   # too short for full accounts
        self.assertFalse(filings.worth_reading(b"<p>Nothing about currency</p>" + b" " * filings.MIN_BYTES_UNTAGGED))

    def test_file_labels_and_merge(self):
        self.assertEqual(filings.filed_label("https://x/Accounts_Bulk_Data-2026-11-04.zip"), "2026-11-04")
        self.assertEqual(filings.filed_label("https://x/Accounts_Monthly_Data-October2026.zip"), "October 2026")
        old = {"company_number": "01", "filed": "October 2026", "period_end": "2025-12-31", "filed_fx_score": 25}
        newer = {"company_number": "01", "filed": "2026-11-04", "period_end": "2026-06-30", "filed_fx_score": 40}
        other = {"company_number": "02", "filed": "2026-11-03", "period_end": "2026-03-31", "filed_fx_score": 65}
        stale = {"company_number": "03", "filed": "August 2025", "period_end": "2024-12-31", "filed_fx_score": 90}
        late = {"company_number": "04", "filed": "2026-09-30", "period_end": "2024-12-31", "filed_fx_score": 20}
        merged = filings.merge([old, stale], [newer, other, late], today=date(2026, 11, 5))
        self.assertEqual([(r["company_number"], r["filed"]) for r in merged],
                         [("01", "2026-11-04"), ("02", "2026-11-03"), ("04", "2026-09-30")])   # filed 400+ days ago: gone
        self.assertEqual(filings.merge([newer], [old], today=date(2026, 11, 5))[0]["filed"], "2026-11-04")   # older period never replaces


class TestFilingsRescan(unittest.TestCase):
    """Nov 2026: the floor moved £25m -> £20m, so every file is read again once ("rescan" in the FX filings workflow)."""

    BASE = "https://download.companieshouse.gov.uk/"
    MONTHLY = [BASE + "Accounts_Monthly_Data-August2026.zip", BASE + "Accounts_Monthly_Data-September2026.zip"]
    DAILY = [BASE + "Accounts_Bulk_Data-2026-09-30.zip", BASE + "Accounts_Bulk_Data-2026-10-01.zip",
             BASE + "Accounts_Bulk_Data-2026-11-04.zip"]

    def pick(self, rescanned, max_files=25):
        from tools import fx_filings
        with mock.patch.object(fx_filings.filings, "list_files",
                               side_effect=lambda kind: self.MONTHLY if kind == "monthly" else self.DAILY):
            return [u.rsplit("/", 1)[-1] for u in fx_filings.pick_rescan(max_files, set(rescanned))]

    def test_day_files_after_the_newest_archive_first_then_months_newest_first_then_nothing(self):
        # September's day files are in September's archive: only the days after it are read on their own
        self.assertEqual(self.pick([]), ["Accounts_Bulk_Data-2026-11-04.zip", "Accounts_Bulk_Data-2026-10-01.zip"])
        self.assertEqual(self.pick([], max_files=1), ["Accounts_Bulk_Data-2026-11-04.zip"])
        days = ["Accounts_Bulk_Data-2026-11-04.zip", "Accounts_Bulk_Data-2026-10-01.zip"]
        self.assertEqual(self.pick(days), ["Accounts_Monthly_Data-September2026.zip"])
        self.assertEqual(self.pick(days + ["Accounts_Monthly_Data-September2026.zip"]),
                         ["Accounts_Monthly_Data-August2026.zip"])
        self.assertEqual(self.pick(days + [u.rsplit("/", 1)[-1] for u in self.MONTHLY]), [])   # the chain stops


class TestFilingsGroupCheck(unittest.TestCase):
    """A filing with FX but no turnover, too small on its own figures, is sized by its UK parent's accounts."""

    OWNERS = [{"kind": "corporate", "name": "ACME HOLDINGS LIMITED", "registration_number": "01234567",
               "country": "England", "ceased_on": ""}]

    def test_in_band_group_sizes_the_row_and_the_rest_say_why(self):
        from sourcer import filings, group
        row = {"company_number": "07654321", "group_check": filings.GROUP_PENDING}
        found = {"number": "01234567", "name": "ACME HOLDINGS LIMITED", "turnover": 48_000_000, "facts": {}, "hops": 1}
        with mock.patch.object(group, "parent_accounts", return_value=found):
            got = filings.group_check(row, self.OWNERS, "key")
        self.assertEqual((got["group_check"], got["turnover_gbp"], got["turnover_basis"]), ("in band", "48000000", "group"))
        self.assertIn("ACME HOLDINGS LIMITED (01234567)", got["size_estimate_basis"])
        with mock.patch.object(group, "parent_accounts", return_value={**found, "turnover": 9_000_000}):
            self.assertTrue(filings.group_check(row, self.OWNERS, "key")["group_check"].startswith("group under the floor"))
        self.assertEqual(filings.group_check(row, [], "key"), {"group_check": "no UK parent"})
        with mock.patch.object(group, "parent_accounts", return_value=None), mock.patch.dict(group.stats, {"skipped": 3}):
            self.assertEqual(filings.group_check(row, self.OWNERS, "key")["group_check"], filings.GROUP_PENDING)


class TestChAlerts(unittest.TestCase):
    """tools/ch_alerts.py: Companies House stream events -> alerts (no network)."""

    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location("ch_alerts", os.path.join(os.path.dirname(__file__), "..", "tools", "ch_alerts.py"))
        cls.m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.m)

    TODAY = date(2026, 11, 10)
    TRACKED = {"01234567": "ACME TRADING LIMITED"}

    def ev(self, kind, uri, data):
        return {"resource_kind": kind, "resource_uri": uri, "resource_id": uri.rsplit("/", 1)[-1], "data": data,
                "event": {"timepoint": 5, "published_at": "2026-11-10T09:00:00"}}

    def test_officers_charges_and_owners(self):
        c = self.m.classify
        new_dir = c(self.ev("company-officers", "/company/01234567/appointments/abc",
                            {"name": "SMITH, Jane", "officer_role": "director", "appointed_on": "2026-11-03"}), self.TRACKED, self.TODAY)
        self.assertEqual((new_dir["kind"], new_dir["person"], new_dir["company_name"]), ("new_director", "Jane Smith", "ACME TRADING LIMITED"))
        left = c(self.ev("company-officers", "/company/01234567/appointments/x",
                         {"name": "JONES, Bob", "officer_role": "director", "appointed_on": "2019-01-01", "resigned_on": "2026-11-01"}),
                 self.TRACKED, self.TODAY)
        self.assertEqual(left["kind"], "director_left")
        old = c(self.ev("company-officers", "/company/01234567/appointments/y",
                        {"name": "OLD, Al", "officer_role": "director", "appointed_on": "2015-01-01"}), self.TRACKED, self.TODAY)
        self.assertIsNone(old)   # an address change on a long-standing director isn't news
        untracked = c(self.ev("company-officers", "/company/99999999/appointments/z",
                              {"name": "X, Y", "officer_role": "director", "appointed_on": "2026-11-03"}), self.TRACKED, self.TODAY)
        self.assertIsNone(untracked)
        fx = c(self.ev("company-charges", "/company/99999999/charges/c1",
                       {"persons_entitled": [{"name": "Ebury Partners UK Limited"}], "delivered_on": "2026-11-08", "status": "outstanding"}),
               self.TRACKED, self.TODAY)
        self.assertEqual((fx["kind"], fx["tracked"], fx["hot"]), ("fx_charge", False, True))   # any company: a discovery
        tf = c(self.ev("company-charges", "/company/01234567/charges/c2",
                       {"persons_entitled": [{"name": "HSBC UK Bank PLC"}], "delivered_on": "2026-11-08", "status": "outstanding",
                        "particulars": {"description": "Security for trade finance and letters of credit"}}), self.TRACKED, self.TODAY)
        self.assertEqual(tf["kind"], "fx_charge")
        bank = c(self.ev("company-charges", "/company/01234567/charges/c3",
                         {"persons_entitled": [{"name": "Lloyds Bank PLC"}], "delivered_on": "2026-11-08", "status": "outstanding"}),
                 self.TRACKED, self.TODAY)
        self.assertEqual((bank["kind"], bank["detail"]), ("new_charge", "in favour of Lloyds Bank PLC"))
        paid = c(self.ev("company-charges", "/company/01234567/charges/c4",
                         {"persons_entitled": [{"name": "Barclays Bank PLC"}], "status": "fully-satisfied", "satisfied_on": "2026-11-05",
                          "delivered_on": "2018-01-01"}), self.TRACKED, self.TODAY)
        self.assertEqual(paid["kind"], "charge_paid")
        pe = c(self.ev("company-psc", "/company/01234567/persons-with-significant-control/corporate-entity/p1",
                       {"kind": "corporate-entity-person-with-significant-control", "name": "ACME BIDCO LIMITED",
                        "notified_on": "2026-10-20", "identification": {"country_registered": "England"}}), self.TRACKED, self.TODAY)
        self.assertEqual((pe["kind"], pe["hot"]), ("new_owner_pe", True))

    def test_filings_insolvency_and_directors_abroad(self):
        c = self.m.classify
        fh = lambda data: self.ev("filing-history", "/company/01234567/filing-history/MzA", data)
        sh = c(fh({"type": "SH01", "category": "capital", "date": "2026-11-02", "description": "capital-allotment-shares",
                   "description_values": {"capital": [{"currency": "GBP", "figure": "1,250.00"}]}}), self.TRACKED, self.TODAY)
        self.assertEqual(sh["kind"], "shares_allotted")
        self.assertIn("GBP 1,250.00", sh["detail"])
        art = c(fh({"type": "RESOLUTIONS", "category": "resolution", "date": "2026-10-20",
                    "resolutions": [{"type": "RES01", "description": "resolution-adopt-articles"}]}), self.TRACKED, self.TODAY)
        self.assertEqual(art["kind"], "articles_changed")
        self.assertEqual(c(fh({"type": "AA01", "category": "accounts", "date": "2026-11-01"}), self.TRACKED, self.TODAY)["kind"],
                         "year_end_changed")
        self.assertEqual(c(fh({"type": "AUD", "category": "auditors", "date": "2026-11-01"}), self.TRACKED, self.TODAY)["kind"],
                         "auditor_changed")
        self.assertEqual(c(fh({"type": "LIQ02", "category": "insolvency", "date": "2026-11-01"}), self.TRACKED, self.TODAY)["kind"],
                         "insolvency")
        self.assertIsNone(c(fh({"type": "CS01", "category": "confirmation-statement", "date": "2026-11-01"}), self.TRACKED, self.TODAY))
        self.assertIsNone(c(fh({"type": "SH01", "category": "capital", "date": "2025-01-01"}), self.TRACKED, self.TODAY))   # old
        ins = c(self.ev("company-insolvency", "/company/01234567/insolvency", {"cases": [{"type": "creditors-voluntary-liquidation"}]}),
                self.TRACKED, self.TODAY)
        self.assertEqual((ins["kind"], ins["detail"]), ("insolvency", "creditors voluntary liquidation"))
        abroad = c(self.ev("company-officers", "/company/01234567/appointments/d", {"name": "MULLER, Hans", "officer_role": "director",
                                                                                   "appointed_on": "2026-11-03", "country_of_residence": "Germany"}),
                   self.TRACKED, self.TODAY)
        self.assertEqual((abroad["kind"], abroad["title"]), ("director_abroad", "New director based in Germany"))
        home = c(self.ev("company-officers", "/company/01234567/appointments/e", {"name": "SMITH, Jo", "officer_role": "director",
                                                                                 "appointed_on": "2026-11-03", "country_of_residence": "England"}),
                 self.TRACKED, self.TODAY)
        self.assertEqual(home["kind"], "new_director")
        # new shares and new articles within 60 days: a funding round (one per company)
        sh["at"], art["at"] = "2026-11-02T09:00:00", "2026-10-20T09:00:00"
        rounds = self.m.funding_rounds([sh, art, dict(sh, id="x")])
        self.assertEqual([(r["kind"], r["hot"]) for r in rounds], [("funding_round", True)])
        self.assertEqual(self.m.funding_rounds([sh]), [])

    def test_bank_switch(self):
        charges = [{"name": "HSBC UK Bank PLC", "created_on": "2026-10-01", "status": "outstanding", "satisfied_on": "",
                    "classification": "A registered charge", "particulars": "", "floating_all": True},
                   {"name": "Barclays Bank PLC", "created_on": "2017-03-01", "status": "fully-satisfied", "satisfied_on": "2026-10-20",
                    "classification": "Debenture", "particulars": "", "floating_all": False}]
        self.assertEqual(self.m.bank_switch(charges, self.TODAY), ("Barclays", "HSBC", "2026-10-20"))
        same = [dict(charges[0]), dict(charges[1], name="HSBC Bank PLC")]
        self.assertIsNone(self.m.bank_switch(same, self.TODAY))                 # same bank: a refinancing, not a switch
        old = [dict(charges[0], created_on="2025-01-01"), charges[1]]
        self.assertIsNone(self.m.bank_switch(old, self.TODAY))
        mortgage = [dict(charges[0], floating_all=False, classification="Legal mortgage"), charges[1]]
        self.assertIsNone(self.m.bank_switch(mortgage, self.TODAY))             # a property loan isn't the main bank

    def test_gazette_petitions(self):
        atom = """<feed xmlns="http://www.w3.org/2005/Atom">
<entry><title>ACME TRADING LIMITED</title><published>2026-11-06T00:00:00Z</published><link href="https://g/1"/>
<content>In the High Court ... Company Number: 01234567 ... petition to wind up</content></entry>
<entry><title>SOMEONE ELSE LIMITED</title><published>2026-11-06T00:00:00Z</published><content>Company Number: 07777777</content></entry>
</feed>"""
        alerts, read = self.m.gazette_petitions(self.TRACKED, fetcher=lambda url: atom, today=self.TODAY)
        self.assertEqual((read, [(a["kind"], a["company_number"]) for a in alerts]), (2, [("petition", "01234567")]))
        self.assertEqual(self.m.gazette_petitions(self.TRACKED, fetcher=lambda url: None, today=self.TODAY), ([], 0))

    def test_news_confirms_a_new_finance_director(self):
        alert = {"kind": "new_director", "company_name": "ACME TRADING LIMITED", "person": "Jane Smith", "detail": "Jane Smith",
                 "hot": False, "title": "New director", "based": "United Kingdom"}
        rss = ("<rss><channel><item><title>Acme Trading appoints Jane Smith as Finance Director - Insider Media</title>"
               "<pubDate>Mon, 02 Nov 2026 09:00:00 GMT</pubDate><source>Insider Media</source></item></channel></rss>")
        out = self.m.confirm_fd(alert, fetcher=lambda url: rss, today=self.TODAY)
        self.assertEqual((out["kind"], out["hot"]), ("new_fd", True))
        self.assertIn("Finance Director", out["detail"])
        self.assertEqual(out["based"], "United Kingdom")   # where they live rides along (29 Dec 2026)
        none = self.m.confirm_fd(alert, fetcher=lambda url: "<rss><channel></channel></rss>", today=self.TODAY)
        self.assertEqual(none["kind"], "new_director")

    def test_stream_reading_stops_when_caught_up_and_digest(self):
        now = datetime.now(timezone.utc)
        lines = [b"\n", json.dumps({"resource_kind": "company-charges", "resource_uri": "/company/01234567/charges/a",
                                    "event": {"timepoint": 7, "published_at": (now - timedelta(hours=1)).isoformat()}}).encode() + b"\n",
                 json.dumps({"resource_kind": "company-charges", "resource_uri": "/company/01234567/charges/b",
                             "event": {"timepoint": 8, "published_at": now.isoformat()}}).encode() + b"\n",
                 b"never read\n"]

        class Resp(io.BytesIO):
            pass
        events, last, why = self.m.read_stream("/charges", "key", 3, 30, opener=lambda req, timeout: Resp(b"".join(lines)))
        self.assertEqual((len(events), last, why), (2, 8, "caught up"))
        items = [{"at": now.isoformat()[:19], "title": "Charge to an FX provider", "company_number": "01", "company_name": "A LTD",
                  "detail": "x", "url": "u", "hot": True},
                 {"at": now.isoformat()[:19], "title": "New director", "company_number": "02", "hot": False, "url": "u"}]
        text = self.m.digest(items, now + timedelta(minutes=1))
        self.assertIn("1 hot, 1 other", text)
        self.assertIn("1 × new director", text)
        self.assertEqual(self.m.digest([], now), "")

    RSS = """<?xml version="1.0"?><rss><channel>
<item><title>Acme Trading appoints Jane Smith as finance director - Insider Media</title><link>https://n/1</link>
<pubDate>Mon, 09 Nov 2026 08:00:00 GMT</pubDate><source url="x">Insider Media</source></item>
<item><title>Brightbloom Flowers acquires Dutch grower BV - The Grocer</title><link>https://n/2</link>
<pubDate>Sun, 08 Nov 2026 08:00:00 GMT</pubDate></item>
<item><title>Why the pound fell today - BBC</title><link>https://n/3</link><pubDate>Sun, 08 Nov 2026 08:00:00 GMT</pubDate></item>
<item><title>Old News Ltd appoints CFO - X</title><link>https://n/4</link><pubDate>Mon, 01 Sep 2026 08:00:00 GMT</pubDate></item>
</channel></rss>"""

    def test_news_signals_match_lists_and_find_new_leads(self):
        m = self.m
        self.assertEqual(m.headline_subject("Brightbloom Flowers acquires Dutch grower BV - The Grocer"), "Brightbloom Flowers")
        self.assertEqual(m.headline_subject("Why the pound fell today - BBC"), "")
        self.assertEqual(m.headline_subject("Acme CEO appoints new team"), "")
        items = m.news_items("q", fetcher=lambda url: self.RSS, today=self.TODAY)
        self.assertNotIn("Old News Ltd appoints CFO - X", [i["headline"] for i in items])   # older than NEWS_DAYS
        looked = []

        def lookup(name):
            looked.append(name)
            return {"company_number": "07654321", "company_name": "BRIGHTBLOOM FLOWERS LIMITED"} if "Brightbloom" in name else None
        alerts, found = m.news_signals(self.TRACKED, "", fetcher=lambda url: self.RSS, today=self.TODAY, lookup=lookup)
        kinds = {(a["kind"], a["company_number"], a["tracked"]) for a in alerts}
        self.assertIn(("news_fd", "01234567", True), kinds)          # on the list: matched by name, no lookup
        # not on the list: expansion abroad is a trigger only for companies already tracked — no lookup, no lead
        self.assertNotIn(("news_abroad", "07654321", False), kinds)
        self.assertEqual((found, looked), ([], []))
        # a funding round (or PE deal) about a company not on the lists is still found by its exact name: New money
        funded = self.RSS.replace("Brightbloom Flowers acquires Dutch grower BV - The Grocer",
                                  "Brightbloom Flowers raises £25m Series B to grow abroad - Sifted")
        alerts, found = m.news_signals(self.TRACKED, "", fetcher=lambda url: funded, today=self.TODAY, lookup=lookup)
        self.assertIn(("news_funding", "07654321", False), {(a["kind"], a["company_number"], a["tracked"]) for a in alerts})
        self.assertEqual([r["company_number"] for r in found], ["07654321"])
        self.assertGreaterEqual(found[0]["filed_fx_score"], 50)       # the finder's priority floor
        self.assertNotIn("Acme Trading", looked)

    def test_adverts_naming_currency_work_find_new_companies(self):
        # 19 Nov 2026 (Zac's brief): an employer not on the lists whose advert names currency work is a new lead, with
        # the advert's own words; the same employer is looked up once, and a plain advert at an unknown employer isn't
        m = self.m
        ads = [{"employer": "Brightbloom Flowers Ltd", "title": "Purchase Ledger Clerk", "date": "2026-11-18", "link": "j1",
                "text": "<p>Busy team.</p> You will pay our growers in the Netherlands in EUR and USD each week."},
               {"employer": "Brightbloom Flowers Ltd", "title": "Accounts Assistant", "date": "2026-11-17", "link": "j2",
                "text": "Manage multi-currency bank accounts."},
               {"employer": "Quiet Widgets Ltd", "title": "Office Manager", "date": "2026-11-18", "link": "j3",
                "text": "Run the office."},
               {"employer": "Green Gardens Ltd", "title": "Gardener", "date": "2026-11-18", "link": "j4",
                "text": "Hedge trimming and lawn care."}]
        looked = []
        lookup = lambda name: (looked.append(name) or {"company_number": "07654321", "company_name": "BRIGHTBLOOM FLOWERS LTD"}) \
            if "Brightbloom" in name else None
        alerts, found = m.job_signals(self.TRACKED, "", ads, lookup=lookup)
        self.assertEqual(looked, ["Brightbloom Flowers Ltd"])                      # once, and nobody else looked up
        self.assertEqual([r["company_number"] for r in found], ["07654321"])
        self.assertEqual(found[0]["source"], "job_advert")
        self.assertIn("in EUR and USD", found[0]["discovered_by"])
        self.assertEqual(found[0]["filed_fx_score"], 55)
        self.assertEqual(m.fx_wording(ads[3]), "")                                  # gardening isn't hedging
        # teams abroad (idea 2): overseas payroll and offshore teams count as currency work
        self.assertIn("international payroll", m.fx_wording({"title": "Payroll Manager", "text": "Run international payroll for our UK and Polish teams."}))
        self.assertIn("developers in India", m.fx_wording({"title": "Finance Assistant", "text": "Support our developers in India each month."}))
        self.assertEqual(m.fx_wording({"title": "Clerk", "text": "Our client is a multi-currency business."}), "")

    def test_job_adverts_skip_recruiters_and_need_keys(self):
        m = self.m
        with mock.patch.dict(os.environ, {"ADZUNA_APP_ID": "", "ADZUNA_APP_KEY": "", "REED_API_KEY": ""}):
            self.assertEqual(m.job_adverts(fetch_json=lambda url, user: self.fail("no call without keys")), [])
        payload = {"results": [{"employerName": "Hays Specialist Recruitment", "jobTitle": "Treasury Analyst", "date": "05/11/2026"},
                               {"employerName": "Acme Trading Ltd", "jobTitle": "Treasury Analyst", "date": "05/11/2026", "jobUrl": "j"}]}
        with mock.patch.dict(os.environ, {"ADZUNA_APP_ID": "", "ADZUNA_APP_KEY": "", "REED_API_KEY": "k"}):
            ads = m.job_adverts(fetch_json=lambda url, user: payload)
        self.assertTrue(ads and all(a["employer"] == "Acme Trading Ltd" for a in ads))
        self.assertEqual(ads[0]["date"], "2026-11-05")
        alerts, found = m.job_signals(self.TRACKED, "", ads[:1], lookup=lambda n: None)
        self.assertEqual((alerts[0]["kind"], alerts[0]["company_number"], found), ("hiring", "01234567", []))


class TestHmrcOffline(unittest.TestCase):
    def test_uses_the_files_already_downloaded_when_uktradeinfo_is_down(self):
        with tempfile.TemporaryDirectory() as tmp:
            for name in ("imports-M2609.zip", "exports-M2609.zip", "imports-A2025-H2.zip", "imports-stats-M2609.zip", "notes.txt"):
                open(os.path.join(tmp, name), "wb").close()
            with mock.patch.object(hmrc, "list_files", return_value={}), \
                    mock.patch.object(hmrc, "fill_from_api", return_value=[]):
                paths, since = hmrc.download(12, cache_dir=tmp)
                self.assertEqual(sorted(os.path.basename(p) for p in paths),
                                 ["exports-M2609.zip", "imports-A2025-H2.zip", "imports-M2609.zip"])
                self.assertEqual(since, "202510")
                self.assertEqual([os.path.basename(p) for p in hmrc.download(12, cache_dir=tmp, kind="stats")[0]],
                                 ["imports-stats-M2609.zip"])
            with tempfile.TemporaryDirectory() as empty, mock.patch.object(hmrc, "list_files", return_value={}):
                with self.assertRaises(RuntimeError):
                    hmrc.download(12, cache_dir=empty)

    def test_fills_the_months_the_site_didnt_list_from_the_cache(self):
        # 15 Nov 2026: the latest page answered, the archive page didn't — the run read 3 months as if they were 24
        with tempfile.TemporaryDirectory() as tmp:
            for name in ("imports-A2025-H2.zip", "imports-M2607.zip", "imports-M2609.zip"):
                open(os.path.join(tmp, name), "wb").close()
            listed = {("import", "M2609"): "u9", ("import", "M2608"): "u8"}
            with mock.patch.object(hmrc, "list_files", return_value=listed), \
                    mock.patch.object(hmrc, "_get", return_value=b"zip"), \
                    mock.patch.object(hmrc, "fill_from_api", return_value=[]):
                paths, since = hmrc.download(12, cache_dir=tmp)
            self.assertEqual(sorted(os.path.basename(p) for p in paths),
                             ["imports-A2025-H2.zip", "imports-M2607.zip", "imports-M2608.zip", "imports-M2609.zip"])
            self.assertEqual(since, "202510")

    def test_months_the_files_leave_out_come_from_the_api(self):
        # 18 Nov 2026: uktradeinfo's own data API (Trader / Import / Export) carries the same records as the bulk files
        paths = ["/c/imports-A2025-H2.zip", "/c/imports-M2609.zip", "/c/exports-A2025.zip", "/c/exports-M2609.zip",
                 "/c/imports-M2608.zip", "/c/exports-M2608.zip"]
        missing = hmrc.gaps(paths, "202510")
        self.assertEqual(missing[:2], [("import", "202607"), ("export", "202607")])   # newest first
        self.assertNotIn(("import", "202512"), missing)                                 # in the half-year archive
        self.assertEqual(len(missing), 14)                                              # Jan–Jul 2026, both flows
        pages = {"Import?$filter=MonthId%20eq%20202607&$expand=Commodity($select=Cn8Code)": [
                     {"TraderId": 7, "MonthId": 202607, "Commodity": {"Cn8Code": "09012100"}},
                     {"TraderId": 7, "MonthId": 202607, "Commodity": {"Cn8Code": "17049099"}},
                     {"TraderId": 8, "MonthId": 202607, "Commodity": {"Cn8Code": "84713000"}}]}
        traders = {"7": ["ACME COFFEE LTD", "1 HIGH ST", "", "LEEDS", "", "", "LS1 1AA"]}
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.object(hmrc, "_api_rows", side_effect=lambda q: iter(pages.get(q, []))), \
                mock.patch.object(hmrc, "api_traders", return_value=traders):
            made = hmrc.fill_from_api(paths, "202510", tmp, limit=1)
            self.assertEqual([os.path.basename(p) for p in made], ["imports-M2607.zip"])
            recs = list(hmrc.iter_records(made[0]))
            self.assertEqual([(r["flow"], r["period"], r["name"], r["postcode"], r["codes"]) for r in recs],
                             [("import", "202607", "ACME COFFEE LTD", "LS1 1AA", ["09012100", "17049099"])])
            self.assertEqual(recs[0]["address"], "1 HIGH ST, LEEDS")
            self.assertEqual(hmrc.cached_files(tmp), {("import", "M2607"): made[0]})   # kept like a downloaded file
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(hmrc, "api_traders", side_effect=OSError("502")):
            self.assertEqual(hmrc.fill_from_api(paths, "202510", tmp), [])            # never fails the run

    def test_no_moments_from_a_short_history(self):
        spec = importlib.util.spec_from_file_location("niche_hits", os.path.join(ROOT, "tools", "niche_hits.py"))
        niche_hits = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(niche_hits)
        company = {"company_number": "01", "company_name": "ACME LIMITED", "accounts_category": "FULL"}
        short = {"01": {"import_months": {"202608", "202609"}, "export_months": set(), "company": company,
                        "import_codes": Counter({"84": 2}), "export_codes": Counter()}}
        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, "moments.json")
            niche_hits.write_moments(out, short, "202609", {"01": "ACME LIMITED"}, 24)
            self.assertFalse(os.path.exists(out))          # not saved: the store keeps the last good moments
            months = {f"2025{m:02d}" for m in range(1, 13)} | {f"2026{m:02d}" for m in range(1, 4)}
            other = {"02": {"import_months": months, "export_months": set(), "company": {**company, "company_number": "02"},
                            "import_codes": Counter({"84": 15}), "export_codes": Counter()}}
            niche_hits.write_moments(out, {**short, **other}, "202609", {"01": "ACME LIMITED"}, 24)
            with open(out, encoding="utf-8") as f:
                self.assertEqual([i["kind"] for i in json.load(f)["items"]], ["new_trader"])


class TestCustomsMoments(unittest.TestCase):
    """sourcer/hmrc.moment: a new currency flow in HMRC's importer / exporter lists."""
    LATEST = "202609"

    def m(self, imp=(), exp=(), **kw):
        return hmrc.moment({"import_months": set(imp), "export_months": set(exp), "import_codes": Counter({"22042138": 2}),
                            "export_codes": Counter(), **kw}, self.LATEST)

    def test_new_flows(self):
        new = self.m(imp=["202608", "202609"])
        self.assertEqual((new["kind"], new["since"], new["at"]), ("new_trader", "202608", "2026-10-01"))
        self.assertIn("imports from Aug 2026", new["detail"])
        self.assertEqual(self.m(imp=["202609"], exp=["202501", "202502"])["kind"], "new_import")
        self.assertEqual(self.m(imp=["202501", "202601"], exp=["202607"])["kind"], "new_export")
        self.assertIsNone(self.m(imp=["202501", "202609"]))                       # a regular importer: nothing new
        self.assertIsNone(self.m())

    def test_trade_growing(self):
        before = ["202411", "202501"]
        now = ["202510", "202512", "202602", "202604", "202606", "202609"]
        up = self.m(imp=before + now)
        self.assertEqual(up["kind"], "trade_up")
        self.assertIn("6 of the last 12 months v 2", up["detail"])
        self.assertIsNone(self.m(imp=before + now[:4]))                          # +2 months: not enough
        goods = hmrc.moment({"import_months": {"202501", "202609"}, "export_months": set(), "early_codes": {"1", "2"},
                             "import_codes": Counter({str(i): 1 for i in range(10, 18)}), "export_codes": Counter()}, self.LATEST)
        self.assertIn("8 kinds of goods in the last 12 months v 2", goods["detail"])

    def test_codes_counted_from_the_measured_year(self):
        with tempfile.TemporaryDirectory() as tmp:
            paths = [write_hmrc_zip(tmp, "import", p, [hmrc_line(p, "WINE CO LTD", "UNIT 4", "BS1 1AA", [code])])
                     for p, code in (("202501", "11111111"), ("202609", "22042138"))]
            t = hmrc.build_traders(paths, codes_since="202510")[("WINE", "BS11AA")]
        self.assertEqual((sorted(t["import_months"]), dict(t["import_codes"]), t["early_codes"]),
                         (["202501", "202609"], {"22042138": 1}, {"11111111"}))


class TestNiches(unittest.TestCase):
    def test_emerging_niches_from_uncovered_headings_and_sectors(self):
        # 21 Nov 2026 (Zac's idea 5): uncovered headings / sectors hitting like a good niche become trial niches
        from collections import Counter
        from sourcer import niches as nr
        config = [{"id": "coffee", "sic_codes": ["46370"], "hmrc_codes": []}]
        headings = [
            {"heading": "0603", "chapter": "Live trees, plants", "covered": False, "sized": 40, "strong": 8, "open": 6,
             "hit_rate": 20.0, "open_share": 0.75, "score": 17.5, "verdict": "keep"},
            {"heading": "0901", "chapter": "Coffee", "covered": True, "sized": 40, "strong": 9, "open": 9,
             "hit_rate": 22.5, "open_share": 1.0, "score": 22.5, "verdict": "keep"},
            {"heading": "8471", "chapter": "Machinery", "covered": False, "sized": 400, "strong": 6, "open": 1,
             "hit_rate": 1.5, "open_share": 0.17, "score": 0.88, "verdict": "keep"}]
        sectors = {"sized": Counter({"62012": 60, "46370": 50, "70100": 20}),
                   "strong_n": Counter({"62012": 9, "46370": 10, "70100": 2}),
                   "open_n": Counter({"62012": 7, "46370": 8}), "names": {"62012": "Business and domestic software development"}}
        got = nr.emerging_niches(headings, sectors, config, {"0603": "Cut flowers and flower buds of a kind suitable for bouquets"})
        self.assertEqual([n["id"] for n in got], ["emerging-goods-0603", "emerging-sector-62012"])   # covered / weak / few left out
        self.assertEqual(got[0]["hmrc_codes"], ["0603"])
        self.assertIn("Cut flowers", got[0]["name"])
        self.assertEqual(got[1]["sic_codes"], ["62012"])
        self.assertGreaterEqual(got[1]["stats"]["score"], nr.EMERGING_MIN_SCORE)
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "stats.json")
            with open(path, "w") as f:
                json.dump({"niches": {}, "emerging": got}, f)
            self.assertEqual([n["id"] for n in nr.load_emerging(path)], [n["id"] for n in got])
        self.assertEqual(nr.load_emerging(""), [])

    def test_code_level_emerging_niche_beats_its_heading(self):
        # 21 Nov 2026 (Zac: narrower niches): a hot 8-digit code inside a lukewarm heading is a niche of its own
        from sourcer import niches as nr
        codes = [{"code": "03061792", "heading": "0306", "heading_score": 3.0, "covered": False, "sized": 30, "strong": 6,
                  "open": 5, "hit_rate": 20.0, "open_share": 0.8, "score": 18.0, "verdict": "keep"},
                 {"code": "03061799", "heading": "0306", "heading_score": 20.0, "covered": False, "sized": 30, "strong": 6,
                  "open": 5, "hit_rate": 20.0, "open_share": 0.8, "score": 18.0, "verdict": "keep"},   # no better than its heading
                 {"code": "09011100", "heading": "0901", "heading_score": 2.0, "covered": True, "sized": 30, "strong": 9,
                  "open": 9, "hit_rate": 30.0, "open_share": 1.0, "score": 30.0, "verdict": "keep"}]   # a niche covers it
        got = nr.emerging_niches([], {}, [], codes=codes, code_names={"03061792": "Frozen shrimps and prawns"})
        self.assertEqual([n["id"] for n in got], ["emerging-code-03061792"])
        self.assertEqual(got[0]["hmrc_codes"], ["03061792"])
        self.assertEqual(got[0]["flow"], "both")
        self.assertIn("Frozen shrimps", got[0]["name"])
        trade = {"import_codes": Counter({"03061792": 6, "03061799": 1}), "export_codes": Counter(), "import_months": {"202601"}, "export_months": set()}
        self.assertEqual(nr.goods_niche(trade, got)["id"], "emerging-code-03061792")

    def test_emerging_niche_companies_for_the_page(self):
        # 21 Nov 2026 (Zac: "sort all of these new leads into a column"): every sized company in an emerging niche
        import importlib.util
        spec = importlib.util.spec_from_file_location("niche_hits", os.path.join(os.path.dirname(__file__), "..", "tools", "niche_hits.py"))
        tool = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(tool)
        emerging = [{"name": "Emerging: Tomatoes (customs 2002)", "hmrc_codes": ["2002"], "flow": "import", "stats": {}},
                    {"name": "Emerging: Footwear (SIC 15200)", "sic_codes": ["15200"], "stats": {}}]

        def co(n, cat, sic="46900"):
            return {"company_number": n, "company_name": f"CO {n}", "accounts_category": cat, "sic_codes": [sic]}
        months = {"202601", "202602", "202603", "202604"}
        trade = {"A": {"import_months": months, "export_months": set(), "import_codes": Counter({"20021000": 4}), "export_codes": Counter()},
                 "B": {"import_months": months, "export_months": set(), "import_codes": Counter({"20021000": 4}), "export_codes": Counter()}}
        companies = {"A": co("A", "full"), "B": co("B", "small")}
        rows = tool.emerging_companies(emerging, companies, trade, {"C": {"filed_fx_score": 70}}, {"A": "CO A"},
                                       [co("C", "medium", "15200")])
        self.assertEqual([r["company_number"] for r in rows], ["C", "A"])   # strong FX proof first; small B left out
        self.assertEqual(rows[0]["fx_proof"], "strong")
        self.assertEqual(rows[0]["niches"], ["Emerging: Footwear (SIC 15200)"])
        self.assertTrue(rows[1]["tracked"])
        self.assertEqual(rows[1]["customs_months"], 4)

    def test_niche_search_codes_and_companies(self):
        # 21 Nov 2026 (Zac: "focus on finding niche companies"): words -> customs codes -> every company trading them
        from sourcer import discover
        asked = []

        def fetch(query):
            asked.append(query)
            if "Cn8LongDescription" in query.split("$filter=")[1] and "drone" in query:
                return [{"Cn8Code": "88021100", "Cn8LongDescription": "Helicopters (excl. unmanned drone aircraft)"}]
            if "unmanned" in query and "Cn8LongDescription" in query.split("$filter=")[1]:
                return [{"Cn8Code": "88062110", "Cn8LongDescription": "Unmanned multi rotor aircraft"}]
            if "marble" in query and "Cn8LongDescription" in query.split("$filter=")[1]:
                return [{"Cn8Code": "25151100", "Cn8LongDescription": "Marble and travertine, crude"}]
            return []

        self.assertEqual(discover.terms("Marble, 6802;  drone"), ["marble", "6802", "drone"])
        got = discover.commodity_codes("marble, 6802, drone", fetch=fetch)
        self.assertEqual([c["code"] for c in got], ["25151100", "6802", "88062110"])   # "(excl. … drone)" isn't a drone
        self.assertEqual(discover.commodity_codes("", fetch=fetch), [])

        def co(number, cat, months, codes, exports=None):
            return {"company": {"company_number": number, "company_name": f"CO {number}", "accounts_category": cat,
                                "sic_codes": ["46900"], "postcode": "AB1 2CD"},
                    "import_months": set(months), "export_months": set(), "import_codes": Counter(codes),
                    "export_codes": Counter(exports or {})}
        trade = {"001": co("001", "small", ["202601", "202602", "202603"], {"25151100": 3}),
                 "002": co("002", "full", ["202601", "202602", "202603"], {"25151100": 3, "84713000": 3}),
                 "003": co("003", "full", ["202601"], {"25151100": 1}),               # one month: not trading it
                 "004": co("004", "group", ["202601", "202602"], {"39231090": 2}),    # other goods
                 "005": co("005", "full", ["202601", "202602"], {"25151100": 1, "25151200": 1, "39231090": 2})}   # two codes, one month
        rows = discover.search(trade, ["2515"], tracked={"002": "CO 002"}, filings={"002": {"filed_fx_score": 60}})
        self.assertEqual([r["company_number"] for r in rows], ["002", "001"])   # sized first
        self.assertEqual(rows[0]["share"], 50)
        self.assertTrue(rows[0]["tracked"])
        self.assertEqual(rows[0]["filed_fx_score"], 60)
        self.assertEqual(rows[0]["flow"], "import")
        self.assertEqual(discover.search(trade, []), [])

    def test_niche_search_tool_pending(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("niche_search", os.path.join(os.path.dirname(__file__), "..", "tools", "niche_search.py"))
        tool = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(tool)
        requests = {"searches": [{"id": "a", "text": "marble", "asked_at": "2"}, {"id": "b", "text": "saffron", "asked_at": "1"}]}
        results = {"results": {"a": {"asked_at": "1"}, "b": {"asked_at": "1"}}}
        self.assertEqual([r["id"] for r in tool.pending(requests, results)], ["a"])   # asked again since

    def test_lookalikes_of_good_leads(self):
        # 21 Nov 2026: Zac's good leads' goods find the next batch (rarer goods count more; small companies left out)
        from sourcer import discover

        def co(number, cat, codes, sic="46900"):
            return {"company": {"company_number": number, "company_name": f"CO {number}", "accounts_category": cat,
                                "sic_codes": [sic]}, "import_months": {"202601"}, "export_months": set(),
                    "import_codes": Counter(codes), "export_codes": Counter()}
        trade = {"G1": co("G1", "full", {"25151100": 4, "68029100": 4, "84713000": 2}),
                 "L1": co("L1", "full", {"25151190": 3, "68029190": 2}),              # same two goods (6-digit)
                 "L2": co("L2", "small", {"25151100": 3, "68029100": 3}),              # too small
                 "L3": co("L3", "medium", {"84713000": 5}),                            # one common good only
                 "L4": co("L4", "group", {"25151100": 2, "84713000": 2}, sic="23700")}
        for i in range(30):   # laptops: everyone imports them
            trade[f"X{i}"] = co(f"X{i}", "full", {"84713000": 1})
        rows, info = discover.lookalikes({"G1": "MARBLE CO"}, trade, tracked={"L4": "CO L4"})
        self.assertEqual(info, {"leads": 1, "without": 0})
        self.assertEqual(rows[0]["company_number"], "L1")
        self.assertEqual(rows[0]["like_name"], "MARBLE CO")
        self.assertNotIn("L2", [r["company_number"] for r in rows])
        self.assertNotIn("L3", [r["company_number"] for r in rows])
        self.assertNotIn("G1", [r["company_number"] for r in rows])
        self.assertEqual(discover.good_leads({"A": {"review": "open"}, "B": {"review": "abroad"}, "C": {"crm": "x"}},
                                             {"D": {"verdict": "good"}, "A": {"verdict": "not_fit"}}), {"D"})
        # Zac, 23 Nov 2026: Open lead = already open (not new), Skip = no FD found, and a list alone isn't new either
        # ("the call ones were majority open leads"): only Good lead, Research harder and Added to mine are
        self.assertEqual(discover.good_leads({"O": {"review": "open"}, "M": {"review": "mine"}, "R": {"review": "research"},
                                              "S": {"review": "skip"}, "X": {"review": "abroad"}},
                                             {"O": {"verdict": "good"}, "S": {"verdict": "good"}, "G": {"verdict": "good"},
                                              "GL": {"verdict": "good"}},
                                             {"L": {"list": "call"}, "X": {"list": "email"}, "GL": {"list": "call"}}), {"M", "R", "G", "GL"})

    """sourcer/niches.py: goods niches from customs codes, measured scores, the finder's order."""

    FLOWERS = {"id": "goods-cut-flowers-plants", "hmrc_codes": ["0602", "0603"]}
    HORSES = {"id": "goods-bloodstock", "hmrc_codes": ["0101"], "flow": "both"}

    def trade(self, imports, exports=None):
        return {"import_codes": Counter(imports), "export_codes": Counter(exports or {}),
                "import_months": {"202601"}, "export_months": set()}

    def test_goods_niche_needs_real_weight(self):
        from sourcer import niches as nr
        florist = self.trade({"06031100": 10, "06029050": 6, "39231090": 2})
        self.assertEqual(nr.goods_niche(florist, [self.FLOWERS, self.HORSES])["id"], "goods-cut-flowers-plants")
        general = self.trade({"06031100": 3, **{f"8471{i:04d}": 10 for i in range(5)}})   # 3 of 53 code-months
        self.assertIsNone(nr.goods_niche(general, [self.FLOWERS]))
        exporter = self.trade({}, {"01012100": 5})
        self.assertEqual(nr.goods_niche(exporter, [self.HORSES])["id"], "goods-bloodstock")   # flow "both"
        self.assertIsNone(nr.goods_niche(exporter, [{"id": "x", "hmrc_codes": ["0101"]}]))   # imports only
        self.assertIsNone(nr.goods_niche(None, [self.FLOWERS]))

    def test_measure_tiers_and_open(self):
        from sourcer import niches as nr
        self.assertTrue(nr.is_open({"fx_today": "Doesn't hedge"}))
        self.assertFalse(nr.is_open({"fx_today": "Uses an FX provider: Ebury"}))
        self.assertFalse(nr.is_open({"fx_forwards": "to purchase US$2m"}))
        good = nr.measure(100, 12, 9)
        self.assertEqual((good["hit_rate"], good["verdict"]), (12.0, "keep"))
        self.assertEqual(nr.measure(60, 0, 0)["verdict"], "drop")
        self.assertEqual(nr.measure(8, 1, 1)["verdict"], "few")
        stats = {"a": good, "b": nr.measure(60, 0, 0), "c": nr.measure(8, 1, 1)}
        self.assertEqual([nr.tier(i, stats) for i in ("a", "b", "c", "unknown")], [3, 0, 1, 1])
        self.assertTrue(nr.dropped("b", stats))
        self.assertFalse(nr.dropped("a", stats))

    def test_niche_hits_measures_sector_goods_and_headings(self):
        spec = importlib.util.spec_from_file_location("niche_hits", os.path.join(os.path.dirname(__file__), "..", "tools", "niche_hits.py"))
        m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m)
        niches = [{"id": "wine", "name": "Wine", "sic_codes": ["46342"]}, {"id": "goods-flowers", "name": "Flowers", "hmrc_codes": ["0603"]}]
        companies = [{"company_number": f"F{i}", "sic_codes": ["46220"], "accounts_category": "full"} for i in range(20)] + \
                    [{"company_number": f"W{i}", "sic_codes": ["46342"], "accounts_category": "medium"} for i in range(50)] + \
                    [{"company_number": "SMALL", "sic_codes": ["46342"], "accounts_category": "small"}]
        trades = {f"F{i}": {"import_codes": Counter({"06031100": 12}), "export_codes": Counter(),
                            "import_months": {f"2026{m:02d}" for m in range(1, 7)}, "export_months": set()} for i in range(20)}
        filings = {f"F{i}": {"company_number": f"F{i}", "filed_fx_score": 70, "fx_today": "Doesn't hedge" if i else "Uses forward contracts"}
                   for i in range(6)}
        out = m.measure_all(niches, companies, trades, filings)
        flowers, wine = out["niches"]["goods-flowers"], out["niches"]["wine"]
        self.assertEqual((flowers["sized"], flowers["strong"], flowers["open"], flowers["kind"]), (20, 6, 5, "goods"))
        self.assertEqual((wine["sized"], wine["strong"], wine["verdict"]), (50, 0, "drop"))
        self.assertEqual([(h["heading"], h["covered"]) for h in out["headings"]], [("0603", True)])

    def test_niche_named_by_company_name_takes_its_clubs(self):
        spec = importlib.util.spec_from_file_location("niche_hits", os.path.join(os.path.dirname(__file__), "..", "tools", "niche_hits.py"))
        m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m)
        niches = [{"id": "football", "name": "Football clubs", "sic_codes": ["93120"]},
                  {"id": "rugby", "name": "Rugby clubs", "sic_codes": ["93120"], "name_words": ["rugby", "rfc"]}]
        companies = [{"company_number": "R1", "company_name": "ACME RUGBY CLUB LIMITED", "sic_codes": ["93120"], "accounts_category": "full"},
                     {"company_number": "F1", "company_name": "ACME FOOTBALL CLUB LIMITED", "sic_codes": ["93120"], "accounts_category": "full"},
                     {"company_number": "F2", "company_name": "ACME ATHLETIC LIMITED", "sic_codes": ["93120"], "accounts_category": "group"}]
        out = m.measure_all(niches, companies, {}, {})["niches"]
        self.assertEqual((out["rugby"]["sized"], out["football"]["sized"]), (1, 2))


class TestAbsurdLeads(unittest.TestCase):
    """sourcer/absurd.py: leads no FX desk would call, whatever their filings show."""

    def test_reasons(self):
        from sourcer import absurd
        live = {"status": "Active", "type": "Private Limited Company"}
        self.assertIn("FX provider", absurd.reason("EBURY PARTNERS UK LIMITED", {**live, "sic_codes": ["66190"]}))
        self.assertIn("a bank".capitalize(), absurd.reason("X BANK PLC", {**live, "sic_codes": ["64191"]}))
        self.assertEqual(absurd.reason("ACME HOLDINGS LIMITED", {**live, "sic_codes": ["64209", "46390"]}), "")   # a trading group
        self.assertIn("Not trading", absurd.reason("X LTD", {"status": "Liquidation", "type": "", "sic_codes": ["46390"]}))
        self.assertIn("dissolved", absurd.reason("Y LTD", None))
        self.assertIn("Not-for-profit", absurd.reason("UNI", {"status": "Active", "type": "PRI/LBG/NSC (Private, Limited by guarantee)", "sic_codes": ["85421"]}))
        self.assertEqual(absurd.reason("WEST BANK FOODS LIMITED", {**live, "sic_codes": ["46390"]}), "")
        self.assertIn("pension", absurd.reason("ACME PENSION TRUSTEES LIMITED", {**live, "sic_codes": ["82990"]}).lower())

    def test_enrich_tracked(self):
        spec = importlib.util.spec_from_file_location("niche_hits", os.path.join(os.path.dirname(__file__), "..", "tools", "niche_hits.py"))
        m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m)
        niches = [{"id": "broad", "name": "Broad", "sic_codes": [str(46000 + i) for i in range(12)]},
                  {"id": "wine", "name": "Wine", "sic_codes": ["46003", "46342"]},
                  {"id": "goods-flowers", "name": "Flowers", "hmrc_codes": ["0603"]}]
        registry = {"1": {"status": "Active", "type": "Private Limited Company", "sic_codes": ["46003"],
                          "address": "Unit 4, Dock Road, Bristol", "postcode": "BS1 1AA"},
                    "2": {"status": "Active", "type": "Private Limited Company", "sic_codes": ["46003"]},
                    "3": {"status": "Active", "type": "Private Limited Company", "sic_codes": ["64191"]}}
        trades = {"2": {"import_codes": Counter({"06031100": 9}), "export_codes": Counter(), "import_months": {"202601"}, "export_months": set()}}
        out = m.enrich_tracked({"1": "A LTD", "2": "B LTD", "3": "C BANK PLC", "4": "GONE LTD"}, registry, trades, niches)
        self.assertEqual((out["1"]["niche"], out["2"]["niche"], out["2"]["niche_kind"]), ("Wine", "Flowers", "goods"))
        self.assertTrue(out["3"]["absurd"] and out["4"]["absurd"])
        self.assertEqual(out["1"]["absurd"], "")
        self.assertEqual((out["1"]["address"], out["1"]["postcode"], out["4"]["address"]), ("Unit 4, Dock Road, Bristol", "BS1 1AA", ""))
        registry["1"]["postcode_companies"] = 124
        self.assertEqual(m.enrich_tracked({"1": "A LTD", "4": "GONE LTD"}, registry, trades, niches)["1"]["postcode_companies"], 124)
        self.assertEqual(out["4"]["postcode_companies"], 0)


class TestCatchAllCodes(unittest.TestCase):
    def test_catch_all_codes_name_no_niche(self):
        from sourcer import niches as nr
        niches = [{"id": "music", "name": "Musical instruments", "sic_codes": ["46499", "32200"]},
                  {"id": "toys", "name": "Toys", "sic_codes": ["46499", "47650"]},
                  {"id": "sport", "name": "Sport", "sic_codes": ["46499", "47640"]},
                  {"id": "lux", "name": "Luxury", "sic_codes": ["46499", "47770"]},
                  {"id": "broad", "name": "Broad", "sic_codes": [str(20000 + i) for i in range(12)]}]
        self.assertEqual(nr.catch_all_codes(niches), {"46499"})
        self.assertIsNone(nr.sector_niche(["46499"], niches))                       # a toothbrush wholesaler
        self.assertEqual(nr.sector_niche(["46499", "32200"], niches)["id"], "music")   # makes instruments too
        self.assertEqual(nr.sector_niche(["20003"], niches)["id"], "broad")


class TestModernSlaveryRegistry(unittest.TestCase):
    """sourcer/mss.py: £36m+ private companies with a supply chain abroad or a goods sector, from the registry."""

    CSV = ("CompanyNumber,OrganisationName,SectorType,Turnover,OrganisationSectors,ParentName,Risk1Location,Risk2Location,Risk3Location\n"
           '1234567,ACME FASHION LIMITED,Private,£60 million to £100 million,"Fashion, textiles, apparel and luxury goods",,"China\r\nIndia","United Kingdom",\n'
           '2345678,BIG BANK LIMITED,Private,£100 million to £500 million,"Financial, insurance and real estate activities",,,,\n'
           '3456789,ACME FOODS LIMITED,Private,£36 million to £60 million,"Food and beverages, agriculture and fishing",ACME GROUP,,,\n'
           '4567890,HUGE PLC,Private,Over £500 million,Retail,,China,,\n'
           '5678901,A COUNCIL,Public,£60 million to £100 million,Public sector,,,,\n')

    def test_candidates(self):
        from sourcer import mss
        got = mss.candidates(self.CSV)
        self.assertEqual(sorted(got), ["01234567", "03456789"])
        self.assertEqual((got["01234567"]["countries"], got["01234567"]["score"]), (["China", "India"], mss.SCORE_ABROAD))
        self.assertEqual((got["03456789"]["score"], got["03456789"]["band"]), (mss.SCORE_GOODS, "£36m–£60m"))
        self.assertIn("Supply chain abroad (China, India)", got["01234567"]["reason"])


class TestGroups(unittest.TestCase):
    """sourcer/owners.tee_parents / group_of: each company's top UK parent from the ownership snapshot."""

    def test_walks_up_uk_owners_and_notes_the_owner_abroad(self):
        from sourcer import owners
        recs = [("00000003", {"name": "ACME TOPCO LIMITED", "identification": {"country_registered": "England", "registration_number": "2"}}),
                ("00000002", {"name": "ACME HOLDINGS LIMITED", "identification": {"country_registered": "England & Wales", "registration_number": "1"}}),
                ("00000001", {"name": "ACME AG", "identification": {"country_registered": "Germany", "registration_number": "HRB 9"}}),
                ("00000004", {"name": "GONE LIMITED", "ceased_on": "2020-01-01", "identification": {"country_registered": "England", "registration_number": "5"}}),
                ("00000006", {"name": "LOOP B LIMITED", "identification": {"country_registered": "England", "registration_number": "7"}}),
                ("00000007", {"name": "LOOP A LIMITED", "identification": {"country_registered": "England", "registration_number": "6"}})]
        parents, names = {}, {}
        self.assertEqual(len(list(owners.tee_parents(iter(recs), parents, names))), 6)   # records pass through
        self.assertEqual(owners.group_of("00000003", parents, names),
                         {"top": "00000001", "top_name": "ACME HOLDINGS LIMITED", "hops": 2, "abroad": "ACME AG (Germany)"})
        self.assertEqual(owners.group_of("00000004", parents, names)["hops"], 0)          # a ceased owner isn't a parent
        self.assertLessEqual(owners.group_of("00000006", parents, names)["hops"], 2)       # a loop stops


    def test_structure_up_abroad_down_and_sisters(self):
        # Zac, 2 Dec 2026: a Zint-style corporate structure from the ownership snapshot alone
        from sourcer import owners
        recs = [("00000011", {"name": "ACME UK HOLDINGS LIMITED", "identification": {"country_registered": "England", "registration_number": "10"}}),
                ("00000010", {"name": "ACME AG", "identification": {"country_registered": "Germany", "registration_number": "HRB 9"}}),
                ("00000012", {"name": "ACME UK HOLDINGS LIMITED", "identification": {"country_registered": "England", "registration_number": "10"}}),
                ("00000013", {"name": "ACME TRADING LIMITED", "identification": {"country_registered": "England", "registration_number": "11"}}),
                ("00000014", {"name": "ACME TRADING LIMITED", "identification": {"country_registered": "England", "registration_number": "11"}}),
                ("00000015", {"name": "ACME LOGISTICS LIMITED", "identification": {"country_registered": "England", "registration_number": "13"}})]
        parents, names = {}, {}
        list(owners.tee_parents(iter(recs), parents, names))
        children = owners.children_index(parents)
        st = owners.structure_of("00000011", parents, children, names)
        self.assertEqual(st["up"], [["00000010", "ACME UK HOLDINGS LIMITED", 0]])
        self.assertEqual(st["abroad"], [["ACME AG", "Germany"]])
        self.assertEqual(st["subs"], [["00000013", 1, "00000011"], ["00000014", 1, "00000011"], ["00000015", 2, "00000013"]])
        self.assertEqual(st["sisters"], ["00000012"])
        top = owners.structure_of("00000010", parents, children, names)   # the top UK parent: no chain up, the group below
        self.assertEqual((top["up"], top["abroad"], len(top["subs"])), ([], [["ACME AG", "Germany"]], 5))

class TestMarineRoboticsNiche(unittest.TestCase):
    """config/fx_niches.json: subsea kit in a company's customs records puts it in Marine robotics & subsea (8 Dec 2026)."""

    def test_sonar_and_subsea_traders_land_in_the_niche(self):
        import json
        from collections import Counter
        from sourcer import niches
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "config", "fx_niches.json"), encoding="utf-8") as f:
            ns = json.load(f)["niches"]
        sonar = {"import_codes": Counter({"90148000": 6}), "export_codes": Counter({"89069010": 4})}
        self.assertEqual(niches.company_niche(sonar, ["74909"], ns)["id"], "goods-marine-robotics-subsea")
        self.assertEqual(niches.company_niche(None, ["93120"], ns)["id"], "football-clubs")
        # rugby clubs share football's code: named by the company's name (8 Dec 2026)
        self.assertEqual(niches.company_niche(None, ["93120"], ns, name="ACME RUGBY CLUB LIMITED")["id"], "rugby-clubs")
        self.assertEqual(niches.sector_niche(["93120"], ns, name="ACME RFC LIMITED")["id"], "rugby-clubs")
        self.assertEqual(niches.sector_niche(["93120"], ns, name="ACME FOOTBALL CLUB LIMITED")["id"], "football-clubs")
        self.assertEqual(niches.sector_niche(["93120"], ns, name="ACME RUGBYWEAR LIMITED")["id"], "football-clubs")   # whole words only
        valves = {"import_codes": Counter({"84818085": 8}), "export_codes": Counter()}
        self.assertEqual(niches.company_niche(valves, ["46690"], ns)["id"], "goods-industrial-valves")
        tooling = {"import_codes": Counter({"84669360": 5, "82075010": 4}), "export_codes": Counter()}
        self.assertEqual(niches.company_niche(tooling, ["28410"], ns)["id"], "goods-machine-tool-parts")
        sensors = {"import_codes": Counter(), "export_codes": Counter({"90158020": 6, "90318080": 4})}
        self.assertEqual(niches.company_niche(sensors, ["26511"], ns)["id"], "goods-sensors-measuring-instruments")
        boats = {"import_codes": Counter({"89039110": 9}), "export_codes": Counter()}
        self.assertEqual(niches.company_niche(boats, ["30120"], ns)["id"], "goods-boats-yachts")


class TestHardToBroker(unittest.TestCase):
    """sourcer/niches.broker_shy: sectors payment firms often decline — never weapons, gambling, crypto, cannabis, adult."""

    def setUp(self):
        import json
        from collections import Counter
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "config", "fx_niches.json"), encoding="utf-8") as f:
            self.niches = json.load(f)["niches"]
        self.Counter = Counter

    def test_customs_goods_then_sector_tag_the_lead(self):
        from sourcer import niches
        scrap = {"import_codes": self.Counter(), "export_codes": self.Counter({"72044910": 10})}
        got = niches.broker_shy(scrap, ["46900"], "ACME METALS LIMITED", self.niches)
        self.assertEqual(got["niche"], "Scrap & recycled-metal traders")
        self.assertIn("payment firms", got["why"])
        self.assertEqual(niches.broker_shy(None, ["08110"], "ACME QUARRIES LIMITED", self.niches)["niche"],
                         "Mining, quarrying & ore traders")
        self.assertIsNone(niches.broker_shy(None, ["46390"], "ACME FOODS LIMITED", self.niches))
        # an agency importing phones isn't a phone wholesaler; a wholesaler registered as one is
        phones = {"import_codes": self.Counter({"85171300": 12}), "export_codes": self.Counter()}
        self.assertIsNone(niches.broker_shy(phones, ["73110"], "ACME MEDIA LIMITED", self.niches))
        self.assertEqual(niches.broker_shy(phones, ["46520"], "ACME MOBILE LIMITED", self.niches)["niche"],
                         "Mobile phone & electronics wholesalers")
        # a car dealership isn't a used-car exporter; one whose customs records show car exports is
        self.assertIsNone(niches.broker_shy(None, ["45111"], "ACME MOTORS LIMITED", self.niches))
        cars = {"import_codes": self.Counter(), "export_codes": self.Counter({"87032310": 8})}
        self.assertEqual(niches.broker_shy(cars, ["45112"], "ACME MOTORS LIMITED", self.niches)["niche"], "Used-car & vehicle exporters")

    def test_never_weapons_gambling_crypto(self):
        from sourcer import niches
        self.assertIsNone(niches.broker_shy(None, ["25400", "46720"], "ACME LIMITED", self.niches))
        self.assertIsNone(niches.broker_shy(None, ["46720"], "ACME BETTING LIMITED", self.niches))
        self.assertIsNone(niches.broker_shy(None, ["46520"], "ACME CRYPTO TRADING LIMITED", self.niches))
        self.assertIsNotNone(niches.broker_shy(None, ["46720"], "ACME METALS LIMITED", self.niches))


class TestFindDomains(unittest.TestCase):
    """sourcer/website.find_site and tools/find_domains.py: every lead's own website, confirmed on the site."""

    def test_guesses_drop_uk_and_products(self):
        from sourcer import website
        g = website.domain_guesses("BAKER & BAKER PRODUCTS UK LIMITED")
        self.assertEqual(g[:2], ["https://www.bakerandbaker.co.uk/", "https://www.bakerandbaker.com/"])
        self.assertIn("https://www.gozney.co.uk/", website.domain_guesses("GOZNEY GROUP LIMITED")[:2])

    def test_confirmed_on_the_privacy_page_and_lookalikes_refused(self):
        from sourcer import website
        pages = {
            "https://www.acmewine.co.uk/": ("https://www.acmewine.co.uk/", '<a href="/privacy-policy">Privacy</a> Fine wines'),
            "https://www.acmewine.co.uk/robots.txt": ("https://www.acmewine.co.uk/robots.txt", "User-agent: *\nAllow: /"),
            "https://www.acmewine.co.uk/privacy-policy": ("x", "Acme Wine Ltd, registered in England no. 01234567"),
            "https://www.acmewine.com/": ("https://www.acmewine.com/", "Acme Wine Inc, Napa"),
        }
        got = website.find_site("01234567", "ACME WINE LIMITED", fetcher=pages.get)
        self.assertEqual((got["website"], got["confidence"]), ("https://www.acmewine.co.uk/", "high"))
        self.assertEqual(website.find_site("09999999", "ACME WINE LIMITED", fetcher=pages.get)["website"], "")

    def test_queue_best_first_found_never_again(self):
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
        import find_domains as fd
        from datetime import date
        tracked = {"1": "A", "2": "B", "3": "C", "4": "D"}
        cache = {"sites": {"2": {"website": "x"}}, "none": {"3": "2026-11-01", "4": "2026-08-01"}}
        self.assertEqual(fd.queue(tracked, ["4", "2", "1"], cache, date(2026, 11, 12)), [("4", "D"), ("1", "A")])


class TestParentsFromAccounts(unittest.TestCase):
    """tools/parents_from_accounts.py: companies the register shows with a corporate owner are read first."""

    def test_corporate_owned_first_in_lead_order(self):
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
        import parents_from_accounts as pfa
        from datetime import date
        names = {n: f"CO {n}" for n in ("1", "2", "3", "4", "5")}
        found = {"5": {"none": True, "read": "2026-11-20"}}                       # read lately: not again yet
        groups = {"3": {"hops": 1}, "4": {"hops": 0, "abroad": "Acme GmbH (Germany)"}, "2": {"hops": 0, "pe": "X"}}
        owned = pfa.corporate_owned(groups)
        self.assertEqual(owned, {"3", "4"})                                        # PE alone isn't an owner to name
        self.assertEqual(pfa.build_queue(["2", "4", "1", "3"], names, found, date(2026, 11, 28), owned), ["4", "3", "2", "1"])
        self.assertEqual(pfa.build_queue(["2", "4", "1", "3"], names, found, date(2026, 11, 28)), ["2", "4", "1", "3"])


class TestDeals(unittest.TestCase):
    """sourcer/deals.py (acquisitions, FD appointments in a filing) and sourcer/owners.py (who bought whom)."""

    def test_acquisitions_and_fd_in_accounts(self):
        from sourcer import deals
        t = ("On 14 March 2026 the Company acquired the entire issued share capital of Hoffmann Werkzeuge GmbH for €12m. "
             "Accounting policy: on the acquisition of a subsidiary, the fair value of the identifiable assets is recognised. "
             "Directors: A Jones; B Smith – Finance Director (appointed 2 June 2026); C Brown (resigned 1 May 2026).")
        c = deals.columns(t)
        self.assertEqual((c["acquisitions"], c["acquired_abroad"]), ("Hoffmann Werkzeuge GmbH (abroad)", "yes"))
        self.assertEqual(c["new_fd_in_accounts"], "Finance director appointed 2 June 2026")
        self.assertTrue(c["new_fd_in_accounts_evidence"].startswith("B Smith"))
        self.assertEqual(deals.columns("Business combinations are accounted for using the acquisition method.")["acquisitions"], "")

    def test_the_filer_being_bought_is_not_buying(self):
        from sourcer import deals
        t = ("On 3 March 2026 the Group completed the acquisition of the Company by Inspiring Travel 2024 Limited for £4m. "
             "During the year the company acquired 85 shares in Gravitas Worldwide Holdings Limited, a freight company. "
             "The group completed the acquisition of Lazy Day Foods Limited on 2 June 2026.")
        self.assertEqual(deals.columns(t)["acquisitions"], "Lazy Day Foods Limited")
        row = {"acquisitions": "by Inspiring Travel 2024 Limited", "acquisitions_evidence": "…"}
        self.assertTrue(deals.tidy_row(row))
        self.assertEqual((row["acquisitions"], row["acquisitions_evidence"]), ("", ""))
        self.assertFalse(deals.tidy_row({"acquisitions": "Bewicke Maine Limited; Hoffmann GmbH (abroad)"}))
        self.assertEqual(deals.columns("Purchase of subsidiary undertakings, net of cash acquired (4,200).")["acquisitions"],
                         "Bought a subsidiary in the year")

    def test_owner_changes_to_deals(self):
        from sourcer import owners as o
        recs = [("00000001", {"name": "WIDGET BIDCO LIMITED", "notified_on": "2026-10-01", "identification": {"country_registered": "England"}}),
                ("00000002", {"name": "ACME HOLDINGS LIMITED", "notified_on": "2026-10-05", "identification": {"country_registered": "England", "registration_number": "123"}}),
                ("00000003", {"name": "BIGCO TRADING LIMITED", "notified_on": "2026-09-20", "identification": {"country_registered": "England And Wales", "registration_number": "1234567"}}),
                ("00000004", {"name": "HOFFMANN AG", "notified_on": "2026-10-20", "identification": {"country_registered": "Germany"}}),
                ("00000005", {"name": "OLD OWNER LTD", "notified_on": "2016-04-06", "identification": {}}),
                ("00000007", {"name": "ACME TOPCO LIMITED", "notified_on": "2026-10-01", "identification": {}}),
                ("00000007", {"name": "ACME MIDCO LIMITED", "notified_on": "2020-01-01", "ceased_on": "2026-10-01", "identification": {}})]
        names = {"00000001": "WIDGET MAKERS LTD", "00000002": "ACME LTD", "00000003": "SMALLCO FOODS LTD", "00000004": "BRITPARTS LTD",
                 "00000007": "ACME LTD", "01234567": "BIGCO TRADING LIMITED"}
        found = {(d["kind"], d["company_number"]) for d in o.deals(o.recent_changes(recs, date(2026, 11, 12)), names)}
        self.assertEqual(found, {("pe_buyout", "00000001"), ("acquired", "01234567"), ("overseas_buyer", "00000004")})
        self.assertEqual(o.ch_number("SC12345"), "SC012345")
        self.assertEqual(o.owner_kind("X TRUSTEES (EMPLOYEE OWNERSHIP TRUST) LIMITED", {}), "eot")


class TestNewMoneyHeadlines(unittest.TestCase):
    def test_pe_and_funding_headlines(self):
        spec = importlib.util.spec_from_file_location("ch_alerts", os.path.join(os.path.dirname(__file__), "..", "tools", "ch_alerts.py"))
        m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m)
        cases = {"Acme Foods acquired by Palatine Private Equity - Insider": ("news_pe", "Acme Foods"),
                 "LDC backs Widget Engineering in £40m deal": ("news_pe", "Widget Engineering"),
                 "Management buyout of Smith Logistics backed by BGF": ("news_pe", "Smith Logistics"),
                 "Bloom Labs raises £25m Series B to expand into US": ("news_funding", "Bloom Labs")}
        for h, want in cases.items():
            self.assertEqual((m.headline_kind(h), m.headline_subject(h)), want, h)

    def test_new_spv_is_not_a_purchase(self):
        spec = importlib.util.spec_from_file_location("psc_deals", os.path.join(os.path.dirname(__file__), "..", "tools", "psc_deals.py"))
        m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m)
        deal = {"kind": "acquired", "company_number": "01234567", "other_number": "17569000", "date": "2026-11-09"}
        self.assertTrue(m.newly_formed(deal, {}))                                                    # not on the monthly file yet
        self.assertTrue(m.newly_formed(deal, {"17569000": {"incorporated": "2026-10-30"}}))           # set up weeks ago
        self.assertFalse(m.newly_formed(deal, {"17569000": {"incorporated": "1998-03-02"}}))          # an old company: bought
        estate = {"kind": "acquired", "other_number": "09000001", "other_party": "CANE HILL PARK (GATEWAY) MANAGEMENT COMPANY LIMITED"}
        self.assertTrue(m.shell_target(estate, {}))
        self.assertTrue(m.shell_target({**estate, "other_party": "ACME LIMITED"}, {"09000001": {"category": "DORMANT"}}))
        self.assertFalse(m.shell_target({**estate, "other_party": "ACME LIMITED"}, {"09000001": {"category": "FULL"}}))
        pe = {"kind": "pe_buyout", "company_number": "00000001", "other_number": "", "date": "2026-10-01"}
        self.assertFalse(m.newly_formed(pe, {"00000001": {"incorporated": "2004-01-01"}}))
