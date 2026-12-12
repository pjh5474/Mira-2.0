import { outcomeOf } from "../../runtime/lifecycle";
import { checkInputLimits, checkRevisionLineage, checkUploadRevisionBase, authorizationSummary, reviewKindOf, selectionDocument, unknownIds, type ResolvedDecisions } from "../findings";
import type { RevisionInputs } from "../ledger-core";
import type { CaseRun } from "../case";
import { digest } from "../../utilities/timeline/think-workbook";
import { revisionOutputPlan } from "../output-binding";
import { WRITER_INPUT_BYTES, WRITER_INPUT_FILES } from "../document-production";
import { json, MAX_TEXT, agent } from "../http";
import { priorDraftSizes, priorDraftInputs, productAdmission, startRun } from "../run-start";
import { UPLOADED_NO_TASK, REVISION_RULES, extraEvidence, stagedSourceRole, approvedScope, prepareDecisions, readFindings, PRODUCT_REVISION_RULES } from "../review-support";
import { revisionSkillLine } from "../../tasks/clinical-documents";
import type { StudioRoute } from "./context";

export async function productRevisionRoutes({ req, env, internal, caseId, sub, subId, m, L, c, limits }: StudioRoute): Promise<Response | undefined> {
  // ---- Product revision (Document Workspace): any version of a working document (a run's output or the conversation's uploaded case file),
  // with Judge findings the owner accepted and/or the owner's own instructions, and optional added sources. Product requests only; the run id
  // comes from the Product route, which recorded the document version this run concerns before this dispatch.
  if (m === "POST" && sub === "product-revise" && !subId) {
    if (internal?.productCase !== caseId) return json({ error: "not found" }, 404);
    const body = (await req.json().catch(() => null)) as { runId?: unknown; base?: { runId?: unknown; file?: unknown; name?: unknown; sha256?: unknown }; judgeRunId?: unknown; findingsSha256?: unknown;
      decisions?: unknown; instructions?: unknown; addSources?: unknown; confirmPaid?: boolean; contractSha256?: unknown } | null;
    if (typeof body?.runId !== "string" || !/^rev-[0-9a-f-]{36}$/.test(body.runId)) return json({ error: "invalid run id" }, 400);
    const ownerInstructions = typeof body.instructions === "string" ? body.instructions.trim() : "";
    if (ownerInstructions.length > MAX_TEXT) return json({ error: `instructions are limited to ${MAX_TEXT} characters` }, 400);
    const usesDecisions = body.decisions !== undefined && !(Array.isArray(body.decisions) && body.decisions.length === 0);
    if (!usesDecisions && !ownerInstructions) return json({ error: "select Judge findings to apply or write revision instructions" }, 400);
    // The base: the exact saved artifact of a succeeded document run of this case, or the conversation's uploaded case file.
    const b = body.base ?? {};
    let baseName: string, baseSha: string, baseKey: string, baseSize: number, baseRun: CaseRun | undefined;
    if (typeof b.runId === "string") {
      baseRun = c.runs.find((r) => r.runId === b.runId && (r.role === "writer" || r.role === "revision"));
      const rec = baseRun ? await agent(env, baseRun.runId).status() : null;
      if (!baseRun || !rec || !rec.artifactsAvailable || outcomeOf(rec) !== "succeeded") return json({ error: "the base version's run did not finish successfully in this conversation" }, 409);
      const art = rec.artifacts.find((a) => a.kind === "deliverable" && a.name === b.name && a.sha256 === b.sha256);
      if (!art) return json({ error: "the base version is not a saved output of that run with that digest" }, 409);
      baseName = art.name; baseSha = art.sha256; baseKey = art.r2Key; baseSize = art.size;
    } else if (typeof b.file === "string") {
      const f = c.files.find((x) => x.name === b.file && x.sha256 === b.sha256);
      if (!f) return json({ error: "the base document is not connected to this conversation with that digest" }, 409);
      baseName = f.name; baseSha = f.sha256; baseKey = f.key; baseSize = f.size;
    } else return json({ error: "choose the base version" }, 400);
    // Optional Judge decisions: only from a succeeded Judge review of exactly this base version.
    let judgePart: { binding: { judgeRunId: string; findingsSha256: string; mode: "uploaded" | "run"; base: { name: string; sha256: string }[] }; value: ResolvedDecisions } | null = null;
    if (usesDecisions) {
      const judge = c.runs.find((r) => r.runId === body.judgeRunId && r.role === "judge");
      if (!judge || typeof body.findingsSha256 !== "string") return json({ error: "decisions need the Judge run and the digest of its findings" }, 400);
      const reviewed = baseRun ? judge.parentRunId === baseRun.runId : judge.reviewInputs?.mode === "uploaded" && judge.reviewInputs.targets.some((t) => t.name === baseName && t.sha256 === baseSha);
      if (!reviewed) return json({ error: "this Judge review concerns a different version; findings apply only to the version they reviewed" }, 409);
      const judgeRec = await agent(env, judge.runId).status();
      if (!judgeRec?.artifactsAvailable || outcomeOf(judgeRec) !== "succeeded") return json({ error: "the Judge run did not finish successfully" }, 409);
      const prepared = await prepareDecisions(env, judge.runId, judgeRec, body.findingsSha256, body.decisions, [baseName, `artifact__${baseName}`]);
      if (!prepared.ok) return json({ error: prepared.error, ...(prepared.ids ? { ids: prepared.ids } : {}), ...(prepared.detail ? { detail: prepared.detail } : {}) }, prepared.status);
      judgePart = { binding: { judgeRunId: judge.runId, findingsSha256: prepared.findingsSha256, mode: baseRun ? "run" : "uploaded", base: [{ name: baseName, sha256: baseSha }] }, value: prepared.value };
    }
    // Sources: the base run's recorded sources (pinned), or every other connected source for an uploaded base; plus sources the owner adds now.
    const recorded = baseRun?.revisionInputs?.sources?.map((x) => x.name) ?? (baseRun ? (baseRun.inputNames ?? []) : c.files.map((f) => f.name));
    const excluded = new Set(Array.isArray((body as { excludeSources?: unknown }).excludeSources) ? ((body as { excludeSources: unknown[] }).excludeSources).map(String) : []);
    const names = recorded.filter((n) => n !== baseName && c.files.some((f) => f.name === n) && !excluded.has(n));
    const added = (Array.isArray(body.addSources) ? (body.addSources as unknown[]).map(String) : []).filter((n) => !excluded.has(n) && n !== baseName);
    const unknownAdded = added.filter((n) => !c.files.some((f) => f.name === n) || n === baseName);
    if (unknownAdded.length) return json({ error: "added sources must be documents connected to this conversation", files: unknownAdded.slice(0, 10) }, 400);
    const staged = [...new Set([...names, ...added])].map((n) => c.files.find((f) => f.name === n)!);
    const requestDoc = { schema: "mira.revision-request/1", base: { name: baseName, sha256: baseSha, ...(baseRun ? { runId: baseRun.runId } : { origin: "uploaded" }) },
      ...(judgePart ? { judge: judgePart.binding, approvedChanges: judgePart.value.approvedChanges, acceptedWithoutModification: judgePart.value.acceptedWithoutModification,
        rejectedFindingIds: judgePart.value.rejectedFindingIds, deferredFindingIds: judgePart.value.deferredFindingIds, undecidedFindingIds: judgePart.value.undecidedFindingIds }
        : { judge: null, approvedChanges: [] }),
      ownerInstructions: ownerInstructions || null, addedSources: added,
      ...(typeof (body as { template?: unknown }).template === "string" && staged.some((f) => f.name === (body as { template: string }).template && f.role === "template")
        ? { templateSelectedByOwner: (body as { template: string }).template } : {}) };
    const reqBytes = new TextEncoder().encode(JSON.stringify(requestDoc, null, 1));
    const limit = checkInputLimits([...staged.map((f) => ({ name: f.name, size: f.size })), { name: baseName, size: baseSize }, { name: "revision-request.json", size: reqBytes.byteLength }],
      { maxFiles: WRITER_INPUT_FILES, maxBytes: WRITER_INPUT_BYTES });
    if (!limit.ok) return json({ error: limit.error }, limit.status);
    const plan = revisionOutputPlan(baseRun?.audit?.outputs, staged.map((f) => ({ name: f.name, sha256: f.sha256, role: stagedSourceRole(f.role, added.includes(f.name) && f.role !== "template") })), [baseName]);
    if (!plan.ok) return json({ error: plan.error, ...(plan.names ? { files: plan.names } : {}) }, plan.status);
    const reqSha = await digest(reqBytes.buffer as ArrayBuffer);
    const admission = await productAdmission(env, internal, c, limits, "revision", { base: requestDoc.base, requestSha256: reqSha,
      sources: staged.map((f) => ({ name: f.name, sha256: f.sha256 })) }, body.contractSha256);
    if (!admission || "response" in admission) return admission ? admission.response : json({ error: "not found" }, 404);
    const reqKey = `studio/${caseId}/work/requests/${crypto.randomUUID()}/revision-request.json`;
    await env.MIRA_FILES.put(reqKey, reqBytes);
    const previousName = staged.some((f) => f.name === baseName) ? `previous__${baseName}` : baseName;
    const inputs = [
      ...staged.map((f) => ({ name: f.name, key: f.key, expectedSha256: f.sha256, role: stagedSourceRole(f.role, added.includes(f.name) && f.role !== "template") })),
      { name: previousName, key: baseKey, expectedSha256: baseSha, role: "previous version" },
      { name: "revision-request.json", key: reqKey, expectedSha256: reqSha, role: "owner revision request (accepted findings and instructions)" }
    ];
    const instructions = [
      ...(baseRun ? ["The original task instructions given to the writer, verbatim:", "", baseRun.instructions ?? "(not recorded)", ""] : ["This document was uploaded by the owner. Its author is not stated.", ""]),
      ...(ownerInstructions ? ["The owner's revision instructions, verbatim (also in revision-request.json):", "", ownerInstructions, ""] : []),
      ...(baseRun?.documentSkill ? [revisionSkillLine(baseRun.documentSkill), ""] : []),
      ...PRODUCT_REVISION_RULES].join("\n");
    const revisionInputs: RevisionInputs = { mode: baseRun ? "run" : "uploaded", schema: judgePart ? "decisions" : "request", judgeRunId: judgePart?.binding.judgeRunId ?? "", findingsSha256: judgePart?.binding.findingsSha256 ?? "",
      base: [{ name: previousName, sha256: baseSha, key: baseKey, origin: baseRun ? "run_artifact" : "case_file", ...(baseRun ? { runId: baseRun.runId } : {}) }],
      sources: staged.map((f) => ({ name: f.name, sha256: f.sha256, role: f.role })), decisions: { key: reqKey, sha256: reqSha },
      approved: judgePart ? approvedScope(judgePart.value) : [] };
    return startRun(env, L, c, limits, { role: "revision", task: "document-revision", instructions, inputs, label: `revision ${body.runId.slice(4, 12)} of ${baseName}`,
      ...(baseRun ? { parentRunId: baseRun.runId } : judgePart ? { parentRunId: judgePart.binding.judgeRunId } : {}), confirmPaid: body.confirmPaid === true,
      inputNames: inputs.map((i) => i.name), originalInstructions: baseRun?.instructions ?? UPLOADED_NO_TASK, revisionInputs, outputPlan: plan.plan, runId: body.runId,
      ...(baseRun?.documentSkill ? { documentSkill: baseRun.documentSkill } : {}), ...admission.args });
  }
  return undefined;
}

export async function revisionRoutes({ req, env, caseId, sub, m, L, c, limits }: StudioRoute): Promise<Response | undefined> {
  // ---- start a revision --------------------------------------------------------------------------------------
  // Two bases: a Writer or revision run reviewed by a Judge run (run lineage), or the single case file an uploaded-document review examined
  // (S2; the Judge run is the lineage anchor). Two selection forms: per-finding owner decisions (S2, schema 2) or the legacy applyIds/rejectIds.
  if (m === "POST" && sub === "revise") {
    const body = (await req.json().catch(() => null)) as { baseRunId?: string; judgeRunId?: string; findingsSha256?: unknown; decisions?: unknown; applyIds?: string[]; rejectIds?: string[]; notes?: string; evidence?: unknown; confirmPaid?: boolean; confirmedAuthorizationSha256?: unknown } | null;
    const confirmedAuthorizationSha256 = typeof body?.confirmedAuthorizationSha256 === "string" ? body.confirmedAuthorizationSha256 : undefined;
    const usesDecisions = body?.decisions !== undefined;
    if (usesDecisions && (body?.applyIds !== undefined || body?.rejectIds !== undefined || body?.notes !== undefined)) {
      return json({ error: "use per-finding decisions (each with its own instruction) or the legacy applyIds/rejectIds and notes, not both" }, 400);
    }
    if (usesDecisions && (typeof body?.findingsSha256 !== "string" || !body.findingsSha256 || body.findingsSha256.length > 128)) {
      return json({ error: "findingsSha256 (the digest of the reviewed findings.json) is required with decisions" }, 400);
    }
    const judgeEntry = c.runs.find((r) => r.runId === body?.judgeRunId);
    if (judgeEntry?.role === "judge" && judgeEntry.reviewInputs?.mode === "uploaded") {
      if (body?.baseRunId !== undefined) return json({ error: "this Judge run reviewed uploaded documents, which have no base run: omit baseRunId" }, 409);
      if (!usesDecisions) return json({ error: "revising an uploaded-document review needs per-finding decisions" }, 400);
      const judgeRec = await agent(env, judgeEntry.runId).status();
      if (!judgeRec?.artifactsAvailable || outcomeOf(judgeRec) !== "succeeded") return json({ error: "the Judge run did not finish successfully" }, 409);
      const baseCheck = checkUploadRevisionBase(judgeEntry.reviewInputs, c.files);
      if (!baseCheck.ok) return json({ error: baseCheck.error, ...(baseCheck.ids ? { files: baseCheck.ids } : {}) }, baseCheck.status);
      const prepared = await prepareDecisions(env, judgeEntry.runId, judgeRec, body!.findingsSha256 as string, body!.decisions, [baseCheck.target.name]);
      if (!prepared.ok) return json({ error: prepared.error, ...(prepared.ids ? { ids: prepared.ids } : {}), ...(prepared.detail ? { detail: prepared.detail } : {}) }, prepared.status);
      const target = c.files.find((f) => f.name === baseCheck.target.name)!;
      const srcFiles = judgeEntry.reviewInputs.sources.map((x) => c.files.find((f) => f.name === x.name)!);
      const ev = extraEvidence(c, body!.evidence, [target.name, ...srcFiles.map((f) => f.name)]);
      if (!ev.ok) return json({ error: ev.error, ...(ev.names ? { files: ev.names } : {}) }, 400);
      const binding = { judgeRunId: judgeEntry.runId, findingsSha256: prepared.findingsSha256, mode: "uploaded" as const, base: [{ name: target.name, sha256: target.sha256 }] };
      const selBytes = new TextEncoder().encode(JSON.stringify(selectionDocument(binding, prepared.value), null, 1));
      const staged = [...srcFiles, ...ev.files];
      const limit = checkInputLimits([...staged, target].map((f) => ({ name: f.name, size: f.size })).concat([{ name: "selected-findings.json", size: selBytes.byteLength }]),
        { maxFiles: WRITER_INPUT_FILES, maxBytes: WRITER_INPUT_BYTES });
      if (!limit.ok) return json({ error: limit.error }, limit.status);
      // F7: the uploaded original has no recorded binding; the template is resolved from the pinned staged templates (labelled, not
      // historical). An ambiguous association is refused here, before the decisions record is stored or anything reserved.
      const uploadPlan = revisionOutputPlan(undefined, staged.map((f) => ({ name: f.name, sha256: f.sha256, role: stagedSourceRole(f.role, ev.files.includes(f)) })), [target.name]);
      if (!uploadPlan.ok) return json({ error: uploadPlan.error, ...(uploadPlan.names ? { files: uploadPlan.names } : {}) }, uploadPlan.status);
      const selKey = `studio/${caseId}/work/requests/${crypto.randomUUID()}/selected-findings.json`;
      const selSha = await digest(selBytes.buffer);
      await env.MIRA_FILES.put(selKey, selBytes);
      const inputs = [
        ...staged.map((f) => ({ name: f.name, key: f.key, expectedSha256: f.sha256, role: stagedSourceRole(f.role, ev.files.includes(f)) })),
        { name: target.name, key: target.key, expectedSha256: target.sha256, role: "previous version" },
        { name: "selected-findings.json", key: selKey, expectedSha256: selSha, role: "owner-selected findings to apply" }
      ];
      const scope = judgeEntry.reviewInputs.scope;
      const instructions = ["This document was uploaded by the owner and reviewed by an independent Judge review. Its author is not stated.", "",
        "Review request (scope) given to the Judge, verbatim:", "", scope || "(no specific scope was given)", "",
        ...REVISION_RULES].join("\n");
      const revisionInputs: RevisionInputs = { mode: "uploaded", schema: "decisions", judgeRunId: judgeEntry.runId, findingsSha256: prepared.findingsSha256,
        base: [{ name: target.name, sha256: target.sha256, key: target.key, origin: "case_file" }],
        sources: staged.map((f) => ({ name: f.name, sha256: f.sha256, role: f.role })), decisions: { key: selKey, sha256: selSha }, approved: approvedScope(prepared.value) };
      return startRun(env, L, c, limits, { role: "revision", task: "document-revision", instructions, inputs, label: `revision of upload review ${judgeEntry.runId.slice(6, 18)}`,
        parentRunId: judgeEntry.runId, confirmPaid: body?.confirmPaid === true, inputNames: inputs.map((i) => i.name), revisionInputs, originalInstructions: UPLOADED_NO_TASK,
        authorization: { sha256: selSha, summary: authorizationSummary(prepared.value, { judgeRunId: judgeEntry.runId, review: reviewKindOf(judgeEntry.reviewInputs),
          base: binding.base, baseOrigin: { kind: "case_file" } }) }, confirmedAuthorizationSha256, outputPlan: uploadPlan.plan });
    }
    const base = c.runs.find((r) => r.runId === body?.baseRunId);
    const judge = judgeEntry;
    if (!base || !judge) return json({ error: "unknown base or judge run in this case" }, 404);
    if (base.role === "utility" || base.role === "think" || judge.role !== "judge") return json({ error: "the base must be a document run and the findings run a Judge run" }, 409);
    const baseRec = await agent(env, base.runId).status();
    const judgeRec = await agent(env, judge.runId).status();
    // The server, not the Studio page, decides that this Judge run reviewed exactly this base, and that both finished successfully.
    const lineage = checkRevisionLineage(c.runs.map((r) => ({ runId: r.runId, role: r.role, ...(r.parentRunId ? { parentRunId: r.parentRunId } : {}) })),
      baseRec ? { runId: base.runId, outcome: outcomeOf(baseRec), artifactsAvailable: baseRec.artifactsAvailable } : null,
      judgeRec ? { runId: judge.runId, outcome: outcomeOf(judgeRec), artifactsAvailable: judgeRec.artifactsAvailable } : null);
    if (!lineage.ok) return json({ error: lineage.error }, lineage.status);
    if (!baseRec || !judgeRec) return json({ error: "the base run has no record" }, 409);
    // CR-2: a revision run's revision-notes.md is the reviser's execution record (claims), never a previous version of the document.
    const baseDeliverables = baseRec.artifacts.filter((a) => a.kind === "deliverable" && !(base.role === "revision" && a.name.toLowerCase() === "revision-notes.md"));
    if (baseDeliverables.length === 0) return json({ error: "the base run has no document to revise" }, 409);
    // CR-1: when the base is a revision with a recorded lineage, its sources are exactly the recorded, pinned sources, never its other inputs
    // (an earlier version of the document is not a source). A recorded source that is missing or changed is refused, never substituted.
    const recordedSources = base.revisionInputs?.sources;
    if (recordedSources) {
      const stale = recordedSources.filter((x) => !c.files.some((f) => f.name === x.name && f.sha256 === x.sha256)).map((x) => x.name);
      if (stale.length) return json({ error: "a recorded source of the base revision is no longer in the case with the recorded digest", files: stale.slice(0, 10) }, 409);
    }
    let selBytes: Uint8Array;
    let schema: RevisionInputs["schema"];
    let approved: RevisionInputs["approved"];
    let findingsSha256: string;
    let summary: unknown;
    if (usesDecisions) {
      const prepared = await prepareDecisions(env, judge.runId, judgeRec, body!.findingsSha256 as string, body!.decisions, baseDeliverables.map((a) => a.name));
      if (!prepared.ok) return json({ error: prepared.error, ...(prepared.ids ? { ids: prepared.ids } : {}), ...(prepared.detail ? { detail: prepared.detail } : {}) }, prepared.status);
      const binding = { judgeRunId: judge.runId, findingsSha256: prepared.findingsSha256, mode: "run" as const, base: baseDeliverables.map((a) => ({ name: a.name, sha256: a.sha256 })) };
      selBytes = new TextEncoder().encode(JSON.stringify(selectionDocument(binding, prepared.value), null, 1));
      schema = "decisions"; approved = approvedScope(prepared.value); findingsSha256 = prepared.findingsSha256;
      summary = authorizationSummary(prepared.value, { judgeRunId: judge.runId, review: reviewKindOf(judge.reviewInputs), base: binding.base,
        baseOrigin: { kind: "run_output", runId: base.runId, role: base.role } });
    } else {
      const fr = await readFindings(env, judge.runId);
      if (!fr?.ok) return json({ error: "the judge findings are missing or invalid", detail: fr && !fr.ok ? fr.errors : ["findings.json not readable"] }, 409);
      const findings = fr.findings;
      const applyList = (body?.applyIds ?? []).map(String), rejectList = (body?.rejectIds ?? []).map(String);
      const unknown = unknownIds([...applyList, ...rejectList], findings);
      if (unknown.length) return json({ error: "unknown finding ids (Judge findings are JF-nn)", ids: unknown.slice(0, 10) }, 400);
      if (applyList.some((x) => rejectList.includes(x))) return json({ error: "a finding cannot be both applied and rejected" }, 400);
      const apply = new Set(applyList), reject = new Set(rejectList);
      // Legacy selection (schema 1): evidence_correction and owner-selected format_defect are applied (when the sources support them); everything else stays open for a person.
      const selected = findings.filter((f) => apply.has(f.id)).map((f) => ({ ...f, applyMode: f.category === "evidence_correction" || f.category === "format_defect" ? "apply_if_source_supports" : "keep_open_for_human_confirmation" }));
      if (selected.length === 0) return json({ error: "select at least one finding" }, 400);
      const notes = String(body?.notes ?? "").slice(0, MAX_TEXT);
      selBytes = new TextEncoder().encode(JSON.stringify({ selectedFindings: selected, ownerRejectedFindingIds: [...reject], ownerNotes: notes }, null, 1));
      schema = "legacy"; approved = selected.map((f) => ({ id: f.id, locations: "finding" as const }));
      summary = { legacy: true, binding: { judgeRunId: judge.runId, review: reviewKindOf(judge.reviewInputs), base: baseDeliverables.map((a) => ({ name: a.name, sha256: a.sha256 })),
        baseOrigin: { kind: "run_output", runId: base.runId, role: base.role } }, applied: selected.map((f) => f.id), rejected: [...reject], notes };
      findingsSha256 = judgeRec.artifacts.find((a) => a.name === "findings.json" && a.kind === "deliverable")?.sha256 ?? "";
    }
    const sourceNames = recordedSources ? recordedSources.map((x) => x.name) : (base.inputNames ?? []).filter((n) => c.files.some((f) => f.name === n));
    const evidence = Array.isArray(body?.evidence) ? (body!.evidence as unknown[]).map(String).filter((n) => c.files.some((f) => f.name === n && f.role === "evidence")) : [];
    const prior = priorDraftInputs(c, base, "earlier draft revised by the base run (reference only)");
    // The assembled input set must fit one run before anything is stored or reserved (the DocumentAgent re-checks at staging).
    const limit = checkInputLimits([...[...new Set([...sourceNames, ...evidence])].map((n) => ({ name: n, size: c.files.find((f) => f.name === n)!.size })),
      ...await priorDraftSizes(env, c, base), ...baseDeliverables.map((a) => ({ name: a.name, size: a.size })),
      { name: "selected-findings.json", size: selBytes.byteLength }], { maxFiles: WRITER_INPUT_FILES, maxBytes: WRITER_INPUT_BYTES });
    if (!limit.ok) return json({ error: limit.error }, limit.status);
    // F7: inherit the base run's recorded exact binding (re-checked against the pinned template staged now), or resolve from the staged
    // templates without claiming history. Stale or ambiguous associations are refused before the decisions record is stored.
    const revisionTemplates = [...new Set([...sourceNames, ...evidence])].map((n) => c.files.find((f) => f.name === n)!)
      .map((f) => ({ name: f.name, sha256: f.sha256, role: f.role === "template" ? "template (blank institutional form)" : f.role }));
    const runPlan = revisionOutputPlan(base.audit?.outputs, revisionTemplates, baseDeliverables.map((a) => a.name));
    if (!runPlan.ok) return json({ error: runPlan.error, ...(runPlan.names ? { files: runPlan.names } : {}) }, runPlan.status);
    const selKey = `studio/${caseId}/work/requests/${crypto.randomUUID()}/selected-findings.json`;
    const selSha = await digest(selBytes.buffer as ArrayBuffer);
    await env.MIRA_FILES.put(selKey, selBytes);
    const taken = new Set([...sourceNames, ...evidence, ...prior.map((input) => input.name)]);
    const stagedSources = [...new Set([...sourceNames, ...evidence])].map((n) => c.files.find((x) => x.name === n)!);
    const previous = baseDeliverables.map((a) => ({ name: taken.has(a.name) ? `previous__${a.name}` : a.name, key: a.r2Key, expectedSha256: a.sha256, role: "previous version" }));
    const inputs = [
      // recorded sources keep their source role; only evidence the owner adds to this request is labelled as additional evidence
      ...stagedSources.map((f) => ({ name: f.name, key: f.key, expectedSha256: f.sha256, role: recordedSources && sourceNames.includes(f.name) ? stagedSourceRole(f.role, false)
        : f.role === "template" ? "template (blank institutional form)" : f.role === "evidence" ? "additional evidence from the owner" : "source document" })),
      ...prior,
      ...previous,
      { name: "selected-findings.json", key: selKey, expectedSha256: selSha, role: "owner-selected findings to apply" }
    ];
    const instructions = ["The original task instructions given to the writer, verbatim:", "", base.instructions ?? "(not recorded)", "",
      ...(base.documentSkill ? [revisionSkillLine(base.documentSkill), ""] : []),
      ...(schema === "decisions" ? REVISION_RULES : ["Revise the files listed as \"previous version\" following the document-revision Skill, applying only the findings in selected-findings.json.", "",
        "Finding ids in selected-findings.json (JF-nn) are Judge finding ids. They are unrelated to the F-nn ids used in the CRA follow-up list of the documents."])].join("\n");
    const revisionInputs: RevisionInputs = { mode: "run", schema, judgeRunId: judge.runId, findingsSha256,
      base: previous.map((p, i) => ({ name: p.name, sha256: baseDeliverables[i].sha256, key: baseDeliverables[i].r2Key, origin: "run_artifact" as const, runId: base.runId })),
      sources: stagedSources.map((f) => ({ name: f.name, sha256: f.sha256, role: f.role })), decisions: { key: selKey, sha256: selSha }, approved };
    return startRun(env, L, c, limits, { role: "revision", task: "document-revision", instructions, inputs, label: `revision of ${base.runId.slice(0, 8)}`, parentRunId: base.runId, confirmPaid: body?.confirmPaid === true, inputNames: inputs.map((i) => i.name), originalInstructions: base.instructions, revisionInputs, authorization: { sha256: selSha, summary }, confirmedAuthorizationSha256, outputPlan: runPlan.plan,
      ...(base.documentSkill ? { documentSkill: base.documentSkill } : {}) });
  }
  return undefined;
}
