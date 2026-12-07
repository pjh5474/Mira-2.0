// Stage A: the shadcn/ui (Base UI) components most likely to conflict with the page's strict CSP: Dialog (portal, focus trap, scroll lock),
// Select (positioning, inline style element), Popover and Tooltip (floating positioning). Also a sample of untrusted text rendered safely.
// scripts/app-browser-check.mjs opens this page under the Worker's real CSP and fails on any violation.
import { useState } from "react";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const ROLES = [{ value: "cra", label: "CRA" }, { value: "pm", label: "PM" }, { value: "reviewer", label: "Reviewer/QA" }];
// What a model reply or document could contain: it must appear as literal text, never as markup or script.
const UNTRUSTED = `<img src=x onerror="alert(1)"> <script>alert(2)</script> **굵게?** [링크](javascript:alert(3))`;

export function ComponentCheck() {
  const [role, setRole] = useState<string | null>("cra");
  const [confirmed, setConfirmed] = useState(0);
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-xl font-semibold">구성 요소·CSP 점검</h1>
      <section className="flex flex-wrap items-center gap-3">
        <Dialog>
          <DialogTrigger render={<Button variant="destructive" />}>프로젝트에서 제외…</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>프로젝트에서 제외할까요?</DialogTitle>
              <DialogDescription>확인 대화상자 점검용입니다. 서버에는 아무것도 보내지 않습니다.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
              <DialogClose render={<Button variant="destructive" onClick={() => setConfirmed((n) => n + 1)} />}>제외</DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <span data-testid="confirmed" className="text-sm text-muted-foreground">확인 {confirmed}회</span>
      </section>
      <section className="flex flex-wrap items-center gap-3">
        <Select value={role} onValueChange={(v) => setRole(v as string | null)} items={ROLES}>
          <SelectTrigger aria-label="역할" className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>{ROLES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
        </Select>
        <span data-testid="role" className="text-sm text-muted-foreground">선택: {role}</span>
      </section>
      <section className="flex flex-wrap items-center gap-3">
        <Popover>
          <PopoverTrigger render={<Button variant="outline" />}>실행 조건 세부 정보</PopoverTrigger>
          <PopoverContent className="text-sm">지시문 버전 2026-12-04.2 · 조건 f6efaa55f15a (점검용 예시)</PopoverContent>
        </Popover>
        <Tooltip>
          <TooltipTrigger render={<Button variant="ghost" size="icon" aria-label="도움말" />}><Info /></TooltipTrigger>
          <TooltipContent>승인은 이 정확한 버전에만 적용됩니다.</TooltipContent>
        </Tooltip>
      </section>
      <section>
        <h2 className="mb-1 text-sm font-medium text-muted-foreground">신뢰할 수 없는 텍스트 표시</h2>
        <p data-testid="untrusted" className="rounded-md border p-2 text-sm whitespace-pre-wrap">{UNTRUSTED}</p>
      </section>
    </div>
  );
}
