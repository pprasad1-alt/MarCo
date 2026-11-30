"use client";

import { useEffect } from "react";

/** Records one page view (no visitor id, no personal data). */
export function TrackView({ name }: { name: "landing_viewed" }) {
  useEffect(() => {
    const t = setTimeout(() => {
      void fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }), keepalive: true }).catch(() => undefined);
    }, 0);
    return () => clearTimeout(t);
  }, [name]);
  return null;
}
