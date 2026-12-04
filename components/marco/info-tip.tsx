"use client";

import { useState } from "react";
import { Info } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";

/** A small "i" button that explains something: opens on hover (mouse) or tap/keyboard. */
export function InfoTip({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger
        onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
        className="-m-1 inline-flex min-h-6 min-w-6 items-center justify-center rounded-md p-1 align-middle text-slate-500 hover:text-slate-600 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        aria-label={label}
      >
        <Info className="size-4" aria-hidden="true" />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="top"
          sideOffset={6}
          collisionPadding={16}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="z-50 max-w-72 rounded-md bg-slate-900 px-3 py-2 text-sm text-white shadow-md"
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/** "How evidence strength is decided" tip, used wherever evidence strength is shown. */
export function EvidenceRuleTip({ rule }: { rule: string }) {
  return <InfoTip label="How evidence strength is decided">{rule}</InfoTip>;
}
