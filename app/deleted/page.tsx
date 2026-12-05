import type { Metadata } from "next";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { NoticePage } from "@/components/marco/notice-page";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Data deleted · MarCo", robots: { index: false, follow: false } };

export default function DeletedPage() {
  return (
    <NoticePage
      icon={Trash2}
      title="Your data was deleted"
      actions={
        <>
          <Button asChild>
            <Link href="/#snapshot-form">Run a new snapshot</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/">Go to the home page</Link>
          </Button>
        </>
      }
    >
      <p>MarCo deleted that company&apos;s audits, facts, findings, drafts, brand voice and share links. Any share links you sent no longer work.</p>
    </NoticePage>
  );
}
