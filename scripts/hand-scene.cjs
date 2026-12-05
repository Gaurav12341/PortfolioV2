/**
 * The hand-sign "scene": an original 4K frame placed on one generated
 * background plate that extends it on every side, plus (frames 0–5) the
 * fingertips that run off the original's bottom edge, from the generated
 * full-hand images. Desktop (scripts/make-desktop-hand.cjs) and phone
 * (scripts/make-phone-ending.cjs) both crop their frames out of it, so every
 * hand-sign frame sits on the same background, on every screen.
 *
 * Scene px = 4K frame px. The frame (3840×2160) sits at SCENE.band inside a
 * SCENE.size² scene.
 *
 * Reads (git-ignored):
 *   public/_incoming/plate/plate-2x.png          the plate: Gemini outpaint of frame 0 (hand removed,
 *                                                see plate/PROMPT.md), watermark painted out, Real-ESRGAN 2×
 *   public/_incoming/plate/placement.json        where frame 0 sat in the plate's 2048² input canvas
 *   public/_incoming/frames-4k/AboutSection_#####.jpg
 *   public/_incoming/mobile-9x16/hand/gen-f0-2x.png, gen-f5-2x.png   full-hand images (fingers only)
 */
const path = require("path");
const sharp = require("sharp");

const ROOT = path.join(__dirname, "..");
const IN = path.join(ROOT, "public/_incoming");
const FW = 3840, FH = 2160;

const placement = require(path.join(IN, "plate/placement.json"));
/** Plate canvas px → 4K frame px. */
const PK = FW / placement.bandWidth;
const SIZE = Math.round(placement.canvas[0] * PK);
const SCENE = { size: SIZE, band: { x: Math.round(placement.bandLeft * PK), y: Math.round(placement.bandTop * PK) } };

/**
 * Full-hand images for the frames whose fingers run off the bottom edge.
 * `align` = where the frame sits in the generated image (generated px at 1×,
 * from mobile-9x16/align.cjs); the files are the 2× upscales.
 */
const FINGERS = [
  { frames: [0, 3], file: "mobile-9x16/hand/gen-f0-2x.png", align: { scale: 0.292, dx: -34, dy: 430 } },
  { frames: [4, 5], file: "mobile-9x16/hand/gen-f5-2x.png", align: { scale: 0.267, dx: -130, dy: 382 } },
];
/** The original's fingers hand over to the generated ones this far above its bottom edge, over `fade` (4K px). */
const CUT = { at: 160, fade: 72 };
/** The original frame fades into the plate over this many px at its edges. */
const FEATHER = 90;
/** …and over this many at the bottom, where the plate's beam meets the frame's darker one. */
const FEATHER_BOTTOM = 240;

const smooth = (a) => a * a * (3 - 2 * a);
const clamp01 = (a) => Math.max(0, Math.min(1, a));
/** Skin, including the shaded tones (the red beam and the dark background never pass). */
const isSkin = (r, g, b) => r > 55 && r > g && g > b && g / r > 0.45 && g / r < 0.93 && r - b > 18;
/**
 * Skin plus its dark brown shadow side (the thumb's outer edge), for the
 * generated fingers. The deep red beam (g/r ≈ 0.1–0.25) and the near-black
 * background don't pass.
 */
const isHandTone = (r, g, b) => isSkin(r, g, b) || (r > 75 && r > g && g / r > 0.3 && g / r < 0.93 && r - b > 10);

function morph(m, w, h, r, max) {
  const t = new Uint8Array(m.length), o = new Uint8Array(m.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = max ? 0 : 1;
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) v = max ? v | m[y * w + k] : v & m[y * w + k];
      t[y * w + x] = v;
    }
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) {
      let v = max ? 0 : 1;
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) v = max ? v | t[k * w + x] : v & t[k * w + x];
      o[y * w + x] = v;
    }
  return o;
}
function soften(m, w, h, r) {
  const t = new Float32Array(m.length), o = new Float32Array(m.length), d = 2 * r + 1;
  for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x < w + r; x++) { s += m[y * w + Math.min(w - 1, Math.max(0, x))]; if (x - d >= -r) s -= m[y * w + Math.min(w - 1, Math.max(0, x - d))]; if (x - r >= 0 && x - r < w) t[y * w + x - r] = s / d; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y < h + r; y++) { s += t[Math.min(h - 1, Math.max(0, y)) * w + x]; if (y - d >= -r) s -= t[Math.min(h - 1, Math.max(0, y - d)) * w + x]; if (y - r >= 0 && y - r < h) o[(y - r) * w + x] = s / d; } }
  return o;
}

/**
 * The original art's background slowly zooms out across the hand sign
 * (camera pull-back: the beam narrows ~13% from frame 6 to 20). The plate
 * follows it, or the beam above/beside the frame stops lining up with the
 * one in it. Scale of the background vs frame 0, per frame, fitted to the
 * beam's left and right edges (rows above the clouds) as a zoom about
 * BG_ZOOM_AT (frame px). Frames past the end use the last value.
 */
const BG_ZOOM = [1, 1, 1, 1, 0.996, 0.994, 0.986, 0.98, 0.966, 0.942, 0.911, 0.903, 0.896, 0.89, 0.885, 0.882, 0.878, 0.877, 0.875, 0.872, 0.871, 0.871];
const BG_ZOOM_AT = { x: 1780, y: 1080 };
const bgZoom = (i) => BG_ZOOM[Math.min(i, BG_ZOOM.length - 1)];

let plateBase;
let plateLast = { s: 1, buf: null }; // one at a time: each is ~75 MB
/** The plate for frame i (scene px, raw RGB): zoomed like the frame's background; edges continue the plate's own edge. */
async function plate(i) {
  if (!plateBase) plateBase = await sharp(path.join(IN, "plate/plate-2x.png")).resize(SIZE, SIZE, { kernel: "lanczos3" }).removeAlpha().raw().toBuffer();
  const s = Math.min(1, bgZoom(i));
  if (s === 1) return plateBase;
  if (plateLast.s === s) return plateLast.buf;
  const w = Math.round(SIZE * s);
  const left = Math.round((SCENE.band.x + BG_ZOOM_AT.x) * (1 - s)), top = Math.round((SCENE.band.y + BG_ZOOM_AT.y) * (1 - s));
  const buf = await sharp(plateBase, { raw: { width: SIZE, height: SIZE, channels: 3 } })
    .resize(w, w, { kernel: "lanczos3" })
    .extend({ left, top, right: SIZE - left - w, bottom: SIZE - top - w, extendWith: "copy" })
    .raw()
    .toBuffer();
  plateLast = { s, buf };
  return buf;
}

const fingerCache = new Map();
/**
 * The generated hand's fingers below the cut, in scene px: the image scaled
 * to 4K frame scale, with a soft skin mask (outline included) restricted to
 * rows below the hand-over line.
 */
async function fingers(f) {
  if (fingerCache.has(f)) return fingerCache.get(f);
  const meta = await sharp(path.join(IN, f.file)).metadata();
  const k = 1 / (f.align.scale * 2); // the files are 2× upscales of the aligned images
  const w = Math.round(meta.width * k), h = Math.round(meta.height * k);
  const buf = await sharp(path.join(IN, f.file)).resize(w, h, { kernel: "lanczos3" }).removeAlpha().raw().toBuffer();
  // the image's (0,0) in scene px
  const ox = SCENE.band.x - Math.round(f.align.dx / f.align.scale), oy = SCENE.band.y - Math.round(f.align.dy / f.align.scale);
  // mask only where it can be used: from a little above the cut down
  const y0 = Math.max(0, SCENE.band.y + FH - CUT.at - CUT.fade - 60 - oy);
  const mh = h - y0;
  let m = new Uint8Array(w * mh);
  for (let y = 0; y < mh; y++) for (let x = 0; x < w; x++) { const p = ((y + y0) * w + x) * 3; m[y * w + x] = isHandTone(buf[p], buf[p + 1], buf[p + 2]) ? 1 : 0; }
  m = morph(morph(m, w, mh, 3, false), w, mh, 3, true); // drop specks
  m = morph(morph(m, w, mh, 30, true), w, mh, 30, false); // fill nails and gaps inside the hand
  m = handOnly(m, w, mh, SCENE.band.y + FH - CUT.at - CUT.fade - oy - y0);
  m = morph(m, w, mh, 9, true); // take in the line-art outline and the red rim light (no more: the generated background is darker than the plate)
  const a = soften(m, w, mh, 4);
  const out = { buf, w, h, ox, oy, y0, a };
  fingerCache.set(f, out);
  return out;
}

/**
 * Keeps only the mask regions that reach up to row `top` (the hand coming
 * down out of the original frame); drops brown, skin-coloured gears elsewhere.
 */
function handOnly(m, w, h, top) {
  const o = new Uint8Array(m.length), stack = [];
  for (let y = 0; y <= Math.min(h - 1, Math.max(0, top)); y++)
    for (let x = 0; x < w; x++) if (m[y * w + x] && !o[y * w + x]) { o[y * w + x] = 1; stack.push(y * w + x); }
  while (stack.length) {
    const p = stack.pop(), x = p % w;
    for (const q of [p - w, p + w, x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1]) if (q >= 0 && q < m.length && m[q] && !o[q]) { o[q] = 1; stack.push(q); }
  }
  return o;
}

/**
 * Colour matching of the plate to frame `band`, which varies frame to frame
 * and doesn't quite match the generated plate: one per-channel gain along the
 * frame's left and right edges, and per-column gains along its top and bottom
 * edges (the beam is brighter or darker there than in the plate, the dark
 * sides are not), smoothed across columns (GAIN_PROFILE).
 */
function plateGain(pl, band) {
  const lim = (v) => Math.max(0.5, Math.min(2, v));
  const at = (x, y) => [(y * FW + x) * 3, ((y + SCENE.band.y) * SIZE + x + SCENE.band.x) * 3];
  const a = [0, 0, 0], b = [0, 0, 0];
  for (let y = 0; y < FH; y += 4)
    for (let x = 4; x < 60; x += 4)
      for (const xx of [x, FW - 1 - x]) {
        const [fp, sp] = at(xx, y);
        for (let c = 0; c < 3; c++) { a[c] += band[fp + c]; b[c] += pl[sp + c]; }
      }
  const side = a.map((v, c) => lim((v + 40) / (b[c] + 40)));
  /**
   * Column sums of frame and plate over rows y0…y1, background pixels only
   * (not the hand, not clouds), box-blurred into gains (FW×3); columns with
   * little background lean on the side gain.
   */
  const profile = (y0, y1, { blur, prior }) => {
    const fa = new Float64Array(FW * 3), pa = new Float64Array(FW * 3), cnt = new Float64Array(FW);
    const near = new Uint8Array(FW); // within NEAR px of skin in this row (the hand's red rim light)
    const NEAR = 40;
    for (let y = y0; y < y1; y += 2) {
      near.fill(0);
      for (let x = 0; x < FW; x++) {
        const fp = (y * FW + x) * 3;
        if (isSkin(band[fp], band[fp + 1], band[fp + 2])) near.fill(1, Math.max(0, x - NEAR), Math.min(FW, x + NEAR + 1));
      }
      for (let x = 0; x < FW; x++) {
        const [fp, sp] = at(x, y);
        const gg = band[fp + 1], bb = band[fp + 2];
        if (near[x] || Math.min(gg, bb) > 90) continue;
        cnt[x]++;
        for (let c = 0; c < 3; c++) { fa[x * 3 + c] += band[fp + c]; pa[x * 3 + c] += pl[sp + c]; }
      }
    }
    const g = new Float32Array(FW * 3);
    for (let x = 0; x < FW; x++) {
      const sf = [0, 0, 0], sq = [0, 0, 0];
      let n = 0;
      for (let k = Math.max(0, x - blur); k <= Math.min(FW - 1, x + blur); k += 4) {
        n += cnt[k];
        for (let c = 0; c < 3; c++) { sf[c] += fa[k * 3 + c]; sq[c] += pa[k * 3 + c]; }
      }
      const w = n / (n + prior);
      for (let c = 0; c < 3; c++) g[x * 3 + c] = n ? lim(((sf[c] + 40 * n) / (sq[c] + 40 * n)) * w + side[c] * (1 - w)) : side[c];
    }
    return g;
  };
  return { side, top: profile(8, 80, GAIN_PROFILE.top), bottom: profile(FH - 80, FH - 8, GAIN_PROFILE.bottom) };
}
/**
 * Top/bottom gain profiles: `blur` = columns averaged either side; `prior` = how many
 * background samples it takes to trust a column half-way over the side gain. The bottom
 * one is wide and cautious: the fingers cover most of the bottom edge in frames 0–5.
 */
const GAIN_PROFILE = { top: { blur: 120, prior: 200 }, bottom: { blur: 500, prior: 3000 } };
/** The top/bottom gains hold beyond their edge and fade back to the side gain over this many px into the frame. */
const GAIN_SPAN = 700;
/** Softer blend at the top, where the frame's beam meets the plate's (phones show it). */
const FEATHER_TOP = 260;

/** Scene for hand-sign frame i: raw RGB, SCENE.size² px. */
async function scene(i) {
  const pl = await plate(i);
  const band = await sharp(path.join(IN, `frames-4k/AboutSection_${String(i).padStart(5, "0")}.jpg`)).removeAlpha().raw().toBuffer();
  const gains = plateGain(pl, band);
  const f = FINGERS.find((q) => i >= q.frames[0] && i <= q.frames[1]);
  const fg = f ? await fingers(f) : null;
  const cutY = SCENE.band.y + FH - CUT.at; // generated fingers fully in from here down
  const out = Buffer.alloc(SIZE * SIZE * 3);
  const { x: bx, y: by } = SCENE.band;
  /** Generated finger mask at scene px (x, y), 0 outside it. */
  const fgMask = (x, y) => {
    const fx = x - fg.ox, fy = y - fg.oy - fg.y0;
    return fx >= 0 && fx < fg.w && fy >= 0 && fy + fg.y0 < fg.h ? fg.a[fy * fg.w + fx] : 0;
  };
  // the generated fingers' skin tone matched to the original's, over the rows where both are there
  const skinGain = [1, 1, 1];
  if (fg) {
    const sa = [0, 0, 0], sb = [0, 0, 0];
    for (let y = cutY - CUT.fade - 200; y < cutY; y += 2)
      for (let x = bx; x < bx + FW; x += 2) {
        if (fgMask(x, y) < 0.99) continue;
        const p = ((y - by) * FW + x - bx) * 3, q = ((y - fg.oy) * fg.w + x - fg.ox) * 3;
        if (!isSkin(band[p], band[p + 1], band[p + 2]) || !isSkin(fg.buf[q], fg.buf[q + 1], fg.buf[q + 2])) continue;
        for (let c = 0; c < 3; c++) { sa[c] += band[p + c]; sb[c] += fg.buf[q + c]; }
      }
    for (let c = 0; c < 3; c++) if (sb[c] > 0) skinGain[c] = Math.max(0.85, Math.min(1.15, sa[c] / sb[c]));
  }
  const gain = [0, 0, 0];
  for (let y = 0; y < SIZE; y++) {
    const v = y - by;
    // weight of the top / bottom profile for this row: full at that edge and beyond it,
    // fading back to the side gain over GAIN_SPAN into the frame
    const wt = v <= 0 ? 1 : 1 - smooth(clamp01(v / GAIN_SPAN));
    const wb = v >= FH ? 1 : 1 - smooth(clamp01((FH - v) / GAIN_SPAN));
    for (let x = 0; x < SIZE; x++) {
      const o = (y * SIZE + x) * 3;
      const u = x - bx;
      const col = Math.max(0, Math.min(FW - 1, u)) * 3;
      for (let c = 0; c < 3; c++) gain[c] = gains.side[c] + (gains.top[col + c] - gains.side[c]) * wt + (gains.bottom[col + c] - gains.side[c]) * wb;
      let r = Math.min(255, pl[o] * gain[0]), g = Math.min(255, pl[o + 1] * gain[1]), b = Math.min(255, pl[o + 2] * gain[2]);
      if (u >= 0 && u < FW && v >= 0 && v < FH) {
        let a = smooth(clamp01(Math.min(u / FEATHER, (FW - 1 - u) / FEATHER, v / FEATHER_TOP, (FH - 1 - v) / FEATHER_BOTTOM)));
        // no plate showing through the fingers in the frame's soft bottom edge
        if (fg && a < 1) a = Math.max(a, fgMask(x, y));
        const p = (v * FW + u) * 3;
        r = r * (1 - a) + band[p] * a; g = g * (1 - a) + band[p + 1] * a; b = b * (1 - a) + band[p + 2] * a;
      }
      if (fg) {
        const a = fgMask(x, y) * smooth(clamp01((y - (cutY - CUT.fade)) / CUT.fade));
        if (a > 0) {
          const p = ((y - fg.oy) * fg.w + x - fg.ox) * 3;
          const k = skinGain;
          r = r * (1 - a) + Math.min(255, fg.buf[p] * k[0]) * a;
          g = g * (1 - a) + Math.min(255, fg.buf[p + 1] * k[1]) * a;
          b = b * (1 - a) + Math.min(255, fg.buf[p + 2] * k[2]) * a;
        }
      }
      out[o] = Math.round(r); out[o + 1] = Math.round(g); out[o + 2] = Math.round(b);
    }
  }
  return out;
}

/** Lowest row (scene px) of the generated fingers for frame i, or null. */
async function fingertipY(i) {
  const f = FINGERS.find((q) => i >= q.frames[0] && i <= q.frames[1]);
  if (!f) return null;
  const fg = await fingers(f);
  const mh = fg.h - fg.y0;
  for (let y = mh - 1; y >= 0; y--) for (let x = 0; x < fg.w; x++) if (fg.a[y * fg.w + x] > 0.5) return fg.oy + fg.y0 + y;
  return null;
}

/** Crops scene px rect (x, y, w, h) out of a scene and resizes it to outW×outH (PNG buffer). */
async function crop(sceneBuf, rect, outW, outH) {
  const r = { left: Math.round(rect.x), top: Math.round(rect.y), width: Math.round(rect.w), height: Math.round(rect.h) };
  return sharp(sceneBuf, { raw: { width: SIZE, height: SIZE, channels: 3 } }).extract(r).resize(outW, outH, { kernel: "lanczos3" }).png().toBuffer();
}

module.exports = { SCENE, FW, FH, scene, fingertipY, crop, bgZoom };
