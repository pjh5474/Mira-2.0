// The Product application (/app): the React frontend, built by Vite into frontend/dist/app and read through the Static Assets binding
// (wrangler.jsonc: run_worker_first, so assets are never served around this function). Public, static, secret-free files: identity comes
// from Cloudflare Access on every /api/app call, and the page holds no token. Strict CSP: no inline script or style, no external origins.
// The legacy single-file /app page (app.html, app.js.txt, app.css.txt) was retired on 2026-12-07 (owner decision after the company React
// acceptance); Git history keeps it. /app-next, where the React frontend was developed and first deployed, now only redirects to /app.

const HEADERS = {
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store", "x-frame-options": "DENY"
};

const APP = "/app", OLD = "/app-next";
// The base policy plus two directives: self-hosted fonts (owner decision D7, 2026-12-06), and (OWN-01) blob: frames for the rendered draft
// preview, which the page fetches through the authorized Product route and shows from memory (as Mira Studio's preview, frame-src blob:).
const APP_HEADERS = { ...HEADERS, "content-security-policy": HEADERS["content-security-policy"].replace("img-src 'self' data:;", "img-src 'self' data:; font-src 'self'; frame-src blob:; media-src blob:;") };
const TYPES: Record<string, string> = { js: "application/javascript; charset=utf-8", css: "text/css; charset=utf-8", html: "text/html; charset=utf-8",
  svg: "image/svg+xml", png: "image/png", woff2: "font/woff2", json: "application/json; charset=utf-8", txt: "text/plain; charset=utf-8" };
export async function serveProduct(req: Request, env: { ASSETS?: Fetcher }, url: URL): Promise<Response | undefined> {
  const path = url.pathname;
  if (req.method !== "GET" && req.method !== "HEAD") return undefined;
  // Compatibility: /app-next and everything under it moves to the same place under /app, query kept. The target never starts with /app-next,
  // so there is no loop. Same-origin relative Location; covered by the same Access application as /app.
  if (path === OLD || path.startsWith(OLD + "/")) {
    const rest = path.slice(OLD.length) || "/";
    return new Response(null, { status: 301, headers: { ...HEADERS, location: APP + rest + url.search } });
  }
  if (path !== APP && !path.startsWith(APP + "/")) return undefined;
  if (!env.ASSETS) return undefined;
  const at = (p: string) => env.ASSETS!.fetch(new Request(new URL(p, req.url), { method: "GET" }));
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase();
  // A built file by its exact path; any other path under /app is a client route and gets the application page (SPA navigation).
  // A missing file WITH an extension stays 404, so a broken asset reference is never answered with HTML.
  const res = ext ? await at(path) : await at(APP + "/index.html");
  if (!res.ok) { await res.body?.cancel(); return new Response("not found", { status: 404, headers: { ...APP_HEADERS, "content-type": "text/plain; charset=utf-8" } }); }
  return new Response(req.method === "HEAD" ? null : res.body, { headers: { ...APP_HEADERS, "content-type": TYPES[ext ?? "html"] ?? "application/octet-stream" } });
}
