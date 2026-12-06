// Shared presentation pieces: a status badge from the one presentation vocabulary, an error message with the server's technical detail
// behind a disclosure, and loading text. Provisional styling (Stage B decides the visual system).
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { presentError, type Presented, type Tone } from "@/lib/presentation";

const TONE: Record<Tone, string> = {
  neutral: "border-border text-muted-foreground",
  info: "border-status-info/40 text-status-info",
  warn: "border-status-warn/50 text-status-warn",
  bad: "border-status-bad/50 text-status-bad",
  ok: "border-status-ok/50 text-status-ok"
};

export function StatusBadge({ value }: { value: Presented }) {
  return <span title={value.detail} className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-xs whitespace-nowrap", TONE[value.tone])}>{value.label}</span>;
}

export function TechnicalDetail({ children, summary = "기술 정보" }: { children: ReactNode; summary?: string }) {
  return (
    <details className="text-xs text-muted-foreground">
      <summary className="cursor-pointer select-none">{summary}</summary>
      <div className="mt-1 break-all">{children}</div>
    </details>
  );
}

export function ErrorMessage({ error }: { error: unknown }) {
  const p = presentError(error);
  return (
    <div role="alert" className="rounded-lg border border-status-bad/40 px-3 py-2 text-sm">
      <p className={p.tone === "warn" ? "text-status-warn" : "text-status-bad"}>{p.label}</p>
      {p.detail ? <TechnicalDetail>{p.detail}</TechnicalDetail> : null}
    </div>
  );
}

export const Loading = ({ what = "불러오는 중" }: { what?: string }) => <p className="text-sm text-muted-foreground" aria-live="polite">{what}…</p>;
