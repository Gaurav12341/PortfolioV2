"use client";

import { useEffect, useRef, useState } from "react";
import { getLenis, markProgrammaticScroll } from "@/lib/scroll";

/** Thumb box (px). The kunai is drawn in a 16×64 viewBox, scaled up 1.125×. */
const THUMB_W = 18;
const THUMB_H = 72;
/** Track inset from the top and bottom of the viewport (px). */
const INSET = 10;

/**
 * Kunai scrollbar (desktop / fine pointer only). Replaces the native
 * scrollbar with a thin track and a kunai thumb that points the way you're
 * scrolling, with a short crimson trail behind it.
 *
 * It behaves like a scrollbar: drag the kunai, or click the track to jump
 * there. Keyboard, wheel and touch scrolling are untouched (it only reads
 * the scroll position). The native bar is hidden through the `kunai-scroll`
 * class on <html>, added here, so without JS the native bar stays.
 *
 * Per-frame work is a transform write on scroll (rAF-batched), no React
 * renders. Touch devices keep their native overlay scrollbars.
 */
export default function KunaiScrollbar() {
  const [enabled, setEnabled] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const kunaiRef = useRef<SVGSVGElement>(null);
  const trailRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setEnabled(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    root.classList.add("kunai-scroll");

    const track = trackRef.current!;
    const thumb = thumbRef.current!;
    const kunai = kunaiRef.current!;
    const trail = trailRef.current!;

    const maxScroll = () => Math.max(0, root.scrollHeight - window.innerHeight);
    const travel = () => Math.max(0, track.clientHeight - THUMB_H);

    let lastY = window.scrollY;
    let up = false;
    let raf = 0;
    let idle = 0;

    const paint = () => {
      raf = 0;
      const max = maxScroll();
      track.style.display = max < 8 ? "none" : "";
      const y = window.scrollY;
      const p = max ? Math.min(1, Math.max(0, y / max)) : 0;
      const top = p * travel();
      thumb.style.transform = `translate3d(0, ${top}px, 0)`;

      // point the way we're going (ignore sub-pixel jitter)
      if (Math.abs(y - lastY) > 2) {
        const nowUp = y < lastY;
        if (nowUp !== up) {
          up = nowUp;
          kunai.style.transform = up ? "rotate(180deg)" : "";
          track.dataset.up = String(up);
        }
        lastY = y;
      }

      // trail: from the blade's tip back toward where it came from
      trail.style.transform = up
        ? `translate3d(0, ${top + THUMB_H - 6}px, 0)`
        : `translate3d(0, ${Math.max(0, top - 54)}px, 0)`;
      track.dataset.moving = "true";
      window.clearTimeout(idle);
      idle = window.setTimeout(() => (track.dataset.moving = "false"), 400);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };

    /* drag the kunai */
    let dragOffset = 0;
    const scrollToThumbTop = (topPx: number, immediate: boolean) => {
      const t = travel();
      const p = t ? Math.min(1, Math.max(0, topPx / t)) : 0;
      const y = p * maxScroll();
      const lenis = getLenis();
      markProgrammaticScroll(1200);
      if (lenis) lenis.scrollTo(y, { immediate, duration: immediate ? undefined : 0.9 });
      else window.scrollTo({ top: y, behavior: immediate ? "auto" : "smooth" });
    };
    const onThumbDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      thumb.setPointerCapture(e.pointerId);
      dragOffset = e.clientY - thumb.getBoundingClientRect().top;
      track.dataset.dragging = "true";
    };
    const onThumbMove = (e: PointerEvent) => {
      if (track.dataset.dragging !== "true") return;
      const trackTop = track.getBoundingClientRect().top;
      scrollToThumbTop(e.clientY - trackTop - dragOffset, true);
    };
    const onThumbUp = (e: PointerEvent) => {
      track.dataset.dragging = "false";
      if (thumb.hasPointerCapture(e.pointerId)) thumb.releasePointerCapture(e.pointerId);
    };
    /* click the track: glide there, centring the kunai on the click */
    const onTrackDown = (e: PointerEvent) => {
      if (e.button !== 0 || e.target === thumb || thumb.contains(e.target as Node)) return;
      const trackTop = track.getBoundingClientRect().top;
      scrollToThumbTop(e.clientY - trackTop - THUMB_H / 2, false);
    };

    thumb.addEventListener("pointerdown", onThumbDown);
    thumb.addEventListener("pointermove", onThumbMove);
    thumb.addEventListener("pointerup", onThumbUp);
    thumb.addEventListener("pointercancel", onThumbUp);
    track.addEventListener("pointerdown", onTrackDown);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // page height changes as sections hydrate / lazy content loads
    const ro = new ResizeObserver(schedule);
    ro.observe(document.body);
    paint();
    track.dataset.moving = "false";

    return () => {
      root.classList.remove("kunai-scroll");
      cancelAnimationFrame(raf);
      window.clearTimeout(idle);
      ro.disconnect();
      thumb.removeEventListener("pointerdown", onThumbDown);
      thumb.removeEventListener("pointermove", onThumbMove);
      thumb.removeEventListener("pointerup", onThumbUp);
      thumb.removeEventListener("pointercancel", onThumbUp);
      track.removeEventListener("pointerdown", onTrackDown);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div
      ref={trackRef}
      aria-hidden
      data-cursor="hover"
      className="kunai-track group fixed right-0 z-[55] w-5 cursor-pointer select-none"
      style={{ top: INSET, bottom: INSET }}
    >
      {/* rail */}
      <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line-strong transition-colors duration-300 group-hover:bg-foreground/25" />

      {/* trail behind the blade */}
      <div
        ref={trailRef}
        className="kunai-trail pointer-events-none absolute left-1/2 top-0 h-[60px] w-[2px] -translate-x-1/2 rounded-full will-change-transform"
      />

      {/* the kunai */}
      <div
        ref={thumbRef}
        className="kunai-thumb absolute left-1/2 top-0 -ml-[9px] cursor-grab touch-none will-change-transform active:cursor-grabbing"
        style={{ width: THUMB_W, height: THUMB_H }}
      >
        <svg
          ref={kunaiRef}
          viewBox="0 0 16 64"
          width={THUMB_W}
          height={THUMB_H}
          shapeRendering="geometricPrecision"
          className="kunai-svg block transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
        >
          {/* Faceted, straight-edged kunai after public/_incoming/kunai.webp,
              pointing down (the way you scroll). Facet colours come from
              --k-* in globals.css: gunmetal steel on dark, matte black on light. */}
          {/* pommel ring */}
          <circle cx="8" cy="4.3" r="3.15" fill="none" stroke="var(--k-grip)" strokeWidth="1.55" />
          <path d="M5.4 2.6 A3.15 3.15 0 0 1 10.2 2.1" fill="none" stroke="var(--k-edge)" strokeWidth="0.5" />
          {/* ribbed grip */}
          <rect x="6.75" y="7.4" width="2.5" height="18" fill="var(--k-grip)" />
          <g fill="var(--k-rib)">
            <rect x="6.3" y="8.20" width="3.4" height="1.25" />
            <rect x="6.3" y="10.15" width="3.4" height="1.25" />
            <rect x="6.3" y="12.10" width="3.4" height="1.25" />
            <rect x="6.3" y="14.05" width="3.4" height="1.25" />
            <rect x="6.3" y="16.00" width="3.4" height="1.25" />
            <rect x="6.3" y="17.95" width="3.4" height="1.25" />
            <rect x="6.3" y="19.90" width="3.4" height="1.25" />
            <rect x="6.3" y="21.85" width="3.4" height="1.25" />
            <rect x="6.3" y="23.80" width="3.4" height="1.25" />
          </g>
          {/* blade: narrow base, flares at the shoulder, straight taper to a hard point */}
          <polygon points="6.6,25.2 8,25.2 8,33.6 3.6,33.6" fill="var(--k-f1)" />
          <polygon points="8,25.2 9.4,25.2 12.4,33.6 8,33.6" fill="var(--k-f2)" />
          <polygon points="3.6,33.6 8,33.6 8,63.8" fill="var(--k-f3)" />
          <polygon points="8,33.6 12.4,33.6 8,63.8" fill="var(--k-f4)" />
          {/* edges + ridge: crisp hairlines that catch the light */}
          <path d="M6.6 25.2 L3.6 33.6 L8 63.8 L12.4 33.6 L9.4 25.2" fill="none" stroke="var(--k-edge)" strokeWidth="0.35" strokeLinejoin="miter" />
          <path d="M8 25.2 V63.4 M3.6 33.6 H12.4" fill="none" stroke="var(--k-edge)" strokeWidth="0.3" opacity="0.7" />
          {/* 忍 mark on the lit face, just under the shoulder */}
          <text x="6.15" y="38.6" fontSize="3.7" fontWeight="700" textAnchor="middle" fill="var(--accent)" style={{ fontFamily: "serif" }}>
            忍
          </text>
          {/* glint along the cutting edge, only while moving / hovered (see globals.css) */}
          <path className="kunai-glint" d="M3.6 33.6 L8 63.8 L12.4 33.6" fill="none" stroke="var(--accent)" strokeWidth="0.6" strokeLinejoin="miter" />
        </svg>
      </div>
    </div>
  );
}
