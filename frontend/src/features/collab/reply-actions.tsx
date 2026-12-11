// Actions on one Mira reply in a conversation: ask project members to review it (a Q&A thread with a server-built snapshot of this reply and
// its pinned evidence; nothing else of the private conversation is shared), or keep it as a note.
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { NotebookPen, UserCheck } from "lucide-react";
import { api, orgPath } from "@/lib/api";
import { useOrg } from "@/app/org";
import { ErrorMessage } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useProjectOverview } from "@/features/documents/data";
import { useMutation } from "@tanstack/react-query";
import { useCollab } from "./data";

export function ReplyActions({ conversationId, runId, request, reply }: { conversationId: string; runId: string; request?: string; reply: string }) {
  const { projectId = "" } = useParams();
  const { orgId } = useOrg();
  const navigate = useNavigate();
  const ov = useProjectOverview(projectId);
  const team = (ov.data?.team ?? []) as { user_id: string; name: string | null; email: string; role: string }[];
  const [open, setOpen] = useState(false), [to, setTo] = useState<string[]>([]), [instructions, setInstructions] = useState(""), [question, setQuestion] = useState(request ?? ""), [answer, setAnswer] = useState(reply);
  const share = useMutation({
    mutationFn: () => api<{ threadId: string }>(orgPath(orgId, `conversations/${encodeURIComponent(conversationId)}/turns/${encodeURIComponent(runId)}/qa`), { method: "POST",
      json: { recipients: to, instructions, question, ...(answer.trim() !== reply.trim() ? { answer } : {}) } }),
    onSuccess: (r) => { setOpen(false); navigate(`/p/${projectId}/qa?thread=${r.threadId}`); }
  });
  const note = useCollab();
  if (!projectId) return null;
  return (
    <div className="flex flex-wrap gap-1">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger render={<Button size="xs" variant="ghost" />}><UserCheck />검토 요청</DialogTrigger>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader><DialogTitle>Mira 답변 검토 요청</DialogTitle>
            <DialogDescription>질문과 이 답변, 답변이 인용한 근거 버전만 공유됩니다. 이 대화의 나머지 내용과 첨부는 공유되지 않습니다. 받는 사람이 근거 문서를 열 수 없으면 보낼 수 없습니다.</DialogDescription></DialogHeader>
          <div className="space-y-2 text-sm">
            <Textarea rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} aria-label="질문" />
            <Textarea rows={6} value={answer} onChange={(e) => setAnswer(e.target.value)} aria-label="공유할 답변" />
            <Textarea rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="검토 요청 내용 (선택)" aria-label="검토 요청" />
            <div className="flex max-h-32 flex-wrap gap-x-3 gap-y-1 overflow-auto text-xs">
              {team.map((m) => <label key={m.user_id} className="flex items-center gap-1"><input type="checkbox" checked={to.includes(m.user_id)} onChange={(e) => setTo(e.target.checked ? [...to, m.user_id] : to.filter((x) => x !== m.user_id))} />{m.name ?? m.email} <span className="text-muted-foreground">{m.role}</span></label>)}
            </div>
            {share.isError ? <ErrorMessage error={share.error} /> : null}
          </div>
          <DialogFooter><DialogClose render={<Button variant="outline" />}>취소</DialogClose><Button disabled={!to.length || share.isPending} onClick={() => share.mutate()}>보내기</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Button size="xs" variant="ghost" disabled={note.isPending || note.isSuccess} onClick={() => note.mutate({ path: "notes", json: { projectId, scope: "personal", body: reply } })}>
        <NotebookPen />{note.isSuccess ? "노트에 저장됨" : "노트로 저장"}</Button>
      {note.isError ? <ErrorMessage error={note.error} /> : null}
    </div>
  );
}
