// The request composer. Its text is local state: polling, refreshes and errors never erase it; it is cleared only after the server
// accepted the request. Ctrl/⌘+Enter sends; Enter adds a line.
import type { ReactNode } from "react";
import { ArrowUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Composer({ value, onChange, onSend, busy, disabled, sendBlocked, placeholder, footer, autoFocus, label = "Mira에게 요청" }: {
  value: string; onChange: (v: string) => void; onSend: () => void; busy?: boolean; disabled?: boolean; placeholder?: string;
  /** Typing stays possible; only sending waits (for example until a project is chosen). */
  sendBlocked?: boolean;
  footer?: ReactNode; autoFocus?: boolean; label?: string
}) {
  const canSend = !!value.trim() && !busy && !disabled && !sendBlocked;
  return (
    <form className={cn("rounded-lg border bg-background shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30", disabled && "opacity-70")}
      onSubmit={(e) => { e.preventDefault(); if (canSend) onSend(); }}>
      <label className="sr-only" htmlFor="composer">{label}</label>
      <textarea id="composer" value={value} onChange={(e) => onChange(e.target.value)} rows={3} autoFocus={autoFocus} disabled={disabled}
        placeholder={placeholder ?? "무엇을 도와드릴까요? 예: 2차 방문 기록을 바탕으로 후속 조치 서한 초안을 준비해 주세요."}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (canSend) onSend(); } }}
        className="block max-h-64 min-h-20 w-full resize-y bg-transparent px-3 pt-2.5 text-(length:--text-document) leading-relaxed outline-none placeholder:text-muted-foreground" />
      <div className="flex items-center gap-2 px-2 pb-2">
        <div className="min-w-0 flex-1">{footer}</div>
        <span className="hidden text-xs text-muted-foreground sm:inline">Ctrl+Enter로 보내기</span>
        <Button type="submit" size="sm" disabled={!canSend} aria-label="보내기">
          {busy ? <Loader2 className="animate-spin" /> : <ArrowUp />}보내기
        </Button>
      </div>
    </form>
  );
}
