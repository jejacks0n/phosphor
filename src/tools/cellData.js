import { shallowRef } from 'vue';
import { cellAt, cellOfPixel, charRowsOf } from '@/lib/Cells';
import { linePixels } from '@/lib/Brushes';
import { kindIdOf, kindRecords, placeKey, placeOf } from '@/document/cellData.js';
import { cellDataOffered, cellKindFor, fieldValues, pluginOfSolver } from '@/plugins/solvers.js';
import { usePluginStore } from '@/store/PluginStore';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { useRoomStore } from '@/store/RoomStore';
import { t } from '@/i18n/index.js';
import { toolOption, valuesOf } from './pluginTool.js';

// The Cell data tool: it writes the records a plugin keeps on grid cells (docs/plugins.md), of the kind chosen in its
// row, in one of three modes. Paint puts the row's values on every cell a drag crosses (a click on a record opens its box
// instead), Erase takes them away, and Select drags a region (workspace.cellDataRegion, { c0, r0, c1, r1 } in cells,
// inclusive, as a selection is) and then moves its records, clears them (Delete) or sets a field on all of them. Each
// gesture is one putCellData, so one undo step. It lays no paint, so a hidden layer, the font and the colors don't
// matter to it (guardBegin leaves it alone), and mirror mode doesn't mirror it.

// The kind's records as the gesture going on has them, { ref, records }, or null: drawn in place of the drawing's.
export const cellDataDraft = shallowRef(null);

// The kinds on offer, by the plugins' order in Settings > Plugins and then each plugin's own.
const offeredKinds = (plugins) => (plugins.off ? [] : plugins.plugins.filter(({ enabled }) => enabled).flatMap(({ id }) =>
  Object.entries(plugins.cellKinds).filter(([, kind]) => kind.pluginId === id).sort(([, a], [, b]) => a.index - b.index).map(([ref]) => ref)));

// The kind the tool writes: the one chosen while it's on offer, else the first that is.
export function shownKind(workspace, plugins) {
  const refs = offeredKinds(plugins);
  return refs.includes(workspace.cellDataKind) ? workspace.cellDataKind : refs[0] ?? null;
}

// A wide character's other column, as the view shows it, or null.
export function widePartner(project, col, row) {
  const wide = project.shownCells[row * project.cols + col]?.wide;
  return wide === 'lead' ? col + 1 : wide === 'trail' ? col - 1 : null;
}

// The layer whose records the tool shows and writes: the cells layer in use, or the base when that isn't in the stack
// (a drawing opened with no cells layer over the base).
export const cellDataLayer = (project) => (project.layerById(project.editId) ? project.editId : 'base');

const recordsOf = (project, ref) => kindRecords(project.cellData, pluginOfSolver(ref), kindIdOf(ref), cellDataLayer(project));
// The kind's records on the tool's layer set, changed or (null) removed: one undo step.
const put = (project, ref, changes) => project.putCellData(ref, cellDataLayer(project), changes);
// The records as they stand: the draft's while there's one of this kind.
const standing = (project, ref) => (cellDataDraft.value?.ref === ref ? cellDataDraft.value.records : recordsOf(project, ref));
const inRegion = (region, col, row) => col >= region.c0 && col <= region.c1 && row >= region.r0 && row <= region.r1;
const keysIn = (records, region) => Object.keys(records).filter((key) => inRegion(region, ...placeOf(key)));

// The records with changes made ({ key: values, or null }), for the draft.
function withDraft(records, changes) {
  const out = { ...records };
  for (const [key, values] of Object.entries(changes)) {
    if (values === null) delete out[key];
    else out[key] = values;
  }
  return out;
}

// A field in the row: the values new records get. With a region in Select mode it shows the value its records share
// (undefined, blank, when they differ), a value that no longer fits the field read as its default, and a change sets
// it on all of them, one undo step. A slider's drag and a color's picking set it many times before they end (commit):
// till then the change is the draft's alone.
function fieldOption(ref, def, field) {
  const option = toolOption('celldata', ref, def, field), runs = field.kind === 'slider' || field.kind === 'color';
  const regionKeys = (workspace, records) => (workspace.cellDataMode === 'select' && workspace.cellDataRegion ? keysIn(records, workspace.cellDataRegion) : []);
  const changed = (records, keys, value) => Object.fromEntries(keys.map((key) => [key, { ...records[key], [field.id]: value }]));
  return {
    ...option,
    get: (workspace) => {
      const records = standing(useProjectStore(), ref), keys = regionKeys(workspace, records);
      if (!keys.length) return option.get(workspace);
      const [first, ...rest] = keys.map((key) => fieldValues(def, records[key])[field.id]);
      return rest.every((value) => value === first) ? first : undefined;
    },
    set: (workspace, value) => {
      option.set(workspace, value);
      const project = useProjectStore(), records = recordsOf(project, ref), keys = regionKeys(workspace, records);
      if (!keys.length) return;
      if (runs) cellDataDraft.value = { ref, records: withDraft(records, changed(records, keys, value)) };
      else put(project, ref, changed(records, keys, value));
    },
    // The drag ended, or the color was picked: what the draft holds is written.
    commit: () => {
      const draft = cellDataDraft.value;
      if (draft?.ref !== ref) return;
      cellDataDraft.value = null;
      const workspace = useWorkspaceStore(), project = useProjectStore(), keys = regionKeys(workspace, recordsOf(project, ref));
      if (keys.length) put(project, ref, Object.fromEntries(keys.map((key) => [key, draft.records[key]])));
    },
  };
}

// The gesture going on, one at a time: { ref, mode, ... }.
let stroke = null;

// Paint or Erase: the values (null to erase) put on a cell and its wide partner. A record painted over keeps the values
// the row doesn't set.
function mark(project, cell) {
  for (const col of [cell.col, widePartner(project, cell.col, cell.row)]) {
    if (col === null) continue;
    const key = placeKey(col, cell.row);
    stroke.changes[key] = stroke.values && { ...stroke.before[key], ...stroke.values };
  }
  cellDataDraft.value = { ref: stroke.ref, records: withDraft(stroke.before, stroke.changes) };
}

// Select's move: the region's records by (dc, dr), the ones landing off the grid dropped; old places first, so a record
// moved onto another's old place stays.
function moved(project, { before, keys }, dc, dr) {
  const changes = Object.fromEntries(keys.map((key) => [key, null])), lines = charRowsOf(project.rows);
  for (const key of keys) {
    const [col, row] = placeOf(key);
    if (col + dc >= 0 && col + dc < project.cols && row + dr >= 0 && row + dr < lines) changes[placeKey(col + dc, row + dr)] = before[key];
  }
  return changes;
}
const shifted = (region, dc, dr) => ({ c0: region.c0 + dc, r0: region.r0 + dr, c1: region.c1 + dc, r1: region.r1 + dr });

export default {
  id: 'celldata',
  get title() { return t('tools.cellData.title'); },
  icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M1 1h14v14H1zm1.5 1.5v3h3v-3zm4.5 0v3h3v-3zm4.5 0v3h2v-3zM2.5 7v3h3V7zm0 4.5v2h3v-2zm4.5 0v2h3v-2zm4.5 0v2h2v-2z"/><path d="M7 7h6.5v3H7z"/></svg>',
  views: ['output'],
  kind: 'paint',
  section: 'data',
  available: () => cellDataOffered(usePluginStore(), useRoomStore().inRoom),
  // The row: the mode, the kind (when there's a choice) and its fields.
  get options() {
    const plugins = usePluginStore(), workspace = useWorkspaceStore(), refs = offeredKinds(plugins);
    const mode = {
      key: 'cellDataMode', label: t('tools.cellData.mode'), title: t('tools.cellData.mode'), type: 'segmented',
      choices: ['paint', 'erase', 'select'].map((value) => ({ value, label: t(`tools.cellData.${value}`) })),
      set: (ws, value) => {
        ws.cellDataMode = value;
        ws.cellDataBox = null;
        if (value !== 'select') ws.cellDataRegion = null;
      },
    };
    const ref = shownKind(workspace, plugins), found = ref && cellKindFor(ref);
    if (!found) return [mode];
    const kind = refs.length > 1 ? [{
      key: 'cellDataKind', label: t('tools.cellData.kind'), title: t('tools.cellData.kind'), type: 'dropdown',
      choices: refs.map((value) => ({ value, label: plugins.cellKinds[value].name })),
      get: (ws) => shownKind(ws, usePluginStore()),
      set: (ws, value) => {
        ws.cellDataKind = value;
        ws.cellDataRegion = null; // a region and a box are of the kind they were made on
        ws.cellDataBox = null;
      },
    }] : [];
    return [mode, ...kind, ...found.def.fields.map((field) => fieldOption(ref, found.def, field))];
  },
  begin({ project, workspace }, pos) {
    const ref = shownKind(workspace, usePluginStore()), found = ref && cellKindFor(ref);
    const cell = found && cellAt(pos.x, pos.y, project.cols, project.rows);
    if (!cell) return false;
    workspace.cellDataBox = null; // a press elsewhere closes a record's box
    const before = recordsOf(project, ref), mode = workspace.cellDataMode;
    if (mode === 'select') {
      const region = workspace.cellDataRegion;
      if (region && inRegion(region, cell.col, cell.row)) stroke = { ref, mode: 'move', before, keys: keysIn(before, region), from: cell, region, dc: 0, dr: 0 };
      else {
        stroke = { ref, mode: 'region', from: cell, region };
        workspace.cellDataRegion = { c0: cell.col, r0: cell.row, c1: cell.col, r1: cell.row };
      }
      return true;
    }
    stroke = { ref, mode, before, changes: {}, first: cell, last: cell, left: false, values: mode === 'erase' ? null : valuesOf(workspace, 'celldata', ref, found.def) };
    mark(project, cell);
    if (mode === 'paint' && before[placeKey(cell.col, cell.row)]) cellDataDraft.value = null; // a click there opens its box: shown as it is until the drag leaves
    return true;
  },
  move({ project, workspace }, from, to) {
    if (!stroke) return;
    const cell = cellOfPixel(Math.floor(to.x), to.y), lines = charRowsOf(project.rows);
    if (stroke.mode === 'region') {
      const col = Math.min(project.cols - 1, Math.max(0, cell.col)), row = Math.min(lines - 1, Math.max(0, cell.row)), { from: f } = stroke;
      workspace.cellDataRegion = { c0: Math.min(f.col, col), r0: Math.min(f.row, row), c1: Math.max(f.col, col), r1: Math.max(f.row, row) };
      return;
    }
    if (stroke.mode === 'move') {
      const dc = cell.col - stroke.from.col, dr = cell.row - stroke.from.row;
      if (dc === stroke.dc && dr === stroke.dr) return;
      Object.assign(stroke, { dc, dr });
      cellDataDraft.value = { ref: stroke.ref, records: withDraft(stroke.before, moved(project, stroke, dc, dr)) };
      workspace.cellDataRegion = shifted(stroke.region, dc, dr);
      return;
    }
    if (cell.col === stroke.last.col && cell.row === stroke.last.row) return;
    // The cells from the last one to this one, those on the grid (shapes.js draws its lines of cells the same way).
    for (const { x, y } of linePixels({ x: stroke.last.col, y: stroke.last.row }, { x: cell.col, y: cell.row }, project.cols, lines)) mark(project, { col: x, row: y });
    stroke.last = cell;
    stroke.left = true;
  },
  end({ project, workspace }) {
    const done = stroke;
    stroke = null;
    cellDataDraft.value = null;
    if (!done || done.mode === 'region') return;
    if (done.mode === 'move') {
      if (!done.dc && !done.dr) return;
      put(project, done.ref, moved(project, done, done.dc, done.dr));
      return;
    }
    // A click on a record (Paint) opens its box, and writes nothing.
    const { col, row } = done.first;
    if (done.mode === 'paint' && !done.left && done.before[placeKey(col, row)]) {
      workspace.cellDataBox = { col, row };
      return;
    }
    put(project, done.ref, done.changes);
  },
  cancel({ workspace }) {
    if (stroke?.mode === 'move' || stroke?.mode === 'region') workspace.cellDataRegion = stroke.region;
    stroke = null;
    cellDataDraft.value = null;
  },
  // Select's keys: Delete or Backspace clears the region's records, Escape drops the region.
  keydown({ project, workspace }, event) {
    const region = workspace.cellDataRegion;
    if (!region || workspace.cellDataMode !== 'select' || event.metaKey || event.ctrlKey || event.altKey) return false;
    if (event.key === 'Escape') {
      workspace.cellDataRegion = null;
      return true;
    }
    if (event.key !== 'Delete' && event.key !== 'Backspace') return false;
    const ref = shownKind(workspace, usePluginStore());
    const keys = ref ? keysIn(recordsOf(project, ref), region) : [];
    if (keys.length) put(project, ref, Object.fromEntries(keys.map((key) => [key, null])));
    return true;
  },
};
