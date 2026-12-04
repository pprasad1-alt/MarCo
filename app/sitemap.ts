import type { MetadataRoute } from "next";
import { featuredSampleSlug } from "@/lib/sample-registry";
import { siteUrl } from "@/lib/site";

/** Public pages only. Private audits, accounts, admin and share links are never listed. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const sample = featuredSampleSlug();
  return [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/pricing`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/ai-visibility-checklist`, changeFrequency: "monthly", priority: 0.6 },
    ...(sample ? [{ url: `${base}/sample/${sample}`, changeFrequency: "monthly" as const, priority: 0.6 }] : []),
    { url: `${base}/about`, changeFrequency: "yearly", priority: 0.4 },
    { url: `${base}/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/terms`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/llms.txt`, changeFrequency: "monthly", priority: 0.3 },
  ];
}
