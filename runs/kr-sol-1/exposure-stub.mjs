// Offline stub used to exercise 'index.mjs exposure' end to end (2026-12-10): run from a scratch copy of the repository layout with
// node --import <this file> runs/kr-sol-1/index.mjs exposure --confirm and SCENARIO=private|issued|rest-open|items-open|public-open|dns|malformed|uncalibrated|noprobe|noprobe-empty|verification|ns-issued;
// KEY is an approved item key (the authenticated control search returns it).
// Offline stub for runs/kr-sol-1/index.mjs exposure: no request leaves the process. SCENARIO selects the simulated Cloudflare answers.
const S = process.env.SCENARIO;
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const items = [{ id: "i1", key: "v-1-abc.pdf", status: "completed", chunks_count: 3 }];
globalThis.__calls = [];
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const auth = !!(init.headers?.authorization);
  globalThis.__calls.push({ url: url.replace(/accounts\/[^/]+/, "accounts/<acct>"), method: init.method ?? "GET", auth });
  if (!url.startsWith("https://api.cloudflare.com/") && !url.includes(".search.ai.cloudflare.com/")) throw new Error(`unexpected host ${url}`);
  if (url.includes(".search.ai.cloudflare.com/")) {
    if (S === "dns") { const e = new TypeError("fetch failed"); e.cause = { code: "ENOTFOUND" }; throw e; }
    return S === "public-open" ? json(200, { result: { chunks: [{ id: "c", text: "SOP", item: { key: "v-1-abc.pdf" } }] } }) : json(404, { success: false, errors: [{ code: 60004, message: "ai search not enabled" }] });
  }
  const issued = ["issued", "dns", "public-open"].includes(S) ? "abc123" : null;
  const nsIssued = S === "ns-issued" ? "ns-def456" : null;
  if (/\/instances\/kr-sol-1$/.test(url)) return json(200, { success: true, result: { id: "kr-sol-1", public_endpoint_id: issued, public_endpoint_params: { enabled: false, default_domain_enabled: true } } });
  if (/\/namespaces\/mira-eval-kr-sol-1$/.test(url)) return json(200, { success: true, result: { name: "mira-eval-kr-sol-1", ...(nsIssued ? { public_endpoint_id: nsIssued, public_endpoint_params: null } : {}) } });
  if (/\/items\?/.test(url)) return auth ? json(200, { success: true, result: items }) : S === "items-open" ? json(200, { success: true, result: items }) : json(401, { success: false, errors: [{ code: 10000, message: "Authentication error" }] });
  if (/\/search$/.test(url)) {
    if (auth) {
      if (S === "noprobe") return json(200, { success: true, result: { chunks: [{ id: "c", score: 0.7, text: "approved text", item: { key: process.env.KEY } }] } });
      if (S === "noprobe-empty") return json(200, { success: true, result: { chunks: [] } });
      throw new Error("the exposure check must not run an authenticated search when a control exists");
    }
    if (S === "rest-open") return json(200, { success: true, result: { chunks: [{ id: "c", text: "SOP", item: { key: "v-1-abc.pdf" } }] } });
    if (S === "malformed") return json(400, { success: false, errors: [{ code: 7001, message: "invalid request" }] });
    if (S === "uncalibrated") return json(403, { success: false, errors: [{ code: 9109, message: "Unauthorized" }] });
    return json(400, { success: false, errors: [{ code: 9106, message: "Missing X-Auth-Key, X-Auth-Email or Authorization headers" }] });
  }
  throw new Error(`unstubbed ${url}`);
};
process.on("exit", () => console.log("CALLS " + JSON.stringify(globalThis.__calls)));
