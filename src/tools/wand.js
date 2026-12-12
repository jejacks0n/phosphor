// The Magic Wand (both views): a click selects what matches the unit clicked, a cell in the ANSI view
// (its FG, BG and/or character: workspace.wandMatch) or a grid pixel in the pixel view (its color),
// connected to it (Contiguous) or anywhere; Shift-click adds to the selection, Alt-click (Option) takes away from it,
// Shift+Alt keeps only what it shares (selectOp, as the Select tool's drags). Colors match within the
// Tolerance, characters exactly. A Select rectangle, when there is one, keeps the wand inside it (in
// the pixel view, its cells' pixels), and the wand's selection takes its place. The selection (workspace.selection, its
// mask: selectionMask.js), made in either view, shows in both, and both views' painting tools keep to it (selectionClip).
import { markRaw } from 'vue';
import { selectMatching } from '@/lib/MagicWand';
import { combine, maskIn, masked } from '@/lib/selectionMask';
import { opCursor, selectOp } from '@/tools/select';
import { colorDistance } from '@/lib/FloodFill';
import { charRowsOf } from '@/lib/Cells';
import { gridOption } from '@/tools/grid';
import { t } from '@/i18n/index.js';

// The units it works in: the ANSI view's cells, or grid pixels in the Pixel view and on Grid's Pixel.
const unitsOf = (workspace, view) => (view === 'output' && workspace.wandGrid.pixel ? 'input' : view);

// The units and whether unit i matches unit `seed`.
function matcher(project, workspace, view) {
  const tolerance = workspace.wandTolerance;
  const near = (a, b) => colorDistance(a.r, a.g, a.b, b.r, b.g, b.b) <= tolerance;
  if (view === 'input') {
    const seen = project.pixelsAsSeen(); // with the upper layers, as the view shows (docs/model.md R11)
    if (!seen) return null;
    const { data } = seen;
    const rgb = (i) => ({ r: data[4 * i], g: data[4 * i + 1], b: data[4 * i + 2] });
    return { width: project.cols, height: project.rows, same: (seed) => (i) => near(rgb(seed), rgb(i)) };
  }
  const { fg, bg, char } = workspace.wandMatch;
  if (!fg && !bg && !char) return null;
  const cells = project.cells;
  return {
    width: project.cols, height: charRowsOf(project.rows),
    same: (seed) => (i) => (!fg || near(cells[seed].fg, cells[i].fg)) && (!bg || near(cells[seed].bg, cells[i].bg)) && (!char || cells[seed].char === cells[i].char),
  };
}

export default {
  id: 'wand',
  get title() { return t('tools.wand.title'); },
  keys: ['W'],
  icon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"><path d="M496 64L512 112L560 128L512 144L496 192L480 144L432 128L480 112ZM272 80L284 116L320 128L284 140L272 176L260 140L224 128L260 116ZM528 304L540 340L576 352L540 364L528 400L516 364L480 352L516 340ZM400 192L448 240L144 544C130.7 557.3 109.3 557.3 96 544C82.7 530.7 82.7 509.3 96 496ZM376 216L320 272L368 320L424 264Z"/></svg>`,
  views: ['input', 'output'],
  kind: 'paint',
  section: 'select',
  options: [
    gridOption('wandGrid', (workspace) => workspace.editorTab === 'output'),
    {
      key: 'wandMatch', get label() { return t('tools.wand.match'); }, type: 'toggles', views: ['output'], when: (workspace) => !workspace.wandGrid.pixel,
      options: [
        { key: 'fg', get label() { return t('tools.matchToggles.fg'); }, get title() { return t('tools.matchToggles.fgTitle'); } },
        { key: 'bg', get label() { return t('tools.matchToggles.bg'); }, get title() { return t('tools.matchToggles.bgTitle'); } },
        { key: 'char', get label() { return t('tools.matchToggles.char'); }, get title() { return t('tools.matchToggles.charTitle'); } },
      ],
    },
    { key: 'wandTolerance', amount: true, get label() { return t('tools.wand.tolerance'); }, get title() { return t('tools.wand.toleranceTitle'); }, min: 0, max: 100 },
    { key: 'wandContiguous', get label() { return t('tools.wand.contiguous'); }, type: 'checkbox', get title() { return t('tools.wand.contiguousTitle'); } },
  ],
  // One click selects; there's no stroke to continue.
  begin({ project, workspace, view: shown }, pos, event) {
    const view = unitsOf(workspace, shown);
    const m = matcher(project, workspace, view);
    if (!m) return false;
    const start = { x: Math.floor(pos.x), y: view === 'input' ? Math.floor(pos.y) : Math.floor(pos.y / 2) };
    if (start.x < 0 || start.y < 0 || start.x >= m.width || start.y >= m.height) return false;
    const sel = workspace.selection, op = selectOp(event);
    // Where it may select: inside a plain rectangle, which it takes the place of (or the rectangle a selection Shift adds
    // to began in); with Shift+Alt, inside the selection. Shift adding to a rectangle, or Alt, looks anywhere.
    const within = !op && sel && !sel.mask ? { c0: sel.c0, r0: sel.r0, c1: sel.c1, r1: sel.r1 } : op === 'add' ? sel?.mask?.within ?? null : null;
    const inside = op === 'intersect' && sel ? maskIn(sel, view, project.cols, project.rows).mask : null;
    const allowed = inside ? (i) => inside[i] === 1 : within && ((i) => {
      const x = i % m.width, y = (i - x) / m.width, row = view === 'input' ? Math.floor(y / 2) : y;
      return x >= within.c0 && x <= within.c1 && row >= within.r0 && row <= within.r1;
    });
    const seed = start.y * m.width + start.x;
    if (allowed && !allowed(seed)) return false; // outside where it may select: the selection stays
    const mask = selectMatching({ width: m.width, height: m.height, start, same: m.same(seed), contiguous: workspace.wandContiguous, allowed });
    const made = masked(markRaw({ view, width: m.width, height: m.height, mask, within }));
    const next = op ? combine(sel, made, op, project.cols, project.rows) : made;
    if (next?.mask && within) next.mask.within = within;
    project.changeSelection((w) => { w.selection = next; });
    return false;
  },
  // A crosshair with a sign while Shift or Alt puts the click with the selection; the view's own pointer otherwise.
  cursor({ workspace }) {
    const op = selectOp(workspace);
    return op ? opCursor(op) : null;
  },
};
