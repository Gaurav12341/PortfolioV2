/**
 * Builds every phone (m tier) frame of the About scroll sequence (see
 * docs/SEQUENCE.md): a tall portrait that shows the whole pose on a phone
 * (outstretched hand, face, crossed legs, throne) instead of a narrow slice of
 * the 16:9 one, the pan frames that whip into it, and the hand-sign frames.
 *
 * The hand-sign frames are drawn at the same scale and height as the original
 * art inside the tall portrait (a band across the middle), so the hand isn't
 * blown up compared to the ending. The background is one AI-generated tall
 * plate (hand/bg-2x.png: beam, gears, no hand, no clouds); each still frame's
 * hand and clouds are cut out of the original and placed on it (see
 * cutoutFrame), so there is no seam between original and generated art.
 * Frames 0–5 run off the original's bottom edge: they use the generated
 * full-hand image for their pose whole (PLATES, wholeImageFrame). During the whip-pan (from PAN_BLEND)
 * the original frames are used whole over the plate, fading into their own
 * stretched edge rows, since a static plate would not pan with them.
 *
 * The tall portrait = an AI-extended version of the portrait (top + bottom
 * generated) with the original 4K art pasted back over its middle, so the
 * face and figure stay the real artwork. ALIGN maps the 4K portrait onto the
 * generated image (found by public/_incoming/mobile-9x16/align.cjs).
 *
 * Reads (git-ignored):
 *   public/_incoming/mobile-9x16/gen-2x.png   generated tall image, Real-ESRGAN 2× (2048×3072)
 *   public/_incoming/mobile-9x16/hand/gen-*.png    generated hand-sign backgrounds, same (see PLATES)
 *   public/_incoming/portrait-4k.jpg
 *   public/_incoming/frames-4k/AboutSection_00000 … 00027.jpg   hand-sign frames
 * Writes:
 *   public/_incoming/mobile-9x16/portrait-phone.png    master
 *   public/sequence/m/f_000 … f_046.webp, m/portrait.webp
 *
 * Usage: node scripts/make-phone-ending.cjs
 * Every m-tier image is framed for a centred crop (the component crops phones at 0.5).
 */
const path = require("path");
const sharp = require("sharp");

const ROOT = path.join(__dirname, "..");
const IN = path.join(ROOT, "public/_incoming");
const OUT = path.join(ROOT, "public/sequence/m");

// Mirror src/content/sequence.ts
const FRAME_COUNT = 47;
const FROM = 27; // last hand-sign frame
const LAST = FRAME_COUNT - 1;

/** In generated-image px (1024×1536): scale + offset of the 4K portrait. */
const ALIGN = { scale: 0.357, dx: -262, dy: 348 };
const GEN_H = 1536;
/** Horizontal centre of the phone framing (between fingertips and hair), generated px. */
const CENTRE_X = 474.5;

const PH = 2400; // output height
const K = PH / GEN_H;
const PW = 2 * Math.round(CENTRE_X * K); // centred on CENTRE_X, as wide as the left side allows

/** Feathered seams where the original art meets the generated parts (px at output size). */
const SEAM = { top: 70 * K, bottom: 110 * K };
/** Shadow over the plain wall at the top: strength, how far down (generated px). */
const TOP_SHADE = { strength: 0.93, to: 560, rgb: [22, 12, 12] };

/** Pan: the portrait starts this far right and eases in (quadratic ease-out). */
const START_OFF = Math.round(0.9 * PW);
const FEATHER = 300;

/** The 4K art's band inside the tall portrait (output px): hand frames use the same. */
const BAND = { top: Math.round(ALIGN.dy * K), h: Math.round(2160 * ALIGN.scale * K) };
BAND.w = Math.round((BAND.h * 16) / 9);
/** Soft edges of the band where it meets the plate (top, bottom, right), px. */
const BAND_FADE = { top: Math.round(110 * K), bottom: Math.round(110 * K), x: 220 };
/**
 * Generated hand-sign backgrounds ("plates"): one per pose that runs off the
 * frame's edge (its fingers continued), the frame-15 one for the rest. `w`×`h`
 * = the generated image's size, `align` = where its frame sits in it
 * (generated px, from align.cjs). Each is scaled so the frame's band matches
 * the portrait's band exactly.
 */
const PLATES = [
  // cut: the original ends this far above its bottom edge (px at output size) with a
  // short crossfade, so the generated fingertips take over without a double image
  { frames: [0, 3], file: "hand/gen-f0-2x.png", w: 1024, h: 1536, align: { scale: 0.292, dx: -34, dy: 430 }, cut: { at: 90, fade: 40 } },
  { frames: [4, 5], file: "hand/gen-f5-2x.png", w: 768, h: 1376, align: { scale: 0.267, dx: -130, dy: 382 }, cut: { at: 90, fade: 40 } },
  // the tall background itself: no hand, no clouds; scaled to cover the frame
  { frames: [6, 99], file: "hand/bg-2x.png", w: 1536, h: 2752, cover: true },
];
/**
 * Hand frames: the top of the frame fades out gradually, blurred and darkened
 * (strongest at the top edge, nothing left by `to`, a fraction of the height,
 * just above the clouds), so the eye stays on the hand.
 */
const TOP_FADE = { to: 0.3, blur: 18, dark: 0.72, rgb: [8, 3, 4] };
async function topFade(img, width) {
  const raw = await sharp(img).removeAlpha().raw().toBuffer();
  const end = Math.round(TOP_FADE.to * PH);
  const blurred = await sharp(raw, { raw: { width, height: PH, channels: 3 } })
    .extract({ left: 0, top: 0, width, height: end + 60 })
    .blur(TOP_FADE.blur)
    .raw()
    .toBuffer();
  for (let y = 0; y < end; y++) {
    const t = smooth(1 - y / end); // 1 at the top edge → 0 at `end`
    const d = TOP_FADE.dark * t;
    for (let x = 0; x < width; x++)
      for (let c = 0; c < 3; c++) {
        const o = (y * width + x) * 3 + c;
        const v = raw[o] * (1 - t) + blurred[o] * t;
        raw[o] = Math.round(v * (1 - d) + TOP_FADE.rgb[c] * d);
      }
  }
  return sharp(raw, { raw: { width, height: PH, channels: 3 } }).png().toBuffer();
}

/** Frames cut out onto the plate (the still part); the next one blends into the pan. */
const CUTOUT_LAST = 21;
/** Frames whose static background is averaged into the hand-free original. */
const BG_FRAMES = 20;
/** Frames from which the plate fades into the frame's own stretched edges (the whip-pan). */
const PAN_BLEND = { 21: 0, 22: 0.45, 23: 0.85 };
/** Hand frames: the window onto the band, centred on it. */
const C0 = Math.round((BAND.w - PW) / 2);
const BLUR_PER_PX = 1.1;
const MAX_BLUR = Math.round((140 * PH) / 1080);

const webp = (q) => ({ quality: q, effort: 5, smartSubsample: true });
const smooth = (a) => a * a * (3 - 2 * a);

async function tallPortrait() {
  const W = Math.round(1024 * K);
  const gen = await sharp(path.join(IN, "mobile-9x16/gen-2x.png")).resize(W, PH, { kernel: "lanczos3" }).removeAlpha().raw().toBuffer();
  const s = ALIGN.scale * K;
  const ow = Math.round(3840 * s), oh = Math.round(2160 * s);
  const dx = Math.round(ALIGN.dx * K), dy = Math.round(ALIGN.dy * K);
  const o = await sharp(path.join(IN, "portrait-4k.jpg")).resize(ow, oh, { kernel: "lanczos3" }).removeAlpha().raw().toBuffer();
  const out = Buffer.from(gen);
  for (let y = 0; y < oh; y++) {
    const Y = y + dy;
    if (Y < 0 || Y >= PH) continue;
    const a = smooth(Math.max(0, Math.min(1, y / SEAM.top, (oh - 1 - y) / SEAM.bottom)));
    for (let x = 0; x < ow; x++) {
      const X = x + dx;
      if (X < 0 || X >= W) continue;
      for (let c = 0; c < 3; c++) {
        const i = (Y * W + X) * 3 + c;
        out[i] = Math.round(gen[i] * (1 - a) + o[(y * ow + x) * 3 + c] * a);
      }
    }
  }
  const end = TOP_SHADE.to * K;
  for (let Y = 0; Y < end; Y++) {
    const d = TOP_SHADE.strength * Math.pow(1 - Y / end, 1.3);
    for (let X = 0; X < W; X++)
      for (let c = 0; c < 3; c++) {
        const i = (Y * W + X) * 3 + c;
        out[i] = Math.round(out[i] * (1 - d) + TOP_SHADE.rgb[c] * d);
      }
  }
  return sharp(out, { raw: { width: W, height: PH, channels: 3 } })
    .extract({ left: 0, top: 0, width: PW, height: PH })
    .png()
    .toBuffer();
}

/**
 * Hand-sign frame i as a tall image `width` wide whose left edge sits at band
 * x = -C0 (so x C0 … C0+PW of the band is centred, like the portrait).
 */
async function handScene(i, width) {
  const src = path.join(IN, `frames-4k/AboutSection_${String(i).padStart(5, "0")}.jpg`);
  const bx = -C0; // band's left edge in scene px
  const plate = await getPlate(PLATES.find((p) => i >= p.frames[0] && i <= p.frames[1]));
  const ox = plate.cover ? Math.round((PW - plate.w) / 2) : Math.round(bx - plate.align.dx * plate.k);
  const oy = plate.cover ? Math.round((PH - plate.h) / 2) : Math.round(BAND.top - plate.align.dy * plate.k);
  const w = i in PAN_BLEND ? PAN_BLEND[i] : i > 23 ? 1 : 0;

  const band = await sharp(src).resize(BAND.w, BAND.h, { kernel: "lanczos3" }).ensureAlpha().raw().toBuffer();
  const bottomEnd = BAND.h - 1 - (plate.cut?.at ?? 0), bottomFade = plate.cut?.fade ?? BAND_FADE.bottom;
  for (let y = 0; y < BAND.h; y++) {
    const ay = smooth(Math.max(0, Math.min(1, y / BAND_FADE.top, (bottomEnd - y) / bottomFade)));
    for (let x = 0; x < BAND.w; x++) band[(y * BAND.w + x) * 4 + 3] = Math.round(255 * ay * smooth(Math.min(1, (BAND.w - 1 - x) / BAND_FADE.x)));
  }
  const top = BAND.top, bot = BAND.top + BAND.h;
  // colour-match the plate to the frame: compare both just inside the band's top and
  // bottom edges (the plate has its own copy of the frame there), per channel
  const gainAt = (y0, y1) => {
    const a = [0, 0, 0], b = [0, 0, 0];
    for (let y = y0; y < y1; y++)
      for (let x = 0; x < width; x += 2) {
        const bxx = x - bx;
        if (bxx < 0 || bxx >= BAND.w) continue;
        const px = Math.max(0, Math.min(plate.w - 1, x - ox)), py = Math.max(0, Math.min(plate.h - 1, top + y - oy));
        for (let c = 0; c < 3; c++) {
          a[c] += band[(y * BAND.w + bxx) * 4 + c];
          b[c] += plate.buf[(py * plate.w + px) * 3 + c];
        }
      }
    return a.map((v, c) => (plate.cover ? 1 : Math.max(0.7, Math.min(1.4, (v + 1) / (b[c] + 1)))));
  };
  const gainTop = gainAt(0, 40), gainBot = gainAt(BAND.h - 200, BAND.h - 160);
  /** Gain for plate row y: full at the band edge, back to none over GAIN_SPAN. */
  const GAIN_SPAN = 500;
  const gainFor = (y, c) => {
    const g = y < top + BAND.h / 2 ? gainTop[c] : gainBot[c];
    const d = y < top ? (top - y) / GAIN_SPAN : y >= bot ? (y - bot) / GAIN_SPAN : 0;
    return 1 + (g - 1) * (1 - smooth(Math.min(1, d)));
  };
  // the frame's colour along its top and bottom edge (a few rows averaged)
  const edgeRows = (from, to) => {
    const r = new Float32Array(BAND.w * 3);
    for (let y = from; y < to; y++) for (let x = 0; x < BAND.w; x++) for (let c = 0; c < 3; c++) r[x * 3 + c] += band[(y * BAND.w + x) * 4 + c] / (to - from);
    return r;
  };
  const edgeTop = w > 0 ? edgeRows(1, 12) : null;
  const edgeBot = w > 0 ? edgeRows(BAND.h - 12, BAND.h - 1) : null;
  const out = Buffer.alloc(width * PH * 3);
  for (let y = 0; y < PH; y++)
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 3;
      const px = Math.max(0, Math.min(plate.w - 1, x - ox)), py = Math.max(0, Math.min(plate.h - 1, y - oy));
      for (let c = 0; c < 3; c++) out[o + c] = Math.min(255, Math.round(plate.buf[(py * plate.w + px) * 3 + c] * gainFor(y, c)));
      const bxx = x - bx;
      if (w > 0) {
        // stretched edge row of the frame, darkening away from it (also under the band's soft edge)
        const upper = y < top + BAND.h / 2;
        const edgeRow = upper ? edgeTop : edgeBot;
        const d = y < top ? (top - y) / top : y >= bot ? (y - bot) / (PH - bot) : 0;
        const k = 1 - 0.75 * smooth(Math.min(1, d));
        const e = Math.max(0, Math.min(BAND.w - 1, bxx)) * 3;
        for (let c = 0; c < 3; c++) out[o + c] = Math.round(out[o + c] * (1 - w) + edgeRow[e + c] * k * w);
      }
      const by = y - top;
      if (by >= 0 && by < BAND.h && bxx >= 0 && bxx < BAND.w) {
        const bi = (by * BAND.w + bxx) * 4, a = band[bi + 3] / 255;
        for (let c = 0; c < 3; c++) out[o + c] = Math.round(out[o + c] * (1 - a) + band[bi + c] * a);
      }
    }
  return sharp(out, { raw: { width, height: PH, channels: 3 } }).png().toBuffer();
}

const plateCache = new Map();
async function getPlate(p) {
  if (plateCache.has(p)) return plateCache.get(p);
  const k = p.cover ? Math.max(PW / p.w, PH / p.h) : K * (ALIGN.scale / p.align.scale);
  const w = Math.round(p.w * k), h = Math.round(p.h * k);
  const buf = await sharp(path.join(IN, "mobile-9x16", p.file)).resize(w, h, { kernel: "lanczos3" }).removeAlpha().raw().toBuffer();
  const plate = { buf, w, h, k, align: p.align, cut: p.cut, cover: p.cover };
  plateCache.set(p, plate);
  return plate;
}

/* ---------- cut-out: original hand + clouds onto the generated background ---------- */

const bandRaw = (i) =>
  sharp(path.join(IN, `frames-4k/AboutSection_${String(i).padStart(5, "0")}.jpg`)).resize(BAND.w, BAND.h, { kernel: "lanczos3" }).removeAlpha().raw().toBuffer();
/** Skin, including the darker shaded tones (the red beam and dark background never pass). */
const isSkin = (r, g, b) => r > 55 && r > g && g > b && g / r > 0.45 && g / r < 0.93 && r - b > 18;

/** The original background without the hand: per pixel, the median-brightness value among frames where it isn't skin. */
let cleanBgCache;
async function cleanBackground() {
  if (cleanBgCache) return cleanBgCache;
  const frames = [];
  for (let i = 0; i < BG_FRAMES; i++) frames.push(await bandRaw(i));
  const n = BAND.w * BAND.h, out = Buffer.alloc(n * 3), cand = [];
  for (let p = 0; p < n; p++) {
    cand.length = 0;
    for (const f of frames) {
      const r = f[p * 3], g = f[p * 3 + 1], b = f[p * 3 + 2];
      if (!isSkin(r, g, b)) cand.push(f);
    }
    const list = cand.length ? cand : frames;
    list.sort((a, b) => a[p * 3] + a[p * 3 + 1] + a[p * 3 + 2] - (b[p * 3] + b[p * 3 + 1] + b[p * 3 + 2]));
    const m = list[list.length >> 1];
    out[p * 3] = m[p * 3]; out[p * 3 + 1] = m[p * 3 + 1]; out[p * 3 + 2] = m[p * 3 + 2];
  }
  return (cleanBgCache = out);
}

/** Binary morphology on a 0/1 mask (square radius r): max = dilate, min = erode. */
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
/** Fills enclosed 0-regions smaller than maxArea (flood fill from each one; touching the border = open). */
function fillHoles(m, w, h, maxArea) {
  const o = Uint8Array.from(m), seen = new Uint8Array(m.length), stack = [];
  for (let s = 0; s < m.length; s++) {
    if (m[s] || seen[s]) continue;
    const region = [];
    let open = false;
    stack.push(s); seen[s] = 1;
    while (stack.length) {
      const p = stack.pop(); region.push(p);
      const x = p % w, y = (p / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) open = true;
      for (const q of [p - 1, p + 1, p - w, p + w]) {
        if (q < 0 || q >= m.length || seen[q] || m[q]) continue;
        if ((q === p - 1 && x === 0) || (q === p + 1 && x === w - 1)) continue;
        seen[q] = 1; stack.push(q);
      }
    }
    if (!open && region.length < maxArea) for (const p of region) o[p] = 1;
  }
  return o;
}

/** 0/1 mask → soft 0–1 alpha (box blur, radius r). */
function soften(m, w, h, r) {
  const t = new Float32Array(m.length), o = new Float32Array(m.length), d = 2 * r + 1;
  for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x < w + r; x++) { s += m[y * w + Math.min(w - 1, Math.max(0, x))]; if (x - d >= -r) s -= m[y * w + Math.min(w - 1, Math.max(0, x - d))]; if (x - r >= 0 && x - r < w) t[y * w + x - r] = s / d; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y < h + r; y++) { s += t[Math.min(h - 1, Math.max(0, y)) * w + x]; if (y - d >= -r) s -= t[Math.min(h - 1, Math.max(0, y - d)) * w + x]; if (y - r >= 0 && y - r < h) o[(y - r) * w + x] = s / d; } }
  return o;
}

/**
 * Still frame i: the plate, with the original hand (what differs from the
 * hand-free background) and clouds (by whiteness, de-tinted from the old red
 * beam behind them) placed on it. For frames with a finger plate, the
 * fingertips below the original come from the old composite (skin mask).
 */
async function cutoutFrame(i) {
  const bg = await cleanBackground();
  const plate = await getPlate(PLATES[PLATES.length - 1]);
  const pox = Math.round((PW - plate.w) / 2), poy = Math.round((PH - plate.h) / 2);
  const fingers = PLATES.find((p) => !p.cover && i >= p.frames[0] && i <= p.frames[1]);
  // source pixels in window coords: the old composite when fingertips are needed, else the original band
  const src = fingers ? await sharp(await handScene(i, PW)).raw().toBuffer() : null;
  const band = await bandRaw(i);
  const bx = -C0, top = BAND.top;
  const at = (x, y) => {
    if (src) return (y * PW + x) * 3;
    return null;
  };
  // hand mask in window coords: skin (filled), plus what differs from the hand-free
  // background but only near the skin (outline, ring, rim light; not background flicker)
  const mask = new Uint8Array(PW * PH), skin = new Uint8Array(PW * PH);
  const cutY = fingers ? top + BAND.h - 1 - fingers.cut.at - fingers.cut.fade : top + BAND.h;
  for (let y = 0; y < PH; y++)
    for (let x = 0; x < PW; x++) {
      const by = y - top, bxx = x - bx;
      if (y < cutY && by >= 0 && by < BAND.h && bxx >= 0 && bxx < BAND.w) {
        const p = (by * BAND.w + bxx) * 3;
        const d = Math.abs(band[p] - bg[p]) + Math.abs(band[p + 1] - bg[p + 1]) + Math.abs(band[p + 2] - bg[p + 2]);
        mask[y * PW + x] = d > 70 ? 1 : 0;
        skin[y * PW + x] = isSkin(band[p], band[p + 1], band[p + 2]) ? 1 : 0;
      } else if (src && y >= cutY - 40) {
        const p = at(x, y);
        skin[y * PW + x] = isSkin(src[p], src[p + 1], src[p + 2]) ? 1 : 0;
      }
    }
  let sk = morph(morph(skin, PW, PH, 2, false), PW, PH, 2, true); // drop stray skin-coloured specks
  sk = morph(morph(sk, PW, PH, 14, true), PW, PH, 14, false); // fill shading, nails, the ring
  const near = morph(sk, PW, PH, 10, true);
  let m = new Uint8Array(PW * PH);
  for (let p = 0; p < m.length; p++) m[p] = sk[p] | (mask[p] & near[p]);
  m = morph(morph(m, PW, PH, 4, true), PW, PH, 4, false);
  m = fillHoles(m, PW, PH, 60000); // e.g. the ring's red face: same red as the old beam behind it
  m = morph(m, PW, PH, 1, true); // take in the outline
  const hand = soften(m, PW, PH, 2);

  const out = Buffer.alloc(PW * PH * 3);
  for (let y = 0; y < PH; y++)
    for (let x = 0; x < PW; x++) {
      const o = (y * PW + x) * 3;
      const pp = ((y - poy) * plate.w + (x - pox)) * 3;
      let r = plate.buf[pp], g = plate.buf[pp + 1], b = plate.buf[pp + 2];
      const by = y - top, bxx = x - bx;
      const inBand = by >= 0 && by < BAND.h && bxx >= 0 && bxx < BAND.w;
      // source pixel: the composite below the cut (fingertips), else the original band
      let sr, sg, sb;
      if (src && (y >= cutY || !inBand)) { const p = at(x, y); sr = src[p]; sg = src[p + 1]; sb = src[p + 2]; }
      else if (inBand) { const p = (by * BAND.w + bxx) * 3; sr = band[p]; sg = band[p + 1]; sb = band[p + 2]; }
      if (sr !== undefined) {
        // clouds: whiteness, with the red of the old beam taken out of their soft edges
        const cr0 = sr, cg = sg, cb = sb, cloudOk = inBand && y < cutY;
        const ca = cloudOk && !isSkin(cr0, cg, cb) ? smooth(Math.max(0, Math.min(1, (Math.min(cg, cb) - 45) / 95))) : 0;
        if (ca > 0) {
          const cr = Math.min(cr0, (cg + cb) / 2 + 18);
          r = r * (1 - ca) + cr * ca; g = g * (1 - ca) + cg * ca; b = b * (1 - ca) + cb * ca;
        }
        const ha = hand[y * PW + x];
        if (ha > 0) { r = r * (1 - ha) + sr * ha; g = g * (1 - ha) + sg * ha; b = b * (1 - ha) + sb * ha; }
      }
      out[o] = Math.round(r); out[o + 1] = Math.round(g); out[o + 2] = Math.round(b);
    }
  return sharp(out, { raw: { width: PW, height: PH, channels: 3 } }).png().toBuffer();
}


/**
 * Frames 0–5 (fingers run off the original's bottom edge): the generated
 * full-hand image for that pose, used whole (hand/gen-f0-2x.png for 0–3,
 * hand/gen-f5-2x.png for 4–5), at the same scale and place as the band.
 */
async function wholeImageFrame(i) {
  const p = PLATES.find((q) => !q.cover && i >= q.frames[0] && i <= q.frames[1]);
  const plate = await getPlate(p);
  const ox = Math.round(-C0 - plate.align.dx * plate.k), oy = Math.round(BAND.top - plate.align.dy * plate.k);
  const out = Buffer.alloc(PW * PH * 3);
  for (let y = 0; y < PH; y++)
    for (let x = 0; x < PW; x++) {
      const px = Math.max(0, Math.min(plate.w - 1, x - ox)), py = Math.max(0, Math.min(plate.h - 1, y - oy));
      const q = (py * plate.w + px) * 3, o = (y * PW + x) * 3;
      out[o] = plate.buf[q]; out[o + 1] = plate.buf[q + 1]; out[o + 2] = plate.buf[q + 2];
    }
  return sharp(out, { raw: { width: PW, height: PH, channels: 3 } }).png().toBuffer();
}

(async () => {
  const only = process.env.ONLY ? process.env.ONLY.split(",").map(Number) : null;
  for (let i = 0; i < FROM; i++) {
    if (only && !only.includes(i)) continue;
    let img;
    if (PLATES.some((q) => !q.cover && i >= q.frames[0] && i <= q.frames[1])) img = await wholeImageFrame(i);
    else if (i <= CUTOUT_LAST) img = await cutoutFrame(i);
    else if (i === CUTOUT_LAST + 1) {
      // into the pan: half the cut-out, half the whole original frame
      const a = await sharp(await cutoutFrame(i)).raw().toBuffer();
      const b = await sharp(await handScene(i, PW)).raw().toBuffer();
      for (let p = 0; p < a.length; p++) a[p] = (a[p] + b[p]) >> 1;
      img = await sharp(a, { raw: { width: PW, height: PH, channels: 3 } }).png().toBuffer();
    } else img = await handScene(i, PW);
    img = await topFade(img, PW);
    await sharp(img).webp(webp(76)).toFile(path.join(OUT, `f_${String(i).padStart(3, "0")}.webp`));
    process.stdout.write(`${i} `);
  }
  if (only) return console.log("(partial)");
  const portrait = await tallPortrait();
  await sharp(portrait).toFile(path.join(IN, "mobile-9x16/portrait-phone.png"));
  for (const f of ["portrait.webp", `f_${String(LAST).padStart(3, "0")}.webp`])
    await sharp(portrait).webp(webp(80)).toFile(path.join(OUT, f));
  console.log(`portrait ${PW}×${PH}`);

  // Frame 27, wide enough to slide left by the whole pan.
  const sceneW = PW + START_OFF;
  const scene = await topFade(await handScene(FROM, sceneW), sceneW);
  await sharp(scene).extract({ left: 0, top: 0, width: PW, height: PH }).webp(webp(76)).toFile(path.join(OUT, `f_${String(FROM).padStart(3, "0")}.webp`));
  const c0 = 0;

  const px = await sharp(portrait).ensureAlpha().raw().toBuffer();
  for (let y = 0; y < PH; y++) for (let x = 0; x < FEATHER; x++) px[(y * PW + x) * 4 + 3] = Math.round((255 * x) / FEATHER);
  const feathered = await sharp(px, { raw: { width: PW, height: PH, channels: 4 } }).png().toBuffer();

  const steps = LAST - FROM;
  const offAt = (k) => START_OFF * Math.pow(1 - k / steps, 2);
  for (let k = 1; k < steps; k++) {
    const off = Math.round(offAt(k));
    const pan = START_OFF - off; // how far the hand-sign scene has slid left
    const blur = Math.round(Math.min(MAX_BLUR, (offAt(k - 1) - offAt(k)) * BLUR_PER_PX));
    const left = Math.min(c0 + pan, sceneW - PW);
    const bg = await sharp(scene).extract({ left, top: 0, width: PW, height: PH }).toBuffer();
    const fg = await sharp(feathered).extract({ left: 0, top: 0, width: PW - off, height: PH }).toBuffer();
    let img = sharp(await sharp(bg).composite([{ input: fg, left: off, top: 0 }]).removeAlpha().toBuffer());
    if (blur >= 3) {
      const kw = blur | 1; // odd width; sharp needs a ≥3-row kernel, so blur only the middle row
      img = sharp(
        await img
          .convolve({ width: kw, height: 3, kernel: [...Array(kw).fill(0), ...Array(kw).fill(1), ...Array(kw).fill(0)], scale: kw })
          .toBuffer(),
      );
    }
    await img.webp(webp(blur >= 3 ? 70 : 78)).toFile(path.join(OUT, `f_${String(FROM + k).padStart(3, "0")}.webp`));
    process.stdout.write(`${FROM + k} `);
  }
  console.log("done");
})();
