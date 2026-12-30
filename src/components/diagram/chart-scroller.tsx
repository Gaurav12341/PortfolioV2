"use client";

import * as React from "react";
import { MoveHorizontal } from "lucide-react";
import type { DiagramSpec } from "./types";
import { cn } from "@/lib/utils";

/** Phones draw the chart at 88% of its own units: labels stay at 11px, and two to three stages fit side by side. */
const PHONE_SCALE = 0.88;
/** Air kept around whatever is scrolled into view, in chart units. */
const AIR = 16;

/** Left and right edge of a stage, in chart units. */
type Span = { from: number; to: number };
/** Stages to bring into view: as many as fit, always including `pin`. */
export type ChartFocus = { spans: Span[]; pin?: Span };

/** Where a window `view` wide should start to show the most stages, and how many that is. */
function bestWindow({ spans, pin }: ChartFocus, view: number) {
  let best = { left: 0, count: 0 };
  for (const start of [...spans].sort((a, b) => a.from - b.from)) {
    for (const left of [start.from - AIR, start.to + AIR - view]) {
      const fits = (s: Span) => s.from >= left && s.to <= left + view;
      const seen = spans.filter(fits);
      if (seen.length <= best.count || (pin && !fits(pin))) continue;
      // centre the ones that fit
      const from = Math.min(...seen.map((s) => s.from));
      const to = Math.max(...seen.map((s) => s.to));
      best = { left: (from + to) / 2 - view / 2, count: seen.length };
    }
  }
  return best;
}

/**
 * Phones: the chart keeps its left-to-right shape at a readable size and
 * scrolls sideways. A small map under it shows every stage, which ones are
 * lit or down, and a frame around the part on screen; tapping or dragging the
 * map moves the chart. From md up this is a plain wrapper.
 *
 * Set `--chart-bleed` on a parent to its side padding to run the chart edge to edge.
 */
export function ChartScroller({
  spec,
  focus,
  lit,
  broken,
  hits,
  reduce,
  onSwipe,
  children,
}: {
  spec: DiagramSpec;
  focus: ChartFocus | null;
  lit: Set<string>;
  broken: string | null;
  hits: Map<string, number>;
  reduce: boolean;
  /** The visitor moved the chart sideways themselves. */
  onSwipe?: () => void;
  children: React.ReactNode;
}) {
  const boxRef = React.useRef<HTMLDivElement>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const frameRef = React.useRef<SVGRectElement>(null);
  const mapRef = React.useRef<SVGSVGElement>(null);
  const [scrolls, setScrolls] = React.useState(false);
  const [vbW, vbH] = spec.viewBox.split(/\s+/).slice(2).map(Number);

  // Map frame and edge fades follow the scroll position without re-rendering.
  React.useEffect(() => {
    const el = scrollRef.current;
    const box = boxRef.current;
    if (!el || !box) return;
    const sync = () => {
      const max = el.scrollWidth - el.clientWidth;
      setScrolls(max > 4);
      box.toggleAttribute("data-more-left", el.scrollLeft > 4);
      box.toggleAttribute("data-more-right", el.scrollLeft < max - 4);
      const k = vbW / (el.scrollWidth || 1);
      frameRef.current?.setAttribute("x", String(el.scrollLeft * k));
      frameRef.current?.setAttribute("width", String(el.clientWidth * k));
    };
    sync();
    el.addEventListener("scroll", sync, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", sync);
      ro.disconnect();
    };
  }, [vbW]);

  // Follow the picked step, or the stages a break takes down.
  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el || !focus || el.scrollWidth <= el.clientWidth + 4) return;
    const k = el.scrollWidth / vbW;
    const view = el.clientWidth / k;
    const now = el.scrollLeft / k;
    const { left, count } = bestWindow(focus, view);
    // already showing as many
    if (!count || focus.spans.filter((s) => s.from >= now && s.to <= now + view).length >= count) return;
    el.scrollTo({ left: Math.max(0, left * k), behavior: reduce ? "auto" : "smooth" });
  }, [focus, vbW, reduce]);

  const touch = React.useRef<{ x: number; told: boolean } | null>(null);

  /** Centres the chart on the tapped point of the map. */
  const jump = (e: React.PointerEvent) => {
    const el = scrollRef.current;
    const map = mapRef.current?.getBoundingClientRect();
    if (!el || !map) return;
    el.scrollLeft = ((e.clientX - map.left) / map.width) * el.scrollWidth - el.clientWidth / 2;
    onSwipe?.();
  };

  return (
    <div ref={boxRef} className="group/chart relative" data-no-swipe>
      <div className="relative max-md:mx-[calc(var(--chart-bleed,0px)*-1)]">
        <div
          ref={scrollRef}
          // the padding leaves room for rings, tags and cracked cards that stick out of the chart
          className="max-md:-my-4 max-md:overflow-x-auto max-md:overflow-y-hidden max-md:overscroll-x-contain max-md:py-4 max-md:[scrollbar-width:none] max-md:focus-visible:outline-2 max-md:focus-visible:outline-brand max-md:[&::-webkit-scrollbar]:hidden"
          {...(scrolls ? { tabIndex: 0, role: "group", "aria-label": "Chart, scrolls sideways" } : {})}
          onTouchStart={(e) => {
            touch.current = { x: e.touches[0].clientX, told: false };
          }}
          onTouchMove={(e) => {
            const t = touch.current;
            if (!t || t.told || Math.abs(e.touches[0].clientX - t.x) < 12) return;
            t.told = true;
            onSwipe?.();
          }}
        >
          <div className="max-md:min-w-[var(--chart-w)]" style={{ "--chart-w": `${Math.round(vbW * PHONE_SCALE)}px` } as React.CSSProperties}>
            {children}
          </div>
        </div>
        {(["left", "right"] as const).map((side) => (
          <span
            key={side}
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-y-0 w-8 from-[color-mix(in_srgb,var(--surface-solid)_45%,var(--background))] to-transparent opacity-0 transition-opacity duration-200 md:hidden",
              side === "left"
                ? "left-0 bg-gradient-to-r group-data-[more-left]/chart:opacity-100"
                : "right-0 bg-gradient-to-l group-data-[more-right]/chart:opacity-100",
            )}
          />
        ))}
      </div>

      <div aria-hidden className="mt-3 flex items-center justify-between gap-4 px-2 md:hidden">
        <span className="inline-flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
          <MoveHorizontal className="size-4 text-accent-text" />
          Swipe the chart
        </span>
        <svg
          ref={mapRef}
          viewBox={`-6 -6 ${vbW + 12} ${vbH + 12}`}
          className="h-12 w-auto max-w-[9.5rem] cursor-pointer touch-none"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            jump(e);
          }}
          onPointerMove={(e) => e.buttons > 0 && jump(e)}
        >
          {spec.nodes.map((n) => {
            const w = n.w ?? spec.nodeW ?? 170;
            const h = spec.nodeH ?? 56;
            return (
              <rect
                key={n.id}
                x={n.x - w / 2}
                y={n.y - h / 2}
                width={w}
                height={h}
                rx={12}
                className={cn(
                  "transition-colors duration-300",
                  n.id === broken ? "fill-fault" : hits.has(n.id) ? "fill-fault/45" : lit.has(n.id) ? "fill-brand" : "fill-foreground/25",
                )}
              />
            );
          })}
          <rect ref={frameRef} x={0} y={0} width={vbW * 0.45} height={vbH} rx={24} className="fill-foreground/5 stroke-foreground/70" strokeWidth={10} />
        </svg>
      </div>
    </div>
  );
}
