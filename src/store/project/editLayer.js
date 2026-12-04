// The edit layer: painting and erasing paint, edit cells, typing (with the terminal's rules for wide
// characters), flipping a cell's colors, and clearing the layer. Owns _typingNow (a keystroke is
// being applied), _typingTimer (the pause that ends a typing run) and _recentered (the columns the last keystroke's
// text moved as its centered row centered again: recentered). With the base picked (onBottom)
// it all goes on the base: a cell written as it then shows (completeAt, writeBaseCells), paint as base
// pixels, and a row pushed along by typing as shiftBaseCells moves it.
import { cellKey, parseKey, withCellEdit, mergeEntry, withoutCells, shiftRow, moveCells, isFrozen, isLaid, isPaintBlock, ownEntry } from '@/document/editCells.js';
import { overwritesAll } from '@/document/wideChars.js';
import { EMPTY_STATE, cutKey } from '@/document/frames.js';
import { isShapeKey } from '@/document/shapes.js';
import { keyLayer } from '@/document/layerInfo.js';
import { isCharPin } from '@/document/baseRecords.js';
import { ctx2d } from '@/lib/Canvas.js';
import { bakedEntry, blockOver, cellIndex, cellsOfPixels, charRowsOf, isSolidGlyph, opensToPaint, shadeStep, showsChar } from '@/lib/Cells.js';
import { cellWidth } from '@/lib/CharWidth.js';
import { fitFont } from '@/lib/BitmapFont.js';
import { goodCodeText } from '@/lib/codeCheck.js';
import { hex2rgb, rgb2hex } from '@/lib/ColorUtils.js';
import { heldIn, rowShifted } from '@/lib/codes.js';
import { CENTER, laidOut, stopOf } from '@/lib/codeLayout.js';
import { useWorkspaceStore } from '@/store/WorkspaceStore.js';
import { TYPING_PAUSE_MS, bytesHeld, followCodes, forgetPastEdge, laidStays, lineMoves, linesFollowed, onBottom, over, ownHalves, pastEdge, readsOf, refusedHidden, refusedNoCells, relaid, relay, roomOf, takePins, ownColored } from '@/store/project/shared.js';
import { toast } from '@/composables/useToast';
import { t } from '@/i18n';

// A typed character with the colors it's typed in. A space has no ink, so it takes the background alone: the cell keeps
// the foreground it had (on the base that's its lower pixel, which the PIXEL view shows; on a layer a color no one sees
// till Merge down brings it out).
const typed = (char, attrs) => (char.trim() ? { char, ...attrs } : { char, ...attrs, fg: undefined, fgIndex: undefined });

// The writes a mirror mark repeats on the other side, and what their first argument holds (combineActions.js mirrored).
// flipCell isn't one: it's a toggle, and mirrors itself.
export const MIRRORED = {
  paintStroke: 'pixels', paintEditPixels: 'pixels', putEditPixels: 'pixels', eraseEditPixels: 'pixels', colorsOnlyCells: 'pixels',
  shadeCells: 'pixels', inkCells: 'pixels', writeEditCells: 'cells', writeBlocks: 'cells', clearEditCells: 'cells',
};

export const editLayerActions = {
  paintEditPixels(pixels, opacity = 100, stack = false) {
    if (!pixels.length || !this.renderer.outputCanvas || refusedNoCells(this, { toast: false })) return; // no cells layer has the fields
    if (onBottom(this)) {
      takePins(this, pixels);
      return this.paintBasePixels(pixels, opacity, stack);
    }
    this.ensureLayer();
    this.beginEdit();
    unfreeze(this, pixels, { painted: true });
    this.noteDrawn(pixels);
    this.paintLayer.paint(pixels, opacity, stack);
    this.hasPaint = this.paintLayer.hasPaint;

    this.refreshEdit(pixels);
  },

  // Paint grid pixels ({ x, y, alpha }) in color (default: the foreground color) at the caller's opacity, building up
  // or not (stack): the tool's own, never the Brush's for another tool (#304); naming none is 100%, building up, as a
  // layer above lays over see-through paint. blockChars (the Pencil's and Brush's Half-block, ANSI view)
  // makes each cell painted a ▄ first, which the paint colors half by half, instead of showing through
  // the cell's own character; 'plain' (their Colors only, in either view) only the cells colorsOnlyCells says.
  paintStroke(pixels, color, { blockChars = false, opacity = 100, stack = true } = {}) {
    const workspace = useWorkspaceStore();
    const { r, g, b } = hex2rgb(color ?? workspace.editFgColor);
    const { cols, rows } = this; // read once: a store getter per pixel adds up over a fill
    const inGrid = pixels.filter(({ x, y }) => x >= 0 && y >= 0 && x < cols && y < rows);
    if (blockChars === 'plain') this.colorsOnlyCells(inGrid);
    else if (blockChars) this.writeBlocks(cellsOfPixels(inGrid, cols, rows).filter(({ col, row }) => !isPaintBlock(this.editCellAt(col, row)))); // a block already; a frozen ▄ is a frozen cell (R5)
    this.paintEditPixels(inGrid.map(({ x, y, alpha }) => ({ x, y, alpha, r, g, b })), opacity, stack);
  },

  // Colors only's cells (docs/model.md R5, R2), before paint is laid at grid pixels ({ x, y }, on the grid): the Brush's
  // and Pencil's (paintStroke's 'plain'), and a plugin brush's, whose paint shows as theirs does (tools/pluginBrush.js).
  // Each cell the pixels reach that shows no character in ANSI (showsNoChar: a blank canvas's, in its own background
  // color) as the stroke first reaches it becomes a bare ▄, so the paint doesn't bring a hidden one out (a cell the
  // stroke itself paints into one color stays as it was), and so does a frozen cell. The same cells take it whichever
  // view and art style the stroke is laid in; the ▄ shows in ANSI alone (editCells.js shownEntry, and the base's ▄ pins:
  // Renderer.pinAt), and in ASCII the paint is converted with the ASCII characters. Part of the current edit (begun here
  // when a cell changes); the caller lays the paint and commits.
  colorsOnlyCells(pixels) {
    const { cols, rows } = this;
    let cells = cellsOfPixels(pixels, cols, rows).filter(({ col, row }) => !isPaintBlock(this.editCellAt(col, row))); // a block already; a frozen ▄ is a frozen cell (R5)
    if (!cells.length) return;
    if (!refusedNoCells(this, { toast: false })) {
      this.ensureLayer();
      this.beginEdit();
    }
    const seen = this._stroke && (this._stroke.plainSeen ??= new Set());
    // A cell the converter drew is paint to Colors only and gets no ▄ (one would outlast a change of how characters
    // are chosen): the paint becomes the characters the layer's settings choose over the pixels under it (R7), the
    // base's Random among them, so a stroke on a blank canvas shows Random's characters. A pinned character (the
    // base), or a cell of the layer's own, is someone's own (R5); over one under the layer the paint shows as R2 has
    // it, with no entry. Inside an art layer every cell is someone's own, and the rule below holds.
    const converted = this._artInside ? null : (key) => !(onBottom(this) ? this.baseRecords.pins : this.editCells).has(key);
    cells = !seen ? [] : cells.filter(({ col, row }) => {
      const key = cellKey(col, row), first = !seen.has(key), cell = this.cells[cellIndex(col, row, cols)];
      seen.add(key);
      if (!first || !cell || converted?.(key)) return false;
      // docs/model.md R5 (a frozen cell is paint) and R2 (a character with nothing to tint)
      return isFrozen(this.editCellAt(col, row)) || (ownColored(this, col, row) ? opensToPaint(cell, this.renderStyle) : showsNoChar(this, col, row, cell));
    });
    // A cell of the layer's own with colors shows them itself, and a ▄ with colors of its own isn't a paint block
    // (ASCII would show it): its colors go into paint, as it showed (unlockCells), and the ▄ has none.
    this.unlockCells(cells.filter(({ col, row }) => ownColored(this, col, row)));
    const bottom = onBottom(this);
    this.writeEditCells(cells.map((c) => ({ ...c, attrs: bottom ? baseBlock(this, c.col, c.row) : { char: '▄' } })));
  },

  // Draw with: Shade (docs/model.md R16), the Pencil's and Brush's in the ANSI view: each cell the grid pixels ({ x, y })
  // reach steps once a stroke (its shadeSeen, as Colors only's plainSeen), as shadeStep has it from what the cell shows
  // (cells, the colors as shown): on, ░ ▒ ▓ █ in the foreground color; back, the other way to a space. Written as
  // typing writes, characters of someone's own (pins on the base) over the paint: a step keeps the cell's colors (its
  // char alone, or the colors it showed where the layer's paint tinted it), a fresh ░ takes the foreground over the background the cell shows (blockOver: a solid glyph's top half,
  // a textured one's background; stored, as storedLookAt reads it). Part of the current edit; the caller commits. Without
  // iCE colors a shade on a bright background blinks (R14), which the first such stroke in a drawing says.
  shadeCells(pixels, { back = false } = {}) {
    const { cols, rows } = this;
    const reached = cellsOfPixels(pixels.filter(({ x, y }) => x >= 0 && y >= 0 && x < cols && y < rows), cols, rows);
    if (!reached.length || refusedNoCells(this, { toast: false })) return;
    this.ensureLayer();
    this.beginEdit();
    const seen = this._stroke && (this._stroke.shadeSeen ??= new Set());
    if (!seen) return;
    const { fg, fgIndex } = useWorkspaceStore().typingAttrs(), params = this.processParams;
    // Monochrome ASCII shows every character in the one ink, on black: any shade is in it, and a space isn't.
    const mono = this.renderStyle === 'ascii', ink = this.renderer.effective(fg, params, fgIndex).hex.toLowerCase(), bright = this.blinkingBackgrounds;
    const list = [];
    let blinks = false;
    for (const { col, row } of reached) {
      const key = cellKey(col, row), cell = this.cells[cellIndex(col, row, cols)];
      if (seen.has(key) || !cell || cell.wide === 'trail') continue;
      seen.add(key);
      const block = blockOver(cell), solid = isSolidGlyph(cell.char) && block.fg.hex === block.bg.hex; // all one color
      const step = shadeStep(cell.char, { ink: mono ? !!cell.char.trim() : (solid ? block.fg : cell.fg).hex.toLowerCase() === ink, solid, back });
      if (!step) continue;
      // A step keeps the cell's colors, but where the layer's own paint tints it (R2) the paint goes with the write, so the
      // colors it showed go in with the character.
      const tinted = !step.fresh && !onBottom(this) && this.cellHasPaint(col, row) && this.storedLookAt(col, row);
      const attrs = step.fresh ? { char: step.char, fg, fgIndex, bg: blockOver(this.storedLookAt(col, row)).bg } : tinted ? { char: step.char, fg: tinted.fg, bg: tinted.bg } : { char: step.char };
      list.push({ col, row, attrs });
      blinks ||= step.char.trim() && bright?.has((step.fresh ? block.bg : cell.bg).hex.toLowerCase());
    }
    this.writeEditCells(list, { clearPaint: true });
    if (blinks && this._shadeBlinkSaid !== this.documentId) { // once a drawing: a ramp is many strokes
      this._shadeBlinkSaid = this.documentId;
      toast(t('tools.drawWith.shadeBlinks'));
    }
  },

  // Draw with: Ink only (docs/model.md R17), the Pencil's and Brush's in the ANSI view: Set FG along a stroke. Each cell the
  // grid pixels ({ x, y }) reach that shows a character with ink to tint (R2's: not opensToPaint, read from what shows)
  // takes the foreground color as Set FG gives it (recolorCells) on the layer in use, once a stroke (its inkSeen, as
  // Shade's shadeSeen), except that a Color ASCII pin showing a background keeps it; every other cell is left alone. Part
  // of the current edit; the caller commits.
  inkCells(pixels) {
    const { cols, rows } = this;
    const reached = cellsOfPixels(pixels.filter(({ x, y }) => x >= 0 && y >= 0 && x < cols && y < rows), cols, rows);
    if (!reached.length || refusedNoCells(this, { toast: false })) return;
    this.ensureLayer();
    this.beginEdit();
    const seen = this._stroke && (this._stroke.inkSeen ??= new Set());
    if (!seen) return;
    const inked = reached.filter(({ col, row }) => {
      const key = cellKey(col, row), cell = this.cells[cellIndex(col, row, cols)];
      if (seen.has(key)) return false;
      seen.add(key);
      return !!cell && cell.wide !== 'trail' && !opensToPaint(cell, this.renderStyle) && showsOwnLook(this, col, row);
    });
    const { editFgColor: fg, editFgIndex: fgIndex } = useWorkspaceStore();
    if (inked.length) this.recolorCells(inked.map(({ col, row }) => ({ x: col, y: row })), [this.editId], { fg, fgIndex }, { keepShownBg: true });
  },

  // Cells of the layer in use ([{ col, row }]) turned into paint: a cell with colors of its own has the two halves it
  // shows (ownHalves) laid as opaque paint, a frozen cell has its paint under it already (docs/model.md R3), and the entry
  // goes. What Colors only does to a frozen cell (R5) and to a cell with colors of its own that shows no character (R2).
  // Not on the base.
  unlockCells(cells) {
    if (!cells.length || onBottom(this)) return;
    const { rows } = this, colored = cells.filter(({ col, row }) => !isFrozen(this.editCellAt(col, row)));
    this.putEditPixels(colored.flatMap(({ col, row }) => ownHalves(this, col, row).map((color, k) => ({ x: col, y: 2 * row + k, ...color, a: 1 }))).filter(({ y }) => y < rows));
    this.clearEditCells(cells);
  },

  // Cells ([{ col, row }]) made paint blocks, bare ▄s, for paint laid next to color (Half-block, and the Shape tool's
  // Write block glyphs). The character goes and its foreground with it; a ▄ that kept a typed line's foreground was a
  // character of the layer's own, so its bottom half showed that color under paint on the top half, a whole cell where
  // the stroke drew half of one. A background of the cell's own stays: it goes into paint in both halves, under the
  // layer's paint there, as the cell showed it. A frozen cell's paint is under it already. On the base a pinned
  // character's colors are its two pixels, its foreground the lower one, so its block takes its background in both
  // (blockOver: a solid glyph, a ▄ among them, keeps its halves); a cell the converter drew keeps the halves it had.
  writeBlocks(cells) {
    if (onBottom(this)) {
      return this.writeEditCells(cells.map((c) => ({ ...c, attrs: baseBlock(this, c.col, c.row) })));
    }
    const { rows } = this, backed = cells.filter(({ col, row }) => this.editCellAt(col, row)?.bg && !isFrozen(this.editCellAt(col, row)));
    this.putEditPixels(backed.flatMap(({ col, row }) => [0, 1].map((k) => {
      const bg = hex2rgb(this.editCellAt(col, row).bg), paint = this.paintLayer?.pixelAt(col, 2 * row + k);
      return { x: col, y: 2 * row + k, ...(paint ? over(bg, paint) : bg), a: 1 };
    })).filter(({ y }) => y < rows));
    this.writeEditCells(cells.map((c) => ({ ...c, attrs: { char: '▄', fg: null, bg: null } })));
  },

  // Set the picked layer's paint at grid pixels ({ x, y, r, g, b, a }, a 0..1) to exactly those colors and alphas,
  // whatever was there (Retouch on a layer's own paint). Not on the base, whose pixels are all opaque.
  putEditPixels(pixels) {
    if (!pixels.length || !this.renderer.outputCanvas || onBottom(this) || refusedNoCells(this, { toast: false })) return;
    this.ensureLayer();
    this.beginEdit();
    unfreeze(this, pixels, { painted: true });
    this.noteDrawn(pixels);
    this.paintLayer.put(pixels);
    this.hasPaint = this.paintLayer.hasPaint;
    this.refreshEdit(pixels);
  },

  eraseEditPixels(pixels) {
    if (!pixels.length || !this.renderer.outputCanvas || refusedNoCells(this, { toast: false })) return;
    if (onBottom(this)) return this.eraseBasePixels(pixels);
    this.ensureLayer();
    this.beginEdit();
    unfreeze(this, pixels);
    this.paintLayer.erase(pixels);

    this.refreshEdit(pixels);
  },

  // Set (string), clear (null) or keep (undefined) a cell's edit-cell char/fg/bg.
  editCell(col, row, attrs) {
    if (refusedNoCells(this, { toast: false })) return;
    if (onBottom(this)) return writeOnBottom(this, [{ col, row, attrs }]);
    this.ensureLayer();
    this.beginEdit();
    const pixels = [{ x: col, y: 2 * row }, { x: col, y: 2 * row + 1 }];
    this.noteDrawn(pixels);
    this.setEditCells(withCellEdit(this.editCells, col, row, attrs), [cellKey(col, row)]);
    this.recomposeEdit(pixels);
  },

  // Typing: one undo entry per keystroke. Typed cells sit above paint (the last edit wins). A
  // two-column character takes the cell to its right too, so there's no room for one in the last
  // column: false, and nothing is typed. mode (workspace.typingMode): 'overwrite' replaces the cell; 'insert' pushes
  // the rest of the row right first, its characters and its paint; 'partial' its characters alone (shiftCells), up to
  // the next @POS:@ with room on a row laid out (stopOf). A code's room is the board's (docs/model.md R19): Overwrite
  // there, or a shift that would leave the character or one it pushes in a code's cells (takesRoom), is refused, said,
  // and null; typed at a code's first cell, Insert and Partial put it in before the code, which moves along. A centered
  // row centers again (recentered).
  typeAt(col, row, char, attrs, { mode = 'overwrite' } = {}) {
    this._recentered = 0;
    if (this.drawingFont) char = fitFont(char, this.drawingFont); // only what the drawing's font holds
    const width = cellWidth(char);
    if (refusedNoCells(this, { toast: false })) return null; // no cells layer to type on (typeLines says so)
    if (width === 2 && col === this.cols - 1) return false;
    const until = mode === 'overwrite' ? null : stopAt(this, row, col, width);
    if (until === null && roomOf(this)?.(col, row, char)) {
      toast(t('codes.cellTaken'));
      return null;
    }
    if (until !== null && takesRoom(this, row, col, width, until, mode === 'insert', width)) return null;
    this.typing(() => {
      if (mode !== 'overwrite') this.shiftCells(row, col, width, { paint: mode === 'insert', until, typed: true });
      this.writeAt(col, row, typed(char, attrs));
      this._recentered = recentered(this, row, col);
    });
    return true;
  },

  // Write a typed cell over any paint; the half of a wide character it breaks becomes a space
  // (writeEditCells).
  writeAt(col, row, attrs) {
    this.writeEditCells([{ col, row, attrs }], { clearPaint: true });
  },

  // Backspace over a wide character takes all of it: the columns the cursor moves back (0 at the
  // row's start, or refused where it would take a code's room: takesRoom). In Overwrite mode it leaves a space; in the
  // others it pulls the rest of the row left, as typing there pushes it right.
  backspaceAt(col, row, attrs, { mode = 'overwrite' } = {}) {
    this._recentered = 0;
    if (col < 1) return 0;
    const target = this.cells[cellIndex(col - 1, row, this.cols)]?.wide === 'trail' ? col - 2 : col - 1;
    const k = col - target, until = mode === 'overwrite' ? col : stopAt(this, row, col, -k);
    if (takesRoom(this, row, col, -k, until, mode === 'insert')) return 0;
    this.typing(() => {
      if (mode !== 'overwrite') this.shiftCells(row, col, -k, { paint: mode === 'insert', until });
      else this.writeAt(target, row, typed(' ', attrs));
      this._recentered = recentered(this, row, target);
    });
    return k;
  },

  // Delete on a wide character takes all of it. It pulls the rest of the row left in every mode: its characters, and
  // in Insert mode its paint too. True, false where it would take a code's room (takesRoom), undefined while paused.
  deleteAt(col, row, { mode = 'overwrite' } = {}) {
    this._recentered = 0;
    const k = this.cells[cellIndex(col, row, this.cols)]?.wide === 'lead' ? 2 : 1, until = stopAt(this, row, col + k, -k);
    if (takesRoom(this, row, col + k, -k, until, mode === 'insert')) return false;
    this.typing(() => {
      this.shiftCells(row, col + k, -k, { paint: mode === 'insert', until });
      this._recentered = recentered(this, row, col);
    });
    return true;
  },

  // Lines and columns (Edit mode's Alt+arrows, Moebius's Insert Row and the rest): a line put in at row, pushing the lines
  // from there down, or taken out, pulling the ones below up; a column the same, right and left. Each moves everything the
  // picked layer has, and only that layer, as Insert typing moves a row (shiftCells with paint): every entry and the paint,
  // on the base every cell's pixels and pin (shiftBaseLines, shiftBaseColumns). The grid keeps its size, what's pushed past
  // the bottom or right edge goes, and the layer's memory of what typing pushed past the edge goes too (forgetPastEdge).
  // One undo step each, and in a room an edit like any other; the cursor stays where it is. False when refused: no cells
  // layer, a hidden one (with its toast), a line or column off the grid, or the base for an artist; paused, the guard's
  // undefined. Inside an art layer one too big is refused after it's made (commitArt, with its toast), and that's true.
  insertLine(row) { return lineStep(this, 'row', row, 1); },
  deleteLine(row) { return lineStep(this, 'row', row, -1); },
  insertColumn(col) { return lineStep(this, 'col', col, 1); },
  deleteColumn(col) { return lineStep(this, 'col', col, -1); },

  // A run of typing is one undo step (editRun).
  typing(fn) {
    if (refusedNoCells(this, { toast: false })) return;
    this.ensureLayer();
    this.editRun(() => {
      if (this._stroke && !this._stroke.typing) this._stroke.cursor = useWorkspaceStore().textCursor; // where undo puts it back
      fn();
    });
  },

  // A run of small edits as one undo step (typing; a shape option's key nudges, tools/vshape.js): fn's edit joins the
  // run's stroke, which stays open across them (its typing says it's a run's) and is committed after a pause, by any
  // other edit (beginEdit), or by undo/redo/save (commitPending). With fn changing nothing, the edit open now becomes a
  // run's.
  editRun(fn) {
    this._typingNow = true;
    try {
      this.beginEdit();
      fn();
    } finally {
      this._typingNow = false;
    }
    if (this._stroke) this._stroke.typing = true;
    clearTimeout(this._typingTimer);
    this._typingTimer = setTimeout(() => {
      if (this._stroke?.typing) this.commitEdit();
    }, TYPING_PAUSE_MS);
  },

  // Move a row along from fromCol by delta cells (typing's Insert, Partial and Delete); what's pushed past the row's
  // end is remembered, and comes back when the row moves left again (pastEdge). Without paint (Partial, and Delete in
  // Overwrite), its characters of someone's own: paint stays where
  // it is, and so does what's paint to it (a paint block, a frozen cell: docs/model.md R1), a character moved onto it
  // taking its place. With paint (Insert), everything the layer has there: every entry, and the paint. On the base,
  // shiftBaseCells. until: only the cells before it move (shiftRow), and nothing goes past the edge or comes back. typed:
  // a character goes in at fromCol (typeAt), so a code there moves along (shifted).
  shiftCells(row, fromCol, delta, { paint = false, until = this.cols, typed = false } = {}) {
    // The kept codes on the cells that move go with them, and the one at until, and a laid code's (shifted).
    followCodes(this, (codes, own, good) => shifted(this, codes, row, fromCol, delta, until, own, good, typed ? fromCol : null), shiftOwn(this, paint));
    if (onBottom(this)) return this.shiftBaseCells(row, fromCol, delta, { paint, until });
    const stays = [];
    for (const [key, entry] of paint ? [] : this.editCells) {
      const at = parseKey(key);
      if (at.row === row && at.col >= fromCol + Math.min(delta, 0) && at.col < until + Math.max(delta, 0) && !ownEntry(entry, this.renderStyle)) stays.push([key, entry]);
    }
    const from = stays.length ? withoutCells(this.editCells, stays.map(([key]) => parseKey(key))) : this.editCells;
    let moved = shiftRow(from, row, fromCol, delta, this.cols, until);
    // Past the edge (pastEdge): a right shift's last cells are remembered, each with its paint when the paint moves too,
    // and a left shift brings back as many: with paint, the cell as it was; without, a character of someone's own alone.
    const { cols } = this, { was, keep } = until < cols ? { was: [], keep() {} } : pastEdge(this, row), back = [], cellAt = (col) => ({ c0: col, r0: row, c1: col, r1: row });
    if (delta > 0) {
      keep([...Array.from({ length: delta }, (_, i) => {
        const col = cols - delta + i, falls = col >= fromCol, entry = falls ? from.get(cellKey(col, row)) ?? null : null;
        const own = paint && falls && this.paintLayer?.hasPaintIn(cellAt(col)) ? this.paintLayer.copyCells(cellAt(col)) : null;
        return entry || own ? { entry, paint: own } : null;
      }), ...was]);
    } else if (was.length && fromCol >= 1) {
      was.slice(0, -delta).forEach((slot, i) => {
        const col = cols + delta + i;
        if (slot?.entry && (paint || ownEntry(slot.entry, this.renderStyle))) {
          if (moved === from) moved = new Map(from); // shiftRow moved nothing on the grid: the map is still the caller's
          moved.set(cellKey(col, row), slot.entry);
        }
        if (paint && slot?.paint) back.push({ col, paint: slot.paint });
      });
      keep(was.slice(-delta));
    }
    const span = paint && this.clipRect({ c0: Math.min(fromCol, fromCol + delta), r0: row, c1: Math.max(until, until + delta) - 1, r1: row });
    const painted = !!span && !!this.paintLayer?.hasPaintIn(span);
    if (moved === this.editCells && !painted && !back.length) return;
    const pixels = Array.from({ length: cols }, (_, x) => ({ x, y: 2 * row }));
    if (painted || back.length) {
      this.beginEdit();
      pixels.push(...pixels.map(({ x, y }) => ({ x, y: y + 1 })));
      this.noteDrawn(pixels);
      if (painted) {
        const tail = fromCol < until && this.paintLayer.copyCells({ ...span, c0: fromCol, c1: until - 1 });
        this.paintLayer.eraseCells(span);
        if (tail) this.paintLayer.pasteCells(tail, fromCol + delta, row, until - fromCol, 1, span);
      }
      for (const { col, paint: cell } of back) this.paintLayer.pasteCells(cell, col, row, 1, 1);
      this.hasPaint = this.paintLayer.hasPaint;
    }
    const next = stays.length ? new Map(moved) : moved;
    for (const [key, entry] of stays) if (!next.has(key)) next.set(key, entry);
    if (next !== this.editCells) this.setEditCells(next, Array.from({ length: this.cols }, (_, col) => cellKey(col, row)));
    this.recomposeEdit(pixels, { composited: painted || back.length > 0 });
  },

  // A whole entry for a cell as the cell layer shows it: its own attributes, the rest frozen from
  // what shows under it the way the render style shows it: the base (bakedEntry) with the shown
  // cells layers below (below: the layer it's for, the one in use unless said) over it (reading.js:
  // lookUnder). Its own paint isn't part of it; it stays put. A color of its own drops the index the one under had (mergeEntry).
  completeAt(col, row, entry, below = this.editId) {
    const look = this.lookUnder(col, row, below);
    return entry ? mergeEntry(look, entry) : look;
  },

  // Many cell edits at once ([{ col, row, attrs }], e.g. a shape): one Map copy, one paint erase.
  // A character written over half of a wide character turns its other half into a space, as a
  // terminal does (that space keeps its colors and paint). clearPaint erases the paint in the cells
  // so what's written shows; a cell written with no background of its own (BG None) keeps the one
  // the paint gave it, as it keeps the base's or an edit cell's. A character in a code's room is a space in its colors,
  // a paint block left as it is (docs/model.md R19). Part of the current edit; the caller commits it.
  writeEditCells(list, { clearPaint = false } = {}) {
    if (!list.length || refusedNoCells(this, { toast: false })) return;
    if (onBottom(this)) return writeOnBottom(this, list);
    this.ensureLayer();
    this.beginEdit();
    const blanks = overwritesAll(this.cells, this.cols, list.map(({ col, row, attrs }) => ({ col, row, char: attrs.char })));
    const next = new Map(this.editCells);
    const pixels = [], keys = [], paintAt = clearPaint && paintReader(this.paintLayer, list.filter(({ attrs }) => attrs.bg === undefined)), room = roomOf(this);
    for (const { col, row, attrs } of list) {
      const key = cellKey(col, row);
      keys.push(key);
      const keepPaintBg = paintAt && attrs.bg === undefined && paintAt(col, 2 * row);
      const written = keepPaintBg ? { ...attrs, bg: this.underlyingAt(col, row, { evenHidden: true }).bg } : attrs;
      let entry = mergeEntry(next.get(key), written);
      if (room?.(col, row, attrs.char) && attrs.char && attrs.char !== ' ' && !isPaintBlock(entry)) entry = mergeEntry(next.get(key), { ...written, char: ' ' });
      if (entry) next.set(key, entry);
      else next.delete(key);
      pixels.push({ x: col, y: 2 * row }, { x: col, y: 2 * row + 1 });
    }
    this.noteDrawn(pixels);
    const erased = clearPaint && !!this.paintLayer?.hasPaint;
    if (erased) this.paintLayer.erase(pixels);
    for (const { col, row } of blanks) {
      const key = cellKey(col, row);
      keys.push(key);
      next.set(key, mergeEntry(next.get(key), { char: ' ' }));
      pixels.push({ x: col, y: 2 * row }, { x: col, y: 2 * row + 1 });
    }
    this.setEditCells(next, keys);
    this.recomposeEdit(pixels, { composited: erased });
  },

  // Remove edit cells so the image shows through.
  clearEditCells(cells) {
    if (onBottom(this)) return this.eraseBase(cells);
    const next = withoutCells(this.editCells, cells);
    if (next === this.editCells || refusedNoCells(this, { toast: false })) return;
    this.ensureLayer();
    this.beginEdit();
    this.setEditCells(next, cells.map(({ col, row }) => cellKey(col, row)));
    const pixels = cells.flatMap(({ col, row }) => [{ x: col, y: 2 * row }, { x: col, y: 2 * row + 1 }]);
    this.recomposeEdit(pixels);
  },

  // Flip a cell's colors on the layer in use: the paint (as it shows) or the edit cell's own colors;
  // a cell with neither gets the flip as paint. On the base, its two halves.
  flipCell(col, row) {
    if (!this.cells[cellIndex(col, row, this.cols)]) return;
    if (this.editCellAt(col, row) && !this.cellHasPaint(col, row)) {
      const { fg, bg } = this.underlyingAt(col, row, { evenHidden: true });
      this.editCell(col, row, { fg: bg, bg: fg });
    } else this.flipPaint(col, row);
  },

  // Swap a cell's two pixels in the paint layer, using the real colors from the output canvas
  // (cells may be normalized, e.g. a background forced to black in ASCII mode). On the base, its halves. On a layer above
  // the lower group (not in the output canvas), its pixels as they show up to it, in stored colors.
  flipPaint(col, row) {
    if (onBottom(this)) return this.flipBase([{ col, row }]);
    if (this.editIsUpper) {
      const [top, bottom] = [2 * row, 2 * row + 1].map((y) => hex2rgb(this.rawColorAt(col, y, { upTo: this.editId })));
      return this.paintEditPixels([{ x: col, y: 2 * row, ...bottom, alpha: 1 }, { x: col, y: 2 * row + 1, ...top, alpha: 1 }]);
    }
    const outputCanvas = this.renderer.outputCanvas;
    if (!outputCanvas) return;
    // Safari requires explicit sRGB to avoid color space mismatch (P3).
    const ctx = ctx2d(outputCanvas);
    const p1Data = ctx.getImageData(col, 2 * row, 1, 1).data;
    const p2Data = ctx.getImageData(col, 2 * row + 1, 1, 1).data;

    this.paintEditPixels([
      { x: col, y: 2 * row, r: p2Data[0], g: p2Data[1], b: p2Data[2], alpha: 1 },
      { x: col, y: 2 * row + 1, r: p1Data[0], g: p1Data[1], b: p1Data[2], alpha: 1 },
    ]);
  },

  // The picked cells layer (the one in use): off with the base or a vector layer picked, and refused while it's hidden:
  // what you can't see isn't destroyed.
  clearEditLayer() {
    if (!useWorkspaceStore().pickedCells || refusedHidden(this, [this.editId])) return;
    if (this._artInside) this.leaveArt(); // a whole-layer step: on the drawing, not the art layer you're in
    this.ensureLayer();
    if (!this.paintLayer) return;
    this.commitPending();
    // On a movie it's the frame that changes: its cells and paint on the layer in use go, and a Blank one is cut off from
    // the layer's cells on the frames before it, so it stays empty there, whatever's drawn on them later; its kind, the
    // other layers and the shapes stay.
    if (this.hasFrames) {
      this.noteFrame();
      const { kind, changes, parts } = this.currentFrame, mine = (key) => !isShapeKey(key) && keyLayer(key).id === this.editId;
      const cut = kind === 'blank' && this.frame ? [[cutKey(this.editId), EMPTY_STATE]] : [];
      const cleared = { kind, changes: new Map([...[...changes].filter(([key]) => !mine(key)), ...cut]), parts };
      const eases = this.frames.map((frame) => [frame, frame.tweens, frame.motions]); // what the Clear leaves no tween for goes
      this.setFrameState(cleared);
      this.pushWholeLayer(() => this.setFrameState({ kind, changes, parts, eases }), () => this.setFrameState(cleared), bytesHeld(changes));
      return;
    }
    const before = { paintLayer: this.paintLayer.snapshot(), editCells: this.editCells };
    const after = { paintLayer: null, editCells: new Map() };
    const apply = ({ paintLayer, editCells }) => {
      this.paintLayer.restore(paintLayer);
      this.hasPaint = this.paintLayer.hasPaint;
      this.editCells = editCells;
      this.render();
    };
    apply(after);
    this.pushWholeLayer(() => apply(before), () => apply(after), bytesHeld(before.paintLayer, before.editCells));
  },
};

// The paint at the top pixels of cells ([{ col, row }]) as pixelAt reads it, read in one go (a read a cell was 500k of
// them over a fill); null with no cells or no paint layer.
function paintReader(paint, cells) {
  if (!paint || !cells.length) return null;
  let c0 = Infinity, r0 = Infinity, c1 = -Infinity, r1 = -Infinity;
  for (const { col, row } of cells) {
    c0 = Math.min(c0, col); c1 = Math.max(c1, col); r0 = Math.min(r0, row); r1 = Math.max(r1, row);
  }
  return paint.pixelsIn(c0, 2 * r0, c1, 2 * r1);
}

// Where a row's cells moving by delta from fromCol stop: at the next @POS:@ with room on a row laid out, else the row's
// end (stopOf).
const stopAt = (project, row, fromCol, delta) => stopOf(project.laidCodes.rows.get(row) ?? [], fromCol, delta, project.cols);

// What a row's shift carries (followCodes' own), asked before the cells move: with paint, or on the base, every entry
// (a pin); without, a layer's characters of someone's own alone.
function shiftOwn(project, paint) {
  if (!paint && !onBottom(project)) return (col, at) => !!ownEntry(project.editCells.get(cellKey(col, at)), project.renderStyle);
  const cells = onBottom(project) ? project.baseRecords.pins : project.editCells;
  return (col, at) => cells.has(cellKey(col, at));
}

// The kept codes (or the color list) after row's cells from fromCol move by delta up to until (rowShifted): a record on
// a cell the layer holds (own) goes with it, and one on a code's room (docs/model.md R19), which no layer holds, follows
// the text when the layer holds a cell that moves before it, or one a left shift covers, or a character is typed in
// before it at its first cell (typedAt). In a drawing with frames a laid record stays (laidStays).
function shifted(project, codes, row, fromCol, delta, until, own, good, typedAt = null) {
  const room = roomOf(project), from = fromCol + Math.min(delta, 0);
  const follows = room ? (col, at) => own(col, at) || (room(col, at) && (col === typedAt || heldIn(own, at, from, col))) : own;
  return rowShifted(codes, row, fromCol, delta, project.cols, follows, good, until, laidStays(project, codes));
}

// Whether the codes don't move with a shift or step at all: an artist's are the host's, and inside an art layer the
// drawing isn't the canvas (followCodes).
const codesStay = (project) => project._sharing?.role === 'artist' || !!project._artInside;

// docs/model.md R19: whether row's cells from fromCol up to until moving by delta (paint: Insert's) touch a code's room.
// A left shift (Backspace, Delete) takes the cells it covers out: refused when one is a code's cell as the row is laid
// now. Then, as the row and the next are laid after, the records moved as the shift moves them (shifted, codesStay):
// refused when the character typed (typedWidth columns at fromCol: typeAt's right shift) is in a code's cells, or a
// character lands in one (landsInRoom: the layer in use's as the shift moves them, any other layer's where it is, a
// record pushed past the row's end onto the next row's art among them). Said, as a character typed there is.
function takesRoom(project, row, fromCol, delta, until, paint, typedWidth = 0) {
  const room = roomOf(project);
  if (!room) return false;
  const { codes, cols } = project;
  let takes = false;
  for (let col = fromCol + Math.min(delta, 0); col < fromCol && !takes; col++) takes = room(col, row);
  if (!takes && (typedWidth || fromCol < until)) {
    const moved = codesStay(project) ? codes : shifted(project, codes, row, fromCol, delta, until, shiftOwn(project, paint), goodCodeText, typedWidth ? fromCol : null);
    const now = roomsOn(project, moved, new Set([row, row + 1])), [left0, left1] = delta > 0 ? [fromCol, fromCol + delta] : [until + delta, until];
    for (let col = fromCol; col < fromCol + typedWidth && !takes; col++) takes = now.has(row * cols + col);
    takes ||= landsInRoom(project, now, (col, at) => {
      if (at === row && col >= fromCol + delta && col < until + delta) return charOf(project, col - delta, at);
      return !(at === row && col >= left0 && col < left1) && charOf(project, col, at); // a cell the shift leaves has none
    });
  }
  if (takes) toast(t('codes.cellTaken'));
  return takes;
}

// The room (laidOut's) of the records of codes on rows.
function roomsOn(project, codes, rows) {
  const near = Object.fromEntries(Object.entries(codes).filter(([key]) => rows.has(+key.split(',')[1])));
  return laidOut({ codes: near, values: project.codeValues, cols: project.cols, lines: charRowsOf(project.rows) }).room;
}

// docs/model.md R19: whether a shift or step lands a character in a code's room, now (the cells roomsOn gives, as the
// records lie after it): a cell of it where a layer has a character of its own that isn't a space (a cells layer's,
// hidden ones too, or the base's pin, its own block not), as the layer in use's is after it (after: col, row) and the
// others' are, where it had none in a code's room before (a character already there isn't landing).
function landsInRoom(project, now, after) {
  const { cols } = project, was = project.laidCodes.room, bottom = onBottom(project);
  const others = project.layers.filter(({ id, kind }) => kind === 'cells' && id !== 'base' && id !== project.editId).map(({ id }) => project.cellsOf(id));
  const held = (col, row) => (!bottom && baseChar(project, col, row)) || others.some((cells) => isChar(ownEntry(cells.get(cellKey(col, row)), project.renderStyle)?.char));
  for (const i of now) {
    const col = i % cols, row = (i - col) / cols;
    if (after(col, row) && !(was.has(i) && charOf(project, col, row))) return true;
    if (!was.has(i) && held(col, row)) return true;
  }
  return false;
}

const isChar = (char) => !!char && char !== ' ';

// Whether the base has a pinned character that isn't a space at col, row (its own block, a ▄ that isn't a character, not).
function baseChar(project, col, row) {
  const key = cellKey(col, row), { baseRecords: records } = project, pin = records.pins.get(key);
  return isChar(pin) && !(pin === '▄' && !isCharPin(records, key));
}

// Whether the layer in use has a character of its own at col, row (a pin on the base, the base's own block not).
function charOf(project, col, row) {
  return onBottom(project) ? baseChar(project, col, row) : isChar(ownEntry(project.editCells.get(cellKey(col, row)), project.renderStyle)?.char);
}

// docs/model.md R19, as takesRoom for a line or column step's moves (lineMoves): a column put in or taken out at a code's
// cell as its row is laid now, or a character landing in a code's cells (landsInRoom) as the rows the step moves are laid
// after it, its records moved as the step moves them (linesFollowed, codesStay). Said once, and the whole step refused.
function stepTakesRoom(project, axis, moves) {
  const room = roomOf(project);
  if (!room) return false;
  const inside = (rect, col, row) => !!rect && col >= rect.c0 && col <= rect.c1 && row >= rect.r0 && row <= rect.r1, rows = new Set();
  for (const { span } of moves) for (let row = span.r0; row <= span.r1; row++) rows.add(row);
  let takes = axis === 'col' && moves.some(({ span }) => [...project.laidCodes.rows.keys()].some((row) => row >= span.r0 && row <= span.r1 && room(span.c0, row)));
  if (!takes) {
    const { codes } = project, moved = codesStay(project) ? codes : linesFollowed(project, moves)(codes, shiftOwn(project, true), goodCodeText);
    takes = landsInRoom(project, roomsOn(project, moved, rows), (col, row) => {
      const move = moves.find(({ span }) => inside(span, col, row)), from = move && [col - move.dx, row - move.dy];
      return move ? inside(move.from, ...from) && charOf(project, ...from) : charOf(project, col, row);
    });
  }
  if (takes) toast(t('codes.cellTaken'));
  return takes;
}

// docs/layers.md, Codes: a keystroke at or after a @CENTER@ record's place on its row lays the row again, as a
// placeholder's change does (relay), in the keystroke's edit, so its undo step: the columns the text at col moved, 0
// when it didn't, or can't (relay refuses: frames, an art layer's ink on the row, no room), inside an art layer (whose
// step keeps no codes) and for an artist (the codes are the host's: followCodes).
function recentered(project, row, col) {
  if (project._artInside || project._sharing?.role === 'artist') return 0;
  if (!project.laidCodes.rows.get(row)?.some((laid) => col >= laid.col && laid.parts.some(({ text }) => text === CENTER))) return 0;
  const { codes, codeValues } = project, { moves } = relaid(project, codes, codeValues, row).rows.find((each) => each.row === row);
  if (!moves.length || relay(project, codes, codeValues, row) !== true) return 0;
  return moves.find(({ from, until }) => col >= from && col < until)?.delta ?? 0;
}

// A line or column step (insertLine and the others): refused as drawing on the layer is, then one step of its own.
function lineStep(project, axis, at, delta) {
  if (refusedNoCells(project)) return false;
  if (project.layerHidden(project.drawsOn)) { // as drawing on it is (tools: refusesHidden)
    toast(t('layers.hiddenToast'));
    return false;
  }
  if (stepTakesRoom(project, axis, lineMoves(project, axis, at, delta))) return false;
  project.commitPending(); // a run of typing is a step of its own
  if (onBottom(project)) {
    if (!(axis === 'row' ? project.shiftBaseLines(at, delta) : project.shiftBaseColumns(at, delta))) return false;
  } else {
    const moves = lineMoves(project, axis, at, delta);
    if (!moves.length) return false;
    project.ensureLayer();
    project.beginEdit();
    followCodes(project, linesFollowed(project, moves));
    moveLayer(project, moves);
  }
  project.commitEdit();
  return true;
}

// A cells layer's entries and paint with lineMoves' moves made. Inside an art layer they're its drawing, which commitArt
// reads back (too big: refused there, and nothing changes).
function moveLayer(project, moves) {
  const paint = project.paintLayer, pixels = [];
  let painted = false;
  for (const { span, from, dx, dy } of moves) {
    for (let row = span.r0; row <= span.r1; row++) for (let x = span.c0; x <= span.c1; x++) pixels.push({ x, y: 2 * row }, { x, y: 2 * row + 1 });
    if (!paint?.hasPaintIn(span)) continue;
    painted = true;
    const block = from && paint.copyCells(from);
    paint.eraseCells(span);
    if (block) paint.pasteCells(block, from.c0 + dx, from.r0 + dy, from.c1 - from.c0 + 1, from.r1 - from.r0 + 1, span);
  }
  const next = moveCells(project.editCells, moves);
  if (next === project.editCells && !painted) return; // nothing moved: no step, and the memory past the edge stays
  forgetPastEdge(project);
  project.noteDrawn(pixels);
  if (painted) project.hasPaint = paint.hasPaint;
  project.editCells = next; // the whole map: the slice scans it, as for any edit that commits at once
  project.recomposeEdit(pixels, { composited: painted });
}

// The frozen cells (docs/model.md R3: Merge down's pinned conversion of the paint under them) among the cells the grid
// pixels touch lose their mark: paint written or erased there is paint again, converted as the layer converts it. With
// painted, the laid cells among them lose theirs too: a tinted laid character is someone's own (R1, R5).
// One look at each cell's entry, the map read once (not a store action a cell: over a fill's half a million cells that
// took half a second); a frozen cell is cleared, so it's laid no longer.
function unfreeze(project, pixels, { painted = false } = {}) {
  const entries = project.editCells;
  if (!entries.size) return;
  const frozen = [], laid = [];
  for (const cell of cellsOfPixels(pixels, project.cols, project.rows)) {
    const entry = entries.get(cellKey(cell.col, cell.row));
    if (isFrozen(entry)) frozen.push(cell);
    else if (painted && isLaid(entry)) laid.push(cell);
  }
  if (frozen.length) project.clearEditCells(frozen);
  if (laid.length) project.writeEditCells(laid.map((c) => ({ ...c, attrs: { laid: null } })));
}

// Whether the cell at col, row shows the look Set FG writes on the layer in use (recolorCells: the layer's own cells and
// paint over the cells layers under it, completeAt): no shown layer above it has a cell, paint or shape there, and no
// upper vector layer under it reaches it (lookUnder lays cells layers only: docs/model.md, Known departures). Ink only
// judges a cell by what shows, so it recolors only these (R17): elsewhere it would write a look that doesn't show.
function showsOwnLook(project, col, row) {
  if (project._artInside) return true;
  const { layers } = project, at = layers.findIndex((layer) => layer.id === project.editId), upper = project._upperShapes, key = cellKey(col, row);
  return !layers.some(({ id, kind, hidden }, i) => {
    if (!i || i === at || hidden) return false;
    if (kind === 'vector') return upper.has(id) && upper.get(id)?.charAt(col, row) !== undefined; // the lower group's are the picture's
    return i > at && (project.cellsOf(id).has(key) || !!project.paintOf(id)?.pixelAt(col, 2 * row) || !!project.paintOf(id)?.pixelAt(col, 2 * row + 1));
  });
}

// Whether the topmost thing under the layer in use at col, row is a shape's fill or stroke (not an art layer's character,
// which is someone's own): a shown vector layer's shape reaches the cell, with no shown cells layer's entry or paint
// between. A flat shape's cell has both halves one color, as a blank canvas's does, but it hides no character: it's
// converted pixels, as the picture's are, so Colors only lays paint there with no ▄ and the layer's Characters convert it
// (docs/model.md R5).
function shapeUnder(project, col, row) {
  if (onBottom(project) || project._artInside) return false;
  const { layers } = project, lower = project.lowerGroup.vectors, key = cellKey(col, row);
  for (let i = layers.findIndex((layer) => layer.id === project.editId) - 1; i > 0; i--) {
    const { id, kind, hidden } = layers[i];
    if (hidden) continue;
    if (kind === 'vector') {
      const char = (lower.includes(id) ? project._shapeLayer : project._upperShapes.get(id))?.charAt(col, row);
      if (char !== undefined) return char === null;
    } else if (project.cellsOf(id).has(key) || project.paintOf(id)?.pixelAt(col, 2 * row) || project.paintOf(id)?.pixelAt(col, 2 * row + 1)) return false;
  }
  return false;
}

// Whether the cell at col, row shows no character in ANSI, as a stroke first reaching it reads it: in ANSI as it's drawn
// (cell), or in any style its two halves one color as stored up to the layer in use (the base alone when it's picked),
// which ANSI draws as no character. So which view or art style a stroke is laid in doesn't change the cells it makes ▄.
// Not a cell a shape under the layer covers (shapeUnder).
function showsNoChar(project, col, row, cell) {
  if (shapeUnder(project, col, row)) return false;
  if (project.renderStyle === 'ansi' && !showsChar(cell)) return true;
  const look = onBottom(project) ? { bg: project.baseColorAt(col, 2 * row), fg: project.baseColorAt(col, 2 * row + 1) } : project.underlyingAt(col, row, { evenHidden: true });
  return look.bg.toLowerCase() === look.fg.toLowerCase();
}

// A ▄ written on the base at col, row (Half-block's, Write block glyphs', Colors only's), in the cell's own colors as ANSI
// shows them, whatever the art style: Color ASCII and Monochrome ASCII show a character there on black or in no colors
// at all, and a ▄ written as it showed stored a black top pixel under paint that never reached it. A pinned character's
// block takes its background in both (blockOver: a solid glyph, a ▄ pinned already among them, keeps its halves); a
// cell the converter drew keeps the halves it had (docs/model.md R5).
function baseBlock(project, col, row) {
  const own = bakedEntry('ansi', project.baseCellAt(col, row));
  const { fg, bg, fgIndex, bgIndex } = project.baseRecords.pins.has(cellKey(col, row)) ? blockOver(own) : own; // with the 256-color indexes they carry
  return { char: '▄', fg, bg, fgIndex, bgIndex, glyph: false }; // its pixels, not a character (R15)
}

// Cells written on the base ([{ col, row, attrs }], attrs as writeEditCells takes them: undefined keeps, null clears):
// each as it then shows, its own attributes over the base's look (completeAt), its character pinned; the half of a wide
// character one breaks becomes a space, as on a cells layer. A ▄ written is a character (typed, laid) unless attrs say
// glyph: false (baseBlock's, which is its pixels): docs/model.md R15.
function writeOnBottom(project, list) {
  const own = (attrs) => Object.fromEntries(Object.entries(attrs).filter(([key, value]) => value != null && key !== 'glyph'));
  const glyph = (attrs) => attrs.glyph ?? (attrs.char === '▄' || undefined);
  const blanks = overwritesAll(project.cells, project.cols, list.map(({ col, row, attrs }) => ({ col, row, char: attrs.char })));
  const reads = readsOf(project); // the looks, all read before any is written
  project.writeBaseCells([...list, ...blanks.map((cell) => ({ ...cell, attrs: { char: ' ' } }))].map(({ col, row, attrs }) => ({ col, row, ...colored(reads, col, row, reads.completeAt(col, row, own(attrs))), glyph: glyph(attrs) })));
}

// Monochrome ASCII's look of a base cell is its character alone (reading.js baseLook), so a cell written there with no
// colors of its own takes the halves it shows: a pin's look (white on black, R11), else its pixels (a converted cell's,
// a ▄ pin's, which are its look outside ANSI: Renderer.pinAt). Left without, writeBaseCells wrote it black: the Brush's
// ▄ over a cell it had painted went in black, and a soft stroke over white painted before showed a black rim.
function colored(project, col, row, entry) {
  if (entry.fg !== undefined || entry.bg !== undefined) return entry;
  const [bg, fg] = project.renderer.baseLook(col, row, project.processParams)?.map(rgb2hex) ?? [project.baseColorAt(col, 2 * row), project.baseColorAt(col, 2 * row + 1)];
  return { ...entry, bg, fg };
}
