"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogOut, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/auth/signout", { method: "POST" }).catch(() => null);
        router.push("/");
        router.refresh();
      }}
    >
      <LogOut aria-hidden="true" />
      Sign out
    </Button>
  );
}

export function RevokeLinkButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col gap-1">
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const res = await fetch("/api/share/revoke", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
          setBusy(false);
          if (!res?.ok) return setError("Couldn't turn it off. Please try again.");
          router.refresh();
        }}
      >
        Turn off link
      </Button>
      {error && (
        <span role="alert" className="text-sm text-red-700">
          {error}
        </span>
      )}
    </span>
  );
}

export function DeleteAccountButton() {
  const router = useRouter();
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" className="border-red-300 text-red-700 hover:bg-red-50">
          <Trash2 aria-hidden="true" />
          Delete my account and data
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete your account and data?</DialogTitle>
          <DialogDescription>
            This permanently deletes your companies, snapshots, deep audits, facts, findings, drafts and share links, and
            your login. It can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        <label htmlFor="delete-confirm" className="block text-sm font-medium text-slate-700">
          Type DELETE to confirm
        </label>
        <input
          id="delete-confirm"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="off"
          className="h-10 w-full rounded-md border border-input bg-white px-3 text-base"
        />
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            className="bg-red-700 hover:bg-red-800"
            disabled={confirm !== "DELETE" || busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              const res = await fetch("/api/account/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm }) }).catch(() => null);
              const body = res ? await res.json().catch(() => ({})) : {};
              setBusy(false);
              if (!res?.ok) return setError(body.error ?? "Something went wrong. Please try again.");
              router.push("/?deleted=1");
              router.refresh();
            }}
          >
            {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
            Delete everything
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
