// Authorization matrix for the two-token split (no model, no cost). Tokens are read from the git-ignored files and never printed.
// usage: MIRA_BASE=https://... node scripts/studio-auth-test.mjs
import { readFileSync } from "node:fs";
const B = process.env.MIRA_BASE;
const studio = readFileSync("runs/.studio-token", "utf8").trim();
const admin = readFileSync("runs/.admin-token", "utf8").trim();
const U = "00000000-0000-0000-0000-000000000000";
const call = async (method, path, token, extra = {}) => {
  const r = await fetch(B + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(extra.headers ?? {}) }, body: extra.body, redirect: "manual" });
  return { status: r.status, headers: r.headers, text: await r.text() };
};
const rows = [];
const check = (name, ok, detail = "") => { rows.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); };

// public static files
for (const p of ["/", "/studio.js", "/studio.css"]) {
  const r = await call("GET", p, null);
  check(`static ${p} is public`, r.status === 200 && /nosniff/.test(r.headers.get("x-content-type-options") ?? ""));
  if (p === "/") check("CSP forbids inline script and external origins", /script-src 'self'/.test(r.headers.get("content-security-policy") ?? "") && !/unsafe-inline/.test(r.headers.get("content-security-policy") ?? ""));
}
const js = (await call("GET", "/studio.js", null)).text;
const html = (await call("GET", "/", null)).text;
check("served page and script contain no token", !js.includes(studio) && !js.includes(admin) && !html.includes(studio) && !html.includes(admin));
check("script never uses innerHTML/insertAdjacentHTML/eval", !/innerHTML|insertAdjacentHTML|eval\(|document\.write/.test(js));

// Studio API: studio token only
check("studio/status without token -> 401", (await call("GET", "/api/studio/status", null)).status === 401);
check("studio/status with ADMIN token -> 401", (await call("GET", "/api/studio/status", admin)).status === 401);
const st = await call("GET", "/api/studio/status", studio);
check("studio/status with studio token -> 200", st.status === 200);
let body = {}; try { body = JSON.parse(st.text); } catch { /* ignore */ }
check("status exposes no secret values", !st.text.includes(studio) && !st.text.includes(admin) && !/token|apikey|api_key|secret/i.test(Object.keys(body).join(" ")) && typeof body.modelCredentialsConfigured === "boolean");
check("status reports mode and budget", ["echo", "claude"].includes(body.runtime) && body.budget?.perCaseUsd > 0);
check("unknown studio path -> 404 (with token)", (await call("GET", "/api/studio/nope", studio)).status === 404);

// Admin / diagnostic / task routes: admin token only, studio token must be refused
const adminRoutes = [
  ["POST", "/api/admin/template/state"], ["POST", "/api/admin/template/build"], ["POST", "/api/admin/template/reset"], ["POST", "/api/admin/case-purge"], ["POST", "/api/admin/import-run"], ["POST", "/api/admin/selftest"], ["POST", "/api/admin/reconcile"],
  ["POST", `/api/echo/${U}/state`], ["POST", `/api/echo/${U}/diag/skills`], ["POST", `/api/echo/${U}/stop`],
  ["GET", `/api/tasks/${U}`], ["GET", "/api/admin/ledger/case-00000000-0000-0000-0000-000000000000"], ["POST", "/api/tasks"], ["PUT", "/api/files/x.txt"], ["POST", "/api/project/ask"]
];
for (const [m, p] of adminRoutes) {
  const s = await call(m, p, studio, { body: m === "GET" ? undefined : "{}", headers: { "content-type": "application/json", "content-length": "2" } });
  const none = await call(m, p, null, { body: m === "GET" ? undefined : "{}", headers: { "content-type": "application/json" } });
  check(`${m} ${p.replace(U, "<id>")}: studio token -> 401, no token -> 401`, s.status === 401 && none.status === 401, `(${s.status}/${none.status})`);
}
const adminState = await call("POST", "/api/admin/template/state", admin);
check("admin token still opens admin routes", adminState.status === 200);
// path tricks: a studio path that normalizes into an admin path must still demand the admin token
const tricky = await call("POST", "/api/studio/../admin/template/state", studio);
check("path traversal out of /api/studio with studio token -> 401", tricky.status === 401, `(${tricky.status})`);
check("studio token via query string is not accepted", (await call("GET", `/api/studio/status?token=${studio}`, null)).status === 401);

const failed = rows.filter((r) => !r.ok).length;
console.log(`\n${rows.length - failed}/${rows.length} passed`);
process.exit(failed ? 1 : 0);
