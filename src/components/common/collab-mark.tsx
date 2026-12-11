"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, useInView } from "motion/react";
import dynamic from "next/dynamic";
import { useReducedMotionSafe } from "@/hooks/use-reduced-motion-safe";
import { SharinganEye, type SharinganHandle } from "@/components/common/sharingan-eye";
import { SummonStage } from "@/components/common/summon-stage";
import { scatterPage, type Scatter } from "@/lib/scatter";
import { getLenis } from "@/lib/scroll";

/** The form (with zod + react-hook-form) loads on first hover/focus/click, not with the page. */
const loadModal = () => import("@/components/sections/home/collab-modal");
const CollabModal = dynamic(loadModal, { ssr: false });
/** The form closes with a 0.88s circle wipe toward the centre; start the eye's
    reverse once that has mostly cleared the button. */
const CLOSE_REVERSE_DELAY_MS = 350;
/** After close, when the wipe has shrunk onto the summoned eye: send it home. */
const RETURN_DELAY_MS = 560;

type Stage = { from: DOMRect; start: number; phase: "in" | "out" };

/**
 * The collab mark: a Sharingan eye with a pulse ring and the CTA spelled out
 * on an orbiting ring. Opens the collaboration form.
 *
 * Eye: mouse hover (or keyboard focus) plays the Sharingan → Mangekyō
 * transform, leaving reverses it.
 *
 * Click / tap / Enter / Space summons it: the eye glides from the button to
 * the centre of the screen (same size) while the page goes hazy; when it
 * starts turning into the Mangekyō the page is blasted apart in every
 * direction (lib/scatter.ts, summon-stage.tsx), and the form wipes open
 * from the eye. Closing the form plays it all
 * backwards. Reduced motion: the form just opens.
 *
 * Loops run only while it's on screen, and not at all under reduced motion.
 */
/* "•" rather than ✦: SVG textPath can only hold text, and the latin font subset has no ✦ */
export function CollabMark({ label = "Let's collaborate • Click to start •" }: { label?: string }) {
  const [open, setOpen] = useState(false);
  /** Mount the modal only once it has been opened (it stays mounted for its exit animation). */
  const [used, setUsed] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const inView = useInView(ref, { margin: "100px" });
  const reduce = useReducedMotionSafe();
  const live = inView && !reduce;
  /* the form is portalled to <body>: a transformed parent (the footer's
     magnetic wrapper) would otherwise trap its fixed overlay inside the button */
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const eye = useRef<SharinganHandle>(null);
  const hovered = useRef(false);
  const openForm = () => {
    setUsed(true);
    setOpen(true);
  };
  /* While the form is open it covers the button, which reads as the pointer
     leaving: hold the eye transformed until the form closes, then reverse it
     as the form's circle wipe uncovers the button (same on mouse and touch). */
  const openRef = useRef(false);
  openRef.current = open;
  useEffect(() => {
    if (open || !used || !reduce) return; // the summon path hands the eye back itself
    const t = window.setTimeout(() => {
      const b = ref.current;
      if (b && !b.matches(":hover") && !b.matches(":focus-visible")) eye.current?.go(0);
    }, CLOSE_REVERSE_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [open, used, reduce]);

  /* ── summon ───────────────────────────────────────────────────────────── */
  const eyeBoxRef = useRef<HTMLSpanElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const scatter = useRef<Scatter | null>(null);
  const returnTimer = useRef(0);

  const summon = () => {
    void loadModal();
    if (reduce) return openForm();
    if (stage || !ref.current || !eyeBoxRef.current) return;
    const r = eyeBoxRef.current.getBoundingClientRect();
    getLenis()?.stop();
    setUsed(true);
    setStage({ from: r, start: eye.current?.progress() ?? 0, phase: "in" });
  };

  const closeForm = () => {
    setOpen(false);
    if (!stage) return;
    window.clearTimeout(returnTimer.current);
    returnTimer.current = window.setTimeout(() => {
      setStage((s) => (s ? { ...s, phase: "out" } : s));
      void scatter.current?.restore().then(() => (scatter.current = null));
    }, RETURN_DELAY_MS);
  };

  /** The eye has reached the centre and started turning: blast the page from there. */
  const onTurn = () => {
    if (ref.current) scatter.current = scatterPage(ref.current, window.innerWidth / 2, window.innerHeight / 2);
  };

  const onReturned = (progress: number) => {
    eye.current?.jump(progress);
    const b = ref.current;
    if (!b?.matches(":hover") && !b?.matches(":focus-visible")) eye.current?.go(0);
    else eye.current?.go(1);
    setStage(null);
    getLenis()?.start();
  };

  // leaving the page mid-summon: put everything back
  useEffect(
    () => () => {
      window.clearTimeout(returnTimer.current);
      scatter.current?.cancel();
      getLenis()?.start();
    },
    [],
  );

  return (
    <>
      <motion.button
        ref={ref}
        type="button"
        onPointerEnter={(e) => {
          void loadModal();
          if (e.pointerType === "touch") return;
          hovered.current = true;
          eye.current?.go(1);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "touch") return;
          hovered.current = false;
          if (!openRef.current && !e.currentTarget.matches(":focus-visible")) eye.current?.go(0);
        }}
        onFocus={(e) => {
          void loadModal();
          if (e.currentTarget.matches(":focus-visible")) eye.current?.go(1);
        }}
        onBlur={() => {
          if (!openRef.current && !hovered.current) eye.current?.go(0);
        }}
        onClick={summon}
        aria-label="Open the collaboration form"
        aria-haspopup="dialog"
        className="group relative flex size-36 cursor-pointer items-center justify-center rounded-full md:size-44"
        // the ring and pulse step aside while the eye is out on the stage
        data-summoned={stage ? "" : undefined}
        initial={reduce ? false : { opacity: 0, scale: 0, rotate: -180 }}
        whileInView={{ opacity: 1, scale: 1, rotate: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        whileHover={reduce ? undefined : { scale: 1.06 }}
        whileTap={{ scale: 0.95 }}
      >
        {/* orbiting CTA text */}
        {/* Both loops are CSS animations paused unless `live` (on screen, motion
            allowed): an infinite motion animation keeps running once started. */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 animate-[collab-orbit_16s_linear_infinite] opacity-80 transition-opacity duration-500 group-hover:opacity-100 group-data-[summoned]:!opacity-0 group-data-[summoned]:duration-200"
          style={{ animationPlayState: live ? "running" : "paused" }}
        >
          <svg viewBox="0 0 100 100" className="size-full">
            <defs>
              <path id="collab-ring" d="M 50,50 m -40,0 a 40,40 0 1,1 80,0 a 40,40 0 1,1 -80,0" />
            </defs>
            <text className="fill-accent-text font-mono uppercase" style={{ fontSize: "7px", letterSpacing: "2.5px" }}>
              <textPath href="#collab-ring">{label}</textPath>
            </text>
          </svg>
        </span>

        {/* pulse ring (hidden when not live) */}
        <span
          aria-hidden
          className="pointer-events-none absolute size-16 animate-[collab-pulse_2.4s_ease-out_infinite] rounded-full border border-brand group-data-[summoned]:hidden md:size-20"
          style={{ animationPlayState: live ? "running" : "paused", visibility: live ? "visible" : "hidden" }}
        />

        {/* the eye fills the inner circle (same box as the old puck: no layout shift) */}
        {/* hidden while its copy is out on the summon stage */}
        <span ref={eyeBoxRef} className="block size-16 md:size-20" style={stage ? { visibility: "hidden" } : undefined}>
          <SharinganEye ref={eye} reduce={reduce} preload={inView} className="size-full" />
        </span>
      </motion.button>

      {mounted &&
        stage &&
        createPortal(
          <SummonStage
            from={stage.from}
            startProgress={stage.start}
            phase={stage.phase}
            home={() => eyeBoxRef.current?.getBoundingClientRect() ?? stage.from}
            onTurn={onTurn}
            onTransformed={() => setOpen(true)}
            onReturned={onReturned}
          />,
          document.body,
        )}
      {mounted && used && createPortal(<CollabModal isOpen={open} onClose={closeForm} />, document.body)}
    </>
  );
}
