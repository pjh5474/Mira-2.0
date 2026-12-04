// The product application page (/app): public, static and free of secrets. Identity comes from Cloudflare Access on every API call; the
// page holds no token. Strict CSP: no inline script or style, no external origins.
import APP_HTML from "./app.html";
import APP_JS from "./app.js.txt";
import APP_CSS from "./app.css.txt";

const HEADERS = {
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store", "x-frame-options": "DENY"
};
const FILES: Record<string, { body: string; type: string }> = {
  "/app": { body: APP_HTML, type: "text/html; charset=utf-8" },
  "/app/app.js": { body: APP_JS, type: "application/javascript; charset=utf-8" },
  "/app/app.css": { body: APP_CSS, type: "text/css; charset=utf-8" }
};

export function serveProductStatic(req: Request, path: string): Response | undefined {
  const f = FILES[path];
  if (!f || (req.method !== "GET" && req.method !== "HEAD")) return undefined;
  return new Response(req.method === "HEAD" ? null : f.body, { headers: { ...HEADERS, "content-type": f.type } });
}
