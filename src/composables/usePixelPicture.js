import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { ctx2d } from '@/lib/Canvas';
import { putCellPixels } from '@/lib/Cells';
import { cellKey, ownIndexes } from '@/document/editCells';
import { veilPixels } from '@/lib/ghostCells';

// The picture as grid pixels, as the Pixel view and the preview draw it: the output with the upper layers' pixels over
// it (shownCanvas), each character of someone's own on the base as it looks (docs/model.md R11), the ghost's veil, and
// the cells over it at the Overlay's opacity (R6). drawPicture(ctx, win, width, height) draws the window of grid pixels
// win ({ col, row, cols, rows }) into width x height of ctx; each caller keeps its own overlay and veil bitmaps.
export function usePixelPicture() {
  const projectStore = useProjectStore();
  const workspaceStore = useWorkspaceStore();

  // Every cells layer's cells (or all, with "All cells") drawn over the image as their half-cell colors: the
  // ANSI layer at pixel scale. Composed cells already have paint on top, so paint stays visible. A layer's cell that's
  // paint to it (a paint block, Colors only's ▄, outside ANSI; a cell Merge down froze over its paint: ownEntry) isn't
  // drawn: its paint is the pixels already (docs/model.md R6).
  // One bitmap the grid's size, not redrawn on zoom or opacity; when the cells change, only those that
  // did are painted again (an edit keeps every other cell the same object), so a stroke costs its own
  // cells, not the grid's. A new grid size, or All cells switched, paints it all.
  // While an animation plays, the frame playing's own (FrameBuilder); otherwise with its ghost, if it has one: the frame
  // before's staying cells typed there (its picture ghost) are drawn as this frame's own are.
  // The cells shown and the maps of cells that are someone's own: the frame playing's (one map, every layer's), or the
  // drawing's and each cells layer that shows (the one in use is the edit cells, the rest wait in the store's _layerData).
  const shownFrame = () => {
    const played = workspaceStore.playing && workspaceStore.played;
    if (played) return { cells: played.cells, maps: [played.editCells] };
    return { cells: projectStore.shownCells, maps: projectStore.ownCellMaps() };
  };
  const sameMaps = (a, b) => a.length === b.length && a.every((map, i) => map === b[i]);
  const overlay = { canvas: null, image: null, cells: null, maps: [], edited: null, all: null, style: null, cols: 0, rows: 0, empty: true };
  const updateOverlay = () => {
    const { cols, rows } = projectStore;
    const { cells, maps } = shownFrame();
    const all = workspaceStore.ansiOverlayAll, style = projectStore.renderStyle;
    if (overlay.cells === cells && sameMaps(maps, overlay.maps) && overlay.all === all && overlay.style === style) return;
    const owners = !workspaceStore.playing && cells !== projectStore.cells && projectStore._ghost.owners, plain = projectStore.cells;
    const picture = !!owners?.size;
    const ghost = (i) => plain[i] !== cells[i] && !!owners.get(i)?.built.editCells.has(cellKey(i % cols, Math.floor(i / cols)));

    // The layers' cells, by index (only those in the grid); none asked for while All cells shows every cell (a file's 500k).
    let edited = all ? null : overlay.edited;
    if (!all && (!edited || !sameMaps(maps, overlay.maps) || cols !== overlay.cols || rows !== overlay.rows || style !== overlay.style)) { // indexes are by the grid's width
      edited = ownIndexes(maps, cols, rows, style); // docs/model.md R6
    }
    const shown = (i) => (all || edited.has(i) || (picture && ghost(i)) ? cells[i] ?? null : null);
    const whole = !overlay.image || overlay.cols !== cols || overlay.rows !== rows || overlay.all !== all || overlay.cells?.length !== cells.length;
    if (whole) {
      overlay.canvas ??= document.createElement('canvas');
      overlay.canvas.width = cols;
      overlay.canvas.height = rows;
      overlay.image = new ImageData(cols, rows);
      for (let i = 0; i < cells.length; i++) if (shown(i)) putCellPixels(overlay.image.data, cols, i, cells[i]);
      ctx2d(overlay.canvas).putImageData(overlay.image, 0, 0);
    } else {
      // Cells that are new objects, and cells that became or stopped being edit cells.
      const changed = [];
      if (cells !== overlay.cells) for (let i = 0; i < cells.length; i++) if (cells[i] !== overlay.cells[i]) changed.push(i);
      if (!all && edited !== overlay.edited) {
        for (const i of edited) if (!overlay.edited.has(i)) changed.push(i);
        for (const i of overlay.edited) if (!edited.has(i)) changed.push(i);
      }
      let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1;
      for (const i of changed) {
        putCellPixels(overlay.image.data, cols, i, shown(i));
        const col = i % cols, row = (i - col) / cols;
        x0 = Math.min(x0, col); x1 = Math.max(x1, col); y0 = Math.min(y0, 2 * row); y1 = Math.max(y1, 2 * row + 1);
      }
      if (changed.length) ctx2d(overlay.canvas).putImageData(overlay.image, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    }
    Object.assign(overlay, { cells, maps, edited, all, style, cols, rows, empty: all ? !cells.length : !edited.size && !picture });
  };

  // The ghost on the art: what's under the cells that shownCells dims, laid over them. The cells only say which, since
  // paint is in the output, not in a cell's colors alone. Worked out again only when they change.
  const veil = { canvas: null, shown: null, any: false, art: new WeakMap() };
  // A frame near this one's art, read back once (slow on a phone) and kept while it's built the same.
  const artOf = (built) => {
    let art = veil.art.get(built);
    if (!art) veil.art.set(built, art = ctx2d(built.output).getImageData(0, 0, projectStore.cols, projectStore.rows).data);
    return art;
  };
  const drawVeil = (ctx, win, width, height) => {
    const shown = projectStore.shownCells, { cells, cols, rows } = projectStore;
    if (workspaceStore.playing || shown === cells) return;
    if (veil.shown !== shown) {
      // Over a picture ghost's cells, its frame's art (opaque as strong as that frame's ghost, and tinted for a frame after).
      const owners = projectStore._ghost.owners, pictured = new Map();
      for (let i = 0; i < cells.length; i++) {
        const picture = shown[i] !== cells[i] && owners?.get(i);
        if (picture) (pictured.get(picture) ?? pictured.set(picture, []).get(picture)).push(i);
      }
      const image = new ImageData(cols, rows);
      for (const [{ built, strength, tint }, indexes] of pictured) {
        veilPixels(image.data, artOf(built), indexes, cols, 1 - strength, tint);
      }
      veil.canvas ??= document.createElement('canvas');
      veil.canvas.width = cols;
      veil.canvas.height = rows;
      ctx2d(veil.canvas).putImageData(image, 0, 0);
      veil.shown = shown;
    }
    ctx.drawImage(veil.canvas, win.col, win.row, win.cols, win.rows, 0, 0, width, height);
  };

  const drawOverlay = (ctx, win, width, height) => {
    const opacity = workspaceStore.ansiOverlay / 100;
    if (!opacity || !projectStore.cells.length) return;
    updateOverlay();
    if (overlay.empty) return;
    const overlayCanvas = overlay.canvas;
    ctx.globalAlpha = opacity;
    ctx.drawImage(overlayCanvas, win.col, win.row, win.cols, win.rows, 0, 0, width, height);
    ctx.globalAlpha = 1;
  };

  const drawPicture = (ctx, win, width, height) => {
    const played = workspaceStore.playing && workspaceStore.played?.output;
    const output = played || projectStore.renderer.shownCanvas(); // the upper layers' pixels over it
    if (!output) return false;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(output, win.col, win.row, win.cols, win.rows, 0, 0, width, height);
    // A character on the base, or an art layer's, as it looks at this scale, over the two colors the pixels hold it as
    // (docs/model.md R11): the Renderer's image of them, kept as the Overlay's is. A frame playing has them in its output.
    const looks = !played && projectStore.renderer.looksCanvas(projectStore.processParams);
    if (looks) ctx.drawImage(looks, win.col, win.row, win.cols, win.rows, 0, 0, width, height);
    drawVeil(ctx, win, width, height);
    drawOverlay(ctx, win, width, height);
    return true;
  };

  return { drawPicture };
}
