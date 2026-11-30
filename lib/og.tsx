/**
 * On-brand link-preview images (Open Graph), made with next/og: white background,
 * slate text, one indigo accent and the MarCo mark. 1200x630.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };

let mark: string | null = null;
async function logo(): Promise<string> {
  mark ??= `data:image/png;base64,${(await readFile(path.join(process.cwd(), "public/brand/marco-mark@2x.png"))).toString("base64")}`;
  return mark;
}

export async function ogImage({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) {
  const src = await logo();
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#ffffff", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- next/og renders plain img */}
          <img src={src} width={72} height={72} style={{ borderRadius: 16 }} alt="" />
          <span style={{ fontSize: 40, fontWeight: 600, color: "#0f172a" }}>MarCo</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <span style={{ fontSize: 28, color: "#4f46e5", fontWeight: 600 }}>{eyebrow}</span>
          <span style={{ fontSize: 64, fontWeight: 600, color: "#0f172a", lineHeight: 1.1, maxWidth: 1000 }}>{title}</span>
          <span style={{ fontSize: 30, color: "#475569", maxWidth: 1000, lineHeight: 1.35 }}>{subtitle}</span>
        </div>
        <div style={{ display: "flex", height: 8, width: 160, background: "#4f46e5", borderRadius: 4 }} />
      </div>
    ),
    OG_SIZE,
  );
}
