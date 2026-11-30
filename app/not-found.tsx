import Link from "next/link";
import { SearchX } from "lucide-react";
import { NoticePage } from "@/components/marco/notice-page";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <NoticePage
      icon={SearchX}
      title={<>We couldn&apos;t find that page</>}
      actions={
        <Button asChild size="lg">
          <Link href="/">Run a free snapshot</Link>
        </Button>
      }
    >
      <p>The link may be old, or the snapshot may have expired. You can start a new one.</p>
    </NoticePage>
  );
}
