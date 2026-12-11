"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { sequence, type SequenceTier } from "@/content/sequence";
import { aboutIntro } from "@/content/about";
import { Sparkle } from "@/components/common/sparkle";
import { useReducedMotionSafe } from "@/hooks/use-reduced-motion-safe";
import { getLenis, scrollGateAt, scrollToTarget, setScrollGate } from "@/lib/scroll";
import { setNavHidden } from "@/lib/nav-visibility";

gsap.registerPlugin(ScrollTrigger);

/**
 * Phone-shaped screens (3:4 or taller) get the `m` tier: 3:4 strips cut
 * from the 4K masters at each frame's focal point, so a phone draws a
 * high-res slice instead of a stretched full frame. Every layer uses the
 * same cover maths, so the strips land on the same pixels.
 */
const STRIP_QUERY = "(max-aspect-ratio: 3/4)";

/** object-fit: cover geometry for an sw×sh source in a W×H box, with a focal point. */
function cover(W: number, H: number, sw: number, sh: number, focalX: number, focalY = 0.5) {
  const s = Math.max(W / sw, H / sh);
  const dw = sw * s;
  const dh = sh * s;
  return { s, dw, dh, ox: (W - dw) * focalX, oy: (H - dh) * focalY };
}

/**
 * Size tier for this screen: the device-pixel width a 16:9 frame is drawn
 * at (the canvas bleeds 16px each side; DPR is capped at 2 like the canvas).
 */
function pickTier(): { tier: SequenceTier; fourK: boolean } {
  if (window.matchMedia(STRIP_QUERY).matches) return { tier: "m", fourK: false };
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = window.innerWidth + 32;
  const H = window.innerHeight + 32;
  const need = Math.max(W, (H * 16) / 9) * dpr;
  return { tier: need <= sequence.tierMaxPx.d ? "d" : "xl", fourK: need > sequence.tierMaxPx.xl };
}

/** Quadratic ease-out, matching the pan in scripts/make-pan-frames.cjs. */
const easeOutQuad = (t: number) => 1 - (1 - t) * (1 - t);

/**
 * Vertical crop focal point for frame i (only matters on screens wider than
 * 16:9): bottom-weighted for the hand sign so the fingertips stay in frame,
 * easing across the pan to the portrait's anchor (near the top: the head).
 */
function focalYFor(i: number) {
  return sequence.handFocalY + (sequence.portraitFocalY - sequence.handFocalY) * panEase(i);
}

/** 0 before the pan, easing to 1 on the portrait frame. */
function panEase(i: number) {
  const from = sequence.panStart - 1;
  return easeOutQuad(Math.min(1, Math.max(0, (i - from) / (sequence.frameCount - 1 - from))));
}

/** Left offset of a cover-fitted image nudged `shift` px right, without uncovering the left edge. */
function shiftedLeft(W: number, dw: number, ox: number, shift: number) {
  return Math.min(0, Math.max(W - dw, ox + shift));
}

/** 0–1 strength of the whip-pan speed lines on frame i. */
function speedLineStrength(i: number) {
  const { from, peak, holdTo, to } = sequence.effects.speedLines;
  if (i <= from || i >= to) return 0;
  if (i < peak) return (i - from) / (peak - from);
  if (i <= holdTo) return 1;
  return 1 - (i - holdTo) / (to - holdTo);
}

/**
 * Anime speed lines: thin horizontal streaks, tapered at both ends, mostly
 * white with a few in the brand red. Random every call, so they flicker
 * frame to frame like hand-drawn ones.
 */
function drawSpeedLines(ctx: CanvasRenderingContext2D, W: number, H: number, k: number) {
  if (k <= 0) return;
  const n = Math.round(sequence.effects.speedLines.count * (0.5 + 0.5 * k));
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (let j = 0; j < n; j++) {
    const y = Math.random() * H;
    const len = W * (0.25 + Math.random() * 0.55) * (0.6 + 0.4 * k);
    const x = Math.random() * W - len * 0.3;
    const red = Math.random() < 0.18;
    const a = (red ? 0.55 : 0.32 + Math.random() * 0.3) * k;
    const g = ctx.createLinearGradient(x, 0, x + len, 0);
    const c = red ? "251,59,100" : "255,250,245";
    g.addColorStop(0, `rgba(${c},0)`);
    g.addColorStop(0.5, `rgba(${c},${a})`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    // mostly hairlines, a few heavy strokes (squared random skews thin)
    const h = 0.75 + Math.random() ** 2 * (red ? 2 : 4.5);
    ctx.fillRect(x, y - h / 2, len, h);
  }
  ctx.restore();
}

/**
 * Scroll sequence (PHASES.md · Phase 5). The stage is CSS-sticky inside a
 * tall wrapper (robust with Lenis and flex parents); ScrollTrigger only
 * reports progress across the wrapper.
 *
 *  0 → framesEnd   scrolling in plays every frame as a clip at a steady fps
 *                  (not scrubbed): the hand sign, then a whip-pan that eases
 *                  to a stop on the portrait (the last frame is the portrait
 *                  itself). Scrolling back up rewinds it.
 *  framesEnd → 1   the live portrait layer takes over (pixel-identical to the
 *                  last frame), slow push-in + parallax (scroll and pointer),
 *                  the about intro fades in, then the pin releases.
 *
 * A scroll gate holds the visitor at the end of the pin until the clip and
 * the intro have fully played, so a fast flick can't skip them. The "Keep
 * scrolling" hint shows whenever the clip isn't playing: before it, and
 * from the moment it ends until the pin releases.
 *
 * Frame 0 loads first; the rest stream in progressively and the canvas
 * shows the nearest loaded frame meanwhile. Reduced motion: the portrait
 * and intro render statically with no pin.
 */
export default function AboutScrollSection() {
  const reduce = useReducedMotionSafe();
  /** Tall outer wrapper: its extra height is the pinned scroll distance. */
  const wrapRef = useRef<HTMLDivElement>(null);
  /** Sticky viewport-sized stage inside it. */
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const portraitRef = useRef<HTMLDivElement>(null);
  const shadeRef = useRef<HTMLDivElement>(null);
  const pushRef = useRef<HTMLDivElement>(null);
  const bgLayerRef = useRef<HTMLDivElement>(null);
  const subjectLayerRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const framesRef = useRef<(HTMLImageElement | undefined)[]>([]);
  const currentRef = useRef(0);
  /**
   * Pointer parallax handoff: it only runs while the portrait layer is
   * showing, and measures the pointer relative to where it was when the
   * portrait appeared, so the portrait starts exactly on the last frame and
   * only moves when the mouse does.
   */
  const parallaxRef = useRef({ shown: false, origin: null as null | { x: number; y: number }, reset: () => {} });
  /** null until mounted (the screen decides it), so nothing loads at the wrong size. */
  const [tiering, setTier] = useState<{ tier: SequenceTier; fourK: boolean } | null>(null);
  const tier = tiering?.tier;
  const fourK = tiering?.fourK ?? false;
  /** Phone-shaped screen: strips, focal point eases to the face, no pointer parallax. */
  const mobile = tier === "m";

  /** Desktop: the portrait's left edge in px (matches the canvas's last frame), null = centred. */
  const [portraitLeft, setPortraitLeft] = useState<number | null>(null);
  useEffect(() => {
    const section = sectionRef.current;
    if (mobile || !tier || !section) {
      setPortraitLeft(null);
      return;
    }
    const measure = () => {
      // the layer bleeds 16px each side; desktop portraits are 16:9
      const W = section.clientWidth + 32;
      const H = section.clientHeight + 32;
      const { dw, ox } = cover(W, H, 16, 9, 0.5);
      setPortraitLeft(Math.round(shiftedLeft(W, dw, ox, sequence.portraitShiftPx)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(section);
    return () => ro.disconnect();
  }, [mobile, tier]);

  useEffect(() => {
    // Switching shape (strip ↔ full frame) always re-tiers; within full
    // frames only upgrade, so resizing a window never reloads smaller frames.
    const update = () =>
      setTier((cur) => {
        const next = pickTier();
        if (!cur) return next;
        if (next.tier === "m" || cur.tier === "m") return next.tier === cur.tier && next.fourK === cur.fourK ? cur : next;
        const tierUp = cur.tier === "xl" ? "xl" : next.tier;
        const fourKUp = cur.fourK || next.fourK;
        return tierUp === cur.tier && fourKUp === cur.fourK ? cur : { tier: tierUp, fourK: fourKUp };
      });
    update();
    let t = 0;
    const onResize = () => {
      clearTimeout(t);
      t = window.setTimeout(update, 250);
    };
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  /* ── frame loading + drawing ─────────────────────────────────────────── */
  const draw = (index: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const frames = framesRef.current;
    // nearest loaded frame at or below the requested one, else any loaded
    let img: HTMLImageElement | undefined;
    for (let i = index; i >= 0 && !img; i--) img = frames[i]?.complete ? frames[i] : undefined;
    for (let i = index + 1; i < frames.length && !img; i++) img = frames[i]?.complete ? frames[i] : undefined;
    if (!img) return;

    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    // centred horizontally everywhere: the phone (m) images are framed for a centred crop
    const { dw, dh, ox: ox0, oy } = cover(W, H, img.naturalWidth, img.naturalHeight, 0.5, focalYFor(index));
    const ox = mobile ? ox0 : shiftedLeft(W, dw, ox0, sequence.portraitShiftPx * panEase(index));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(img, ox, oy, dw, dh);
    drawSpeedLines(ctx, W, H, speedLineStrength(index));
  };

  useEffect(() => {
    if (reduce || !tier) return;
    const n = sequence.frameCount;
    const frames: (HTMLImageElement | undefined)[] = new Array(n);
    framesRef.current = frames;
    let cancelled = false;

    const load = (i: number) =>
      new Promise<void>((resolve) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          // Decode off the main thread before the frame can be drawn, so the
          // clip never stalls on a decode mid-play.
          const ready = img.decode ? img.decode().catch(() => {}) : Promise.resolve();
          ready.then(() => {
            if (cancelled) return resolve();
            frames[i] = img;
            // repaint if this frame is the one (or closer to the one) on screen
            if (Math.abs(i - currentRef.current) <= 2 || i === 0) draw(currentRef.current);
            resolve();
          });
        };
        img.onerror = () => resolve();
        // first + last frame are on screen longest: full 4K on 4K screens
        img.src = sequence.frame(i, fourK && (i === 0 || i === n - 1) ? "4k" : tier);
      });

    // frame 0 first, then the rest 4 at a time
    const start = async () => {
      await load(0);
      const queue = Array.from({ length: n - 1 }, (_, k) => k + 1);
      const worker = async () => {
        while (queue.length && !cancelled) await load(queue.shift()!);
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
    };

    // Don't compete with the hero on first load: start once the page has
    // loaded and the main thread is idle, or earlier if the visitor scrolls
    // toward the section.
    let started = false;
    let cancelIdle = () => {};
    const kick = () => {
      if (started || cancelled) return;
      started = true;
      io?.disconnect();
      start();
    };
    const io =
      "IntersectionObserver" in window && wrapRef.current
        ? new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && kick(), { rootMargin: "10% 0px" })
        : null;
    if (wrapRef.current) io?.observe(wrapRef.current);
    const onLoad = () => {
      if (typeof window.requestIdleCallback === "function") {
        const id = window.requestIdleCallback(kick, { timeout: 2000 });
        cancelIdle = () => window.cancelIdleCallback(id);
      } else {
        const id = setTimeout(kick, 200); // Safari < 18 has no requestIdleCallback
        cancelIdle = () => clearTimeout(id);
      }
    };
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad, { once: true });

    return () => {
      cancelled = true;
      io?.disconnect();
      window.removeEventListener("load", onLoad);
      cancelIdle();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tier, fourK, reduce]);

  /* ── scroll timeline ─────────────────────────────────────────────────── */
  useGSAP(
    () => {
      // wait until the screen has picked its tier (phone vs desktop framing)
      if (reduce || !tier || !sectionRef.current) return;
      const { framesEnd, introStart } = sequence.phases;
      const last = sequence.frameCount - 1;

      // The live portrait layer (push-in, parallax) shows only on the last
      // frame, which is the same image, so the handoff is invisible.
      const setPortrait = (i: number) => {
        const show = i >= last;
        if (portraitRef.current) portraitRef.current.style.visibility = show ? "visible" : "hidden";
        const px = parallaxRef.current;
        if (show !== px.shown) {
          px.shown = show;
          px.origin = null;
          if (!show) px.reset();
        }
      };
      setPortrait(0);

      /* Seal accent: chakra flash + shockwave ring + a short camera shake. */
      const seal = sequence.effects.seal;
      const playSeal = () => {
        const fl = flashRef.current;
        const ring = ringRef.current;
        const cv = canvasRef.current;
        if (fl) {
          gsap.killTweensOf(fl);
          gsap.fromTo(fl, { opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1, duration: 0.07, ease: "power2.out" });
          gsap.to(fl, { opacity: 0, scale: 1.15, duration: 0.55, delay: 0.07, ease: "power2.out" });
        }
        if (ring) {
          gsap.killTweensOf(ring);
          gsap.fromTo(ring, { opacity: 0.9, scale: 0.15, xPercent: -50, yPercent: -50 }, { opacity: 0, scale: 2.4, duration: 0.6, ease: "expo.out" });
        }
        if (cv) {
          gsap.killTweensOf(cv);
          const shake = gsap.timeline({ onComplete: () => void gsap.set(cv, { x: 0, y: 0 }) });
          [[-4, 2], [3, -3], [-2, 2], [1, -1]].forEach(([x, y]) => shake.to(cv, { x, y, duration: 0.04, ease: "none" }));
          shake.to(cv, { x: 0, y: 0, duration: 0.06, ease: "power2.out" });
        }
      };

      const showFrame = (i: number) => {
        const prev = currentRef.current;
        if (i === prev) return;
        currentRef.current = i;
        draw(i);
        setPortrait(i);
        // only while actually playing (not a jump, e.g. reloading mid-page)
        if (forward && prev < seal.frame && i >= seal.frame && i - prev <= 3) playSeal();
        if (forward && prev < navOutFrame && i >= navOutFrame && i - prev <= 3) navCrossed = true;
      };

      /* The navbar leaves once the fingers rise (turning to ash when the clip
         plays through that frame, sliding up otherwise, e.g. re-entering from
         below) and comes back once the portrait scrolls away or the clip rewinds. */
      const navOutFrame = sequence.effects.navOut.frame;
      let navCrossed = false;
      let navHidden = false;
      const syncNav = () => {
        // stays gone until the portrait is mostly scrolled away (the pin ends
        // while it still fills the screen)
        const y = window.scrollY;
        const inView = y >= st.start && y < st.end + window.innerHeight * 0.6;
        const want = inView && currentRef.current >= navOutFrame;
        if (want !== navHidden) {
          navHidden = want;
          setNavHidden(want, navCrossed ? "dissolve" : "slide");
        }
        navCrossed = false;
      };

      /* Clip state: `f` is the (fractional) frame, advanced by time, not scroll. */
      const { fps, playAt, reverseAt } = sequence.cutscene;
      let f = 0;
      let forward = false;
      const setForward = (v: boolean) => {
        forward = v;
      };
      /** Hint hidden only while the clip plays (it would compete with it). */
      let hintShown = true;
      const syncHint = () => {
        const show = !(forward && f < last);
        if (show === hintShown || !hintRef.current) return;
        hintShown = show;
        gsap.to(hintRef.current, { opacity: show ? 1 : 0, duration: show ? 0.6 : 0.3, delay: show ? 0.3 : 0, overwrite: true });
      };

      // Paused: the ticker below plays it toward the scroll position.
      const tl = gsap.timeline({ paused: true, defaults: { ease: "none" } });

      tl.fromTo(shadeRef.current, { opacity: 0 }, { opacity: 1, duration: introStart + 0.1 - framesEnd }, framesEnd)
        .fromTo(
          pushRef.current,
          // anchored at the top edge: the art has no room above the head, so
          // the push-in grows down and sideways and never lifts the head out
          { scale: 1, y: 0, transformOrigin: "50% 0%" },
          { scale: sequence.zoom, y: 0, duration: 1 - framesEnd, ease: "none" },
          framesEnd,
        );

      if (subjectLayerRef.current) {
        tl.fromTo(subjectLayerRef.current, { y: 0 }, { y: -sequence.parallaxPx, duration: 1 - framesEnd }, framesEnd);
      }

      const lines = textRef.current?.querySelectorAll<HTMLElement>("[data-line]");
      if (lines?.length) {
        tl.fromTo(
          lines,
          { opacity: 0, y: 16 },
          // total stagger is capped so the timeline still ends at 1 (introStart + 0.1 + 0.1)
          { opacity: 1, y: 0, duration: 0.1, stagger: { amount: 1 - introStart - 0.1 }, ease: "power2.out" },
          introStart,
        );
      }

      /* The portrait timeline follows the scroll with smoothing and a speed
         cap; it is held at framesEnd until the clip has finished. */
      const follow = window.matchMedia("(pointer: coarse)").matches ? sequence.follow.touch : sequence.follow.desktop;
      let target = 0;
      let dir = 1;
      let synced = false;
      const { rampS, maxStart } = sequence.handoff;
      let sinceEnd = 0;
      /**
       * Scroll progress where the portrait phase starts. Set when the clip
       * finishes (to wherever the scroll is by then), so the push-in and text
       * follow only the scrolling done after the clip, and nothing moves on
       * its own when the clip ends. Capped by maxStart so there's always
       * scroll left for the text.
       */
      let t0: number = framesEnd;
      let done = false;
      const st = ScrollTrigger.create({
        trigger: wrapRef.current,
        start: "top top",
        end: "bottom bottom",
        onUpdate: (self) => {
          target = self.progress;
          dir = self.direction;
        },
        onRefresh: (self) => {
          target = self.progress;
          // First layout (or a reload mid-page): start where the page is.
          if (!synced) {
            synced = true;
            if (target > playAt) {
              f = last;
              done = true;
              sinceEnd = rampS;
              setForward(true);
              showFrame(last);
            }
            tl.progress(target);
          }
        },
      });
      const tick = (_time: number, deltaMs: number) => {
        const dt = Math.min(deltaMs, 100) / 1000;
        const cur = tl.progress();

        // Direction of the clip: scrolling down into the section plays it,
        // scrolling back up into the clip zone rewinds it.
        if (dir > 0 && target > playAt) setForward(true);
        else if (dir < 0 && target < (done ? Math.max(reverseAt, t0) : reverseAt)) setForward(false);

        if (forward && f < last) {
          const nf = Math.min(last, f + fps * dt);
          // stall (rather than skip) if the next frame hasn't loaded yet
          if (framesRef.current[Math.floor(nf)]) f = nf;
        } else if (!forward && f > 0 && cur <= framesEnd + 1e-4) {
          // rewind only once the portrait is back at its starting framing
          f = Math.max(0, f - fps * dt);
        }
        showFrame(forward ? Math.floor(f) : Math.ceil(f));
        syncHint();
        syncNav();

        // Handoff: the pan has just eased to a stop, so the push-in starts
        // from rest and accelerates (ease-in on its speed) rather than
        // jumping straight to full catch-up speed.
        if (f >= last) sinceEnd = Math.min(sinceEnd + dt, rampS);
        else sinceEnd = 0;
        const t = sinceEnd / rampS;
        const ramp = t * t * (3 - 2 * t);

        const isDone = f >= last;
        if (isDone && !done) t0 = Math.min(Math.max(target, framesEnd), maxStart);
        done = isDone;
        const goal =
          isDone && forward
            ? target <= t0
              ? framesEnd
              : framesEnd + ((target - t0) / (1 - t0)) * (1 - framesEnd)
            : Math.min(target, framesEnd);
        const gap = goal - cur;
        if (Math.abs(gap) < 1e-4) {
          if (gap !== 0) tl.progress(goal);
          return;
        }
        const k = gap > 0 ? Math.max(ramp, 0.02) : 1;
        const maxStep = follow.maxRate * dt * k;
        const step = gap * (1 - Math.exp(-dt / follow.lag)) * k;
        tl.progress(cur + Math.max(-maxStep, Math.min(maxStep, step)));
      };
      gsap.ticker.add(tick);

      /* Scroll gate: the end of the pin holds until everything has played.
         Wheel and touch drags are held in Lenis (lib/scroll); this catches
         the rest (keyboard, phone momentum, no Lenis) by snapping back. */
      setScrollGate({ end: () => st.end, closed: () => f < last || tl.progress() < 0.995 });
      let lastY = window.scrollY;
      const onScroll = () => {
        const y = window.scrollY;
        const at = scrollGateAt(lastY);
        // A jump of more than a screen in one event is navigation (a /#work
        // link, find-in-page, focus moving), not a flick: let it through.
        const jump = y - lastY > window.innerHeight;
        if (at !== null && y > at + 1 && !jump) {
          const lenis = getLenis();
          if (lenis) lenis.scrollTo(at, { immediate: true, force: true });
          else window.scrollTo(0, at);
          lastY = at;
          return;
        }
        lastY = y;
      };
      window.addEventListener("scroll", onScroll, { passive: true });

      draw(currentRef.current);
      const onResize = () => draw(currentRef.current);
      window.addEventListener("resize", onResize);
      return () => {
        gsap.ticker.remove(tick);
        if (navHidden) setNavHidden(false);
        st.kill();
        setScrollGate(null);
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", onResize);
      };
    },
    // revertOnUpdate: without it a re-run (e.g. the tier resolving to phone)
    // left the previous run's ticker + ScrollTrigger alive, drawing with stale framing
    { scope: wrapRef, dependencies: [reduce, mobile, !!tier], revertOnUpdate: true },
  );

  /* ── pointer parallax on the portrait (desktop, fine pointer) ────────── */
  useEffect(() => {
    if (reduce || mobile) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const section = sectionRef.current;
    if (!section) return;

    const target = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };
    let raf = 0;
    const pr = parallaxRef.current;
    pr.reset = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      target.x = target.y = cur.x = cur.y = 0;
      if (bgLayerRef.current) bgLayerRef.current.style.translate = "";
      if (subjectLayerRef.current) subjectLayerRef.current.style.translate = "";
    };
    const tick = () => {
      cur.x += (target.x - cur.x) * 0.08;
      cur.y += (target.y - cur.y) * 0.08;
      const px = sequence.parallaxPx;
      const bg = bgLayerRef.current;
      const subj = subjectLayerRef.current;
      // background trails the subject → depth
      const k = subj ? sequence.portrait.bgDepth : 1;
      if (bg) bg.style.translate = `${cur.x * px * k}px ${cur.y * px * k}px`;
      if (subj) subj.style.translate = `${cur.x * px}px ${cur.y * px}px`;
      raf = Math.abs(target.x - cur.x) + Math.abs(target.y - cur.y) > 0.001 ? requestAnimationFrame(tick) : 0;
    };
    const onMove = (e: PointerEvent) => {
      const r = section.getBoundingClientRect();
      if (!pr.shown || e.clientY < r.top || e.clientY > r.bottom) return;
      if (!pr.origin) pr.origin = { x: e.clientX, y: e.clientY };
      // relative to where the pointer was at the handoff (half the stage = full shift)
      const clamp = (v: number) => Math.max(-1, Math.min(1, v));
      target.x = clamp(((e.clientX - pr.origin.x) / r.width) * 2);
      target.y = clamp(((e.clientY - pr.origin.y) / r.height) * 2);
      if (!raf) raf = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      pr.reset();
      pr.reset = () => {};
    };
  }, [reduce, mobile]);

  const portraitSrc = tier ? sequence.portraitSrc(fourK ? "4k" : tier) : undefined;
  /** Where the seal accent centres: the hands on frame seal.frame, which sit higher in the wide frames. */
  const sealAt = mobile ? sequence.effects.seal.at : sequence.effects.seal.atWide;
  const subject = sequence.portrait.subject;
  const objectPosition = `${portraitLeft === null ? "50%" : `${portraitLeft}px`} ${sequence.portraitFocalY * 100}%`;
  /** Intro lines start hidden and are faded in by the timeline. */
  const hidden = reduce ? undefined : { opacity: 0 };

  return (
    <div
      ref={wrapRef}
      className="relative w-full"
      style={{ height: reduce ? undefined : `${100 + (mobile ? sequence.scrollVhMobile : sequence.scrollVh)}svh` }}
    >
    <section
      ref={sectionRef}
      aria-label="About intro"
      className={`${reduce ? "relative" : "sticky top-0"} h-svh w-full overflow-hidden bg-[#0b0a0d] text-[#f2eef0]`}
    >
      {/* Frames. Bleeds 16px like the portrait layers so the last frame and
          the live portrait share the exact same geometry. */}
      {!reduce && <canvas ref={canvasRef} aria-hidden className="absolute -inset-4 h-[calc(100%+2rem)] w-[calc(100%+2rem)]" />}

      {/* Seal accent: chakra flash + shockwave ring, centred on the hands */}
      {!reduce && (
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden mix-blend-screen">
          <div
            ref={flashRef}
            className="absolute inset-0"
            style={{
              opacity: 0,
              transformOrigin: `${sealAt.x * 100}% ${sealAt.y * 100}%`,
              backgroundImage: `radial-gradient(circle at ${sealAt.x * 100}% ${sealAt.y * 100}%, rgb(255 244 240 / 0.85) 0%, rgb(251 59 100 / 0.5) 14%, rgb(251 59 100 / 0.14) 34%, transparent 58%)`,
            }}
          />
          <div
            ref={ringRef}
            className="absolute aspect-square w-[42vmin] rounded-full border-2 border-[#fb3b64] shadow-[0_0_24px_rgb(251_59_100/0.8),inset_0_0_18px_rgb(251_59_100/0.6)]"
            style={{ opacity: 0, left: `${sealAt.x * 100}%`, top: `${sealAt.y * 100}%` }}
          />
        </div>
      )}

      {/* Portrait: takes over from the canvas on the last frame (static under reduced motion) */}
      <div ref={portraitRef} className="absolute inset-0" style={reduce ? undefined : { visibility: "hidden" }}>
        <div ref={pushRef} className="absolute inset-0 will-change-transform">
          <div ref={bgLayerRef} className="absolute -inset-4">
            <img src={portraitSrc} alt={sequence.portrait.alt} className="h-full w-full object-cover" style={{ objectPosition }} decoding="async" />
          </div>
          {subject && (
            <div ref={subjectLayerRef} className="pointer-events-none absolute -inset-4">
              <img
                src={mobile ? subject.mobile : subject.desktop}
                alt=""
                aria-hidden
                className="h-full w-full object-cover"
                style={{ objectPosition }}
                decoding="async"
              />
            </div>
          )}
        </div>
      </div>

      {/* Shade (fades in after the pan). Desktop: a full-width left → right
          darkening, near-black under the text and still ~30% in the middle,
          as in the reference. Phones: from the bottom, under the text. */}
      <div ref={shadeRef} aria-hidden className="pointer-events-none absolute inset-0" style={reduce ? undefined : { opacity: 0 }}>
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/10 short:via-black/65 short:to-black/30 md:hidden" />
        <div
          className="absolute inset-0 hidden md:block"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgb(0 0 0 / 0.72) 0%, rgb(0 0 0 / 0.62) 20%, rgb(0 0 0 / 0.5) 32%, rgb(0 0 0 / 0.32) 50%, rgb(0 0 0 / 0.12) 78%, rgb(0 0 0 / 0) 95%)",
          }}
        />
      </div>

      {/* Scroll hint */}
      {!reduce && (
        <div ref={hintRef} aria-hidden className="pointer-events-none absolute inset-x-0 bottom-8 flex flex-col items-center gap-2.5 short:bottom-4">
          <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/85 [text-shadow:0_1px_6px_rgb(0_0_0/0.8)]">Keep scrolling</span>
          <span className="relative h-9 w-px overflow-hidden bg-white/25">
            <span className="absolute inset-x-0 top-0 h-1/3 bg-brand [animation:scroll-cue_2.2s_cubic-bezier(0.22,1,0.36,1)_infinite]" />
          </span>
        </div>
      )}

      {/* Skip: for visitors who came for the work. A programmatic scroll, so
          the scroll gate lets it straight through. */}
      {!reduce && (
        <a
          href="#work"
          onClick={(e) => {
            e.preventDefault();
            scrollToTarget("#work");
          }}
          className="group absolute bottom-7 right-4 z-10 inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/45 px-3.5 py-2 font-mono text-[10px] uppercase tracking-[0.22em] text-white/75 transition-colors hover:border-brand/70 hover:text-white focus-visible:border-brand focus-visible:text-white short:bottom-3 md:bottom-8 md:right-8"
        >
          Skip to work
          <span aria-hidden className="transition-transform duration-300 group-hover:translate-y-0.5">↓</span>
        </a>
      )}

      {/* About intro */}
      {/* Phones: bottom, over the bottom shade. Desktop: matches the reference
          layout, sized in vw so it holds its proportions at any width: bracket
          box from 3.75vw to ~32vw, vertically centred. */}
      <div ref={textRef} className="absolute inset-0 flex items-end md:items-center">
        <div className="w-full px-4 pb-24 short:pb-[4.5rem] md:w-auto md:px-0 md:pb-0 md:pl-[3.75vw]">
          <div className="relative max-w-xl p-6 short:px-5 short:py-4 md:w-[max(28.5vw,23rem)] md:max-w-none md:px-[max(2vw,1.5rem)] md:py-[max(2.1vw,1.5rem)]">
            {/* Corner brackets */}
            {(["left-0 top-0 border-l border-t", "right-0 top-0 border-r border-t", "bottom-0 left-0 border-b border-l", "bottom-0 right-0 border-b border-r"] as const).map(
              (pos) => (
                <span key={pos} data-line aria-hidden className={`absolute h-8 w-8 border-brand/60 ${pos}`} style={hidden} />
              ),
            )}

            <p data-line className="mb-5 font-mono text-[11px] uppercase tracking-[0.3em] text-brand short:mb-2.5 md:mb-[1.2vw] md:text-[clamp(10px,0.6vw,13px)]" style={hidden}>
              <span className="inline-flex items-center gap-[0.6em]"><Sparkle />{aboutIntro.kicker}<Sparkle /></span>
            </p>

            <h2 data-line className="mb-5 text-3xl font-bold leading-[1.08] text-white short:mb-3 short:text-[26px] sm:text-4xl md:mb-[1.3vw] md:leading-[1.02] md:text-[clamp(1.75rem,2.6vw,3.75rem)]" style={hidden}>
              {/* Desktop: two fixed lines, as in the reference (headings use balanced wrapping otherwise) */}
              <span className="md:block md:whitespace-nowrap">{aboutIntro.headline.before}</span>{" "}
              <span className="md:block md:whitespace-nowrap">
                <em className="font-normal text-brand" style={{ fontFamily: "'DM Serif Display', Georgia, serif" }}>
                  {aboutIntro.headline.emphasis}
                </em>{" "}
                {aboutIntro.headline.after}
              </span>
            </h2>

            <p data-line className="mb-6 max-w-md text-sm leading-relaxed text-white/70 short:mb-3.5 short:text-[13px] sm:text-base md:mb-[1.5vw] md:max-w-[max(23vw,18rem)] md:leading-[1.55] md:text-[clamp(0.8125rem,0.82vw,1.15rem)]" style={hidden}>
              {aboutIntro.line}
            </p>

            <div data-line aria-hidden className="mb-6 h-px w-24 bg-gradient-to-r from-brand to-transparent short:mb-3.5 md:mb-[1.4vw] md:w-[4.2vw]" style={hidden} />

            <ul data-line className="mb-8 flex flex-wrap items-center gap-3 short:mb-4 md:mb-[1.6vw] md:gap-[0.6vw]" style={hidden}>
              {aboutIntro.disciplines.map((d, i) => (
                <li key={d} className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-white/60 md:gap-[0.6vw] md:text-[clamp(9px,0.5vw,11px)]">
                  {i !== 0 && <span aria-hidden className="h-1 w-1 rounded-full bg-brand" />}
                  {d}
                </li>
              ))}
            </ul>

            <p data-line style={hidden}>
              <span className="font-mono text-xs uppercase tracking-[0.25em] text-white md:text-[clamp(10px,0.56vw,12px)]">{aboutIntro.status}</span>{" "}
              <Sparkle className="text-brand" />
            </p>
          </div>
        </div>
      </div>
    </section>
    </div>
  );
}
