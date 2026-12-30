"use client";

import { useState } from "react";
import { FoldButton } from "@/components/common/fold-button";
import { cn } from "@/lib/utils";

/** Awards and courses. Phones show the first few; the rest unfold. */
const PHONE_LIMIT = 4;

export function RecognitionList({ items }: { items: readonly string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ul id="recognition-list" className="mt-5 flex flex-wrap gap-2">
        {items.map((r, i) => (
          <li
            key={r}
            className={cn(
              "rounded-xl border border-line bg-surface-solid/70 px-3.5 py-1.5 text-sm text-foreground",
              !open && i >= PHONE_LIMIT && "max-md:hidden",
            )}
          >
            {r}
          </li>
        ))}
      </ul>
      {items.length > PHONE_LIMIT && (
        <FoldButton open={open} onToggle={() => setOpen((o) => !o)} more={items.length - PHONE_LIMIT} controls="recognition-list" className="mt-4" />
      )}
    </>
  );
}
