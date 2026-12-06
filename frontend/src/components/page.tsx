// Page header with breadcrumbs (D1: project context is always visible), and the link to a screen still served by the existing /app.
import type { ReactNode } from "react";
import { Link } from "react-router";
import { ChevronRight, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";

export interface Crumb { label: string; to?: string }

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="현재 위치" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
        {items.map((c, i) => (
          <li key={i} className="flex min-w-0 items-center gap-1">
            {i > 0 ? <ChevronRight aria-hidden className="size-3 shrink-0" /> : null}
            {c.to ? <Link to={c.to} className="truncate rounded-sm hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring outline-none">{c.label}</Link>
              : <span aria-current="page" className="truncate">{c.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function PageHeader({ crumbs, title, meta, actions, className }: { crumbs?: Crumb[]; title: ReactNode; meta?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <header className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b px-6 py-3", className)}>
      <div className="min-w-0 space-y-1">
        {crumbs?.length ? <Breadcrumbs items={crumbs} /> : null}
        <h1 className="truncate text-lg font-semibold leading-tight">{title}</h1>
        {meta ? <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{meta}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/**
 * Screens not yet migrated (Stage C order) stay in the existing /app; navigation opens them there, marked as such. Same origin and the same
 * Access session; the remembered organization is shared.
 */
export const legacyHref = (hashPath: string) => "/app#" + hashPath;
export function LegacyMark() {
  return <ExternalLink aria-label="기존 화면에서 열림" className="ml-auto size-3.5 shrink-0 opacity-60" />;
}
