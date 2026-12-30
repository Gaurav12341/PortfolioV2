"use client";

import * as React from "react";
import { ArrowUpRight, ChevronDown, FlaskConical, Zap } from "lucide-react";
import { FaGithub } from "react-icons/fa6";
import { CountUp, Reveal, RevealItem, SplitText } from "@/components/motion";
import { ArchDiagram } from "@/components/diagram/ArchDiagram";
import { DemoVideo } from "@/components/media/DemoVideo";
import { supportRag, supportRagDiagram } from "@/content/supportrag";
import { cn } from "@/lib/utils";
import { HandNote } from "@/components/common/hand-note";
import { AnimatePresence, motion, type Transition } from "motion/react";
import { useReducedMotionSafe } from "@/hooks/use-reduced-motion-safe";
import { showCaseStudy } from "@/lib/showcase";

/** Strong ease-out (same curve as --ease-out in the animate skill). */
const EASE_OUT: Transition["ease"] = [0.23, 1, 0.32, 1];

/**
 * "Engineering decisions" accordion. A button + animated panel instead of
 * <details>, because <details> hides its content the instant it closes, so
 * it can't animate out. Opens with a height + fade (the cards rise in with a
 * short stagger); closes faster with no stagger. Reduced motion: fade only.
 */
function DecisionsPanel({ kept, decisions }: { kept: string; decisions: typeof supportRag.decisions }) {
  const [open, setOpen] = React.useState(false);
  const reduce = useReducedMotionSafe();
  const panelId = React.useId();

  return (
    <div className="rounded-3xl border border-line bg-surface-solid/60 backdrop-blur-sm">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full cursor-pointer items-center gap-4 rounded-3xl p-5 text-left md:p-7"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-accent-text">
          <FlaskConical className="size-5" aria-hidden />
        </span>
        <span className="flex-1">
          <span className="flex items-baseline gap-4">
            <span className="block text-h3 font-semibold">Tried and dropped</span>
            <HandNote className="-rotate-2">
              <span aria-hidden>↙ </span>the ones the numbers killed
            </HandNote>
          </span>
          <span className="mt-0.5 block text-sm text-muted-foreground">
            {decisions.length} experiments, each with the number that ended it
          </span>
        </span>
        <ChevronDown
          className={cn(
            "size-5 shrink-0 text-muted-foreground transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            key="panel"
            className="overflow-hidden"
            initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={
              reduce
                ? { opacity: 1, transition: { duration: 0.2 } }
                : {
                    height: "auto",
                    opacity: 1,
                    transition: { height: { duration: 0.36, ease: EASE_OUT }, opacity: { duration: 0.25, ease: EASE_OUT } },
                  }
            }
            exit={
              reduce
                ? { opacity: 0, transition: { duration: 0.15 } }
                : {
                    height: 0,
                    opacity: 0,
                    transition: { height: { duration: 0.28, ease: EASE_OUT }, opacity: { duration: 0.18, ease: EASE_OUT } },
                  }
            }
          >
            <div className="pb-2">
              <p className="px-5 pb-3 text-sm font-medium text-foreground md:px-7">
                {kept}{" "}
                <span className="font-normal text-muted-foreground">Defaults differ between cards because the tests ran at different stages of the build.</span>
              </p>
              {/* Phones: one swipeable row instead of seven stacked cards */}
              <ul tabIndex={0} aria-label="Dropped experiments" className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-5 [scrollbar-width:none] md:grid md:snap-none md:grid-cols-2 md:overflow-visible md:px-7">
                {decisions.map((d, i) => (
                  <motion.li
                    key={d.name}
                    className="w-[82%] shrink-0 snap-center rounded-2xl border border-line bg-background/60 p-4 md:w-auto"
                    initial={reduce ? false : { opacity: 0, transform: "translateY(10px)" }}
                    animate={{ opacity: 1, transform: "translateY(0px)" }}
                    transition={{ duration: 0.35, ease: EASE_OUT, delay: 0.06 + i * 0.045 }}
                  >
                    <p className="flex items-center gap-2 font-mono text-[13px] font-semibold text-foreground">
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                        off
                      </span>
                      {d.name}
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{d.why}</p>
                    <MeasuredBars {...d.measured} reduce={reduce} delay={0.25 + i * 0.045} />
                  </motion.li>
                ))}
              </ul>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Default vs. experiment for one metric, as two bars that grow in when the board opens. */
function MeasuredBars({
  metric,
  before,
  after,
  bar,
  verdict,
  reduce,
  delay,
}: {
  metric: string;
  before: string;
  after: string;
  bar: readonly [number, number];
  verdict: "worse" | "flat";
  reduce: boolean;
  delay: number;
}) {
  const max = Math.max(...bar);
  const rows = [
    { label: "Default", value: before, n: bar[0], fill: "bg-foreground/25" },
    { label: "Tried", value: after, n: bar[1], fill: verdict === "worse" ? "bg-fault/70" : "bg-foreground/45" },
  ];
  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="text-xs text-muted-foreground">
        {metric} · <span className={verdict === "worse" ? "font-medium text-fault" : "font-medium text-foreground"}>{verdict === "worse" ? "worse" : "within noise"}</span>
      </p>
      <dl className="mt-2 space-y-1.5">
        {rows.map((r, k) => (
          <div key={r.label} className="flex items-center gap-2.5 font-mono text-[11px]">
            <dt className="w-12 shrink-0 text-muted-foreground">{r.label}</dt>
            <dd className="flex flex-1 items-center gap-2.5">
              <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                <motion.span
                  className={cn("block h-full origin-left rounded-full", r.fill)}
                  style={{ width: `${(r.n / max) * 100}%` }}
                  initial={reduce ? false : { scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.6, ease: EASE_OUT, delay: delay + k * 0.12 }}
                />
              </span>
              <span className="w-16 shrink-0 text-right font-semibold text-foreground">{r.value}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * Featured project: SupportRAG (PHASES.md · Phase 3).
 * Demo video + metric cards, the pipeline diagram with a step switcher,
 * the "tried and turned off" accordion, stack and links.
 */
export default function SupportRagSection() {
  const [step, setStep] = React.useState<number | null>(null);
  const p = supportRag;

  return (
    <section
      id="supportrag"
      aria-labelledby="supportrag-title"
      className="relative w-full py-24 md:py-32"
    >
      <div className="container-page">
        {/* Header */}
        <Reveal className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="font-mono text-xs uppercase tracking-[0.2em] text-accent-text">
            {p.eyebrow}
          </span>
          <span className="h-px w-8 bg-line-strong" aria-hidden />
          <span className="font-mono text-xs text-muted-foreground">{p.meta}</span>
        </Reveal>

        <div id="supportrag-title">
          <SplitText as="h2" text={p.title} className="mt-4 text-h1 font-semibold" />
        </div>
        <Reveal delay={0.1}>
          <p className="mt-5 max-w-3xl text-lead text-muted-foreground">{p.summary}</p>
          <p className="mt-3 max-w-3xl text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{p.why.lead} </span>
            {p.why.before}
            <a
              href="#projects"
              onClick={(e) => {
                e.preventDefault();
                showCaseStudy(p.why.linkSlug);
              }}
              className="font-medium text-accent-text underline decoration-accent-text/40 underline-offset-4 transition-colors hover:decoration-accent-text"
            >
              {p.why.link}
              <span aria-hidden> ↓</span>
            </a>
            {p.why.after}
          </p>
        </Reveal>

        {/* Video + metrics */}
        <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
          <Reveal className="lg:col-span-7" amount={0.3}>
            <DemoVideo
              mp4={p.video.mp4}
              webm={p.video.webm}
              poster={p.video.poster}
              label={p.video.label}
              title={p.video.title}
            />
          </Reveal>

          <Reveal
            as="ul"
            stagger={0.08}
            className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:col-span-5 lg:grid-rows-2"
          >
            {p.metrics.map((m) => (
              <RevealItem
                as="li"
                key={m.label}
                className="flex flex-col justify-center rounded-2xl border border-line bg-surface-solid/80 p-3.5 backdrop-blur-sm sm:p-5 lg:p-4 xl:p-5"
              >
                <div className="flex flex-wrap items-baseline gap-x-2 font-mono">
                  {"from" in m && m.from && (
                    <>
                      <span className="text-base text-muted-foreground line-through decoration-muted-foreground/50">
                        {m.from}
                      </span>
                      <span className="text-accent-text" aria-label="to">
                        →
                      </span>
                    </>
                  )}
                  <CountUp value={m.value} className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl lg:text-[26px] xl:text-3xl" />
                  {"suffix" in m && m.suffix && (
                    <span className="text-2xl font-semibold text-foreground lg:text-xl xl:text-2xl">{m.suffix}</span>
                  )}
                </div>
                <p className="mt-1.5 text-sm font-medium text-foreground">{m.label}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{m.detail}</p>
              </RevealItem>
            ))}
          </Reveal>
        </div>

        <Reveal>
          <p className="mt-4 font-mono text-[11px] leading-relaxed text-muted-foreground">{p.evalNote}</p>
        </Reveal>

        {/* Pipeline diagram */}
        <Reveal className="mt-8 rounded-3xl border border-line bg-surface-solid/60 p-4 backdrop-blur-sm md:p-8" amount={0.15}>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-h3 font-semibold">How it works</h3>
              <p className="mt-1 text-sm text-muted-foreground">Pick a step to trace it.</p>
              <p className="mt-3 inline-flex items-center gap-2.5 rounded-full border border-brand/50 bg-brand/10 py-1.5 pl-2 pr-3.5 text-sm text-foreground">
                <span className="relative flex size-5 items-center justify-center rounded-full bg-brand text-brand-fg">
                  <span aria-hidden className="absolute inset-0 rounded-full bg-brand motion-safe:animate-ping motion-safe:[animation-duration:2s]" />
                  <Zap className="relative size-3" aria-hidden />
                </span>
                <span>
                  <span className="font-semibold">Try it:</span> click any stage to break it and see what fails downstream.
                </span>
              </p>
            </div>
            <div
              role="tablist"
              aria-label="Pipeline steps"
              className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]"
            >
              <StepTab active={step === null} onClick={() => setStep(null)}>
                All
              </StepTab>
              {supportRagDiagram.steps.map((s, i) => (
                <StepTab key={s.title} active={step === i} onClick={() => setStep(i)}>
                  <span className="mr-1.5 font-mono text-[10px] opacity-60">{i + 1}</span>
                  {s.title}
                </StepTab>
              ))}
            </div>
          </div>

          <ArchDiagram spec={supportRagDiagram} activeStep={step} nudge="embed" className="mt-6 [--chart-bleed:1rem] md:mt-8" />

          <p aria-live="polite" className="mt-6 min-h-[3rem] max-w-3xl text-sm leading-relaxed text-muted-foreground md:text-base">
            {step === null ? (
              <>
                <span className="font-medium text-foreground">Offline</span>, docs are cleaned, masked, chunked and
                indexed. <span className="font-medium text-foreground">Per question</span>, hybrid search feeds a
                writer whose every claim is checked before it&apos;s shown.
              </>
            ) : (
              <>
                <span className="font-medium text-foreground">{supportRagDiagram.steps[step].title}.</span>{" "}
                {supportRagDiagram.steps[step].body}
              </>
            )}
          </p>
        </Reveal>

        {/* Engineering decisions */}
        <Reveal className="mt-8">
          <DecisionsPanel kept={p.kept} decisions={p.decisions} />
        </Reveal>

        {/* Stack + links */}
        <Reveal className="mt-8 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <ul aria-label="Stack" className="flex flex-wrap gap-2">
            {p.stack.map((s) => (
              <li
                key={s}
                className="rounded-full border border-line bg-surface-solid/70 px-3 py-1 font-mono text-xs text-muted-foreground"
              >
                {s}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <a
              href={p.links.repo}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-opacity hover:opacity-90"
            >
              <FaGithub className="size-4" aria-hidden />
              GitHub repo
            </a>
            <a
              href={p.links.evals}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-1.5 rounded-full border border-line-strong px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              Read the eval write-up
              <ArrowUpRight className="size-4" aria-hidden />
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function StepTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors max-md:min-h-11",
        active
          ? "border-transparent bg-foreground text-background"
          : "border-line text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
