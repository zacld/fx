// Cloudflare Pages Function: /api/doc (api/doc.mjs) — open a filing's accounts at the exact line.
import { handle } from "../../api/doc.mjs";

export const onRequest = ({ request }) => handle(request);
