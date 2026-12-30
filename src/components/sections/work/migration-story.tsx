"use client";

import * as React from "react";
import { useInView } from "motion/react";
import { ArchDiagram } from "@/components/diagram/ArchDiagram";
import { migration, migrationDiagram } from "@/content/projects";
import { useReducedMotionSafe } from "@/hooks/use-reduced-motion-safe";
import { cn } from "@/lib/utils";

const STEP_MS = 3600;

/**
 * MongoDB → PostgreSQL in four steps. Walks through them once when it scrolls
 * into view; picking a step stops the walk. No autoplay under reduced motion.
 */
export function MigrationStory({ className }: { className?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.45 });
  const reduce = useReducedMotionSafe();
  const [step, setStep] = React.useState(0);
  const [auto, setAuto] = React.useState(true);
  const steps = migrationDiagram.steps;
  const playing = auto && inView && !reduce && step < steps.length - 1;

  React.useEffect(() => {
    if (!playing) return;
    const t = window.setTimeout(() => setStep((s) => s + 1), STEP_MS);
    return () => window.clearTimeout(t);
  }, [playing, step]);

  return (
    <div ref={ref} className={cn("rounded-3xl border border-line bg-surface-solid/60 p-5 md:p-8 lg:p-10", className)}>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
        <div className="lg:col-span-4">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent-text">{migration.eyebrow}</p>
          <h3 className="mt-3 text-h3 font-semibold">{migration.title}</h3>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground md:text-base">{migration.role}</p>
          <div className="mt-5 grid grid-cols-2 gap-2 lg:grid-cols-1" role="group" aria-label="Migration steps">
            {steps.map((s, i) => (
              <button
                key={s.title}
                type="button"
                aria-pressed={i === step}
                onClick={() => {
                  setAuto(false);
                  setStep(i);
                }}
                className={cn(
                  "relative min-h-11 overflow-hidden rounded-xl border px-3.5 py-2 text-left text-sm font-medium transition-colors",
                  i === step ? "border-brand/50 bg-brand/10 text-foreground" : "border-line text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <span className="mr-2 font-mono text-[11px] text-accent-text">{i + 1}</span>
                {s.title}
                {i === step && playing && (
                  <span
                    aria-hidden
                    className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-brand"
                    style={{ animation: `step-fill ${STEP_MS}ms linear both` }}
                  />
                )}
              </button>
            ))}
          </div>
        </div>
        <div className="lg:col-span-8">
          <div className="rounded-2xl border border-line bg-background/50 p-3 [--chart-bleed:0.75rem] max-md:-mx-3 md:p-4">
            <ArchDiagram spec={migrationDiagram} activeStep={step} onSwipe={() => setAuto(false)} />
          </div>
          <p aria-live={auto ? "off" : "polite"} className="mt-4 min-h-[4.5rem] text-sm leading-relaxed text-muted-foreground md:min-h-[3rem] md:text-base">
            <span className="font-medium text-foreground">{steps[step].title}. </span>
            {steps[step].body}
          </p>
        </div>
      </div>
    </div>
  );
}
