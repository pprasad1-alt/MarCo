"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/** "Delete my data": deletes this company's data for good, after a confirm dialog. */
export function DeleteDataButton({
  brandId,
  brandName,
  label = "Delete my data",
  redirectTo = "/deleted",
  backup = false,
}: {
  brandId: string;
  brandName: string;
  label?: string;
  redirectTo?: string | null;
  /** A saved demo backup (admin only). */
  backup?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/brands/${brandId}/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) return setError(body.error ?? "MarCo couldn't delete this data just now. Please try again.");
    setOpen(false);
    if (redirectTo) router.push(redirectTo);
    else router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="print:hidden">
          <Trash2 aria-hidden="true" /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{backup ? `Delete the saved backup for ${brandName}?` : `Delete ${brandName}'s data?`}</DialogTitle>
          <DialogDescription>
            {backup
              ? "This deletes the saved demo report and everything in it for everyone. It can't be undone."
              : "This deletes everything MarCo saved for this company in this browser: audits, facts, findings, drafts, brand voice and share links. It can't be undone."}
          </DialogDescription>
        </DialogHeader>
        {!backup && <p className="text-sm text-slate-700">Free audits you&apos;ve already used stay used.</p>}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" disabled={busy}>
              Keep my data
            </Button>
          </DialogClose>
          <Button variant="destructive" onClick={() => void remove()} disabled={busy}>
            {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
            Delete for good
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
