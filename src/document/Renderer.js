/**
 * Turns the image + settings + base pixels + paint layer into cells. Owns the two canvases the
 * editors read: pipelineCanvas (processed image at cols x rows, nothing over it) and outputCanvas
 * (pipeline + base pixels + paint, quantized), which generated cells are built from; under Best
 * match and By shape (ANSI, with a palette) it shows the cells they chose instead (#showResolved).
 *
 * The base layer is the image through the pipeline with the base's own pixels over it (baseLayer,
 * a grid-resolution PaintLayer set by the store: erased, flipped, moved and merged-down pixels,
 * exact, and never put through the pipeline's resampling or effects). Edit cells (editCells, see
 * editCells.js) compose over the base, and paint draws over them: base -> edit cells -> paint. The
 * base layer's pins (baseRecords.js, set by the store) keep their characters.
 *
 * While there are shapes (the vector layer, shapes.js), the base layer is read through shapes, a
 * ShapeLayer: the base's pixels with the shapes drawn over them, at the same scale, so they convert
 * with the picture. A pin under a shape gives way to the conversion (pinAt).
 *
 * All of that is the lower group (layerInfo.js: lowerGroup): the bottom, the vector layers right on it and the next
 * cells layer. Every layer above it (upper) is laid over the group's cells one cell at a time (composeUpper), with no
 * error carried between cells but by a layer's own Floyd–Steinberg; an old document is the lower group alone, so
 * nothing it shows changes.
 *
 * The base layer is at the pipeline's processing scale (m x m pixels per grid pixel), so a block of
 * the picture moved into it keeps every processed pixel (processed: the picture with its effects,
 * before the color adjustments and the palette), and it's drawn the way the pipeline draws the
 * picture: adjusted, snapped to CGA/VGA, then averaged down to the grid. It looks the same wherever
 * it goes. (Sharpen is the exception: the shader sharpens the adjusted picture, so at a sharpened
 * edge a moved block, adjusted after it was sharpened, can differ a little.)
 */
import { processImage, processedImage, adjustedPixels, getPaletteColors, workingScale, fittingScale } from '../lib/ImageProcessor.js';
import { applyTransforms, transformsOn } from '../lib/PixelTransforms.js';
import { hex2rgb, nearestColor, paletteIndex, withIndex } from '../lib/ColorUtils.js';
import { effectiveColor } from '../lib/PixelTransforms.js';
import Canvas, { ctx2d, fitRect } from '../lib/Canvas.js';
import { blockOver, buildCellsFromBytes, buildCell, keepsSeed, seededChar, weightedChar, cellIndex, cellOfPixel, charRowsOf, colorOf, composeCell, coverCell, glyphsOf, halfColors, mix, opensToPaint, opensToPaintAbove, ownCovered, pinnedCell } from '../lib/Cells.js';
import { cellKey, parseKey, shownEntry, isFrozen, isPaintBlock, tintedEntry, ownEntry } from './editCells.js';
import { EMPTY_BASE } from './baseRecords.js';
import { bayerNudge, ditherPixels, nudgeSpread } from '../lib/Dither.js';
import { snapsLate, resolves, carriesError, bestMatcher, resolveGrid, shapeMatcher, resolveShapes, SAMPLES } from '../lib/CharResolver.js';
import { loadReferenceFont, referenceInk, referenceMask, coverageOf } from '../lib/GlyphCoverage.js';
import ShapeMatcher from '../lib/ShapeMatcher.js';
import { pluginMatcher, resolvePlugin, grownArea, SolverError } from '../lib/PluginSolve.js';
import { solverFor, failSolver, faultSolver, failureOf, offShader } from '../plugins/solvers.js';
import { beginRun, endRun } from '../plugins/hangMark.js';
import { drawnMaskOf, fontChars, fontKey, inkOf, slotOf } from '../lib/BitmapFont.js';

// In the ASCII styles, the stored color a character of someone's own stands for in a half of its cell (0 top, 1 bottom),
// as Merge down writes it into the base's pixels (mergeCellOf): its background over its foreground, and in Color ASCII,
// with no background, its ink in both halves, unless it's over a pin that shows one (backed), which it keeps, as R8 has
// it. Null for a half it leaves to the pixels under it. A shape over the character converts over these, so it converts
// the same once the character is merged (docs/model.md R7).
const mergedColor = (entry, half, renderStyle, backed) => (renderStyle === 'colorAscii' && !entry.bg && !backed ? entry.fg : half ? entry.fg : entry.bg) || null;

export default class Renderer {
  pipelineCanvas = null;
  outputCanvas = null;
  palette = null;
  baseRecords = EMPTY_BASE; // the store keeps this in step with its own
  baseLayer = null;         // the base layer's pixels (PaintLayer), the store's
  shapes = null;            // the base layer with the vector layer's shapes over it (ShapeLayer), the store's
  hideBase = false;         // the base's eye is shut: the picture, its own pixels and its pins left out (the store's, set before a render)
  upper = [];               // the layers above the lower group, bottom to top (the store's, set before a render and a compose): { kind: 'cells', cells, paint, params } or { kind: 'vector', layer: ShapeLayer, params }
  everyLayer = [];          // what the Number palette counts over the picture (countCanvas), bottom to top, hidden layers too (the store's, set before a composite): { layer } drawn as the base is (the base with shapes over it, a vector layer alone) or { paint, cells } (a cells layer's paint and its map); none while the output is all there is
  #count = null;        // countCanvas's canvas
  #pictureCanvas = null; // the pipeline's own picture, even while the base is hidden: what the Number palette counts under every layer
  #pipelineData = null; // pipelineCanvas pixels
  #baseData = null;     // the pipeline with the base layer's pixels over it, from the last composite(): what edit cells sit on
  #paintData = null;    // transformed paint at grid resolution, from the last composite()
  #noPaint = true;      // #paintData has none: its layer had none when it was drawn whole, and since
  #heldData = null;     // the output before the palette snap, while a held composite's stroke is open
  #heldPaint = null;    // and the paint layer it's drawing on, whose stroke's own paint shows in its own colors
  #dithered = null;     // { palette, key, raw, data }: #baseData dithered to the palette (raw: the #baseData it's from), while Dither is on
  #resolved = null;     // the base resolved to cells: { key, palette, raw, cells, carried, gpu } by Best match (raw: the #baseData they're from), { key, palette, cells, stale, gpu } by By shape (gpu: the GPU made them)
  #picture = null;      // By shape's samples of the picture alone (processImage), from the last render
  #samples = null;      // { picture, layer, key, version, data }: #picture with the base layer's own pixels over it (#shapeSamples)
  #painted = null;      // { of, layer, version, cells }: By shape's cells under paint (#resolvePainted), of the #resolved they go over
  #baseSnapped = null;  // { from, palette, data }: #baseData (from) snapped to the palette, for basePixels under Best match
  #fontReady = false;   // the reference font has loaded: Best match and By shape can measure glyphs
  #glyphs = new Map();  // font id|chars -> the set's glyphs with their inks and masks in the font measured in (a few sets: each layer can have its own)
  #font = null;         // the drawing's bitmap font (useFont), or null: glyphs are measured in it, else in the reference font
  #fontId = null;
  #snapped = null;      // the whole output's bytes and palette entries, from the composite that just snapped it
  #effective = new Map(); // stored color -> displayed Color, until the next render
  #source = null;       // { key, data }: the image through the pipeline with color adjustments neutral (stored colors)
  #processed = null;    // { image, key, scale, canvas }: the processed picture in the grid at the base layer's scale (processed)
  #baseDrawn = null;    // { layer, version, key, data }: the base layer as drawn at grid resolution (#baseGrid)
  #baseStored = null;   // the same for its stored colors (#baseGrid, stored)
  #baseParams = null;   // the last render's baseParams
  #chosen = null;       // a Number palette someone else picked (usePalette): composite doesn't pick its own
  #lowerEdits = null;   // the lower group's cells layer's map, from the last composeAll or updateCells: where its cells are exact
  #lowerStyle = null;   // the render style it was composed in (shownEntry)
  #lowerParams = null;  // the settings it was composed in: whether its output shows resolved cells (#pixelsUnder)
  #pinStyle = 'ansi';   // the render style of the last composite: a ▄ pin is ANSI's alone (pinAt)
  #upperGrids = new WeakMap(); // an upper vector layer -> its shapes at grid resolution (#upperGrid), as #baseDrawn is the base's
  #upperStored = new WeakMap(); // an upper vector layer -> its shapes at grid resolution as stored (upperStoredAt)
  #upperPaints = new WeakMap(); // an upper cells layer's paint -> its pixels at grid resolution through the transforms (#upperPaint)
  #shownOver = null;    // { of, canvas, dirty }: the output with the upper layers' pixels over it (shownCanvas); dirty, the grid rect a compose changed since, or null for all of it
  #looks = null;        // { of, canvas, dirty }: the characters of someone's own at pixel scale (looksCanvas); of and dirty as #shownOver's
  #matchers = new WeakMap(); // an upper layer's params -> { palette, matcher }: Best match's or By shape's matcher for one of its cells (#upperChar)
  #upperSamples = new WeakMap(); // an upper vector layer's shapes or cells layer's paint -> { params, w, h, k, key, version, tiles }: its own samples at By shape's resolution, a tile of cells at a time (#samplesAt)
  #tiles = new Map();   // every upper layer's tile -> its layer's #upperSamples entry, least recently used first, within sampleBudget
  #tileBytes = 0;       // what #tiles hold
  sampleBudget = 32 * 1024 * 1024; // the most bytes of By shape samples upper layers keep, together
  #cellSamples = null;  // one cell's samples, for By shape on an upper layer (#upperChar)
  owed = new Set();     // cells an edit laid with no error coming in while an upper layer's Floyd–Steinberg is owed its settling (composeUpper, settleOwed)
  #composes = 0;        // composeUpper's walks begun, so a settling sliced over time knows another came between (settleOwed)
  #wholeAt = 0;         // the last of them over every cell: it settled whatever was owed before it
  #cellRaw = null;      // them as RGBA, for a plugin solver on an upper layer (#pluginCell)
  #solvedUpper = new Map(); // an upper vector layer -> its plugin solver's cells over a box, worked out whole for the walk going on (#solveUpper)
  #solveRaw = null;     // the box's samples as RGBA for #solveUpper, kept for the next walk (31 MB for a 300 x 200 box)
  #exact = false;       // whether the cell #upperCell made last holds a character that's someone's own
  #look = null;         // and when an upper layer's: its look there, { halves, from: the first layer laid over it } (#upperCell)
  #fineSamples = null;  // #fineUnder's one cell of samples, reused
  #lowerPaint = null;   // the lower group's paint layer, from the last composite() (#fineUnder samples it finely)
  #lowerPx = null;      // the lower group's pixels under the cells a composeUpper walks, before the palette (#pixelsUnder)
  settled = null;       // the cells the last composeUpper laid over again with indexes, past them too, as a Floyd–Steinberg layer was worked out again (#settled), or null

  // Forget the previous image's canvases so nothing paints against them before the next render.
  reset() {
    this.shapes?.reset();
    this.pipelineCanvas = this.outputCanvas = this.palette = this.#chosen = this.#pictureCanvas = null;
    this.everyLayer = [];
    this.#pipelineData = this.#baseData = this.#paintData = this.#source = this.#processed = this.#baseDrawn = this.#baseStored = this.#baseParams = this.#snapped = this.#dithered = this.#resolved = this.#baseSnapped = this.#picture = this.#samples = this.#painted = null;
    this.#lowerEdits = this.#shownOver = this.#looks = null;
    this.#noPaint = true;
    this.owed.clear();
    this.#matchers = new WeakMap();
    this.#upperSamples = new WeakMap();
    this.#tiles = new Map();
    this.#tileBytes = 0;
    this.#upperGrids = new WeakMap();
    this.#upperStored = new WeakMap();
    this.#upperPaints = new WeakMap();
    this.upper = [];
    this.#effective = new Map();
  }

  // baseParams: params with the color adjustments neutral (settings.baseParams).
  async render(image, params, paintLayer, baseParams) {
    // An upper layer's own settings (upper, set before a render too) count: its glyphs are measured in it as well.
    if ((resolves(params) || this.upper.some((u) => resolves(u.params))) && !this.#fontReady) { // glyphs measured in a placeholder font would choose the characters
      // If it doesn't load, glyphs are measured in its fallbacks, ending in the system's monospace font,
      // which differs from computer to computer: the characters may then too.
      await loadReferenceFont().catch((error) => console.warn('IBM VGA did not load: Best match and By shape measure glyphs in a fallback font', error));
      this.#fontReady = true;
    }
    this.#dropTiles((kept) => !this.upper.some((u) => (u.layer ?? u.paint) === kept.layer && u.params.charMode === 'shape'));
    const { canvas: pipeline, paletteColors, samples } = await processImage(image, params);
    // A hidden base: black in the picture's place, so nothing reads it (Best match and By shape included).
    this.pipelineCanvas = this.hideBase ? blackCanvas(params.cols, params.rows) : pipeline.canvas;
    this.#pictureCanvas = pipeline.canvas;
    this.#picture = this.hideBase && samples ? blackImage(samples.width, samples.height) : samples;
    this.palette = this.#chosen ?? paletteColors;
    this.#pipelineData = ctx2d(this.pipelineCanvas).getImageData(0, 0, params.cols, params.rows);
    this.#effective = new Map();

    // Underlying colors depend only on the image, grid, smoothing, effects, plugin filters and CGA/VGA, so color
    // adjustments don't redo this.
    this.#baseParams = baseParams;
    const sp = baseParams ?? {};
    const filters = JSON.stringify((sp.pluginFilters ?? []).map(({ ref, hash, values }) => [ref, hash, values])); // they run before the adjustments, so the stored colors have them
    const sourceKey = [params.cols, params.rows, JSON.stringify(params.fit), params.fitAspect, params.smoothing, sp.quantize, sp.blur, sp.sharpen, sp.flatten, sp.edges, sp.edgeColor, sp.edgeThickness, snapsLate(sp), filters].join();
    if (baseParams && (this.#source?.image !== image || this.#source.key !== sourceKey)) {
      const { canvas: source } = await processImage(image, baseParams, { samples: false });
      this.#source = { image, key: sourceKey, data: ctx2d(source.canvas).getImageData(0, 0, params.cols, params.rows) };
    }
    const scale = this.baseLayer?.scale;
    if (baseParams && scale && (this.#processed?.image !== image || this.#processed.key !== sourceKey || this.#processed.scale !== scale)) {
      // An image smaller than the grid is processed at its own size and scaled up: there are no
      // whole processed pixels per grid pixel, and the stored colors (#source) are what shows.
      const drawn = workingScale(image, params) ? await this.#processedInGrid(image, baseParams, scale) : { canvas: this.#sourceCanvas(), scale: 1 };
      this.#processed = { image, key: sourceKey, scale, canvas: drawn.canvas, drawnScale: drawn.scale };
    }

    const output = document.createElement('canvas');
    output.width = params.cols;
    output.height = params.rows;
    ctx2d(output);
    this.outputCanvas = output;
    this.composite(paintLayer, params);
    return this.cellsFromOutput(params);
  }

  // The processed picture (see the top) where it sits in the grid, at `scale` pixels per grid pixel;
  // black around it, as the pipeline fills the letterbox. What a block of the base copies.
  get processed() {
    return this.#processed && { canvas: this.#processed.canvas, scale: this.#processed.drawnScale };
  }

  #sourceCanvas() {
    const { data } = this.#source;
    const canvas = document.createElement('canvas');
    canvas.width = data.width;
    canvas.height = data.height;
    ctx2d(canvas).putImageData(data, 0, 0);
    return canvas;
  }

  // At the base layer's scale, or lower when the GPU can't process the picture that large (a project
  // made on a GPU that draws more); { canvas, scale } with the scale it's at.
  async #processedInGrid(image, baseParams, scale) {
    const { dx, dy, dw, dh } = baseParams.fit ?? fitRect(image.naturalWidth || image.width, image.naturalHeight || image.height, baseParams.cols, baseParams.rows, baseParams.fitAspect);
    const m = fittingScale(scale, dw, dh);
    if (m < 1) return { canvas: this.#sourceCanvas(), scale: 1 };
    const picture = await processedImage(image, baseParams, { m });
    const canvas = document.createElement('canvas');
    canvas.width = baseParams.cols * m;
    canvas.height = baseParams.rows * m;
    const ctx = ctx2d(canvas);
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(picture, dx * m, dy * m);
    return { canvas, scale: m };
  }

  // The generated cells from the composited output (no edit cells, no pins: each has the converter's
  // own character, which a pin covers only while it's there): quantized to the palette, which also
  // gives the pixels their palette index (c), which the cells and CGA/VGA export rely on.
  // The output's bytes are read once and snapped in place (no object per pixel: this runs over the
  // whole grid on every render and slider step).
  // Under Best match the cells are the resolved ones (#resolved) with the paint over them (#shown);
  // a pinned cell is built from its pixels as Random builds it, the pin its character (composeAll),
  // from the picture (#pictureAt), not the output, which shows the resolved cells (#showResolved).
  cellsFromOutput(params) {
    const resolved = this.#resolvedFor(params);
    if (resolved) {
      const { cols } = params, checks = this.baseRecords.pins.size || this.shapes?.hasArt;
      return resolved.cells.map((cell, i) => {
        const col = i % cols, row = (i - col) / cols;
        if (!checks || this.pinAt(col, row) === undefined) return this.#shown(cell, col, row, params);
        return buildCell(this.#pictureAt(col, 2 * row), this.#pictureAt(col, 2 * row + 1), cell.char, params.renderStyle, colorOf, this.palette);
      });
    }
    const { data, indexes } = this.#snapped ?? snapToPalette(this.outputCanvas, this.palette);
    return buildCellsFromBytes(data, params.cols, params.rows, {
      charset: params.chars,
      charMode: params.charMode || 'random',
      renderStyle: params.renderStyle || 'ansi',
      seed: params.seed,
    }, indexes && { indexes, palette: this.palette });
  }

  // A resolved cell with any paint in it over it: under By shape the cell the paint makes
  // (#resolvePainted), under Best match the cell #paintOver makes of the paint mixed into the picture's two pixels, as
  // the same paint on a layer above converts (docs/model.md R7): the character Best match picked from the picture alone
  // isn't someone's own, so the paint doesn't keep it. While a stroke is held, paint shows in its own colors, as #held
  // has it.
  #shown(cell, col, row, params) {
    if (params.charMode === 'shape') return (this.#painted?.of === this.#resolved && this.#painted.cells[row * params.cols + col]) || cell;
    const top = this.paintAt(col, 2 * row), bottom = this.paintAt(col, 2 * row + 1);
    if (!top && !bottom) return cell;
    return this.#paintOver(cell, () => this.pictureUnder(cell, col, row, params), top, bottom, false, col, row, params, this.#heldData ? null : this.palette);
  }

  // #resolved when it's for these settings and this grid (not between a resize and its render), else null.
  #resolvedFor(params) {
    const r = this.#resolved;
    if (!r) return null;
    if (r.params !== params) Object.assign(r, { params, fits: r.key === resolvedKey(params, params.cols, params.rows) });
    return r.fits ? r : null;
  }

  // Redraw outputCanvas: the pipeline image, then the base layer's pixels and the paint layer, each
  // with the color transforms applied. The Number palette (quantize 'count') is picked from that with
  // every other layer over it, hidden ones too (countCanvas), so the drawing's colors have places in it
  // and an eye never changes it; true when that changed the palette
  // (every cell may need its colors again, not just those under the change). hold: an edit is open
  // and the Number palette waits for it to end; meanwhile the paint shows in its own colors
  // (updateCells). rect: the grid pixels an edit changed ({ x, y, w, h }), the only ones redrawn
  // when what's kept from the last composite still fits (not when the Number palette is picked
  // again: that can change every pixel). open: an edit is open (Best match with Floyd–Steinberg
  // waits for it to end to carry a change to the base on to every cell after it: #resolveUnder).
  composite(paintLayer, params, { hold = false, rect = null, open = false } = {}) {
    if (!this.outputCanvas || !this.pipelineCanvas) return false;
    this.#pinStyle = params.renderStyle;
    // In ANSI a shape on the bottom over a pinned character mixes with the character's look (docs/model.md R7).
    this.shapes?.lookUnder(params.renderStyle === 'ansi' ? () => (this.hideBase ? null : this.baseRecords.pins) : null);

    const ctx = ctx2d(this.outputCanvas);
    const w = this.outputCanvas.width, h = this.outputCanvas.height;
    const layer = this.#base, base = !!layer?.hasPaint, fits = (data) => data?.width === w && data.height === h;
    const partial = !!rect && !(params.quantize === 'count' && !hold) && this.pipelineCanvas.width === w && this.pipelineCanvas.height === h
      && (base ? fits(this.#baseData) && this.#baseData !== this.#pipelineData : true)
      && (!paintLayer || fits(this.#paintData)) && (!hold || this.#heldData?.length === w * h * 4);
    const area = partial ? clipped(rect, w, h) : { x: 0, y: 0, w, h };
    if (!area.w || !area.h) return false; // nothing on the grid changed
    const { x, y } = area;
    this.#shownDirty(partial ? area : null);

    ctx.fillStyle = 'black';
    ctx.fillRect(x, y, area.w, area.h);
    ctx.drawImage(this.pipelineCanvas, x, y, area.w, area.h, x, y, area.w, area.h);

    if (base) this.#drawBase(ctx, layer, params, area);
    if (!base) this.#baseData = this.#pipelineData;
    else if (partial) {
      putRows(this.#baseData.data, w, ctx.getImageData(x, y, area.w, area.h).data, area);
      const snapped = this.#baseSnapped;
      if (snapped?.from === this.#baseData) { // only the area changed: only it is snapped again
        const rows = rowsOf(this.#baseData.data, w, area);
        snapBytes(rows, snapped.palette);
        putRows(snapped.data.data, w, rows, area);
      }
    } else this.#baseData = ctx.getImageData(0, 0, w, h);

    this.#paintData = paintLayer ? this.#drawLayer(ctx, paintLayer, params, partial ? area : null) : null;
    this.#lowerPaint = paintLayer?.hasPaint ? paintLayer : null;
    this.#noPaint = !paintLayer?.hasPaint && (!partial || this.#noPaint);
    const changed = !hold && params.quantize === 'count' && !this.#chosen && this.#recount(params);
    const moved = this.#ditherUnder(ctx, params, area, !!paintLayer, open);
    const resolvedAgain = this.#resolveUnder(params, area, open, paintLayer);
    this.#heldPaint = hold ? paintLayer : null;
    if (!hold) this.#heldData = null;
    else if (partial) putRows(this.#heldData, w, ctx.getImageData(x, y, area.w, area.h).data, area);
    else this.#heldData = ctx.getImageData(0, 0, w, h).data;
    // Whatever was drawn again is snapped here, not left to cellsFromOutput: an edit's cells are rebuilt under its own
    // pixels alone (updateCells), so a base with no layer over it, painted on or undone, showed the picture unconverted.
    this.#snapped = this.palette?.length ? snapToPalette(this.outputCanvas, this.palette, area) : null;
    if (partial) this.#snapped = null; // only the area's
    if (this.#showsResolved(params)) this.#showResolved(ctx, params, resolvedAgain ? { x: 0, y: 0, w, h } : area);
    return changed || moved || resolvedAgain;
  }

  // Whether Floyd–Steinberg's dither holds still through an open edit (#ditherUnder): the edit's end
  // composites whole.
  holdsDither(params) {
    return params.dither > 0 && params.ditherStyle !== 'bayer' && !!this.palette?.length && !resolves(params);
  }

  // Under Best match and By shape, a grid pixel of the picture with any paint over it (#baseData and
  // #paintData, as composited), snapped as the output is: what a pinned cell is built from and shows.
  #pictureAt(x, y) {
    const { data, width } = this.#baseData, o = (y * width + x) * 4, paint = this.paintAt(x, y);
    const p = { r: data[o], g: data[o + 1], b: data[o + 2] };
    return nearestColor(paint ? mix(p, paint, paint.a) : p, this.palette);
  }

  // Whether the output shows the resolved cells (#showResolved): Best match and By shape in ANSI, with
  // a palette. The ASCII styles show the picture there, as By intensity and By brightness do (their
  // cells sit on black); without a palette there's nothing snapped, and the output is what a movie's
  // Number palette is picked from (FrameBuilder.moviePalette).
  #showsResolved(params) {
    return params.renderStyle === 'ansi' && !!this.palette?.length && !!this.#resolvedFor(params);
  }

  // The resolved cells in the output over area (whole cells), as #ditherUnder shows its pattern: the
  // Preview, and what the Paint Bucket and Magic Wand read there, show the cells chosen, not the picture
  // snapped a pixel at a time. Each half its cell's half color (halfColors: the plain average, as edit
  // cells show at pixel scale; a shade's mix isn't a palette color), with any paint over it snapped
  // as the output snaps paint. A pinned cell shows the picture's own pixels, which its colors come
  // from (#pictureAt), and an odd last pixel row (no cell) keeps them. Also called for the cells an edit
  // rebuilds (updateCells), whose pins can change after its composite (eraseBase).
  #showResolved(ctx, params, area) {
    const { cols } = params, cells = this.#resolved.cells, checks = this.baseRecords.pins.size || this.shapes?.hasArt;
    const r0 = area.y >> 1, r1 = Math.min(charRowsOf(params.rows), (area.y + area.h + 1) >> 1);
    if (r1 <= r0) return;
    const { x, w } = area, y = 2 * r0, image = ctx.getImageData(x, y, w, 2 * (r1 - r0)), d = image.data;
    const paint = this.#paintData?.data, inks = new Map(); // halfColors' math, inline: this runs over the whole grid
    for (let row = r0; row < r1; row++) {
      for (let col = x; col < x + w; col++) {
        const pinned = checks && this.pinAt(col, row) !== undefined, cell = cells[row * cols + col];
        let ink = inks.get(cell.char);
        if (!ink) inks.set(cell.char, ink = coverageOf(cell.char));
        for (let half = 0; half < 2; half++) {
          const py = 2 * row + half, o = ((py - y) * w + col - x) * 4;
          if (pinned || paint?.[(py * cols + col) * 4 + 3]) {
            const over = !pinned && this.paintAt(col, py);
            const c = pinned ? this.#pictureAt(col, py) : nearestColor(mix(halfColors(cell)[half], over, over.a), this.palette);
            d[o] = c.r; d[o + 1] = c.g; d[o + 2] = c.b;
          } else {
            const { fg, bg } = cell, t = ink[half];
            d[o] = Math.round(bg.r + (fg.r - bg.r) * t); d[o + 1] = Math.round(bg.g + (fg.g - bg.g) * t); d[o + 2] = Math.round(bg.b + (fg.b - bg.b) * t);
          }
          d[o + 3] = 255;
        }
      }
    }
    ctx.putImageData(image, x, y);
  }

  // Best match and By shape: the base (before the palette snap) resolved to cells, each the glyph,
  // fg and bg that come closest to it, with Dither's error carried or nudged by the resolver
  // (#ditherUnder dithers nothing then). Worked out again whole when the settings, the grid or the
  // palette change, else only where the base changed. Floyd–Steinberg's cells depend on every cell
  // before them: while an edit is open only the changed cells are resolved again, and with none open
  // the whole grid is. True when every cell may have changed (a full rebuild).
  #resolveUnder(params, area, open, paintLayer) {
    if (!resolves(params) || !this.#fontReady || !this.#baseData) {
      this.#resolved = null;
      return false;
    }
    const { width: w, height: h } = this.#baseData, r = this.#resolved, plugin = solverOf(params);
    const key = resolvedKey(params, w, h, plugin), whole = r?.palette !== this.palette || r.key !== key;
    const glyphs = this.#glyphsOf(params, plugin?.def.chars), solids = params.solids / 100, light = params.patternLight / 100;
    const palette = !!this.palette?.length; // without one Dither does nothing (as #ditherUnder), Bayer too
    const opts = { strength: palette ? params.dither / 100 : 0, style: params.ditherStyle };
    const carries = palette && carriesError(params);
    if (params.charMode === 'shape') {
      if (!plugin) return this.#resolveShapes(params, area, open, paintLayer, { key, whole, glyphs, solids, light, opts, carries });
      try {
        return inRun(() => this.#resolveShapes(params, area, open, paintLayer, { key, whole, glyphs, solids, light, opts, carries, plugin }));
      } catch (error) {
        if (!(error instanceof SolverError)) throw error;
        // The solver failed: this render goes on with By shape (solverOf sees the failure), and the next params stand in.
        failSolver(error.ref, error.message, plugin.hash);
        this.#resolved = this.#painted = null; // an area's resolve may have written some of them
        return this.#resolveUnder(params, area, open, paintLayer) || true;
      }
    }

    // Best match: each cell's two halves (#baseData). While an edit is open Floyd–Steinberg resolves
    // the area from the error that arrived there before, and raw stays as it was, so the edit's end
    // sees the change.
    const raw = this.#baseData.data;
    if (!whole && sameRows(r.raw, raw, w, area)) return false;
    const matcher = bestMatcher({ palette: this.palette, glyphs, solids, light });
    const resolve = (o, gpu) => resolveBy(gpu, carries, () => resolveGrid(raw, w, h, matcher, o), raw, w, charRowsOf(h), matcher, o);
    if (whole || (carries && !open) || !resolve({ ...opts, area, carried: r.carried, cells: r.cells }, r.gpu)) {
      const { out: { cells, carried }, gpu } = resolve(opts);
      this.#resolved = { key, palette: this.palette, raw: raw.slice(), cells, carried, gpu };
      return true; // cells outside the area may have changed (or weren't resolved before)
    }
    if (!carries) putRows(r.raw, w, rowsOf(raw, w, area), area);
    return false;
  }

  // By shape: each cell's samples (#shapeSamples), resolved again where they changed. Nothing of
  // Floyd–Steinberg's error is kept (12 bytes a sample): while an edit is open the changed cells are
  // resolved with no error coming in, so on the GPU as with no Dither (held), and the grid is left stale: owed its
  // settling (held kept on it: what the walk takes), which the store has worked out once edits pause (settleBase), and a
  // closed composite before then resolves it whole. A grid of the JavaScript's with the GPU's cells in it only till then.
  // Then the cells under paint (#resolvePainted). A plugin solver (plugin: solverOf's) the same way (resolvePluginBy): its
  // pass 1's cells (first) kept with the grid's, and a change resolving the cells within reach of it (twice reach with a
  // pass 2). In a run (inRun) the hang mark is set for its first resolve this visit, and its cells under paint. A SolverError goes on to the caller.
  #resolveShapes(params, area, open, paintLayer, { key, whole, glyphs, solids, light, opts, carries, plugin = null }) {
    const samples = this.#shapeSamples(params);
    if (!samples) {
      this.#resolved = this.#painted = null;
      return false;
    }
    const { width: w, height: h } = this.#baseData, lines = charRowsOf(h), r = this.#resolved, { changed } = samples;
    const style = params.renderStyle;
    const matcher = plugin
      ? pluginMatcher({ def: plugin.def, ref: params.solver, palette: this.palette, glyphs, solids, light, renderStyle: style, options: params.solverOptions })
      : shapeMatcher({ palette: this.palette, glyphs, solids, light, renderStyle: style });
    const resolve = plugin
      ? (o, gpu) => resolvePluginBy(plugin, params.solver, gpu, carries, samples.data.data, w, lines, matcher, o)
      : (o, gpu) => resolveBy(gpu, carries, () => resolveShapes(samples.data.data, w, lines, matcher, o), samples.data.data, w, lines, matcher, o);
    const held = carries && open && !plugin; // an area takes no error (walkCells), so Floyd's strength changes nothing
    const before = held && r && !r.held ? r.cells.slice() : r?.held?.before; // the cells as the hold found them (settleBase)
    let again = false;
    if (whole || changed || (r.stale && carries && !open)) {
      if (plugin) marks(plugin, 'whole');
      if (whole || (carries && !open) || !(held ? resolveBy(undefined, false, () => resolveShapes(samples.data.data, w, lines, matcher, { ...opts, area: changed, cells: r.cells }), samples.data.data, w, lines, matcher, { ...opts, strength: 0, area: changed, cells: r.cells }) : resolve({ ...opts, area: changed, cells: r.cells, first: r.first }, r.gpu))) {
        const { out: { cells, first = null }, gpu } = resolve(opts);
        this.#resolved = { key, palette: this.palette, cells, first, stale: false, gpu };
        again = true;
      } else {
        r.stale ||= carries;
        if (held) r.held = { data: samples.data.data, w, lines, matcher, opts, before }; // anew each time: a walk begun on the last is stale
        const reach = plugin ? plugin.def.reach * (plugin.def.refine ? 2 : 1) : 0; // the cells a change reaches
        again = !inside(grownArea(changed, reach, w, lines), area); // a change to the samples past the composite's area (all of them, as the base's last pixels go)
      }
    }
    return this.#resolvePainted(params, paintLayer, samples, matcher, opts, area, changed, plugin) || again;
  }

  // By shape under paint: each cell with paint in it matched from its samples with the paint over
  // them (baseSamplesOver, as the base layer's own pixels go), so it's the cell Merge down leaves.
  // Kept apart from the base's cells (#resolved): an edit cell still sits on the base's (underCell),
  // and erasing the paint brings the base's back. None of Floyd–Steinberg's error comes in or goes on
  // (as an open edit's cells: Merge down then carries it); Bayer's nudge is the base's. Worked out
  // again where the paint changed (the composite's area, grid pixels) or the samples under it did
  // (changed), and whole when the base's cells were. The samples are put back as they were. plugin: a plugin solver's
  // (#resolveShapes'), its first cells under paint this visit under the hang mark. A solver reads through paint as
  // through the picture (docs/model.md R12): each cell within what it reads (reach, twice that with a pass 2) of a cell
  // the paint changed is its answer with the paint there, so an outline is traced around a stroke, and the cells worked
  // out again grow by that much. True when they go past the composite's area (the caller draws the whole grid again).
  #resolvePainted(params, paintLayer, samples, matcher, opts, composited, changed, plugin = null) {
    const r = this.#resolved;
    if (!paintLayer?.hasPaint) {
      this.#painted = null;
      return false;
    }
    const { width: w, height: h } = this.#baseData, lines = charRowsOf(h), p = this.#painted;
    let area;
    if (p?.of !== r || p.layer !== paintLayer) area = null;
    else if (p.version !== paintLayer.version) area = changed ? union(changed, composited) : composited;
    else if (changed) area = changed;
    else return false;
    const painted = area ? p : { of: r, layer: paintLayer, cells: new Array(w * lines).fill(null), first: null };
    painted.version = paintLayer.version;
    this.#painted = painted;
    // The area's whole cells, in grid pixels; the cells whose answer it changes (grown by what a solver reads), and the
    // samples those read, the paint laid over them all.
    const y0 = area ? Math.floor(area.y / 2) * 2 : 0, y1 = Math.min(2 * lines, area ? Math.ceil((area.y + area.h) / 2) * 2 : 2 * lines);
    const cellsIn = clipped({ x: area?.x ?? 0, y: y0, w: area?.w ?? w, h: y1 - y0 }, w, h);
    if (!cellsIn.w || !cellsIn.h) return false;
    const reach = plugin?.def.reach ?? 0, grow = reach * (plugin?.def.refine ? 2 : 1);
    // read: as far as the cells answered read (grow + reach), and as far as a cell answered looks for paint (twice grow).
    const answers = grownArea(cellsIn, grow, w, lines), read = grownArea(cellsIn, Math.max(grow + reach, 2 * grow), w, lines);
    const n = SAMPLES.w, width = w * n, data = samples.data.data;
    const inSamples = { x: read.x * n, y: read.y * n, w: read.w * n, h: read.h * n };
    const saved = rowsOf(data, width, inSamples);
    baseSamplesOver(data, width, paintLayer, params, read, n);
    const o = { ...opts, area: cellsIn, cells: painted.cells };
    if (plugin) {
      marks(plugin, 'painted');
      if (plugin.def.refine) painted.first ??= new Array(w * lines);
      tally(params.solver, plugin.hash, resolvePlugin(data, w, lines, matcher, { ...o, first: painted.first }).faults);
    } else if (!resolveBy(r.gpu, false, () => resolveShapes(data, w, lines, matcher, o), data, w, lines, matcher, o)) resolveShapes(data, w, lines, matcher, o);
    // A cell the paint didn't change, nor any within what the solver reads of it, is the base's.
    const rowBytes = SAMPLES.w * 4, rc0 = read.x, rl0 = read.y / 2, rcols = read.w, touched = new Uint8Array(rcols * read.h / 2);
    for (let line = rl0; line < rl0 + read.h / 2; line++) {
      for (let col = rc0; col < rc0 + rcols; col++) {
        let same = true;
        for (let sy = 0; sy < SAMPLES.h && same; sy++) {
          const at = ((line * SAMPLES.h + sy) * width + col * n) * 4, from = ((line * SAMPLES.h + sy - inSamples.y) * inSamples.w + col * n - inSamples.x) * 4;
          for (let b = 0; b < rowBytes; b++) if (data[at + b] !== saved[from + b]) { same = false; break; }
        }
        if (!same) touched[(line - rl0) * rcols + col - rc0] = 1;
      }
    }
    const near = (col, line) => {
      for (let y = Math.max(rl0, line - grow); y <= Math.min(rl0 + read.h / 2 - 1, line + grow); y++) {
        for (let x = Math.max(rc0, col - grow); x <= Math.min(rc0 + rcols - 1, col + grow); x++) if (touched[(y - rl0) * rcols + x - rc0]) return true;
      }
      return false;
    };
    for (let line = answers.y / 2; line < (answers.y + answers.h) / 2; line++) {
      for (let col = answers.x; col < answers.x + answers.w; col++) if (!near(col, line)) painted.cells[line * w + col] = null;
    }
    putRows(data, width, saved, inSamples);
    return !!grow && !!composited && !inside(answers, composited);
  }

  // By shape's samples (SAMPLES: 4 a grid pixel each way): the picture's (#picture) with the base
  // layer's own pixels over them, drawn from its canvas at 4 a grid pixel through the color
  // transforms and no palette (baseSamplesOver), as #baseGrid draws them at grid resolution. Paint
  // isn't sampled. The picture's own when the base has no pixels. Kept as #baseGrid keeps its grid:
  // while it's of the same picture, layer and color settings, only what the layer changed since
  // (changedSince) is worked out again. { data, changed }: changed the grid pixels that changed
  // since the last call, or null. Null while the picture is another grid's (between a resize and its render).
  #shapeSamples(params) {
    const picture = this.#picture, w = this.#baseData.width, h = this.#baseData.height, n = SAMPLES.w;
    if (picture?.width !== w * n || picture.height !== h * n) return null;
    const base = this.#base, layer = base?.hasPaint ? base : null;
    const key = layer && [layer.scale, ...COLOR_KEYS.map((key) => params[key])].join();
    const s = this.#samples, all = { x: 0, y: 0, w, h };
    if (s?.picture !== picture || s.layer !== layer || s.key !== key) {
      const data = layer ? new ImageData(picture.data.slice(), picture.width, picture.height) : picture;
      if (layer) baseSamplesOver(data.data, w * n, layer, params, all, n);
      this.#samples = { picture, layer, key, version: layer?.version, data };
      return { data, changed: all };
    }
    if (!layer || s.version === layer.version) return { data: s.data, changed: null };
    const since = layer.changedSince(s.version), area = since ? gridRectOf(since, layer.scale, w, h) : all;
    s.version = layer.version;
    if (!area.w || !area.h) return { data: s.data, changed: null };
    const inArea = { x: area.x * n, y: area.y * n, w: area.w * n, h: area.h * n };
    putRows(s.data.data, w * n, rowsOf(picture.data, w * n, inArea), inArea);
    baseSamplesOver(s.data.data, w * n, layer, params, area, n);
    return { data: s.data, changed: area };
  }

  // The set's one-column characters (as the converter's, Cells.glyphsOf), each once, with their ink
  // (Best match) and mask (By shape) in the drawing's bitmap font when params have it (their chars are
  // then all its own: fontChars), else in the reference font; then extra's (a plugin solver's own, fitted to the font
  // too) not among them, own.
  #glyphsOf(params, extra = '') {
    const font = params.font && params.font === this.#fontId ? this.#font : null;
    const key = `${font ? this.#fontId : ''}|${params.chars}${extra ? `\u0000${extra}` : ''}`;
    let glyphs = this.#glyphs.get(key);
    if (!glyphs) {
      if (this.#glyphs.size >= 16) this.#glyphs.clear();
      const measure = font
        ? (char) => ({ char, ink: inkOf(font, slotOf(char, font)), mask: drawnMaskOf(font, slotOf(char, font), SAMPLES.w, SAMPLES.h) })
        : (char) => ({ char, ink: referenceInk(char), mask: referenceMask(char, SAMPLES.w, SAMPLES.h) });
      const glyph = (char, own) => ({ ...measure(char), ...(own && { own }) });
      const set = [...new Set(glyphsOf(params.chars))], more = extra ? glyphsOf(font ? fontChars(extra, font) : extra) : [];
      glyphs = [...set.map((char) => glyph(char, false)), ...[...new Set(more)].filter((char) => !set.includes(char)).map((char) => glyph(char, true))];
      this.#glyphs.set(key, glyphs);
    }
    return glyphs;
  }

  // The drawing's bitmap font, or null: Best match and By shape measure glyphs in it from the next render on.
  useFont(font) {
    if (font === this.#font) return;
    this.#font = font;
    this.#fontId = font && fontKey(font);
    // Cells matched before the render that brings the font (an edit between the change and it) were measured in the
    // one before, under params that already name this one: resolved again.
    this.#matchers = new WeakMap();
    this.#resolved = this.#painted = null;
  }

  // A Number palette chosen from outside (one for a whole animation), until it's null: cells then use it, and
  // a composite doesn't pick one from what it shows. The output's snap waits for the next composite.
  usePalette(palette) {
    this.#chosen = palette;
    if (palette) this.palette = palette;
    this.#effective = new Map();
  }

  // The Number palette from what's counted (countCanvas); true when it changed.
  #recount(params) {
    const next = getPaletteColors(params, new Canvas(this.countCanvas(params)));
    const key = (palette) => palette?.map((p) => p.hex).join();
    if (key(next) === key(this.palette)) return false;
    this.palette = next;
    this.#effective = new Map(); // displayed colors snap to the palette
    return true;
  }

  // What the Number palette is picked from: the output as composited (before it's quantized) while it's all there is,
  // else the pipeline's own picture (the base hidden or not) with everyLayer over it in order, hidden layers too, each
  // drawn as it would show: so an eye never changes the palette. At grid resolution.
  countCanvas(params) {
    if (!this.everyLayer.length || !this.outputCanvas) return this.outputCanvas;
    const { width: w, height: h } = this.outputCanvas, area = { x: 0, y: 0, w, h };
    if (this.#count?.width !== w || this.#count.height !== h) this.#count = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = ctx2d(this.#count);
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(this.#pictureCanvas, 0, 0, w, h, 0, 0, w, h);
    this.everyLayer.forEach(({ layer, paint, cells }, at) => {
      if (paint?.hasPaint) this.#drawLayerArea(ctx, paint, params, area);
      if (cells?.size) layCells(ctx, cells, params);
      if (!layer?.hasPaint) return;
      if (layer === this.#base) this.#drawBase(ctx, layer, params, area);
      else {
        layer.sync?.();
        layOver(ctx, this.#upperGrid(layer, params).data, area);
      }
      if (!at) this.#seenPins(ctx, layer); // the base, with any shapes over it
    });
    return this.#count;
  }

  // The base's pinned characters as countCanvas counts them, once the base (layer, any shapes over it) is laid on ctx:
  // a pin holds its background in its top pixel and its ink in the bottom one, and where one of them doesn't show (a
  // space's ink, a █'s background: showsOnly) the cell counts the one that does in both. Not where a shape reaches.
  #seenPins(ctx, layer) {
    const { pins } = this.baseRecords;
    if (!pins.size) return;
    const { width: w, height: h } = ctx.canvas;
    let image = null;
    for (const [key, char] of pins) {
      const only = showsOnly(char);
      if (!only) continue;
      const { col, row } = parseKey(key);
      if (col >= w || 2 * row + 1 >= h || layer.charAt?.(col, row) !== undefined) continue;
      image ??= ctx.getImageData(0, 0, w, h);
      const top = (2 * row * w + col) * 4, bottom = top + w * 4, [from, to] = only === 'bg' ? [top, bottom] : [bottom, top];
      image.data.copyWithin(to, from, from + 4);
    }
    if (image) ctx.putImageData(image, 0, 0);
  }

  // The base layer at grid resolution, the way the pipeline draws the picture: every pixel through
  // the color transforms or, with CGA/VGA, through the shader's adjustments and snap
  // (adjustedPixels: a moved block of the picture is snapped as the picture is), then each grid
  // pixel's block averaged as Canvas.drawManual averages, or with Low smoothing its nearest pixel as
  // the pipeline's drawImage picks it. A pixel that's partly see-through (soft paint merged down)
  // isn't snapped: it's blended over the picture and the output's palette snap takes it, as paint.
  // stored: with the color adjustments neutral (baseParams), the colors the base stands for; a
  // block of one color is that color (an exact pixel stays exact), one that isn't (a moved block of
  // the picture) is snapped, then averaged, as the picture's own stored colors are (#source).
  // Cached: a stroke recomposites on every move, and the base doesn't change under it; when it does
  // (an erase, a move), only the grid pixels over what changed are worked out again.
  #baseGrid(layer, params, stored = false) {
    const result = this.#gridOf(layer, params, stored ? this.#baseStored : this.#baseDrawn, stored);
    if (stored) this.#baseStored = result;
    else this.#baseDrawn = result;
    return result;
  }

  // An upper vector layer's shapes at grid resolution, drawn as the base layer's own pixels are (#baseGrid), alpha where
  // nothing's drawn: what composeUpper and shownCanvas lay over the cells under them. Kept per layer, caught up where
  // its shapes changed.
  #upperGrid(layer, params) {
    const result = this.#gridOf(layer, params, this.#upperGrids.get(layer), false);
    this.#upperGrids.set(layer, result);
    return result;
  }

  // #baseGrid's work for any layer, from what was kept of it last time (cached): { layer, key, data, version }.
  #gridOf(layer, params, cached, stored) {
    const w = this.outputCanvas.width, h = this.outputCanvas.height, k = layer.scale;
    const palette = (params.quantize === 'cga' || params.quantize === 'vga') && !snapsLate(params) && this.palette?.length ? this.palette : null;
    // The key again only for other params, size or palette: baseStoredAt asks a million times for a fill's looks.
    const asked = cached?.asked, key = asked?.params === params && asked.w === w && asked.h === h && asked.palette === palette ? cached.key
      : [w, h, params.smoothing, palette && params.quantize, ...COLOR_KEYS.map(key => params[key])].join();
    const same = cached?.layer === layer && cached.key === key;
    if (same && cached.version === layer.version) {
      cached.asked = { params, w, h, palette };
      return cached;
    }

    // With Low smoothing the grid is the browser's nearest-pixel scaling of the whole layer, which a
    // part of it doesn't reproduce exactly: that's worked out whole.
    const changed = same && params.smoothing !== 'low' && layer.changedSince(cached.version);
    const area = changed ? gridRectOf(changed, k, w, h) : { x: 0, y: 0, w, h };
    const result = changed ? cached : { layer, key, data: new ImageData(w, h) };
    if (area.w && area.h) putRows(result.data.data, w, baseGridPart(layer, params, palette, area, stored).data, area);
    result.version = layer.version;
    result.asked = { params, w, h, palette };
    return result;
  }

  // With Dither on, the picture under the paint (#baseData) dithered to the palette and shown in the
  // area, the paint drawn over it again (it snaps plainly: paint keeps its own color). Worked out
  // again only when the picture or the palette changes, so a stroke of paint doesn't move the pattern
  // around it. True when Floyd–Steinberg's pattern was worked out again: it depends on everything
  // before a pixel, so a change to the picture (a base pixel erased or moved) can move it anywhere after,
  // and every cell needs its colors again (Bayer's pattern is by place: only the area's change).
  // While an edit is open (a stroke on the base, a shape dragged) Floyd–Steinberg's pattern holds still: a
  // change dithers its area alone, with no error coming in from outside it, and raw stays as it was, so the
  // edit's end works the grid out whole (commitEdit, holdsDither).
  #ditherUnder(ctx, params, area, painted, open) {
    if (!(params.dither > 0) || !this.palette?.length || resolves(params)) { // a resolver carries the error itself
      this.#dithered = null;
      return false;
    }
    const { width: w, height: h, data: raw } = this.#baseData;
    const key = [params.ditherStyle, params.dither, w, h].join();
    const d = this.#dithered;
    const fits = d?.palette === this.palette && d.key === key, floyd = params.ditherStyle !== 'bayer';
    if (open && floyd && fits && (d.held || !sameRows(d.raw, raw, w, area))) {
      const rows = rowsOf(raw, w, area);
      putRows(d.data.data, w, ditherPixels(rows, area.w, area.h, this.palette, { style: params.ditherStyle, strength: params.dither / 100 }), area);
      d.held = true;
      ctx.putImageData(d.data, 0, 0, area.x, area.y, area.w, area.h);
      if (painted) layOver(ctx, this.#paintData, area);
      return false;
    }
    const again = !fits || d.held || !sameRows(d.raw, raw, w, area);
    if (again) {
      const data = ditherPixels(raw, w, h, this.palette, { style: params.ditherStyle, strength: params.dither / 100 });
      this.#dithered = { palette: this.palette, key, raw: raw.slice(), data: new ImageData(data, w, h) };
    }
    const moved = again && !!d && params.ditherStyle !== 'bayer';
    const shown = moved ? { x: 0, y: 0, w, h } : area;
    ctx.putImageData(this.#dithered.data, 0, 0, shown.x, shown.y, shown.w, shown.h);
    if (painted) layOver(ctx, this.#paintData, shown);
    return moved;
  }

  #drawBase(ctx, layer, params, area) {
    layOver(ctx, this.#baseGrid(layer, params).data, area);
  }

  // The base layer's own color at grid pixel (x, y) as stored (before adjustments; see #baseGrid),
  // with its alpha (0..1), or null where it has none.
  baseStoredAt(x, y) {
    const layer = this.#base;
    if (!layer?.hasPaint || !this.outputCanvas || !this.#baseParams) return null;
    const { data } = this.#baseGrid(layer, this.#baseParams, true);
    if (x < 0 || y < 0 || x >= data.width || y >= data.height) return null;
    const o = (y * data.width + x) * 4, p = data.data;
    return p[o + 3] ? { r: p[o], g: p[o + 1], b: p[o + 2], a: p[o + 3] / 255 } : null;
  }

  // An upper vector layer's color at grid pixel (x, y) as stored (before adjustments), as baseStoredAt reads the base's,
  // with its alpha (0..1), or null where it draws nothing (or it isn't one of the upper layers). No layer (a vector layer
  // with no shape yet has none) draws nothing: asked first, as an upper cells layer has no layer either and would match it.
  upperStoredAt(layer, x, y) {
    const u = layer && this.upper.find((each) => each.layer === layer);
    if (!u || !layer.drawsShapes || !this.outputCanvas) return null;
    layer.sync();
    const result = this.#gridOf(layer, u.params, this.#upperStored.get(layer), true);
    this.#upperStored.set(layer, result);
    const { data } = result;
    if (x < 0 || y < 0 || x >= data.width || y >= data.height) return null;
    const o = (y * data.width + x) * 4, p = data.data;
    return p[o + 3] ? { r: p[o], g: p[o + 1], b: p[o + 2], a: p[o + 3] / 255 } : null;
  }

  // Draw a layer at grid resolution (a grid pixel at a time) with the color transforms applied;
  // returns the transformed pixels. area: only those grid pixels (the rest of #paintData stays).
  #drawLayer(ctx, layer, params, area = null) {
    const pixels = this.#drawLayerArea(ctx, layer, params, area ?? { x: 0, y: 0, w: this.outputCanvas.width, h: this.outputCanvas.height });
    if (!area) return pixels;
    putRows(this.#paintData.data, this.outputCanvas.width, pixels.data, area);
    return this.#paintData;
  }

  // #drawLayer's drawing of area alone: the transformed pixels of that rect (#paintPart), laid over ctx.
  #drawLayerArea(ctx, layer, params, area) {
    const pixels = this.#paintPart(layer, params, area);
    layOver(ctx, pixels, area, area.x, area.y);
    return pixels;
  }

  // A layer's pixels over area at grid resolution, each grid pixel the average of its block (PaintLayer.average: what a
  // grid pixel of paint is, so paint finer than the grid shows as a vector layer's shapes do), with the color transforms
  // applied: an ImageData of the rect.
  #paintPart(layer, params, area) {
    const pixels = new ImageData(area.w, area.h);
    baseSamplesOver(pixels.data, area.w, layer, params, area, 1, true); // the grid's part (a layer can reach past it), transformed, averaged
    return pixels;
  }

  // Rebuild only the cells under the given grid pixels from the (already composited) output canvas.
  // baseCells (the last full render) supplies a cell's character in random mode.
  updateCells(...args) {
    return inRun(() => this.#updateCells(...args));
  }
  #updateCells(cells, pixels, params, editCells, baseCells) {
    this.#lowerEdits = editCells;
    this.#lowerStyle = params.renderStyle;
    this.#lowerParams = params;
    if (!this.outputCanvas || !pixels.length) return cells;
    const next = cells.slice();
    const { cols, chars: charset, charMode, renderStyle } = params;
    const done = new Uint8Array(next.length); // a byte a cell, not a Set: a fill comes here with half a million
    const resolved = this.#resolvedFor(params), rebuilt = { x0: Infinity, x1: -1, r0: Infinity, r1: -1 }; // the cells' bounds, for #showResolved and the looks
    const anyEdits = editCells.size > 0; // none: no key to make a cell
    const pixelAt = !resolved && this.#outputPixels(pixels); // the resolved cells don't read the output

    for (const { x, y } of pixels) {
      const { col, row } = cellOfPixel(x, y);
      const i = cellIndex(col, row, cols);
      if (done[i] || !next[i]) continue;
      done[i] = 1;
      if (col < rebuilt.x0) rebuilt.x0 = col;
      if (col > rebuilt.x1) rebuilt.x1 = col;
      if (row < rebuilt.r0) rebuilt.r0 = row;
      if (row > rebuilt.r1) rebuilt.r1 = row;

      const entry = anyEdits && shownEntry(editCells.get(cellKey(col, row)), renderStyle);
      if (entry) {
        next[i] = this.#composeOne(col, row, params, entry, baseCells);
        continue;
      }
      const painted = this.#paintedPin(col, row, params);
      if (painted) {
        next[i] = painted;
        continue;
      }

      if (resolved) { // a pin as cellsFromOutput builds it, held paint in its own colors
        if (this.pinAt(col, row) === undefined) {
          next[i] = this.#shown(resolved.cells[i], col, row, params);
          continue;
        }
        const held = (y) => this.#held(col, y, cols), half = (y) => held(y) ?? this.#pictureAt(col, y);
        next[i] = this.#onBase(col, row, buildCell(half(2 * row), half(2 * row + 1), resolved.cells[i].char, renderStyle, colorOf, held(2 * row) || held(2 * row + 1) ? null : this.palette), params, [half(2 * row), half(2 * row + 1)]);
        continue;
      }

      let top = pixelAt(col, 2 * row);
      if (!top) continue; // output canvas from an older grid size
      let bottom = pixelAt(col, 2 * row + 1) || top, inks = null; // the palette Color ASCII's ink snaps to: none for held paint
      // Quantize only the touched pixels instead of the entire canvas (held paint keeps its colors)
      if (this.palette) {
        const heldTop = this.#held(col, 2 * row, cols), heldBottom = this.#held(col, 2 * row + 1, cols);
        top = heldTop ?? nearestColor(top, this.palette);
        bottom = heldBottom ?? nearestColor(bottom, this.palette);
        if (!heldTop && !heldBottom) inks = this.palette;
      }

      // Random mode keeps the cell's rendered character
      const char = keepsSeed(charMode) ? (baseCells[i] ?? next[i]).char : weightedChar(top, bottom, charset, charMode);
      next[i] = this.#onBase(col, row, buildCell(top, bottom, char, renderStyle, colorOf, inks), params, [top, bottom]);
    }
    if (rebuilt.x1 >= 0) {
      const area = { x: rebuilt.x0, y: 2 * rebuilt.r0, w: rebuilt.x1 - rebuilt.x0 + 1, h: 2 * (rebuilt.r1 - rebuilt.r0 + 1) };
      if (this.#showsResolved(params)) this.#showResolved(ctx2d(this.outputCanvas), params, area);
      this.#looksDirty(area); // a pin can change with its pixels as they were (another character written in the same colors)
    }
    return next;
  }

  // The output's pixels under the cells of these grid pixels, read once as one rect (an edit's
  // area, not the whole grid): (x, y) -> { r, g, b, a }, or undefined off the output.
  #outputPixels(pixels) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const { x, y } of pixels) {
      const row = Math.floor(y / 2);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, 2 * row); y1 = Math.max(y1, 2 * row + 1);
    }
    return this.#outputReader(x0, y0, x1, y1);
  }

  // The output canvas's pixels in a rect (grid pixels, inclusive), read once: pixelAt(x, y) ({ r, g, b, a }, or undefined
  // outside the rect or the grid).
  #outputReader(x0, y0, x1, y1) {
    const { width, height } = this.outputCanvas;
    x0 = Math.max(0, x0); y0 = Math.max(0, y0);
    x1 = Math.min(width - 1, x1); y1 = Math.min(height - 1, y1);
    if (x0 > x1 || y0 > y1) return () => undefined;
    const w = x1 - x0 + 1, { data } = ctx2d(this.outputCanvas).getImageData(x0, y0, w, y1 - y0 + 1);
    return (x, y) => {
      if (x < x0 || x > x1 || y < y0 || y > y1) return undefined;
      const o = ((y - y0) * w + (x - x0)) * 4;
      return { r: data[o], g: data[o + 1], b: data[o + 2], a: data[o + 3] / 255 };
    };
  }

  // A grid pixel the held stroke painted: its color before the palette snap; else null.
  #held(x, y, cols) {
    if (!this.#heldData || !this.paintAt(x, y) || !this.#heldPaint?.strokeCovers(x, y)) return null; // paint from before snaps
    const o = (y * cols + x) * 4, d = this.#heldData;
    return { r: d[o], g: d[o + 1], b: d[o + 2], a: 1 };
  }

  // Generated cells with the base's pins (and the art layers' characters) and every in-grid edit cell composed in.
  composeAll(...args) {
    return inRun(() => this.#composeAll(...args));
  }
  #composeAll(baseCells, editCells, params) {
    this.#lowerEdits = editCells;
    this.#lowerStyle = params.renderStyle;
    this.#lowerParams = params;
    this.#looksDirty(null);
    const cells = baseCells.slice();
    const rows = charRowsOf(params.rows), pins = this.hideBase ? EMPTY_BASE.pins : this.baseRecords.pins;
    for (const key of this.shapes?.hasArt ? new Set([...pins.keys(), ...this.shapes.artCells()]) : pins.keys()) {
      const { col, row } = parseKey(key);
      if (col < params.cols && row < rows) cells[cellIndex(col, row, params.cols)] = this.#paintedPin(col, row, params) ?? this.#onBase(col, row, cells[cellIndex(col, row, params.cols)], params);
    }
    for (const [key, own] of editCells) {
      const { col, row } = parseKey(key), entry = shownEntry(own, params.renderStyle);
      if (entry && col < params.cols && row < rows) cells[cellIndex(col, row, params.cols)] = this.#composeOne(col, row, params, entry, baseCells);
    }
    return cells;
  }

  // The upper layers laid over the lower group's cells (lower, composeAll's or updateCells'): a new array sharing every
  // cell it doesn't change. indexes: only those cells, the rest kept from composed (the cells as last composed, the same
  // grid), or every cell with null. Per cell, bottom to top, { cell, exact }: exact is a character that's someone's own
  // (the lower cells layer's entry, the base's pin or an art layer's; a shape reaching over them gives it up):
  // - a vector layer where a shape reaches: each half is the cell's half color with the layer's pixels over it (its
  //   shapes drawn as the base's own pixels are, #upperGrid), converted by its settings (#upperChar: snapped with
  //   Random's or a weighted character, or Best match's or By shape's cell, By shape's from samples inside the cell),
  //   or the art layer's character over the halves snapped where one shows. Its own Dither: Ordered nudges each half it
  //   covers by its place (a cell by its own under Best match and By shape), and Floyd–Steinberg (#ditherLayer) carries
  //   error between the pixels it covers (between the samples of the cells it reaches under Best match and By shape);
  // - a cells layer's entry composes over the cell as the lower group's do (#composeOne), and its paint covers an exact
  //   character (coverCell) or, over converted pixels, is mixed into the halves and converted with its settings. Paint
  //   isn't dithered.
  // Only a Floyd–Steinberg layer carries anything between cells, so otherwise a cell costs only its own layers. Such a
  // layer holds still through an edit: the cells at indexes are worked out with no error coming in, the rest stay, and
  // they're owed (this.owed) till settleOwed works it out again over every cell it reaches (#settled), as its pattern
  // after a change can move anywhere after it: a whole walk at the end of every shape moved or brush dab took 200 ms
  // under By shape at 300 x 200. A walk over every cell (indexes null) settles them all.
  composeUpper(...args) {
    return inRun(() => drain(this.#composeUpper(...args)), 'upper'); // one run: a plugin solver's first walk under the hang mark throughout
  }
  // Whether the base's By shape owes its Floyd–Steinberg settling (#resolveShapes: held).
  get baseOwed() {
    return !!this.#resolved?.held;
  }
  // The base's settling, its whole grid walked again with the error carried, a line at a time, for the store to lay in its
  // own time: step(ms) works for about ms and gives undefined while there's more, the indexes of the cells that came out
  // otherwise once done (the grid's cells now, no longer stale), or null when it isn't what's owed any more (the grid
  // resolved whole, held again or settled since). Nothing owed: null. Otherwise than held or than before the hold: a first edit on a base
  // with no paint composites whole, and every cell is held then while only the edit's are rebuilt (updateCells).
  settleBase() {
    const r = this.#resolved;
    if (!r?.held) return null;
    const held = r.held, { data, w, lines, matcher, opts, before } = held, cells = new Array(r.cells.length), band = { from: 0, to: 0, carry: null };
    return {
      step: (ms) => {
        if (this.#resolved !== r || r.held !== held) return null;
        const until = performance.now() + ms;
        while (band.to < lines) {
          [band.from, band.to] = [band.to, band.to + 1];
          resolveShapes(data, w, lines, matcher, { ...opts, cells, band });
          if (band.to < lines && performance.now() >= until) return undefined;
        }
        const was = r.cells, changed = [];
        const same = (a, b) => a.hex === b.hex && a.c === b.c;
        for (let i = 0; i < cells.length; i++) {
          const c = cells[i], differs = (o) => c.char !== o.char || !same(c.fg, o.fg) || !same(c.bg, o.bg);
          if (differs(was[i]) || differs(before[i])) changed.push(i);
        }
        Object.assign(r, { cells, stale: false, gpu: false, held: null }); // the same grid: the cells under paint (#painted) are its still, as no error comes into them
        return changed;
      },
    };
  }
  // The owed cells settled, a slice of the walk at a time, for the store to lay in its own time: step(ms) works for about
  // ms and gives undefined while there's more, the cells (composeUpper's, this.settled their rows) once done, or null
  // when another walk came between; cancel() gives it up. Either way what it owed is put back, unless a walk over every
  // cell came since. Nothing owed: null.
  settleOwed(lower, palette, composed) {
    if (!this.owed.size) return null;
    const indexes = [...this.owed], walk = this.#composeUpper(lower, indexes, palette, composed, { settle: true });
    this.owed.clear();
    let begun = 0;
    const stale = () => {
      if (this.#wholeAt < begun) for (const i of indexes) this.owed.add(i);
      return null;
    };
    return {
      cancel: stale,
      step: (ms) => inRun(() => {
        if (begun && begun !== this.#composes) return stale();
        const until = performance.now() + ms;
        for (;;) {
          const { done, value } = walk.next();
          begun ||= this.#composes;
          if (done) return value;
          if (performance.now() >= until) return undefined;
        }
      }, 'upper'),
    };
  }
  *#composeUpper(lower, indexes, palette, composed = null, { open = false, settle = false } = {}) {
    const run = ++this.#composes;
    const out = (indexes && composed?.length === lower.length ? composed : lower).slice();
    const cols = this.upper[0]?.params.cols ?? 1;
    const reads = this.#upperReads();
    const settles = this.upper.map((u, at) => u.kind === 'vector' && !!reads[at] && this.#layerFloyd(u.params));
    // Every cell: only those some upper layer touches, as the rest come out as they went in.
    // Every cell as far from one asked for as an upper vector layer's solver reads (#readsPast) may change with it.
    const past = this.#readsPast(reads), grown = indexes && past ? this.#withinReach(indexes, past, cols, lower.length) : indexes;
    let visited = grown ?? this.#touched(reads, cols, lower.length);
    if (settles.includes(true)) {
      if (!indexes) [this.#wholeAt, visited] = [run, Int32Array.from(visited).sort()];
      else if (settle) visited = this.#settled(grown, settles, lower.length);
      else {
        visited = Int32Array.from(visited).sort();
        if (!open) for (const i of visited) this.owed.add(i);
      }
    }
    if (!indexes) this.owed.clear();
    this.settled = (settle && visited !== indexes) || grown !== indexes ? visited : null;
    const n = visited.length;
    // The visited cells' box: the lower group's pixels under it are read once for the walk (#pixelsUnder), and it's
    // what the shown canvas catches up on after (#shownDirty).
    let px0 = Infinity, px1 = -Infinity, pr0 = Infinity, pr1 = -Infinity;
    for (let k = 0; k < n; k++) {
      const i = visited[k], col = i % cols, row = (i - col) / cols;
      if (col < px0) px0 = col;
      if (col > px1) px1 = col;
      if (row < pr0) pr0 = row;
      if (row > pr1) pr1 = row;
    }
    // In ANSI, under a character of someone's own (a pin, the lower cells layer's) the pixels are the character as the
    // Preview shows it, its look (R11), not the two stored under it: a pinned █ is its color in both halves, not its
    // background over its foreground, which a soft shape's edge mixed into by turns, a stripe a row (docs/model.md R7).
    // Not in the ASCII styles, whose looks are ink on black: there a character of the lower cells layer's own is the two
    // colors Merge down will write for it (mergedColor), with the layer's paint over them, as the base's pixels will be.
    // Under a converted character it's the picture, with the lower group's paint over it, as the lower group's own paint
    // converts over (#shown), so a layer's paint converts the same in the group and above it: not the output, which holds
    // the palette's snap of the two (a faint stroke over a soft one below came out a palette color off), or where it
    // shows Best match's or By shape's cells (#showResolved), each as it looks, a shade one color in both halves.
    const read = n ? this.#outputReader(px0 - past, 2 * (pr0 - past), px1 + past, 2 * (pr1 + past) + 1) : null, ansi = this.#lowerStyle === 'ansi'; // with what #solveUpper reads beside them
    const picture = this.#lowerParams && this.#underData(this.#lowerParams);
    const unconverted = !picture ? read : (x, y) => {
      if (y >= picture.height) return read(x, y);
      const o = (y * picture.width + x) * 4, p = { r: picture.data[o], g: picture.data[o + 1], b: picture.data[o + 2] }, paint = this.#noPaint ? null : this.paintAt(x, y);
      return paint ? mix(p, paint, paint.a) : p;
    };
    this.#lowerPx = read && !ansi ? (x, y) => { // the lower cells layer's own characters as Merge down will write them
      const entry = this.#lowerOwn(x, y >> 1), own = entry && mergedColor(entry, y & 1, this.#lowerStyle, this.#pinShowsBg(x, y >> 1));
      if (!own) return unconverted(x, y);
      const p = hex2rgb(own), paint = this.#noPaint ? null : this.paintAt(x, y);
      return paint ? mix(p, paint, paint.a) : p;
    } : read && ((x, y) => {
      const row = y >> 1, cell = lower[row * cols + x];
      return cell && this.#exactUnder(x, row) ? halfColors(cell)[y & 1] : unconverted(x, y);
    });
    this.#solveUpper(lower, visited, reads, cols, palette);
    if (settles.includes(true)) yield* this.#composeSettling(out, lower, visited, palette, reads, settles, cols);
    else {
      for (let k = 0; k < n; k++) {
        const i = visited[k], col = i % cols, row = (i - col) / cols;
        if (lower[i]) out[i] = this.#upperCell(lower[i], col, row, palette, reads);
      }
    }
    this.#shownDirty(indexes ? { x: px0, y: 2 * pr0, w: n ? px1 - px0 + 1 : 0, h: n ? 2 * (pr1 - pr0 + 1) : 0 } : null);
    return out;
  }

  // How far past its own cell an upper layer's plugin solver reads, the furthest of them: its reach, twice that with a
  // pass 2 (#solveUpper), or 0.
  #readsPast(reads) {
    let past = 0;
    for (let at = 0; at < this.upper.length && this.#fontReady; at++) {
      const u = this.upper[at];
      if (!reads[at] || !resolves(u.params)) continue;
      const { matcher } = this.#matcherOf(u.params);
      if (matcher.kind === 'plugin') past = Math.max(past, matcher.def.reach * (matcher.def.refine ? 2 : 1));
    }
    return past;
  }

  // How far beside what it draws an upper layer's plugin solver may draw a line (its reach), or 0: u read as read
  // (#upperReads').
  #besideReach(u, read) {
    if (!read || !resolves(u.params) || !this.#fontReady) return 0;
    const { matcher } = this.#matcherOf(u.params);
    return matcher.kind === 'plugin' ? matcher.def.reach : 0;
  }

  // Whether the upper layer u (read as read) draws in the cell at col, row: a vector layer's shapes converted there, a
  // cells layer's paint where it has no character of its own.
  #drawsIn(u, read, col, row) {
    if (u.kind === 'vector') return u.layer.charAt(col, row) === null;
    const width = this.outputCanvas.width, o = (2 * row * width + col) * 4;
    return !!(read[o + 3] || read[o + width * 4 + 3]) && !shownEntry(u.cells.get(cellKey(col, row)), u.params.renderStyle);
  }

  // docs/model.md R12: a line the upper layer at its place `at` traces beside what it draws, in a cell it doesn't draw in
  // (col, row): its solver's answer there (#solvedUpper) where it's one of the solver's own characters and the layer draws
  // within its reach. An edge on a cell's border is traced on its darker side, which for light paint on a dark picture is
  // the cell beside it. Else null, and the cell is what the layers under it made.
  // ponytail: a character of the solver's own that's in the layer's set too (Outlines' - in the Classic ramp) is taken
  // for a line where By shape picked it; tell them apart if that shows.
  #besideLine(u, at, col, row, reads) {
    const reach = this.#besideReach(u, reads[at]);
    if (!reach) return null;
    const solved = this.#solvedUpper.get(u.kind === 'cells' ? u.paint : u.layer);
    if (!solved || col < solved.x || col >= solved.x + solved.w || row < solved.y || row >= solved.y + solved.h) return null;
    const cell = solved.cells[(row - solved.y) * solved.w + col - solved.x];
    if (!cell || !this.#matcherOf(u.params).matcher.def?.chars?.includes(cell.char)) return null;
    const cols = u.params.cols, rows = charRowsOf(this.outputCanvas.height);
    for (let y = Math.max(0, row - reach); y <= Math.min(rows - 1, row + reach); y++) {
      for (let x = Math.max(0, col - reach); x <= Math.min(cols - 1, col + reach); x++) if (this.#drawsIn(u, reads[at], x, y)) return cell;
    }
    return null;
  }

  // indexes (into n cells, cols wide) and every cell up to past cells from one, in order: a cell's answer there can
  // change with what changed beside it, as the lower group's area grows (grownArea).
  #withinReach(indexes, past, cols, n) {
    const flags = new Uint8Array(n), lines = Math.ceil(n / cols);
    for (const i of indexes) {
      const col = i % cols, row = (i - col) / cols;
      for (let y = Math.max(0, row - past); y <= Math.min(lines - 1, row + past); y++) {
        for (let x = Math.max(0, col - past); x <= Math.min(cols - 1, col + past); x++) if (y * cols + x < n) flags[y * cols + x] = 1;
      }
    }
    const cells = [];
    for (let i = 0; i < n; i++) if (flags[i]) cells.push(i);
    return cells;
  }

  // docs/model.md R12: each upper layer on a plugin solver that reads past its own cell (reach, or a pass 2) solved whole
  // for the walk (#solvedUpper, which #upperChar's cells take theirs from), as the lower group's is: over the box of the
  // visited cells it converts (a vector layer's shapes, a cells layer's paint where it has no character of its own),
  // grown by what the solver reads (reach, twice that with a pass 2), each cell's samples made as #upperCell makes them
  // (#fillSamples: a cells layer's paint isn't nudged, as #paintOver's isn't), so a cell's answer is the one a whole walk
  // gives. A solver that throws stands the layer in with By shape (failSolver), and its cells are matched one at a time.
  // A vector layer's cell over an upper layer's character of its own is sampled over the character's look (in ASCII, its
  // merged colors), as #upperCell converts it (#lookUnder; docs/model.md R7).
  // ponytail: the box's every cell is sampled, so two shapes far apart on one layer sample the grid between them; solve
  // each reach's island apart if that shows in profiles.
  #solveUpper(lower, visited, reads, cols, palette) {
    this.#solvedUpper.clear();
    if (!this.#fontReady) return;
    const lines = Math.ceil(lower.length / cols), width = this.outputCanvas.width;
    for (let at = 0; at < this.upper.length; at++) {
      const u = this.upper[at], { params } = u;
      if (!reads[at] || !resolves(params)) continue;
      const m = this.#matcherOf(params), def = m.matcher.kind === 'plugin' ? m.matcher.def : null;
      if (!def || (!def.reach && !def.refine)) continue;
      const cells = u.kind === 'cells', bytes = cells ? reads[at] : reads[at].data, layer = cells ? u.paint : u.layer;
      const painted = (col, row) => bytes[((2 * row) * width + col) * 4 + 3] || bytes[((2 * row + 1) * width + col) * 4 + 3];
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const i of visited) {
        const col = i % cols, row = (i - col) / cols;
        if (!lower[i] || (cells ? !painted(col, row) || shownEntry(u.cells.get(cellKey(col, row)), params.renderStyle) : u.layer.charAt(col, row) !== null)) continue;
        x0 = Math.min(x0, col); x1 = Math.max(x1, col); y0 = Math.min(y0, row); y1 = Math.max(y1, row);
      }
      if (x0 > x1) continue;
      const grow = def.reach * (def.refine ? 2 : 1);
      [x0, y0, x1, y1] = [Math.max(0, x0 - grow), Math.max(0, y0 - grow), Math.min(cols - 1, x1 + grow), Math.min(lines - 1, y1 + grow)];
      const w = x1 - x0 + 1, h = y1 - y0 + 1, sw = w * SAMPLES.w, data = bytes, size = cells ? 0 : this.#bayerOf(params);
      if (!(this.#solveRaw?.length >= sw * h * SAMPLES.h * 4)) this.#solveRaw = new Float32Array(sw * h * SAMPLES.h * 4);
      const raw = this.#solveRaw, s = this.#cellSamples ??= new Float64Array(SAMPLES.w * SAMPLES.h * 3);
      for (let row = y0; row <= y1; row++) {
        for (let col = x0; col <= x1; col++) {
          const pixel = (k) => { const o = ((2 * row + k) * width + col) * 4; return data[o + 3] ? { r: data[o], g: data[o + 1], b: data[o + 2], a: data[o + 3] / 255 } : null; };
          const under = lower[row * cols + col], look = !cells && under && this.#lookUnder(under, col, row, palette, reads, at);
          const halves = look ? this.#laidOver(look.halves, col, row, reads, look.from, at) : this.#pixelsUnder(under ?? EMPTY_CELL, col, row, reads, at), [top, bottom] = halves.map((half, k) => { const p = pixel(k); return p ? mix(half, p, p.a) : half; });
          this.#fillSamples(s, halves, top, bottom, this.#samplesAt(layer, params, col, row), look ? null : this.#fineUnder(col, row, reads, at, [pixel(0), pixel(1)], params), size ? bayerNudge(col, row, size, 1) : 0);
          for (let j = 0; j < s.length; j += 3) {
            const sx = (j / 3) % SAMPLES.w, sy = (j / 3 - sx) / SAMPLES.w, o = (((row - y0) * SAMPLES.h + sy) * sw + (col - x0) * SAMPLES.w + sx) * 4;
            raw[o] = s[j]; raw[o + 1] = s[j + 1]; raw[o + 2] = s[j + 2]; raw[o + 3] = 255;
          }
        }
      }
      try {
        marks(m.plugin, run?.cell ?? 'upper');
        const { cells: solved, faults } = resolvePlugin(raw, w, h, m.matcher, { origin: { col: x0, line: y0 } });
        tally(m.matcher.ref, m.plugin.hash, faults);
        this.#solvedUpper.set(layer, { x: x0, y: y0, w, h, cells: solved });
      } catch (error) {
        if (!(error instanceof SolverError)) throw error;
        failSolver(error.ref, error.message, m.plugin.hash);
        m.matcher = shapeMatcher({ palette: this.palette, glyphs: this.#glyphsOf(params), solids: params.solids / 100, light: params.patternLight / 100, renderStyle: params.renderStyle });
      }
    }
  }

  // Each upper layer's pixels at grid resolution, read once for a walk over them (composeUpper, looksCanvas): a cells
  // layer's paint (bytes), a vector layer's shapes (an ImageData), or null for one with nothing to lay.
  #upperReads() {
    return this.upper.map((u) => {
      if (u.kind === 'cells') return u.paint?.hasPaint ? this.#upperPaint(u.paint, u.params) : null;
      if (!u.layer?.drawsShapes) return null;
      u.layer.sync();
      return this.#upperGrid(u.layer, u.params).data;
    });
  }

  // indexes (into n cells) and, for each Floyd–Steinberg layer (settles) that reaches any of them, every cell it reaches,
  // in order: again until no layer adds any, as a higher layer's cells can reach a lower one's.
  // ponytail: the whole layer again from its top once edits pause (35 ms for 300 x 200, 240 under By shape, sliced:
  // settleOwed); start at the first row the edit reached if the wait shows (docs/investigations/layer-stack-performance.md,
  // area 12).
  #settled(indexes, settles, n) {
    const flags = new Uint8Array(n);
    for (const i of indexes) if (i < n) flags[i] = 1;
    const waiting = new Set(settles.flatMap((settle, at) => (settle ? [at] : [])));
    for (let grew = true; grew;) {
      grew = false;
      for (const at of waiting) {
        const reached = this.upper[at].layer.reachedCells();
        if (!reached.some((i) => flags[i])) continue;
        for (const i of reached) if (i < n) flags[i] = 1;
        waiting.delete(at);
        grew = true;
      }
    }
    const cells = [];
    for (let i = 0; i < n; i++) if (flags[i]) cells.push(i);
    return cells;
  }

  // composeUpper's walk with a Floyd–Steinberg layer in it (settles): the layers between two such are laid cell by cell
  // as ever (#upperCell), and each such layer over every visited cell (in order) at once (#ditherLayer).
  *#composeSettling(out, lower, visited, palette, reads, settles, cols) {
    const n = visited.length, last = this.upper.length, exact = new Uint8Array(n), looks = new Array(n).fill(null);
    for (let k = 0; k < n; k++) {
      const i = visited[k], col = i % cols;
      exact[k] = this.#exactUnder(col, (i - col) / cols) ? 1 : 0;
    }
    let from = 0;
    for (let at = 0; at <= last; at++) {
      if (at < last && !settles[at]) continue;
      for (let k = 0; k < n; k++) {
        const i = visited[k], col = i % cols, row = (i - col) / cols;
        if (k && from !== at && row !== Math.floor(visited[k - 1] / cols)) yield; // a line at a time for settleOwed's slices, as #ditherLayer
        if (!lower[i]) continue;
        const cell = from ? out[i] : lower[i];
        if (from === at) out[i] = cell;
        else {
          out[i] = this.#upperCell(cell, col, row, palette, reads, from, at, exact[k] === 1, looks[k]);
          exact[k] = this.#exact ? 1 : 0;
          looks[k] = this.#look;
        }
      }
      if (at < last) yield* this.#ditherLayer(out, lower, visited, exact, looks, at, reads, palette, cols);
      from = at + 1;
    }
  }

  // The upper vector layer at `at` over the visited cells (in order) with its own Floyd–Steinberg (#layerFloyd): each half
  // its shapes cover is their color over the cell's half, with the error that came to it, snapped to the palette; its
  // error goes on to the pixels right of it and below as ditherPixels passes it, among the pixels the layer covers (one
  // it doesn't keeps the color under it and takes none). Under Best match and By shape each cell it reaches is matched
  // with the error that came to its samples (two halves, or By shape's SAMPLES) and passes on what it misses by to the
  // same samples of the cells right of it and below, as walkCells does for the lower group, among the cells it reaches.
  // Only visited ones: an open edit's area starts with no error coming in. An art layer's character takes its halves
  // snapped, as ever.
  // ponytail: an error buffer the size of the grid per such layer per compose (5 MB at the limit); keep two rows of it
  // if that shows.
  // A generator: it yields after each line, so settleOwed can slice it.
  *#ditherLayer(out, lower, visited, exact, looks, at, reads, palette, cols) {
    const u = this.upper[at], { params } = u, data = reads[at].data, width = this.outputCanvas.width, height = this.outputCanvas.height;
    const strength = params.dither / 100, n = visited.length, resolver = resolves(params);
    const err = resolver ? null : new Float32Array(width * height * 3);
    const snap = (c) => nearestColor(c, palette);
    const pass = (x, y, er, eg, eb, f) => {
      if (x < 0 || x >= width || y >= height) return;
      const q = (y * width + x) * 3;
      err[q] += er * f; err[q + 1] += eg * f; err[q + 2] += eb * f;
    };
    const carry = resolver ? this.#cellCarry(params, cols, Math.ceil(lower.length / cols), strength) : null;
    for (let k0 = 0, k1; k0 < n; k0 = k1) {
      const row = Math.floor(visited[k0] / cols), line = [];
      carry?.row(row);
      for (k1 = k0; k1 < n && Math.floor(visited[k1] / cols) === row; k1++) {
        const i = visited[k1], col = i - row * cols, char = lower[i] ? u.layer.charAt(col, row) : undefined;
        if (char === undefined) continue;
        const look = looks[k1]; // an upper layer's own character under it (R7, as #upperCell)
        const halves = resolver && char === null ? (look ? this.#laidOver(look.halves, col, row, reads, look.from, at) : this.#pixelsUnder(out[i], col, row, reads, at)) : halfColors(out[i]);
        const sides = halves.map((half, h) => {
          const o = ((2 * row + h) * width + col) * 4;
          return data[o + 3] ? mix(half, { r: data[o], g: data[o + 1], b: data[o + 2] }, data[o + 3] / 255) : null;
        });
        line.push({ k: k1, i, col, char, look, halves, sides });
      }
      for (let h = 0; h < 2 && !resolver; h++) {
        const y = 2 * row + h;
        for (const cell of line) {
          const c = cell.sides[h];
          if (cell.char !== null || !c) continue;
          const x = cell.col, q = (y * width + x) * 3;
          const r = byte(c.r + err[q]), g = byte(c.g + err[q + 1]), b = byte(c.b + err[q + 2]);
          const p = palette[paletteIndex(r, g, b, palette)];
          cell.sides[h] = p;
          const er = (r - p.r) * strength, eg = (g - p.g) * strength, eb = (b - p.b) * strength;
          pass(x + 1, y, er, eg, eb, 7 / 16); pass(x - 1, y + 1, er, eg, eb, 3 / 16); pass(x, y + 1, er, eg, eb, 5 / 16); pass(x + 1, y + 1, er, eg, eb, 1 / 16);
        }
      }
      for (const { k, i, col, char, look, halves, sides } of line) {
        const [top, bottom] = sides.map((side, h) => side ?? halves[h]);
        if (char !== null) out[i] = buildCell(snap(top), snap(bottom), char, params.renderStyle, colorOf, palette);
        else if (!resolver) out[i] = this.#upperChar(halves, top, bottom, col, row, params, u.layer, palette);
        else {
          const pixel = (h) => { const o = ((2 * row + h) * width + col) * 4; return data[o + 3] ? { r: data[o], g: data[o + 1], b: data[o + 2], a: data[o + 3] / 255 } : null; };
          const cell = carry.cell(col);
          out[i] = this.#upperChar(halves, top, bottom, col, row, params, u.layer, palette, 0, () => (look ? null : this.#fineUnder(col, row, reads, at, [pixel(0), pixel(1)], params)), cell);
          carry.pass(col, cell);
        }
        exact[k] = char !== null ? 1 : 0;
        looks[k] = char !== null && params.renderStyle === 'ansi' ? { halves: halfColors(out[i]), from: at + 1 } : null;
      }
      yield;
    }
  }

  // Floyd–Steinberg's error between the cells of a line and the next under Best match (two samples a cell, its halves) or
  // By shape (SAMPLES), for #ditherLayer: row(r) moves to line r (the next line's error kept when it follows the last,
  // none otherwise), cell(col) is the error come to col's samples (3 a sample, row-major), which #upperChar turns into
  // what each misses by, and pass(col, missed) hands that x strength to the same samples of the cells right (7/16),
  // below-left (3/16), below (5/16) and below-right (1/16), as walkCells does.
  #cellCarry(params, cols, lines, strength) {
    const [sw, sh] = params.charMode === 'shape' ? [SAMPLES.w, SAMPLES.h] : [1, 2], size = sw * sh * 3, width = cols * sw * 3;
    let now = new Float64Array(width * sh), next = new Float64Array(width * sh), line = -2;
    const cell = new Float64Array(size);
    const add = (into, col, y, x, k, e) => { into[y * width + col * sw * 3 + x * 3 + k] += e; };
    return {
      row(r) {
        if (r === line + 1) [now, next] = [next, now];
        else now.fill(0);
        next.fill(0);
        line = r;
      },
      cell(col) {
        for (let y = 0, j = 0; y < sh; y++) for (let x = 0; x < sw; x++, j += 3) for (let k = 0; k < 3; k++) cell[j + k] = now[y * width + col * sw * 3 + x * 3 + k];
        return cell;
      },
      pass(col, missed) {
        const right = col + 1 < cols, left = col > 0, below = line + 1 < lines;
        for (let y = 0, j = 0; y < sh; y++) {
          for (let x = 0; x < sw; x++, j += 3) {
            for (let k = 0; k < 3; k++) {
              const e = missed[j + k] * strength;
              if (right) add(now, col + 1, y, x, k, e * (7 / 16));
              if (!below) continue;
              if (left) add(next, col - 1, y, x, k, e * (3 / 16));
              add(next, col, y, x, k, e * (5 / 16));
              if (right) add(next, col + 1, y, x, k, e * (1 / 16));
            }
          }
        }
      },
    };
  }

  // Whether an upper layer's Floyd–Steinberg holds still through an edit (composeUpper): the stroke's end lays the cells
  // it reached over again (commitEdit), and the rest settle once edits pause (settleOwed).
  get upperHoldsDither() {
    return this.upper.some((u) => u.kind === 'vector' && u.layer?.drawsShapes && this.#layerFloyd(u.params));
  }

  // Whether an upper layer's own Dither is Floyd–Steinberg (#ditherLayer): under Best match and By shape too, whose
  // cells carry the error there as the lower group's resolver does (holdsDither leaves those to it). Not a plugin
  // solver's, whose cell says nothing to carry (docs/model.md R12).
  #layerFloyd(params) {
    return params.dither > 0 && params.ditherStyle !== 'bayer' && !!this.palette?.length && !params.solver;
  }

  // A layer's own Ordered dither (Bayer): its nudge's size (bayerNudge's spread x strength), or 0 with none or no palette.
  #bayerOf(params) {
    return params.dither > 0 && params.ditherStyle === 'bayer' && this.palette?.length ? nudgeSpread(this.palette) * params.dither / 100 : 0;
  }

  // The cells (indexes into n cells, cols wide) some upper layer touches: a cells layer's entries and the cells its paint
  // has a pixel in (reads: its pixels at grid resolution), a vector layer's cells its shapes reach. A whole-grid compose
  // visits only these: a layer with a sticker of paint costs its sticker, not the grid.
  #touched(reads, cols, n) {
    const flags = new Uint8Array(n), width = this.outputCanvas.width, height = this.outputCanvas.height;
    const rows = charRowsOf(height);
    const beside = []; // the layers that may draw a line beside what they draw (#besideLine), and how far
    for (let at = 0; at < this.upper.length; at++) {
      const u = this.upper[at], read = reads[at], reach = this.#besideReach(u, read);
      if (reach) beside.push({ u, read, reach });
      if (u.kind === 'vector') {
        if (read) for (const i of u.layer.reachedCells()) if (i < n) flags[i] = 1;
        continue;
      }
      for (const key of u.cells.keys()) {
        const { col, row } = parseKey(key);
        if (col < cols && row < rows) flags[row * cols + col] = 1;
      }
      if (!read) continue;
      for (let y = 0, o = 3; y < height; y++) {
        const start = (y >> 1) * cols;
        for (let x = 0; x < width; x++, o += 4) if (read[o]) flags[start + x] = 1;
      }
    }
    for (const { u, read, reach } of beside) {
      for (let i = 0; i < n; i++) {
        const col = i % cols, row = (i - col) / cols;
        if (!this.#drawsIn(u, read, col, row)) continue;
        for (let y = Math.max(0, row - reach); y <= Math.min(rows - 1, row + reach); y++) {
          for (let x = Math.max(0, col - reach); x <= Math.min(cols - 1, col + reach); x++) if (y * cols + x < n) flags[y * cols + x] = 1;
        }
      }
    }
    const cells = [];
    for (let i = 0; i < n; i++) if (flags[i]) cells.push(i);
    return cells;
  }

  // The shown canvas (shownCanvas) has this grid rect to catch up on too, or all of it (null): a compose changed it.
  #shownDirty(rect) {
    this.#looksDirty(rect);
    const s = this.#shownOver;
    if (!s) return;
    if (!rect) this.#shownOver = null; // a whole compose: a new copy next time
    else s.dirty = union(s.dirty, rect);
  }

  // The looks (looksCanvas) have this grid rect to work out again, or all of them (null): its cells were made again.
  #looksDirty(rect) {
    if (!rect) this.#looks = null;
    else if (this.#looks) this.#looks.dirty = union(this.#looks.dirty, rect);
  }

  // An upper cells layer's paint at grid resolution through the color transforms, as #drawLayer draws the lower group's:
  // RGBA bytes the output's size. Kept per paint layer while the grid and color settings stay the same, caught up only
  // over what the layer changed since (changedSince), as #gridOf is.
  #upperPaint(paint, params) {
    const w = this.outputCanvas.width, h = this.outputCanvas.height;
    const key = [w, h, ...COLOR_KEYS.map((name) => params[name])].join();
    let kept = this.#upperPaints.get(paint);
    const same = kept?.key === key;
    if (same && kept.version === paint.version) return kept.data;
    const changed = same && paint.changedSince(kept.version);
    const area = changed ? gridRectOf(changed, paint.scale, w, h) : { x: 0, y: 0, w, h };
    if (!same) kept = { key, data: new Uint8ClampedArray(w * h * 4) };
    if (area.w && area.h) putRows(kept.data, w, this.#paintPart(paint, params, area).data, area);
    kept.version = paint.version;
    this.#upperPaints.set(paint, kept);
    return kept.data;
  }

  // The look of an upper layer's character of its own at col, row under the upper layer at `at` ({ halves, from }, as
  // #upperCell's #look), or null where there's none: the cell laid through the layers below by #upperCell, only where one
  // of them has a character there.
  #lookUnder(cell, col, row, palette, reads, at) {
    const key = cellKey(col, row);
    const own = (u) => (u.kind === 'cells' ? !!tintedEntry(u.cells.get(key), u.params.renderStyle) : typeof u.layer.charAt(col, row) === 'string');
    let any = false;
    for (let k = 0; k < at && !any; k++) any = own(this.upper[k]);
    if (!any) return null;
    this.#upperCell(cell, col, row, palette, reads, 0, at);
    return this.#look;
  }

  // Whether the cell at col, row holds a character the upper layers' paint tints rather than converts over: the lower
  // cells layer's entry (tintedEntry: shown, and not one Merge down froze, which is paint to the layers above) or the
  // base's pin.
  #exactUnder(col, row) {
    return !!this.#lowerOwn(col, row) || this.pinAt(col, row) !== undefined;
  }

  // Whether the base's pin at col, row shows a background in Color ASCII: its top pixel not black and the two unlike, or
  // the pin backed, as pinnedCell shows it and mergeCellOf's showsBg reads it (docs/model.md R8).
  #pinShowsBg(col, row) {
    const data = this.pinAt(col, row) !== undefined && this.#lowerParams && this.#underData(this.#lowerParams);
    if (!data || 2 * row + 1 >= data.height) return false;
    const t = (2 * row * data.width + col) * 4, b = t + data.width * 4, px = data.data;
    return px[t] + px[t + 1] + px[t + 2] > 0 && (this.#backedAt(col, row) || px[t] !== px[b] || px[t + 1] !== px[b + 1] || px[t + 2] !== px[b + 2]);
  }

  // Whether the base's pin at col, row is backed: its top pixel a background even where the bottom is its color (R8).
  #backedAt(col, row) {
    const { backed } = this.hideBase ? EMPTY_BASE : this.baseRecords;
    return backed.size > 0 && backed.has(cellKey(col, row));
  }

  // The lower cells layer's entry at col, row where it's a character of someone's own (tintedEntry), or null.
  #lowerOwn(col, row) {
    const entry = this.#lowerEdits?.size ? this.#lowerEdits.get(cellKey(col, row)) : null;
    return entry && tintedEntry(entry, this.#lowerStyle) ? entry : null;
  }

  // reads: each upper layer's pixels at grid resolution (composeUpper), or null for one with nothing to lay. Only the
  // layers from `from` up to (not with) `to`, over a cell whose character is exact or not (look: an upper layer's own
  // character's, as #look); whether it is after them is left in #exact, and its look in #look.
  // A vector layer converts over a character of someone's own as it looks in ANSI, and in ASCII as Merge down will write
  // it into the base (docs/model.md R7): a pin's and the lower cells layer's are #lowerPx's, and an upper layer's, which
  // no pixels hold, is its halves (or merged colors) where it's drawn, with the layers since laid over.
  #upperCell(cell, col, row, palette, reads, from = 0, to = this.upper.length, exact = this.#exactUnder(col, row), look = null) {
    const key = cellKey(col, row);
    const snap = (c) => (palette?.length ? nearestColor(c, palette) : c);
    const width = this.outputCanvas.width;
    const paintAt = (bytes, y) => { // a grid pixel of a layer's paint, or null where there's none
      const o = (y * width + col) * 4;
      return bytes[o + 3] ? { r: bytes[o], g: bytes[o + 1], b: bytes[o + 2], a: bytes[o + 3] / 255 } : null;
    };
    for (let at = from; at < to; at++) {
      const u = this.upper[at], read = reads[at], { params } = u, { renderStyle } = params;
      if (u.kind === 'vector') {
        if (!read) continue;
        const char = u.layer.charAt(col, row);
        if (char === undefined) {
          const line = !exact && this.#besideLine(u, at, col, row, reads);
          if (line) cell = line;
          continue;
        }
        const over = look;
        const { data } = read, halves = over ? this.#laidOver(look.halves, col, row, reads, look.from, at) : this.#pixelsUnder(cell, col, row, reads, at), size = char === null ? this.#bayerOf(params) : 0;
        const ordered = size && !resolves(params); // each half it covers nudged by its own place, then snapped
        const [top, bottom] = halves.map((half, k) => {
          const o = ((2 * row + k) * width + col) * 4;
          if (!data[o + 3]) return half;
          const c = mix(half, { r: data[o], g: data[o + 1], b: data[o + 2] }, data[o + 3] / 255);
          if (!ordered) return c;
          const v = bayerNudge(col, 2 * row + k, size, 1);
          return palette[paletteIndex(byte(c.r + v), byte(c.g + v), byte(c.b + v), palette)];
        });
        const pixel = (k) => { const o = ((2 * row + k) * width + col) * 4; return data[o + 3] ? { r: data[o], g: data[o + 1], b: data[o + 2], a: data[o + 3] / 255 } : null; };
        cell = char === null ? this.#upperChar(halves, top, bottom, col, row, params, u.layer, palette, ordered ? 0 : bayerNudge(col, row, size, 1), () => (over ? null : this.#fineUnder(col, row, reads, at, [pixel(0), pixel(1)], params))) : buildCell(snap(top), snap(bottom), char, renderStyle, colorOf, palette);
        exact = char !== null;
        look = exact && renderStyle === 'ansi' ? { halves: halfColors(cell), from: at + 1 } : null; // an art layer's character
        continue;
      }
      const entry = shownEntry(u.cells.get(key), renderStyle);
      const top = read ? paintAt(read, 2 * row) : null, bottom = read ? paintAt(read, 2 * row + 1) : null;
      if (!entry && !top && !bottom) {
        const line = !exact && this.#besideLine(u, at, col, row, reads);
        if (line) cell = line;
        continue;
      }
      if (entry) {
        // A paint block over a character of someone's own takes its place (blockOver), as it does on the character's layer.
        cell = isPaintBlock(entry) && exact ? blockOver(cell) : composeCell(cell, entry, renderStyle, (hex, index) => this.effective(hex, params, index));
        exact = !isFrozen(entry); // a frozen cell shows its character, and is paint to what's over it (docs/model.md R3)
        // Its look, or in ASCII the colors Merge down will write for it over what's under it, with its own paint, tinting it,
        // laid over them as over a pin's.
        if (exact && renderStyle !== 'ansi') {
          const under = look ? this.#laidOver(look.halves, col, row, reads, look.from, at) : this.#pixelsUnder(cell, col, row, reads, at);
          const backed = this.#pinShowsBg(col, row);
          look = { halves: under.map((half, k) => { const own = mergedColor(entry, k, renderStyle, backed); return own ? hex2rgb(own) : half; }), from: at };
        } else look = exact ? { halves: halfColors(cell), from: at } : null;
        if (!exact) continue; // its own paint under it is what it stands for: not laid over it
      }
      // In ANSI a layer's paint over someone else's open character (opensToPaint: a pin, a lower layer's) converts with
      // the layer's characters over the character's own halves, as the ASCII styles convert it: its paint is its
      // characters, not a ▄ in the base's look. Over the layer's own cells, a Half-block ▄ among them, it tints (R2).
      const open = renderStyle === 'ansi' && exact && !entry && opensToPaintAbove(cell, renderStyle), shown = cell;
      cell = this.#paintOver(cell, open ? () => halfColors(shown) : () => this.#pixelsUnder(shown, col, row, reads, at), top, bottom, exact && !open, col, row, params, palette, open ? null : () => this.#fineUnder(col, row, reads, at, [top, bottom], params), u.paint);
      if (entry) cell = ownCovered(cell); // the layer's own letter, hidden by its own paint
    }
    this.#exact = exact;
    this.#look = look;
    return cell;
  }

  // By shape's samples under the upper layer at `upTo` in the cell at col, row (SAMPLES a cell), as the lower group
  // matches its own: the picture's samples (#shapeSamples', with the base's own pixels; the lower group's picture alone
  // where those are stale), then each layer below laid over them by its alpha, sampled as finely as it's drawn
  // (#samplesAt: the lower group's paint, an upper cells layer's paint, an upper vector layer's shapes; a layer with no
  // more detail than the grid, its pixel at each half). over: the layer's own pixel at each half ([top, bottom],
  // { r, g, b, a } or null), laid last by #upperChar; null for the lower group's own cells, whose paint is laid here.
  // { data: Float64Array (r, g, b a sample), paint } for #upperChar, or null where the picture has no samples (the lower
  // group isn't By shape, or it's between a resize and its render): the halves then. docs/model.md R7: paint and shapes
  // above convert over what the lower group's would, finer samples included.
  #fineUnder(col, row, reads, upTo, over, params) {
    const base = this.#baseData, picture = this.#picture, n = SAMPLES.w;
    if (params.renderStyle === 'ansi' ? this.#exactUnder(col, row) : this.#lowerOwn(col, row)) return null; // a character of someone's own: its look's halves, or in ASCII its merged colors (#pixelsUnder)
    if (!base || !picture || picture.width !== base.width * n || picture.height !== base.height * n || 2 * row + 1 >= base.height) return null;
    const samples = this.#samples?.picture === picture ? this.#samples.data : picture, width = picture.width, src = samples.data;
    const out = this.#fineSamples ??= new Float64Array(SAMPLES.w * SAMPLES.h * 3);
    const lays = []; // each { fine } (#samplesAt's, alpha kept) or { grid: [top, bottom] }
    const lay = (layer, bytes) => {
      const fine = layer && this.#samplesAt(layer, params, col, row);
      if (fine) lays.push({ fine });
      else if (bytes) lays.push({ grid: [0, 1].map((k) => { const o = ((2 * row + k) * base.width + col) * 4; return bytes[o + 3] ? { r: bytes[o], g: bytes[o + 1], b: bytes[o + 2], a: bytes[o + 3] / 255 } : null; }) });
    };
    if (this.#lowerPaint) lay(this.#lowerPaint, this.#paintData?.data);
    for (let at = 0; at < upTo; at++) {
      const u = this.upper[at];
      if (!reads[at]) continue;
      lay(u.kind === 'cells' ? u.paint : u.layer, u.kind === 'cells' ? reads[at] : reads[at].data);
    }
    for (let sy = 0, j = 0; sy < SAMPLES.h; sy++) {
      const half = sy < SAMPLES.h / 2 ? 0 : 1, y = 2 * row * n + sy;
      for (let sx = 0; sx < SAMPLES.w; sx++, j += 3) {
        const o = (y * width + col * n + sx) * 4;
        let r = src[o], g = src[o + 1], b = src[o + 2];
        for (const { fine, grid } of lays) {
          let p;
          if (fine) { const f = ((fine.y + sy) * fine.width + fine.x + sx) * 4; p = fine.data[f + 3] ? { r: fine.data[f], g: fine.data[f + 1], b: fine.data[f + 2], a: fine.data[f + 3] / 255 } : null; }
          else p = grid[half];
          if (p) { r += (p.r - r) * p.a; g += (p.g - g) * p.a; b += (p.b - b) * p.a; }
        }
        out[j] = r; out[j + 1] = g; out[j + 2] = b;
      }
    }
    return { data: out, paint: over };
  }

  // The cell's two grid pixels under the upper layer at `upTo` (top, bottom: { r, g, b }): the lower group's picture with
  // its paint, before the palette (#lowerPx: where the output shows Best match's or By shape's cells as they look, still
  // the picture under them), with each upper layer below laid over by its alpha. Paint and shapes there convert over these (docs/model.md R7), as the lower group's own convert
  // over the picture, so the characters are a rendering of the pixels; the shown cell's halves stand in where the output
  // can't be read (an odd last pixel row, or between a resize and its render).
  #pixelsUnder(cell, col, row, reads, upTo) {
    const px = this.#lowerPx, top = px?.(col, 2 * row), bottom = px?.(col, 2 * row + 1);
    if (!top || !bottom) return halfColors(cell);
    return this.#laidOver([top, bottom], col, row, reads, 0, upTo);
  }

  // Two halves ([top, bottom], { r, g, b }) with each upper layer from `from` up to (not with) `upTo` laid over them by its
  // alpha: #pixelsUnder's, from the bottom, or an upper layer's own character's look from that layer (#upperCell).
  #laidOver([top, bottom], col, row, reads, from, upTo) {
    const under = [{ r: top.r, g: top.g, b: top.b }, { r: bottom.r, g: bottom.g, b: bottom.b }], width = this.outputCanvas.width;
    for (let at = from; at < upTo; at++) {
      const bytes = this.upper[at].kind === 'cells' ? reads[at] : reads[at]?.data;
      if (!bytes) continue;
      for (const k of [0, 1]) {
        const o = ((2 * row + k) * width + col) * 4, a = bytes[o + 3] / 255;
        if (a) under[k] = mix(under[k], { r: bytes[o], g: bytes[o + 1], b: bytes[o + 2] }, a);
      }
    }
    return under;
  }

  // Paint (top and bottom: the cell's two grid pixels of it, { r, g, b, a } or null) over a cell at col, row, in a layer's
  // settings (params; palette: the colors it snaps to, or null while a stroke is held). Over a character that's someone's
  // own (exact) the paint tints the character, which stays (coverCell; in ANSI one with nothing to tint becomes a ▄). Over
  // anything else it's paint over paint: mixed into the two pixels under the cell (under(): the picture's, or
  // #pixelsUnder's for an upper layer) and converted as the layer converts paint (#upperChar). layer: the paint's own
  // PaintLayer, for an upper cells layer: By shape samples it finely (#samplesAt), since a picture added to it, a block
  // pasted on it or a shape merged into it is finer than the grid pixels a brush lays; null and its two pixels are its
  // samples. So is paint over a character with no ink to tint in the ASCII styles (opensToPaint), where there's no ▄ to
  // make of it. docs/model.md, R2 and R7.
  #paintOver(cell, under, top, bottom, exact, col, row, params, palette, fine = null, layer = null) {
    if (!top && !bottom) return cell;
    const { renderStyle } = params;
    if (exact && (renderStyle === 'ansi' || !opensToPaintAbove(cell, renderStyle))) return coverCell(cell, top, bottom, { renderStyle, palette });
    const snap = (c) => (palette?.length ? nearestColor(c, palette) : c);
    const halves = under(), [ht, hb] = halves, painted = (h, p) => (p ? mix(h, p, p.a) : h);
    // Paint isn't dithered: under Best match each half snaps to its nearest palette color before the character is
    // picked, so flat paint shows as that color, solid, and not as two colors in a shade (docs/model.md R7).
    const snaps = params.charMode === 'best' && palette?.length;
    const t = painted(ht, top), b = painted(hb, bottom);
    return this.#upperChar(halves, snaps ? snap(t) : t, snaps ? snap(b) : b, col, row, params, layer, palette, 0, fine);
  }

  // The cell's two pixels of the picture (the lower group's, before its paint and the palette), as underCell builds a
  // cell from them: what the lower group's paint converts over (docs/model.md R7); the cell's halves between a resize
  // and its render.
  pictureUnder(cell, col, row, params) {
    const data = this.#underData(params);
    if (!data) return halfColors(cell);
    const at = (y) => { const o = (y * data.width + col) * 4; return { r: data.data[o], g: data.data[o + 1], b: data.data[o + 2] }; };
    return [at(2 * row), 2 * row + 1 < data.height ? at(2 * row + 1) : at(2 * row)];
  }

  // The cell an upper layer's settings (params, its own) make of a converted cell at col, row: under, its two half colors
  // under the layer; top and bottom, them with the layer's pixels over them (grid resolution, before the palette snap).
  // Best match's or By shape's cell for the one cell, no error coming in but carried's (as #resolvePainted), By shape's
  // sampled as the lower group's are: the layer's own samples in the cell (#samplesAt) over the halves under it. Else the halves
  // snapped with Random's seed character (its own seed's in its own set) or one by weight (weightedChar). nudge: Ordered
  // dither's for the cell (bayerNudge), added to every sample Best match or By shape matches, as walkCells adds it.
  // fine: for By shape, a thunk for the finer samples under the layer with its own pixel at each half (#fineUnder), so
  // paint and shapes above a detailed picture match as they would on the lower group (docs/model.md R7); null, or one
  // that gives null, and the halves stand in. carried: Floyd–Steinberg's error come to the cell's samples under Best match
  // or By shape (#cellCarry), added to them; on return each sample's own, what it was less what the cell shows (none from
  // a plugin solver's cell, which doesn't say).
  #upperChar(under, top, bottom, col, row, params, layer, palette, nudge = 0, fine = null, carried = null) {
    if (resolves(params) && this.#fontReady) {
      const m = this.#matcherOf(params), { matcher } = m;
      const e = (j) => (carried ? carried[j] : 0);
      if (params.charMode !== 'shape') {
        const t = [clamp(top.r + nudge + e(0)), clamp(top.g + nudge + e(1)), clamp(top.b + nudge + e(2))], b = [clamp(bottom.r + nudge + e(3)), clamp(bottom.g + nudge + e(4)), clamp(bottom.b + nudge + e(5))];
        const r = matcher.match(t, b);
        if (carried) for (let j = 0; j < 6; j++) carried[j] = (j < 3 ? t[j] : b[j - 3]) - r.shown[j];
        return { char: r.char, fg: r.fg, bg: r.bg };
      }
      if (matcher.kind === 'plugin') {
        const solved = this.#solvedUpper.get(layer); // the layer solved whole for this walk, neighbors and all (#solveUpper)
        if (solved && col >= solved.x && col < solved.x + solved.w && row >= solved.y && row < solved.y + solved.h) return solved.cells[(row - solved.y) * solved.w + col - solved.x];
      }
      const s = this.#fillSamples(this.#cellSamples ??= new Float64Array(SAMPLES.w * SAMPLES.h * 3), under, top, bottom, this.#samplesAt(layer, params, col, row), fine?.(), nudge, e);
      if (matcher.kind === 'plugin') {
        carried?.fill(0); // ponytail: a plugin solver's cell doesn't say what it shows, so it passes no error on
        try {
          return this.#pluginCell(m, s, col, row);
        } catch (error) {
          if (!(error instanceof SolverError)) throw error;
          // The solver failed: the layer goes on with By shape (as #resolveUnder), its next params standing in.
          failSolver(error.ref, error.message, m.plugin.hash);
          m.matcher = shapeMatcher({ palette: this.palette, glyphs: this.#glyphsOf(params), solids: params.solids / 100, light: params.patternLight / 100, renderStyle: params.renderStyle });
        }
      }
      const r = m.matcher.match(s);
      if (carried) for (let j = 0; j < s.length; j++) carried[j] = s[j] - r.shown[j];
      return { char: r.char, fg: r.fg, bg: r.bg };
    }
    const snap = (c) => (palette?.length ? nearestColor(c, palette) : c), t = snap(top), b = snap(bottom);
    return buildCell(t, b, keepsSeed(params.charMode) ? seededChar(params.chars, params.seed, col, row) : weightedChar(t, b, params.chars, params.charMode), params.renderStyle, colorOf, palette);
  }

  // An upper layer's matcher for its params (#upperChar's): Best match's, By shape's or its plugin solver's, as
  // { palette, matcher, plugin }, kept while the palette stays.
  #matcherOf(params) {
    let m = this.#matchers.get(params);
    if (m?.palette !== this.palette) {
      const plugin = solverOf(params), glyphs = this.#glyphsOf(params, plugin?.def.chars), solids = params.solids / 100, light = params.patternLight / 100;
      const matcher = plugin ? pluginMatcher({ def: plugin.def, ref: params.solver, palette: this.palette, glyphs, solids, light, renderStyle: params.renderStyle, options: params.solverOptions })
        : params.charMode === 'shape' ? shapeMatcher({ palette: this.palette, glyphs, solids, light, renderStyle: params.renderStyle }) : bestMatcher({ palette: this.palette, glyphs, solids, light });
      this.#matchers.set(params, m = { palette: this.palette, matcher, plugin });
    }
    return m;
  }

  // One cell's By shape samples on an upper layer into s (RGB each, SAMPLES a cell), and s: its own (#samplesAt's, alpha
  // their coverage) over what's under each sample (finer: #fineUnder's, else under, its two halves), or its two halves
  // top and bottom where it has neither; nudge (Bayer's) and e(j) (Floyd–Steinberg's error come to sample j) added.
  #fillSamples(s, under, top, bottom, own, finer, nudge = 0, e = () => 0) {
    for (let sy = 0, j = 0; sy < SAMPLES.h; sy++) {
      const half = sy < SAMPLES.h / 2 ? 0 : 1, c = half ? bottom : top;
      for (let sx = 0; sx < SAMPLES.w; sx++, j += 3) {
        const u = finer ? { r: finer.data[j], g: finer.data[j + 1], b: finer.data[j + 2] } : under[half]; // under this sample
        if (own) {
          const o = ((own.y + sy) * own.width + own.x + sx) * 4, a = own.data[o + 3] / 255;
          s[j] = clamp(Math.round(own.data[o] * a + u.r * (1 - a)) + nudge + e(j)); s[j + 1] = clamp(Math.round(own.data[o + 1] * a + u.g * (1 - a)) + nudge + e(j + 1)); s[j + 2] = clamp(Math.round(own.data[o + 2] * a + u.b * (1 - a)) + nudge + e(j + 2));
          continue;
        }
        if (!finer) { s[j] = clamp(c.r + nudge + e(j)); s[j + 1] = clamp(c.g + nudge + e(j + 1)); s[j + 2] = clamp(c.b + nudge + e(j + 2)); continue; }
        const p = finer.paint?.[half], m = p ? mix(u, p, p.a) : u; // the layer's own pixel over the sample
        s[j] = clamp(m.r + nudge + e(j)); s[j + 1] = clamp(m.g + nudge + e(j + 1)); s[j + 2] = clamp(m.b + nudge + e(j + 2));
      }
    }
    return s;
  }

  // A plugin solver's cell (m: #upperChar's matcher) from one cell's samples (RGB each, the nudge in them), alone: reach 0
  // and no pass 2, on a grid of that one cell (an upper cells layer's paint, or a solver that reads only its own cell:
  // a vector layer's that reads more is #solveUpper's), the solver told it's at col, row. In the run of the walk it's part of
  // (composeUpper, composeAll, updateCells), else a run of its own: under the hang mark from the first such cell this visit
  // to the run's end.
  #pluginCell(m, s, col, row) {
    const raw = (this.#cellRaw ??= new Float64Array(SAMPLES.w * SAMPLES.h * 4));
    for (let i = 0, j = 0; j < s.length; i += 4, j += 3) { raw[i] = s[j]; raw[i + 1] = s[j + 1]; raw[i + 2] = s[j + 2]; }
    const { cells: [cell] } = inRun(() => {
      marks(m.plugin, run.cell);
      const out = resolvePlugin(raw, 1, 1, m.matcher, { alone: true, cells: [null], origin: { col, line: row } });
      tally(m.matcher.ref, m.plugin.hash, out.faults);
      return out;
    });
    return { char: cell.char, fg: cell.fg, bg: cell.bg };
  }

  // An upper layer's own samples in the cell at col, row (a vector layer's shapes or a cells layer's paint, SAMPLES a cell, alpha their coverage, through
  // the color transforms, as baseSamplesOver reads the base's): { data, width, x, y }, the cell's first sample at x, y of
  // data (RGBA), width samples wide. Read from the layer a tile of cells at a time
  // where it's first asked for (only cells the layer reaches ask), and kept until the grid, its scale or the color settings
  // change, the layer changes over the tile, it's no longer an upper By shape layer (render), or the tiles of every layer
  // together pass sampleBudget (the least recently used go). Null for none, or a layer with no more detail than its grid
  // pixels (scale 1: its halves are its samples). Its coverage is a byte, so in full color a cell can come out a level
  // off the lower group's.
  // ponytail: one budget for every layer, 32 KB a tile: a layer reaching past it reads its oldest tiles again on every
  // whole compose; raise sampleBudget if that shows in profiles.
  #samplesAt(layer, params, col, row) {
    const k = layer?.scale;
    if (!(k > 1)) return null;
    const w = this.outputCanvas.width, h = this.outputCanvas.height, n = SAMPLES.w, across = Math.ceil(w / TILE);
    let kept = this.#upperSamples.get(layer);
    if (kept?.params !== params || kept.w !== w || kept.h !== h || kept.k !== k) { // the key's worked out only then, not a cell at a time
      const key = [w, h, k, ...COLOR_KEYS.map((name) => params[name])].join();
      if (kept?.key !== key) {
        if (kept) this.#dropTiles((each) => each === kept);
        this.#upperSamples.set(layer, kept = { layer, key, version: layer.version, tiles: new Map() });
      }
      Object.assign(kept, { params, w, h, k });
    }
    if (kept.version !== layer.version) {
      const since = layer.changedSince(kept.version), area = since && gridRectOf(since, k, w, h);
      kept.version = layer.version;
      if (!area) this.#dropTiles((each) => each === kept);
      else if (area.w && area.h) {
        for (const [t, tile] of kept.tiles) {
          const x = (t % across) * TILE, y = Math.floor(t / across) * 2 * TILE;
          if (x < area.x + area.w && area.x < x + TILE && y < area.y + area.h && area.y < y + 2 * TILE) this.#dropTile(kept, t, tile);
        }
      }
    }
    const tx = Math.floor(col / TILE), ty = Math.floor(row / TILE), t = ty * across + tx;
    let tile = kept.tiles.get(t);
    if (tile) this.#tiles.delete(tile); // used: the newest
    else {
      const area = clipped({ x: tx * TILE, y: ty * 2 * TILE, w: TILE, h: 2 * TILE }, w, 2 * charRowsOf(h)), count = area.w * n * area.h * n;
      tile = { t, area, data: new Uint8ClampedArray(count * 4) };
      baseSamplesOver(tile.data, area.w * n, layer, params, area, n, true);
      kept.tiles.set(t, tile);
      this.#tileBytes += tile.data.byteLength;
    }
    this.#tiles.set(tile, kept);
    this.#dropTiles(null);
    return { data: tile.data, width: tile.area.w * n, x: (col - tile.area.x) * n, y: (2 * row - tile.area.y) * n };
  }

  // Every tile of the layers whose #upperSamples entry gone(entry) says, then (gone null too) the least recently used past
  // sampleBudget, the newest kept whatever it holds.
  #dropTiles(gone) {
    if (gone) for (const [tile, kept] of this.#tiles) if (gone(kept)) this.#dropTile(kept, tile.t, tile);
    for (const [tile, kept] of this.#tiles) {
      if (this.#tileBytes <= this.sampleBudget || this.#tiles.size === 1) break;
      this.#dropTile(kept, tile.t, tile);
    }
  }

  #dropTile(kept, t, tile) {
    kept.tiles.delete(t);
    this.#tiles.delete(tile);
    this.#tileBytes -= tile.data.byteLength;
  }

  // An upper layer (upper) has its own Best match or By shape and the reference font they measure glyphs in hasn't loaded:
  // a render loads it (until then such a layer's cells are Random's or by weight).
  get needsFont() { return !this.#fontReady && this.upper.some((u) => resolves(u.params)); }

  // What the upper layers' By shape samples hold, in bytes (#samplesAt).
  get sampleBytes() { return this.#tileBytes; }

  // What the Preview shows under the looks (looksCanvas), and what the drawing tools and the Eyedropper read: the
  // output, with every upper layer's pixels (its shapes at grid resolution, its paint) drawn over it when there are any,
  // snapped to the palette where they cover it, as the output snaps the lower group's paint (cells keep their blends).
  // Kept, and caught up only over the rect the composes since changed (#shownDirty): an edit on an upper layer costs its
  // own cells here too. The fills and the Wand read it with the looks over it (pixelsAsSeen).
  shownCanvas() {
    if (!this.upper.length || !this.outputCanvas) return this.outputCanvas;
    const { width, height } = this.outputCanvas;
    let s = this.#shownOver;
    if (s?.of !== this.outputCanvas) s = this.#shownOver = { of: this.outputCanvas, canvas: Object.assign(document.createElement('canvas'), { width, height }), dirty: { x: 0, y: 0, w: width, h: height } };
    const area = s.dirty && clipped(s.dirty, width, height);
    if (!area) return s.canvas;
    s.dirty = { x: 0, y: 0, w: 0, h: 0 };
    if (!area.w || !area.h) return s.canvas;
    const ctx = ctx2d(s.canvas), { x, y, w, h } = area;
    ctx.clearRect(x, y, w, h);
    ctx.drawImage(this.outputCanvas, x, y, w, h, x, y, w, h);
    const palette = this.palette?.length ? this.palette : null, covered = palette && new Uint8Array(w * h); // area pixels an upper layer draws on
    // Under a palette the upper layers lie over the lower group's picture and paint mixed, before the snap, as their
    // cells convert over them (#lowerPx, docs/model.md R7), and are snapped once: over the output, the palette's snap of
    // the two, a faint stroke over a soft one below showed a palette color off from the same paint on one layer. Not
    // where the output shows a character's look: ANSI's Best match or By shape cells (R11), or a character of someone's
    // own under them in ANSI.
    const output = palette && ctx.getImageData(x, y, w, h);
    const ansi = this.#lowerStyle === 'ansi', picture = palette && this.#lowerParams && !this.#showsResolved(this.#lowerParams) && this.#underData(this.#lowerParams);
    if (picture) {
      const mixed = new ImageData(new Uint8ClampedArray(output.data), w, h), d = mixed.data;
      for (let row = 0, o = 0; row < h; row++) {
        const py = y + row;
        for (let col = 0; col < w; col++, o += 4) {
          const px = x + col;
          if (py >= picture.height || px >= picture.width || (ansi && this.#exactUnder(px, py >> 1))) continue;
          const i = (py * picture.width + px) * 4, paint = this.#noPaint ? null : this.paintAt(px, py);
          const c = { r: picture.data[i], g: picture.data[i + 1], b: picture.data[i + 2] }, m = paint ? mix(c, paint, paint.a) : c;
          d[o] = m.r; d[o + 1] = m.g; d[o + 2] = m.b;
        }
      }
      ctx.putImageData(mixed, x, y);
    }
    for (const u of this.upper) {
      if (u.kind === 'cells') {
        if (!u.paint?.hasPaint) continue;
        const { data } = this.#drawLayerArea(ctx, u.paint, u.params, area);
        if (covered) for (let i = 0; i < covered.length; i++) covered[i] ||= data[4 * i + 3];
        continue;
      }
      if (!u.layer?.drawsShapes) continue;
      u.layer.sync();
      const grid = this.#upperGrid(u.layer, u.params);
      layOver(ctx, grid.data, area);
      if (covered) for (let i = 0; i < covered.length; i++) covered[i] ||= grid.data.data[4 * ((y + Math.floor(i / w)) * width + x + (i % w)) + 3];
    }
    if (covered?.some(Boolean) || picture) {
      const image = ctx.getImageData(x, y, w, h), d = image.data;
      for (let i = 0, o = 0; i < covered.length; i++, o += 4) {
        if (!covered[i]) { // the output's own, where nothing lies over it
          if (picture) { d[o] = output.data[o]; d[o + 1] = output.data[o + 1]; d[o + 2] = output.data[o + 2]; }
          continue;
        }
        const k = paletteIndex(d[o], d[o + 1], d[o + 2], palette);
        d[o] = palette[k].r; d[o + 1] = palette[k].g; d[o + 2] = palette[k].b;
      }
      ctx.putImageData(image, x, y);
    }
    return s.canvas;
  }

  // What the Preview draws over shownCanvas (docs/model.md R11): each character of someone's own that the pixels hold as
  // its two colors (a pin on the base, an art layer's character) as it looks at pixel scale, in a canvas the output's
  // size that's see-through everywhere else; null with no pin and no art layer. A cell's two pixels are its background
  // over its foreground whatever its character, so a █ shows there as half a cell; its look is each half's background
  // blended toward its foreground by the ink the glyph has in it (halfColors). The output, the cells and what the
  // drawing tools and the Eyedropper read (shownCanvas) stay the two colors; the fills and the Wand read this over it
  // (pixelsAsSeen). Kept, and worked out again only over the rect the cells rebuilt since cover (#looksDirty), so a
  // redraw draws it and an edit costs its own cells.
  looksCanvas(params) {
    const pins = this.hideBase ? EMPTY_BASE.pins : this.baseRecords.pins;
    const arts = [this.shapes, ...this.upper.map((u) => u.layer)].filter((layer) => layer?.hasArt);
    if (!this.outputCanvas || (!pins.size && !arts.length)) return null;
    const { width, height } = this.outputCanvas;
    let s = this.#looks;
    if (s?.of !== this.outputCanvas) s = this.#looks = { of: this.outputCanvas, canvas: Object.assign(document.createElement('canvas'), { width, height }), dirty: { x: 0, y: 0, w: width, h: height } };
    const dirty = clipped(s.dirty, width, height), r0 = dirty.y >> 1, r1 = Math.min(charRowsOf(height), (dirty.y + dirty.h + 1) >> 1);
    s.dirty = { x: 0, y: 0, w: 0, h: 0 };
    if (!dirty.w || r1 <= r0) return s.canvas;
    const { x, w } = dirty, y = 2 * r0, image = new ImageData(w, 2 * (r1 - r0)), d = image.data;
    const stored = ctx2d(this.outputCanvas).getImageData(x, y, w, image.height).data, reads = this.#upperReads();
    const put = (col, row, pin, key = null) => {
      const o = ((2 * row - y) * w + col - x) * 4, below = o + 4 * w;
      const look = this.#lookAt(col, row, key, pin, { r: stored[o], g: stored[o + 1], b: stored[o + 2] }, { r: stored[below], g: stored[below + 1], b: stored[below + 2] }, params, reads);
      if (!look) return;
      const [top, bottom] = look;
      d[o] = top.r; d[o + 1] = top.g; d[o + 2] = top.b; d[o + 3] = 255;
      d[below] = bottom.r; d[below + 1] = bottom.g; d[below + 2] = bottom.b; d[below + 3] = 255;
    };
    // Each cell of the rect asked for its pin, while the rect is small or far smaller than the pins (an edit's); else
    // each pin and each art layer's cell, those in the rect (a whole grid's): asking a cell makes its key, and a grid
    // with a few characters typed on it has 500k cells to ask.
    // ponytail: a file that's all pins reads 500k keys for a whole grid, 60 ms of a render's first draw
    // (tests/performance/preview.bench.js); keep the pins' places per pins map if that shows.
    const cells = w * (r1 - r0), inside = (col, row) => col >= x && col < x + w && row >= r0 && row < r1;
    if (cells <= MOST_ASKED || cells * ASK_COST < pins.size) {
      for (let row = r0; row < r1; row++) for (let col = x; col < x + w; col++) put(col, row, this.pinAt(col, row));
    } else {
      for (const [key, kept] of pins) {
        const { col, row } = parseKey(key);
        if (inside(col, row)) put(col, row, this.#pinOf(kept, col, row), key);
      }
      for (const layer of arts) {
        for (const key of layer.artCells()) {
          const { col, row } = parseKey(key);
          if (inside(col, row) && !pins.has(key)) put(col, row, this.pinAt(col, row), key);
        }
      }
    }
    ctx2d(s.canvas).putImageData(image, x, y);
    return s.canvas;
  }

  // The base's own look at col, row ([top, bottom]), nothing over it: its cell's halves where it holds a character of
  // someone's own (pinAt), else null. What the Preview's ghost dims a cell toward there, in place of its two pixels.
  baseLook(col, row, params) {
    const cell = this.pinAt(col, row) === undefined ? null : this.underCell(col, row, params, []);
    return cell && halfColors(cell);
  }

  // looksCanvas's look for the cell at col, row ([top, bottom], { r, g, b } each), or null where its pixels show as they
  // are: the halves (halfColors) of the cell the ANSI view shows there, while that's still the character. Worked out
  // bottom to top, as the cell itself is laid (#composeOne, #paintedPin, #upperCell). pin: pinAt's answer for it; key:
  // its 'col,row' when the caller has it; top and bottom, the output's two pixels there.
  // - The base's pin, or the lower group's art layer's character: its cell. The output's two pixels are its colors
  //   where nothing lies on them, which is nearly always, so the cell is made of those (pinnedCell, as #onBase makes it
  //   in each art style); under the lower group's paint or paint block it's the base's own cell (underCell).
  // - A paint block over it (a Half-block's ▄, on the lower group's cells layer or one above) takes its place, as
  //   blockOver has it: a solid glyph's own halves, a textured character's background in both.
  // - Paint over it, the lower group's or an upper cells layer's, tints it (#lookPainted).
  // - A frozen cell over it (Merge down's, R3) is its paint: no look, the pixels show. An upper vector layer's shape
  //   reaching the cell makes it a rendering of the pixels under it (R7), which are the look's halves: those with the
  //   shape and what's above it over them show, snapped. An upper art layer's character starts over: the cell #upperCell
  //   builds, from the look's halves with its own over them (#pixelsUnder).
  // A character typed on a cells layer over it is drawn as its cell (R6); the look goes on under it.
  #lookAt(col, row, key, pin, top, bottom, params, reads) {
    const { renderStyle } = params, width = this.outputCanvas.width, palette = this.#heldData ? null : this.palette;
    let cell = null; // the character's cell with what's over it so far, or null: no look
    if (pin !== undefined) {
      const over = this.#noPaint ? null : this.paintAt(col, 2 * row), overBelow = this.#noPaint ? null : this.paintAt(col, 2 * row + 1);
      const entry = this.#lowerEdits?.size ? shownEntry(this.#lowerEdits.get(key ??= cellKey(col, row)), this.#lowerStyle) : undefined;
      if (!isFrozen(entry)) {
        const block = isPaintBlock(entry);
        cell = over || overBelow || block ? this.underCell(col, row, params, []) : pinnedCell(top, bottom, pin, renderStyle, asIs, null, this.#backedAt(col, row));
        if (cell && block) cell = blockOver(cell);
        if (cell) cell = this.#lookPainted(cell, over, overBelow, renderStyle, block, (under) => this.#paintOver(under, renderStyle === 'ansi' ? () => halfColors(under) : () => this.pictureUnder(under, col, row, params), over, overBelow, false, col, row, params, palette, renderStyle === 'ansi' ? null : () => this.#fineUnder(col, row, null, 0, null, params)));
      }
    }
    let pixels = false; // a shape converted the look over its halves: those, with what's over them, show
    for (let at = 0; at < reads.length; at++) {
      const u = this.upper[at], bytes = u.kind === 'cells' ? reads[at] : reads[at]?.data;
      const char = u.kind === 'vector' ? (bytes ? u.layer.charAt(col, row) : undefined) : null;
      if (char === undefined) continue;
      if (cell && renderStyle === 'ansi') [top, bottom] = halfColors(cell); // what's under the layer is the look, as #pixelsUnder has it (R7)
      const o = (2 * row * width + col) * 4, below = o + 4 * width;
      const over = bytes?.[o + 3] ? { r: bytes[o], g: bytes[o + 1], b: bytes[o + 2], a: bytes[o + 3] / 255 } : null;
      const overBelow = bytes?.[below + 3] ? { r: bytes[below], g: bytes[below + 1], b: bytes[below + 2], a: bytes[below + 3] / 255 } : null;
      if (over) top = mix(top, over, over.a);
      if (overBelow) bottom = mix(bottom, overBelow, overBelow.a);
      if (u.kind === 'vector') {
        if (char === null && cell) pixels = true;
        cell = char === null ? null : buildCell(nearestColor(top, palette), nearestColor(bottom, palette), char, renderStyle, colorOf, palette);
        continue;
      }
      if (!cell) continue;
      const entry = u.cells.size ? shownEntry(u.cells.get(key ??= cellKey(col, row)), renderStyle) : undefined;
      if (isFrozen(entry)) cell = null;
      else cell = this.#lookPainted(isPaintBlock(entry) ? blockOver(cell) : cell, over, overBelow, renderStyle, isPaintBlock(entry), (under) => this.#paintOver(under, renderStyle === 'ansi' ? () => halfColors(under) : () => this.#pixelsUnder(under, col, row, reads, at), over, overBelow, false, col, row, u.params, palette, renderStyle === 'ansi' ? null : () => this.#fineUnder(col, row, reads, at, [over, overBelow], u.params), u.paint));
    }
    if (!cell) return pixels ? [nearestColor(top, palette), nearestColor(bottom, palette)] : null;
    return halfColors(cell);
  }

  // #lookAt's cell with a layer's paint over it, top and bottom ({ r, g, b, a } or null): tinted as the ANSI view tints
  // a character of someone's own (coverCell, R2), so the look is the cell the Preview draws and a soft stroke over a file's
  // characters shows no step the ANSI view doesn't have. The paint goes into the character's two colors, each snapped
  // as paint is, and the glyph's ink blends them again; the blend itself isn't snapped (a shade's mix isn't a palette
  // color, and the first trace of paint would turn it into one, a hard ring round every stroke). Where the paint is
  // converted instead (#paintOver: an open character, but under a paint block, block, in ANSI), it's the cell that
  // conversion makes (convert(cell)),
  // the one the ANSI view shows: the two pixels are a space's background over its foreground, a stripe under the paint.
  #lookPainted(cell, top, bottom, renderStyle, block, convert) {
    if (!top && !bottom) return cell;
    const under = realCell(cell);
    if (opensToPaintAbove(under, renderStyle) && (renderStyle !== 'ansi' || !block)) return convert(under);
    return coverCell(under, top, bottom, { renderStyle, palette: this.#heldData ? null : this.palette });
  }

  // A stored color as it displays: color adjustments, then the active palette.
  effective(hex, params, index) {
    const key = index === undefined ? hex : `${hex}/${index}`;
    let color = this.#effective.get(key);
    if (!color) {
      color = effectiveColor(hex, params, this.palette, index);
      this.#effective.set(key, color);
    }
    return color;
  }

  // Transformed paint at a grid pixel ({ r, g, b, a } with a in 0..1), or null where there's none.
  paintAt(x, y) {
    const data = this.#paintData;
    if (!data || x < 0 || y < 0 || x >= data.width || y >= data.height) return null;
    const o = (y * data.width + x) * 4;
    return data.data[o + 3] ? { r: data.data[o], g: data.data[o + 1], b: data.data[o + 2], a: data.data[o + 3] / 255 } : null;
  }

  // A grid pixel of the image downsampled by the pipeline with nothing applied, or null before the
  // first render. Black in the letterbox, as the pipeline fills it.
  // cols/rows: the current grid; between a resize and its render the cached pixels are stale.
  imageAt(x, y, cols, rows) {
    const data = this.#source?.data;
    if (!data || data.width !== cols || data.height !== rows || x < 0 || y < 0 || x >= cols || y >= rows) return null;
    if (this.hideBase) return { r: 0, g: 0, b: 0 };
    const o = (y * data.width + x) * 4;
    return { r: data.data[o], g: data.data[o + 1], b: data.data[o + 2] };
  }

  // The pipeline with the base layer's pixels over it, as of the last composite: what the paint sits on.
  // Under Best match (which the shader leaves unsnapped) snapped to the palette, as the output is:
  // whole when first asked for, then only over what a composite changes.
  get basePixels() {
    if (this.#dithered) return this.#dithered.data;
    if (!this.#resolved || !this.palette?.length || !this.#baseData) return this.#baseData;
    const snapped = this.#baseSnapped;
    if (snapped?.from !== this.#baseData || snapped.palette !== this.palette) {
      const { width, height, data } = this.#baseData, bytes = data.slice();
      snapBytes(bytes, this.palette);
      this.#baseSnapped = { from: this.#baseData, palette: this.palette, data: new ImageData(bytes, width, height) };
    }
    return this.#baseSnapped.data;
  }

  // The base layer's cell (no edit cells, no paint): what an edit cell sits on, Best match's own
  // where it resolved one. Null while the pipeline pixels are stale (between a grid resize and its render).
  underCell(col, row, params, baseCells) {
    const { cols, chars: charset, charMode, renderStyle } = params;
    const resolved = this.#resolvedFor(params); // for this grid only
    if (resolved && this.pinAt(col, row) === undefined) return resolved.cells[cellIndex(col, row, cols)] ?? null;
    const data = this.#underData(params); // snapped below
    if (!data) return null;
    const pixelAt = (y) => {
      const o = (Math.min(y, params.rows - 1) * cols + col) * 4;
      const p = { r: data.data[o], g: data.data[o + 1], b: data.data[o + 2] };
      return this.palette ? nearestColor(p, this.palette) : p;
    };
    const top = pixelAt(2 * row), bottom = pixelAt(2 * row + 1);
    const char = keepsSeed(charMode) ? baseCells[cellIndex(col, row, cols)]?.char ?? ' ' : weightedChar(top, bottom, charset || '▄', charMode);
    return this.#onBase(col, row, buildCell(top, bottom, char, renderStyle, colorOf, this.palette), params, [top, bottom]);
  }

  // The pixels underCell builds a cell from, or null between a grid resize and the render it queues (they're the old size).
  #underData(params) {
    const data = this.#dithered?.data ?? this.#baseData;
    return data && data.width === params.cols && data.height === params.rows ? data : null;
  }

  // Whether underCell has a cell here, without building it.
  #hasUnder(col, row, params) {
    const resolved = this.#resolvedFor(params);
    if (resolved && this.pinAt(col, row) === undefined) return !!resolved.cells[cellIndex(col, row, params.cols)];
    return !!this.#underData(params);
  }

  // A pinned cell with paint in it, or null: the cell the base shows (underCell), the paint over it as
  // over an edit cell (coverCell). A pin's colors are its two pixels, background over foreground, so
  // paint mixed into them would color half a space or a block the wrong way (or not show at all).
  #paintedPin(col, row, params) {
    if (this.pinAt(col, row) === undefined) return null;
    const top = this.paintAt(col, 2 * row), bottom = this.paintAt(col, 2 * row + 1);
    if (!top && !bottom) return null;
    const under = this.underCell(col, row, params, []);
    const open = under && params.renderStyle === 'ansi' && opensToPaint(under, 'ansi'); // converted over its own halves (R2)
    return under && this.#paintOver(under, open ? () => halfColors(under) : () => this.pictureUnder(under, col, row, params), top, bottom, !open, col, row, params, this.#heldData ? null : this.palette, open ? null : () => this.#fineUnder(col, row, null, 0, null, params));
  }

  // A converted cell with the base layer's pin (if any) as its character, and the 256-color indexes kept beside the pin
  // (16 and 231, which 0 and 15 share the colors of) as its colors' c while the pin is what shows and so are the colors.
  // In Color ASCII a pin shows its two pixels as its background and ink where they differ or it's backed (pinnedCell, R8):
  // pixels, the two the cell was built from, else the picture's (composeAll's cells come without them).
  #onBase(col, row, cell, params, pixels = null) {
    const pin = this.pinAt(col, row);
    if (pin === undefined) return cell;
    if (params?.renderStyle === 'colorAscii') {
      const [top, bottom] = pixels ?? (this.#baseData && 2 * row + 1 < this.#baseData.height ? [this.#pictureAt(col, 2 * row), this.#pictureAt(col, 2 * row + 1)] : [null, null]);
      if (top && bottom) cell = pinnedCell(top, bottom, cell.char, 'colorAscii', undefined, null, this.#backedAt(col, row));
    }
    const { indexes } = this.hideBase ? EMPTY_BASE : this.baseRecords, kept = indexes.size ? indexes.get(cellKey(col, row)) : undefined;
    if (!kept || (this.shapes?.hasArt && this.shapes.charAt(col, row) !== undefined)) return { ...cell, char: pin }; // an art layer's character
    return { ...cell, char: pin, fg: withIndex(cell.fg, kept.fgIndex, this.palette), bg: withIndex(cell.bg, kept.bgIndex, this.palette) };
  }

  // The character a cell keeps, or undefined (the conversion's): the topmost art layer's there, else the base
  // layer's pin; none where a shape reaches over either (the pin shows again once no shape covers it). A ▄ pin is two
  // pixels as ANSI shows them (Colors only pins one where paint meets a cell that shows no character), and ASCII has no
  // ▄, so there it's no pin and the pixels are converted with the ASCII characters; but a ▄ that's a character (the
  // records' chars: a laid or typed ▄ merged or written there) is a pin in every style (docs/model.md R15).
  pinAt(col, row) {
    const pins = this.hideBase ? EMPTY_BASE.pins : this.baseRecords.pins;
    return this.#pinOf(pins.size ? pins.get(cellKey(col, row)) : undefined, col, row); // no key made for none: asked once a cell
  }

  // pinAt for a cell whose pin is at hand (kept: the base's, or undefined), as a walk over the pins has it.
  #pinOf(kept, col, row) {
    const { chars } = this.baseRecords;
    const pin = kept === '▄' && this.#pinStyle !== 'ansi' && !(chars.size && chars.has(cellKey(col, row))) ? undefined : kept;
    if (pin === undefined && !this.shapes?.hasArt) return undefined;
    const shown = this.shapes?.charAt(col, row);
    return shown === undefined ? pin : shown ?? undefined;
  }

  // What's under the shapes' side of the converter: the base layer, with the shapes over it while there are any.
  // A hidden base: the shapes alone (ShapeLayer.hideBase), or nothing.
  get #base() {
    if (!this.shapes?.drawsShapes) return this.hideBase ? null : this.baseLayer;
    this.shapes.sync();
    return this.shapes;
  }

  // An edit cell and paint in the same cell: the edit cell's entry composes over the paint-free
  // image, then any paint in the cell shows over it (coverCell), so erasing the paint reveals the edit
  // cell again. (A rule chosen to try out; it lives only here, so it's one place to change.)
  // An entry with its character and both colors shows nothing of the cell under it (composeCell, but in ASCII), so that
  // cell isn't built (an opened file's every cell); only whether there is one counts.
  #composeOne(col, row, params, entry, baseCells) {
    const own = entry.char != null && entry.fg && entry.bg && params.renderStyle !== 'ascii';
    const under = own ? null : this.underCell(col, row, params, baseCells);
    if (own ? !this.#hasUnder(col, row, params) : !under) return baseCells[cellIndex(col, row, params.cols)];
    const cell = isPaintBlock(entry) && this.pinAt(col, row) !== undefined ? blockOver(under) : composeCell(under, entry, params.renderStyle, (hex, index) => this.effective(hex, params, index));
    if (this.#noPaint || isFrozen(entry)) return cell; // a frozen cell's paint under it is what it stands for (docs/model.md R3)
    const top = this.paintAt(col, 2 * row), bottom = this.paintAt(col, 2 * row + 1);
    return ownCovered(this.#paintOver(cell, () => this.pictureUnder(cell, col, row, params), top, bottom, true, col, row, params, this.palette, () => this.#fineUnder(col, row, null, 0, null, params)));
  }
}

// Opaque black, as the pipeline fills the letterbox: what a hidden base shows.
function blackImage(w, h) {
  const image = new ImageData(w, h);
  new Uint32Array(image.data.buffer).fill(0xff000000); // little-endian RGBA: alpha 255
  return image;
}

function blackCanvas(w, h) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  ctx2d(canvas).putImageData(blackImage(w, h), 0, 0);
  return canvas;
}

const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const byte = (v) => Math.round(clamp(v));
// looksCanvas: a pixel as a cell's color with no Color made of it (a hex a cell: it runs over every pin), and the cell
// with Colors, for the few that paint lies over (coverCell and opensToPaint ask whether the character shows).
const asIs = (p) => p;
const realCell = (cell) => (cell.fg.hex ? cell : { ...cell, fg: colorOf(cell.fg), bg: colorOf(cell.bg) });
// looksCanvas asks each cell of a rect for its pin up to MOST_ASKED cells, and past that while the pins are more than
// ASK_COST times the rect's cells; else it walks the pins. Asking makes a key and looks it up, about four times the
// cost of reading a pin's key (500k cells: 180 ms asked, 60 ms walked).
const MOST_ASKED = 4096, ASK_COST = 4;

// A canvas's pixels snapped to a palette in place, read and written once as bytes (no object per
// pixel: this runs over the whole output). Returns its bytes and each pixel's palette entry, or
// indexes null with no palette.
function snapToPalette(canvas, palette, { x, y, w, h } = { x: 0, y: 0, w: canvas.width, h: canvas.height }) {
  const ctx = ctx2d(canvas), image = ctx.getImageData(x, y, w, h), data = image.data;
  if (!palette?.length) return { data, indexes: null };
  const indexes = snapBytes(data, palette);
  ctx.putImageData(image, x, y);
  return { data, indexes };
}

// RGBA bytes snapped to a palette in place; each pixel's palette entry.
function snapBytes(data, palette) {
  const indexes = new Uint16Array(data.length / 4);
  let last = -1, k = 0; // a pixel the color of the one before it (most are) skips the lookup
  for (let i = 0, o = 0; i < indexes.length; i++, o += 4) {
    const rgb = data[o] << 16 | data[o + 1] << 8 | data[o + 2];
    if (rgb !== last) k = paletteIndex(data[o], data[o + 1], data[o + 2], palette), last = rgb;
    indexes[i] = k;
    data[o] = palette[k].r; data[o + 1] = palette[k].g; data[o + 2] = palette[k].b;
    data[o + 3] ||= 255; // as Canvas.writePixels writes a see-through pixel
  }
  return indexes;
}

// image (an ImageData, its own alpha, not premultiplied, its (0, 0) at the canvas's (ox, oy)) laid over ctx's opaque pixels
// in area, each as mix() lays paint over a cell's halves (#paintOver, #pictureAt). Not drawImage: a canvas holds a
// see-through pixel premultiplied and blends it in its own rounding, which differs by CPU, so a color halfway between two
// palette colors snapped one way on a Mac and the other on Linux (docs/model.md R7).
function layOver(ctx, image, { x, y, w, h }, ox = 0, oy = 0) {
  const under = ctx.getImageData(x, y, w, h), d = under.data, s = image.data;
  for (let row = 0, o = 0; row < h; row++) {
    for (let i = ((y - oy + row) * image.width + x - ox) * 4, end = i + w * 4; i < end; i += 4, o += 4) {
      const a = s[i + 3];
      if (!a) continue;
      const t = a / 255;
      d[o] = Math.round(d[o] + (s[i] - d[o]) * t);
      d[o + 1] = Math.round(d[o + 1] + (s[i + 1] - d[o + 1]) * t);
      d[o + 2] = Math.round(d[o + 2] + (s[i + 2] - d[o + 2]) * t);
    }
  }
  ctx.putImageData(under, x, y);
}

// A cells layer's characters of someone's own (cells: its map) laid over ctx for the Number palette to count: each cell's
// background in its top grid pixel and its ink in the bottom one, as writeBaseCells stores a pinned character, so art
// opened to edit counts the colors it counts drawn on top; a color that doesn't show (showsOnly) gives way to the other,
// as a pin's does (#seenPins). Each color as it shows, through the color adjustments, as paint is counted. A color left
// empty (null) shows what's under, so it's skipped.
function layCells(ctx, cells, params) {
  const { width: w, height: h } = ctx.canvas, image = ctx.getImageData(0, 0, w, h), d = image.data, shown = new Map();
  const put = (x, y, hex) => {
    if (!hex || x >= w || y >= h) return;
    let color = shown.get(hex);
    if (!color) shown.set(hex, color = effectiveColor(hex, params));
    const o = (y * w + x) * 4;
    d[o] = color.r; d[o + 1] = color.g; d[o + 2] = color.b; d[o + 3] = 255;
  };
  for (const [key, entry] of cells) {
    const own = ownEntry(entry, params.renderStyle);
    if (!own) continue;
    const { col, row } = parseKey(key), only = showsOnly(own.char);
    put(col, 2 * row, only === 'fg' ? own.fg : own.bg);
    put(col, 2 * row + 1, only === 'bg' ? own.bg : own.fg);
  }
  ctx.putImageData(image, 0, 0);
}

// Which of a character's two colors alone shows, when only one does: 'bg' for one with no ink (a space), 'fg' for one
// inked all over (█); null when both show. The Number palette counts only what shows.
function showsOnly(char) {
  const [top, bottom] = coverageOf(char);
  if (!top && !bottom) return 'bg';
  return top >= 1 && bottom >= 1 ? 'fg' : null;
}

// A rect ({ x, y, w, h }) of rows (RGBA bytes, rect.w wide) put into a width-wide image's bytes.
function putRows(target, width, rows, { x, y, w, h }) {
  for (let row = 0; row < h; row++) target.set(rows.subarray(row * w * 4, (row + 1) * w * 4), ((y + row) * width + x) * 4);
}

// A rect's rows of a width-wide image's bytes (as putRows takes them).
function rowsOf(data, width, { x, y, w, h }) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) out.set(data.subarray(((y + row) * width + x) * 4, ((y + row) * width + x + w) * 4), row * w * 4);
  return out;
}

// What Best match's or By shape's cells (Renderer #resolved) are worked out from, besides the picture and the palette:
// with a plugin solver (solverOf's), its ref, its script and its options too.
const resolvedKey = (params, cols, rows, plugin = solverOf(params)) => JSON.stringify([params.charMode, params.font, params.chars, params.solids, params.patternLight, params.dither, params.ditherStyle, params.renderStyle, cols, rows,
  plugin ? params.solver : null, plugin?.hash ?? null, plugin ? JSON.stringify(params.solverOptions) : null]);

// A cell beside the ones a walk lays where there's none (#solveUpper's neighbors): black, as the grid is past its edge.
const EMPTY_CELL = Object.freeze({ char: ' ', fg: { r: 0, g: 0, b: 0 }, bg: { r: 0, g: 0, b: 0 } });

// The plugin solver a By shape layer's params name, as the renderer can use it now: registered, and not failed
// (failSolver: the render that failed goes on with By shape), as { def, hash, pluginId }; else null, and By shape.
const solverOf = (params) => (params.charMode === 'shape' && params.solver && !failureOf(params.solver) ? solverFor(params.solver) : null);

// A run: work(), one of the renderer's ways to a plugin solver (the base's resolve with its cells under paint, a walk
// over the cells laid over others, a lone cell). marks() in it sets the hang mark (plugins/hangMark.js) the first time a
// plugin's script runs one way (what: a whole resolve, the cells under paint, the lower group's own characters under
// paint, the upper layers' cells; cell: the run's way for a cell, #pluginCell's) this visit, and
// the mark stays to the run's end, so a solver that hangs on any of the run's cells leaves it behind. Each way is its own
// first: one run first doesn't leave another unmarked. A solver's faults in the run (tally: results held to the set's
// first character) are told once, at its end (faultSolver), unless it threw.
// ponytail: the page has one mark, so two plugins first run in one run leave the later's, and a hang in the earlier
// blames it; the earlier is found by the hang after. A mark per plugin if that's ever seen.
const ran = new Set(); // what, plugin id and script hash
let run = null; // the run going on: { cell, marks (beginRun's, for endRun), faults: ref -> script hash }
// A generator run to its end: what it returns.
function drain(walk) {
  for (;;) {
    const { done, value } = walk.next();
    if (done) return value;
  }
}

function inRun(work, cell = 'cell') {
  if (run) return work();
  const own = (run = { cell, marks: [], faults: new Map() });
  let out;
  try {
    out = work();
  } finally {
    run = null;
    for (const mark of own.marks) endRun(mark);
  }
  for (const [ref, hash] of own.faults) faultSolver(ref, hash);
  return out;
}
const tally = (ref, hash, faults) => { if (faults && run) run.faults.set(ref, hash); };
function marks({ pluginId, hash }, what) {
  const key = `${what}\u0000${pluginId}\u0000${hash}`;
  if (!run || ran.has(key)) return;
  ran.add(key);
  run.marks.push(beginRun(pluginId));
}

// A resolve's cells, { out, gpu }: with no error carried from cell to cell the GPU's (ShapeMatcher,
// args) when it can match them, else the JavaScript's (js), gpu saying which. gpu given (an area):
// only that way, so the area's cells are the ones its grid's whole resolve would give, near-ties and
// all; null when the GPU made the grid and can't any more (its context lost), for a whole resolve.
function resolveBy(gpu, carries, js, ...args) {
  if (gpu !== false && !carries) {
    const out = ShapeMatcher.shared()?.resolve(...args);
    if (out) return { out, gpu: true };
    if (gpu) return null;
  }
  return { out: js(), gpu: false };
}

// A plugin solver's resolve as resolveBy makes it, its shader used once it agreed with its JavaScript: the first time it
// runs this visit (for the solver's ref and script, and each set it draws from: a shader can be right for one set and not
// another, its own characters' indexes moving when the set holds some), the two also resolve a test picture of 8 x 8
// cells (CHECK_SAMPLES) and are compared (disagreement). One that differs in more than a sixteenth of them (By shape's own shader tips a near-tie
// now and then), didn't build (ShapeMatcher's shaderProblem) or lost the context while it ran (a shader that never
// ends, stopped by the browser) is off for the visit, the plugin's row saying why (offShader), and the JavaScript's
// cells are used.
const shaderChecks = new Map(); // ref, hash and the glyphs' characters -> true once it agreed, false once it's off
function resolvePluginBy({ hash }, ref, gpu, carries, samples, cols, lines, matcher, o) {
  const at = `${ref}\u0000${hash}\u0000${matcher.glyphs.map((g) => g.char).join('')}`;
  const js = () => { // its faults tallied: the shader's cells have none to count
    const out = resolvePlugin(samples, cols, lines, matcher, o);
    tally(ref, hash, out.faults);
    return out;
  };
  const checks = !shaderChecks.has(at), lostBefore = checks && ShapeMatcher.shared()?.lost();
  const got = resolveBy(shaderChecks.get(at) === false ? false : gpu, carries, js, samples, cols, lines, matcher, o);
  if (!got || !checks) return got;
  const log = !got.gpu && ShapeMatcher.shared()?.shaderProblem(ref);
  const differ = got.gpu && disagreement(matcher, o);
  const lost = !lostBefore && ShapeMatcher.shared()?.lost();
  const why = log ? { log } : lost ? { lost: true } : differ && differ.count * 16 > differ.total ? differ : null;
  if (!why) {
    if (got.gpu) shaderChecks.set(at, true);
    return got;
  }
  shaderChecks.set(at, false);
  offShader(ref, why, hash);
  return got.gpu ? { out: js(), gpu: false } : got;
}

// The agreement check's picture: 8 x 8 cells of By shape's samples, a quarter each of hard edges at 0, 90, 45 and 135
// degrees (stripes, so most cells hold one, put off the samples' and cells' bounds), light over a colored gradient. A
// drawing's own cells can be plain (a photo's corner, a blank canvas), where a solver leaves everything to By shape and a
// shader wrong on edges would pass.
const CHECK = 8;
const CHECK_SAMPLES = (() => {
  const w = CHECK * SAMPLES.w, h = CHECK * SAMPLES.h, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const angle = [[0, 90], [45, 135]][y < h / 2 ? 0 : 1][x < w / 2 ? 0 : 1] * Math.PI / 180;
      const across = (x + 0.5) * Math.sin(angle) + (y + 0.5) * Math.cos(angle) + 0.37; // along the edges' normal
      const v = 24 + (x + y) * 1.4, light = Math.floor(across / 11.3) % 2 === 0;
      data.set(light ? [235, 228, 210, 255] : [v, v * 0.6, 255 - v, 255], (y * w + x) * 4);
    }
  }
  return data;
})();

// The test picture (CHECK_SAMPLES) by a plugin solver's shader and by its JavaScript, in the layer's characters, palette,
// options and dither: null when they agree, else { count, total, col, line }, the cells that differ and the first's place
// in it. Compared exactly: 32-bit floats can tip a near-tie, which the author finds by the place.
function disagreement(matcher, { strength, style }) {
  const w = CHECK, h = CHECK, crop = CHECK_SAMPLES;
  const gpu = ShapeMatcher.shared()?.resolve(crop, w, h, matcher, { strength, style });
  if (!gpu) return null;
  const js = resolvePlugin(crop, w, h, matcher, { strength, style }).cells;
  const same = (a, b) => a === b || (a.r === b.r && a.g === b.g && a.b === b.b);
  const differs = js.map((cell, i) => cell.char !== gpu.cells[i].char || !same(cell.fg, gpu.cells[i].fg) || !same(cell.bg, gpu.cells[i].bg));
  const first = differs.indexOf(true);
  return first < 0 ? null : { count: differs.filter(Boolean).length, total: w * h, col: first % w, line: Math.floor(first / w) };
}

// Whether two width-wide images' bytes agree over a rect.
function sameRows(a, b, width, { x, y, w, h }) {
  if (a.length !== b.length) return false;
  for (let row = y; row < y + h; row++) {
    for (let o = (row * width + x) * 4, end = o + w * 4; o < end; o++) if (a[o] !== b[o]) return false;
  }
  return true;
}

// Whether rect a lies inside rect b.
const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;

// The smallest rect holding rects a and b; an empty one (no width or height) adds nothing.
function union(a, b) {
  if (!a.w || !a.h) return b;
  if (!b.w || !b.h) return a;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

// A rect clipped to a w x h grid.
function clipped(rect, w, h) {
  const x = Math.max(0, rect.x), y = Math.max(0, rect.y);
  return { x, y, w: Math.max(0, Math.min(w, rect.x + rect.w) - x), h: Math.max(0, Math.min(h, rect.y + rect.h) - y) };
}

// The grid pixels (w x h) over a rect of a layer at k pixels per grid pixel.
function gridRectOf(rect, k, w, h) {
  const x = Math.floor(rect.x / k), y = Math.floor(rect.y / k);
  return clipped({ x, y, w: Math.ceil((rect.x + rect.w) / k) - x, h: Math.ceil((rect.y + rect.h) / k) - y }, w, h);
}

// The base layer at grid resolution over area (#baseGrid has the why of each step).
function baseGridPart(layer, params, palette, area, stored) {
  const k = layer.scale, w = area.w, h = area.h;
  const full = document.createElement('canvas');
  full.width = w * k;
  full.height = h * k;
  const fullCtx = ctx2d(full);
  fullCtx.drawImage(layer.canvas, area.x * k, area.y * k, w * k, h * k, 0, 0, w * k, h * k);
  const raw = fullCtx.getImageData(0, 0, w * k, h * k).data;
  const pixels = new ImageData(new Uint8ClampedArray(raw), w * k, h * k), d = pixels.data;
  if (transformsOn(params)) applyTransforms(d, params);
  if (palette) {
    const snapped = adjustedPixels(full, params);
    for (let i = 0; i < d.length; i += 4) {
      if (raw[i + 3] === 255) d.set(snapped.subarray(i, i + 3), i);
    }
  }
  let data;
  if (params.smoothing === 'low') {
    fullCtx.putImageData(pixels, 0, 0);
    const nearest = ctx2d(Object.assign(document.createElement('canvas'), { width: w, height: h }));
    nearest.imageSmoothingEnabled = false;
    nearest.drawImage(full, 0, 0, w * k, h * k, 0, 0, w, h);
    data = nearest.getImageData(0, 0, w, h);
  } else {
    data = averaged(d, w, h, k, params.smoothing === 'medium' ? 2 : 1);
  }
  if (stored) keepUniform(data, raw, w, h, k);
  return data;
}

// The base layer's own pixels (k a grid pixel) blended over samples (RGBA bytes, width wide, n a grid
// pixel each way) in area (grid pixels): each sample the alpha-weighted average of the layer pixels
// it covers, or the one it falls in when it covers none (k under n), through the color transforms.
// Worked out from the layer's bytes, not drawn scaled, so an area comes out as the whole would. own: samples are the
// layer's own, area's alone from data's corner, each its color and its coverage in alpha (#samplesAt).
function baseSamplesOver(data, width, layer, params, area, n, own = false) {
  const k = layer.scale;
  const lx = Math.floor(area.x * k), ly = Math.floor(area.y * k);
  const lw = Math.max(1, Math.ceil((area.x + area.w) * k) - lx), lh = Math.max(1, Math.ceil((area.y + area.h) * k) - ly);
  const d = ctx2d(layer.canvas).getImageData(lx, ly, lw, lh).data;
  if (transformsOn(params)) applyTransforms(d, params);
  // The layer pixels [from, to) a sample covers, across and down, from the area's corner.
  const spans = (start, count) => {
    const from = new Int32Array(count), to = new Int32Array(count);
    for (let i = 0; i < count; i++) {
      const s = start * n + i, a = Math.floor(s * k / n);
      from[i] = a; to[i] = Math.max(a + 1, Math.floor((s + 1) * k / n));
    }
    return { from, to };
  };
  const xs = spans(area.x, area.w * n), ys = spans(area.y, area.h * n);
  for (let j = 0; j < area.h * n; j++) {
    for (let i = 0; i < area.w * n; i++) {
      let r = 0, g = 0, b = 0, a = 0, count = 0;
      for (let y = ys.from[j]; y < ys.to[j]; y++) {
        for (let x = xs.from[i]; x < xs.to[i]; x++) {
          const o = ((y - ly) * lw + (x - lx)) * 4, al = d[o + 3];
          r += d[o] * al; g += d[o + 1] * al; b += d[o + 2] * al; a += al;
          count++;
        }
      }
      if (!a) continue;
      if (own) {
        const o = (j * width + i) * 4;
        data[o] = Math.round(r / a); data[o + 1] = Math.round(g / a); data[o + 2] = Math.round(b / a); data[o + 3] = Math.round(a / count);
        continue;
      }
      const alpha = a / count / 255, o = ((area.y * n + j) * width + area.x * n + i) * 4;
      data[o] = Math.round(Math.round(r / a) * alpha + data[o] * (1 - alpha));
      data[o + 1] = Math.round(Math.round(g / a) * alpha + data[o + 1] * (1 - alpha));
      data[o + 2] = Math.round(Math.round(b / a) * alpha + data[o + 2] * (1 - alpha));
      data[o + 3] = 255;
    }
  }
}

// The cells a side of an upper layer's tile of By shape samples (Renderer #samplesAt).
const TILE = 16;

// The color settings a layer is drawn with.
const COLOR_KEYS = ['brightness', 'contrast', 'saturation', 'hue', 'invert', 'colorize', 'colorizeStrength',
  'levelsBlack', 'levelsWhite', 'levelsMid', 'posterize', 'threshold', 'thresholdDark', 'thresholdLight'];

// RGBA pixels w*k x h*k averaged to w x h, a k x k block per pixel (every step-th pixel, as
// Canvas.drawManual samples), colors weighted by alpha so an empty pixel adds nothing.
function averaged(d, w, h, k, step) {
  const out = new ImageData(w, h), o = out.data, rowLength = w * k;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let sy = y * k; sy < (y + 1) * k; sy += step) {
        for (let sx = x * k; sx < (x + 1) * k; sx += step) {
          const i = (sy * rowLength + sx) * 4, al = d[i + 3];
          r += d[i] * al; g += d[i + 1] * al; b += d[i + 2] * al; a += al;
          n++;
        }
      }
      if (!a) continue;
      const j = (y * w + x) * 4;
      o[j] = Math.round(r / a); o[j + 1] = Math.round(g / a); o[j + 2] = Math.round(b / a); o[j + 3] = Math.round(a / n);
    }
  }
  return out;
}

// Where a k x k block of raw (w*k x h*k) is one color, that color in the w x h grid data.
function keepUniform(data, raw, w, h, k) {
  const rowLength = w * k, o = data.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const first = (y * k * rowLength + x * k) * 4;
      let uniform = true;
      for (let sy = y * k; uniform && sy < (y + 1) * k; sy++) {
        for (let sx = x * k; sx < (x + 1) * k; sx++) {
          const i = (sy * rowLength + sx) * 4;
          if (raw[i] !== raw[first] || raw[i + 1] !== raw[first + 1] || raw[i + 2] !== raw[first + 2] || raw[i + 3] !== raw[first + 3]) {
            uniform = false;
            break;
          }
        }
      }
      if (uniform) o.set(raw.subarray(first, first + 4), (y * w + x) * 4);
    }
  }
}
