/**
 * Shaders of the projected demo video (hologram.tsx).
 *
 * Everything is measured in CSS pixels from the centre of the picture, y down.
 * Depth runs from 0, the opening the picture left in the page, to 1, the
 * screen of light floating in front of it. Past 1 is closer to the viewer
 * still: the picture hovers there, in its own colours.
 */

/** Places a point that sits at depth t: `s` is how big things look there, `k` how far they have moved toward the opening. */
const PERSPECTIVE = /* glsl */ `
uniform vec3 uPort; // the opening: offset from the picture's centre (xy), size relative to it (z)
vec2 depthAt(float t) {
  float s = 1.0 / mix(1.0 / uPort.z, 1.0, t);
  return vec2(s, (1.0 - s) / max(1.0 - uPort.z, 0.001));
}
`;

export const HOLO_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }
`;

export const HOLO_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uPic;
uniform vec2 uRes;    // canvas
uniform vec4 uRect;   // the picture: centre (xy), half size (zw)
uniform float uBar;   // height of the controls under it: the screen carries them too
uniform float uT;
uniform float uDpr;
uniform float uSteps; // slices of the light volume
uniform float uHolo;  // 0: the plain video, 1: the projection
uniform float uShow;  // overall opacity
uniform float uBurst; // strength of the signal glitch right now
uniform float uMove;  // 0 under reduced motion
out vec4 o;
${PERSPECTIVE}
const vec3 ICE = vec3(0.30, 0.74, 0.90); // the colour of the light

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float box(vec2 q, vec2 half_, float r) {
  vec2 d = abs(q) - half_ + r;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}
/* a soft bump, 1 at x = 0: no crease in the middle, so it never reads as a line */
float bump(float x, float w) { x /= w; return exp(-x * x); }
/* the picture out of focus: four taps between the texels, or its small copies show as blocks */
vec3 blurred(vec2 uv) {
  vec2 d = 0.75 / vec2(textureSize(uPic, 5));
  vec2 e = vec2(d.x, -d.y);
  return 0.25 * (textureLod(uPic, uv + d, 5.0).rgb + textureLod(uPic, uv - d, 5.0).rgb
    + textureLod(uPic, uv + e, 5.0).rgb + textureLod(uPic, uv - e, 5.0).rgb);
}
vec2 uvOf(vec2 q) { return q / (2.0 * uRect.zw) + 0.5; }
vec2 at(vec2 p, float t) { vec2 d = depthAt(t); return (p - uPort.xy * d.y) / d.x; }
/* the screen: the picture plus its controls, with round corners */
float screen(vec2 q, float u) { return box(q - vec2(0.0, uBar * 0.5), uRect.zw + vec2(0.0, uBar * 0.5), 34.0 * u); }

void main() {
  vec2 frag = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 p = frag - uRect.xy;
  float u = uRect.w / 316.0; // everything soft scales with the picture
  float grain = hash(gl_FragCoord.xy + fract(uT) * 61.0);
  float mask = 1.0 - smoothstep(-0.5, 0.5, box(p, uRect.zw, 0.0));
  vec4 plain = vec4(textureLod(uPic, uvOf(p), 0.35).rgb, 1.0) * mask;

  /* glitch: while a burst lasts, slices of the whole hologram slip sideways, edges included */
  float tick = floor(uT * 14.0);
  float y = p.y / (2.0 * uRect.w) + 0.5;
  float slab = hash(vec2(floor(y * 7.0 + hash(vec2(tick, 1.0)) * 7.0), tick));
  float sliver = hash(vec2(floor(y * 48.0), tick + 3.0));
  float slip = step(0.55, slab) * (slab - 0.775) * 0.3 + step(0.7, sliver) * (sliver - 0.85) * 0.24;
  p.x += (slip * 2.0 * uRect.z + sin(y * 44.0 + uT * 70.0) * 3.0 * u) * uBurst;
  p.y += (hash(vec2(tick, 8.0)) - 0.5) * 0.05 * uRect.w * uBurst;
  // and a few slices lose the colour signal: only a dim blue is left. Slow and dark on purpose, no flashing
  float slow = floor(uT * 5.0);
  float lost = step(0.87, hash(vec2(floor(y * 12.0 + hash(vec2(slow, 2.0)) * 9.0), slow + 9.0))) * step(0.3, uBurst);

  /* fine lines, a slow bright band, a faint flutter */
  float lines = sin(p.y * 2.0944);
  float band = bump(fract(y * 0.5 - uT * 0.07) - 0.5, 0.09);
  float flutter = 1.0 - uMove * 0.03 * hash(vec2(floor(uT * 14.0), 3.0));

  /* the screen, a sheet of light: a little stronger toward its rim, then it melts into the page */
  float e = screen(p, u);
  float fade = 1.0 - smoothstep(-70.0 * u, 96.0 * u, e);
  float glow = 0.075 + 0.055 * bump(e + 10.0 * u, 150.0 * u) + 0.022 * band;
  vec3 light = ICE * glow * fade * (1.0 + 0.2 * lines);

  /* the light that carries it, from the opening in the page to the screen */
  if (e < 60.0 * u) {
    float volume = 0.0;
    for (float i = 0.0; i < uSteps; i += 1.0) {
      float t = (i + grain) / uSteps;
      volume += bump(box(at(p, t), uRect.zw, 40.0 * u) * depthAt(t).x, 44.0 * u) * (1.0 - 0.5 * t);
    }
    light += ICE * 0.045 * volume / uSteps * (1.0 - smoothstep(0.0, 60.0 * u, e));
  }

  /* what the picture throws back on the screen behind it, in its own colours */
  vec2 back = uvOf(at(p, 0.93));
  vec2 near = clamp(back, 0.0, 1.0);
  float off = length((back - near) * 2.0 * uRect.zw);
  light += min(blurred(near), 0.6) * 0.13 * exp(-off / (34.0 * u)) * fade;

  /* the picture itself, in its real colours, floating in front. Its black is see-through: there the screen shows */
  vec2 q = at(p, 1.0 + 0.085 * uHolo);
  vec2 uv = uvOf(q);
  float soft = smoothstep(0.0, 24.0 * u, -box(q, uRect.zw, 10.0 * u));
  // in a glitch its blue slips away from the rest: the fringes are blue and yellow, never red
  vec2 split = vec2(0.007 * uBurst, 0.0);
  vec3 pic = vec3(textureLod(uPic, uv - split, 0.35).rg, textureLod(uPic, uv + split, 0.35).b);
  pic = max(pic - 0.045, 0.0) * 1.047; // its black isn't quite black: left in, it shows as a grey sheet
  float l = dot(pic, vec3(0.299, 0.587, 0.114));
  pic = mix(pic, ICE * (l * 0.42 + 0.2 * grain), lost);
  float solid = smoothstep(0.01, 0.3, max(pic.r, max(pic.g, pic.b))) * soft;
  vec3 bloom = min(max(textureLod(uPic, uv, 3.6).rgb - 0.06, 0.0), 0.5) * 0.24 * (1.0 - solid);
  vec3 lit = (pic * (0.96 + 0.05 * lines + 0.05 * band) + bloom) * soft * flutter;

  /* a glitch throws a few streaks past the edges */
  float streak = step(0.985, hash(vec2(floor(p.y / 2.0), tick))) * exp(-abs(p.x) / (uRect.z * 0.8));
  light += ICE * streak * 0.55 * uBurst * step(abs(p.y), uRect.w);

  /* smoky glass, so the page doesn't show through the text, and a soft shadow on the page */
  float shade = 0.45 * exp(-max(screen(p - vec2(0.0, 18.0 * u), u), 0.0) / (60.0 * u));
  float film = max(0.94 * (1.0 - smoothstep(-10.0 * u, 120.0 * u, e)), shade);
  vec3 c = light * (1.0 - solid) + lit + vec3(0.008, 0.016, 0.022) * film + (grain - 0.5) / 160.0;
  vec4 projected = vec4(max(c, 0.0), max(film, solid));

  /* as it leaves (and returns to) the page it is still the plain video */
  o = mix(plain, projected, uHolo) * uShow;
}
`;

/** Specks of light: they leave the opening, pass the pane and drift past the viewer, growing and blurring. */
export const MOTE_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec4 aSeed;
uniform vec2 uRes;
uniform vec4 uRect;
uniform float uT;
uniform float uDpr;
uniform float uHolo;
uniform float uMove;
out float vA;
out float vSoft;
${PERSPECTIVE}
void main() {
  float life = fract(aSeed.z + uT * (0.035 + 0.045 * aSeed.w) * uMove);
  float t = life * 1.62;
  vec2 d = depthAt(t);
  // mostly along the rim, so they frame the picture and rarely cross its text
  vec2 q = aSeed.xy * 2.0 - 1.0;
  q /= mix(1.0, max(abs(q.x), abs(q.y)), 0.82);
  vec2 p = uRect.xy + uPort.xy * d.y + q * uRect.zw * 1.02 * d.x;
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
  float near = smoothstep(1.0, 1.6, t);
  float size = mix(1.3 + aSeed.w, 9.0 + 12.0 * aSeed.w, near) * d.x;
  gl_PointSize = size * uDpr * 2.0;
  vSoft = near;
  // behind the picture only a hint of them
  vA = uHolo * mix(0.3, 1.0, smoothstep(0.95, 1.1, t)) * smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.82, 1.0, life)) * mix(0.85, 0.2, near);
}
`;

export const MOTE_FS = /* glsl */ `#version 300 es
precision highp float;
in float vA;
in float vSoft;
out vec4 o;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = mix(exp(-r * r * 7.0), 1.0 - smoothstep(0.55, 1.0, r), vSoft * 0.75) * step(r, 1.0) * vA;
  o = vec4(mix(vec3(0.9, 0.97, 1.0), vec3(0.42, 0.8, 0.95), vSoft) * a * 0.8, a * 0.6 * vSoft);
}
`;
