/**
 * Exports the About scroll-sequence frames from the 4K masters (see
 * docs/SEQUENCE.md) into the size tiers the component picks between:
 *
 *   public/sequence/f_###.webp       1600×900   laptops at 1×, small windows
 *   public/sequence/xl/f_###.webp    2560×1440  1080p+ monitors, high-DPI laptops
 *   public/sequence/4k/f_000|046     3840×2160  first + last frame on 4K screens
 *   …/portrait.webp in every tier    the live portrait layer (= last frame)
 *
 * The phone tier (public/sequence/m/) is built by scripts/make-phone-ending.cjs.
 *
 * Reads (git-ignored): public/_incoming/frames-4k/AboutSection_#####.jpg,
 *                      public/_incoming/portrait-4k.jpg
 * Usage: node scripts/export-sequence.cjs
 */
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "public/_incoming/frames-4k");
/** Replacement 4K frames, used instead of frames-4k when a file with the same name is here. */
const SRC_DESKTOP = path.join(ROOT, "public/_incoming/frames-4k-desktop");
const PORTRAIT = path.join(ROOT, "public/_incoming/portrait-4k.jpg");
const OUT = path.join(ROOT, "public/sequence");

// Mirror src/content/sequence.ts
const FRAME_COUNT = 47;

const webp = (q) => ({ quality: q, effort: 5, smartSubsample: true });

async function exportOne(src, base, { fourK }) {
  const img = sharp(src);
  await img.clone().resize(1600, 900, { kernel: "lanczos3" }).webp(webp(80)).toFile(path.join(OUT, base));
  await img.clone().resize(2560, 1440, { kernel: "lanczos3" }).webp(webp(76)).toFile(path.join(OUT, "xl", base));
  if (fourK) await img.clone().webp(webp(78)).toFile(path.join(OUT, "4k", base));
}

(async () => {
  for (const d of ["", "xl", "4k"]) fs.mkdirSync(path.join(OUT, d), { recursive: true });
  const last = FRAME_COUNT - 1;
  for (let i = 0; i < FRAME_COUNT; i++) {
    const file = `AboutSection_${String(i).padStart(5, "0")}.jpg`;
    const src = fs.existsSync(path.join(SRC_DESKTOP, file)) ? path.join(SRC_DESKTOP, file) : path.join(SRC, file);
    await exportOne(src, `f_${String(i).padStart(3, "0")}.webp`, { fourK: i === 0 || i === last });
    process.stdout.write(`${i} `);
  }
  await exportOne(PORTRAIT, "portrait.webp", { fourK: true });
  console.log("portrait");
})();
