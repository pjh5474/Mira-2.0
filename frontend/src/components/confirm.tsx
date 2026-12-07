// A confirmation step before an action with consequences (formal decisions, withdrawal, retirement). The dialog states what the action does
// and does not do; the server still decides.
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function Confirm({ trigger, title, description, confirm, onConfirm, disabled, destructive }: {
  trigger: string; title: string; description: string; confirm: string; onConfirm: () => void; disabled?: boolean; destructive?: boolean
}) {
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant={destructive ? "outline" : "default"} disabled={disabled} />}>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <DialogClose render={<Button variant={destructive ? "destructive" : "default"} onClick={onConfirm} />}>{confirm}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
