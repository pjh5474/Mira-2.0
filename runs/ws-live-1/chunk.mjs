import { cloudflare } from "../kr-sol-1/common.mjs";
const q = process.argv[2];
const r = await cloudflare("POST", "/ai-search/namespaces/mira-company-test/instances/mira-knowledge/search", JSON.stringify({ query: q, ai_search_options: { retrieval: { retrieval_type: "hybrid", max_num_results: 6, metadata_only: false } } }), { "content-type": "application/json" });
const j = r.json?.result ?? r.json;
for (const c of (j?.chunks ?? []).slice(0, 3)) console.log(JSON.stringify({ ...c, text: c.text }).slice(0, 1200));
if (!j?.chunks) console.log(JSON.stringify(r).slice(0, 800));
