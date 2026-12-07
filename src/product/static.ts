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

// The React Product frontend (UI/UX branch, Stage A) at /app-next/: the Vite build in frontend/dist, read through the Static Assets binding
// (wrangler.jsonc: run_worker_first, so assets are never served around this function). Same public, secret-free static files and the same
// headers and CSP as /app plus one directive, font-src 'self', for the self-hosted Pretendard font (owner decision D7, 2026-12-06); no
// other origin or relaxation. Identity still comes from Cloudflare Access on every /api/app call. The existing /app page is unchanged.
const NEXT = "/app-next";
// /app-next adds two directives to the /app policy: self-hosted fonts, and (OWN-01) blob: frames for the rendered draft preview, which the page
// fetches through the authorized Product route and shows from memory (the same pattern as Mira Studio's preview, whose policy has frame-src blob:).
const NEXT_HEADERS = { ...HEADERS, "content-security-policy": HEADERS["content-security-policy"].replace("img-src 'self' data:;", "img-src 'self' data:; font-src 'self'; frame-src blob:;") };
const TYPES: Record<string, string> = { js: "application/javascript; charset=utf-8", css: "text/css; charset=utf-8", html: "text/html; charset=utf-8",
  svg: "image/svg+xml", png: "image/png", woff2: "font/woff2", json: "application/json; charset=utf-8", txt: "text/plain; charset=utf-8" };
export async function serveProductNext(req: Request, env: { ASSETS?: Fetcher }, path: string): Promise<Response | undefined> {
  if (path !== NEXT && !path.startsWith(NEXT + "/")) return undefined;
  if (!env.ASSETS || (req.method !== "GET" && req.method !== "HEAD")) return undefined;
  const at = (p: string) => env.ASSETS!.fetch(new Request(new URL(p, req.url), { method: "GET" }));
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase();
  // A built file by its exact path; any other path under /app-next is a client route and gets the application page (SPA navigation).
  // A missing file WITH an extension stays 404, so a broken asset reference is never answered with HTML.
  const res = ext ? await at(path) : await at(NEXT + "/index.html");
  if (!res.ok) { await res.body?.cancel(); return new Response("not found", { status: 404, headers: { ...NEXT_HEADERS, "content-type": "text/plain; charset=utf-8" } }); }
  return new Response(req.method === "HEAD" ? null : res.body, { headers: { ...NEXT_HEADERS, "content-type": TYPES[ext ?? "html"] ?? "application/octet-stream" } });
}
