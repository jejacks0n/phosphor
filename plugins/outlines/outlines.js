// Outlines, an example Phosphor plugin: a solver that draws - | / and \ along a picture's outlines, the darker side's
// color on the lighter side's, and leaves the rest of the picture to By shape. Copy this folder to start your own
// (docs/plugins.md, "Writing a solver").
//
// It reads the cell and its eight neighbors (reach 1) as one window of samples, 12 across and 24 down, and finds the
// picture's edges sample by sample:
// - Each sample's gradient, a Sobel across its own eight neighbors in red, green and blue together, so an edge between
//   two colors of the same brightness counts as much as one between light and dark.
// - An edge sample: one whose gradient is at least Threshold and the strongest across the edge (so an edge is one sample
//   thin; where two are as strong, the darker one has it, so the outline hugs the darker side, and between two as dark,
//   the one above or to the left).
// - The cell takes a line where at least three of its own samples are edge samples, and only if it's the strongest of
//   it and the cells either side of the line: an edge between two cells, or a thin dark line along one, draws one
//   line, not two side by side.
// - The line is the one that runs most nearly as the edge does, read from the picture blurred to a cell's size: drawn
//   in pixels, a slope is a staircase and a stroke's edge can be ragged, and the blur sees the edge they make.
// - With Clean up, a line whose edge doesn't go on past the cell (a speck, a dot) goes.
//
// It's here twice: in JavaScript, and as a shader that runs on the graphics card. Phosphor checks the shader against the
// JavaScript before it uses it, so it's written to work out the same numbers in the same order, and each shader
// function is named for the JavaScript function it mirrors.

// The lines, in the order the code counts them (0 -, 1 |, 2 /, 3 \): the ASCII ones, then the box-drawing ones.
const LINES = ['-|/\\', '─│╱╲'];

// The window: the 3 x 3 cells around this one, 4 x 8 samples each, this cell's from sample (4, 8).
const SW = 4, SH = 8, WW = 3 * SW, WH = 3 * SH, N = WW * WH;
// Each line's direction as a doubled angle, [cos 2θ, sin 2θ], y down: - across, | upright, and / and \ from corner to
// corner of a cell, which is twice as tall as it's wide (so / runs 1 across for 2 up). An edge's direction, doubled,
// is the opposite of its gradient's, so the line nearest an edge is the one whose doubled angle is most against the
// gradient's.
const DOUBLED = [1, 0, -1, 0, -0.6, -0.8, -0.6, 0.8];
// The blur the line's direction is read from: a box 2B samples square (two grid pixels each way), and the gradient
// across it, one box against the next.
const B = 4;
// In Color ASCII the line takes the more colorful side's color when it's more colorful by this much (0 to 255), else
// the lighter side's.
const COLORFUL = 24;
// A sample is an edge's strongest across it by more than 1/16, or as strong within 1/16 and darker.
const MORE = 17 / 16, LESS = 15 / 16;

// ---- JavaScript ----

// The window's samples (r, g, b each), and each sample's gradient: its strength (in color steps, 0 to about 441), and
// its direction as a doubled angle, unscaled (xx - yy, 2xy of the three channels' gradients).
const rgb = new Float64Array(N * 3), lum = new Float64Array(N), mag = new Float64Array(N), dc = new Float64Array(N), ds = new Float64Array(N);
const edge = new Uint8Array(N);
const SAT = (WW + 1) * (WH + 1), sat = new Float64Array(SAT * 3); // the window's sums from its top left, for the blur
const clampX = (x) => (x < 0 ? 0 : x >= WW ? WW - 1 : x), clampY = (y) => (y < 0 ? 0 : y >= WH ? WH - 1 : y);
const at = (x, y) => clampY(y) * WW + clampX(x); // a sample past the window is the nearest one in it

function readWindow(cell, look) {
  for (let j = 0; j < N; j++) {
    const x = j % WW, y = (j - x) / WW, cx = (x / SW) | 0, cy = (y / SH) | 0;
    const s = cell.sample(cx - 1, cy - 1, (y - cy * SH) * SW + x - cx * SW); // one array, overwritten by the next call
    rgb[j * 3] = s[0]; rgb[j * 3 + 1] = s[1]; rgb[j * 3 + 2] = s[2];
    lum[j] = look.gray(s);
  }
  for (let y = 0; y <= WH; y++) {
    for (let x = 0; x <= WW; x++) {
      const k = (y * (WW + 1) + x) * 3, j = ((y - 1) * WW + x - 1) * 3;
      for (let c = 0; c < 3; c++) sat[k + c] = x && y ? rgb[j + c] + sat[k - (WW + 1) * 3 + c] + sat[k - 3 + c] - sat[k - (WW + 2) * 3 + c] : 0;
    }
  }
  for (let j = 0; j < N; j++) {
    const x = j % WW, y = (j - x) / WW;
    let xx = 0, yy = 0, xy = 0;
    for (let c = 0; c < 3; c++) {
      const v = (dx, dy) => rgb[at(x + dx, y + dy) * 3 + c];
      const gx = v(1, -1) + 2 * v(1, 0) + v(1, 1) - v(-1, -1) - 2 * v(-1, 0) - v(-1, 1);
      const gy = v(-1, 1) + 2 * v(0, 1) + v(1, 1) - v(-1, -1) - 2 * v(0, -1) - v(1, -1);
      xx += gx * gx; yy += gy * gy; xy += gx * gy;
    }
    mag[j] = Math.sqrt(xx + yy) / 4; // a step of one color to another: their distance
    dc[j] = xx - yy; ds[j] = 2 * xy;
  }
}

// Whether sample j's gradient beats sample n's across the edge: stronger, or as strong and darker, or as dark and first.
const beats = (j, n) => mag[j] > MORE * mag[n] || (mag[j] >= LESS * mag[n] && (lum[j] < lum[n] || (lum[j] === lum[n] && j < n)));

// Channel c's mean over the box from (x - B, y - B) to (x + B, y + B), cut to the window.
function blurAt(x, y, c) {
  const x0 = Math.max(0, x - B), x1 = Math.min(WW, x + B), y0 = Math.max(0, y - B), y1 = Math.min(WH, y + B);
  const S = (u, v) => sat[(v * (WW + 1) + u) * 3 + c];
  return (S(x1, y1) - S(x0, y1) - S(x1, y0) + S(x0, y0)) / ((x1 - x0) * (y1 - y0));
}

// Every sample of the window an edge sample or not, at Threshold t (color steps). Across the edge is along the
// gradient, to the nearest 45°.
function markEdges(t) {
  for (let j = 0; j < N; j++) {
    const x = j % WW, y = (j - x) / WW;
    let dx = 1, dy = 0;
    if (Math.abs(ds[j]) <= Math.abs(dc[j])) { if (dc[j] < 0) { dx = 0; dy = 1; } } else dy = ds[j] > 0 ? 1 : -1;
    edge[j] = mag[j] >= t && beats(j, at(x - dx, y - dy)) && beats(j, at(x + dx, y + dy)) ? 1 : 0;
  }
}

// A cell of the window (0 to 2 across and down): how many edge samples it holds, and their strength.
let count = 0, strength = 0;
function cellEdges(cx, cy) {
  count = 0; strength = 0;
  for (let y = cy * SH; y < cy * SH + SH; y++) {
    for (let x = cx * SW; x < cx * SW + SW; x++) {
      const j = y * WW + x;
      if (edge[j]) { count++; strength += mag[j]; }
    }
  }
  return strength;
}

// The line for the edge through the cell (0 to 3), or -1 where there's none at Threshold.
function lineOf(look) {
  markEdges(look.options.threshold * 2.55);
  const mine = cellEdges(1, 1);
  if (count < 3) return -1;
  // The edge's direction at each of the cell's edge samples, from the blur, each counting once.
  let sumC = 0, sumS = 0;
  for (let y = SH; y < 2 * SH; y++) {
    for (let x = SW; x < 2 * SW; x++) {
      if (!edge[y * WW + x]) continue;
      let xx = 0, yy = 0, xy = 0;
      for (let c = 0; c < 3; c++) {
        const gx = blurAt(x + B, y, c) - blurAt(x - B, y, c), gy = blurAt(x, y + B, c) - blurAt(x, y - B, c);
        xx += gx * gx; yy += gy * gy; xy += gx * gy;
      }
      const m = Math.sqrt((xx - yy) * (xx - yy) + 4 * xy * xy);
      if (m > 0) { sumC += (xx - yy) / m; sumS += 2 * xy / m; }
    }
  }
  let k = 0, best = -Infinity;
  for (let i = 0; i < 4; i++) {
    const v = -(sumC * DOUBLED[2 * i] + sumS * DOUBLED[2 * i + 1]);
    if (v > best) { best = v; k = i; }
  }
  // The cells either side of the line: above and below a -, left and right of the others (/ and \ are steep).
  const before = k === 0 ? cellEdges(1, 0) : cellEdges(0, 1), after = k === 0 ? cellEdges(1, 2) : cellEdges(2, 1);
  if (!(mine > before && mine >= after)) return -1;
  if (look.options.clean_up) { // the edge goes on into the ring of samples around the cell
    let on = false;
    for (let y = SH - 1; y <= 2 * SH && !on; y++) {
      for (let x = SW - 1; x <= 2 * SW; x++) {
        if ((x === SW - 1 || x === 2 * SW || y === SH - 1 || y === 2 * SH) && edge[y * WW + x]) { on = true; break; }
      }
    }
    if (!on) return -1;
  }
  return k;
}

// A line's cell: the darker and the lighter of the samples in and just around the cell (two samples past it each way,
// so an edge on the cell's border has both its sides), split at halfway between the darkest and the lightest. The cell
// keeps the color of the side most of its own samples are on, and the line takes the other side's, so what's on
// either side of an edge keeps its size: a dark stroke stays dark under its line. In Color ASCII, where the background
// is black, the line takes the more colorful side's color, else the lighter side's, so it shows.
function lineCell(look, k) {
  let lo = Infinity, hi = -Infinity;
  for (let y = SH - 2; y < 2 * SH + 2; y++) {
    for (let x = SW - 2; x < 2 * SW + 2; x++) { const v = lum[y * WW + x]; if (v < lo) lo = v; if (v > hi) hi = v; }
  }
  const mid = (lo + hi) / 2, dark = [0, 0, 0, 0], light = [0, 0, 0, 0];
  for (let y = SH - 2; y < 2 * SH + 2; y++) {
    for (let x = SW - 2; x < 2 * SW + 2; x++) {
      const j = y * WW + x, to = lum[j] <= mid ? dark : light;
      to[0] += rgb[j * 3]; to[1] += rgb[j * 3 + 1]; to[2] += rgb[j * 3 + 2]; to[3]++;
    }
  }
  let own = 0; // the cell's own samples on the darker side
  for (let y = SH; y < 2 * SH; y++) for (let x = SW; x < 2 * SW; x++) if (lum[y * WW + x] <= mid) own++;
  const mean = (a) => ({ r: a[0] / a[3], g: a[1] / a[3], b: a[2] / a[3] });
  const one = mean(dark), two = light[3] ? mean(light) : one, char = LINES[look.options.lines][k];
  if (look.style === 'colorAscii') {
    const colorful = (c) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
    return { char, fg: colorful(one) > colorful(two) + COLORFUL ? one : two, bg: one };
  }
  return 2 * own >= SW * SH ? { char, fg: two, bg: one } : { char, fg: one, bg: two };
}

// Where there's no line: By shape's pick, or blank in the cell's mean color. Blank is the set's first character with
// no ink (a space), else its solid (█, else ▄, else its first character), as the shader's 255 is.
let blankFor = null, blank = '';
function elsewhere(look) {
  if (look.options.elsewhere === 0) return look.byShape();
  if (blankFor !== look) { // look is the same object all through a resolve
    const set = look.glyphs.filter((g) => !g.own).map((g) => g.char);
    blankFor = look;
    blank = look.glyphs.find((g) => g.mask.every((ink) => ink === 0))?.char ?? (set.includes('█') ? '█' : set.includes('▄') ? '▄' : set[0]);
  }
  const mean = { r: 0, g: 0, b: 0 };
  for (let y = SH; y < 2 * SH; y++) {
    for (let x = SW; x < 2 * SW; x++) { const j = (y * WW + x) * 3; mean.r += rgb[j] / 32; mean.g += rgb[j + 1] / 32; mean.b += rgb[j + 2] / 32; }
  }
  return { char: blank, fg: mean, bg: mean };
}

function solve(cell, look) {
  readWindow(cell, look);
  const k = lineOf(look);
  return k < 0 ? elsewhere(look) : lineCell(look, k);
}

// ---- GLSL ----
// The same pass for the graphics card. helpers is GLSL that Phosphor puts after its prelude and before the pass's
// function (docs/plugins.md, "The shader"), so the functions are written there, each the JavaScript function of the
// same name, working out the same numbers in the same order. The tables come from the JavaScript's, so they can't
// drift. A glyph is named by its index: ownGlyph[n] is the index of this solver's nth character (in chars, LINES
// joined), so line k of the Lines choice is ownGlyph[4 * opt_lines + k], wherever the layer's set put it.

const float = (n) => (Number.isInteger(n) ? `${n}.0` : `${n}`);
const HELPERS = `
const int SW = ${SW}, SH = ${SH}, WW = ${WW}, WH = ${WH}, N = ${N};
const float DOUBLED[8] = float[8](${DOUBLED.map(float).join(', ')});
const float MORE = ${float(MORE)}, LESS = ${float(LESS)}, COLORFUL = ${float(COLORFUL)};
const int B = ${B}, SAT = (WW + 1) * (WH + 1);

vec3 rgb[N], sat[SAT];
float lum[N], mag[N], dc[N], ds[N];
bool edge[N];
int at(int x, int y) { return clamp(y, 0, WH - 1) * WW + clamp(x, 0, WW - 1); }

void readWindow() {
  for (int j = 0; j < N; j++) {
    int x = j % WW, y = j / WW, cx = x / SW, cy = y / SH;
    rgb[j] = sampleAt(ivec2(cx - 1, cy - 1), (y - cy * SH) * SW + x - cx * SW);
    lum[j] = gray(rgb[j]);
  }
  for (int y = 0; y <= WH; y++) {
    for (int x = 0; x <= WW; x++) {
      int k = y * (WW + 1) + x;
      sat[k] = x > 0 && y > 0 ? rgb[(y - 1) * WW + x - 1] + sat[k - (WW + 1)] + sat[k - 1] - sat[k - (WW + 2)] : vec3(0);
    }
  }
  for (int j = 0; j < N; j++) {
    int x = j % WW, y = j / WW;
    vec3 gx = rgb[at(x + 1, y - 1)] + 2.0 * rgb[at(x + 1, y)] + rgb[at(x + 1, y + 1)] - rgb[at(x - 1, y - 1)] - 2.0 * rgb[at(x - 1, y)] - rgb[at(x - 1, y + 1)];
    vec3 gy = rgb[at(x - 1, y + 1)] + 2.0 * rgb[at(x, y + 1)] + rgb[at(x + 1, y + 1)] - rgb[at(x - 1, y - 1)] - 2.0 * rgb[at(x, y - 1)] - rgb[at(x + 1, y - 1)];
    float xx = dot(gx, gx), yy = dot(gy, gy), xy = dot(gx, gy);
    mag[j] = sqrt(xx + yy) / 4.0;
    dc[j] = xx - yy; ds[j] = 2.0 * xy;
  }
}

bool beats(int j, int n) { return mag[j] > MORE * mag[n] || (mag[j] >= LESS * mag[n] && (lum[j] < lum[n] || (lum[j] == lum[n] && j < n))); }

vec3 blurAt(int x, int y) {
  int x0 = max(0, x - B), x1 = min(WW, x + B), y0 = max(0, y - B), y1 = min(WH, y + B);
  return (sat[y1 * (WW + 1) + x1] - sat[y1 * (WW + 1) + x0] - sat[y0 * (WW + 1) + x1] + sat[y0 * (WW + 1) + x0]) / float((x1 - x0) * (y1 - y0));
}

void markEdges(float t) {
  for (int j = 0; j < N; j++) {
    int x = j % WW, y = j / WW, dx = 1, dy = 0;
    if (abs(ds[j]) <= abs(dc[j])) { if (dc[j] < 0.0) { dx = 0; dy = 1; } } else dy = ds[j] > 0.0 ? 1 : -1;
    edge[j] = mag[j] >= t && beats(j, at(x - dx, y - dy)) && beats(j, at(x + dx, y + dy));
  }
}

int count;
float cellEdges(int cx, int cy) {
  count = 0;
  float strength = 0.0;
  for (int y = cy * SH; y < cy * SH + SH; y++) {
    for (int x = cx * SW; x < cx * SW + SW; x++) {
      int j = y * WW + x;
      if (edge[j]) { count++; strength += mag[j]; }
    }
  }
  return strength;
}

int lineOf() {
  markEdges(opt_threshold * 2.55);
  float mine = cellEdges(1, 1);
  if (count < 3) return -1;
  float sumC = 0.0, sumS = 0.0;
  for (int y = SH; y < 2 * SH; y++) {
    for (int x = SW; x < 2 * SW; x++) {
      if (!edge[y * WW + x]) continue;
      vec3 gx = blurAt(x + B, y) - blurAt(x - B, y), gy = blurAt(x, y + B) - blurAt(x, y - B);
      float xx = dot(gx, gx), yy = dot(gy, gy), xy = dot(gx, gy);
      float m = sqrt((xx - yy) * (xx - yy) + 4.0 * xy * xy);
      if (m > 0.0) { sumC += (xx - yy) / m; sumS += 2.0 * xy / m; }
    }
  }
  int k = 0;
  float best = -1e38;
  for (int i = 0; i < 4; i++) {
    float v = -(sumC * DOUBLED[2 * i] + sumS * DOUBLED[2 * i + 1]);
    if (v > best) { best = v; k = i; }
  }
  float before = k == 0 ? cellEdges(1, 0) : cellEdges(0, 1);
  float after = k == 0 ? cellEdges(1, 2) : cellEdges(2, 1);
  if (!(mine > before && mine >= after)) return -1;
  if (opt_clean_up) {
    bool on = false;
    for (int y = SH - 1; y <= 2 * SH; y++) {
      for (int x = SW - 1; x <= 2 * SW; x++) {
        if ((x == SW - 1 || x == 2 * SW || y == SH - 1 || y == 2 * SH) && edge[y * WW + x]) on = true;
      }
    }
    if (!on) return -1;
  }
  return k;
}

void lineCell(int k) {
  float lo = 1e38, hi = -1e38;
  for (int y = SH - 2; y < 2 * SH + 2; y++) {
    for (int x = SW - 2; x < 2 * SW + 2; x++) { float v = lum[y * WW + x]; lo = min(lo, v); hi = max(hi, v); }
  }
  float mid = (lo + hi) / 2.0, nDark = 0.0, nLight = 0.0;
  vec3 dark = vec3(0), light = vec3(0);
  for (int y = SH - 2; y < 2 * SH + 2; y++) {
    for (int x = SW - 2; x < 2 * SW + 2; x++) {
      int j = y * WW + x;
      if (lum[j] <= mid) { dark += rgb[j]; nDark += 1.0; } else { light += rgb[j]; nLight += 1.0; }
    }
  }
  int own = 0;
  for (int y = SH; y < 2 * SH; y++) for (int x = SW; x < 2 * SW; x++) if (lum[y * WW + x] <= mid) own++;
  vec3 one = dark / nDark, two = nLight > 0.0 ? light / nLight : one;
  int glyph = ownGlyph[4 * opt_lines + k];
  if (uStyle == 1) {
    float c1 = max(max(one.r, one.g), one.b) - min(min(one.r, one.g), one.b), c2 = max(max(two.r, two.g), two.b) - min(min(two.r, two.g), two.b);
    put(c1 > c2 + COLORFUL ? one : two, one, glyph);
  } else if (2 * own >= SW * SH) put(two, one, glyph); else put(one, two, glyph);
}

// Blank is the set's first glyph with no ink, else 255, the solid: as the JavaScript's blank.
void elsewhere() {
  if (opt_elsewhere == 0) { byShape(); return; }
  int blank = 255;
  for (int g = 0; g < glyphCount && blank == 255; g++) {
    bool empty = true;
    for (int i = 0; i < 32; i++) if (glyphMask(g, i) != 0.0) empty = false;
    if (empty) blank = g;
  }
  vec3 mean = vec3(0);
  for (int y = SH; y < 2 * SH; y++) for (int x = SW; x < 2 * SW; x++) mean += rgb[y * WW + x] / 32.0;
  put(mean, mean, blank);
}`;

const SOLVE = `
  readWindow();
  int k = lineOf();
  if (k < 0) elsewhere(); else lineCell(k);`;

export default {
  solvers: [{
    id: 'outlines',
    name: 'Outlines',
    styles: ['ansi', 'colorAscii', 'ascii'],
    reach: 1,
    chars: LINES.join(''),
    options: [
      { id: 'threshold', kind: 'slider', name: 'Threshold', min: 0, max: 100, step: 1, default: 40 },
      { id: 'lines', kind: 'choice', name: 'Lines', choices: ['ASCII', 'Box drawing'], default: 0 },
      { id: 'elsewhere', kind: 'choice', name: 'Elsewhere', choices: ['By shape', 'Blank'], default: 0 },
      { id: 'clean_up', kind: 'checkbox', name: 'Clean up', default: true },
    ],
    solve,
    shader: { helpers: HELPERS, solve: SOLVE },
  }],
};
