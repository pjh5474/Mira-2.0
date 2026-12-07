// A confirmation step before an action with consequences (formal decisions, withdrawal, retirement, membership and access changes). The
// dialog names the target and states what the action does and does not do; the server still decides.
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function Confirm({ trigger, title, description, details, confirm, onConfirm, disabled, destructive, variant, label }: {
  trigger: ReactNode; title: string; description: string; details?: ReactNode; confirm: string; onConfirm: () => void; disabled?: boolean; destructive?: boolean;
  /** Trigger style; defaults to outline for destructive actions and the primary style otherwise. */
  variant?: "default" | "outline" | "ghost" | "secondary";
  /** Accessible name of the trigger when its visible text does not name the target. */
  label?: string;
}) {
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant={variant ?? (destructive ? "outline" : "default")} disabled={disabled} aria-label={label} />}>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
        {details ? <div className="space-y-2 text-sm">{details}</div> : null}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <DialogClose render={<Button variant={destructive ? "destructive" : "default"} onClick={onConfirm} />}>{confirm}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The target and the intended change, as one block inside a confirmation or a form dialog. */
export function ChangeSummary({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1 rounded-md border bg-muted/40 px-3 py-2 text-sm">
      {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}
    </dl>
  );
}
