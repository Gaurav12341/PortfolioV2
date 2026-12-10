/**
 * Scroll sequence config (PHASES.md · Phase 5). Tweak alignment here
 * without touching the component.
 *
 * Source frames live in public/_incoming/frames (git-ignored); the build
 * commands in docs/SEQUENCE.md regenerate public/sequence/. To use a reshoot,
 * drop the new frames in, rerun the commands and update `frameCount`.
 */
export type SequenceTier = "m" | "d" | "xl" | "4k";
const tierDir: Record<SequenceTier, string> = { m: "m/", d: "", xl: "xl/", "4k": "4k/" };
/**
 * Bump whenever public/sequence/ is regenerated: the file names stay the same,
 * and browsers (iOS especially) otherwise keep showing cached frames.
 */
const assetVersion = "17";

export const sequence = {
  /**
   * Frames f_000 … f_{frameCount-1}. 0–27 are the illustrated hand-sign
   * sequence; 28–46 pan into the portrait (scripts/make-pan-frames.cjs), and
   * the last frame is the portrait itself.
   */
  frameCount: 47,
  /**
   * Size tiers, exported from 4K AI-upscaled masters by
   * scripts/export-sequence.cjs: `m` = phone-shaped screens (1482×2400
   * from scripts/make-phone-ending.cjs: a tall portrait with the whole pose,
   * the pan into it, and the hand-sign frames at the portrait art's scale;
   * all framed for a centred crop), `d` = 1600×900, `xl` = 2560×1440, `4k` = 3840×2160
   * (first + last frame and the portrait only).
   */
  frame: (i: number, tier: SequenceTier) => `/sequence/${tierDir[tier]}f_${String(i).padStart(3, "0")}.webp?v=${assetVersion}`,
  portraitSrc: (tier: SequenceTier) => `/sequence/${tierDir[tier]}portrait.webp?v=${assetVersion}`,
  /** Widest the drawn frame gets, in device px, for each tier (else the next one up). */
  tierMaxPx: { d: 1700, xl: 2700 },

  portrait: {
    /**
     * Background-removed subject for the two-layer parallax. When null, the
     * portrait uses a single-layer parallax instead (still subtle, no seams).
     * Off: the rembg cut-out was incomplete (see docs/SEQUENCE.md).
     */
    subject: null as null | { desktop: string; mobile: string },
    /** With a subject layer, the background moves this fraction of the subject's distance. */
    bgDepth: 0.65,
    alt: "Illustrated portrait of Gaurav Raj seated on a stone throne",
  },


  /**
   * Vertical crop anchor for the hand-sign frames on screens wider than 16:9
   * (0 = keep the top, 0.5 = centre, 1 = keep the bottom). The hand reaches
   * the bottom edge in the early frames and a centred crop cut the
   * fingertip off; above it there is only background. Eases back to 0.5
   * across the pan so the last frame matches the centred portrait layer.
   */
  handFocalY: 0.85,

  /**
   * Vertical crop anchor for the portrait (and the last pan frames, so the
   * handoff matches) on screens wider than 16:9. The art has almost no room
   * above the head, so it keeps the top rather than cropping evenly.
   */
  portraitFocalY: 0.1,
  /**
   * Desktop: nudge the portrait this many px right of centre (eased in over
   * the pan so the hand-sign frames don't move). Clamped to the image's spare
   * width, so it never opens a gap at the left edge.
   */
  portraitShiftPx: 64,

  /** First frame of the pan into the portrait. */
  panStart: 28,

  /** Scroll distance while pinned, in viewport heights. */
  scrollVh: 180,
  /** Phones: a little longer, since one native-momentum flick covers several screens. */
  scrollVhMobile: 200,

  /**
   * The frames are not scrubbed: scrolling into the section plays them as a
   * clip at a steady `fps` (scroll-scrubbing with a mouse wheel showed them in
   * bursts, which read as lag). 30fps = exactly 2 refreshes per frame at 60Hz,
   * so the cadence is even. Scrolling down past `playAt` plays forward;
   * scrolling up below `reverseAt` plays it backward. While the clip runs, the
   * rest of the timeline (push-in, text) waits at framesEnd.
   */
  cutscene: { fps: 30, playAt: 0.01, reverseAt: 0.3 },

  /**
   * After the clip, the push-in and text follow only the scrolling done
   * after it ends (the scroll position at that moment becomes their start,
   * capped at `maxStart` so some scroll is always left for them), so the
   * portrait never moves on its own. Only past `maxStart` does it catch up
   * by itself, easing in over `rampS` seconds.
   */
  handoff: { rampS: 0.9, maxStart: 0.85 },

  /**
   * Anime accents drawn over the clip (forward play only for the flash).
   * `seal`: frame where the hand sign locks → chakra flash, shockwave ring
   * and a small camera shake; `at` is where it centres (0–1 of the stage) on
   * phones, `atWide` on wider screens, whose frames are framed lower (printed
   * by scripts/make-desktop-hand.cjs).
   * `speedLines`: horizontal streaks over the whip-pan; strength ramps up
   * from `from` to `peak`, holds to `holdTo`, then fades out by `to` as the
   * pan settles. `count` lines per frame, redrawn every frame (anime jitter).
   */
  effects: {
    seal: { frame: 7, at: { x: 0.47, y: 0.55 }, atWide: { x: 0.475, y: 0.488 } },
    /** Frame where the fingers start to rise: the navbar turns to ash and clears the stage. */
    navOut: { frame: 6 },
    speedLines: { from: 20, peak: 25, holdTo: 30, to: 38, count: 38 },
  },

  /**
   * How the portrait timeline follows the scroll position (it never jumps
   * with it): `lag` is the smoothing time constant in seconds, `maxRate` caps
   * the speed in timeline-progress per second.
   */
  follow: {
    desktop: { lag: 0.22, maxRate: 1.5 },
    touch: { lag: 0.22, maxRate: 1.2 },
  },

  /**
   * Timeline split (fractions of the pinned scroll): [0, framesEnd] is where
   * the clip plays (the stage holds there); after it the live portrait layer
   * takes over with the push-in; the intro text starts at introStart.
   */
  phases: { framesEnd: 0.3, introStart: 0.45 },

  /** Parallax strength on the portrait (px) and its slow push-in. */
  parallaxPx: 12,
  zoom: 1.08,
} as const;
