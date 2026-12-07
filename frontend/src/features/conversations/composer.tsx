// The request composer. Its text is local state: polling, refreshes and errors never erase it; it is cleared only after the server
// accepted the request. Ctrl/⌘+Enter sends; Enter adds a line. `compact` (small screens while execution conditions are being reviewed)
// shows one line until the composer is focused; the text is kept either way.
import { useState, type ReactNode } from "react";
import { ArrowUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Composer({ value, onChange, onSend, busy, disabled, sendBlocked, sendHint, placeholder, footer, autoFocus, compact, label = "Mira에게 요청" }: {
  value: string; onChange: (v: string) => void; onSend: () => void; busy?: boolean; disabled?: boolean; placeholder?: string;
  /** Typing stays possible; only sending waits (for example until a project is chosen). */
  sendBlocked?: boolean;
  /** Why sending waits, shown beside the send button. */
  sendHint?: string;
  footer?: ReactNode; autoFocus?: boolean; compact?: boolean; label?: string
}) {
  const [focused, setFocused] = useState(false);
  const small = !!compact && !focused;
  const canSend = !!value.trim() && !busy && !disabled && !sendBlocked;
  const send = <Button type="submit" size="sm" disabled={!canSend} aria-label="보내기">{busy ? <Loader2 className="animate-spin" /> : <ArrowUp />}보내기</Button>;
  return (
    <form className={cn("rounded-lg border bg-background shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30", disabled && "opacity-70",
      small && "flex items-center gap-2 pr-2")}
      onFocus={() => setFocused(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}
      onSubmit={(e) => { e.preventDefault(); if (canSend) onSend(); }}>
      <label className="sr-only" htmlFor="composer">{label}</label>
      <textarea id="composer" value={value} onChange={(e) => onChange(e.target.value)} rows={small ? 1 : 3} autoFocus={autoFocus} disabled={disabled}
        placeholder={placeholder ?? (small ? "Mira에게 요청" : "무엇을 도와드릴까요? 예: 2차 방문 기록을 바탕으로 후속 조치 서한 초안을 준비해 주세요.")}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (canSend) onSend(); } }}
        className={cn("block w-full bg-transparent px-3 text-(length:--text-document) leading-relaxed outline-none placeholder:text-muted-foreground",
          small ? "h-10 min-w-0 flex-1 resize-none truncate py-2" : "max-h-64 min-h-20 resize-y pt-2.5")} />
      {small ? send : (
        <div className="flex flex-wrap items-center justify-end gap-2 px-2 pb-2">
          <div className="min-w-0 flex-auto">{footer}</div>
          {sendBlocked && sendHint ? <span className="text-xs text-muted-foreground">{sendHint}</span>
            : <span className="hidden text-xs text-muted-foreground sm:inline">Ctrl+Enter로 보내기</span>}
          {send}
        </div>
      )}
    </form>
  );
}
