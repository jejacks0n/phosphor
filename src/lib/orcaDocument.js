// Orca's editor (docs/orca.md): the .pho Orca opened is the open drawing, and each change to it goes back into Orca's
// buffer as the whole file, as Save writes it, so Orca's tab shows unsaved changes and its own save (Cmd+S) writes them.
// The frame isn't told the file's name; Orca's tab shows it.
import { watch } from 'vue';
import shipped from 'virtual:orca-plugins';
import { readManifest } from '@/plugins/manifest.js';
import { sha256 } from '@/plugins/hash.js';
import { pluginChunkIds } from '@/document/phoTerminal.js';
import { savedJson } from '@/store/project/shared.js';
import { usePluginStore } from '@/store/PluginStore.js';
import { useWorkspaceStore } from '@/store/WorkspaceStore.js';
import { charRowsOf } from '@/lib/Cells';
import { toast } from '@/composables/useToast';
import { t } from '@/i18n/index.js';
import { isMac } from '@/lib/keyLabels.js';

// After the last change, before the file is made: making it takes a moment on a large drawing, and Orca takes 60 edits
// in 10 seconds.
export const WAIT_MS = 500;
export const ASK_MS = 2000;   // from a save's key to its flush: Orca sends it at once, after any save still writing

// The plugins the build shipped (vite.config.js, orcaPlugins), installed or brought up to the build's copy; one that
// can't be is said, and the drawing opens without it. A kept copy the build no longer has failed to load as the store
// loaded: the build's copy, installed, clears that.
export async function installShipped(plugins, list = shipped) {
  if (!list.length) return;
  await plugins.load();
  for (const { manifest: text, script } of list) {
    try {
      const manifest = readManifest(text);
      const had = plugins.plugins.find(({ id }) => id === manifest.id);
      if (had && had.manifest.version === manifest.version && had.scriptHash === (script === null ? undefined : await sha256(script)) && !plugins.problems[manifest.id]) continue;
      await plugins.install(manifest, { script });
      delete plugins.problems[manifest.id];
    } catch (error) {
      toast(error.userMessage ?? error.message);
    }
  }
}

// Where you were in each drawing, by its id (the frame isn't told the file's name): Orca closes a hidden tab's page
// and loads it again when it's shown, so the tab, the layer picked, the frame, the zoom, the top-left cell in view and
// the Text tool's cursor are kept in this browser as they change, the latest PLACES drawings' (the tools are kept for
// every drawing already: kept.js).
const PLACES = 50, PLACES_KEY = 'phosphor.orcaPlaces';
const readPlaces = () => {
  try {
    return JSON.parse(localStorage.getItem(PLACES_KEY)) ?? {};
  } catch {
    return {};
  }
};
const TABS = ['output', 'vector', 'sauce'];

export function placeOf(project, workspace) {
  return {
    tab: workspace.editorTab, layer: workspace.pickedLayer, frame: project.frame, zoom: workspace.ansiZoom,
    view: workspace.ansiViewOrigin, cursor: workspace.textCursor,
  };
}

export function keepPlace(id, place) {
  const places = readPlaces();
  delete places[id];
  places[id] = place;   // the newest last
  const ids = Object.keys(places);
  for (const old of ids.slice(0, Math.max(0, ids.length - PLACES))) delete places[old];
  try {
    localStorage.setItem(PLACES_KEY, JSON.stringify(places));
  } catch { /* no storage: nothing kept */ }
}

// The drawing just opened put back where it was, as far as it still has it.
export function goBack(project, workspace, place = readPlaces()[project.fileId]) {
  if (!place) return false;
  const onGrid = (at) => at && at.col >= 0 && at.row >= 0 && at.col < project.cols && at.row < charRowsOf(project.rows);
  if (place.layer && place.layer !== workspace.pickedLayer && project.layerById(place.layer)) workspace.pickLayer(place.layer);
  if (TABS.includes(place.tab) && (place.tab !== 'vector' || workspace.editorTab === 'vector')) workspace.editorTab = place.tab;
  if (Number.isInteger(place.frame) && project.hasFrames) project.showFrame(place.frame);
  if (Number.isFinite(place.zoom)) workspace.setAnsiZoom(place.zoom);
  if (onGrid(place.cursor) && workspace.editorTab === 'output' && workspace.outputActiveTool === 'text') workspace.textCursor = workspace.lastTextCursor = { col: place.cursor.col, row: place.cursor.row };
  if (onGrid(place.view)) workspace.viewToRestore = { tab: 'output', col: place.view.col, row: place.view.row };   // scrolled to once laid out (AnsiEditor)
  return true;
}

// The open drawing kept in step with Orca's document (orca.document.session, which coalesces edits, answers Orca's
// save with the last one, and leaves out a document that's what it already has, such as the file Orca just saved).
// A document from outside (Phosphor or a script saving the file) is opened again, which starts its undo afresh.
// What a change sends is held back when a plugin's chunk (phPg) the file had would be lost while the plugin still has
// records or layer settings on the drawing: its plugin isn't shipped, is off, or failed to save. The drawing is left
// unsaved and the person told: once while they draw, and at each save.
export async function followOrcaDocument(project, { orca = globalThis.orca, plugins = usePluginStore(), list = shipped, workspace = useWorkspaceStore() } = {}) {
  await installShipped(plugins, list);
  const doc = await orca.document.session({ decode: ({ bytes }) => bytes, encode: (bytes) => ({ kind: 'bytes', bytes }), debounceMs: 0 });
  let opened = 0, had = [], loading = null, timer = null, chain = Promise.resolve(), told = false;

  const open = (bytes) => {
    const mine = ++opened;
    clearTimeout(timer);
    loading = project.loadProject(new File([bytes], 'drawing.pho'))
      .then(() => { if (mine === opened) goBack(project, workspace); })
      .finally(() => { if (mine === opened) loading = null; });
    had = pluginChunkIds(new Uint8Array(bytes));
    return loading;
  };

  // The drawing made into its file and handed to Orca, unless it was opened again meanwhile.
  const send = async ({ final = false } = {}) => {
    if (doc.readOnly) return;
    await loading;
    const mine = opened, made = await project.orcaFile({ final });
    if (!made || mine !== opened) return;
    const now = pluginChunkIds(made.bytes), lost = had.filter((id) => !now.includes(id) && (project.cellData?.[id] || project.layerSettings?.[id]));
    if (lost.length) {
      if (final || !told) toast(t('orca.chunkLost', { plugins: lost.join(', ') }));
      told = true;
      return;
    }
    told = false;
    had = now;
    doc.change(made.bytes.buffer);
    made.saved();
    return true;
  };
  // One file made at a time, in the order asked: each finds the drawing as it is then, and one with nothing new makes none.
  const queued = (options) => {
    const next = chain.then(() => send(options));
    chain = next.catch(() => {});   // a failed one doesn't stop the next
    return next;
  };

  const run = () => {
    timer = null;
    if (project._stroke) return schedule();   // the file once the stroke is done, not each moment of it
    queued().catch((error) => toast(error.userMessage ?? error.message));
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(run, WAIT_MS);
  };

  await open(doc.value);
  doc.onReplace(open);
  const stop = watch(() => `${project.editVersion} ${savedJson(project)}`, () => { if (!loading && project.isDirty) schedule(); });
  // Where you are, kept as it changes (a page closed gets no notice); not while a drawing opens, nor while the view
  // hasn't scrolled back yet, when the top-left cell isn't yours.
  const stopPlace = watch(() => placeOf(project, workspace), (place) => {
    if (!loading && project.image && !workspace.viewToRestore) keepPlace(project.fileId, place);
  }, { deep: true });
  // A save asked for in the frame (Orca's own Save keys, Cmd+S on a Mac and Ctrl+S elsewhere: its shell sends the key
  // on to Orca, and Phosphor sees it too). Orca saves a binary file's draft, and with none (nothing new since its last
  // save) it takes a text file's way, which has no text to compare and says the file changed on disk: so that save gets
  // the file, the same again if nothing is new. Orca's other flushes (a reload, a tab shown) send only what's new: the
  // same again would mark the tab unsaved. So the key counts for the flush it starts, which comes at once, and lapses
  // after ASK_MS if none came (Save rebound in Orca's settings: Phosphor only knows its default).
  let asked = false, lapse = null;
  const ask = (event) => {
    const mod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (event.repeat || !mod || event.altKey || event.shiftKey || event.key?.toLowerCase() !== 's') return;
    asked = true;
    clearTimeout(lapse);
    lapse = setTimeout(() => { asked = false; }, ASK_MS);
  };
  window.addEventListener('keydown', ask, true);
  // Orca saves: what's waiting goes now, then the session sends it (Orca waits for every answer to editor.flush). An
  // edit Orca refused (the file changed outside, or it's past Orca's size) isn't in the file: said, and the drawing is
  // unsaved again (no save of it matches), so the next change sends it.
  const flushing = orca.on('editor.flush', async () => {
    clearTimeout(timer);
    const save = asked;
    asked = false;
    clearTimeout(lapse);
    if (!await queued({ final: true }) && save && !doc.readOnly) doc.change(doc.value);
    try {
      await doc.flush();
    } catch (error) {
      project.savedEditVersion = -1;
      toast(t('orca.refused', { code: error?.code ?? error?.message ?? String(error) }));
      throw error;
    }
  });
  return { dispose: () => { stop(); stopPlace(); flushing.dispose(); window.removeEventListener('keydown', ask, true); clearTimeout(lapse); clearTimeout(timer); doc.dispose(); } };
}
