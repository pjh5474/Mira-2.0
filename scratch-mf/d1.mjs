import { start } from "../scripts/think-rt/harness.mjs";
const h = await start();
try {
  const id = await h.newCase();
  await h.script([{ kind: "tool", name: "startUtility", args: { utilityId: "document-timeline", files: ["a.pdf"], params: {} }, usage: { p: 300, c: 40 } }, { kind: "text", text: "queued", usage: { p: 400, c: 20 } }]);
  console.log(JSON.stringify(await h.agent(id, "ask", "make the timeline", "k1")).slice(0,300));
  await h.sleep(5000);
  console.log("calls", (await h.calls()).length);
  console.log("appr", JSON.stringify(await h.agent(id, "approvals")).slice(0,600));
  console.log("tx", JSON.stringify(await h.agent(id, "transcript", 5)).slice(0,800));
  console.log("runs", JSON.stringify((await h.ledger(id)).runs.map(r=>({r:r.role,s:r.settled,sp:r.spentUsd,o:r.outcome}))));
} catch (e) { console.log("ERR", e.message); }
await h.stop(); process.exit(0);
