/**
 * "Email me this report" (Phase 4), sent with Resend's API (plain fetch, no library).
 * Only available when RESEND_API_KEY and MARCO_EMAIL_FROM are set (Resend needs a
 * domain you own to send to anyone). Sends only to the signed-in owner, after they
 * tick the consent box, at most 5 a day per account. Everything is escaped.
 */
import { escapeHtml } from "@/lib/export";
import type { SnapshotResults } from "@/lib/results";
import { buildSummary } from "@/lib/summary";

export const EMAILS_PER_DAY = 5;

export function emailConfig(): { apiKey: string; from: string } | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MARCO_EMAIL_FROM?.trim();
  return apiKey && from ? { apiKey, from } : null;
}

export class EmailError extends Error {}

export function reportEmail(input: { brandName: string; results: SnapshotResults; resultsUrl: string; ranAt: string; confirmed: boolean }): {
  subject: string;
  text: string;
  html: string;
} {
  const summary = buildSummary(input.results, { assistant: "Gemini", confirmed: input.confirmed });
  const date = new Date(input.ranAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const top = input.results.topFindings.slice(0, 3).map((f) => (f.quote ? `${f.title}: “${f.quote.length > 200 ? `${f.quote.slice(0, 197)}…` : f.quote}”` : f.title));
  const subject = `Your MarCo snapshot of ${input.brandName}`;
  const text = [
    `Your MarCo snapshot of ${input.brandName} (${date})`,
    "",
    ...summary.sentences,
    ...(top.length ? ["", "Top findings:", ...top.map((t) => `- ${t}`)] : []),
    "",
    `See the full report: ${input.resultsUrl}`,
    "",
    "AI answers vary between runs, so treat these as a sample, not a measurement.",
    "You asked MarCo to email you this report. We don't add you to any list.",
  ].join("\n");
  const html = `<div style="font-family:system-ui,sans-serif;color:#0f172a;max-width:560px">
<h1 style="font-size:20px">${escapeHtml(`Your MarCo snapshot of ${input.brandName}`)}</h1>
<p style="color:#64748b;font-size:14px">${escapeHtml(date)}</p>
${summary.sentences.map((s) => `<p>${escapeHtml(s)}</p>`).join("\n")}
${top.length ? `<h2 style="font-size:16px">Top findings</h2><ul>${top.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>` : ""}
<p><a href="${escapeHtml(input.resultsUrl)}" style="color:#4f46e5">See the full report</a></p>
<p style="color:#64748b;font-size:13px">AI answers vary between runs, so treat these as a sample, not a measurement. You asked MarCo to email you this report. We don't add you to any list.</p>
</div>`;
  return { subject, text, html };
}

export async function sendEmail(to: string, message: { subject: string; text: string; html: string }, fetchImpl: typeof fetch = fetch): Promise<void> {
  const cfg = emailConfig();
  if (!cfg) throw new EmailError("Email isn't set up.");
  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: cfg.from, to: [to], subject: message.subject, text: message.text, html: message.html }),
    cache: "no-store",
  });
  if (!res.ok) throw new EmailError(`Resend HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
