// The document as a whole: a new image or blank canvas, opening and saving .pho projects (and opening older .phosphor ones),
// exporting .ans, .utf8ans and .png, the filename, and what counts as saved.
import { locale, t } from '@/i18n';
import { formatNumber } from '@/i18n/format';
import { EMPTY_BASE } from '@/document/baseRecords.js';
import { layersFromOld, savedLayers, legacySlots, keyLayer, withChars } from '@/document/layerInfo.js';
import PaintLayer from '@/document/PaintLayer.js';
import { parseKey, withCellEdit } from '@/document/editCells.js';
import { frameDuration, serializeFrames } from '@/document/frames.js';
import { loadImage, readProject, writeProject, phoFile, gzipped, downloadBlob, PROJECT_EXTENSION, OLD_PROJECT_EXTENSION, projectTarget, savesInPlace, writeFileHandle, EXPORT_FORMATS } from '@/document/projectIO.js';
import { cellsPng } from '@/lib/PngFile.js';
import { AnsiFile } from '@/lib/AnsiFile.js';
import { codesNote } from '@/lib/ArtFile.js';
import { isAppError } from '@/lib/Terminal.js';
import { callerCells } from '@/lib/codeLayout.js';
import { cleanKinds, countAll, withKinds } from '@/lib/codes.js';
import { keepsCodes, paletteRefusal, readArt, writeArt, writingFormat } from '@/plugins/formats.js';
import { isSolverRef } from '@/plugins/solvers.js';
import { usePluginStore } from '@/store/PluginStore.js';
import { knownBlocksOf, loadFonts, addBitmapFont, storedBitmapFont } from '@/lib/userFonts.js';
import { bytesAsCells, cellsAs, charsetOf, decodeBlocks, decodeFont, fontChars, fontId, fromText } from '@/lib/BitmapFont.js';
import { sauceFont } from '@/lib/fontLibrary.js';
import { asksWidth, fontSettingsOf } from '@/store/project/font.js';
import { notSetUp } from '@/lib/fontSetup.js';
import { ANSI_OF_DOS, writeBinaryText, writeXBin } from '@/lib/XBinFile.js';
import { vgaBitmapFont, loadReferenceFont } from '@/lib/GlyphCoverage.js';
import { drawArtCells } from '@/lib/glyphPicture.js';
import { ctx2d, canvasPng } from '@/lib/Canvas.js';
import { fitSvg, readSvgFile, readySvg, svgRefusal } from '@/lib/SvgFile.js';
import { MOST_SHAPES } from '@/document/shapes.js';
import { castText } from '@/lib/CastFile.js';
import { MAX_GIF_PIXELS, drawnCells, gifDelay, gifFile } from '@/lib/GifFile.js';
import { pngBlob } from '@/lib/PngFile.js';
import { videoFile } from '@/lib/VideoFile.js';
import { findUniform, gpuMaxSide, MOST_SCALE } from '@/lib/ImageProcessor.js';

import { charRowsOf, lockedGrid } from '@/lib/Cells.js';
import { textFile } from '@/lib/TextFile.js';
import { PALETTES, rgb2hex } from '@/lib/ColorUtils.js';
import { commentLines, keptFields, keptRecord, letterSpacingOf, withLetterSpacing } from '@/lib/Sauce.js';
import { BLINK_MS, blinkCell, lessMotion } from '@/lib/blink.js';
import { toast } from '@/composables/useToast.js';
import { sayMissingBlocks } from '@/composables/useFontSetup.js';
import { askFontWidth } from '@/composables/useFontWidth.js';
import { busyWhile } from '@/composables/useBusy.js';
import { useWorkspaceStore } from '@/store/WorkspaceStore.js';
import { settingDefaults, sauceDefaults, sliderDefaults } from '@/store/settings.js';
import { DEFAULT_COLS, DEFAULT_ROWS, BLANK_CANVAS_SCALE, SAVED_KEYS, savedJson, randomId, blackPicture, putSettings, drawingFontOf } from '@/store/project/shared.js';
import { desktop } from '@/social/desktop.js';
import { generateSlug } from 'random-word-slugs';
import { markRaw, shallowRef } from 'vue';

const DESKTOP = import.meta.env.VITE_DESKTOP === '1';

// A project's pictures, decoded: what can fail before anything has changed.
const loadParts = async ({ imageBuffer, paintBuffer, baseBuffer, layerParts }) => ({
  image: await loadImage(imageBuffer),
  paint: paintBuffer && await loadImage(paintBuffer, 'image/png'),
  basePixels: baseBuffer && await loadImage(baseBuffer, 'image/png'),
  layerPaint: new Map(await Promise.all([...layerParts ?? []].filter(([, part]) => part.paintBuffer).map(async ([id, part]) => [id, await loadImage(part.paintBuffer, 'image/png')]))),
});

const NO_DRAWING = Object.freeze({ editCells: new Map(), paintLayer: null, hasPaint: false });
const withoutLayer = (shape) => {
  if (!shape?.layer) return shape;
  const { layer, ...rest } = shape; // eslint-disable-line no-unused-vars
  return Object.freeze(rest);
};
// The old form's frames: only its cells layer's keys (id's), bare as its cellEdits are, and shapes that name no layer.
const oldFrames = (frames, id) => {
  const bare = (key) => (keyLayer(key).id === id ? keyLayer(key).key : null);
  const kept = (keys) => keys.map(bare).filter((key) => key !== null);
  return frames.map((frame) => ({
    ...frame,
    changes: frame.changes.filter(([key]) => bare(key) !== null).map(([key, ...rest]) => [bare(key), ...rest]),
    ...(frame.stays && { stays: kept(frame.stays) }),
    ...(frame.shapes && { shapes: frame.shapes.map(([key, shape]) => [key, withoutLayer(shape)]) }),
  }));
};

// A new document's layers: the bottom and the edit layer, in use, with the document's character settings, or with
// baseOnly the bottom alone, in use (a new drawing: a layer comes only when someone adds one). Set, not
// patched: a patch would merge into the last document's. Counted, so the pick that follows the layers (followLayerPick)
// takes it as a new document even under the same id (a version brought back).
function newLayers(project, { baseOnly = false } = {}) {
  project.editId = baseOnly ? 'base' : 'edit'; // first: the pick that follows the layers finds it in use
  project._layersStarted++;
  project._layerData.clear();
  project._upperShapes.clear();
  project.layers = withChars(layersFromOld(baseOnly ? { noEdit: true } : null, { hasShapes: false }), project.baseChars);
}

// A file's name as the document's: its stem, and its extension apart, lowercase (null with none).
const nameOf = ({ name }) => ({ filename: name.replace(/\.[^/.]+$/, ''), fileExt: name.match(/\.([^/.]+)$/)?.[1].toLowerCase() ?? null });

const PROJECT_EXT = PROJECT_EXTENSION.slice(1);
const PROJECT_EXTS = [PROJECT_EXT, OLD_PROJECT_EXTENSION.slice(1)]; // a record written before .pho says phosphor

// An export names the drawing after the file it went out as, once there's a file to give the name to, unless the
// drawing is a project (.pho, or .phosphor in an older record): an export is a copy then, and the drawing keeps its project's name, so its row in
// Pick up where you left off doesn't read as one of the exports.
function exported(filename, ext) {
  if (PROJECT_EXTS.includes(this.fileExt)) return;
  this.rename(filename);
  this.fileExt = ext;
}

// A plugin's format's file as an export writes it (write: the format's def's write; values: its options' values by id):
// the drawing's steady cells and size, and what toBlob is told, the drawing's codes and their layout (laidCodes) among
// it. The Export dialog counts the codes a format leaves out (codesLeftOut) from the same file.
function formatFile(project, write, values, sauce) {
  const file = new AnsiFile(project.cols, charRowsOf(project.rows), cellsAs(project.steadyCells(), project.drawingFont, write.text === 'utf8' ? 'text' : 'bytes'));
  return [file, { format: write, iceColors: project.sauceIceColors, sauce: sauce && !!write.sauce && project.sauceFields(), options: values, language: locale.value, codes: project.codes, laid: project.laidCodes }];
}

// Phosphor's own files that write a drawing's @-codes where a board lays them out, with @-codes on (laid), their other
// codes left out.
const AT_WRITERS = ['ans', 'utf8ans', 'txt'];
// The exports that are pictures, drawing the cells as a caller sees them (callersView), placeholders and all; the Export
// dialog says their @-codes show, rather than counting them left out.
export const CALLERS_VIEW = ['png', 'gif', 'mp4', 'cast', 'bin', 'xb'];
// The codes such a file is given: the drawing's while @-codes are on, else none (laidCodes is never null).
const atCodesOf = (project) => (project.kinds.includes('at') ? project.codes : null);

// The note shown while it takes a while (useBusy).
const opening = (name) => t('document.opening', { name });
const saving = (name) => t('document.saving', { name });

// A blank canvas's pixels a grid pixel (cols x rows grid pixels): BLANK_CANVAS_SCALE, or fewer for a long grid, no more
// than the GPU processes (gpuMaxSide) and Safari draws (16M pixels a canvas), and at least 1.
export const blankScale = (cols, rows) => Math.max(1, Math.min(BLANK_CANVAS_SCALE, Math.floor(gpuMaxSide() / Math.max(cols, rows)), Math.floor(Math.sqrt(16_000_000 / (cols * rows)))));

// An art file's cells as a picture, each its glyph in its two colors (glyphPicture.js) in font, at the processing scale
// (MOST_SCALE, 4 pixels a grid pixel; 2 or 1 for a file too long for a blank canvas of 4): { image, imageBuffer }. So
// By shape's 4 x 8 samples of a cell are its pixels, each the glyph's ink over that sample (as By shape's mask has it)
// mixed at light, with nothing resampled: at 10 a sample was 2.5 pixels and a thin line blurred across two, and at 8 a
// bitmap font's whole pixels were averaged 2 x 2 in plain light, not as By shape mixes them. A glyph the drawing font lacks is the reference font's, so that loads first (a fallback font's
// would be baked into the picture). Partial ink is mixed at Pattern light light (0..1), the drawing's, as By shape scores
// it when it picks the characters again, so a shade it draws is one By shape can find.
async function artPicture(art, font, light) {
  await loadReferenceFont();
  const m = Math.min(MOST_SCALE, 2 ** Math.floor(Math.log2(blankScale(art.cols, 2 * art.rows))));
  const canvas = Object.assign(document.createElement('canvas'), { width: art.cols * m, height: 2 * art.rows * m });
  const ctx = ctx2d(canvas);
  ctx.fillStyle = 'black';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawArtCells(ctx, art.cells.map((cell, i) => ({ col: i % art.cols, row: Math.floor(i / art.cols), ...cell })), m, { font, light });
  const blob = await canvasPng(canvas);
  return { image: await loadImage(blob), imageBuffer: await blob.arrayBuffer() };
}

// A file opened with iCE colors off, so its bright backgrounds blink, where the system asks for reduced motion: the ANSI
// view won't blink them, and says so (as the SAUCE tab's checkbox does). As `this`, the store.
function sayBlinkSteady() {
  if (this.blinkingBackgrounds && lessMotion()) toast(t('sauce.iceStill'));
}

const withBlocks = (font, text) => { const set = decodeBlocks(text); return font && set ? { ...font, blocks: set } : font; };

// A project's parts as the open document, with its pictures decoded. As `this`, the store.
// A stack file's layers (stack) come with each cells layer's parts (layerParts) and paint (layerPaint), by id.
function showParts({ settings, imageBuffer, editCells, baseRecords, shapes, layers, stack, layerParts, erasedCells, migrated, animation, framesLost }, { image, paint, basePixels, layerPaint }, { filename, fileExt = null, documentId, fileId }) {
  const own = this.layers; // replaceImage starts them over
  const pickedBefore = useWorkspaceStore().pickedLayer; // and the pick
  // A setting the file doesn't have (it's older than the setting) is its default, not the last document's.
  this.replaceImage(image, imageBuffer, { ...settingDefaults(), ...settings, ...(!settings?.fontBitmap && !this._takingProject && { fontBitmap: this.fontBitmap, fontName: this.fontName, fontBlocks: this.fontBlocks, fontLines: this.fontLines, fontSets: this.fontSets, fontWidth: this.fontWidth, fontCharset: this.fontCharset }), filename, fileExt, savedToFile: false, ...(documentId && { documentId }), ...(fileId !== undefined && { fileId }) });
  try {
    // Saved with its scale: the whole layer, reaching past the grid if it was shrunk. Older
    // files: paint at the image's size or the grid's.
    const loadPaint = (layer, picture) => {
      if (settings.paintScale) layer.extend(Math.round(picture.width / layer.scale), Math.round(picture.height / layer.scale));
      layer.load(picture, settings.paintScale ? null : { width: image.naturalWidth, height: image.naturalHeight }, this.fit);
    };
    // Every layer converts with its own character settings: an old document's, and a stack's layer without them, take the
    // document's (the file's, set above), so it shows as it did.
    let next = withChars(stack ?? layersFromOld(layers, { hasShapes: shapes?.size > 0 }), this.baseChars);
    if (this._takingProject) { // a room's project: the host's names, but whether a layer shows is each person's: kept for the same document, else cleared
      const mine = (id) => this._sameDocument && !!own.find((layer) => layer.id === id)?.hidden;
      next = next.map((layer) => Object.freeze({ ...layer, hidden: mine(layer.id) }));
    }
    if (stack) {
      // In use, the layer a new document's pick takes (followLayerPick): the edit layer, else the topmost cells layer.
      // A room's project keeps my pick if that layer is still there and I may pick it (not the bottom, unless I host), else the
      // cells layer in use: my pick if it's one, else the topmost.
      // Every other cells layer waits in _layerData, all of them there before the layers are, which the pick follows.
      const above = stack.filter((layer) => layer.kind === 'cells' && layer.id !== 'base').map((layer) => layer.id);
      const mine = above.includes(pickedBefore) ? pickedBefore : above.at(-1);
      this.editId = (this._takingProject ? mine : above.includes('edit') ? 'edit' : above.at(-1)) ?? 'edit';
      // The pick replaceImage gave the edit layer it opens with goes to that layer, so it doesn't fall to the base when
      // the stack has no edit layer.
      const workspace = useWorkspaceStore();
      if (this._takingProject) {
        const layer = stack.find(({ id }) => id === pickedBefore);
        workspace.pickedLayer = layer && (layer.id !== 'base' || this._sharing?.role === 'host') ? pickedBefore : this.editId;
      } else if (workspace.pickedLayer === 'edit' && !above.includes('edit')) workspace.pickedLayer = this.editId;
      if (layerPaint.size) this.ensureLayer();
      for (const id of above) {
        const picture = layerPaint.get(id);
        if (id === this.editId) {
          this.editCells = layerParts.get(id).editCells;
          if (picture) loadPaint(this.paintLayer, picture);
          this.hasPaint = !!picture && this.paintLayer.hasPaint;
          continue;
        }
        const paintLayer = picture ? markRaw(new PaintLayer({ cols: this.paintLayer.cols, rows: this.paintLayer.rows, scale: this.paintLayer.scale })) : null;
        if (paintLayer) loadPaint(paintLayer, picture);
        this._layerData.set(id, { editCells: layerParts.get(id).editCells, paintLayer, hasPaint: !!paintLayer?.hasPaint });
      }
    } else {
      this.editCells = editCells;
    }
    if (shapes?.size) this.shapes = shapes;
    this.layers = next;
    // On VECTOR it opens on the topmost vector layer (the pick at the start over could only be the first one's id).
    const top = next.findLast((layer) => layer.kind === 'vector'), workspace = useWorkspaceStore();
    const keeps = this._takingProject && next.find((layer) => layer.id === workspace.pickedLayer)?.kind === 'vector'; // a room's project: mine, if I'd picked a vector layer still there
    if (top && workspace.editorTab === 'vector' && !keeps) workspace.pickLayer(top.id);
    this.setBaseRecords(baseRecords);
    if (paint) {
      this.ensureLayer();
      loadPaint(this.paintLayer, paint);
      this.hasPaint = this.paintLayer.hasPaint;
      if (migrated) this.keepMigratedLook();
    }
    if (basePixels) {
      this.ensureLayer();
      // Saved at its scale (settings.baseScale, which the layer was made at). Older files: a pixel
      // per grid pixel, drawn up to the layer's scale.
      const k = settings.baseScale ?? 1;
      this.baseLayer.extend(Math.round(basePixels.width / k), Math.round(basePixels.height / k));
      this.baseLayer.load(basePixels);
    }
    // Every layer reaches as far as any was saved (they're extended together from here on).
    if (this.paintLayer) {
      const all = [this.paintLayer, this.baseLayer, ...[...this._layerData.values()].map((data) => data.paintLayer).filter(Boolean)];
      const cols = Math.max(...all.map((layer) => layer.cols)), rows = Math.max(...all.map((layer) => layer.rows));
      for (const layer of all) layer.extend(cols, rows);
    }
    // Files from before the base had its own pixels kept erased cells as a record: erase them
    // now (as part of loading, not an edit).
    const onGrid = erasedCells.filter(({ col, row }) => col < this.cols && row < charRowsOf(this.rows));
    if (onGrid.length) {
      this.eraseBase(onGrid);
      this.commitEdit();
      this.clearHistory();
    }
    if (animation?.frames.length > 1 && !this.inRoom && !this._takingProject) this.openFrames(animation); // a room holds a still: the file's still is what's open
    if (framesLost && !this.inRoom && !this._takingProject) toast(t('document.framesLost'));
    this.render();
    this.markSaved();
  } catch (error) {
    this.clearImage(); // the old document is gone by now: not half of this one to draw on or write
    throw error;
  }
}

export const documentActions = {
  // A new random seed for the layer with the id (the bottom's is the document's).
  randomizeSeed(id = 'base') {
    if (this.setLayerChars(id, { seed: generateSlug(2) })) this.commitLayerChars(); // one undo step
  },

  // A picture as a new document, with the base alone (withLayer: and Layer 1 above it).
  async setImageFromFile(file, { withLayer = false } = {}) {
    if (!file) return;

    return busyWhile(opening(file.name), async () => {
      const buffer = await file.arrayBuffer();
      let image;
      try {
        image = await loadImage(buffer, file.type);
      } catch (e) {
        const reason = e?.code === 'DECODE_IMAGE_FAILED' ? t('document.decodeImageFailed') : e.message;
        alert(t('document.openImageFailed', { name: file.name, reason }));
        return;
      }
      const ratio = (image.naturalWidth || 1) / (image.naturalHeight || 1);
      // Its shape in grid pixels (gridRatio) before it's in place: gridPicture's fitAspect, which in a font of another
      // shape needs findUniform now (replaceImage reads it again); at pixelAspect 1 it's the ratio either way.
      const shape = this.pixelAspect === 1 ? ratio : ratio * (findUniform(image, buffer) ? 1 : this.pixelAspect);

      this.replaceImage(image, buffer, {
        ...lockedGrid(this.cols, shape),
        ...sauceDefaults(),
        ...sliderDefaults(),
        ...nameOf(file),
        savedToFile: false,
      }, { baseOnly: !withLayer });
      this.markSaved();
      this.asOpened = true; // last, once it's all there (useAutosave writes it at once)
    });
  },

  // A blank canvas: a black picture blankScale(cols, rows) pixels a grid pixel. cols, rows: its size (grid pixels),
  // else the grid's; withLayer: with Layer 1 above the base (an opened ANSI file), else the base alone; picture: an
  // { image, imageBuffer }, or a promise of one, made at blankScale, in the black one's place (an art file opened as an
  // image); patch: more for replaceImage. It keeps the font in use (an art file's patch brings its own or none). False
  // when it couldn't start.
  async setBlankCanvas({ cols = this.cols || DEFAULT_COLS, rows = this.rows || DEFAULT_ROWS, withLayer = false, picture = null, ...patch } = {}) {
    try {
      picture = await (picture ?? blackPicture(cols, rows, blankScale(cols, rows)));
    } catch (e) {
      console.error('Failed to start a blank canvas', e);
      alert(t('document.blankFailed'));
      return false;
    }
    this.replaceImage(picture.image, picture.imageBuffer, {
      cols: Math.max(1, cols),
      rows: Math.max(1, rows),
      ...sauceDefaults(),
      ...sliderDefaults(),
      filename: t('common.untitled'),
      savedToFile: false,
      ...patch,
    }, { baseOnly: !withLayer });
    this.markSaved(); // nothing to lose until something is drawn
    return true;
  },

  // An .ans, .utf8ans, .asc, .txt, .xb or .bin file as a new document: a blank canvas its size with the art on
  // the base layer (layer 'base', to draw on top of), as edit cells over the black base ('edit', to
  // edit it), or drawn into the picture ('picture', for the image filters to work on), its palette and SAUCE in the
  // settings (the rest at their defaults, so the sliders leave it as the file shows it). Loading, not an edit: nothing to undo or save. A file that can't open
  // throws (with its userMessage) before anything changes. `art`: the file as read already (workspace.askArt). `kinds`: the
  // kinds of code to open with, given when the file is read again (a re-read); null for a first open, which takes
  // Synchronet's for a file that keeps codes (keepsCodes; @-codes when they were laid out) and pipe colors when they
  // were read, and says what else looks like codes. As an image a file's @-codes are the text they are: one read with
  // them laid out is read again.
  async openArtFile(file, { layer = 'base', art = null, kinds = null } = {}) {
    const plugins = usePluginStore(); // before any await: this Pinia's
    return busyWhile(opening(file.name), async () => {
      if (!art || (layer === 'picture' && art.reads.atCodes)) {
        art = await readArt(file, await knownBlocksOf(useWorkspaceStore().userFonts), plugins, { ...art?.reads, ...(layer === 'picture' && { atCodes: false }) });
      }
      const { sauce } = art;
      const stored = art.xbin && art.font ? (useWorkspaceStore().userFonts ?? await loadFonts().catch(() => [])).find((f) => f.id === fontId(art.font)) : null; // the lines and sets kept in this browser for the XBin's font
      const reason = this.inRoom && art.xbin && notSetUp(art.font); // a room can't edit blocks, so it takes no font that needs it
      if (reason) return void toast(reason);
      // An .ans whose SAUCE names a library font opens in it (kept in Yours); a font that can't be fetched leaves it in the one in use.
      let named = null;
      if (/\.(ans|bin)$/i.test(file.name) && sauce?.fontName && !this.inRoom) { // a CP437 file: a .utf8ans's characters need the font in use
        try {
          const file = await sauceFont(sauce.fontName);
          if (file) {
            const kept = await addBitmapFont(file);
            const workspace = useWorkspaceStore();
            workspace.userFonts = [...(workspace.userFonts ?? []).filter((f) => f.id !== kept.id), kept];
            named = await storedBitmapFont(kept.id); // the BitmapFont the settings hold
          }
        } catch {
          toast(t('font.sauceNotFetched', { name: sauce.fontName }));
        }
      }
      // An XBin's own font, with the lines, sets and width answer kept in this browser for it.
      const own = art.xbin && art.font && { ...art.font, lines: stored?.lines, sets: stored?.sets, width: stored?.width, ...(stored?.charset && { charset: stored.charset }) };
      const ask = asksWidth(named ?? own); // narrow with no answer: opened narrow, and asked
      const settings = {
        ...settingDefaults(),
        cols: art.cols,
        rows: 2 * art.rows,
        ...nameOf(file),
        // the font in use stays, but an XBin sets it: its own, or none (IBM VGA, below)
        ...(named || art.xbin ? fontSettingsOf(named ?? own) : { fontBitmap: this.fontBitmap, fontName: this.fontName, fontBlocks: this.fontBlocks, fontLines: this.fontLines, fontSets: this.fontSets, fontWidth: this.fontWidth, fontCharset: this.fontCharset }),
        ...(Array.isArray(art.palette) && art.palette.some((hex, i) => hex !== PALETTES.cga[ANSI_OF_DOS[i]].hex)
          ? { quantize: 'palette', palette: art.palette.join(' ') } // an XBin's own 16, in its DOS order
          : { quantize: Array.isArray(art.palette) ? 'cga' : art.palette }),
        renderStyle: 'ansi',
        savedToFile: false,
        ...(sauce && {
          sauceTitle: sauce.title,
          sauceAuthor: sauce.author,
          sauceGroup: sauce.group,
          sauceDate: sauce.date,
          sauceUserComments: sauce.comments.join('\n'),
          sauceFontName: sauce.fontName,
          sauceUse9pxFont: sauce.use9pxFont,
          sauceLetterSpacing: letterSpacingOf(sauce.flags), // the file's own, whatever the drawing was at
        }),
        sauceRecord: keptRecord(sauce, art.cols, art.rows),
        sauceIceColors: art.iceColors, // an .ans's record (or its code), an XBin's NON_BLINK, a .bin's record
        // the kinds are part of the open, so there's no undo step after it; as an image, none (a picture has no text)
        codeKinds: layer === 'picture' ? '' : kinds !== null ? cleanKinds(kinds) : withKinds(keepsCodes(art) ? (art.reads.atCodes ? 'ctrlA at' : 'ctrlA') : '', ['pipeColors'], art.reads.pipeColors),
        colorCodes: layer !== 'picture' ? art.colorCodes : '',
        codes: layer !== 'picture' ? art.codes : {}, // as an image, none
      };
      // As an image: the cells drawn into the picture in the font the drawing opens in, and the base alone, nothing pinned,
      // with the characters picked again By shape from the file's own (fitted to that font, as processParams fits them).
      // In a Latin-1 font a UTF-8 file's characters are text, é going in at its byte (fromText), and a CP437 file's are its
      // bytes, each its slot's own (bytesAsCells). An XBin's are its font's slots already.
      const drawn = drawingFontOf({ ...sauceDefaults(), ...settings });
      if (art.text && charsetOf(drawn) === 'latin1') art = { ...art, cells: art.cells.map((cell) => (cell && !cell.wide ? { ...cell, char: fromText(cell.char, drawn) } : cell)) };
      else if (!art.xbin) art = { ...art, cells: bytesAsCells(art.cells, drawn) };
      const font = layer === 'picture' && drawn;
      // A slot 0 (␀) comes only with an XBin's font, which the drawing opens in, so it's that font's glyph (with no font
      // the reader gives byte 0 as CP437's space).
      const used = layer === 'picture' && [...new Set(art.cells.map((cell) => cell.char))].join(''), chars = font ? fontChars(used, font) : used;
      const opened = await this.setBlankCanvas({
        withLayer: layer !== 'picture',
        ...settings,
        // its pixels grid pixels, as a working copy's are: it fills the grid in any cell shape (gridPicture)
        ...(layer === 'picture' && { picture: artPicture(art, font, settings.patternLight / 100), imageIsWorkingCopy: true, charChoice: 'shape', charChoiceAscii: 'shape', chars, charsAscii: chars }),
      });
      if (!opened) return;
      // The file is held with the way it opened, in memory only, until another drawing opens (newDocument).
      this._artFile = markRaw({ file, layer, keptBy: art.keptBy ?? null, found: art.found, ats: art.found.at?.count ?? 0, guessed: !!art.guessed, reads: art.reads, colorsOver: art.colorsOver });
      // Read for its codes, so they're shown: again from Codes in (kinds), or with its pipe colors by its size note's
      // button (workspace.askArt), the one first read that takes them (as an image it keeps none). A file a format kept
      // codes of, with codes of its own, keeps them hidden then, as its note says they are, with Show codes (offersShow).
      // Its @-codes as text aren't codes: Review offers them.
      const kept = countAll(art.codes);
      const offersShow = layer !== 'picture' && kept > 0;
      if (kinds !== null || (art.reads.pipeColors && layer !== 'picture' && !offersShow)) useWorkspaceStore().codesShown = true;
      if (art.xbin && !art.font) useWorkspaceStore().displayFont = 'vga'; // an XBin with no font of its own is drawn in IBM VGA's
      if (layer !== 'picture') {
        const cells = art.cells.map((cell, i) => ({ col: i % art.cols, row: Math.floor(i / art.cols), ...cell }));
        if (layer === 'edit') this.writeEditCells(cells.map(({ col, row, ...attrs }) => ({ col, row, attrs }))); // char, fg, bg and any 256-color index
        else this.writeBaseCells(cells);
        // Alone, the ledger needn't record it (every cell, at 500k cells half a second): clearHistory would drop it next. In a
        // room it goes out numbered, as any host's edit does.
        if (this._stroke && !this._sharing) this._stroke.unrecorded = true;
        this.commitEdit();
        this.clearHistory();
      }
      this.render();
      this.markSaved();
      this.asOpened = true;
      sayBlinkSteady.call(this); // first: a word on the font, when there is one, matters more
      if (ask) askFontWidth(this.drawingFont); // the one toast, before any about blocks
      else if (art.font) sayMissingBlocks(this.drawingFont); // an XBin's own font, missing blocks besides its lower half
      // What it says about codes, last so it's the toast that shows, unless the font's width is being asked. Read again:
      // only the color codes past the list's most. Else the note on the codes a format kept (keepsCodes), and Review
      // when a kind that isn't on was found (as an image, only pipe colors: a picture has no text), and with neither, the
      // color codes past the most of a drawing that keeps the list. A format's own note, said as the file was read, is
      // said again before either, so neither takes its place.
      if (ask) return;
      const sayOver = () => toast(t('document.codes.colorsOver', { count: formatNumber(art.colorsOver) }, art.colorsOver));
      if (kinds !== null) {
        if (art.colorsOver > 0) sayOver();
        return;
      }
      const on = [...(layer === 'picture' ? [] : settings.codeKinds.split(' ')), ...(art.reads.pipeColors ? ['pipeColors'] : [])];
      const review = Object.entries(art.found).some(([id, { count }]) => count > 0 && !on.includes(id) && (layer !== 'picture' || id === 'pipeColors'))
        && { label: t('document.codes.review'), run: () => { useWorkspaceStore().codesDialog = true; } };
      const note = keepsCodes(art) && codesNote({ kept, ...art.codesLeft, animates: art.animates }, layer);
      const show = note && offersShow && { label: t('document.codes.show'), run: () => { useWorkspaceStore().codesShown = true; } };
      const [action, second] = [show, review].filter(Boolean); // a second button stands only beside a first
      const said = (words) => (art.note ? `${art.note} ${words}` : words);
      if (note) toast(said(note), { action, second });
      else if (review) toast(said(t('document.codes.looksLike')), { action: review });
      else if (settings.colorCodes && art.colorsOver > 0) sayOver();
    });
  },

  // The held file (_artFile), or the file given, read again through readArt with the reader's options ({ pipeColors,
  // plain, atCodes }: rereads in lib/codes.js). The art, for openArtFile to open or a paste to add; a file that can't be
  // read throws (with its userMessage) and nothing changes.
  async readArtAgain(options, file = this._artFile.file) {
    const workspace = useWorkspaceStore(), plugins = usePluginStore(); // before any await: this Pinia's
    return busyWhile(opening(file.name), async () => markRaw(await readArt(file, await knownBlocksOf(workspace.userFonts), plugins, options)));
  },

  // An .svg file as a new document: a blank canvas at the default size, named for the file, on VECTOR with the
  // file's art as shapes (addSvg, readySvg first). A file that isn't SVG throws (with its userMessage) before anything changes.
  async openSvgFile(file) {
    return busyWhile(opening(file.name), async () => {
      const text = await file.text();
      await readySvg(text);
      const refusal = svgRefusal(fitSvg(readSvgFile(text), MOST_SHAPES, 0), MOST_SHAPES);
      if (refusal) return void toast(refusal); // the drawing stays
      if (!(await this.setBlankCanvas({ cols: DEFAULT_COLS, rows: DEFAULT_ROWS, ...nameOf(file) }))) return;
      useWorkspaceStore().editorTab = 'vector';
      this.addSvg(text, file.name);
      this.asOpened = true;
    });
  },

  // Swap in a new base image and start a fresh document around it (out of an art layer first): with the base and the
  // edit layer, which a project's own layers replace as it opens, or with baseOnly the base alone (newLayers). A plugin
  // solver's options are the patch's (a file's own: replaced, not merged with the last drawing's, by putSettings), else
  // the last drawing's, kept as the choice of solver is, before the new layers take the document's character settings.
  replaceImage(image, imageBuffer, patch = {}, { baseOnly = false } = {}) {
    if (this._artInside) this.leaveArt();
    if (imageBuffer) findUniform(image, imageBuffer); // a blank canvas reopened fills the grid again
    this.renderer.reset();
    this.activePalette = [];
    putSettings(this, {
      documentId: randomId(),
      fileId: randomId(), // a new drawing's; a file opened brings its own in the patch
      filePath: null, // desktop: a project opened from its file says it after
      fileHandle: null, // the same, on the web
      fit: null,
      aspectRatio: 0, // a new picture's lock keeps its own shape; a loaded file's comes in the patch
      pickedUp: null, // a picked-up drawing's (restoreDocument says so after)
      paintScale: null,
      baseScale: null, // a loaded file's comes in the patch
      imageIsWorkingCopy: false,
      asOpened: false, // an opened file says so once it's all there
      fileExt: null,
      ...patch,
      image: shallowRef(image),
      imageBuffer,
      paintLayer: null,
      baseLayer: null,
      editCells: new Map(),
      shapes: new Map(),
      hasPaint: false,
      lowerCells: [], // the last drawing's: an edit before the render that's queued waits for it (recompose, recomposeUpper)
    });
    newLayers(this, { baseOnly });
    this.newDocument();
  },

  // The base layer's records, kept in step with the renderer's copy.
  setBaseRecords(records) {
    this.baseRecords = records;
    this.renderer.baseRecords = records;
  },

  // The current settings and edits are what's on disk (or there's nothing to lose).
  markSaved() {
    this.savedSettings = savedJson(this);
    this.savedEditVersion = this.editVersion;
  },

  clearImage() {
    if (this._artInside) this.leaveArt();
    this.renderer.reset();
    this.activePalette = [];
    putSettings(this, { // the plugin filters' values replaced, not merged
      image: null,
      imageBuffer: null,
      documentId: null,
      fileId: null,
      filePath: null,
      fileHandle: null,
      savedToFile: false,
      asOpened: false,
      fit: null,
      pickedUp: null, // a picked-up drawing's (restoreDocument says so after)
      filename: null,
      fileExt: null,
      cells: [],
      composedCells: [],
      lowerCells: [],
      renderedCells: [],
      paintLayer: null,
      baseLayer: null,
      baseScale: null,
      editCells: new Map(),
      shapes: new Map(),
      hasPaint: false,
      ...sliderDefaults(), // the start screen's, for the next drawing
    });
    newLayers(this);
    this.newDocument();
    this.markSaved();
  },

  // A fresh document: no base records or pixels, no history, and the selection (and the Picker's
  // last pick) dropped, the Text tool's caret put away, and its codes hidden, none being placed or typed.
  newDocument() {
    this._document = (this._document ?? 0) + 1; // Bake and Merge into the image check they're still in the same one
    this.setBaseRecords(EMPTY_BASE);
    this.renderer.baseLayer = this.renderer.shapes = this._shapeLayer = null;
    this._stroke = null;
    this.dropHeard();
    if (this._sameDocument) return; // a host's project bringing this one up to date (openFromHost)
    this.clearHistory();
    this.resetFrames();
    const workspace = useWorkspaceStore();
    workspace.selection = workspace.selectionOffset = workspace.lastPick = workspace.pointerCell = null;
    workspace.textCursor = workspace.lastTextCursor = null;
    Object.assign(workspace, { codesShown: false, codesDialog: false, placingCode: false, codeDraft: null });
    this._artFile = null; // an art file opened says so after (openArtFile)
    workspace.inputScrollX = workspace.inputScrollY = workspace.ansiScrollX = workspace.ansiScrollY = null; // each view starts afresh (EditorViewport)
  },

  // Save and export take the name typed in the save dialog (fileStem: without the extension); it
  // renames the document, so the next save starts from it.
  rename(filename) {
    if (filename?.trim()) this.filename = filename.trim();
  },

  // On desktop the file is written where the system's save box says, or over the project's own file (filePath) with
  // no box (Save As, `as`, always asks). False when the box is canceled. What's marked saved is the project as written:
  // a room's changes heard while the box is open are still unsaved. On the web where the browser savesInPlace, the same
  // with its handle (fileHandle) and save picker, which come first: the browser asks only straight after a key or click.
  async saveProject(filename = this.filename, { as = false } = {}) {
    if (!this.image || !this.imageBuffer) return false;
    this.ensureLayer(); // a grid change the render hasn't followed yet is its undo step before the save, not after
    this.commitPending(); // an open typing run counts as saved, not as an edit made after saving

    let handle = null;
    if (!DESKTOP && savesInPlace()) {
      handle = await projectTarget(this.fileHandle, { suggestedName: `${filename}${PROJECT_EXTENSION}`, description: t('save.projectFileType'), as });
      if (!handle) return false;
    }
    const [settings, version] = [savedJson(this), this.editVersion];
    // On desktop the note goes before the system's save box comes up.
    const blob = await busyWhile(saving(`${filename}${PROJECT_EXTENSION}`), () => this.projectFile());
    if (DESKTOP) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const saved = await desktop.saveProject({ bytes, name: `${filename}${PROJECT_EXTENSION}`, path: this.filePath, as });
      if (!saved) return false;
      this.filePath = saved;
      this.rename(nameOf({ name: saved.split(/[\\/]/).pop() }).filename);
      this.fileExt = PROJECT_EXT;
      Object.assign(this, { savedSettings: settings, savedEditVersion: version, savedToFile: true });
      return true;
    }
    if (handle) {
      await writeFileHandle(handle, blob);
      this.fileHandle = markRaw(handle);
      this.rename(nameOf(handle).filename);
      this.fileExt = PROJECT_EXT;
      Object.assign(this, { savedSettings: settings, savedEditVersion: version, savedToFile: true });
      return true;
    }
    this.rename(filename); // once there's a file to give the name to
    this.fileExt = PROJECT_EXT;
    downloadBlob(blob, `${this.filename}${PROJECT_EXTENSION}`);
    this.markSaved();
    this.savedToFile = true;
    return true;
  },

  // The drawing as its .pho file, as Save writes it, and nothing Save does besides: nothing is renamed, marked saved,
  // downloaded or noted as busy, and no undo step is made. An issue report carries it, if the person says so
  // (components/IssueReportDialog.vue). Null with no drawing open.
  // The file carries the drawing's id (projectParts doesn't: it's what a room is sent too).
  // The file is a PNG of the drawing (inside an art layer, the whole drawing with the layer as it is, never the layer's own view) with the project inside, and the art a terminal shows.
  // Laid out for a terminal unless the person said not to (the Save dialog's choice, kept: saveForTerminal).
  // Typed as bytes, as .phosphor's were: a browser could rename a download typed image/png to .png.
  async projectFile() {
    if (!this.image || !this.imageBuffer) return null;
    const parts = await this.projectParts({ forFile: true });
    const project = new Uint8Array(await (await gzipped(await writeProject({ imageBuffer: this.imageBuffer, ...parts, settings: { ...parts.settings, fileId: this.fileId } }))).arrayBuffer());
    const lines = charRowsOf(this.rows);
    // The drawing as its .utf8ans export with no SAUCE, for a terminal the file is printed in (docs/pho.md, In a
    // terminal); made only when the file can be laid out for one.
    const art = async () => new Uint8Array(await new AnsiFile(this.cols, lines, cellsAs(this.callersView(this.artDrawingCells({ steady: true })), this.drawingFont, 'text')).toBlob({ utf8: true, colorMode: this.quantize, iceColors: this.sauceIceColors, sauce: false }).arrayBuffer());
    return new Blob([await phoFile(await cellsPng(this.cols, lines, this.callersView(this.artDrawingCells())), project, useWorkspaceStore().saveForTerminal ? art : null)], { type: 'application/octet-stream' });
  },

  // What a .pho file holds besides the image, all of it as of the call (a canvas is copied when
  // toBlob is called), since a room's changes go on while the blobs are made. Inside an art layer, the drawing
  // is the one kept aside (enterArt).
  // Layers that fit the old form (legacySlots) are written in it: its cells layer's cells and paint as the edit layer's,
  // whatever its id, its frame keys bare and its shapes naming no layer. Any other stack is written in the stack form,
  // every cells layer with its own cells and paint; always so in a room (what it's sent, and autosave, which a host's reload
  // reads back), as the old form renames them, but for a file (forFile: Save), which older copies of Phosphor can then open.
  async projectParts({ forFile = false } = {}) {
    const slots = this._sharing && !forFile ? null : legacySlots(this.layers, this.baseChars);
    const drawingOf = (id) => (id === this.editId ? this._artInside ?? this : this._layerData.get(id)) ?? NO_DRAWING;
    const above = this.layers.filter((layer) => layer.kind === 'cells' && layer.id !== 'base');
    const drawings = slots ? [drawingOf(slots.cells)] : above.map(({ id }) => drawingOf(id));
    const scaled = drawings.find((drawing) => drawing.paintLayer) ?? NO_DRAWING;
    // paintScale: with no layer painted yet, the grid's, or the artist's would be the default.
    const parts = {
      settings: { ...Object.fromEntries([...SAVED_KEYS, 'hasPaint', 'fit', 'imageIsWorkingCopy'].map(key => [key, key === 'hasPaint' ? drawings.some((drawing) => drawing.hasPaint) : this[key]])), paintScale: scaled.paintLayer?.scale ?? this.paintLayer?.scale ?? null, baseScale: this.baseLayer?.scale ?? null },
      baseRecords: this.baseRecords,
      shapes: slots ? new Map([...this.shapes].map(([key, shape]) => [key, withoutLayer(shape)])) : this.shapes,
    };
    if (this.hasFrames) { // as of the call, as the rest is
      this.noteFrame();
      this.resolvedOf(this.frames.length - 1); // every key frame's shape as it shows, kept on it
      const frames = serializeFrames(this.frames, this.pixelAspect);
      parts.animation = { frames: slots ? oldFrames(frames, slots.cells) : frames, frame: this.frame, fps: this.fps };
    }
    const baseBlob = this.baseLayer?.hasPaint ? this.baseLayer.toBlob() : null;
    if (slots) {
      const paintBlob = drawings[0].paintLayer?.toBlob() ?? null;
      return { ...parts, editCells: drawings[0].editCells, layers: savedLayers(this.layers, { hasShapes: this.shapes.size > 0, baseChars: this.baseChars }), paintBlob: await paintBlob, baseBlob: await baseBlob };
    }
    const paintBlobs = drawings.map((drawing) => (drawing.hasPaint ? drawing.paintLayer.toBlob() : null));
    const stack = await Promise.all(this.layers.map(async (layer) => {
      const at = above.indexOf(layer);
      return at < 0 ? { ...layer } : { ...layer, editCells: drawings[at].editCells, paintBlob: await paintBlobs[at] };
    }));
    return { ...parts, stack, paintBlob: null, baseBlob: await baseBlob };
  },

  async loadProject(file) {
    if (!file) return;

    try {
      const opened = await busyWhile(opening(file.name), async () => {
        const parts = await readProject(file);
        const { fontBitmap, fontName, fontBlocks } = parts.settings ?? {};
        const reason = this.inRoom && fontBitmap && notSetUp(withBlocks(decodeFont(fontBitmap, fontName), fontBlocks)); // a room can't edit blocks, so it takes no font that needs it (a restore is never refused: losing the drawing is worse)
        if (reason) {
          toast(reason);
          return false;
        }
        await this.openParts(parts, { filename: nameOf(file).filename, fileExt: PROJECT_EXT });
      });
      if (opened === false) return;
      this.savedToFile = true;
      this.filePath = file.desktopPath ?? null; // desktop: where it was opened from, for Save to write over
      this.fileHandle = file.fileHandle ? markRaw(file.fileHandle) : null; // the same on the web (pickFile, a drop)
      this.asOpened = true; // last: autosave writes the record at once, with the file it's saved to
      sayBlinkSteady.call(this);
    } catch (e) {
      console.error('Failed to load project file', e);
      const reason = e?.code === 'INVALID_PROJECT' ? t('document.invalidProject') : e?.code === 'DECODE_IMAGE_FAILED' ? t('document.decodeImageFailed') : e.message;
      alert(t('document.loadProjectFailed', { reason }));
    }
  },

  // Autosave's record as the open document, as unsaved as it was. Without a documentId it's a new
  // document, a copy. Throws, for the caller to decide what that means.
  // pickedUp: from the start screen's list (unsavedChanges).
  async restoreDocument({ record, imageBuffer }, { documentId, pickedUp = false }) {
    await busyWhile(opening(record.fileExt ? `${record.filename}.${record.fileExt}` : record.filename), async () => {
      const parts = await readProject(new Blob([record.rest]));
      await this.openParts({ ...parts, imageBuffer }, { filename: record.filename, fileExt: record.fileExt, documentId });
    });
    this.savedToFile = record.savedToFile;
    // The file it was saved to (a copy has none of its own). The browser asks again before Save writes over it.
    this.fileHandle = documentId && record.fileHandle ? markRaw(record.fileHandle) : null;
    if (record.dirty) {
      this.savedSettings = record.savedSettings;
      this.savedEditVersion = this.editVersion - 1;
      if (pickedUp) this.pickedUp = { editVersion: this.editVersion, settings: savedJson(this) };
    }
  },

  // A project's parts (readProject) as the open document. Without a documentId it gets a new one.
  // If it throws, either nothing has changed or no document is open.
  async openParts(parts, options) {
    const pictures = await loadParts(parts);
    if (this._sharing?.role === 'artist') return; // a host's project landed meanwhile (an artist's reload, racing autosave's restore)
    showParts.call(this, parts, pictures, options);
  },

  // The same for the project a host sends an artist (takeProject is the only caller), the one way past
  // HOST_ONLY_ACTIONS, which refuse openParts and what it calls. Open only while it's written, in one go:
  // nothing a person presses can get in. What's open goes first, as it's on the document being replaced.
  // sameDocument: undo and the selection stay (takeProject says when).
  // The busy note names it as the room does (an artist's filename is the room's name).
  async openFromHost(parts, { sameDocument = false, ...options }) {
    return busyWhile(opening(options.filename), async () => {
      const pictures = await loadParts(parts);
      this.commitPending();
      this._takingProject = true;
      this._sameDocument = sameDocument;
      try {
        showParts.call(this, parts, pictures, { fileId: null, ...options }); // the host's drawing, not one of this browser's (unless it's mine: handover)
      } finally {
        this._takingProject = false;
        this._sameDocument = false;
      }
    });
  },

  // The cells as a caller sees them: each laid-out code's cells show its placeholder (the cells themselves when none is laid).
  callersView(cells) {
    return callerCells(cells, this.cols, this.laidCodes);
  },

  // Every frame's cells, built as a still is, for an export (steadyCells).
  async animationCells() {
    this.commitPending();
    const cells = [];
    for (let i = 0; i < this.frames.length; i++) {
      const built = await this.builtFrame(i);
      cells.push(this.steadyCells(built.cells, { maps: [built.editCells], art: false })); // without iCE colors, as the ANSI view shows them
    }
    return cells;
  },

  // The animated formats, written from every frame: 'ansimation' (.ans), 'utf8ansimation' (.utf8ans), 'cast', 'gif' or 'mp4'
  // (and 'gif' for a still drawing that blinks: two frames, letters on and off). Throws with userMessage
  // what the save dialog should say. A GIF or video tells progress the share of its frames written, as it goes. deliver
  // takes the file (its blob and name): a download unless it's given (the Export dialog's Share). sauce: false writes
  // an animated ANSI file with no SAUCE record.
  async exportAnimation(format, { filename = this.filename, progress, deliver = downloadBlob, sauce = true } = {}) {
    const ext = { ansimation: 'ans', utf8ansimation: 'utf8ans' }[format] ?? format;
    const blob = await busyWhile(saving(`${filename}.${ext}`), async () => {
      // A still drawing's GIF (offered while something blinks): the blink's two halves, each as long as the ANSI view shows it.
      const lines = charRowsOf(this.rows), blink = format === 'gif' && !(this.hasFrames && this.animate) && this.blinkingBackgrounds;
      if (blink && this._artInside) this.leaveArt();
      if (blink) this.commitPending();
      const still = blink && this.steadyCells();
      const frames = blink ? [true, false].map((lit) => still.map((cell) => blinkCell(cell, blink, lit))) : await this.animationCells();
      const pictures = CALLERS_VIEW.includes(format) ? frames.map((frame) => this.callersView(frame)) : frames; // MP4, GIF and .cast: the placeholders show
      const as = (kind, of = frames) => of.map((frame) => cellsAs(frame, this.drawingFont, kind)); // a Latin-1 font's text and bytes (BitmapFont.cellsAs)
      const durations = blink ? [BLINK_MS, BLINK_MS] : this.frames.map((frame) => frameDuration(frame, this.fps));
      if (format === 'ansimation' || format === 'utf8ansimation') {
        const utf8 = format === 'utf8ansimation';
        return new Blob([AnsiFile.animationBytes(this.cols, lines, as(utf8 ? 'text' : 'bytes'), { utf8, colorMode: this.quantize, iceColors: this.sauceIceColors, sauce: sauce && this.sauceFields() })], { type: 'application/octet-stream' });
      } else if (format === 'cast') {
        return new Blob([castText(this.cols, lines, as('text', pictures), durations.map((ms) => ms / 1000), { colorMode: this.quantize })], { type: 'application/x-asciicast' });
      } else if (format === 'mp4') {
        const bytes = await videoFile(pictures, this.cols, lines, durations, {
          smooth: useWorkspaceStore().smoothText,
          progress,
          unencodable: () => {
            throw Object.assign(new Error('Too large for a video'), { userMessage: t('save.videoTooLarge') });
          },
        });
        return new Blob([bytes], { type: 'video/mp4' });
      } else {
        const bytes = await gifFile(pictures, this.cols, lines, durations.map(gifDelay), {
          smooth: useWorkspaceStore().smoothText,
          progress,
          tooLarge: (pixels) => {
            if (pixels <= MAX_GIF_PIXELS) return;
            throw Object.assign(new Error('Too large for a GIF'), { userMessage: t('save.gifTooLarge') });
          },
        });
        return new Blob([bytes], { type: 'image/gif' });
      }
    });
    exported.call(this, filename, ext);
    await deliver(blob, `${filename.trim() || this.filename}.${ext}`);
  },

  // What an art file's SAUCE record says, from the SAUCE tab. An opened file's record comes out as it went in
  // (sauceRecord keeps its flags and size, the size until a resize), with nothing added but what was changed (Letter
  // spacing changes only its bits of the flags, iCE colors only its bit 0). Another drawing's is Phosphor's own: its empty date and font filled
  // in, and Phosphor's comment lines before the person's.
  sauceFields() {
    const kept = keptFields(this.sauceRecord, this.cols, charRowsOf(this.rows));
    const asIs = (value) => (kept ? value : value || undefined);
    const own = this.sauceRecord ? [] : [
      `Created with Phosphor`,
      `Params: seed=${this.seed}, smoothing=${this.smoothing}, quantize=${this.quantize}`,
      `Adjust: brightness=${this.brightness}%, contrast=${this.contrast}%, saturation=${this.saturation}%, invert=${this.invert}%`,
      `Effects: blur=${this.blur}, sharpen=${this.sharpen}, flatten=${this.flatten}, edges=${this.edges} (${this.edgeColor}), thickness=${this.edgeThickness}`,
    ];
    const typed = this.sauceUserComments ? this.sauceUserComments.split('\n') : [];
    return {
      ...kept,
      flags: (withLetterSpacing(kept?.flags ?? (this.sauceUse9pxFont ? 4 : 2), (this.drawingFont?.cellWidth ?? 8) < 8 ? '8' : this.sauceLetterSpacing) & ~1) | (this.sauceIceColors ? 1 : 0), // a narrow drawing writes 8px
      fontName: asIs(this.sauceFontName),
      title: this.sauceTitle,
      author: this.sauceAuthor,
      group: this.sauceGroup,
      date: asIs(this.sauceDate),
      comments: own.length && typed.length ? [...own, '', ...typed] : [...own, ...typed],
    };
  },

  // How the SAUCE tab's comments fit the record, counted as the export writes them (Sauce.js commentLines), Phosphor's
  // own lines included: the record lines, how many are Phosphor's, and past 255, the field's line the record stops in.
  sauceCommentFit() {
    const { comments } = this.sauceFields();
    const typed = this.sauceUserComments ? this.sauceUserComments.split('\n').length : 0;
    return commentLines(comments, comments.length - typed);
  },

  // How many of the drawing's codes an export as id leaves out (the Export dialog's note): every one, but through a
  // plugin's format that writes codes (its write.code), those it can't write, counted by writing the file as exportFile
  // does, under the hang mark, and with @-codes on in an .ans, .utf8ans or .txt, those that aren't @-codes on a row laid
  // out (as AnsiFile writes them, with the codes and layout exportFile gives). Null when that format refuses the
  // palette, or fails: kept on its plugin's row, as notes are (Phosphor's own error warned of in the console).
  codesLeftOut(id, { sauce = true, options = {} } = {}) {
    const all = countAll(this.codes), plugins = usePluginStore();
    const codes = AT_WRITERS.includes(id) && atCodesOf(this);
    if (all && codes) return new AnsiFile(this.cols, charRowsOf(this.rows), this.steadyCells()).unwrittenCodes({ codes, laid: this.laidCodes });
    const format = all && isSolverRef(id) ? writingFormat(id, plugins) : null;
    if (!format?.def.write.code) return all;
    if (paletteRefusal(format.def, this.quantize)) return null;
    try {
      return writeArt(format, '', options, (write, values) => {
        const [file, opts] = formatFile(this, write, values, sauce);
        return file.unwrittenCodes(opts);
      }, plugins);
    } catch (error) {
      if (isAppError(error)) console.warn('Counting the codes a format leaves out ran into Phosphor\'s own error', error);
      return null;
    }
  },

  // .ans is CP437: the save dialog lists the characters it can't keep (AnsiFile.unmappable) first. Out of an art layer
  // first: the cells then are the layer's alone, without the drawing.
  // 'png' is the frame showing as the ANSI view draws it, hard-edged unless smooth is asked for (whatever the view's own
  // setting is: the art's own colors index to a far smaller file), at one pixel per font pixel. deliver takes the file (its blob and name): a download unless it's given.
  // sauce: false writes an ANSI file with no SAUCE record. 'txt' is the characters alone as they show, a line per row the
  // grid's width: no colors, escape codes or SAUCE record (selectionText's, as a copy puts on the clipboard), so it opens
  // again at its size; with pipe colors on, the screen they say, its colors as pipe codes (TextFile.js). encoding: a
  // .txt's, 'utf8' or 'cp437' (each row ending CR LF). 'bin' is BinaryText: CGA's 16 alone, and always a record, the one
  // place it keeps its width. extension is the file's own (a format with more than one picks), the format's first by
  // default. A plugin's format is its ref (plugins/formats.js): written through its hooks under the
  // hang mark with options (its values by id, each left out at its default), with the drawing's codes for one that writes
  // them, refusing a palette it can't write; a failure throws with the plugin's words, kept on its row. A row with
  // @-codes is written as a board lays it out (laidCodes), by a format that writes codes, and with @-codes on by an
  // .ans, .utf8ans or .txt too, whose writers take the codes then alone.
  async exportFile(id, { filename = this.filename, smooth = false, deliver = downloadBlob, sauce = true, encoding = 'utf8', extension, options = {}, ...opts } = {}) {
    const plugins = usePluginStore(); // before any await: this Pinia's
    const format = isSolverRef(id) ? writingFormat(id, plugins) : null;
    if (isSolverRef(id) && !format) throw new Error(`No format ${id} on offer`);
    extension ??= format?.def.extensions[0] ?? EXPORT_FORMATS.find((f) => f.id === id)?.ext ?? id;
    const refused = format && paletteRefusal(format.def, this.quantize);
    if (refused) throw Object.assign(new Error(refused), { userMessage: refused });
    if (this._artInside) this.leaveArt();
    const lines = charRowsOf(this.rows);
    if (id === 'xb' && !this.xbinPalette) throw Object.assign(new Error('XBin holds 16 colors'), { userMessage: t('export.errors.xbinPalette') });
    if (id === 'bin' && this.quantize !== 'cga') throw Object.assign(new Error('BinaryText holds CGA\'s 16'), { userMessage: t('export.errors.binPalette') });
    const blob = await busyWhile(saving(`${filename}.${extension}`), async () => {
      const cells = this.steadyCells(); // without iCE colors, as the ANSI view shows them
      const laid = this.laidCodes, codes = atCodesOf(this), seen = CALLERS_VIEW.includes(id) ? this.callersView(cells) : cells;
      if (format) {
        return writeArt(format, `${filename}.${extension}`, options, (write, values) => {
          const [file, opts] = formatFile(this, write, values, sauce);
          return file.toBlob(opts);
        }, plugins);
      }
      if (id === 'txt') {
        const cp437 = encoding === 'cp437';
        const bytes = textFile(cellsAs(cells, this.drawingFont, cp437 ? 'bytes' : 'text'), this.cols, lines, { colors: this.pipeColorsOn ? this.colorCodeMap : null, encoding, laid, codes });
        return new Blob([bytes], { type: cp437 ? 'application/octet-stream' : 'text/plain;charset=utf-8' });
      }
      return (id === 'png'
        ? drawnCells(this.cols, lines, { smooth }, ({ width, height, rgba }) => pngBlob(width, height, rgba(seen)))
        : id === 'xb'
        // NON_BLINK as the drawing shows it: blinking only in a 16-color drawing, so another palette's 8 to 15 stay steady
          ? new Blob([writeXBin({ cols: this.cols, rows: lines, cells: seen, palette: this.xbinPalette, font: this.drawingFont ?? await vgaBitmapFont(), sauce: sauce && this.sauceFields(), iceColors: !this.blinkingBackgrounds })], { type: 'application/octet-stream' })
          : id === 'bin'
            ? new Blob([writeBinaryText({ cols: this.cols, rows: lines, cells: cellsAs(seen, this.drawingFont, 'bytes'), sauce: this.sauceFields() })], { type: 'application/octet-stream' })
            : new AnsiFile(this.cols, lines, cellsAs(cells, this.drawingFont, id === 'utf8ans' ? 'text' : 'bytes')).toBlob({
              sauce: sauce && this.sauceFields(),
              colorMode: this.quantize,
              iceColors: this.sauceIceColors,
              utf8: id === 'utf8ans',
              laid,
              codes,
              ...opts,
            }));
    });
    exported.call(this, filename, extension);
    await deliver(blob, `${filename.trim() || this.filename}.${extension}`);
  },

  // Files from before the cell layer drew char edits over paint; now paint draws over edit
  // cells. A migrated char edit on paint takes that paint's colors and the paint is removed, so
  // the file looks as it did. Runs on load, before it's marked saved; not undoable.
  keepMigratedLook() {
    let next = this.editCells;
    const pixels = [];
    for (const [key, entry] of this.editCells) {
      const { col, row } = parseKey(key);
      if (!this.cellHasPaint(col, row)) continue;
      // Only painted halves take the paint's color; an unpainted half keeps showing the image.
      const painted = (y) => {
        const color = this.paintLayer.colorAt(col, y);
        return color ? rgb2hex(color) : undefined;
      };
      next = withCellEdit(next, col, row, { bg: painted(2 * row), fg: painted(2 * row + 1), char: entry.char });
      pixels.push({ x: col, y: 2 * row }, { x: col, y: 2 * row + 1 });
    }
    if (!pixels.length) return;
    this.editCells = next;
    this.paintLayer.erase(pixels);
    this.paintLayer.recheckPaint();
    this.hasPaint = this.paintLayer.hasPaint;
  },
};
