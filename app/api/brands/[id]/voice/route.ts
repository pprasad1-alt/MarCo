import { NextResponse } from "next/server";
import { newVoice, readUpload, VOICE_MAX_BYTES } from "@/lib/brand-voice";
import { guardRoute } from "@/lib/guard";
import { updateStore } from "@/lib/store";

/**
 * Brand voice on Confirm facts: rules (tone, wording, terms) and background, pasted or from an
 * uploaded .txt, .md or .pdf (text read here, on the server). The company's owner only.
 * Body: multipart form with "rules", "context" and an optional "file" (which replaces the rules).
 */
export async function POST(request: Request, ctx: RouteContext<"/api/brands/[id]/voice">) {
  const { id } = await ctx.params;
  const guard = await guardRoute(request, { brandId: id }, "write");
  if (!guard.ok) return guard.response;
  if (guard.brand.visibility === "public") return NextResponse.json({ error: "Saved reports can't have a brand voice." }, { status: 403 });
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > VOICE_MAX_BYTES + 64 * 1024) return NextResponse.json({ error: "That file is over 2 MB." }, { status: 413 });
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Paste your brand rules or choose a file." }, { status: 400 });
  let rules = typeof form.get("rules") === "string" ? (form.get("rules") as string) : "";
  const context = typeof form.get("context") === "string" ? (form.get("context") as string) : "";
  let fileName: string | null = typeof form.get("fileName") === "string" ? (form.get("fileName") as string).slice(0, 200) || null : null;
  const file = form.get("file");
  if (file && typeof file === "object" && "arrayBuffer" in file && file.size > 0) {
    const read = await readUpload(file.name, new Uint8Array(await file.arrayBuffer()));
    if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
    rules = read.text;
    fileName = file.name.slice(0, 200);
  }
  const voice = newVoice(rules, context, fileName, new Date().toISOString());
  await updateStore({ brandId: id }, (data) => {
    const brand = data.brands.find((b) => b.id === id);
    if (brand) brand.brandVoice = voice;
  });
  return NextResponse.json({ voice });
}
