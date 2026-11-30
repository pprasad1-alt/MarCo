import { OG_SIZE, ogImage } from "@/lib/og";

export const alt = "MarCo: see how AI describes your company";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage({
    eyebrow: "AI brand visibility for B2B SaaS",
    title: "See how AI describes your company. Know what to fix first.",
    subtitle: "Evidence-backed findings from Gemini's answers to your buyers' questions.",
  });
}
