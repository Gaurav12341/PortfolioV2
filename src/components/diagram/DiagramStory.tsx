"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ArchDiagram } from "./ArchDiagram";
import type { DiagramSpec } from "./types";
import { cn } from "@/lib/utils";
import { prefersReducedMotion } from "@/lib/scroll";

/**
 * Scroll-synced architecture story (PHASES.md · Phase 4a).
 *
 * Desktop: the diagram is sticky on the right while the step text scrolls on
 * the left; whichever step crosses the middle of the viewport is active, and
 * the diagram highlights its nodes/edges and dims the rest.
 *
 * Mobile: a stepper (prev / next / dots) that sticks under the navbar, with the
 * diagram below it. Phones scroll the diagram sideways to the step's stages.
 */
export function DiagramStory({
  spec,
  toolbar,
}: {
  spec: DiagramSpec;
  /** Optional controls rendered above the diagram (e.g. a variant toggle). */
  toolbar?: React.ReactNode;
}) {
  const [active, setActive] = React.useState(0);
  const cardRef = React.useRef<HTMLDivElement>(null);
  const diagramRef = React.useRef<HTMLDivElement>(null);
  const stepRefs = React.useRef<(HTMLLIElement | null)[]>([]);

  // Desktop: activate the step crossing the viewport's middle band.
  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    if (!mq.matches) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index));
        });
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    stepRefs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [spec]);

  const steps = spec.steps;
  const step = steps[active];

  /** Phones: the diagram may not fit under the card, so picking a step also brings its stages into view there (sideways is the chart's own job). */
  const go = (i: number) => {
    const next = Math.min(steps.length - 1, Math.max(0, i));
    setActive(next);
    const svg = [...(diagramRef.current?.querySelectorAll("svg[aria-label]") ?? [])].find((el) => el.clientHeight > 0);
    if (!svg || window.matchMedia("(min-width: 768px)").matches) return;
    const ys = spec.nodes.filter((n) => steps[next].highlight.includes(n.id)).map((n) => n.y);
    if (!ys.length) return;
    // wait for the card to take the new step's height
    requestAnimationFrame(() => {
      const box = svg.getBoundingClientRect();
      const y = (v: number) => box.top + (v / Number(spec.viewBox.split(/\s+/)[3])) * box.height;
      const roof = 76 + (cardRef.current?.offsetHeight ?? 0) + 12;
      const floor = window.innerHeight - 80; // clear of the résumé bar
      const top = y(Math.min(...ys) - 40);
      if (top >= roof && y(Math.max(...ys) + 40) <= floor) return;
      window.scrollBy({ top: top - roof, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    });
  };

  return (
    <div>
      {/* ── Desktop: sticky diagram + scrolling steps ── */}
      <div className="hidden gap-10 lg:grid lg:grid-cols-12">
        <ol className="col-span-5 pb-[30vh] pt-[10vh]">
          {steps.map((s, i) => (
            <li
              key={s.title}
              ref={(el) => {
                stepRefs.current[i] = el;
              }}
              data-index={i}
              className="flex min-h-[55vh] items-center"
            >
              <button
                type="button"
                onClick={() => setActive(i)}
                className={cn(
                  "w-full rounded-2xl border p-6 text-left transition-[opacity,border-color,background-color] duration-500",
                  i === active
                    ? "border-brand/40 bg-surface-solid opacity-100"
                    : "border-transparent opacity-40 hover:opacity-70",
                )}
              >
                <span className="font-mono text-xs text-accent-text">
                  {String(i + 1).padStart(2, "0")} / {String(steps.length).padStart(2, "0")}
                </span>
                <span className="mt-2 block text-h3 font-semibold">{s.title}</span>
                <span className="mt-2 block text-base leading-relaxed text-muted-foreground">{s.body}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="col-span-7">
          <div className="sticky top-28 rounded-3xl border border-line bg-surface-solid/70 p-5 backdrop-blur-sm">
            {toolbar && <div className="mb-4">{toolbar}</div>}
            <ArchDiagram spec={spec} activeStep={active} />
          </div>
        </div>
      </div>

      {/* ── Mobile / tablet: stepper + diagram ── */}
      <div className="lg:hidden">
        <div ref={cardRef} className="sticky top-[4.75rem] z-10 rounded-2xl border border-line bg-surface-solid p-4 shadow-[0_12px_30px_-18px_rgb(0_0_0/0.5)] md:p-5" aria-live="polite">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-xs text-accent-text">
              {String(active + 1).padStart(2, "0")} / {String(steps.length).padStart(2, "0")}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous step"
                disabled={active === 0}
                onClick={() => go(active - 1)}
                className="inline-flex size-11 items-center justify-center rounded-full border border-line disabled:opacity-30"
              >
                <ChevronLeft className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                aria-label="Next step"
                disabled={active === steps.length - 1}
                onClick={() => go(active + 1)}
                className="inline-flex size-11 items-center justify-center rounded-full border border-line disabled:opacity-30"
              >
                <ChevronRight className="size-4" aria-hidden />
              </button>
            </div>
          </div>
          <p className="mt-2 text-lg font-semibold">{step.title}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
          <div className="-mb-3 mt-1 flex" role="tablist" aria-label="Steps">
            {steps.map((s, i) => (
              <button
                key={s.title}
                role="tab"
                aria-selected={i === active}
                aria-label={`Step ${i + 1}: ${s.title}`}
                onClick={() => go(i)}
                className="flex h-11 min-w-6 items-center justify-center px-1"
              >
                <span aria-hidden className={cn("block h-1.5 rounded-full transition-all", i === active ? "w-6 bg-brand" : "w-1.5 bg-foreground/20")} />
              </button>
            ))}
          </div>
        </div>
        <div ref={diagramRef} className="mt-4 rounded-3xl border border-line bg-surface-solid/70 px-2.5 py-4 [--chart-bleed:0.625rem] md:p-4">
          {toolbar && <div className="mb-3">{toolbar}</div>}
          <ArchDiagram spec={spec} activeStep={active} />
        </div>
      </div>
    </div>
  );
}
