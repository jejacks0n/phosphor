// What plugins write into a saved drawing (docs/pho.md, Plugins' chunks; docs/plugins.md, save): each plugin that's on,
// has a save and keeps records of its kinds or settings on a layer is handed the drawing, frozen, and what it answers is
// its chunk. Only Save
// asks (projectFile's chunks); autosave, Versions, exports and a room's project have none. A plugin's records as it's
// handed them (pluginRecords) are a whole-file format's export's too (docs/plugins.md, Writing the whole file).
import { cellsAs } from '@/lib/BitmapFont.js';
import { charRowsOf } from '@/lib/Cells.js';
import { hasCellData, kindRecords } from '@/document/cellData.js';
import { layerArea, layerBox } from '@/store/project/shared.js';
import { cellKindFor, recordValues, saverFor, scriptOptions } from '@/plugins/solvers.js';
import { shownWords } from '@/plugins/words.js';
import { firstUnderMark, pluginLayer, sayFailed } from '@/tools/pluginTool.js';
import { toast } from '@/composables/useToast';
import { t } from '@/i18n/index.js';

// The longest a save may take to settle, past which its chunk is left out and Save goes on.
export const SAVE_MS = 10_000;

// A chunk's data, unescaped: the id's length and the id, the version's length and the version, then the plugin's bytes.
export function chunkPayload(id, version, bytes) {
  const [idBytes, versionBytes] = [id, version].map((text) => new TextEncoder().encode(text));
  const out = new Uint8Array(2 + idBytes.length + versionBytes.length + bytes.length);
  out.set([idBytes.length, ...idBytes, versionBytes.length, ...versionBytes]);
  out.set(bytes, out.length - bytes.length); // set, not spread: a plugin's bytes have no limit
  return out;
}

// A cell as a plugin sees it, in save's cells and as draw's look (CellDataOverlay), its character as text (cellsAs'
// 'text'): copies, so nothing a plugin does reaches the drawing's. A wide character's second column has no character of
// its own: its first carries it.
const rgb = ({ r, g, b }) => Object.freeze({ r, g, b });
export const lookOf = (cell) => Object.freeze({ char: cell.wide === 'trail' ? '' : cell.char, fg: rgb(cell.fg), bg: rgb(cell.bg) });
const BLANK = lookOf({ char: ' ', fg: { r: 0, g: 0, b: 0 }, bg: { r: 0, g: 0, b: 0 } }); // a cell not made yet

// What a save answered as bytes, null for nothing; anything else throws.
function bytesOf(answer) {
  if (answer === null || answer === undefined) return null;
  if (typeof answer === 'string') return new TextEncoder().encode(answer);
  if (answer instanceof Uint8Array) return answer;
  throw new Error(t('plugins.saveAnswer'));
}

const NO_CELLS = Object.freeze([]);

// A plugin's records in cellData (plugins: the plugin store), for the kinds its script declares now, on the drawing's
// layers (stack, bottom first): { data, layers }, frozen through. layers is each layer, { id, kind: 'base' | 'cells' |
// 'vector', name (as LAYERS shows it), settings (the plugin's layer settings on it in layerSettings, as accepts is handed
// them: pluginLayer), area and box (shapeOf's for its id: layerArea and layerBox), data: that layer's { [kind id]:
// { 'col,row': values } } }; data is every layer's together, a higher layer's winning a cell two share, as its art shows
// over the lower's. A kind with none is left out of a data. Each record as draw's values have it: its fields held to the
// kind's, a color as { r, g, b }, the rest as stored.
export function pluginRecords({ cellData, layerSettings }, pluginId, plugins, stack, shapeOf) {
  const kinds = Object.entries(plugins.cellKinds).map(([ref, kind]) => kind.pluginId === pluginId && cellKindFor(ref)?.def).filter(Boolean);
  const data = {};
  const layers = stack.map((layer) => {
    const own = {};
    for (const def of kinds) {
      const records = Object.entries(kindRecords(cellData, pluginId, def.id, layer.id));
      if (!records.length) continue;
      own[def.id] = Object.freeze(Object.fromEntries(records.map(([key, record]) => [key, scriptOptions({ options: def.fields }, recordValues(def, record))])));
      data[def.id] = { ...data[def.id], ...own[def.id] };
    }
    return Object.freeze({ ...pluginLayer({ layerSettings }, plugins, pluginId, layer), ...shapeOf(layer.id), data: Object.freeze(own) });
  });
  for (const id of Object.keys(data)) Object.freeze(data[id]);
  return Object.freeze({ data: Object.freeze(data), layers: Object.freeze(layers) });
}

// A layer's area and box, { area, box } (layerArea, layerBox), worked out once each layer for as long as the function
// lasts: a save, or what a whole-file format is handed at once.
export function layerShapes(project) {
  const shapes = new Map();
  return (id) => {
    if (!shapes.has(id)) shapes.set(id, { area: layerArea(project, id), box: layerBox(project, id) });
    return shapes.get(id);
  };
}

// Every chunk Save writes, in the plugins' order: each plugin with records of its kinds, or settings on a layer, is asked.
// moment: the drawing as the file holds it (projectFile's), its records (cellData), layer settings (layerSettings) and,
// for a still, its cells as the picture's (still), so an edit made while a save runs reaches neither the file nor a
// chunk; by default the drawing's now. Who's asked, and their records, are read before the first await, and a movie's
// frames are started building then, once, when anyone is.
export async function pluginChunks(project, plugins, { cellData = project.cellData, layerSettings = project.layerSettings, still = null } = {}) {
  // In a room no plugin's script runs: a host's Save keeps the records in the file, and says no plugin wrote its part.
  if (project._sharing && (hasCellData(cellData) || hasCellData(layerSettings))) toast(t('plugins.saveInRoom'));
  if (project._sharing || plugins.off) return [];
  const { cols, hasFrames: movie } = project, rows = charRowsOf(project.rows), frames = movie ? project.frames.length : 1;
  const asked = [], shapeOf = layerShapes(project);
  for (const { id: pluginId, enabled, manifest } of plugins.plugins) {
    const saver = enabled && saverFor(pluginId);
    if (!saver || !(cellData[pluginId] || layerSettings[pluginId])) continue; // nothing of its own: no layer's area or box worked out for it
    const records = pluginRecords({ cellData, layerSettings }, pluginId, plugins, project.layers, shapeOf);
    if (Object.keys(records.data).length || layerSettings[pluginId]) asked.push({ pluginId, manifest, saver, records });
  }
  if (!asked.length) return [];
  // As Save's picture shows them: a still's inside an art layer is the whole drawing, a movie's every frame.
  // ponytail: a movie's frames are built as the save runs, so an edit made meanwhile can reach cells(i) but not the
  // file; making them one moment would take building the frames from projectParts' serialized snapshot.
  const built = movie ? project.animationCells() : Promise.resolve([still ?? project.artDrawingCells({ steady: true })]);
  built.catch(() => {}); // a frame that can't be built is told to the save that asks for it, not the page
  const shown = [];
  const cells = async (i) => {
    const all = await built;
    if (!all[i]) return NO_CELLS;
    return (shown[i] ??= Object.freeze(cellsAs(all[i], project.charFont, 'text').map((cell) => (cell ? lookOf(cell) : BLANK))));
  };
  const out = [];
  for (const { pluginId, manifest, saver, records } of asked) {
    const drawing = Object.freeze({ cols, rows, frames, cells, ...records });
    let timer;
    try {
      const answer = await Promise.race([
        firstUnderMark('save', pluginId, saver.hash, pluginId, () => saver.save(drawing)),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(t('plugins.saveSlow', { seconds: SAVE_MS / 1000 }))), SAVE_MS); }),
      ]);
      const bytes = bytesOf(answer);
      if (bytes) out.push(chunkPayload(pluginId, manifest.version, bytes));
    } catch (error) {
      sayFailed('plugins.saveFailed', shownWords(manifest.name), pluginId, error, plugins);
    } finally {
      clearTimeout(timer);
    }
  }
  return out;
}
