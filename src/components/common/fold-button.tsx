"use client";

import { useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * "Show 5 more" for long lists on phones. Nothing is dropped: the folded items
 * stay in the page and only get `max-md:hidden`, so desktop always shows all.
 */
export function FoldButton({
  open,
  onToggle,
  more,
  controls,
  className,
}: {
  open: boolean;
  onToggle: () => void;
  /** How many items are folded away. */
  more: number;
  /** Id of the element that holds the items. */
  controls: string;
  className?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const was = useRef(open);
  // Folding shortens the page above the button: keep the button on screen.
  useEffect(() => {
    if (was.current && !open) ref.current?.scrollIntoView({ block: "center" });
    was.current = open;
  }, [open]);

  return (
    <button
      ref={ref}
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted active:scale-[0.97] md:hidden",
        className,
      )}
    >
      {open ? "Show less" : `Show ${more} more`}
      <ChevronDown aria-hidden className={cn("size-4 transition-transform duration-300", open && "rotate-180")} />
    </button>
  );
}
