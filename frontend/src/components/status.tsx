// Shared status and feedback components. Every status has a text label and an icon (never color alone); colors are the semantic status
// tokens from globals.css, independent of the brand.
import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, Info, Loader2, Lock, MinusCircle, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { presentError, type Presented, type Tone } from "@/lib/presentation";

export const TONE_CLASS: Record<Tone, string> = {
  neutral: "border-status-neutral-border bg-status-neutral-subtle text-status-neutral",
  info: "border-status-info-border bg-status-info-subtle text-status-info",
  warning: "border-status-warning-border bg-status-warning-subtle text-status-warning",
  danger: "border-status-danger-border bg-status-danger-subtle text-status-danger",
  success: "border-status-success-border bg-status-success-subtle text-status-success"
};
const TONE_ICON: Record<Tone, typeof Info> = { neutral: MinusCircle, info: Info, warning: AlertTriangle, danger: XCircle, success: CheckCircle2 };

export function StatusBadge({ value, icon, className }: { value: Presented; icon?: "spinner" | "lock" | "dashed"; className?: string }) {
  const Icon = icon === "spinner" ? Loader2 : icon === "lock" ? Lock : icon === "dashed" ? CircleDashed : TONE_ICON[value.tone];
  return (
    <span title={value.detail} className={cn("inline-flex items-center gap-1 rounded-sm border px-1.5 py-px text-xs font-medium whitespace-nowrap", TONE_CLASS[value.tone], className)}>
      <Icon aria-hidden className={cn("size-3.5 shrink-0", icon === "spinner" && "animate-spin")} />{value.label}
    </span>
  );
}

/** A message block in one of the status tones (notices, warnings, lock explanations). */
export function Notice({ tone, title, children, className }: { tone: Tone; title?: ReactNode; children?: ReactNode; className?: string }) {
  const Icon = TONE_ICON[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("flex gap-2 rounded-md border px-3 py-2", TONE_CLASS[tone], className)}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 space-y-1 text-foreground">{title ? <p className="font-medium">{title}</p> : null}{children}</div>
    </div>
  );
}

export function TechnicalDetail({ children, summary = "기술 정보" }: { children: ReactNode; summary?: string }) {
  return (
    <details className="group text-xs text-muted-foreground">
      <summary className="cursor-pointer select-none rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">{summary}</summary>
      <div className="mt-1.5 break-all">{children}</div>
    </details>
  );
}

export function ErrorMessage({ error, className }: { error: unknown; className?: string }) {
  const p = presentError(error);
  return (
    <Notice tone={p.tone} className={className}>
      <p>{p.label}</p>
      {p.detail ? <TechnicalDetail summary="서버 응답">{p.detail}</TechnicalDetail> : null}
    </Notice>
  );
}

export const Loading = ({ what = "불러오는 중" }: { what?: string }) => (
  <p className="flex items-center gap-2 text-muted-foreground" aria-live="polite"><Loader2 aria-hidden className="size-4 animate-spin" />{what}…</p>
);

export const EmptyState = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="px-1 py-6 text-muted-foreground"><p className="font-medium text-foreground">{title}</p>{children ? <div className="mt-1">{children}</div> : null}</div>
);
