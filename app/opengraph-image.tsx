import { HOME_TITLE, TAGLINE } from "@/lib/site";
import { OG_SIZE, ogImage } from "@/lib/og";

export const alt = HOME_TITLE;
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage({
    eyebrow: "AI brand visibility for B2B SaaS",
    title: TAGLINE,
    subtitle: "Evidence-backed findings from Gemini's answers to your buyers' questions.",
  });
}
