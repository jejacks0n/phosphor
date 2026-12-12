// What plugins write into a saved drawing (docs/pho.md, Plugins' chunks; docs/plugins.md, save): each plugin that's on,
// has a save and keeps records of its kinds is handed the drawing, frozen, and what it answers is its chunk. Only Save
// asks (projectFile's chunks); autosave, Versions, exports and a room's project have none.
import { cellsAs } from '@/lib/BitmapFont.js';
import { charRowsOf } from '@/lib/Cells.js';
import { kindRecords } from '@/document/cellData.js';
import { cellKindFor, recordValues, saverFor } from '@/plugins/solvers.js';
import { shownWords } from '@/plugins/words.js';
import { firstUnderMark, sayFailed } from '@/tools/pluginTool.js';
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

// A cell as a plugin sees it, as draw's look is (CellDataOverlay): copies, so nothing a plugin does reaches the drawing's.
const rgb = ({ r, g, b }) => Object.freeze({ r, g, b });
const lookOf = (cell) => Object.freeze({ char: cell.char, fg: rgb(cell.fg), bg: rgb(cell.bg) });
const BLANK = lookOf({ char: ' ', fg: { r: 0, g: 0, b: 0 }, bg: { r: 0, g: 0, b: 0 } }); // a cell not made yet

// What a save answered as bytes, null for nothing; anything else throws.
function bytesOf(answer) {
  if (answer === null || answer === undefined) return null;
  if (typeof answer === 'string') return new TextEncoder().encode(answer);
  if (answer instanceof Uint8Array) return answer;
  throw new Error(t('plugins.saveAnswer'));
}

// Every chunk Save writes, in the plugins' order. The drawing's cells are made once a call, and only when a save asks.
export async function pluginChunks(project, plugins) {
  if (project._sharing || plugins.off) return [];
  const { cols, cellData, hasFrames: movie } = project, rows = charRowsOf(project.rows), frames = movie ? project.frames.length : 1;
  let built = null;
  const shown = [];
  const cells = async (i) => {
    // As Save's picture shows them: a still's inside an art layer is the whole drawing, a movie's every frame.
    built ??= movie ? project.animationCells() : Promise.resolve([project.artDrawingCells({ steady: true })]);
    const all = await built;
    if (!all[i]) return undefined;
    return (shown[i] ??= Object.freeze(cellsAs(all[i], project.charFont, 'text').map((cell) => (cell ? lookOf(cell) : BLANK))));
  };
  const out = [];
  for (const { id: pluginId, enabled, manifest } of plugins.plugins) {
    const saver = enabled && saverFor(pluginId);
    if (!saver) continue;
    const data = {};
    for (const [ref, kind] of Object.entries(plugins.cellKinds)) {
      const def = kind.pluginId === pluginId && cellKindFor(ref)?.def, records = def && kindRecords(cellData, pluginId, def.id);
      if (records && Object.keys(records).length) data[def.id] = Object.freeze(Object.fromEntries(Object.entries(records).map(([key, record]) => [key, Object.freeze(recordValues(def, record))])));
    }
    if (!Object.keys(data).length) continue;
    const drawing = Object.freeze({ cols, rows, frames, cells, data: Object.freeze(data) });
    let timer;
    try {
      const answer = await Promise.race([
        firstUnderMark('save', pluginId, saver.hash, pluginId, () => saver.save(drawing)),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(t('plugins.saveSlow', { seconds: SAVE_MS / 1000 }))), SAVE_MS); }),
      ]);
      const bytes = bytesOf(answer);
      if (bytes) out.push(chunkPayload(pluginId, manifest.version, bytes));
    } catch (error) {
      sayFailed('plugins.saveFailed', shownWords(manifest.name), pluginId, error);
    } finally {
      clearTimeout(timer);
    }
  }
  return out;
}
