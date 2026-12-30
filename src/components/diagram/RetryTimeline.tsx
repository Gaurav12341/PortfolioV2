"use client";

import * as React from "react";
import { animate, motion, useInView, useMotionValue, useMotionValueEvent, useTransform } from "motion/react";
import { Check, RotateCcw, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useReducedMotionSafe } from "@/hooks/use-reduced-motion-safe";

/** Seconds on the track; the alert's hard limit is the 3 s mark. */
const SPAN = 3.4;
const LIMIT = 3;
const END = 2.3;

/** Simulated, not measured: the times only show how waits grow between tries. */
const EVENTS = [
  { at: 0, text: "Alert sent", tone: "info" },
  { at: 0.5, text: "Try 1 fails. Wait a little.", tone: "bad" },
  { at: 1.2, text: "Try 2 fails. Wait longer.", tone: "bad" },
  { at: END, text: "Try 3 delivered, inside the 3 s limit.", tone: "good" },
] as const;

/**
 * One alert, played in real time: it fails twice, waits a little longer each
 * time, then arrives before the 3-second limit. Plays once in view; Replay
 * runs it again. Reduced motion shows the finished timeline.
 */
export function RetryTimeline({ className }: { className?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const reduce = useReducedMotionSafe();
  const [run, setRun] = React.useState(0);
  const [reached, setReached] = React.useState(-1);
  const t = useMotionValue(0);
  const scaleX = useTransform(t, [0, SPAN], [0, 1]);

  useMotionValueEvent(t, "change", (v) => {
    let i = -1;
    EVENTS.forEach((e, k) => v >= e.at && (i = k));
    setReached(i);
  });

  React.useEffect(() => {
    if (!inView) return;
    if (reduce) {
      t.set(END);
      setReached(EVENTS.length - 1);
      return;
    }
    t.set(0);
    setReached(0);
    const c = animate(t, END, { duration: END, ease: "linear", delay: 0.3 });
    return () => c.stop();
  }, [inView, reduce, run, t]);

  const done = reached === EVENTS.length - 1;

  return (
    <div ref={ref} className={cn("rounded-2xl border border-line bg-surface-solid/80 p-4 md:p-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">One alert, three tries · simulation</p>
        <button
          type="button"
          onClick={() => setRun((r) => r + 1)}
          className="-my-2 inline-flex min-h-10 items-center gap-1 rounded-full px-2.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label="Replay the retry timeline"
        >
          <RotateCcw className="size-3" aria-hidden /> Replay
        </button>
      </div>

      {/* Track */}
      <div aria-hidden className="relative mt-4 h-10">
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-muted">
          <motion.div className={cn("h-full origin-left rounded-full transition-colors duration-300", done ? "bg-emerald-600 dark:bg-emerald-400" : "bg-brand")} style={{ scaleX }} />
        </div>
        <div className="absolute inset-y-0 border-l-2 border-dashed border-fault/60" style={{ left: `${(LIMIT / SPAN) * 100}%` }}>
          <span className="absolute -top-2 right-1.5 whitespace-nowrap font-mono text-[10px] text-fault">3 s limit</span>
        </div>
        {EVENTS.map((e, i) => (
          <span
            key={e.at}
            className={cn(
              "absolute top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded-full border-2 bg-surface-solid transition-[transform,opacity,border-color] duration-300 ease-out",
              i > 0 && "-translate-x-1/2",
              i > reached ? "scale-50 border-line-strong opacity-40" : "scale-100 opacity-100",
              i <= reached && (e.tone === "bad" ? "border-fault text-fault" : e.tone === "good" ? "border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-400" : "border-brand"),
            )}
            style={{ left: `${(e.at / SPAN) * 100}%` }}
          >
            {e.tone === "bad" && <X className="size-3" strokeWidth={3} />}
            {e.tone === "good" && <Check className="size-3" strokeWidth={3} />}
          </span>
        ))}
      </div>

      <ol className="mt-3 grid gap-x-5 gap-y-1.5 text-[13px] leading-snug sm:grid-cols-2">
        {EVENTS.map((e, i) => (
          <li key={e.at} className={cn("flex gap-2.5 transition-opacity duration-300", i > reached ? "opacity-40" : "opacity-100")}>
            <span className="w-9 shrink-0 font-mono text-xs leading-[1.45] text-muted-foreground">{e.at.toFixed(1)} s</span>
            <span className={e.tone === "good" ? "font-medium text-foreground" : "text-muted-foreground"}>{e.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
