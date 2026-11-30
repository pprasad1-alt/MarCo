import { OG_SIZE, ogImage } from "@/lib/og";
import { loadSample } from "@/lib/sample-registry";

export const alt = "MarCo sample report";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = loadSample(slug);
  const name = found?.ok ? found.report.sample.company.name : "a B2B SaaS company";
  return ogImage({
    eyebrow: "Sample report",
    title: `How ChatGPT, Claude and Gemini describe ${name}`,
    subtitle: "Answers collected by hand, labelled by MarCo, side by side.",
  });
}
