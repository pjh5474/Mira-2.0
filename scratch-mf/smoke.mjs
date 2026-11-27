import { start } from "../scripts/think-rt/harness.mjs";
const h = await start();
try {
  const id = await h.newCase();
  console.log("case", id);
  await h.script([{ kind: "text", text: "hello", usage: { p: 500, c: 20 } }]);
  const r = await h.agent(id, "ask", "hi", "k1");
  console.log("ask", JSON.stringify(r).slice(0, 300));
  await h.until(async () => (await h.calls()).length > 0);
  await h.sleep(2000);
  const c = await h.calls();
  console.log("calls", c.length, JSON.stringify(Object.keys(c[0]?.inputs ?? {})), c[0]?.inputs?.max_tokens, (c[0]?.inputs?.tools ?? []).map((t) => t.function?.name ?? t.name));
  console.log(JSON.stringify(await h.agent(id, "lastUsage")));
} catch (e) { console.log("ERR", e.message); }
await h.stop();
process.exit(0);
