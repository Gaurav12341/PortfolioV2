# Scroll sequence: how to rebuild the assets

The About intro (`src/components/sections/about/about-scroll-section.tsx`) plays
47 frames on a canvas as a clip at a steady fps when scrolled into (not scrubbed; see `cutscene` in sequence.ts). Frames 0–27 are the illustrated hand-sign sequence. Frames
28–46 are generated: the camera keeps panning right and eases to a stop on the
portrait, with horizontal motion blur that fades as it slows. Frame 46 is the
portrait itself, so the live portrait layer (push-in, parallax) takes over with no
visible cut. All tunables live in `src/content/sequence.ts`.

Sources stay in `public/_incoming/` (git-ignored). Outputs go to `public/sequence/`.
ffmpeg comes from the `ffmpeg-static` dev dependency, so nothing global is needed.

Frames are AI-upscaled 2x to 4K masters first (Real-ESRGAN `realesr-animevideov3`, a
video model, so it stays consistent frame to frame; tested Dec 2026 against
`realesrgan-x4plus-anime`, which smeared the scanline/speckle texture). The upscaler is a
standalone build in `.venv-tools/realesrgan/` (git-ignored; from the v0.2.5.0 GitHub
release, `realesrgan-ncnn-vulkan-20220424-windows.zip`). ~30s on the GTX 1650 Ti.

```bash
# 1. Pan frames 28–46 at 1080p (only needed if the 1080p set is used again).
node scripts/make-pan-frames.cjs

# 2. 4K masters: upscale frames 0–27 + the portrait.
IN=public/_incoming/upscale-in; OUT=public/_incoming/upscale-out; mkdir -p $IN $OUT public/_incoming/frames-4k
for i in $(seq -f "%05g" 0 27); do cp public/_incoming/frames/AboutSection_$i.jpg $IN/; done
cp public/_incoming/portrait-generated.jpg $IN/portrait.jpg
.venv-tools/realesrgan/realesrgan-ncnn-vulkan.exe -i $IN -o $OUT -n realesr-animevideov3 -s 2 -f png
node -e "const s=require('sharp'),fs=require('fs');(async()=>{for(const f of fs.readdirSync('$OUT')){const o=f==='portrait.png'?'public/_incoming/portrait-4k.jpg':'public/_incoming/frames-4k/'+f.replace('.png','.jpg');await s('$OUT/'+f).jpeg({quality:95,chromaSubsampling:'4:4:4'}).toFile(o)}})()"
rm -rf $IN $OUT

# 3. 4K pan frames 28–46 from the upscaled frame 27 + portrait.
PAN_SCALE=2 PAN_FRAMES=public/_incoming/frames-4k PAN_PORTRAIT=public/_incoming/portrait-4k.jpg node scripts/make-pan-frames.cjs

# 4. Desktop hand sign (frames 0–21): the camera starts pulled back and low on the hand-sign
#    scene so the whole hand shows, tilts up to centre over frames 3–9 as the hand rises, and
#    eases to the original framing by frame 21. It prints where the seal lands on frame 7:
#    copy that into effects.seal.atWide in src/content/sequence.ts.
#    Writes public/_incoming/frames-4k-desktop/, which step 5 prefers over frames-4k.
node scripts/make-desktop-hand.cjs

# 5. Export the desktop tiers (~2 min): d 1600, xl 2560, 4k (first/last frame + portrait).
node scripts/export-sequence.cjs

# 6. Phone tier (m, 1482×2400): tall portrait (whole pose), the pan into it, and the
#    hand-sign frames (windows onto the same hand-sign scene as desktop).
#    Needs mobile-9x16/gen-2x.png (see "Phone portrait") and the plate (see "Hand-sign scene").
node scripts/make-phone-ending.cjs
```

The component picks the tier per screen (`pickTier` in about-scroll-section.tsx): phone-shaped
screens (3:4 or taller) get `m`; otherwise the device-pixel width the frame is drawn at picks
`d` (≤1700) or `xl`, plus the `4k` first/last frame and portrait above 2700. If `panStart` or
`frameCount` change in sequence.ts, update the copies at the top of export-sequence.cjs and
make-phone-ending.cjs too. Every `m` image is framed for a centred crop.

## Phone portrait

A 16:9 portrait cropped to a phone shows only a narrow slice, so phones end on a tall
version instead. It was made once by extending the portrait up and down with ChatGPT
(prompt in `public/_incoming/mobile-9x16/PROMPT.md`, git-ignored), saved as
`mobile-9x16/gen-raw.png` (1024×1536) and upscaled:

```bash
.venv-tools/realesrgan/realesrgan-ncnn-vulkan.exe -i public/_incoming/mobile-9x16/gen-raw.png   -o public/_incoming/mobile-9x16/gen-2x.png -n realesr-animevideov3 -s 2
```

make-phone-ending.cjs pastes the original 4K art back over the generated middle (so the
face and figure are the real artwork), darkens the plain wall at the top and crops it
centred between the fingertips and the face. With a new generated image, rerun
`node public/_incoming/mobile-9x16/align.cjs "$PWD" <gen-raw.png> public/_incoming/portrait-4k.jpg`
and copy its scale/dx/dy into `ALIGN` in the script.

## Hand-sign scene (frames 0–23, desktop and phone)

`scripts/hand-scene.cjs` builds one scene per hand-sign frame: the original 4K frame, placed
whole on a generated background plate that extends it on every side, plus (frames 0–5, whose
fingers run off the original's bottom edge) the fingertips from the generated full-hand images
`hand/gen-f0-2x.png` (0–3) and `hand/gen-f5-2x.png` (4–5) (aligned with align.cjs,
`RX0=1100 RX1=2700 RY0=1300 RY1=2100`), skin-masked and colour-matched. The plate is matched
to each frame along its edges (per-column at top and bottom). The original art slowly pulls back across the
hand sign (its beam narrows ~13% from frame 6 to 20), so the plate is zoomed per frame to match
(`BG_ZOOM` in hand-scene.cjs, fitted to the beam edges); a static plate showed two beam widths. Desktop frames 0–6 and phone frames
0–23 are crops of these scenes, so the background never changes under the hand (Dec 2026: the
phone used three different generated backgrounds before, which jumped at frames 3→4 and 5→6).

The plate: `public/_incoming/plate/plate.png`, Gemini outpaint of `plate-canvas.png` (frame 0
with the hand cut out, centred in a 2048² canvas; `placement.json` says where; prompt in
`plate/PROMPT.md`). The Gemini sparkle mark (bottom right) is painted out → `plate-clean.png`, then
upscaled → `plate-2x.png`:

```bash
.venv-tools/realesrgan/realesrgan-ncnn-vulkan.exe -i public/_incoming/plate/plate-clean.png -o public/_incoming/plate/plate-2x.png -n realesr-animevideov3 -s 2
```

From frame 22 the phone whip-pan fades into the original frames whole (with their stretched edge
rows). After regenerating, bump `assetVersion` in src/content/sequence.ts so browsers drop
their cached frames. The old phone backgrounds (`hand/bg-2x.png` etc.) are no longer used.

## Using a reshoot

1. Put the new frames in `public/_incoming/frames/` as `AboutSection_00000.jpg …`.
2. Update `FROM`/`TO` in `scripts/make-pan-frames.cjs` (last illustrated frame / last
   frame) and run it.
3. Rerun steps 2–4 above (update the 0–27 range in step 2 to the new last illustrated frame).
4. Set `frameCount` (`TO + 1`) and `panStart` (`FROM + 1`) in `src/content/sequence.ts`.
5. A new portrait also needs a new phone portrait (see "Phone portrait").

The script overwrites `AboutSection_00046.jpg` with the portrait. The file that was
there before (a copy of `portrait-generated.jpg`) is backed up in
`public/_incoming/reference/` and can be deleted.

## Two-layer depth parallax (currently off)

The component supports a separate subject layer: set `portrait.subject` to
`{ desktop, mobile }` paths. Leave it `null` until there is a clean cut-out.

The rembg cut-out (`isnet-anime` model, Nov 2026) lost the legs and left a floating knee
fragment, so it would tear at the waist when the layers move apart. To try again, make a
full-body cut-out in Photopea and save it as `public/_incoming/portrait-subject.png` at the
same 1920×1080 size as the portrait. Then:

```bash
$FF -y -i public/_incoming/portrait-subject.png -vf "scale=1600:-2" -c:v libwebp -pix_fmt yuva420p -quality 82 public/sequence/portrait-subject.webp
$FF -y -i public/_incoming/portrait-subject.png -vf "scale=900:-2"  -c:v libwebp -pix_fmt yuva420p -quality 80 public/sequence/m/portrait-subject.webp
```

With the mouse at each corner of the section, check the edges for a double outline. If you
see one, lower `bgDepth` in `sequence.ts`.

## Other portraits

```bash
# Anime portrait (contact section until the laptop image arrives), from PHASES.md Appendix A
$FF -y -i public/_incoming/portrait-anime.png -vf "scale=-2:1200:flags=lanczos" -c:v libwebp -quality 80 public/images/portrait-anime.webp
$FF -y -i public/_incoming/portrait-anime.png -vf "scale=-2:750:flags=lanczos"  -c:v libwebp -quality 78 public/images/portrait-anime-sm.webp

# Full-body cut-out (About opener). The source has a plain background, so rembg is clean.
# Cut-out: .venv-tools (rembg, isnet-anime) -> public/_incoming/portrait-full-subject.png
$FF -y -i public/_incoming/portrait-full-subject.png -vf "scale=-2:1400:flags=lanczos" -c:v libwebp -pix_fmt yuva420p -quality 85 public/images/portrait-full.webp
$FF -y -i public/_incoming/portrait-full-subject.png -vf "scale=-2:960:flags=lanczos"  -c:v libwebp -pix_fmt yuva420p -quality 82 public/images/portrait-full-sm.webp
```

```bash
# Booking card workstation illustration (replaces portrait-anime in the contact card;
# portrait-anime.webp is still the Person image in structured-data.tsx)
node -e "const s=require('sharp'),f='public/_incoming/Neon Anime Programmer Workspace.png';s(f).webp({quality:80,effort:6}).toFile('public/images/workspace.webp');s(f).resize({width:800,kernel:'lanczos3'}).webp({quality:78,effort:6}).toFile('public/images/workspace-sm.webp')"
```
