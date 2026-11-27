// The Studio page, script and stylesheet: public, static, and free of secrets (the browser gets a token only from the user typing it).
// Strict CSP: no inline script or style, no external origins; PDFs/images are shown from blob: URLs.
import INDEX_HTML from "./index.html";
import APP_JS from "./app.js.txt";
import STYLE_CSS from "./style.css.txt";

const HEADERS = {
  "content-security-policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; frame-src blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
  "x-frame-options": "DENY"
};

const FILES: Record<string, { body: string; type: string }> = {
  "/": { body: INDEX_HTML, type: "text/html; charset=utf-8" },
  "/studio.js": { body: APP_JS, type: "application/javascript; charset=utf-8" },
  "/studio.css": { body: STYLE_CSS, type: "text/css; charset=utf-8" }
};

/** Exact-path static files, GET only. Returns undefined for anything else. */
export function serveStatic(req: Request, path: string): Response | undefined {
  const f = FILES[path];
  if (!f || (req.method !== "GET" && req.method !== "HEAD")) return undefined;
  return new Response(req.method === "HEAD" ? null : f.body, { headers: { ...HEADERS, "content-type": f.type } });
}
