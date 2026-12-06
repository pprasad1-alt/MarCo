"use client";

import { useEffect } from "react";

/**
 * Printing or saving as PDF (from the browser menu or Cmd/Ctrl+P, not only the "Download as PDF"
 * button): every collapsed section opens for the printout, and closes again afterwards.
 */
export function PrintExpand() {
  useEffect(() => {
    let opened: Element[] = [];
    const before = () => {
      opened = [...document.querySelectorAll("details:not([open])")];
      opened.forEach((d) => d.setAttribute("open", ""));
    };
    const after = () => {
      opened.forEach((d) => d.removeAttribute("open"));
      opened = [];
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  return null;
}
