"use client";

import { useEffect, useRef } from "react";

/**
 * Motion layer over the booking illustration (public/images/workspace.webp).
 *
 * Drawn in the source image's own pixel space (viewBox 1448×1086) with
 * `xMidYMid slice`, which is the same crop as the <img>'s object-fit: cover
 * at 50% 50%, so every shape stays pinned to the thing it animates at any
 * card size. Keep both crops centred if you change either.
 *
 * What moves, all of it tied to the picture:
 *  - right monitor: packets run the diagram's arrows, boxes flash as they
 *    land, the database pulses (the hero graph's language, on his screen)
 *  - the on-screen calendar: a crimson slot gets booked, then clears
 *  - left monitor: a blinking caret after the last line of code
 *  - steam off the mug, the LED strips breathing, city lights twinkling
 *
 * SMIL, not JS: no React renders, no rAF. `pauseAnimations()` stops it all
 * while the card is off screen. The parent skips this under reduced motion.
 */

const BRAND = "#ff3d68";

/** Shared cycle for the diagram (seconds). Times below are fractions of it. */
const FLOW = 5.2;

/** One packet along one arrow, visible only inside its [a, b] window of the cycle. */
function Packet({ d, a, b }: { d: string; a: number; b: number }) {
  const e = 0.012;
  return (
    <g opacity={0}>
      {/* sized for the card, not the source: the monitor is ~40px wide on screen */}
      <circle r={12} fill="url(#ws-packet-glow)" />
      <circle r={3.6} fill="#fff1f4" />
      <animateMotion path={d} dur={`${FLOW}s`} repeatCount="indefinite" calcMode="linear" keyPoints="0;0;1;1" keyTimes={`0;${a};${b};1`} />
      <animate
        attributeName="opacity"
        dur={`${FLOW}s`}
        repeatCount="indefinite"
        values="0;0;1;1;0;0"
        keyTimes={`0;${a};${a + e};${b - e};${b};1`}
      />
    </g>
  );
}

/** A box outline that flashes when a packet lands at `at` (fraction of the cycle). */
function Flash({ x, y, w, h, at, round = 3 }: { x: number; y: number; w: number; h: number; at: number[]; round?: number }) {
  // build a values/keyTimes pair with one spike per arrival
  const times = [0];
  const values = [0];
  for (const t of at) {
    times.push(t, Math.min(t + 0.02, 0.999), Math.min(t + 0.14, 0.9995));
    values.push(0, 0.95, 0);
  }
  times.push(1);
  values.push(0);
  return (
    <rect x={x} y={y} width={w} height={h} rx={round} fill="rgb(255 61 104 / 0.12)" stroke={BRAND} strokeWidth={2.6} opacity={0}>
      <animate attributeName="opacity" dur={`${FLOW}s`} repeatCount="indefinite" values={values.join(";")} keyTimes={times.join(";")} />
    </rect>
  );
}

/** A soft light that breathes / twinkles. */
function Glow({ cx, cy, r, fill, dur, values, begin = "0s" }: { cx: number; cy: number; r: number; fill: string; dur: number; values: string; begin?: string }) {
  return (
    <circle cx={cx} cy={cy} r={r} fill={fill} opacity={0}>
      <animate attributeName="opacity" dur={`${dur}s`} begin={begin} repeatCount="indefinite" values={values} />
    </circle>
  );
}

/** Arrow paths on the right monitor, in image pixels. */
const ARROW = {
  topLeft: "M607 404 H557 V446",
  topMid: "M644 416 V448",
  topRight: "M682 405 H730 V451",
  leftMid: "M586 467 H615",
  midRight: "M673 469 H701",
  rightDb: "M757 471 H778",
};

export function WorkspaceMotion({ active }: { active: boolean }) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    if (active) svg.unpauseAnimations();
    else svg.pauseAnimations();
  }, [active]);

  return (
    <svg
      ref={ref}
      aria-hidden
      viewBox="0 0 1448 1086"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 size-full"
    >
      <defs>
        <radialGradient id="ws-packet-glow">
          <stop offset="0" stopColor={BRAND} stopOpacity="0.9" />
          <stop offset="1" stopColor={BRAND} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="ws-red-light">
          <stop offset="0" stopColor="#ff4060" stopOpacity="1" />
          <stop offset="0.35" stopColor="#ff4060" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ff4060" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="ws-warm-light">
          <stop offset="0" stopColor="#ffd59a" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ffd59a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="ws-led">
          <stop offset="0" stopColor="#ff2a55" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ff2a55" stopOpacity="0" />
        </radialGradient>
        <filter id="ws-steam-blur" x="-50%" y="-20%" width="200%" height="140%">
          <feGaussianBlur stdDeviation="3.4" />
        </filter>
      </defs>

      {/* LED strips (shelf + desk edge) breathing */}
      <g style={{ mixBlendMode: "screen" }}>
        <ellipse cx="250" cy="168" rx="270" ry="46" fill="url(#ws-led)" opacity={0}>
          <animate attributeName="opacity" dur="6s" repeatCount="indefinite" values="0.1;0.75;0.1" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" />
        </ellipse>
        <ellipse cx="390" cy="782" rx="280" ry="22" fill="url(#ws-led)" opacity={0}>
          <animate attributeName="opacity" dur="6s" begin="-1.2s" repeatCount="indefinite" values="0.1;0.7;0.1" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" />
        </ellipse>
      </g>

      {/* City: aviation lights blink, a few windows twinkle */}
      <Glow cx={1417} cy={185} r={11} fill="url(#ws-red-light)" dur={2.6} values="0;0;1;0.2;0" />
      <Glow cx={1286} cy={204} r={9} fill="url(#ws-red-light)" dur={3.3} begin="-1.1s" values="0;0;0.9;0.1;0" />
      <Glow cx={1394} cy={383} r={11} fill="url(#ws-red-light)" dur={2.9} begin="-0.6s" values="0;0;1;0.2;0" />
      <Glow cx={1310} cy={350} r={9} fill="url(#ws-warm-light)" dur={7} values="0;0.8;0.8;0;0;0" />
      <Glow cx={1332} cy={406} r={10} fill="url(#ws-warm-light)" dur={5.5} begin="-2s" values="0.2;0.9;0.2" />
      <Glow cx={1292} cy={463} r={9} fill="url(#ws-warm-light)" dur={9} begin="-4s" values="0;0;0.8;0.8;0" />

      {/* Right monitor: the diagram runs */}
      {/* route A: top → left → mid → right → db */}
      <Packet d={ARROW.topLeft} a={0.02} b={0.16} />
      <Packet d={ARROW.leftMid} a={0.19} b={0.25} />
      <Packet d={ARROW.midRight} a={0.28} b={0.34} />
      <Packet d={ARROW.rightDb} a={0.37} b={0.42} />
      {/* route B: top → right → db */}
      <Packet d={ARROW.topRight} a={0.5} b={0.64} />
      <Packet d={ARROW.rightDb} a={0.67} b={0.72} />
      {/* route C: top → mid → right */}
      <Packet d={ARROW.topMid} a={0.78} b={0.84} />
      <Packet d={ARROW.midRight} a={0.87} b={0.93} />

      <Flash x={607} y={379} w={75} h={37} at={[0.02, 0.5, 0.78]} />
      <Flash x={527} y={447} w={59} h={37} at={[0.16]} />
      <Flash x={616} y={450} w={57} h={36} at={[0.25, 0.84]} />
      <Flash x={702} y={452} w={55} h={36} at={[0.34, 0.64, 0.93]} />
      <Flash x={780} y={429} w={34} h={61} at={[0.42, 0.72]} round={10} />

      {/* Calendar on the same screen: a crimson slot gets booked, then clears */}
      <g>
        <rect x={544} y={570} width={43} height={19.5} rx={1.5} fill={BRAND} opacity={0}>
          <animate attributeName="opacity" dur="8s" repeatCount="indefinite" values="0;0;0.95;0.95;0.7;0.95;0.95;0" keyTimes="0;0.3;0.34;0.5;0.58;0.66;0.9;1" />
        </rect>
        <rect x={544} y={570} width={43} height={19.5} rx={1.5} fill="none" stroke="#ffd0da" strokeWidth={1.2} opacity={0}>
          <animate attributeName="opacity" dur="8s" repeatCount="indefinite" values="0;0;1;0;0" keyTimes="0;0.33;0.35;0.5;1" />
          <animate attributeName="stroke-width" dur="8s" repeatCount="indefinite" values="1.2;1.2;1.2;6;6" keyTimes="0;0.33;0.35;0.5;1" />
        </rect>
      </g>

      {/* Left monitor: caret after the last line of code */}
      {/* soft and dim, like the code around it, so it doesn't outshine the screen */}
      <rect x={181} y={633} width={2.6} height={10} fill="#a9dc7c" opacity={0.4}>
        <animate attributeName="opacity" dur="1.2s" repeatCount="indefinite" values="0.4;0.4;0.05;0.05;0.4" keyTimes="0;0.45;0.55;0.95;1" />
      </rect>

      {/* Steam off the mug */}
      <g filter="url(#ws-steam-blur)" fill="none" stroke="#ffe6ec" strokeWidth={9} strokeLinecap="round">
        {[
          { x: 0, begin: "0s" },
          { x: 24, begin: "-2.1s" },
          { x: 10, begin: "-3.4s" },
        ].map((s, i) => (
          <path key={i} d={`M${282 + s.x} 806 c -8 -14 8 -26 0 -40 c -8 -14 7 -26 0 -40`} opacity={0}>
            <animate attributeName="opacity" dur="4.4s" begin={s.begin} repeatCount="indefinite" values="0;0.62;0.38;0" keyTimes="0;0.3;0.7;1" />
            <animateTransform
              attributeName="transform"
              type="translate"
              dur="4.4s"
              begin={s.begin}
              repeatCount="indefinite"
              values={`0 6; ${i % 2 ? -4 : 4} -14; 0 -34`}
              keyTimes="0;0.5;1"
            />
          </path>
        ))}
      </g>
    </svg>
  );
}
