// Conversations started from an operational page: a note snapshot, a visit (preparation, post-visit, report), a document from a record
// (e.g. a Protocol Deviation Report from an issue) and Mira's research for a Q&A thread. Repeated submissions are idempotent by request key.
import { knowledgeSearchEnabled, syncOrganizationIndex } from "../knowledge-search";
import { noteSnapshotText } from "../organization";
import { sha256Hex } from "../../runtime/workspace";
import { startConversation } from "../audio";
import { json, out } from "./shared";
import * as ws from "../workspace";

/** A note's current revision as a registered text snapshot (the note's own visibility), then a conversation asking for proposals from it. */
export async function proposeFromNote(env: Env, org: DurableObjectStub<import("../organization").OrganizationStore>, orgId: string, userId: string, noteId: string, request?: string) {
  const n = await org.noteForSnapshot(userId, noteId);
  if (!n.ok || !("body" in n)) return out(n as never);
  const data = new TextEncoder().encode(noteSnapshotText(n.title, n.body));
  const documentId = `d-${crypto.randomUUID()}`, versionId = `v-${crypto.randomUUID()}`, name = `note-${noteId.slice(5, 13)}-r${n.revision}.md`;
  const key = `org/${orgId}/d/${documentId}/${versionId}/${name}`;
  await env.MIRA_FILES.put(key, data);
  const reg = await org.registerNoteSnapshot(userId, noteId, documentId, versionId, { name, sha256: await sha256Hex(data), size: data.byteLength, key }, n.revision);
  if (!reg.ok) { await env.MIRA_FILES.delete(key); return out(reg as never); }
  const started = await startConversation(env, org, orgId, userId, n.projectId, `노트: ${n.title}`.slice(0, 160), [versionId],
    request?.trim() || "이 노트를 바탕으로 필요한 연락 기록, Q&A, 이슈·조치·결정을 제안해 줘. 노트는 비공식 메모이니 확인되지 않은 내용은 그렇게 표시하고, 기록할 것이 없으면 그렇다고 말해 줘.");
  // The conversation could not start (e.g. access changed meanwhile): the snapshot and its bytes are removed, never left as usable evidence.
  if (!started.ok) { const k = await org.discardNoteSnapshot(userId, versionId); if (k) { await env.MIRA_FILES.delete(k); if (knowledgeSearchEnabled(env)) await syncOrganizationIndex(env, orgId, { upload: false }).catch(() => undefined); } }
  return started.ok ? json({ conversationId: started.conversationId, versionId }, 201) : json({ error: started.error }, 409);
}

export const RULES_REQUEST = "이 프로젝트의 모니터링 계획서(MP)와 PMP 등 적용 문서에서 방문 보고서(MVR) 초안 제출, 최종 보고서, 후속 서신(FUL) 송부 기한을 찾아 줘. 각 기한의 일수, 영업일인지 역일인지, 휴일 처리와 기산점을 원문 인용과 함께 정리하고, 문서에 없는 것은 없다고 말해 줘. 다른 회사의 일반 기준을 가정하지 마.";

export const VISIT_REQUESTS: Record<string, (v: { label: string; deadlines: string; actual: string | null }) => string> = {
  prepare: (v) => `${v.label} 준비를 도와줘. 1) 적용되는 모니터링 계획서(MP)·계획서(Protocol)·SOP에서 이번 방문에 확인할 항목을 찾아 근거와 함께 정리하고, 2) 이 기관의 미해결 이슈·조치와 최근 연락 기록(findRecords), 게시된 Q&A(findProjectQa), 기관 노트(findNotes)를 확인해 방문 때 확인하거나 해결할 것과 다가오는 기한을 정리하고, 3) 이전 방문 보고서·후속 서신이 있으면 그 미결 사항을 이어서 확인해 줘. 결과는 방문 체크리스트로 정리하고, 회사 체크리스트 양식이 있으면 문서 초안 작성을 제안해 줘.`,
  post_visit: (v) => `${v.actual ? `${v.label}을(를) 마쳤어(실제 방문일 ${v.actual}).` : `${v.label}의 방문 후 기록을 정리해 줘. 실제 방문일은 아직 기록되지 않았으니 방문이 이루어졌다고 가정하지 말고, 자료로 확인되면 실제 방문일 업데이트를 제안해 줘.`} 연결된 방문 메모·녹음 전사본·자료를 근거로 연락 기록, 이슈·조치·결정의 신규·업데이트, 마일스톤 실제 방문일 업데이트를 제안해 줘. 계획만 있고 실행 근거가 없는 것은 완료로 제안하지 마. 자료가 없으면 무엇이 필요한지 알려 줘.`,
  report: (v) => `${v.label} 방문 보고서(MVR) 초안을 작성해 줘. 회사 MVR 양식과 모니터링 계획서를 찾아 쓰고, 이 방문의 연락 기록·이슈·조치·결정(findRecords), 방문 체크리스트, 이전 보고서를 근거로 해. ${v.deadlines} 초안은 문서 작성 제안으로 진행해 줘.`,
  followup: (v) => `${v.label} 후속 서신(Follow-up Letter) 초안을 작성해 줘. 회사 양식을 쓰고, 방문에서 나온 미해결 이슈와 조치(담당자·기한 포함, findRecords)와 방문 보고서를 근거로 해. ${v.deadlines} 초안은 문서 작성 제안으로 진행해 줘.`
};

/** A conversation for one visit step, linked to the visit; its first request carries the visit's registry facts (no document reads needed for them). */
export async function startVisitConversation(env: Env, org: DurableObjectStub<import("../organization").OrganizationStore>, orgId: string, userId: string, milestoneId: string, purpose: string, request?: string) {
  if (!VISIT_REQUESTS[purpose]) return json({ error: "purpose must be prepare, post_visit, report or followup" }, 400);
  const v = await org.visitContext(userId, milestoneId);
  if (!v.ok || !("sites" in v)) return out(v as never);
  const date = v.actualDate ? `실제 ${v.actualDate}` : v.revisedPlannedDate ? `변경 예정 ${v.revisedPlannedDate} (원계획 ${v.plannedDate})` : `예정 ${v.plannedDate ?? "미정"}`;
  const label = `기관 ${v.sites.join(", ")}의 ${v.visitType ?? ""} 방문 "${v.title}" (${date})`;
  const step: Record<string, string> = { report_draft: "보고서 초안", report_final: "최종 보고서", followup_letter: "후속 서신" };
  // A deadline whose span is not covered by a loaded holiday calendar is provisional and said so; without an actual visit date none is computed.
  const deadlines = v.deadlines.length ? `프로젝트 규칙에 따른 기한: ${v.deadlines.map((d) => `${step[d.step]} ${d.due}${d.coverage === "incomplete" ? `(잠정: ${d.basis.missingYears.join(", ")}년 공휴일 달력 미확인, 확정 기한으로 쓰지 마)` : ""}`).join(", ")}.`
    : !v.rules ? "프로젝트 보고 기한 규칙이 아직 없으니 기한은 문서에서 확인해 줘." : !v.actualDate ? "실제 방문일이 기록되지 않아 보고 기한은 아직 정해지지 않았어." : "";
  // Post-visit: the site's recordings transcribed since the visit (or its plan) are attached as sources.
  let sources: string[] = [];
  if (purpose === "post_visit") {
    const ws = await org.visitWorkspace(userId, milestoneId);
    const since = v.actualDate ?? v.revisedPlannedDate ?? v.plannedDate ?? "0000";
    sources = ws.ok && "recordings" in ws ? (ws.recordings as { transcript: { versionId: string } | null; contactDate: string | null }[])
      .filter((r) => r.transcript && (r.contactDate ?? "9999") >= since).map((r) => r.transcript!.versionId).slice(0, 5) : [];
  }
  const text = `${request?.trim() ? `${request.trim()}\n\n` : ""}${VISIT_REQUESTS[purpose]!({ label, deadlines, actual: v.actualDate })}`;
  const started = await startConversation(env, org, orgId, userId, v.projectId, `${v.title} · ${({ prepare: "준비", post_visit: "방문 후 기록", report: "MVR", followup: "후속 서신" } as Record<string, string>)[purpose]}`.slice(0, 160), sources, text);
  if (!started.ok) return json({ error: started.error }, 409);
  await org.linkVisitConversation(userId, milestoneId, started.conversationId, purpose);
  return json({ conversationId: started.conversationId, sources: sources.length }, 201);
}

/**
 * Contextual document generation (roadmap 2026-12-11): a document started from an operational record, here the Protocol Deviation Report
 * from an issue. The record's registry facts go into the first request (no re-reading needed for them) and the sources the user can still
 * open are connected. Mira looks for the site's own deviation form and the institution's IRB reporting requirements in the project's
 * documents and Company Knowledge, then proposes the draft through document production; the CRA reviews it in the Document Workspace.
 * Nothing is ever submitted to the IRB by Mira.
 */
export const RECORD_DOCUMENTS: Record<string, { kinds: string[]; title: string; request: (facts: string, site: string) => string }> = {
  deviation_report: { kinds: ["issue"], title: "일탈 보고서",
    request: (facts, site) => `아래 이슈로 ${site}에 제출할 프로토콜 일탈 보고서(Protocol Deviation Report) 초안을 준비해 줘.
1) 이 기관의 일탈 보고 양식과 IRB 보고 요건(보고 대상·기한·방법)을 프로젝트 문서와 회사 지식에서 찾아 근거와 함께 알려 줘. 기관 양식이 없으면 회사 양식을, 그것도 없으면 그렇다고 말하고 표준 항목으로 진행해 줘.
2) 계획서(Protocol)의 해당 조항과 방문 창(window) 등 일탈 판단 근거를 찾아 인용하고, 관련 연락 기록·조치(findRecords)로 경위·발견 경로·시정 및 예방 조치를 정리해 줘.
3) 기록과 자료로 확인되지 않은 칸(예: 중대성 판단, PI 서명, 보고일)은 추정하지 말고 '확인 필요'로 남겨 줘. 중대성 판단은 PI·의뢰자 몫이야.
4) 준비가 되면 문서 작성 제안으로 진행해 줘. 초안은 검토용이며 IRB에 제출하지 않아.

이슈 기록(승인됨):
${facts}`
  }
};

/**
 * Starts a conversation at most once per request key (review 2026-12-12 L5), for actions on operational pages that open a document
 * conversation. Without a key every call starts a new one (as before). Errors keep their status; a failed start releases the key for a retry.
 */
export async function startOnce(org: DurableObjectStub<import("../organization").OrganizationStore>, userId: string, requestKey: string | undefined, scope: string,
  start: () => Promise<{ ok: true; conversationId: string } | { ok: false; status?: number; error: string }>, created: (conversationId: string) => Record<string, unknown> = () => ({})) {
  const key = requestKey && /^[A-Za-z0-9_-]{8,80}$/.test(requestKey) ? requestKey : undefined;
  if (requestKey !== undefined && !key) return json({ error: "requestKey must be 8-80 letters, digits, - or _" }, 400);
  if (key) {
    const c = await org.claimStart(userId, key, scope);
    if (!c.ok) return out(c as never);
    if (c.state === "done") return json({ conversationId: c.conversationId, repeated: true }, 200);
    if (c.state === "pending") return json({ error: "this request is still starting; open it from Conversations in a moment", reason: "request_in_progress" }, 409);
  }
  const started = await start();
  if (key) await org.settleStart(userId, key, started.ok ? started.conversationId : null);
  if (!started.ok) return json({ error: started.error }, started.status && started.status >= 400 ? started.status : 502);
  return json({ conversationId: started.conversationId, ...created(started.conversationId) }, 201);
}

export async function startRecordDocument(env: Env, org: DurableObjectStub<import("../organization").OrganizationStore>, orgId: string, userId: string, recordId: string, purpose: string, request?: string, requestKey?: string) {
  const spec = RECORD_DOCUMENTS[purpose];
  if (!spec) return json({ error: `purpose must be one of ${Object.keys(RECORD_DOCUMENTS).join(", ")}` }, 400);
  const r = await org.getRecord(userId, recordId);
  if (!r.ok || !("record" in r)) return out(r as never);
  const rec = r.record as { kind: string; projectId: string; sites: { label: string | null }[]; content: Record<string, unknown>; state: string | null;
    evidence: { versionId: string; available: boolean }[]; links?: { related?: { kind: string; title: string; state: string | null }[] } };
  if (!spec.kinds.includes(rec.kind)) return json({ error: `${purpose} starts from ${spec.kinds.join(" or ")} records` }, 400);
  const c = rec.content, str = (k: string) => (typeof c[k] === "string" && c[k] ? String(c[k]) : null);
  const site = rec.sites.map((x) => x.label).filter(Boolean).join(", ") || "해당 기관";
  const facts = [
    `- 제목: ${str("title") ?? ""}`, `- 분류: ${str("category") ?? "미기재"}, 상태: ${rec.state ?? str("state") ?? ""}`, `- 기관: ${site}`,
    `- 대상자: ${((c.subjects as string[] | undefined) ?? []).join(", ") || "미기재"}`, `- 발생일: ${str("occurredDate") ?? "미기재"}, 인지일: ${str("identifiedDate") ?? "미기재"}`,
    `- 설명: ${str("description") ?? ""}`,
    ...((c.facts as { type: string; text: string; reportedBy?: string | null }[] | undefined) ?? []).map((f) => `- [${f.type}] ${f.text}${f.reportedBy ? ` (${f.reportedBy})` : ""}`),
    ...(rec.links?.related ?? []).map((x) => `- 관련 ${x.kind}: ${x.title}${x.state ? ` (${x.state})` : ""}`)
  ].join("\n").slice(0, 4000);
  const sources = [...new Set(rec.evidence.filter((e) => e.available).map((e) => e.versionId))].slice(0, 6);
  const text = `${request?.trim() ? `${request.trim()}\n\n` : ""}${spec.request(facts, site)}`;
  return startOnce(org, userId, requestKey, `record-document:${recordId}:${purpose}`,
    () => startConversation(env, org, orgId, userId, rec.projectId, `${str("title") ?? "기록"} · ${spec.title}`.slice(0, 160), sources, text), () => ({ sources: sources.length }));
}

/** "Ask Mira" from a Q&A thread: the participant's own new conversation with the question, the thread so far and its readable pinned sources. */
export async function askMiraForQa(env: Env, org: DurableObjectStub<import("../organization").OrganizationStore>, orgId: string, userId: string, threadId: string, request?: string) {
  const t = await org.getQa(userId, threadId);
  if (!t.ok || !("thread" in t)) return out(t as never);
  const sources = [...new Set(t.posts.flatMap((p) => p.evidence.filter((e) => e.available).map((e) => e.versionId)))].slice(0, 6);
  const transcript = t.posts.filter((p) => p.kind !== "confirmation").map((p) => `- ${p.kind} · ${p.onBehalf ?? p.author ?? ""}: ${p.body.slice(0, 600)}`).join("\n").slice(0, 4000);
  const text = `${request?.trim() || "아래 Q&A 질문에 대해 프로젝트 문서와 기록을 근거로 답을 조사해 줘. 근거를 인용하고, 확정할 수 없으면 그렇게 말해 줘."}\n\n질문: ${t.thread.question}\n\n지금까지의 논의:\n${transcript}`;
  const started = await startConversation(env, org, orgId, userId, t.thread.projectId, `Q&A: ${t.thread.title}`.slice(0, 160), sources, text,
    { beforeAsk: (conversationId) => org.noteQaAsk(userId, threadId, conversationId) });
  return started.ok ? json({ conversationId: started.conversationId }, 201) : json({ error: started.error }, started.status && started.status >= 400 ? started.status : 502);
}
