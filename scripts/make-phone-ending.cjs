/**
 * Builds every phone (m tier) frame of the About scroll sequence (see
 * docs/SEQUENCE.md): a tall portrait that shows the whole pose on a phone
 * (outstretched hand, face, crossed legs, throne) instead of a narrow slice of
 * the 16:9 one, the pan frames that whip into it, and the hand-sign frames.
 *
 * The hand-sign frames are drawn at the same scale and height as the original
 * art inside the tall portrait (a band across the middle), so the hand isn't
 * blown up compared to the ending. They are windows onto the shared
 * hand-sign scene (scripts/hand-scene.cjs: the original frame on one
 * generated plate, with the full fingers for frames 0–5), the same scene the
 * desktop opening is cut from, so the background never changes under the
 * hand. From the whip-pan on (PAN_BLEND) the plate gives way to the frame's
 * own stretched edge rows, since a static plate would not pan with them.
 *
 * The tall portrait = an AI-extended version of the portrait (top + bottom
 * generated) with the original 4K art pasted back over its middle, so the
 * face and figure stay the real artwork. ALIGN maps the 4K portrait onto the
 * generated image (found by public/_incoming/mobile-9x16/align.cjs).
 *
 * Reads (git-ignored):
 *   public/_incoming/mobile-9x16/gen-2x.png   generated tall image, Real-ESRGAN 2× (2048×3072)
 *   public/_incoming/portrait-4k.jpg
 *   public/_incoming/frames-4k/AboutSection_00000 … 00027.jpg   hand-sign frames
 *   + what scripts/hand-scene.cjs reads
 * Writes:
 *   public/_incoming/mobile-9x16/portrait-phone.png    master
 *   public/sequence/m/f_000 … f_046.webp, m/portrait.webp
 *
 * Usage: node scripts/make-phone-ending.cjs   (ONLY=0,1,2 rebuilds just those hand frames)
 * Every m-tier image is framed for a centred crop (the component crops phones at 0.5).
 */
const path = require("path");
const sharp = require("sharp");
const handScene = require("./hand-scene.cjs");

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
/** Soft edges of the band where it meets its stretched edges (top, bottom, right), px. */
const BAND_FADE = { top: Math.round(110 * K), bottom: Math.round(110 * K), x: 220 };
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

/**
 * Hand frames up to SCENE_LAST are windows onto the shared scene; the next
 * ones blend from it into the frame's own stretched edges (weight = how much
 * of the stretched version) as the whip-pan starts; after that, stretched only.
 */
const SCENE_LAST = 21;
const PAN_BLEND = { 22: 0.45, 23: 0.85 };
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

/** Hand-sign frame i as the phone window onto the shared scene (PW×PH PNG). */
async function sceneFrame(i) {
  const s = BAND.h / handScene.FH; // scene px → output px
  const { band } = handScene.SCENE;
  const rect = { x: band.x + C0 / s, y: band.y - BAND.top / s, w: PW / s, h: PH / s };
  return handScene.crop(await handScene.scene(i), rect, PW, PH);
}

/**
 * Hand-sign frame i whole, with its top and bottom edge rows stretched out
 * above and below it (darkening away from it), as a tall image `width` wide
 * whose left edge sits at band x = -C0 (so x C0 … C0+PW of the band is
 * centred, like the portrait). Used for the whip-pan, where the frame moves.
 */
async function panScene(i, width) {
  const src = path.join(IN, `frames-4k/AboutSection_${String(i).padStart(5, "0")}.jpg`);
  const bx = -C0; // band's left edge in scene px
  const band = await sharp(src).resize(BAND.w, BAND.h, { kernel: "lanczos3" }).ensureAlpha().raw().toBuffer();
  for (let y = 0; y < BAND.h; y++) {
    const ay = smooth(Math.max(0, Math.min(1, y / BAND_FADE.top, (BAND.h - 1 - y) / BAND_FADE.bottom)));
    for (let x = 0; x < BAND.w; x++) band[(y * BAND.w + x) * 4 + 3] = Math.round(255 * ay * smooth(Math.min(1, (BAND.w - 1 - x) / BAND_FADE.x)));
  }
  const top = BAND.top, bot = BAND.top + BAND.h;
  // the frame's colour along its top and bottom edge (a few rows averaged)
  const edgeRows = (from, to) => {
    const r = new Float32Array(BAND.w * 3);
    for (let y = from; y < to; y++) for (let x = 0; x < BAND.w; x++) for (let c = 0; c < 3; c++) r[x * 3 + c] += band[(y * BAND.w + x) * 4 + c] / (to - from);
    return r;
  };
  const edgeTop = edgeRows(1, 12);
  const edgeBot = edgeRows(BAND.h - 12, BAND.h - 1);
  const out = Buffer.alloc(width * PH * 3);
  for (let y = 0; y < PH; y++)
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 3;
      const bxx = x - bx;
      // stretched edge row of the frame, darkening away from it (also under the band's soft edge)
      const edgeRow = y < top + BAND.h / 2 ? edgeTop : edgeBot;
      const d = y < top ? (top - y) / top : y >= bot ? (y - bot) / (PH - bot) : 0;
      const k = 1 - 0.75 * smooth(Math.min(1, d));
      const e = Math.max(0, Math.min(BAND.w - 1, bxx)) * 3;
      for (let c = 0; c < 3; c++) out[o + c] = Math.round(edgeRow[e + c] * k);
      const by = y - top;
      if (by >= 0 && by < BAND.h && bxx >= 0 && bxx < BAND.w) {
        const bi = (by * BAND.w + bxx) * 4, a = band[bi + 3] / 255;
        for (let c = 0; c < 3; c++) out[o + c] = Math.round(out[o + c] * (1 - a) + band[bi + c] * a);
      }
    }
  return sharp(out, { raw: { width, height: PH, channels: 3 } }).png().toBuffer();
}

(async () => {
  const only = process.env.ONLY ? process.env.ONLY.split(",").map(Number) : null;
  for (let i = 0; i < FROM; i++) {
    if (only && !only.includes(i)) continue;
    let img;
    if (i <= SCENE_LAST) img = await sceneFrame(i);
    else if (i in PAN_BLEND) {
      const a = await sharp(await sceneFrame(i)).raw().toBuffer();
      const b = await sharp(await panScene(i, PW)).raw().toBuffer();
      const w = PAN_BLEND[i];
      for (let p = 0; p < a.length; p++) a[p] = Math.round(a[p] * (1 - w) + b[p] * w);
      img = await sharp(a, { raw: { width: PW, height: PH, channels: 3 } }).png().toBuffer();
    } else img = await panScene(i, PW);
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
  const scene = await topFade(await panScene(FROM, sceneW), sceneW);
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
