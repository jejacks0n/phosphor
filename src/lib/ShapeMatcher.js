/**
 * Best match and By shape on the GPU (WebGL2): CharResolver's bestMatcher and shapeMatcher worked out
 * in a shader, one fragment a cell, so that with no error carried from cell to cell (Dither at 0 or
 * Bayer) a whole grid is matched in milliseconds. The JavaScript is the reference: the same steps,
 * the same rounding and the same tie order (the solid, then the glyphs in order, then the palette's
 * order), in 32-bit floats, so a near-tie can tip the other way now and then.
 *
 * Its own WebGL2 context, made the first time it's asked for (WebGLProcessor's is WebGL1). The
 * samples (bytes), the glyphs' masks or inks, the palette and the flat glyphs' mixes go up as textures;
 * each cell comes back as two pixels, [fg, glyph] and [bg, 0], fg and bg its palette indexes with a
 * palette, else their colors; glyph 255 is the solid.
 */
import { bayerNudge, nudgeSpread } from './Dither.js';
import { colorOf, ASCII_BG } from './Cells.js';
import { cellRange, SAMPLES } from './CharResolver.js';
import { grownArea } from './PluginSolve.js';
import { onScriptDropped, pluginOfSolver } from '../plugins/solvers.js';

const MAX_GLYPHS = 255; // a glyph's index is a byte, 255 the solid
const MAX_COLORS = 256;
const MAX_MIXES = 1 << 16; // Best match's flat mixes past that (a set of many shades on VGA): left to the JavaScript
const MIX_ROW = 1024;      // mixes a row of their textures
const STYLES = ['ansi', 'colorAscii', 'ascii'];

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0, 1); }`;

// What both matchers share: the cell's samples, Bayer's nudge, the palette and how two colors mix
// (CharResolver's mixChannel).
const COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
uniform usampler2D ph_samples; // the band's samples (RGBA bytes), its first cell's at (0, 0)
uniform ivec2 ph_first;        // that cell's column and line in the grid
uniform float ph_nudges[16];    // Bayer's nudge at each place in its 4 x 4 pattern
uniform usampler2D ph_palette; // ph_colors x 1 (RGBA bytes); none: 0
uniform int ph_colors;
uniform float uLight;        // Pattern light
uniform float ph_tolerance;    // Solids'
layout(location = 0) out vec4 ph_outFg;
layout(location = 1) out vec4 ph_outBg;
const float ph_INF = 1e38;

ivec2 ph_local() { return ivec2(gl_FragCoord.xy); }
float ph_nudge() { ivec2 c = ph_first + ph_local(); return ph_nudges[(c.y & 3) * 4 + (c.x & 3)]; }
vec3 ph_sampleAt(ivec2 p, float n) { return clamp(vec3(texelFetch(ph_samples, p, 0).rgb) + n, 0.0, 255.0); }

float toLinear(float v) { v /= 255.0; return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4); }
vec3 toLinear(vec3 v) { return vec3(toLinear(v.r), toLinear(v.g), toLinear(v.b)); }
float toSrgb(float l) { return 255.0 * (l <= 0.0031308 ? l * 12.92 : 1.055 * pow(l, 1.0 / 2.4) - 0.055); }
vec3 toSrgb(vec3 l) { return vec3(toSrgb(l.r), toSrgb(l.g), toSrgb(l.b)); }

// bg mixed with fg by ink, lb and lf their linear light. A channel the same in both is itself (mixChannel's).
vec3 mixed(vec3 bg, vec3 fg, vec3 lb, vec3 lf, float ink) {
  if (ink <= 0.0) return bg;
  if (ink >= 1.0) return fg;
  vec3 plain = bg + (fg - bg) * ink;
  if (uLight == 0.0) return plain;
  return mix(plain + (toSrgb(lb * (1.0 - ink) + lf * ink) - plain) * uLight, bg, equal(bg, fg));
}

vec3 paletteColor(int i) { return vec3(texelFetch(ph_palette, ivec2(i, 0), 0).rgb); }

// v rounded to bytes into c and, with a palette, its nearest color (the first of a tie): its index, else -1.
int snap(vec3 v, out vec3 c) {
  c = floor(clamp(v, 0.0, 255.0) + 0.5);
  if (ph_colors == 0) return -1;
  int best = 0;
  float least = ph_INF;
  for (int i = 0; i < ph_colors; i++) {
    vec3 d = paletteColor(i) - c;
    float e = dot(d, d);
    if (e < least) { least = e; best = i; }
  }
  c = paletteColor(best);
  return best;
}

// A byte (a color channel, a palette index, a glyph) as it's read back from an 8-bit target. A
// quarter over it: a driver may take either integer next to v / 255 x 255, which in 32-bit floats can
// fall just under v, and v + 0.25 rounds and truncates to v alike.
vec3 ph_byte(vec3 v) { return (v + 0.25) / 255.0; }
// A color as it's read back: its palette index, or itself.
vec3 ph_code(vec3 c, int i) { return ph_byte(i < 0 ? c : vec3(float(i), 0, 0)); }
void ph_put(vec3 fg, int fi, vec3 bg, int bi, int glyph) {
  ph_outFg = vec4(ph_code(fg, fi), ph_byte(vec3(glyph)).x);
  ph_outBg = vec4(ph_code(bg, bi), 0);
}
`;

// By shape (shapeMatcher): 4 x 8 samples a cell against each glyph's mask, as a function a plugin solver's shader can
// call too. ph_cellAt(): the cell's place in ph_samples (each program has its own).
const BY_SHAPE = `
uniform sampler2D ph_masks; // a glyph's mask a row (32 x ph_glyphs, a plugin solver's own after them)
uniform int ph_glyphs;      // the layer's set
uniform int uStyle;       // 0 ANSI, 1 Color ASCII, 2 Monochrome ASCII
uniform bool ph_mixes;         // the flat glyphs' mixes (ANSI with a palette): each 15-bit box's nearest, and its glyph, fg and bg
uniform usampler2D ph_mixLut;  // 256 x 128
uniform usampler2D ph_mixOf;   // ${MIX_ROW} a row
const int ph_N = 32;

void byShape() {
  ivec2 at = ph_cellAt() * ivec2(4, 8);
  float n = ph_nudge();
  vec3 s[ph_N];
  vec3 sum = vec3(0);
  for (int i = 0; i < ph_N; i++) { s[i] = ph_sampleAt(at + ivec2(i % 4, i / 4), n); sum += s[i]; }
  float m[ph_N];

  if (uStyle == 2) { // against the samples' brightness, white on black
    float lum[ph_N];
    for (int i = 0; i < ph_N; i++) lum[i] = floor(0.2126 * s[i].r + 0.7152 * s[i].g + 0.0722 * s[i].b + 0.5);
    float best = ph_INF;
    int won = 0;
    for (int g = 0; g < ph_glyphs; g++) {
      float e = 0.0;
      for (int i = 0; i < ph_N; i++) {
        float ink = texelFetch(ph_masks, ivec2(i, g), 0).r;
        float gray = ink <= 0.0 ? 0.0 : ink >= 1.0 ? 255.0 : 255.0 * ink + (toSrgb(ink) - 255.0 * ink) * uLight;
        e += (lum[i] - gray) * (lum[i] - gray);
      }
      if (e < best) { best = e; won = g; }
    }
    ph_put(vec3(255), -1, vec3(0), -1, won);
    return;
  }

  bool ansi = uStyle == 0;
  vec3 lit[ph_N]; // the samples in linear light
  for (int i = 0; i < ph_N; i++) lit[i] = toLinear(s[i]);
  vec3 mean = sum / float(ph_N), solid = vec3(0);
  int solidI = -1;
  float best = ph_INF;
  if (ansi) { // a glyph has to come closer than the solid less Solids' tolerance
    solidI = snap(mean, solid);
    float e = 0.0;
    for (int i = 0; i < ph_N; i++) { vec3 d = solid - s[i]; e += dot(d, d); }
    best = e - ph_tolerance;
  }
  int won = -1, wonF = -1, wonB = -1, mixG = -1, mixF = 0, mixB = 0;
  vec3 wonFg = vec3(0), wonBg = vec3(0);
  if (ansi && ph_mixes) { // the flat mix nearest the mean: its glyph gets its pair
    ivec3 r = ivec3(floor(mean + 0.5)) >> 3;
    int key = r.x << 10 | r.y << 5 | r.z, mix = int(texelFetch(ph_mixLut, ivec2(key & 255, key >> 8), 0).r);
    uvec4 of = texelFetch(ph_mixOf, ivec2(mix % ${MIX_ROW}, mix / ${MIX_ROW}), 0);
    mixG = int(of.x); mixF = int(of.y); mixB = int(of.z);
  }
  for (int g = 0; g < ph_glyphs; g++) {
    vec3 f = vec3(0), b = vec3(0), fl = vec3(0), bl = vec3(0), full = vec3(0), none = vec3(0);
    float m1 = 0.0, m0 = 0.0, m2 = 0.0, u2 = 0.0, mu = 0.0, fulls = 0.0, nones = 0.0;
    for (int i = 0; i < ph_N; i++) {
      float k = texelFetch(ph_masks, ivec2(i, g), 0).r, u = 1.0 - k;
      m[i] = k;
      f += k * s[i]; b += u * s[i];
      if (k <= 0.0) { none += s[i]; nones += 1.0; } else if (k >= 1.0) { full += s[i]; fulls += 1.0; } else { fl += k * lit[i]; bl += u * lit[i]; }
      m1 += k; m0 += u; m2 += k * k; u2 += u * u; mu += k * u;
    }
    float det = u2 * m2 - mu * mu;
    vec3 fg, bg = vec3(0);
    int fi, bi = -1;
    if (g == mixG) {
      fi = mixF; fg = paletteColor(fi);
      bi = mixB; bg = paletteColor(bi);
    } else if (ansi && mu > 0.0 && det > 0.01 * u2 * m2) { // ink in between: the two colors by least squares (shapeMatcher's pair)
      vec3 pf = (u2 * f - mu * b) / det, pb = (m2 * b - mu * f) / det;
      if (uLight != 0.0) { // in linear light: the samples of full ink as their mean, and those of none
        if (fulls > 0.0) fl += fulls * toLinear(full / fulls);
        if (nones > 0.0) bl += nones * toLinear(none / nones);
        pf += (toSrgb(clamp((u2 * fl - mu * bl) / det, 0.0, 1.0)) - pf) * uLight;
        pb += (toSrgb(clamp((m2 * bl - mu * fl) / det, 0.0, 1.0)) - pb) * uLight;
      }
      fi = snap(pf, fg);
      bi = snap(pb, bg);
    } else if (ansi) {
      fi = snap(m1 != 0.0 ? f / m1 : mean, fg);
      bi = snap(m0 != 0.0 ? b / m0 : mean, bg);
    } else fi = snap(m2 != 0.0 ? f / m2 : vec3(0), fg);
    vec3 lf = toLinear(fg), lb = toLinear(bg);
    float e = 0.0;
    for (int i = 0; i < ph_N; i++) { vec3 d = mixed(bg, fg, lb, lf, m[i]) - s[i]; e += dot(d, d); }
    if (e < best) { best = e; won = g; wonF = fi; wonB = bi; wonFg = fg; wonBg = bg; }
  }
  if (won < 0) ph_put(solid, solidI, solid, solidI, 255);
  else ph_put(wonFg, wonF, wonBg, wonB, won);
}
`;
const SHAPE = `${COMMON}
ivec2 ph_cellAt() { return ph_local(); }
${BY_SHAPE}
void main() { byShape(); }
`;

// Best match (bestMatcher): a cell's two halves against the flat glyphs' mixes (the nearest to the
// middle of the halves' mean's 15-bit box: uMixLut) and the two-ink glyphs, then the solid.
const BEST = `${COMMON}
uniform sampler2D uInks;    // the two-ink glyphs: (top ink, bottom ink, glyph, a half each) a texel
uniform int uTwoInk;
uniform bool uMixes;
uniform usampler2D uMixLut; // each 15-bit box's nearest mix (256 x 128)
uniform sampler2D uMixRgb;  // the mixes' colors, ${MIX_ROW} a row
uniform usampler2D uMixOf;  // their glyph, fg and bg

float halvesErr(vec3 v, vec3 t, vec3 b) { vec3 p = v - t, q = v - b; return dot(p, p) + dot(q, q); }

// The fg and bg that show t over ink a and b over ink c (CharResolver's fit).
void fit(vec3 t, vec3 b, float a, float c, out vec3 fg, out vec3 bg) {
  vec3 d = (t - b) / (a - c), x = t - d * a, y = x + d;
  if (uLight != 0.0) {
    vec3 lt = toLinear(t), dl = (lt - toLinear(b)) / (a - c), xl = lt - dl * a;
    x += (toSrgb(clamp(xl, 0.0, 1.0)) - x) * uLight;
    y += (toSrgb(clamp(xl + dl, 0.0, 1.0)) - y) * uLight;
  }
  bg = clamp(x, 0.0, 255.0); fg = clamp(y, 0.0, 255.0);
}

void main() {
  ivec2 at = ph_local() * ivec2(1, 2);
  float n = ph_nudge();
  vec3 t = ph_sampleAt(at, n), b = ph_sampleAt(at + ivec2(0, 1), n), mean = (t + b) / 2.0;
  float bestErr = ph_INF;
  int bestGi = 1 << 30, bestF = -1, bestB = -1;
  vec3 bestFg = vec3(0), bestBg = vec3(0);
  if (uMixes) {
    ivec3 r = ivec3(floor(mean + 0.5)) >> 3;
    int key = r.x << 10 | r.y << 5 | r.z;
    int mix = int(texelFetch(uMixLut, ivec2(key & 255, key >> 8), 0).r);
    ivec2 p = ivec2(mix % ${MIX_ROW}, mix / ${MIX_ROW});
    uvec4 of = texelFetch(uMixOf, p, 0);
    bestErr = halvesErr(texelFetch(uMixRgb, p, 0).rgb, t, b);
    bestGi = int(of.x); bestF = int(of.y); bestB = int(of.z);
  }
  vec3 nt, nb;
  int ti = -2, bi;
  for (int j = 0; j < uTwoInk; j++) {
    vec4 g = texelFetch(uInks, ivec2(j, 0), 0);
    float a = g.x, c = g.y;
    vec3 fg, bg;
    int fI, bI;
    if (ph_colors > 0 && g.w > 0.5) { // ▄ ▀: each half snapped on its own
      if (ti == -2) { ti = snap(t, nt); bi = snap(b, nb); }
      if (a != 0.0) { fg = nt; fI = ti; bg = nb; bI = bi; } else { fg = nb; fI = bi; bg = nt; bI = ti; }
    } else {
      vec3 f, k;
      fit(t, b, a, c, f, k);
      fI = snap(f, fg); bI = snap(k, bg);
    }
    vec3 lf = toLinear(fg), lb = toLinear(bg), top = mixed(bg, fg, lb, lf, a) - t, bottom = mixed(bg, fg, lb, lf, c) - b;
    float e = dot(top, top) + dot(bottom, bottom);
    int gi = int(g.z);
    if (e < bestErr || (e == bestErr && gi < bestGi)) { bestErr = e; bestGi = gi; bestF = fI; bestB = bI; bestFg = fg; bestBg = bg; }
  }
  vec3 solid;
  int si = snap(mean, solid);
  if (halvesErr(solid, t, b) <= bestErr + ph_tolerance) ph_put(solid, si, solid, si, 255);
  else ph_put(bestFg, bestF, bestBg, bestB, bestGi);
}
`;

// Each 15-bit box's nearest mix, worked out for the middle of the box (CharResolver's nearestMix).
const MIX_LUT = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uMixRgb;
uniform int uMixCount;
out uint outMix;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int key = p.y * 256 + p.x;
  vec3 c = vec3((key >> 10) << 3, ((key >> 5) & 31) << 3, (key & 31) << 3) + 4.0;
  float best = 1e38;
  int m = 0;
  for (int i = 0; i < uMixCount; i++) {
    vec3 d = texelFetch(uMixRgb, ivec2(i % ${MIX_ROW}, i / ${MIX_ROW}), 0).rgb - c;
    float e = dot(d, d);
    if (e < best) { best = e; m = i; }
  }
  outMix = uint(m);
}
`;

// A plugin solver's pass (docs/plugins.md): By shape's prelude with the helpers a solver's shader gets, its options as
// uniforms, the author's body as solve() or refine(), and a main that calls it. The author's text is pasted in after all
// of this, so it can use any name declared here: the ones docs/plugins.md lists are the plugin API and keep their
// names for good, and every other one, in COMMON and BY_SHAPE too, begins ph_, which authors are told never to use or
// declare (tests/unit/plugin-shader.test.js holds that there's no third kind). The samples go up with reach cells of
// margin (ph_sampleFirst: their first cell's column and line); pass 2 reads pass 1's picks (held glyph indices) in ph_picks.
const PLUGIN = `
uniform ivec2 ph_grid;        // the grid's columns and lines
uniform ivec2 ph_sampleFirst; // ph_samples' first cell
uniform float uSolids;      // Solids as the JavaScript's look.solids has it (0 to 1); ph_tolerance is By shape's own, made from it
#define paletteCount ph_colors
ivec2 cell; // this cell's column and line in the grid (main sets it), as the JavaScript's cell.col and cell.line
ivec2 ph_cellAt() { return ph_first + ph_local() - ph_sampleFirst; }
${BY_SHAPE}
float glyphMask(int g, int i) { return texelFetch(ph_masks, ivec2(i, g), 0).r; }
// A color's brightness, 0 to 255: the JavaScript's look.gray, its weights in its order.
float gray(vec3 c) { return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }

// Sample i of the cell d away (within reach), the edge cell's past the border, its nudge in it.
vec3 sampleAt(ivec2 d, int i) {
  ivec2 c = clamp(ph_first + ph_local() + clamp(d, ivec2(-ph_reach), ivec2(ph_reach)), ivec2(0), ph_grid - 1);
  i = clamp(i, 0, ph_N - 1);
  return ph_sampleAt((c - ph_sampleFirst) * ivec2(4, 8) + ivec2(i % 4, i / 4), ph_nudges[(c.y & 3) * 4 + (c.x & 3)]);
}

// The result, held as the JavaScript holds it: a color past 0..255 is black, a glyph not in the set the first (255:
// the solid), each color the palette's nearest.
// A color as the JavaScript holds one: each channel held to 0..255, or black if one isn't finite (NaN's comparisons fail).
vec3 ph_held(vec3 v) { return all(lessThanEqual(abs(v), vec3(3.4e38))) ? clamp(v, 0.0, 255.0) : vec3(0); }
void put(vec3 fg, vec3 bg, int glyph) {
  vec3 f, b;
  int fi = snap(ph_held(fg), f), bi = snap(ph_held(bg), b);
  ph_put(f, fi, b, bi, glyph == 255 || (glyph >= 0 && glyph < glyphCount) ? glyph : 0);
}
`;
const CHAR_AT = `
uniform usampler2D ph_picks; // pass 1's picks, from ph_picksFirst
uniform ivec2 ph_picksFirst;
// Pass 1's glyph index for the cell d away (within reach), -1 past the border.
int charAt(ivec2 d) {
  ivec2 c = ph_first + ph_local() + clamp(d, ivec2(-ph_reach), ivec2(ph_reach));
  if (any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, ph_grid))) return -1;
  return int(texelFetch(ph_picks, c - ph_picksFirst, 0).r);
}
`;
const UNIFORM = { slider: 'float', checkbox: 'bool', choice: 'int', color: 'vec3' };

// Each of a solver's own characters' (def.chars, in its order) index in glyphs ({ char }: the layer's set, then the
// solver's characters the set doesn't hold): the set's index where the set holds it.
export const ownGlyphs = (def, glyphs) => [...def.chars].map((char) => glyphs.findIndex((g) => g.char === char));

// The fragment shader for a plugin solver's pass ('solve' or 'refine') over glyphs glyphs (the layer's set, then its own),
// own its characters' indexes (ownGlyphs) as ownGlyph[], which a solver with no chars doesn't get (GLSL has no empty array).
// The shader's helpers, the author's for both passes, go before the pass's function. #line: the compiler's log counts
// the author's lines, the pass's as source 0 and the helpers' as source 1.
export function pluginShaderSource(def, pass, { glyphs, reach, own = [] }) {
  const options = def.options.map(({ id, kind }) => `uniform ${UNIFORM[kind]} opt_${id};`).join('\n');
  const table = own.length ? `const int ownGlyph[${own.length}] = int[${own.length}](${own.join(', ')});\n` : '';
  return `${COMMON}
const int glyphCount = ${glyphs};
const int ph_reach = ${reach};
${table}${PLUGIN}${pass === 'refine' ? CHAR_AT : ''}
${options}
${def.shader.helpers ? `#line 1 1\n${def.shader.helpers}\n` : ''}void ${pass}() {
#line 1 0
${def.shader[pass]}
}
void main() {
  cell = ph_first + ph_local();
  put(vec3(0), vec3(0), 0); // a pass that puts nothing: the first glyph, black on black
  ${pass}();
}
`;
}

// A shader that didn't build: its log kept as log.
const failed = (name, log) => Object.assign(new Error(`ShapeMatcher ${name}: ${log}`), { log });

export default class ShapeMatcher {
  static #made = false;
  static #one = null;

  // The one there is, made the first time it's asked for; null without WebGL2 (or when its shaders
  // don't compile there: the JavaScript matches then).
  static shared() {
    if (!ShapeMatcher.#made) {
      ShapeMatcher.#made = true;
      const gl = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('webgl2', { antialias: false, depth: false, stencil: false });
      try {
        ShapeMatcher.#one = gl && new ShapeMatcher(gl);
      } catch (error) {
        console.warn(error);
      }
    }
    return ShapeMatcher.#one;
  }

  static available() {
    return !!ShapeMatcher.shared();
  }

  #gl;
  #programs;
  #textures = {};
  #frame = null;  // { fb, w, h, fg, bg }: what the cells are drawn into
  #palette = null; // the palette in ph_palette
  #core = null;    // the matcher core whose glyphs (and mixes) are in their textures
  #mixes = 0;      // how many of them
  #plugins = new Map(); // a plugin solver's pass: `ref, pass, glyph count, ownGlyphs` -> { def, program, log }, program null when it didn't build

  constructor(gl) {
    this.#gl = gl;
    this.maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.#programs = { shape: this.#compile('shape', SHAPE), best: this.#compile('best', BEST), mixLut: this.#compile('mixLut', MIX_LUT) };
    onScriptDropped((pluginId) => {
      for (const [key, { program }] of this.#plugins) {
        if (pluginOfSolver(key.slice(0, key.indexOf('\u0000'))) !== pluginId) continue;
        if (program) gl.deleteProgram(program);
        this.#plugins.delete(key);
      }
    });
  }

  lost() {
    return this.#gl.isContextLost();
  }

  // The compiler's or linker's log for a plugin solver's pass (ref: its solver ref) that didn't build, or null.
  shaderProblem(ref) {
    for (const [key, { log }] of this.#plugins) if (log && key.startsWith(`${ref}\u0000`)) return log;
    return null;
  }

  // Cells ({ char, fg, bg }) as CharResolver's resolveShapes and resolveGrid make them, for matcher
  // (shapeMatcher's or bestMatcher's) over samples (RGBA bytes: its SAMPLES or 1 x 2 a cell, cols of
  // them wide, at least lines tall), Bayer's nudge by strength (any other style isn't the GPU's), with
  // area only the cells over it (into cells, the rest left as they are); { cells, carried: null }.
  // Null when it can't (match).
  // A plugin solver's matcher (PluginSolve's pluginMatcher) by its shaders (#resolvePlugin).
  resolve(samples, cols, lines, matcher, { strength = 0, style, area = null, cells = new Array(cols * lines), first = null } = {}) {
    if (matcher.kind === 'plugin') return this.#resolvePlugin(samples, cols, lines, matcher, { strength, style, area, cells, first });
    const out = this.match(samples, cols, lines, matcher, { strength, style, area });
    if (!out) return null;
    const { core } = matcher, palette = core.palette, { c0, c1, l0 } = out, w = c1 - c0;
    const colorAt = (d, o) => (palette ? palette[d[o]] : colorOf({ r: d[o], g: d[o + 1], b: d[o + 2] }));
    const mono = core.kind === 'shape' && core.style === 'ascii', ascii = core.kind === 'shape' && core.style !== 'ansi';
    for (let j = 0, o = 0; j < out.fg.length / 4; j++, o += 4) {
      const i = (l0 + Math.floor(j / w)) * cols + c0 + (j % w), glyph = out.fg[o + 3];
      if (mono) cells[i] = { char: core.glyphs[glyph].char, fg: core.white, bg: ASCII_BG };
      else if (glyph === 255) {
        const solid = colorAt(out.fg, o);
        cells[i] = { char: core.solidChar, fg: solid, bg: solid };
      } else cells[i] = { char: core.glyphs[glyph].char, fg: colorAt(out.fg, o), bg: ascii ? ASCII_BG : colorAt(out.bg, o) };
    }
    return { cells, carried: null };
  }

  // The area's cells as they're read back: fg [r, g, b, glyph] and bg [r, g, b, 0] a cell (a palette
  // index in r with a palette), row-major from its first (c0, l0); { fg, bg, c0, c1, l0, l1 }. Null
  // when it can't: Floyd–Steinberg, more than 255 glyphs or 256 colors, too many mixes, a grid wider
  // than a texture, or the context lost.
  match(samples, cols, lines, { core, tolerance }, { strength = 0, style, area = null } = {}) {
    const gl = this.#gl, best = core.kind === 'best', palette = core.palette;
    const [sw, sh] = best ? [1, 2] : [4, 8];
    if (strength > 0 && style !== 'bayer') return null;
    if (core.glyphs.length > MAX_GLYPHS || palette?.length > MAX_COLORS || cols * sw > this.maxSize || gl.isContextLost()) return null;
    if (core.table?.glyph.length > MAX_MIXES) return null;
    const { c0, c1, l0, l1 } = cellRange(area, cols, lines), w = c1 - c0, h = Math.max(0, l1 - l0);
    const fg = new Uint8Array(w * h * 4), bg = new Uint8Array(w * h * 4);
    if (!w || !h) return { fg, bg, c0, c1, l0, l1 };

    // Everything made and uploaded (in texture unit 0) before the units are bound, in bands of lines a texture can hold.
    const band = Math.max(1, Math.min(h, Math.floor(this.maxSize / sh)));
    this.#frameOf(w, band);
    if (!this.#textures.samples) this.#texture('samples', gl.RGBA8UI, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, 1, 1, new Uint8Array(4));
    this.#upload(core);
    const program = this.#programs[best ? 'best' : 'shape'];
    gl.useProgram(program);
    const spread = nudgeSpread(palette), nudges = new Float32Array(16);
    for (let i = 0; i < 16; i++) nudges[i] = strength > 0 ? bayerNudge(i & 3, i >> 2, spread, strength) : 0;
    const u = (name) => gl.getUniformLocation(program, name);
    gl.uniform1fv(u('ph_nudges'), nudges);
    gl.uniform1i(u('ph_colors'), palette?.length ?? 0);
    gl.uniform1f(u('uLight'), core.light);
    gl.uniform1f(u('ph_tolerance'), tolerance ?? 0);
    const units = best ? { ph_samples: 0, ph_palette: 1, uInks: 2, uMixLut: 3, uMixRgb: 4, uMixOf: 5 } : { ph_samples: 0, ph_palette: 1, ph_masks: 2, ph_mixLut: 4, ph_mixOf: 5 };
    for (const [name, unit] of Object.entries(units)) gl.uniform1i(u(name), unit);
    this.#bind(1, this.#textures.palette);
    if (best) {
      gl.uniform1i(u('uTwoInk'), core.twoInk.length);
      gl.uniform1i(u('uMixes'), this.#mixes > 0);
      for (const [unit, name] of [[2, 'inks'], [3, 'mixLut'], [4, 'mixRgb'], [5, 'mixOf']]) this.#bind(unit, this.#textures[name]);
    } else {
      gl.uniform1i(u('ph_glyphs'), core.glyphs.length);
      gl.uniform1i(u('uStyle'), STYLES.indexOf(core.style));
      this.#bindShapeMixes(u);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#frame.fb);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    this.#bind(0, this.#textures.samples);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, cols * sw);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, c0 * sw);
    const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
    for (let l = l0; l < l1; l += band) {
      const bh = Math.min(band, l1 - l);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, l * sh);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8UI, w * sw, bh * sh, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, bytes);
      gl.uniform2i(u('ph_first'), c0, l);
      gl.viewport(0, 0, w, bh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      for (const [attachment, into] of [[gl.COLOR_ATTACHMENT0, fg], [gl.COLOR_ATTACHMENT1, bg]]) {
        gl.readBuffer(attachment);
        gl.readPixels(0, 0, w, bh, gl.RGBA, gl.UNSIGNED_BYTE, into.subarray((l - l0) * w * 4, (l - l0 + bh) * w * 4));
      }
    }
    for (const name of ['UNPACK_ROW_LENGTH', 'UNPACK_SKIP_PIXELS', 'UNPACK_SKIP_ROWS']) gl.pixelStorei(gl[name], 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // An upload or a draw that failed (out of memory) drew from whatever was there: the JavaScript's
    // cells then, and everything uploaded again next time.
    if (gl.getError() !== gl.NO_ERROR) {
      this.#core = this.#palette = null;
      return null;
    }
    return { fg, bg, c0, c1, l0, l1 };
  }

  // A plugin solver's cells by its shaders, as resolvePlugin makes them (each result held to the set, the palette and
  // the style): pass 1 over area grown by reach, or with a pass 2 by 3 x reach, so pass 2 over area grown by 2 x reach
  // reads pass 1's picks from the GPU alone (cells and first written there, the rest left as they are); { cells, first,
  // carried: null }, first null without a pass 2. Null when it can't: Floyd–Steinberg, more than 255 glyphs or 256
  // colors, a grid wider than a texture, no shader for a pass the solver has, one that didn't build, or the context lost.
  #resolvePlugin(samples, cols, lines, matcher, { strength, style, area, cells, first }) {
    const gl = this.#gl, { def, glyphs, palette } = matcher, reach = def.reach, refines = !!def.refine;
    if (strength > 0 && style !== 'bayer') return null;
    if (glyphs.length > MAX_GLYPHS || palette?.length > MAX_COLORS || cols * SAMPLES.w > this.maxSize || gl.isContextLost()) return null;
    if (matcher.shape.core.table?.glyph.length > MAX_MIXES) return null; // byShape()'s
    if (Math.floor(this.maxSize / SAMPLES.h) <= 2 * reach) return null; // no band with its margins fits
    const solve = this.#pluginProgram(matcher, 'solve'), refine = refines ? this.#pluginProgram(matcher, 'refine') : null;
    if (!solve || (refines && !refine)) return null;
    if (refines && area && !first) area = null; // as resolvePlugin
    const spread = nudgeSpread(palette), nudges = new Float32Array(16);
    for (let i = 0; i < 16; i++) nudges[i] = strength > 0 ? bayerNudge(i & 3, i >> 2, spread, strength) : 0;
    const solid = Math.max(0, glyphs.findIndex((g) => g.char === matcher.shape.core.solidChar)); // glyph 255's: none in the set, the first (as the JavaScript holds it)

    const one = cellRange(grownArea(area, refines ? 3 * reach : reach, cols, lines), cols, lines);
    const picked = this.#pluginPass(solve, matcher, samples, cols, lines, one, nudges, null);
    if (!picked) return null;
    if (!refines) {
      this.#heldCells(picked, one, matcher, cols, cells, solid);
      return { cells, first: null, carried: null };
    }
    first ??= new Array(cols * lines);
    this.#heldCells(picked, one, matcher, cols, first, solid);
    const picks = new Uint8Array(picked.fg.length / 4);
    for (let j = 0; j < picks.length; j++) picks[j] = picked.fg[j * 4 + 3];
    const two = cellRange(grownArea(area, 2 * reach, cols, lines), cols, lines);
    const refined = this.#pluginPass(refine, matcher, samples, cols, lines, two, nudges, { data: picks, ...one });
    if (!refined) return null;
    this.#heldCells(refined, two, matcher, cols, cells, solid);
    return { cells, first, carried: null };
  }

  // A pass's program, built the first time it's asked for (again for a new def: a new script); null when the solver
  // has no shader for it or it didn't build (its log kept for shaderProblem).
  #pluginProgram({ def, ref, glyphs }, pass) {
    if (!def.shader[pass]) return null;
    const own = ownGlyphs(def, glyphs), key = `${ref}\u0000${pass}\u0000${glyphs.length}\u0000${own}`, had = this.#plugins.get(key);
    if (had?.def === def) return had.program;
    if (had?.program) this.#gl.deleteProgram(had.program);
    let program = null, log = null;
    try {
      program = this.#compile(ref, pluginShaderSource(def, pass, { glyphs: glyphs.length, reach: def.reach, own }));
    } catch (error) {
      log = error.log || String(error.message); // an empty log still says it didn't build
    }
    this.#plugins.set(key, { def, program, log });
    return program;
  }

  // One pass over range's cells, in bands of lines whose samples with reach cells of margin each way fit a texture
  // (and pass 1's picks over them, picks: { data, c0, c1, l0, l1 }, for pass 2): fg [r, g, b, glyph] and bg [r, g, b, 0]
  // a cell, row-major; null after a GL error.
  #pluginPass(program, matcher, samples, cols, lines, { c0, c1, l0, l1 }, nudges, picks) {
    const gl = this.#gl, reach = matcher.def.reach, w = c1 - c0, h = Math.max(0, l1 - l0), sw = SAMPLES.w, sh = SAMPLES.h;
    const fg = new Uint8Array(w * h * 4), bg = new Uint8Array(w * h * 4);
    if (!w || !h) return { fg, bg };
    const band = Math.min(h, Math.floor(this.maxSize / sh) - 2 * reach);
    this.#frameOf(w, band);
    if (!this.#textures.samples) this.#texture('samples', gl.RGBA8UI, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, 1, 1, new Uint8Array(4));
    if (picks && !this.#textures.picks) this.#texture('picks', gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE, 1, 1, new Uint8Array(1));
    this.#upload(matcher);
    gl.useProgram(program);
    const u = (name) => gl.getUniformLocation(program, name);
    gl.uniform1fv(u('ph_nudges'), nudges);
    gl.uniform1i(u('ph_colors'), matcher.palette?.length ?? 0);
    gl.uniform1f(u('uLight'), matcher.light);
    gl.uniform1f(u('ph_tolerance'), matcher.shape.tolerance ?? 0);
    gl.uniform1f(u('uSolids'), matcher.solids);
    gl.uniform1i(u('ph_glyphs'), matcher.glyphs.filter((g) => !g.own).length);
    gl.uniform1i(u('uStyle'), STYLES.indexOf(matcher.style));
    gl.uniform2i(u('ph_grid'), cols, lines);
    for (const { id, kind } of matcher.def.options) {
      const value = matcher.options[id];
      if (kind === 'slider') gl.uniform1f(u(`opt_${id}`), value);
      // A color is 0 to 255 a channel, as every color in a solver's shader is (sampleAt, paletteColor, put).
      else if (kind === 'color') gl.uniform3f(u(`opt_${id}`), parseInt(value.slice(1, 3), 16), parseInt(value.slice(3, 5), 16), parseInt(value.slice(5), 16));
      else gl.uniform1i(u(`opt_${id}`), kind === 'checkbox' ? Number(value) : value);
    }
    for (const [name, unit] of Object.entries({ ph_samples: 0, ph_palette: 1, ph_masks: 2, ph_picks: 3, ph_mixLut: 4, ph_mixOf: 5 })) gl.uniform1i(u(name), unit);
    this.#bind(1, this.#textures.palette);
    this.#bindShapeMixes(u);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#frame.fb);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
    for (let l = l0; l < l1; l += band) {
      const bh = Math.min(band, l1 - l);
      const s0 = Math.max(0, c0 - reach), s1 = Math.min(cols, c1 + reach), t0 = Math.max(0, l - reach), t1 = Math.min(lines, l + bh + reach);
      if (picks) { // pass 1's picks over the band's cells and margins, all inside picks' range
        this.#bind(3, this.#textures.picks);
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, picks.c1 - picks.c0);
        gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, t0 - picks.l0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, picks.c1 - picks.c0, t1 - t0, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, picks.data);
        gl.uniform2i(u('ph_picksFirst'), picks.c0, t0);
      }
      this.#bind(0, this.#textures.samples);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, cols * sw);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, s0 * sw);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, t0 * sh);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8UI, (s1 - s0) * sw, (t1 - t0) * sh, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, bytes);
      gl.uniform2i(u('ph_first'), c0, l);
      gl.uniform2i(u('ph_sampleFirst'), s0, t0);
      gl.viewport(0, 0, w, bh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      for (const [attachment, into] of [[gl.COLOR_ATTACHMENT0, fg], [gl.COLOR_ATTACHMENT1, bg]]) {
        gl.readBuffer(attachment);
        gl.readPixels(0, 0, w, bh, gl.RGBA, gl.UNSIGNED_BYTE, into.subarray((l - l0) * w * 4, (l - l0 + bh) * w * 4));
      }
    }
    for (const name of ['UNPACK_ROW_LENGTH', 'UNPACK_SKIP_PIXELS', 'UNPACK_SKIP_ROWS']) gl.pixelStorei(gl[name], 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (gl.getError() !== gl.NO_ERROR) { // as match's
      this.#core = this.#palette = null;
      return null;
    }
    return { fg, bg };
  }

  // A pass's read-back cells over range into into, as the JavaScript holds them: glyph 255 is the solid's index
  // (written back into fg, so pass 1's picks are held glyphs too); Monochrome white on black, Color ASCII's bg black. A
  // shader can write its outputs without put(): a glyph past the set is the first, a color past the palette its first.
  #heldCells({ fg, bg }, { c0, c1, l0 }, { glyphs, palette, style, shape }, cols, into, solid) {
    const w = c1 - c0, colorAt = (d, o) => (palette ? palette[d[o]] ?? palette[0] : colorOf({ r: d[o], g: d[o + 1], b: d[o + 2] }));
    for (let j = 0, o = 0; o < fg.length; j++, o += 4) {
      if (fg[o + 3] === 255) fg[o + 3] = solid;
      else if (fg[o + 3] >= glyphs.length) fg[o + 3] = 0;
      const i = (l0 + Math.floor(j / w)) * cols + c0 + (j % w), char = glyphs[fg[o + 3]].char;
      if (style === 'ascii') into[i] = { char, fg: shape.core.white, bg: ASCII_BG };
      else into[i] = { char, fg: colorAt(fg, o), bg: style === 'colorAscii' ? ASCII_BG : colorAt(bg, o) };
    }
  }

  #compile(name, fragment) {
    const gl = this.#gl, program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw failed(name, gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw failed(name, gl.getProgramInfoLog(program));
    return program;
  }

  #bind(unit, texture) {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  }

  // A texture of w x h texels from data (nearest, no mipmaps), in texture unit 0.
  #texture(name, internal, format, type, w, h, data) {
    const gl = this.#gl;
    const texture = this.#textures[name] ??= gl.createTexture();
    this.#bind(0, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    return texture;
  }

  // The palette's colors, and the core's glyphs (and Best match's mixes), when they're not up already.
  #upload(core) {
    const gl = this.#gl, palette = core.palette;
    if (this.#palette !== palette || !this.#textures.palette) {
      const n = Math.max(1, palette?.length ?? 0), data = new Uint8Array(n * 4);
      palette?.forEach((p, i) => data.set([p.r, p.g, p.b, 255], i * 4));
      this.#texture('palette', gl.RGBA8UI, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, n, 1, data);
      this.#palette = palette;
    }
    if (this.#core === core) return;
    if (core.kind !== 'best') { // By shape's, or a plugin solver's (the set's, then its own), and By shape's flat mixes
      const n = core.glyphs.length, data = new Float32Array(32 * Math.max(1, n));
      core.glyphs.forEach((g, i) => data.set(g.mask, i * 32));
      this.#texture('masks', gl.R32F, gl.RED, gl.FLOAT, 32, Math.max(1, n), data);
      this.#uploadMixes(core.kind === 'plugin' ? core.shape.core : core);
    } else {
      const n = core.twoInk.length, data = new Float32Array(4 * Math.max(1, n));
      core.twoInk.forEach(({ gi, a, c, halves }, j) => data.set([a, c, gi, halves ? 1 : 0], j * 4));
      this.#texture('inks', gl.RGBA32F, gl.RGBA, gl.FLOAT, Math.max(1, n), 1, data);
      this.#uploadMixes(core);
    }
    this.#core = core;
  }

  // By shape's masks (unit 2) and flat mixes (4 and 5; with none, still textures of their kind, which a draw needs).
  #bindShapeMixes(u) {
    this.#gl.uniform1i(u('ph_mixes'), this.#mixes > 0);
    this.#bind(2, this.#textures.masks);
    this.#bind(4, this.#textures.mixLut);
    this.#bind(5, this.#textures.mixOf);
  }

  // Best match's or By shape's flat mixes as textures, and each 15-bit box's nearest (uMixLut), worked out on the GPU.
  #uploadMixes(core) {
    const gl = this.#gl, table = core.table, n = table ? table.glyph.length : 0;
    this.#mixes = n;
    const rows = Math.max(1, Math.ceil(n / MIX_ROW)), rgb = new Float32Array(MIX_ROW * rows * 4), of = new Uint8Array(MIX_ROW * rows * 4);
    for (let m = 0; m < n; m++) {
      rgb.set([table.rgb[m * 3], table.rgb[m * 3 + 1], table.rgb[m * 3 + 2], 0], m * 4);
      of.set([core.flat[table.glyph[m]].gi, table.fg[m], table.bg[m], 0], m * 4);
    }
    this.#texture('mixRgb', gl.RGBA32F, gl.RGBA, gl.FLOAT, MIX_ROW, rows, rgb);
    this.#texture('mixOf', gl.RGBA8UI, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, MIX_ROW, rows, of);
    const lut = this.#texture('mixLut', gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT, 256, 128, null);
    if (!n) return;
    const program = this.#programs.mixLut, fb = gl.createFramebuffer();
    gl.useProgram(program);
    this.#bind(4, this.#textures.mixRgb);
    gl.uniform1i(gl.getUniformLocation(program, 'uMixRgb'), 4);
    gl.uniform1i(gl.getUniformLocation(program, 'uMixCount'), n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, lut, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, 256, 128);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
  }

  // The two targets the cells are drawn into, at least w x h.
  #frameOf(w, h) {
    const gl = this.#gl, f = this.#frame;
    if (f && f.w >= w && f.h >= h) return;
    const fw = Math.max(w, f?.w ?? 0), fh = Math.max(h, f?.h ?? 0);
    if (f) { gl.deleteFramebuffer(f.fb); gl.deleteTexture(f.fg); gl.deleteTexture(f.bg); }
    const target = () => {
      const t = gl.createTexture();
      this.#bind(0, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, fw, fh);
      return t;
    };
    const fb = gl.createFramebuffer(), fg = target(), bg = target();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fg, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, bg, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.#frame = { fb, w: fw, h: fh, fg, bg };
  }
}
