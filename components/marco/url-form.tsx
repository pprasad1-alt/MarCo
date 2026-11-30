"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { validateUrl } from "@/lib/url";
import { cn } from "@/lib/utils";

/** URL input + the page's single primary button. Validates instantly, then again on the server. */
export function UrlForm({ tone = "light" }: { tone?: "light" | "dark" } = {}) {
  const dark = tone === "dark";
  const router = useRouter();
  const inputId = useId();
  const errorId = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [capReached, setCapReached] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const checked = validateUrl(value);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: checked.url }),
      });
      const body = (await res.json().catch(() => ({}))) as { auditId?: string; error?: string; capReached?: boolean };
      setCapReached(Boolean(body.capReached));
      if (!res.ok || !body.auditId) {
        setError(body.error ?? "We couldn't start your snapshot. Please try again.");
        setSubmitting(false);
        return;
      }
      router.push(`/snapshot/${body.auditId}`);
    } catch {
      setError("We couldn't reach MarCo. Check your internet connection and try again.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-2">
      <label htmlFor={inputId} className={cn("block text-sm font-medium", dark ? "text-slate-100" : "text-slate-700")}>
        Your company website
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          id={inputId}
          name="url"
          type="text"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="acme.com"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cn(
            "h-11 w-full min-w-0 rounded-md border px-3 text-base focus-visible:ring-[3px] focus-visible:outline-none sm:flex-1",
            dark
              ? "border-white/20 bg-white/10 text-white placeholder:text-slate-400 focus-visible:border-indigo-400 focus-visible:ring-indigo-400/50 aria-invalid:border-red-300"
              : "border-input bg-white text-slate-900 placeholder:text-slate-500 focus-visible:border-ring focus-visible:ring-ring/30 aria-invalid:border-red-500",
          )}
        />
        <Button type="submit" size="lg" className="h-11 px-5" disabled={submitting}>
          {submitting && <Loader2 className="animate-spin" aria-hidden="true" />}
          {submitting ? "Starting…" : "Run free snapshot"}
        </Button>
      </div>
      {error && (
        <p id={errorId} role="alert" className={cn("flex items-start gap-1.5 text-sm", dark ? "text-red-200" : "text-red-700")}>
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            {error}
            {capReached && (
              <>
                {" "}
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a redirect, not prefetched */}
                <a href="/sample" className={cn("font-medium underline-offset-4 hover:underline", dark ? "text-indigo-200" : "text-indigo-600")}>
            See the sample report
          </a>
              </>
            )}
          </span>
        </p>
      )}
    </form>
  );
}
