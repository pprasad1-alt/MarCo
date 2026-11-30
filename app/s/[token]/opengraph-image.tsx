import { OG_SIZE, ogImage } from "@/lib/og";
import { openSharedSnapshot } from "@/lib/share";

export const alt = "A shared MarCo snapshot";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Only the company name and "Shared snapshot": never findings or facts. */
export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await openSharedSnapshot(token).catch(() => null);
  const name = view?.ok ? view.bundle.brand?.name : null;
  return ogImage({
    eyebrow: "Shared snapshot",
    title: name ? `How AI describes ${name}` : "How AI describes a company",
    subtitle: "Made with MarCo. Run your own free snapshot.",
  });
}
