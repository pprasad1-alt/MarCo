"use client";

import { FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * "Download as PDF": opens the browser's print window on a print-ready version of the
 * report (choose "Save as PDF"). Every collapsed section is expanded first and restored after.
 */
export function PrintButton({ size = "default" }: { size?: "default" | "sm" }) {
  return (
    <Button
      variant="outline"
      size={size}
      onClick={() => {
        const closed = [...document.querySelectorAll("details:not([open])")];
        closed.forEach((d) => d.setAttribute("open", ""));
        const restore = () => {
          closed.forEach((d) => d.removeAttribute("open"));
          window.removeEventListener("afterprint", restore);
        };
        window.addEventListener("afterprint", restore);
        window.print();
      }}
    >
      <FileDown aria-hidden="true" />
      Download as PDF
    </Button>
  );
}
