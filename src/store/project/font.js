import { CHARSETS, charsetOf, drawnWidthOf, encodeBlocks, encodeFont, fontId, narrowWidthOf, pixelAspectOf } from '@/lib/BitmapFont.js';
import { storeFontPart, withPart } from '@/lib/userFonts.js';
import { encodeLines, encodeSets } from '@/lib/FontLines.js';
import { notSetUp } from '@/lib/fontSetup.js';
import { fontGrid } from '@/lib/Cells.js';
import { isUniform } from '@/lib/ImageProcessor.js';
import { DISPLAY_FONTS, DEFAULT_FONT } from '@/lib/displayFonts.js';
import { fitHeld } from '@/store/project/shared.js';
import { useWorkspaceStore } from '@/store/WorkspaceStore.js';
import { toast } from '@/composables/useToast.js';
import { t } from '@/i18n';
import { toRaw } from 'vue';

// A cell's height as the lines count it, drawn at width (nine: Letter spacing 9px): the font's height at a cell 8 wide
// (16 × pixelAspectOf), so a cell of another width is a taller or shorter one.
const tallOf = (font, width, nine) => 16 * pixelAspectOf(font ? { ...font, cellWidth: drawnWidthOf(font, width, nine) } : nine ? { cellWidth: 9 } : null);
// The settings that hold the drawing's font.
// settings: the step's own, which may carry others along (the SAUCE font name, Letter spacing), so its before does too.
const fontKeysOf = (project, settings = {}) => ({ fontBitmap: project.fontBitmap, fontName: project.fontName, fontWidth: project.fontWidth, fontBlocks: project.fontBlocks, fontLines: project.fontLines, fontSets: project.fontSets, fontCharset: project.fontCharset, ...Object.fromEntries(Object.keys(settings).map((key) => [key, project[key]])) });
// The parts of the same font a step changes, which undo and redo keep in this browser's copy of it too (keepCopy).
const partsOf = (before, after) => (before.fontBitmap === after.fontBitmap ? Object.keys(PART_KEYS).filter((key) => after[key] !== before[key]) : []);
// A font narrower than 8 with no answer (its remembered width) yet: drawn at its own width until it has one, and asked.
export const asksWidth = (font) => !!font && font.width === undefined && !!narrowWidthOf(font);
// A BitmapFont (or none) as the settings that hold it: narrow at its own width when that's its answer, or it has none.
export function fontSettingsOf(font) {
  const own = font && narrowWidthOf(font);
  return {
    fontBitmap: font ? encodeFont(font) : '',
    fontName: font?.name ?? '',
    fontWidth: own && (font.width ?? own) === own ? String(own) : '',
    fontBlocks: font?.blocks ? encodeBlocks(font.blocks) : '',
    fontLines: font?.lines ? encodeLines(font.lines) : '',
    fontSets: font?.sets ? encodeSets(font.sets) : '',
    fontCharset: CHARSETS.includes(font?.charset) ? font.charset : '',
  };
}
// A font's name for a toast; none is the font picked in the Font field.
function nameOf(font) {
  if (font) return font.name;
  const { displayFont, userFonts } = useWorkspaceStore();
  return (userFonts?.find((f) => f.id === displayFont) ?? DISPLAY_FONTS.find((f) => f.id === displayFont) ?? DEFAULT_FONT).name;
}

// A font of another height (from and to: the cells' heights as tallOf counts them) for a drawing with nothing drawn and
// no frames (keepsGrid): the columns stay and the rows change so the picture keeps its shape (fontGrid). It rescales, as
// a Columns change with the lock on does: the picture refits and a later Columns change refits it again, and the
// rescale's step (rendering.js: ensureLayer) takes the font with it. font: the BitmapFont or null; settings: its
// settings (fontStep's).
function newHeight(project, font, settings, from, to, unanswered) {
  project.ensureLayer();
  const ratio = Number(project.aspectRatio), was = project.cols;
  const before = { ...fontKeysOf(project, settings), cols: project.cols, rows: project.rows, aspectRatio: project.aspectRatio };
  const after = { ...settings, ...fontGrid(project.cols, project.rows, from, to), aspectRatio: ratio > 0 ? ratio * to / from : project.aspectRatio };
  const parts = partsOf(before, after);
  project.commitPending();
  project.$patch(after);
  const last = project.history.last;
  project._gridRun = null; // a step of its own, never a Dimensions press's, and none joins it: its undo and redo set the grid too
  project.ensureLayer(); // the rescale's own step (rendering.js), which the font goes in, so it's one
  project._gridRun = null;
  const grid = project.history.last !== last && project.history.last;
  const on = (values, from, bare) => () => { project.$patch(values); keepCopy(project, parts, from, bare); project.render(); };
  const undo = on(before, after, unanswered && 'now'), redo = on(after, before, unanswered && 'from');
  if (grid) Object.assign(grid, { undo: ((back) => () => { back(); undo(); })(grid.undo), redo: ((forth) => () => { forth(); redo(); })(grid.redo) });
  else project.pushEdit({ settingsOnly: true, undo, redo }); // in a room, or the grid the same: settingsOnly, kept through a room's grid change (dropEdits)
  project.render();
  if (after.cols < was) toast(t('font.heightShrunk', { name: nameOf(font), cols: after.cols, rows: after.rows }));
}

// The parts of the drawing's font a step changed ('width', 'blocks', 'lines', 'sets', 'charset'), put in this browser's copy of the font
// too when it has one, as they now are: an undo or redo, so an XBin opened later gets what the drawing shows. Only
// while the copy still holds what the step left there (from: the settings undone or redone from): an edit made to the
// copy since, which has no undo, stays. No from: whatever the copy holds (a width answered). Only the step's maker has
// it (an artist can't change the font, and a watcher takes none), so the copy is always theirs.
// bare: the side of a step that answered the font's width for the first time that has no answer: 'now' (its undo) takes
// the answer away again, 'from' (its redo) gives it back where there's none. An undo never gives an answer of its own.
function keepCopy(project, parts, from, bare) {
  const workspace = useWorkspaceStore(), font = project.drawingFont, id = font && fontId(font);
  if (!parts.length || !workspace.userFonts?.some((f) => f.id === id)) return;
  for (const setting of parts) {
    const key = PART_KEYS[setting], value = key === 'width' ? (bare === 'now' ? null : font.width ?? 8) : font[key];
    const held = from && (setting !== 'fontWidth' ? from[setting] : bare === 'from' ? '' : from[setting] || '8'); // the drawing's '' is a remembered 8
    const when = from && ((kept) => (kept ? ENCODE[key](kept) : '') === held);
    storeFontPart(id, key, value ?? null, { when }).then((wrote) => {
      if (wrote) workspace.userFonts = workspace.userFonts?.map((f) => (f.id === id ? withPart(toRaw(f), key, value) : f));
    }, () => {}); // the copy removed since: nothing to keep
  }
}
const PART_KEYS = { fontWidth: 'width', fontBlocks: 'blocks', fontLines: 'lines', fontSets: 'sets', fontCharset: 'charset' };
const ENCODE = { width: String, blocks: encodeBlocks, lines: encodeLines, sets: encodeSets, charset: String };

// Something drawn a refit would leave in the wrong place (resizesCanvas), a crop's picture, or a working copy with content
// (its pixels are grid pixels): a font of another height or width keeps the grid, every cell where it was (R1), as frames do.
const holdsGrid = (project) => project.resizesCanvas || fitHeld(project) || (project.imageIsWorkingCopy && !isUniform(project.image)); // fitHeld: a crop's picture
const keepsGrid = (project) => project.hasFrames || holdsGrid(project);

// The drawing given these font settings (after: fontSettingsOf's, with any set along). A cell of another shape (a font
// of another height, or drawn at another width) with nothing drawn and no frames changes the grid (newHeight: the lines
// refit to the picture). Otherwise a settings step on the grid as it is: a font changes how cells look, never which
// cells hold what.
// unanswered: the step answers the font's width for the first time (setDrawingFontWidth), so its undo unanswers it (keepCopy).
function fontStep(project, font, after, unanswered = false) {
  const nine = 'sauceLetterSpacing' in after ? after.sauceLetterSpacing === '9' : project.letterSpacing9;
  const from = 16 * project.pixelAspect, to = tallOf(font, after.fontWidth, nine);
  if (from !== to && !keepsGrid(project)) return newHeight(project, font, after, from, to, unanswered);
  const before = fontKeysOf(project, after);
  // Lines and sets don't change the picture: a step that changes only them draws nothing again.
  const looks = Object.keys(after).some((key) => key !== 'fontLines' && key !== 'fontSets' && after[key] !== before[key]);
  // The same font with other blocks, lines, sets or width: undo and redo keep this browser's copy of it in step too.
  const parts = partsOf(before, after);
  project.commitPending();
  project.$patch(after);
  const on = (values, from, bare) => () => { project.$patch(values); keepCopy(project, parts, from, bare); if (looks) project.render(); };
  project.pushEdit({ settingsOnly: true, undo: on(before, after, unanswered && 'now'), redo: on(after, before, unanswered && 'from') });
  if (looks) project.render();
}

// The drawing's bitmap font: kept in the settings as base64 (fontBitmap, with its name and blocks), so it's saved,
// autosaved and fingerprinted like the rest. Changing it is one undo step; before a drawing, the next one's font. In a
// room it can't change to a font that isn't set up (fontNotSetUp). A font of another height changes the grid (newHeight).
export const fontActions = {
  // font: a BitmapFont ({ name, height, bytes }) or null for none, with its remembered width (the browser's copy's
  // answer: its own width or 8) when it has one. The font it already has is no step. A Promise only while a working
  // copy is stretched for a font of another height (newHeight); await it either way.
  // sauceFontName: the SAUCE font name the export writes, set in the same step (before and after both carry it).
  // Another font narrower than 8 with no answer is drawn at its own width until it has one: { ask: true } once it's
  // the drawing's (the question is the caller's). The drawing's own font with no width keeps the width it's drawn at:
  // picked again, no step, and it asks again; given other blocks, lines or sets (the Fonts page), a step that doesn't.
  setDrawingFont(font, { sauceFontName } = {}) {
    const after = { ...fontSettingsOf(font), ...(sauceFontName !== undefined && { sauceFontName }) };
    const same = after.fontBitmap === this.fontBitmap;
    let ask = asksWidth(font);
    if (ask && same) after.fontWidth = this.fontWidth; // its own font again, unanswered: drawn as it is
    const asked = () => (ask && this.fontBitmap === after.fontBitmap ? { ask: true } : undefined);
    if (Object.keys(after).every((key) => after[key] === this[key])) return asked();
    if (same) ask = false;
    const reason = this.inRoom && notSetUp(font); // a room can't edit blocks, so it takes no font that needs it (undo and redo patch on their own)
    if (reason) return void toast(reason);
    if (!this.image) { // no drawing yet: the next one's font, with nothing to undo
      this.$patch(after);
      return asked();
    }
    const made = fontStep(this, font, after);
    return made instanceof Promise ? made.then(asked) : asked();
  },

  // The drawing's font drawn at width: its own width (4-7: narrow), 8, or 9 (Letter spacing 9px); with no bitmap font,
  // the display font's cells at 8 or 9 (Letter spacing alone). One undo step that
  // never moves a drawn cell (fontStep), and the answer kept on this browser's copy of the font: its own width, or 8
  // for 8 and 9 (Letter spacing is the drawing's, and 8 or 9 sets it, so the export writes it, even at the width it's
  // drawn at). Settings it already has are no step; a width it can't take, nothing. notSet: 8 with Letter spacing Not
  // set (the SAUCE tab's), the same step.
  setDrawingFontWidth(width, { notSet = false } = {}) {
    const font = this.drawingFont, own = font && narrowWidthOf(font);
    if (!(width === 8 || width === 9 || (own && width === own))) return;
    const unanswered = !!own && !useWorkspaceStore().userFonts?.find((f) => f.id === fontId(font))?.width; // keepCopy answers it below
    const spacing = notSet && width === 8 ? 'none' : String(width);
    const after = { ...fontKeysOf(this), ...(width === own ? { fontWidth: String(own) } : { fontWidth: '', sauceLetterSpacing: spacing }) };
    if (!Object.keys(after).every((key) => after[key] === this[key])) {
      if (!this.image) this.$patch(after); // no drawing yet: the next one's, with nothing to undo
      else fontStep(this, font, after, unanswered); // the same height: never a Promise (keepsGrid has no working copy stretched)
    }
    if (own) keepCopy(this, ['fontWidth']);
  },

  // The drawing's font in a character set (BitmapFont.CHARSETS: 'cp437', or 'latin1' as the Amiga's fonts are), which says
  // what text typed, pasted, opened from a UTF-8 file or exported as text means. Cells hold bytes, so none is rewritten:
  // every cell keeps its byte and its glyph. One undo step, kept on this browser's copy of the font too (keepCopy). The
  // set it's already in (its own, or the one its name gives) is no step.
  setDrawingFontCharset(charset) {
    const font = this.drawingFont;
    if (!font || !CHARSETS.includes(charset) || charsetOf(font) === charset) return;
    const after = { ...fontKeysOf(this), fontCharset: charset };
    if (!this.image) this.$patch(after); // no drawing yet: the next one's, with nothing to undo
    else fontStep(this, font, after);
    keepCopy(this, ['fontCharset']);
  },
};
