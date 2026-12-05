/**
 * Desktop hand-sign frames (0 … CAM.to) with a camera move baked in. The
 * original frames cut the fingertips off at the bottom (frames 0–5), so the
 * clip opens pulled back and lower on the hand-sign scene
 * (scripts/hand-scene.cjs: original frame + generated plate + full fingers)
 * and eases slowly to the original framing by CAM.to, before the whip-pan.
 *
 * The original art itself pulls back across the hand sign (its background
 * zooms out ~13%, see BG_ZOOM in hand-scene.cjs), so the camera easing in
 * over the same frames mostly cancels it out: the background stays nearly
 * still on screen while the hand comes a little closer. (A quick push-in over
 * frames 1–7 read as an odd zoom: in, then the art's own zoom-out.)
 *
 * Writes public/_incoming/frames-4k-desktop/AboutSection_#####.jpg, which
 * scripts/export-sequence.cjs uses in place of frames-4k. Run that next.
 * Prints where the seal accent (effects.seal) lands on frame 7, for
 * `effects.seal.atWide` in src/content/sequence.ts.
 *
 * Usage: node scripts/make-desktop-hand.cjs
 */
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const { SCENE, FW, FH, scene, fingertipY, bgZoom } = require("./hand-scene.cjs");

const OUT = path.join(__dirname, "../public/_incoming/frames-4k-desktop");

/**
 * z0: zoom on frame 0 (1 = the original framing). tipAt: where frame 0's
 * lowest fingertip sits, as a fraction of the screen height (above the "Keep
 * scrolling" hint). The camera holds on frame 0, then eases (sine in-out) from
 * frame `from` to the original framing at `to` (the last still frame before
 * the whip-pan). `tilt`: the low framing (for the fingertips of frames 0–5)
 * tilts up to one centred on the frame over these frames, following the hand
 * as it rises into the sign; staying low cut off the raised fingers (7–18).
 */
const CAM = { z0: 0.78, tipAt: 0.88, from: 1, to: 21, tilt: { from: 3, to: 9 } };
/** effects.seal in src/content/sequence.ts: frame, and where it centres in the original framing. */
const SEAL = { frame: 7, at: { x: 0.47, y: 0.55 } };

const ease = (t) => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, t)))) / 2;
const src = (i) => path.join(__dirname, `../public/_incoming/frames-4k/AboutSection_${String(i).padStart(5, "0")}.jpg`);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) fs.unlinkSync(path.join(OUT, f)); // drop frames from an earlier, longer/shorter run
  const tip = (await fingertipY(0)) - SCENE.band.y; // frame px
  const w0 = FW / CAM.z0, h0 = FH / CAM.z0;
  const start = { cx: FW / 2, top: tip - CAM.tipAt * h0, w: w0 };
  const end = { cx: FW / 2, w: FW };
  for (let i = 0; i <= CAM.to; i++) {
    const t = ease((i - CAM.from) / (CAM.to - CAM.from));
    const file = path.join(OUT, `AboutSection_${String(i).padStart(5, "0")}.jpg`);
    // zoom interpolated in log space so the move has an even feel
    const w = Math.exp(Math.log(start.w) * (1 - t) + Math.log(end.w) * t);
    const h = (w * FH) / FW;
    const cx = start.cx + (end.cx - start.cx) * t;
    const tt = ease((i - CAM.tilt.from) / (CAM.tilt.to - CAM.tilt.from));
    const top = start.top + ((FH - h) / 2 - start.top) * tt; // low → centred on the frame
    const view = { x: cx - w / 2, y: top, w, h };
    const zoom = FW / w;
    let note = `zoom ${zoom.toFixed(3)}, view rows ${Math.round(top)}–${Math.round(top + h)}, background on screen ${(zoom * bgZoom(i)).toFixed(3)}`;
    if (i === SEAL.frame) note += `, seal at x ${((SEAL.at.x * FW - view.x) / w).toFixed(3)} y ${((SEAL.at.y * FH - view.y) / h).toFixed(3)}`;
    console.log(`${i}: ${note}`);
    if (t >= 1) {
      // landed: the original frame itself (the scene blends the plate into its outer edge)
      fs.copyFileSync(src(i), file);
      continue;
    }
    const raw = await scene(i);
    const rect = { left: Math.round(view.x + SCENE.band.x), top: Math.round(view.y + SCENE.band.y), width: Math.round(w), height: Math.round(h) };
    await sharp(raw, { raw: { width: SCENE.size, height: SCENE.size, channels: 3 } })
      .extract(rect)
      .resize(FW, FH, { kernel: "lanczos3" })
      .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
      .toFile(file);
  }
  console.log("done");
})();
