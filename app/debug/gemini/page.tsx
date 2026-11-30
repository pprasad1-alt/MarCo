import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { geminiConfig, generateGrounded, GeminiError } from "@/lib/gemini";
import { getMode } from "@/lib/mode";
import { searchWeb } from "@/lib/tavily";

export const metadata: Metadata = { title: "Live services check · MarCo", robots: { index: false, follow: false } };
export const maxDuration = 60;

function Row({ ok, title, children }: { ok: boolean; title: string; children: React.ReactNode }) {
  const Icon = ok ? CircleCheck : TriangleAlert;
  return (
    <li className="space-y-1 rounded-2xl border border-slate-200 bg-white shadow-sm p-4">
      <p className={`flex items-center gap-2 font-medium ${ok ? "text-green-800" : "text-red-800"}`}>
        <Icon className="size-4" aria-hidden="true" /> {title}: {ok ? "working" : "not working"}
      </p>
      <div className="text-sm text-slate-600">{children}</div>
    </li>
  );
}

/** One grounded Gemini call and one Tavily search, to confirm the live setup on Vercel. Debug only. */
export default async function GeminiCheckPage(props: PageProps<"/debug/gemini">) {
  await connection();
  if ((await props.searchParams).debug !== "1") notFound();
  const mode = getMode();
  const cfg = geminiConfig();

  let gemini: { ok: boolean; detail: string };
  try {
    const r = await generateGrounded("What are the best project management tools for startups? Answer in two sentences.");
    const domains = [...new Set(r.citations.map((c) => c.title ?? c.url))].slice(0, 5);
    gemini = {
      ok: true,
      detail: `Model ${r.modelId}. Grounded answer with ${r.citations.length} citation${r.citations.length === 1 ? "" : "s"}${domains.length ? ` (${domains.join(", ")})` : ""}. ${r.citations.length === 0 ? "No citations returned: answers will show “citation evidence unavailable”." : ""}`,
    };
  } catch (err) {
    gemini = {
      ok: false,
      detail: err instanceof GeminiError ? `${err.kind}: ${err.message.slice(0, 300)}` : String(err).slice(0, 300),
    };
  }

  let tavily: { ok: boolean; detail: string };
  try {
    const r = await searchWeb("project management software for startups", 3);
    tavily = { ok: r.length > 0, detail: `${r.length} search results.` };
  } catch (err) {
    tavily = { ok: false, detail: String(err).slice(0, 300) };
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Live services check</h1>
      <p className="text-slate-600">
        Current mode: <span className="font-medium">{mode.label}</span>. {mode.reason}
      </p>
      <p className="text-sm text-slate-500">
        Model setting: <code>{cfg.model}</code> · Gemini key set: {cfg.apiKey ? "yes" : "no"} · Tavily key set:{" "}
        {process.env.TAVILY_API_KEY ? "yes" : "no"}. Keys are never shown.
      </p>
      <ul className="space-y-3">
        <Row ok={gemini.ok} title="Gemini with Google Search grounding">
          {gemini.detail}
          {!gemini.ok && (
            <span className="block pt-1">
              If this says grounding is unavailable, live audits will offer “Run as simulation instead”.
            </span>
          )}
        </Row>
        <Row ok={tavily.ok} title="Tavily (website reading and simulation)">
          {tavily.detail}
        </Row>
      </ul>
    </div>
  );
}
