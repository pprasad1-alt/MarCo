"use client";

import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { NoticePage } from "@/components/marco/notice-page";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <NoticePage
      icon={TriangleAlert}
      role="alert"
      title="Something went wrong"
      actions={
        <>
          <Button size="lg" onClick={reset}>
            Try again
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/">Go to the home page</Link>
          </Button>
        </>
      }
    >
      <p>This page didn&apos;t load. Your saved progress isn&apos;t lost.</p>
    </NoticePage>
  );
}
