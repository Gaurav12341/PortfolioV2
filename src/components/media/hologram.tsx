"use client";

import * as React from "react";
import { isTurned, openingFor, place, type Box } from "./hologram-geometry";
import { HOLO_FS, HOLO_VS, MOTE_FS, MOTE_VS } from "./hologram-shaders";

/**
 * The demo video as a hologram that comes out of the page (see DemoVideo).
 *
 * It starts as the plain video, flat in its own place in the page. Then it lifts
 * off toward the viewer and becomes a projection: a screen of cool light whose
 * edges melt into the page, and in front of it the picture in its real colours.
 * Every 5 to 10 seconds the signal glitches for a moment.
 *
 * What makes it read as 3D: the page and the opening stay put while the screen
 * shifts and turns with the mouse (or a tilting phone, or a slow sway); the
 * picture floats in front of its screen; specks fly past the viewer.
 *
 * Raw WebGL 2, two draw calls, no library. The <video> itself keeps playing,
 * unseen, as the texture. Loaded once the video has been on screen, and it runs
 * only while the big view is open. Reduced motion: no flight, sway or glitches,
 * and it redraws only when the video shows a new frame.
 */

/** Seconds the picture takes to go back into the page. Keep in step with CLOSE_MS in DemoVideo. */
const CLOSE_S = 0.36;
const MOTES = 90;

/** Spring from 0 to 1 that overshoots by a tenth: it lunges at the viewer, then settles (~1 s). */
const spring = (t: number) => {
  const w = 9.4;
  const z = 0.58;
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
};
/** Strong ease-in-out: it is moving on screen, not leaving it. */
const easeInOut = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - 8 * (1 - t) ** 4);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** One signal glitch, `k` seconds in: a hard tear, a breath, a longer tear, an aftershock. */
const GLITCH_S = 0.74;
const glitch = (k: number) => (k < 0 || k > GLITCH_S ? 0 : k < 0.15 ? 1 : k < 0.25 ? 0.12 : k < 0.52 ? 0.85 : k < 0.62 ? 0 : 0.4);
const clamp = (x: number, a = -1, b = 1) => Math.min(b, Math.max(a, x));

/** Drawn by the processor instead of a graphics card. Not every browser admits it through failIfMajorPerformanceCaveat. */
const isSoftware = (gl: WebGL2RenderingContext) => {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
};

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  const cache = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
    return cache.get(name)!;
  };
  return { p, at };
}

export type HoloFieldProps = {
  closing: boolean;
  /** Reduced motion. */
  still: boolean;
  /** Called once: true when the first frame is drawn, false if there is no (fast) WebGL 2. Must be stable. */
  onReady: (drawn: boolean) => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  poster: string;
  /** The box that floats: the picture with its controls. It gets the 3D transform. */
  floatRef: React.RefObject<HTMLElement | null>;
  /** The picture alone, at the top of that box. */
  pictureRef: React.RefObject<HTMLElement | null>;
  /** Where the video sits in the page, in viewport pixels. */
  home: () => Box | null;
};

export function HoloField({ closing, still, onReady, videoRef, poster, floatRef, pictureRef, home }: HoloFieldProps) {
  const hostRef = React.useRef<HTMLDivElement>(null);
  const closingRef = React.useRef(closing);
  const homeRef = React.useRef(home);
  React.useEffect(() => {
    closingRef.current = closing;
    homeRef.current = home;
  }, [closing, home]);

  React.useEffect(() => {
    const host = hostRef.current;
    const float = floatRef.current;
    const picture = pictureRef.current;
    const video = videoRef.current;
    if (!host || !float || !picture || !video) return;

    // made here, not in JSX: a released context can't be used again on the same canvas
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: false,
      powerPreference: "high-performance",
      // no graphics card: the processor would draw this and the controls would crawl, so show the plain video
      failIfMajorPerformanceCaveat: true,
    });
    if (!gl || isSoftware(gl)) return onReady(false);
    const holo = program(gl, HOLO_VS, HOLO_FS);
    const motes = program(gl, MOTE_VS, MOTE_FS);
    if (!holo || !motes) return onReady(false);
    host.appendChild(canvas);

    const small = Math.min(window.innerWidth, window.innerHeight) < 600;
    // a big sharp screen would mean 8+ million pixels a frame; the video itself has 2
    const sharpest = Math.sqrt(4.5e6 / Math.max(1, host.offsetWidth * host.offsetHeight));
    let dpr = Math.min(window.devicePixelRatio || 1, small ? 1.75 : 2, sharpest);
    let steps = small ? 14 : 22;
    /** Draw every nth frame. Raised on slow devices, see `ease`. */
    let skip = 1;

    const quad = gl.createVertexArray();
    gl.bindVertexArray(quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const cloud = gl.createVertexArray();
    gl.bindVertexArray(cloud);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: MOTES * 4 }, Math.random), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);

    /* ── the video as a texture ── */
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const upload = (src: TexImageSource) => {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.generateMipmap(gl.TEXTURE_2D);
    };
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([11, 10, 13, 255]));
    gl.generateMipmap(gl.TEXTURE_2D);
    let shownAt = -1;
    /** Copies the current video frame if it is a new one: 30 a second, a copy is the dearest step in Firefox. */
    const refresh = () => {
      if (video.readyState < 2) return false;
      const now = video.currentTime;
      if (Math.abs(now - shownAt) < (video.paused ? 0.001 : 0.03)) return false;
      shownAt = video.seeking ? -1 : now;
      upload(video);
      return true;
    };
    let posterUp = false;
    if (video.readyState < 2) {
      const img = new Image();
      img.onload = () => {
        if (shownAt >= 0) return;
        upload(img);
        posterUp = true;
      };
      img.src = poster;
    }

    /* ── layout, in the room's own pixels (on an upright phone the room is turned 90°, so no client rects) ── */
    let w = 0;
    let h = 0;
    let rect = [0, 0, 0, 0];
    let bar = 0;
    let port = openingFor(float, picture, homeRef.current());
    let turned = false;
    const measure = () => {
      w = host.offsetWidth;
      h = host.offsetHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const pw = picture.offsetWidth;
      const ph = picture.offsetHeight;
      rect = [w / 2 - float.offsetWidth / 2 + pw / 2, h / 2 - float.offsetHeight / 2 + ph / 2, pw / 2, ph / 2];
      bar = float.offsetHeight - ph;
      turned = isTurned(float);
      port = openingFor(float, picture, homeRef.current());
    };

    /* ── the viewer's position, −1…1 ── */
    const eye = { x: 0, y: 0, tx: 0, ty: 0 };
    let movedAt = -1e9;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      movedAt = performance.now();
      eye.tx = clamp((e.clientX / window.innerWidth - 0.5) * 2);
      eye.ty = clamp((e.clientY / window.innerHeight - 0.5) * 2);
    };
    /* A tilting phone, where the browser gives its angles without asking (Android) or has been allowed to.
       Measured from a slowly following rest position, so any way of holding it is "straight". */
    let rest: [number, number] | null = null;
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return;
      const side = (window.screen.orientation?.angle ?? 0) % 180 !== 0;
      const now: [number, number] = side ? [e.beta, e.gamma] : [e.gamma, e.beta];
      rest ??= now;
      rest = [rest[0] + (now[0] - rest[0]) * 0.01, rest[1] + (now[1] - rest[1]) * 0.01];
      const x = clamp((now[0] - rest[0]) / 16);
      const y = clamp((now[1] - rest[1]) / 16);
      movedAt = performance.now();
      [eye.tx, eye.ty] = turned ? [y, -x] : [x, y];
    };

    const draw = (t: number, out: number, burst: number) => {
      // the screen: how far out it is (perspective), then the viewer's shift and turn
      const s = 1 / (1 / port.s + (1 - 1 / port.s) * out);
      const back = (1 - s) / (1 - port.s);
      const amt = clamp(out, 0, 1) * (small ? 0.6 : 1);
      const x = port.x * back - eye.x * 40 * amt;
      const y = port.y * back - eye.y * 24 * amt;
      place(float, picture, x, y, s, eye.y * 5 * amt, -eye.x * 8 * amt);

      // once the picture is out, the opening slides most of the way behind it: the depth then points at the viewer
      const centred = 1 - 0.65 * smooth(0.45, 1, out);
      // flush with the page it can turn into the plain video there; otherwise it fades, still a hologram
      const holoAmt = port.flush ? smooth(0.02, 0.55, out) : 1;
      const show = port.flush ? 1 : smooth(0, 0.3, out);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (const [prog, vao] of [
        [holo, quad],
        [motes, cloud],
      ] as const) {
        if (prog === motes && (still || steps < 12)) continue;
        gl.useProgram(prog.p);
        gl.bindVertexArray(vao);
        gl.uniform2f(prog.at("uRes"), w, h);
        gl.uniform4f(prog.at("uRect"), rect[0], rect[1], rect[2], rect[3]);
        // the opening stays put while the pane moves, so in the pane's own space it goes the other way
        gl.uniform3f(prog.at("uPort"), (port.x * centred - x) / s, (port.y * centred - y) / s, Math.min(0.995, port.s / s));
        gl.uniform1f(prog.at("uBar"), bar);
        gl.uniform1f(prog.at("uT"), t);
        gl.uniform1f(prog.at("uDpr"), dpr);
        gl.uniform1f(prog.at("uHolo"), holoAmt);
        gl.uniform1f(prog.at("uMove"), still ? 0 : 1);
        gl.uniform1f(prog.at("uSteps"), steps);
        gl.uniform1f(prog.at("uShow"), show);
        gl.uniform1f(prog.at("uBurst"), burst);
        if (prog === holo) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        else gl.drawArrays(gl.POINTS, 0, MOTES);
      }
    };

    measure();
    let raf = 0;
    let frameNo = 0;
    let start = 0;
    let last = 0;
    let out = 0;
    let gone = false;
    let leaving: { at: number; from: number } | null = null;
    /* Slow device: give up sharpness and light first, then frame rate, then the hologram, so the controls stay quick. */
    let spent = 0;
    let counted = 0;
    let level = 0;
    const ease = (ms: number) => {
      spent += Math.min(ms, 200);
      if (++counted < 12) return;
      const mean = spent / counted;
      spent = counted = 0;
      if (level === 3) {
        if (mean > 120) giveUp();
        return;
      }
      if (mean < 26) return;
      level++;
      if (level < 3) dpr *= 0.72;
      if (level === 2) steps = 8;
      if (level === 3) skip = 3;
      if (level < 3) measure();
    };
    let dirty = false;
    const ro = new ResizeObserver(() => {
      measure();
      dirty = true;
    });
    ro.observe(host);
    ro.observe(float);

    /** The picture tears as it lifts off, then glitches every 5 to 10 seconds. */
    let glitchAt = 5 + Math.random() * 2;
    const burstAt = (t: number) => {
      if (t > glitchAt + GLITCH_S) glitchAt += 5 + Math.random() * 5;
      return Math.max(t < 0.55 ? 0.9 * (1 - t / 0.55) : 0, glitch(t - glitchAt));
    };

    if (!still) {
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("deviceorientation", onTilt);
    }
    const loop = (now: number) => {
      if (!start) start = last = now;
      raf = requestAnimationFrame(loop);
      if (++frameNo % skip) return;
      const fresh = refresh();
      if (still) {
        if (fresh || dirty || posterUp || last === now) draw(12, 1, 0);
        if (last === now) onReady(true);
        posterUp = dirty = false;
        return;
      }
      // the first second doesn't count: compiling shaders costs a few frames on any device
      if (now - start > 1000) ease(now - last);
      if (gone) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      const first = now === last;
      last = now;
      const t = (now - start) / 1000;
      if (closingRef.current) {
        leaving ??= { at: now, from: out };
        out = leaving.from * (1 - easeInOut(Math.min(1, (now - leaving.at) / 1000 / CLOSE_S)));
      } else out = spring(t) + 0.014 * smooth(1, 3, t) * Math.sin((t - 1) * 0.7); // and it keeps drifting nearer and back
      // nobody moving: it sways slowly by itself, so the depth still shows
      if (now - movedAt > 2600) {
        eye.tx = Math.sin(t * 0.55) * 0.42;
        eye.ty = Math.cos(t * 0.41) * 0.3;
      }
      const k = 1 - Math.exp(-dt * 5);
      eye.x += (eye.tx - eye.x) * k;
      eye.y += (eye.ty - eye.y) * k;
      draw(t, out, leaving ? 0 : burstAt(t));
      if (first) onReady(true);
    };
    raf = requestAnimationFrame(loop);

    function giveUp() {
      stop();
      onReady(false);
    }
    function stop() {
      if (gone) return;
      gone = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("deviceorientation", onTilt);
      ro.disconnect();
      canvas.remove();
      float!.style.transform = float!.style.transformOrigin = "";
      gl!.getExtension("WEBGL_lose_context")?.loseContext();
    }
    return stop;
  }, [still, onReady, videoRef, poster, floatRef, pictureRef]);

  return <div ref={hostRef} aria-hidden className="holo-field" />;
}
