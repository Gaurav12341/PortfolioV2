"use client";

import { useLayoutEffect, useRef } from "react";
import { SharinganEye, type SharinganHandle } from "@/components/common/sharingan-eye";
import { RIPPLE_PX_PER_MS } from "@/lib/scatter";

/** Flight to / from the centre (ms). */
const FLY_MS = 820;
/** The eye starts turning once it has settled at the centre (ms after lift-off). */
const TURN_AT_MS = FLY_MS + 120;
/** Full Sharingan → Mangekyō turn at speed 1 (matches DURATION in sharingan-eye.tsx). */
const TURN_FULL_MS = 1800;
/** Turns the eye spins through on a full rewind (TURNS in sharingan-eye.tsx). */
const SPIN_TURNS = 2;
const EASE_FLY = "cubic-bezier(0.65, 0, 0.35, 1)";
const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
/** The ripple is drawn at this size (px) and scaled. */
const RIPPLE_BOX = 400;

type Props = {
  /** The button eye's box: where the flight starts and ends. */
  from: DOMRect;
  /** The button eye's progress at lift-off, so the hand-off is seamless. */
  startProgress: number;
  /** "in": fly to the centre and turn. "out": fly home and turn back. */
  phase: "in" | "out";
  /**
   * Where the button eye is now, for the flight home: `from` was measured at
   * lift-off, with the button's hover scale and magnetic pull, which have
   * relaxed if the pointer is elsewhere by then.
   */
  home?: () => DOMRect;
  /** The eye has started turning: blast the page now. */
  onTurn: () => void;
  /** The Mangekyō has formed: open the form. */
  onTransformed: () => void;
  /** Back on the button, with the eye's progress for the hand-off. */
  onReturned: (progress: number) => void;
};

/**
 * Full-screen stage for the collab summon (see collab-mark.tsx).
 *
 *  1. A copy of the eye lifts off the button and glides to the centre at the
 *     same size, while the page behind it goes hazy (blur + a light veil).
 *  2. Settled, it starts turning into the Mangekyō; at that moment a
 *     genjutsu ripple rolls out from it, and `onTurn` fires: each piece of
 *     the page bends as the ripple reaches it, then is thrown
 *     (lib/scatter.ts, same ripple speed).
 *  3. Formed: `onTransformed` opens the form.
 *
 * "out" plays it home. Web Animations only, transforms and opacity.
 */
export function SummonStage({ from, startProgress, phase, home, onTurn, onTransformed, onReturned }: Props) {
  const eye = useRef<SharinganHandle>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const spinBoxRef = useRef<HTMLDivElement>(null);
  const hazeRef = useRef<HTMLDivElement>(null);
  const bloomRef = useRef<HTMLDivElement>(null);
  const rippleRef = useRef<HTMLDivElement>(null);
  const echoRef = useRef<HTMLDivElement>(null);
  /** Same size as on the button: it travels, it doesn't grow. */
  const size = from.width;

  /** Transform that puts the centred eye box exactly over the button's eye. */
  const onButton = (to: DOMRect = from) => {
    const dx = to.left + to.width / 2 - window.innerWidth / 2;
    const dy = to.top + to.height / 2 - window.innerHeight / 2;
    return `translate(${dx}px, ${dy}px)`;
  };

  // keep the latest callbacks without re-running the timelines
  const cb = useRef({ onTurn, onTransformed, onReturned });
  cb.current = { onTurn, onTransformed, onReturned };

  useLayoutEffect(() => {
    const box = boxRef.current!;
    const haze = hazeRef.current!;
    const bloom = bloomRef.current!;
    const ripple = rippleRef.current!;
    const echo = echoRef.current!;
    const timers: number[] = [];
    const anims: Animation[] = [];
    const run = (el: Element, k: Keyframe[], o: KeyframeAnimationOptions) => {
      const a = el.animate(k, { fill: "both", ...o });
      anims.push(a);
      return a;
    };

    /** It has settled at the centre: turn, and roll the ripple out. */
    const turn = () => {
      // it starts turning: a genjutsu ripple rolls out from the eye (the
      // page bends as it passes, see lib/scatter.ts), then a fainter echo
      const R = Math.hypot(window.innerWidth, window.innerHeight) / 2 + 120;
      const rippleMs = R / RIPPLE_PX_PER_MS;
      const grow = (el: HTMLElement, delay: number, peak: number) => {
        // the rings mount hidden (display: none) and only become layers when
        // used: a masked backdrop-filter is costly to set up on WebKit (iPhone)
        el.style.display = "block";
        run(
          el,
          [
            { transform: `scale(${size / RIPPLE_BOX})`, opacity: 0 },
            { opacity: peak, offset: 0.08 },
            { opacity: peak * 0.7, offset: 0.6 },
            { transform: `scale(${(2 * R) / RIPPLE_BOX})`, opacity: 0 },
          ],
          { duration: rippleMs, delay, easing: "linear" },
        );
      };
      grow(ripple, 0, 1);
      grow(echo, 220, 0.55);
      run(bloom, [{ opacity: 0, transform: "scale(0.3)" }, { opacity: 1, transform: "scale(1)" }], { duration: 1200, easing: EASE_OUT });
      cb.current.onTurn();
      eye.current?.go(1, () => cb.current.onTransformed());
    };

    if (phase === "in") {
      eye.current?.jump(startProgress);
      // On a mouse the eye lifts off turned (hover) and spins back in flight
      // (the rewind below). A tap has no hover, so the flight itself spins the
      // turns the rewind doesn't: it always arrives spinning the same way.
      run(box, [{ transform: onButton() }, { transform: "translate(0px, 0px)" }], { duration: FLY_MS, easing: EASE_FLY });
      // The spin is its own animation on an inner element, in steps of at
      // most a quarter turn so WebKit interpolates it on the compositor (it
      // keeps turning even if the main thread is busy).
      const spin = -360 * SPIN_TURNS * (1 - startProgress);
      if (Math.abs(spin) > 1 && spinBoxRef.current) {
        const steps = Math.ceil(Math.abs(spin) / 90);
        run(
          spinBoxRef.current,
          Array.from({ length: steps + 1 }, (_, k) => ({ transform: `rotate(${spin * (1 - k / steps)}deg)` })),
          { duration: FLY_MS, easing: EASE_FLY },
        );
      }
      // the page goes hazy while the eye travels
      run(haze, [{ opacity: 0 }, { opacity: 1 }], { duration: FLY_MS, easing: "ease-out" });

      // It may lift off already part-turned (the button turns on hover):
      // rewind to the plain Sharingan in flight, so the full transformation
      // always plays at the centre.
      if (startProgress > 0) eye.current?.go(0, undefined, (startProgress * TURN_FULL_MS) / (FLY_MS - 60));

      timers.push(window.setTimeout(turn, TURN_AT_MS));
    } else {
      // the form's wipe has closed onto the eye: the page flies back in
      // (collab-mark restores it), the haze lifts, then the eye goes home
      run(bloom, [{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(0.4)" }], { duration: 500, easing: "ease-in" });
      run(haze, [{ opacity: 1 }, { opacity: 0 }], { duration: 700, delay: 250, easing: "ease-in-out" });
      eye.current?.go(0, undefined, 1.6);
      // measure home when the flight starts: the button has settled by then
      timers.push(
        window.setTimeout(() => {
          const fly = run(box, [{ transform: "translate(0px, 0px)" }, { transform: onButton(home?.() ?? from) }], {
            duration: FLY_MS,
            easing: EASE_FLY,
          });
          fly.finished.then(() => cb.current.onReturned(eye.current?.progress() ?? 0)).catch(() => undefined);
        }, 300),
      );
    }

    // Keep where each animation got to (the "out" phase starts from there),
    // then drop it: dev Strict Mode runs this twice, and two flights stacked.
    return () => {
      timers.forEach(clearTimeout);
      anims.forEach((a) => {
        try {
          a.commitStyles();
        } catch {}
        a.cancel();
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per phase
  }, [phase]);

  return (
    <div aria-hidden className="fixed inset-0 z-[150] overflow-hidden">
      {/* haze: the page stays visible behind it, softened */}
      <div
        ref={hazeRef}
        className="absolute inset-0 bg-background/45 backdrop-blur-[5px]"
        style={{ opacity: 0 }}
      />
      <div
        ref={bloomRef}
        className="pointer-events-none absolute inset-0"
        style={{
          opacity: 0,
          background: "radial-gradient(circle at 50% 50%, rgb(200 0 20 / 0.28) 0%, rgb(200 0 20 / 0.1) 16%, transparent 42%)",
        }}
      />
      {/* genjutsu ripple + echo: a band of "heat haze" (blur, a little light and
          colour) that bends what's behind it, expanding from the eye */}
      {[rippleRef, echoRef].map((r, i) => (
        <div
          key={i}
          ref={r}
          className="genjutsu-ripple pointer-events-none absolute left-1/2 top-1/2 rounded-full"
          style={{ width: RIPPLE_BOX, height: RIPPLE_BOX, marginLeft: -RIPPLE_BOX / 2, marginTop: -RIPPLE_BOX / 2, opacity: 0, display: "none" }}
        />
      ))}
      <div
        ref={boxRef}
        className="absolute left-1/2 top-1/2 will-change-transform"
        style={{ width: size, height: size, marginLeft: -size / 2, marginTop: -size / 2, transform: onButton() }}
      >
        <div ref={spinBoxRef} className="size-full will-change-transform">
          <SharinganEye ref={eye} preload className="size-full" />
        </div>
      </div>
    </div>
  );
}
