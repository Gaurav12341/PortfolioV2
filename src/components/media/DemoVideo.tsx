"use client";

import * as React from "react";
import { Maximize, Minimize, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useReducedMotionSafe } from "@/hooks/use-reduced-motion-safe";
import { getLenis } from "@/lib/scroll";
import type { HoloFieldProps } from "./hologram";
import { openingFor, place } from "./hologram-geometry";

/** The WebGL scene is only needed once the big view opens, so it is fetched when the video first shows. */
const loadField = (): Promise<React.ComponentType<HoloFieldProps>> =>
  import("./hologram").then(
    (m) => m.HoloField,
    // offline or blocked: the big view still opens, with the plain video under CSS scanlines
    () => NoField,
  );

function NoField({ onReady }: HoloFieldProps) {
  React.useEffect(() => onReady(false), [onReady]);
  return null;
}

/** How long the picture takes to go back into the page (CLOSE_S in hologram.tsx, plus a frame or two). */
const CLOSE_MS = 400;

type Props = {
  mp4: string;
  webm?: string;
  poster: string;
  /** Label in the fake browser chrome, e.g. "supportrag · dev". */
  label: string;
  /** Accessible name for the player. */
  title: string;
  className?: string;
};

const fmt = (s: number) => {
  if (!Number.isFinite(s)) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, "0")}`;
};

/**
 * Demo video in a browser-window frame with custom glass controls.
 *
 * - Autoplays muted + loops only while ≥50% visible; pauses when scrolled
 *   away or the tab is hidden. If the viewer pauses it themselves, it stays
 *   paused (no auto-resume).
 * - Reduced motion: never autoplays; shows a big play button.
 * - The big view is a hologram: the picture lifts out of its place in the page
 *   toward the viewer and floats over it at ~70–80% of the screen (hologram.tsx
 *   draws it from the playing video). The same <video> element stays in place
 *   in the DOM and is lifted into the top layer (popover), so playback never
 *   restarts. Esc, the X or a click outside closes it. Browsers
 *   without popover support get their normal fullscreen.
 * - Controls: play/pause, mute, scrubbable progress, time, big view. They
 *   show on hover/focus and while paused; on touch screens they sit below
 *   the video, always visible.
 * - Keyboard (when the player is focused): Space/K play-pause, M mute,
 *   ←/→ seek 5 s, F big view.
 */
export function DemoVideo({ mp4, webm, poster, label, title, className }: Props) {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const floatRef = React.useRef<HTMLDivElement>(null);
  const holoBtnRef = React.useRef<HTMLButtonElement>(null);
  const frameRef = React.useRef<HTMLDivElement>(null);
  const pictureRef = React.useRef<HTMLDivElement>(null);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const barRef = React.useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();

  const [playing, setPlaying] = React.useState(false);
  const [muted, setMuted] = React.useState(true);
  const [time, setTime] = React.useState(0);
  const [duration, setDuration] = React.useState(0);
  const [buffered, setBuffered] = React.useState(0);
  /** Native fullscreen, only where the hologram isn't possible. */
  const [fullscreen, setFullscreen] = React.useState(false);
  /** null: in the page. "on": projected. "off": folding away. */
  const [holo, setHolo] = React.useState<null | "on" | "off">(null);
  const isHolo = holo !== null;
  const holoRef = React.useRef(false);
  const wasHolo = React.useRef(false);
  const [Field, setField] = React.useState<React.ComponentType<HoloFieldProps> | null>(null);
  const load = React.useCallback(() => void loadField().then((C) => setField(() => C)), []);
  /** What shows the picture in the big view: the WebGL hologram, or the plain video when there is none. */
  const [view, setView] = React.useState<null | "gl" | "dom">(null);
  const onReady = React.useCallback((drawn: boolean) => setView(drawn ? "gl" : "dom"), []);
  /** Where the picture sat inside the player's box in the page: the hologram comes out of there. */
  const inset = React.useRef({ x: 0, y: 0, w: 0, h: 0 });
  const home = React.useCallback(() => {
    const box = wrapRef.current?.getBoundingClientRect();
    const { x, y, w, h } = inset.current;
    return box ? { x: box.left + x, y: box.top + y, w, h } : null;
  }, []);
  /** Height the player had in the page, so nothing shifts while it's away. */
  const [slot, setSlot] = React.useState<number>();
  const [started, setStarted] = React.useState(false);
  const [scrubbing, setScrubbing] = React.useState(false);
  const userPaused = React.useRef(false);
  const inView = React.useRef(false);

  const play = React.useCallback(async () => {
    const v = videoRef.current;
    if (!v) return;
    try {
      await v.play();
    } catch {
      /* autoplay blocked; the big play button stays visible */
    }
  }, []);

  // Autoplay while ≥50% visible (unless reduced motion or user paused).
  React.useEffect(() => {
    const v = videoRef.current;
    const wrap = wrapRef.current;
    if (!v || !wrap) return;

    const sync = () => {
      // projected, it is always in view (the page behind may have been turned or resized)
      const seen = inView.current || holoRef.current;
      const canAuto = seen && !document.hidden && !reduce && !userPaused.current;
      if (canAuto && v.paused) {
        v.muted = true;
        setMuted(true);
        play();
      } else if ((!seen || document.hidden) && !v.paused) {
        v.pause();
      }
    };

    const io = new IntersectionObserver(
      ([e]) => {
        inView.current = e.intersectionRatio >= 0.5;
        if (inView.current) load();
        sync();
      },
      { threshold: [0, 0.5, 1] },
    );
    io.observe(wrap);
    document.addEventListener("visibilitychange", sync);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
    // isHolo: opening starts a video that was still off screen, closing stops one that is
  }, [reduce, play, isHolo, load]);

  // Metadata can finish loading before React hydrates and attaches
  // onLoadedMetadata, which left the duration at 0:00. Read it on mount too.
  React.useEffect(() => {
    const v = videoRef.current;
    if (v && v.readyState >= 1 && Number.isFinite(v.duration)) setDuration(v.duration);
  }, []);

  // Fullscreen state
  React.useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === frameRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      userPaused.current = false;
      play();
    } else {
      userPaused.current = true;
      v.pause();
    }
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    // A user gesture, so browsers allow sound from here on.
    v.muted = !v.muted;
    setMuted(v.muted);
  };

  const seekBy = (delta: number) => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration)) return;
    v.currentTime = Math.min(Math.max(0, v.currentTime + delta), v.duration);
  };

  /* ── hologram ───────────────────────────────────────────────────────── */
  const openHolo = () => {
    const box = wrapRef.current?.getBoundingClientRect();
    const pic = pictureRef.current?.getBoundingClientRect();
    if (box && pic) inset.current = { x: pic.left - box.left, y: pic.top - box.top, w: pic.width, h: pic.height };
    setSlot(wrapRef.current?.offsetHeight);
    holoRef.current = true;
    setHolo("on");
  };
  const closeHolo = React.useCallback(() => setHolo((h) => (h ? "off" : h)), []);

  React.useLayoutEffect(() => {
    const stage = stageRef.current;
    const float = floatRef.current;
    if (!isHolo) {
      // back in the page: hand the focus back to the button that opened it
      if (wasHolo.current) holoBtnRef.current?.focus({ preventScroll: true });
      wasHolo.current = false;
      return;
    }
    if (!stage) return;
    wasHolo.current = true;
    stage.showPopover();
    // until the hologram is drawn, the video stays exactly where it was in the page
    if (float && pictureRef.current && !reduce) {
      const at = openingFor(float, pictureRef.current, home());
      if (at.flush) {
        place(float, pictureRef.current, at.x, at.y, at.s);
        float.dataset.home = "";
      }
    }
    getLenis()?.stop();
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    holoBtnRef.current?.focus({ preventScroll: true });
    return () => {
      holoRef.current = false;
      if (float) {
        delete float.dataset.home;
        float.style.transform = float.style.transformOrigin = "";
      }
      root.style.overflow = overflow;
      getLenis()?.start();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only opening and closing count
  }, [isHolo]);

  // Compiling the scene takes a moment the first time; don't wait for it for ever.
  React.useEffect(() => {
    if (!isHolo) return setView(null);
    load();
    const t = window.setTimeout(() => setView((v) => v ?? "dom"), 1200);
    return () => window.clearTimeout(t);
  }, [isHolo, load]);

  // No hologram: the video itself flies out from its place in the page (a CSS transition).
  React.useEffect(() => {
    const float = floatRef.current;
    if (view !== "dom" || !float) return;
    float.style.transform = "";
    delete float.dataset.home;
  }, [view]);

  // Folding away: wait for the picture to land back in the page.
  React.useEffect(() => {
    if (holo !== "off") return;
    const t = window.setTimeout(() => setHolo(null), reduce ? 0 : CLOSE_MS);
    return () => window.clearTimeout(t);
  }, [holo, reduce]);

  React.useEffect(() => {
    if (holo !== "on") return;
    const onEsc = (e: KeyboardEvent) => e.key === "Escape" && closeHolo();
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [holo, closeHolo]);

  /** Tab stays inside the projection. */
  const trapTab = (e: React.KeyboardEvent) => {
    if (!isHolo || e.key !== "Tab") return;
    const items = [...(stageRef.current?.querySelectorAll<HTMLElement>("button, [tabindex='0']") ?? [])].filter((el) => el.offsetParent !== null);
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
  };

  const toggleBig = () => {
    if (isHolo) closeHolo();
    else if (typeof stageRef.current?.showPopover === "function") openHolo();
    else toggleFullscreen();
  };

  const toggleFullscreen = async () => {
    const frame = frameRef.current;
    const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!frame || !v) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (frame.requestFullscreen) {
      await frame.requestFullscreen().catch(() => v.webkitEnterFullscreen?.());
    } else {
      v.webkitEnterFullscreen?.(); // iOS Safari
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget && (e.target as HTMLElement).closest("button")) {
      // Let buttons handle Space/Enter themselves.
      if (e.key === " " || e.key === "Enter") return;
    }
    switch (e.key.toLowerCase()) {
      case " ":
      case "k":
        e.preventDefault();
        togglePlay();
        break;
      case "m":
        e.preventDefault();
        toggleMute();
        break;
      case "arrowleft":
        e.preventDefault();
        seekBy(-5);
        break;
      case "arrowright":
        e.preventDefault();
        seekBy(5);
        break;
      case "f":
        e.preventDefault();
        toggleBig();
        break;
    }
  };

  // Scrubbing
  const seekTo = (clientX: number, clientY: number) => {
    const bar = barRef.current;
    const v = videoRef.current;
    if (!bar || !v || !Number.isFinite(v.duration)) return;
    const r = bar.getBoundingClientRect();
    // on an upright phone the hologram is turned 90°, so the bar runs down the screen
    const at = r.height > r.width ? (clientY - r.top) / r.height : (clientX - r.left) / r.width;
    const t = Math.min(Math.max(0, at), 1) * v.duration;
    v.currentTime = t;
    setTime(t);
  };

  const progress = duration ? (time / duration) * 100 : 0;
  const showBigPlay = !playing && (!started || reduce);

  return (
    <div ref={wrapRef} className={cn("relative", className)} style={isHolo ? { height: slot } : undefined}>
      {/* the player's window stays behind in the page, its screen empty, while the picture is out */}
      {isHolo && (
        <div aria-hidden className="absolute inset-0 overflow-hidden rounded-2xl border border-line bg-[#0b0a0d]">
          <WindowBar label={label} />
        </div>
      )}
      {/* stage, room and float are plain boxes in the page; projected, they become the hologram scene */}
      <div
        ref={stageRef}
        popover={isHolo ? "manual" : undefined}
        data-holo={holo ?? undefined}
        data-view={(isHolo && view) || undefined}
        className={isHolo ? "holo-stage" : undefined}
        role={isHolo ? "dialog" : undefined}
        aria-modal={isHolo || undefined}
        aria-label={isHolo ? title : undefined}
        onKeyDown={trapTab}
        onClick={(e) => {
          // a click on the empty room, not on the player
          if (isHolo && !(e.target as HTMLElement).closest(".holo-screen, button")) closeHolo();
        }}
      >
        <div className={isHolo ? "holo-room" : undefined}>
          <div ref={floatRef} className={isHolo ? "holo-float" : undefined}>
            {isHolo && Field && (
              <Field
                closing={holo === "off"}
                still={!!reduce}
                onReady={onReady}
                videoRef={videoRef}
                poster={poster}
                floatRef={floatRef}
                pictureRef={pictureRef}
                home={home}
              />
            )}
            <div
              ref={frameRef}
              tabIndex={0}
              role="region"
              aria-label={`${title}. Video player. Space or K to play or pause, M to mute, arrow keys to seek, F for the big view.`}
              onKeyDown={onKey}
              className={cn(
                "group/player relative overflow-hidden",
                isHolo ? "holo-screen" : "rounded-2xl border border-line bg-[#0b0a0d] shadow-[0_30px_80px_-30px_rgb(0_0_0/0.45)]",
                fullscreen && "flex flex-col rounded-none border-0",
              )}
            >
              {!fullscreen && !isHolo && <WindowBar label={label} />}

              <div ref={pictureRef} className={cn("relative aspect-video w-full", fullscreen && "flex-1")}>
                <video
                  ref={videoRef}
                  className="absolute inset-0 h-full w-full cursor-pointer object-contain"
                  poster={poster}
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  onClick={togglePlay}
                  onPlay={() => {
                    setPlaying(true);
                    setStarted(true);
                  }}
                  onPause={() => setPlaying(false)}
                  onTimeUpdate={(e) => !scrubbing && setTime(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
                  onDurationChange={(e) => setDuration(e.currentTarget.duration)}
                  onProgress={(e) => {
                    const v = e.currentTarget;
                    if (v.buffered.length && v.duration) {
                      setBuffered((v.buffered.end(v.buffered.length - 1) / v.duration) * 100);
                    }
                  }}
                  onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
                  aria-label={title}
                >
                  {webm && <source src={webm} type="video/webm" />}
                  <source src={mp4} type="video/mp4" />
                </video>

                {/* Big play button */}
                {showBigPlay && (
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label="Play demo video"
                    className={cn(
                      "absolute left-1/2 top-1/2 flex size-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95",
                      isHolo ? "bg-white text-[#0b0a0d]" : "bg-brand text-brand-fg shadow-[0_10px_40px_-8px_var(--accent)]",
                    )}
                  >
                    <Play className="ml-1 size-8" fill="currentColor" aria-hidden />
                  </button>
                )}
                {isHolo && view === "dom" && <HoloGlass />}
              </div>

              {/* Glass control bar: over the video on hover; on touch screens a solid bar below it, so it never covers the captions */}
              <div
                className={cn(
                  "absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-xl border border-white/10 bg-black/55 px-2 py-1.5 text-white backdrop-blur-md transition-opacity duration-300",
                  "opacity-0 group-hover/player:opacity-100 group-focus-within/player:opacity-100",
                  "touch:static touch:gap-0.5 touch:rounded-none touch:border-0 touch:border-t touch:bg-[#15131a] touch:px-1.5 touch:py-1 touch:opacity-100 touch:backdrop-blur-none",
                  (!playing || scrubbing) && "opacity-100",
                  // projected: always a bar under the picture
                  isHolo && "holo-bar static h-12 rounded-none border-0 px-3 py-0 opacity-100 backdrop-blur-none",
                )}
              >
                <CtrlButton label={playing ? "Pause" : "Play"} onClick={togglePlay}>
                  {playing ? (
                    <Pause className="size-4" fill="currentColor" aria-hidden />
                  ) : (
                    <Play className="size-4" fill="currentColor" aria-hidden />
                  )}
                </CtrlButton>
                <CtrlButton label={muted ? "Unmute" : "Mute"} onClick={toggleMute}>
                  {muted ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
                </CtrlButton>

                {/* Progress / scrubber */}
                <div
                  ref={barRef}
                  role="slider"
                  tabIndex={0}
                  aria-label="Seek"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(duration)}
                  aria-valuenow={Math.round(time)}
                  aria-valuetext={`${fmt(time)} of ${fmt(duration)}`}
                  className="group/bar relative mx-1 flex h-8 flex-1 cursor-pointer touch-none touch:h-11 items-center"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setScrubbing(true);
                    seekTo(e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => scrubbing && seekTo(e.clientX, e.clientY)}
                  onPointerUp={(e) => {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                    setScrubbing(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Home" || e.key === "End") {
                      e.preventDefault();
                      e.stopPropagation();
                      const v = videoRef.current;
                      if (v) v.currentTime = e.key === "Home" ? 0 : Math.max(0, v.duration - 0.1);
                    }
                  }}
                >
                  <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/20 transition-[height] group-hover/bar:h-1.5">
                    <div className="absolute inset-y-0 left-0 bg-white/30" style={{ width: `${buffered}%` }} />
                    <div className={cn("absolute inset-y-0 left-0", isHolo ? "bg-white" : "bg-brand")} style={{ width: `${progress}%` }} />
                  </div>
                  <div
                    className="pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white opacity-0 shadow transition-opacity group-hover/bar:opacity-100 group-focus-visible/bar:opacity-100"
                    style={{ left: `${progress}%` }}
                  />
                </div>

                <span className="min-w-[78px] text-right font-mono text-[11px] tabular-nums text-white/80">
                  {fmt(time)} / {fmt(duration)}
                </span>
                <CtrlButton ref={holoBtnRef} label={fullscreen || isHolo ? "Close big view" : "Open big view"} onClick={toggleBig}>
                  {fullscreen || isHolo ? <Minimize className="size-4" aria-hidden /> : <Maximize className="size-4" aria-hidden />}
                </CtrlButton>
              </div>
            </div>
          </div>
          {isHolo && (
            <button
              type="button"
              aria-label="Close"
              onClick={closeHolo}
              className="absolute right-3 top-3 inline-flex size-11 items-center justify-center rounded-full border border-white/20 bg-[#0b0a0d]/80 text-white/80 transition-colors hover:border-white/60 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
            >
              <X className="size-5" aria-hidden />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** The fake browser chrome on top of the player. */
function WindowBar({ label }: { label: string }) {
  return (
    <div aria-hidden className="flex h-9 items-center gap-2 border-b border-white/10 bg-[#15131a] px-3.5">
      <span className="size-2.5 rounded-full bg-[#ff5f57]" />
      <span className="size-2.5 rounded-full bg-[#febc2e]" />
      <span className="size-2.5 rounded-full bg-[#28c840]" />
      <span className="mx-auto rounded-md bg-white/5 px-3 py-0.5 font-mono text-[11px] text-white/60">{label}</span>
      <span className="w-[42px]" />
    </div>
  );
}

function CtrlButton({
  ref,
  label,
  onClick,
  children,
}: {
  ref?: React.Ref<HTMLButtonElement>;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-white/90 touch:size-11 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white"
    >
      {children}
    </button>
  );
}

/** Without WebGL: fine lines and edge light laid over the plain video. */
const HoloGlass = () => <span aria-hidden className="holo-glass" />;
