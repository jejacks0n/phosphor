// The base layer's own pixels and pins: erasing (black, with a pinned space), flipping a cell's
// halves, and writing pixels. Base edits are exact: over the image as the pipeline shows it, never
// resampled or put through the effects. Each is part of the current edit; the caller commits it.
import { isCharPin, movePins, withPins, withoutPins } from '@/document/baseRecords.js';
import { BLANK, cellKey, parseKey } from '@/document/editCells.js';
import { ctx2d } from '@/lib/Canvas.js';
import { hex2rgb } from '@/lib/ColorUtils.js';
import { followCodes, forgetPastEdge, lineMoves, linesFollowed, pastEdge, roomOf, takePins } from '@/store/project/shared.js';

export const baseLayerActions = {
  // Erase the base in these cells: black, with a pinned space (and no 256-color index).
  eraseBase(cells) {
    if (!cells.length) return;
    const pixels = cells.flatMap(({ col, row }) => [{ x: col, y: 2 * row, hex: BLANK.bg }, { x: col, y: 2 * row + 1, hex: BLANK.bg }]);
    this.writeBase(pixels);
    this.setBaseRecords(withPins(this.baseRecords, cells.map(({ col, row }) => ({ col, row, char: ' ' }))));
    const { cols, rows } = this;
    this.recompose(pixels.filter(({ x, y }) => x < cols && y < rows)); // with their pins (the cells were rebuilt before them)
  },

  // Write whole cells into the base ({ col, row, char, fg, bg, fgIndex?, bgIndex? }): the background as the top pixel,
  // the foreground as the bottom one, and every character pinned with its colors' indexes. A character in a code's room
  // is a space in its colors, the base's own block (glyph: false, paint) left as it is (docs/model.md R19). Merge down
  // writes the base its own way (merging.js), carrying what a layer holds as it is (R19 says why).
  writeBaseCells(cells) {
    if (!cells.length) return;
    const room = roomOf(this);
    if (room) cells = cells.map((cell) => (cell.char && cell.char !== ' ' && cell.glyph !== false && room(cell.col, cell.row, cell.char) ? { ...cell, char: ' ' } : cell));
    const pixels = cells.flatMap(({ col, row, fg, bg }) => [{ x: col, y: 2 * row, hex: bg }, { x: col, y: 2 * row + 1, hex: fg }]);
    this.writeBase(pixels);
    this.setBaseRecords(withPins(this.baseRecords, cells));
    const { cols, rows } = this, inGrid = pixels.filter(({ x, y }) => x < cols && y < rows);
    // Shapes on the bottom draw a pin's look under them (docs/model.md R7), and writeBase drew them before the pins changed.
    if (this._shapeLayer?.drawsShapes) this.refreshCells(inGrid);
    else this.recompose(inGrid);
  },

  // Erase base pixels (the Pixel view, and the Soft Eraser): black. In Monochrome ASCII, where black can't show on a pin,
  // the pins go (takePins, docs/model.md R13); otherwise a pin left partly colored keeps its character, and one whose two
  // pixels are both black now is a pinned black space with no indexes, as eraseBase leaves it (R11).
  eraseBasePixels(pixels) {
    takePins(this, pixels);
    // A soft eraser's stamps (alpha under 1) lay the black as the Brush would lay it; the rest turn black at once.
    const soft = pixels.filter(({ alpha = 1 }) => alpha < 1);
    if (soft.length) this.paintBasePixels(soft.map(({ x, y, alpha }) => ({ x, y, ...hex2rgb(BLANK.bg), alpha })));
    if (soft.length < pixels.length) this.writeBase(pixels.filter(({ alpha = 1 }) => alpha >= 1).map(({ x, y }) => ({ x, y, hex: BLANK.bg })));
    const { pins, indexes } = this.baseRecords, { cols, rows } = this;
    const touched = new Map(pixels.map(({ x, y }) => [cellKey(x, y >> 1), { col: x, row: y >> 1 }]));
    const pinned = [...touched].filter(([key]) => pins.has(key) && !(pins.get(key) === ' ' && !indexes.has(key)));
    if (!pinned.length || !this.baseLayer) return;
    // The pinned cells' pixels read at once (a read a pixel stalled every eraser move over a file's characters).
    let c0 = Infinity, r0 = Infinity, c1 = -1, r1 = -1;
    for (const [, { col, row }] of pinned) { c0 = Math.min(c0, col); r0 = Math.min(r0, row); c1 = Math.max(c1, col); r1 = Math.max(r1, row); }
    const pixelAt = this.baseLayer.pixelsIn(c0, 2 * r0, c1, Math.min(rows - 1, 2 * r1 + 1));
    const black = (x, y) => { const p = pixelAt(x, y); return !!p && !p.r && !p.g && !p.b; };
    const spaces = pinned.filter(([, { col, row }]) => black(col, 2 * row) && (2 * row + 1 >= rows || black(col, 2 * row + 1)))
      .map(([, cell]) => ({ ...cell, char: ' ' }));
    if (!spaces.length) return;
    this.setBaseRecords(withPins(this.baseRecords, spaces));
    this.recompose(spaces.flatMap(({ col, row }) => [{ x: col, y: 2 * row }, { x: col, y: 2 * row + 1 }]).filter(({ x, y }) => x < cols && y < rows));
  },

  // Flip the base in these cells: swap each cell's two halves (background and foreground), every
  // pixel of each (basePixelsOf), so the flipped cell shows the colors it showed, swapped.
  flipBase(cells) {
    if (!cells.length) return;
    this.ensureLayer();
    this.beginEdit();
    const k = this.baseLayer.scale;
    for (const { col, row } of cells) {
      const cell = this.basePixelsOf({ c0: col, r0: row, c1: col, r1: row });
      const flipped = document.createElement('canvas');
      flipped.width = k;
      flipped.height = 2 * k;
      const ctx = ctx2d(flipped);
      ctx.drawImage(cell, 0, k, k, k, 0, 0, k, k);
      ctx.drawImage(cell, 0, 0, k, k, 0, k, k, k);
      this.baseLayer.pasteCells(flipped, col, row, 1, 1);
    }
    const { pins, indexes } = this.baseRecords; // a pinned cell's indexes swap with its halves
    const swapped = indexes.size ? cells.filter(({ col, row }) => indexes.has(cellKey(col, row))) : [];
    if (swapped.length) {
      this.setBaseRecords(withPins(this.baseRecords, swapped.map(({ col, row }) => {
        const { fgIndex, bgIndex } = indexes.get(cellKey(col, row));
        return { col, row, char: pins.get(cellKey(col, row)), fgIndex: bgIndex, bgIndex: fgIndex };
      })));
    }
    this.refreshCells(cells.flatMap(({ col, row }) => [{ x: col, y: 2 * row }, { x: col, y: 2 * row + 1 }]));
  },

  // Move a row of the base along from fromCol by delta cells (typing's Insert, Partial and Delete, as shiftCells moves
  // a layer's); what's pushed past the row's end is remembered, and comes back when the row moves left again
  // (pastEdge). With paint (Insert), every cell: its pixels as they show (the
  // picture's among them, as a moved selection's are), its pin and its indexes, and a cell nothing lands on is erased.
  // Without (Partial), the pinned characters alone, each with its cell's pixels: the base's other pixels stay, a
  // character moved onto them taking their place, and a cell one leaves has no pixels of the base's own and no pin, so
  // the picture shows there again. until: only the cells before it move, onto the cells from it a right shift covers,
  // and nothing goes past the edge or comes back (the row's end by default).
  shiftBaseCells(row, fromCol, delta, { paint = false, until = this.cols } = {}) {
    const { cols } = this, { pins, indexes } = this.baseRecords, c0 = Math.max(0, Math.min(fromCol, fromCol + delta));
    if (!delta || c0 >= cols || (delta < 0 && fromCol < 1)) return;
    const key = (col) => cellKey(col, row), left = [], landed = []; // the cells that move or are covered; [to, from]
    for (let col = c0; col < Math.min(until, cols); col++) {
      if (!paint && !pins.has(key(col))) continue;
      left.push(col);
      if (col >= fromCol && col + delta < cols) landed.push([col + delta, col]);
    }
    // Past the edge (pastEdge): a left shift brings back what a right shift pushed there, to the row's last cells: with
    // paint, each cell as it was; without, the pinned characters alone, each with its cell's pixels.
    const { was, keep } = until < cols ? { was: [], keep() {} } : pastEdge(this, row, 'base'); // its own, whatever's in use (relay)
    const back = delta < 0 ? was.slice(0, -delta).flatMap((slot, i) => (slot && (paint || slot.pin != null) ? [{ col: cols + delta + i, ...slot }] : [])) : [];
    if (delta < 0 && was.length) keep(was.slice(-delta));
    if (!left.length && !back.length) return;
    this.ensureLayer();
    this.beginEdit();
    const k = this.baseLayer.scale, span = { c0, r0: row, c1: cols - 1, r1: row };
    const own = this.baseLayer.copyCells(span), shown = this.basePixelsOf(span), ctx = ctx2d(own);
    ctx.imageSmoothingEnabled = false;
    if (delta > 0) { // the cells this pushes past the edge, as they show, each with its pin
      keep([...Array.from({ length: delta }, (_, i) => {
        const col = cols - delta + i;
        if (col < fromCol || !left.includes(col)) return null;
        const pixels = Object.assign(document.createElement('canvas'), { width: k, height: 2 * k });
        ctx2d(pixels).drawImage(shown, (col - c0) * k, 0, k, 2 * k, 0, 0, k, 2 * k);
        return { pin: pins.get(key(col)) ?? null, index: indexes.get(key(col)), glyph: isCharPin(this.baseRecords, key(col)), pixels };
      }), ...was]);
    }
    for (const col of left) ctx.clearRect((col - c0) * k, 0, k, 2 * k);
    for (const [to, col] of landed) {
      ctx.clearRect((to - c0) * k, 0, k, 2 * k);
      ctx.drawImage(shown, (col - c0) * k, 0, k, 2 * k, (to - c0) * k, 0, k, 2 * k);
    }
    for (const { col, pixels } of back) {
      ctx.clearRect((col - c0) * k, 0, k, 2 * k);
      ctx.drawImage(pixels, 0, 0, pixels.width, pixels.height, (col - c0) * k, 0, k, 2 * k);
    }
    this.baseLayer.pasteCells(own, c0, row, cols - c0, 1);
    const moved = [
      ...landed.filter(([, col]) => pins.has(key(col))).map(([to, col]) => ({ col: to, row, char: pins.get(key(col)), glyph: isCharPin(this.baseRecords, key(col)), ...indexes.get(key(col)) })),
      ...back.filter(({ pin }) => pin != null).map(({ col, pin, index, glyph = false }) => ({ col, row, char: pin, glyph, ...index })),
    ];
    const lands = new Set([...landed.map(([to]) => to), ...back.map(({ col }) => col)]);
    const touched = [...new Set([...left, ...lands])];
    this.setBaseRecords(withPins(withoutPins(this.baseRecords, touched.map((col) => ({ col, row }))), moved));
    this.refreshCells(Array.from({ length: cols - c0 }, (_, i) => [{ x: c0 + i, y: 2 * row }, { x: c0 + i, y: 2 * row + 1 }]).flat());
    if (paint) this.eraseBase(left.filter((col) => !lands.has(col)).map((col) => ({ col, row })));
  },

  // A line or column of the base put in at row or col (delta 1) or taken out there (-1): insertLine and the others with the
  // base picked. As Insert typing moves a row (shiftBaseCells with paint), every cell from there on moves, its pixels as
  // they show (the picture's among them, as a moved selection's are), its pin and its indexes; what's pushed past the
  // grid's edge goes, and the line or column left behind is erased, black with a pinned space. True once done (an artist's
  // is refused: HOST_ONLY_ACTIONS). Part of the current edit; the caller commits it.
  shiftBaseLines(row, delta) { return shiftBase(this, lineMoves(this, 'row', row, delta)); },
  shiftBaseColumns(col, delta) { return shiftBase(this, lineMoves(this, 'col', col, delta)); },

  // Paint grid pixels ({ x, y, r, g, b, alpha }) onto the base's own pixels at an opacity, stacking or not, as a cells
  // layer's paint goes (PaintLayer.paint): the Brush with the base picked. Off-grid ones are skipped.
  paintBasePixels(pixels, opacity = 100, stack = false) {
    const { cols, rows } = this;
    const inGrid = pixels.filter(({ x, y }) => x >= 0 && y >= 0 && x < cols && y < rows);
    if (!inGrid.length) return;
    this.ensureLayer();
    this.beginEdit();
    this.baseLayer.paint(inGrid, opacity, stack);
    dropIndexes(this, inGrid);
    this.refreshCells(inGrid);
  },

  // Set base pixels ({ x, y, hex } in grid pixels; off-grid ones are skipped) and show them.
  writeBase(pixels) {
    const { cols, rows } = this; // read once: a store getter per pixel adds up over a fill
    const inGrid = pixels.filter(({ x, y }) => x >= 0 && y >= 0 && x < cols && y < rows);
    if (!inGrid.length) return;
    this.ensureLayer();
    this.beginEdit();
    this.baseLayer.erase(inGrid); // so a pixel left part-covered by a merge is replaced, not blended
    this.baseLayer.paint(inGrid.map(({ x, y, hex }) => ({ x, y, ...hex2rgb(hex), alpha: 1 })));
    dropIndexes(this, inGrid);
    this.refreshCells(inGrid);
  },
};

// The base with lineMoves' moves made (shiftBaseLines, shiftBaseColumns).
function shiftBase(project, moves) {
  if (!moves.length) return false;
  project.ensureLayer();
  project.beginEdit();
  forgetPastEdge(project);
  followCodes(project, linesFollowed(project, moves));
  const k = project.baseLayer.scale, pixels = [], left = [];
  for (const { span, from, dx, dy } of moves) {
    const w = span.c1 - span.c0 + 1, h = span.r1 - span.r0 + 1;
    const block = Object.assign(document.createElement('canvas'), { width: w * k, height: 2 * h * k });
    if (from) {
      const ctx = ctx2d(block);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(project.basePixelsOf(from), (from.c0 + dx - span.c0) * k, 2 * (from.r0 + dy - span.r0) * k);
    }
    project.baseLayer.pasteCells(block, span.c0, span.r0, w, h);
    for (let row = span.r0; row <= span.r1; row++) {
      for (let x = span.c0; x <= span.c1; x++) pixels.push({ x, y: 2 * row }, { x, y: 2 * row + 1 });
      if (dx) left.push({ col: dx > 0 ? span.c0 : span.c1, row });
    }
    if (dy) for (let col = span.c0; col <= span.c1; col++) left.push({ col, row: dy > 0 ? span.r0 : span.r1 });
  }
  project.setBaseRecords(movePins(project.baseRecords, moves));
  project.refreshCells(pixels);
  project.eraseBase(left);
  return true;
}

// Pixels written over a pinned cell's half drop that color's 256-color index: it's the pixel's own color now (the Brush
// paints 0's black, never 16's).
function dropIndexes(project, pixels) {
  const { pins, indexes } = project.baseRecords;
  if (!indexes.size) return;
  const left = new Map();
  for (const { x, y } of pixels) {
    const key = cellKey(x, y >> 1), kept = left.get(key) ?? indexes.get(key);
    if (kept) left.set(key, { ...kept, [y % 2 ? 'fgIndex' : 'bgIndex']: undefined });
  }
  if (left.size) project.setBaseRecords(withPins(project.baseRecords, [...left].map(([key, kept]) => ({ ...parseKey(key), char: pins.get(key), ...kept }))));
}
