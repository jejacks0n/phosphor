// Writing the document to the browser as you work (useAutosave): when it writes, what, and what happens
// when it can't. Real IndexedDB, with the timers and the clock faked and the store's writes spied on.
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { createApp, markRaw, nextTick, watch } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp, loadImage, settle, PATIENT } from '../support/app.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { useAutosave } from '@/composables/useAutosave';
import { useProjectStore } from '@/store/ProjectStore';
import { TOAST_MS, toastMessage } from '@/composables/useToast';
import { busyMessage } from '@/composables/useBusy';
import ZeroState from '@/components/ZeroState.vue';
import VersionsDialog from '@/components/VersionsDialog.vue';
import ProjectMenu from '@/components/ProjectMenu.vue';
import SaveDialog from '@/components/SaveDialog.vue';
import { writeLatest, addVersion, evict, readLatest, readVersion, listDocuments, listVersions } from '@/document/autosaveStore';
import { SAVE_AFTER_MS, SAVE_AT_LEAST_EVERY_MS, VERSION_EVERY_MS, MAX_TOTAL_BYTES, READY_WAIT_MS } from '@/document/autosaveRules';
import { readProject, writeProject, loadImage as decodeImage } from '@/document/projectIO';
import { makeArt } from '@/document/artLayers';
import { AnsiFile } from '@/lib/AnsiFile';
import Renderer from '@/document/Renderer';

vi.mock('@/document/autosaveStore', { spy: true });

const GRADIENT = '/tests/fixtures/images/gradient.png';
const ATTRS = { fg: '#ffffff', bg: '#000000' };
const BROKEN = 'Autosave is not supported in this browser. Please save a .pho file to protect your work.';
const COULD_NOT_OPEN = 'Could not reopen that project.';
const STORAGE_FULL = 'Browser storage was full. Your oldest saved version was removed to make room.';
const STORAGE_FULL_STILL = 'Browser storage is full. This project could not be saved even after clearing old versions. Please save a .pho file.';
const KEPT_ID = 'phosphor-autosave-document';
let app = null, autosave = null, started = null, deleteDatabase;
const realTimeout = globalThis.setTimeout; // before any test fakes it

beforeEach(async () => {
  deleteDatabase = ownDatabase('phosphor-autosave', 'composable');
  await deleteDatabase();
  sessionStorage.removeItem(KEPT_ID);
  vi.clearAllMocks();
  toastMessage.value = null;
});

afterEach(async () => {
  app?.unmount();
  await autosave?.flush();
  app = autosave = started = null;
  vi.useRealTimers();
  vi.mocked(writeLatest).mockReset();
  vi.mocked(evict).mockReset();
  vi.restoreAllMocks();
});

// The time passes, and a write it set off finishes. (flush alone would write whether it was due or not.)
async function pass(ms) {
  const before = started.mock.calls.length;
  await vi.advanceTimersByTimeAsync(ms);
  if (started.mock.calls.length > before) await autosave.flush();
  else await autosave.settled(); // the timers' write can be due behind one under way, and starts only once that one's done
}

// A store with the composable mounted (with its options), and no document yet.
async function mounted(options) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const { project, workspace, pinia } = await createTestApp();
  started = vi.spyOn(project, 'projectParts'); // a write's first step, the moment it's due
  app = createApp({ setup() { autosave = useAutosave(options); return () => null; } }).use(pinia);
  app.mount(document.createElement('div'));
  await vi.waitUntil(() => autosave.ready.value, { timeout: 3000, interval: 5 });
  return { project, workspace, pinia };
}

// An image opened with the composable mounted, its opening write done and forgotten. Not opened from a file (that
// would keep an As opened version at the first change): the counts below are the writes' own.
async function opened() {
  const { project, workspace, pinia } = await mounted();
  const bytes = await (await (await fetch(GRADIENT)).blob()).arrayBuffer();
  project.replaceImage(await decodeImage(bytes), bytes, { cols: 20, rows: 20, aspectLock: false, filename: 'gradient' });
  project.markSaved();
  project.render();
  await settle(project);
  await pass(SAVE_AFTER_MS);
  vi.mocked(writeLatest).mockClear();
  vi.mocked(addVersion).mockClear();
  vi.mocked(evict).mockClear();
  return { project, workspace, pinia };
}

// The page goes away; the tab's sessionStorage and the database stay. mounted() is the page coming back.
async function leave() {
  await autosave.flush();
  app.unmount();
}

// Another tab with a document open: its lock, held until the answer is called.
const otherTab = (id) => new Promise((granted) => {
  navigator.locks.request(`phosphor-autosave:${id}`, () => new Promise((release) => granted(release)));
});

const heldNames = async () => (await navigator.locks.query()).held.map((lock) => lock.name);

const junkRecord = (id) => writeLatest({
  id, filename: id, editedAt: 1, savedToFile: false, dirty: false, savedSettings: '',
  rest: new ArrayBuffer(8), imageBuffer: new Uint8Array([1]).buffer,
});

// writeLatest waits until the answer is called; resolves once a write is waiting there.
async function holdWrites() {
  const { writeLatest: real } = await vi.importActual('@/document/autosaveStore');
  let release, waiting = 0;
  const held = new Promise((resolve) => { release = resolve; });
  vi.mocked(writeLatest).mockImplementation(async (row) => {
    waiting++;
    await held;
    await real(row);
  });
  return { release, reached: () => vi.waitUntil(() => waiting === 1, { ...PATIENT, interval: 5 }) };
}

const edit = (project, col = 0) => {
  project.typeAt(col, 0, 'a', ATTRS);
  project.commitEdit();
};

// The characters in a stored row (readLatest, readVersion), by cell key.
async function charsOf({ record }) {
  const { editCells } = await readProject(new Blob([record.rest]));
  return [...editCells].map(([key, cell]) => `${key}:${cell.char}`);
}

// The characters in a document's latest state, by cell key.
const writtenChars = async (id) => charsOf(await readLatest(id));

// Puts junk where a stored row's rest goes.
const overwriteRest = (id, rest) => overwriteRecord(id, { rest });

// Changes fields of a document's stored row.
const overwriteRecord = (id, fields) => new Promise((resolve, reject) => {
  const open = indexedDB.open('phosphor-autosave', 1);
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const db = open.result;
    const tx = db.transaction('documents', 'readwrite');
    const documents = tx.objectStore('documents');
    const get = documents.get(id);
    get.onsuccess = () => documents.put({ ...get.result, ...fields });
    tx.oncomplete = () => { db.close(); resolve(); };
  };
});

// A row in the store claiming to hold bytes, without the test having to make that many.
const seedDocument = async (id, editedAt, bytes) => {
  await listDocuments(); // the store opens the database first: opened here, it would have no tables
  await new Promise((resolve, reject) => {
    const open = indexedDB.open('phosphor-autosave', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('documents', 'readwrite');
      tx.objectStore('documents').put({ id, filename: id, editedAt, restSize: bytes, imageHash: `hash-${id}`, imageSize: 0 });
      tx.oncomplete = () => { db.close(); resolve(); };
    };
  });
};

test('a new document has an id, and the file calls say whether it has been saved to one', async () => {
  const { project } = await createTestApp();
  expect(project.documentId).toBe(null);
  expect(project.savedToFile).toBe(false);

  await project.setBlankCanvas({ withLayer: true });
  const first = project.documentId;
  expect(first).toBeTruthy();
  expect(project.savedToFile).toBe(false);

  await project.saveProject();
  expect(project.savedToFile).toBe(true);
  expect(project.documentId).toBe(first);

  await project.setBlankCanvas({ withLayer: true });
  expect(project.documentId).not.toBe(first);
  expect(project.savedToFile).toBe(false);

  await project.exportFile('ans');
  expect(project.savedToFile).toBe(false); // an export can't reopen as a project

  await project.saveProject();
  await loadImage(project, GRADIENT);
  expect(project.savedToFile).toBe(false);

  project.replaceImage(project.image, project.imageBuffer, { documentId: 'mine' });
  expect(project.documentId).toBe('mine');

  await project.saveProject();
  project.clearImage();
  expect(project.documentId).toBe(null);
  expect(project.savedToFile).toBe(false);
});

test('opening a project file counts as saved to one', async () => {
  const { project } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true });
  const blob = await writeProject({ ...await project.projectParts(), imageBuffer: project.imageBuffer });
  project.clearImage();
  await project.loadProject(new File([blob], 'mine.phosphor'));
  expect(project.savedToFile).toBe(true);
});

test('where randomUUID is missing (plain http), a new document still gets an id', async () => {
  const { project } = await createTestApp();
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
  try {
    await project.setBlankCanvas({ withLayer: true });
    expect(project.documentId).toMatch(/^[0-9a-f]{32}$/);
  } finally {
    delete crypto.randomUUID;
  }
});

test('a document is written once when it opens, with no version', async () => {
  const { project } = await mounted();
  await project.setBlankCanvas({ withLayer: true });
  const opened = Date.now();
  await pass(SAVE_AFTER_MS);

  expect(writeLatest).toHaveBeenCalledTimes(1);
  const row = (await readLatest(project.documentId)).record;
  expect(row).toMatchObject({ filename: 'Untitled', savedToFile: false, dirty: false, editedAt: opened }); // at once, not a second later
  expect(addVersion).not.toHaveBeenCalled();
  expect(evict).toHaveBeenCalledWith(new Set([project.documentId]));
  expect(autosave.current.value).toBe(true);
});

test('edits are written a second after they stop, and at least every 10 seconds during them', async () => {
  const { project } = await opened();

  edit(project);
  vi.advanceTimersByTime(SAVE_AFTER_MS - 1);
  expect(writeLatest).not.toHaveBeenCalled();
  await pass(1);
  expect(writeLatest).toHaveBeenCalledTimes(1);
  expect(await writtenChars(project.documentId)).toEqual(['0,0:a']);

  vi.mocked(writeLatest).mockClear();
  const step = SAVE_AFTER_MS / 2;
  for (let elapsed = step; elapsed < SAVE_AT_LEAST_EVERY_MS; elapsed += step) {
    edit(project);
    vi.advanceTimersByTime(step);
  }
  expect(writeLatest).not.toHaveBeenCalled();
  edit(project);
  await pass(step);
  expect(writeLatest).toHaveBeenCalledTimes(1);
});

test('with writes off (the render service\'s window), a document opened and edited is never stored, flushed or not', async () => {
  const { project } = await mounted({ writes: false });
  await project.setBlankCanvas({ withLayer: true });
  edit(project);
  await vi.advanceTimersByTimeAsync(SAVE_AT_LEAST_EVERY_MS);
  await autosave.flush();
  expect(writeLatest).not.toHaveBeenCalled();
  expect(await listDocuments()).toEqual([]);
});

test('every kind of change is written: the name, a setting, the image', async () => {
  const { project } = await opened();
  project.filename = 'renamed';
  await pass(SAVE_AFTER_MS);
  expect((await readLatest(project.documentId)).record.filename).toBe('renamed');

  project.brightness += 10;
  await pass(SAVE_AFTER_MS);
  expect(writeLatest).toHaveBeenCalledTimes(2);

  project.imageBuffer = new Uint8Array([1, 2, 3]).buffer;
  await pass(SAVE_AFTER_MS);
  expect((await readLatest(project.documentId)).imageBuffer.byteLength).toBe(3);
});

test('a save with no later edit is written as saved, with no version, and the edit time stays', async () => {
  const { project } = await opened();
  const id = project.documentId;
  edit(project);
  await pass(SAVE_AFTER_MS);
  const { editedAt } = (await readLatest(id)).record;
  expect(await listVersions(id)).toHaveLength(1);

  await vi.advanceTimersByTimeAsync(VERSION_EVERY_MS); // another version would be due, if this were a change
  await project.saveProject();
  expect(autosave.current.value).toBe(false);
  await pass(SAVE_AFTER_MS);

  expect((await readLatest(id)).record).toMatchObject({ savedToFile: true, dirty: false, editedAt });
  expect(await listVersions(id)).toHaveLength(1);
  expect(autosave.current.value).toBe(true);

  edit(project, 1); // the next real change moves the time, and is due its version
  await pass(SAVE_AFTER_MS);
  expect((await readLatest(id)).record).toMatchObject({ savedToFile: true, dirty: true, editedAt: Date.now() });
  expect(await listVersions(id)).toHaveLength(2);
});

test('an edit right after a save is written as soon as the page starts to leave, not a second later', async () => {
  const { project } = await opened();
  const id = project.documentId;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  await project.saveProject();
  await pass(SAVE_AFTER_MS);
  started.mockClear();

  edit(project);
  window.dispatchEvent(new Event('beforeunload')); // a reload: the page goes once the next one arrives
  expect(started).toHaveBeenCalledTimes(1); // with no time passed
  await autosave.flush(); // the write already under way
  expect((await readLatest(id)).record).toMatchObject({ savedToFile: true, dirty: true });
  expect(await writtenChars(id)).toEqual(['0,0:a']);
});

test('opening a project file is one write, saved, with no version', async () => {
  const { project } = await mounted();
  await project.setBlankCanvas({ withLayer: true });
  const blob = await writeProject({ ...await project.projectParts(), imageBuffer: project.imageBuffer });
  await pass(SAVE_AFTER_MS);
  vi.mocked(writeLatest).mockClear();

  await project.loadProject(new File([blob], 'mine.phosphor'));
  await autosave.flush(); // a file opened is written at once
  await pass(SAVE_AFTER_MS);
  await pass(SAVE_AFTER_MS * 2);
  expect(writeLatest).toHaveBeenCalledTimes(1);
  expect((await readLatest(project.documentId)).record).toMatchObject({ savedToFile: true, dirty: false });
  expect(await listVersions(project.documentId)).toEqual([]);
});

test('a real change whose write failed still counts when the next write works', async () => {
  const { project } = await opened();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(writeLatest).mockRejectedValueOnce(new Error('not this time'));
  edit(project);
  await pass(SAVE_AFTER_MS);
  expect(autosave.current.value).toBe(false);

  await vi.advanceTimersByTimeAsync(5);
  await autosave.flush();
  expect((await readLatest(project.documentId)).record.editedAt).toBe(Date.now());
  expect(await listVersions(project.documentId)).toHaveLength(1);
});

test('a change makes current false at once, with no tick for a watcher', async () => {
  const { project } = await opened();
  expect(autosave.current.value).toBe(true);
  project.typeAt(0, 0, 'a', ATTRS);
  project.commitPending();
  expect(autosave.current.value).toBe(false);
  await pass(SAVE_AFTER_MS);
  expect(autosave.current.value).toBe(true);
});

test('an edit during a write is written next, and writes never overlap', async () => {
  const { project } = await opened();
  const { writeLatest: real } = await vi.importActual('@/document/autosaveStore');
  let inFlight = 0, most = 0, release;
  const held = new Promise((resolve) => { release = resolve; });
  vi.mocked(writeLatest).mockImplementation(async (row) => {
    most = Math.max(most, ++inFlight);
    await held;
    await real(row);
    inFlight--;
  });

  edit(project, 0);
  vi.advanceTimersByTime(SAVE_AFTER_MS);
  await vi.waitUntil(() => inFlight === 1, { ...PATIENT, interval: 5 });
  edit(project, 1);
  expect(autosave.current.value).toBe(false);
  vi.advanceTimersByTime(SAVE_AFTER_MS); // due, with the first still going
  expect(writeLatest).toHaveBeenCalledTimes(1);

  release();
  await autosave.flush();
  expect(writeLatest).toHaveBeenCalledTimes(2);
  expect(most).toBe(1);
  expect(await writtenChars(project.documentId)).toEqual(['0,0:a', '1,0:a']);
  expect(autosave.current.value).toBe(true);
});

test('a host\'s ledger is kept before the document is written: a page gone between the two leaves the ledger ahead, which the document catches up to', async () => {
  const { project } = await opened();
  let kept = null;
  vi.spyOn(project, 'keepLedger').mockImplementation(() => new Promise((resolve) => { kept = resolve; }));
  edit(project);
  vi.advanceTimersByTime(SAVE_AFTER_MS);
  await vi.waitUntil(() => kept, { ...PATIENT, interval: 5 });
  expect(writeLatest).not.toHaveBeenCalled();
  kept();
  await autosave.flush();
  expect(writeLatest).toHaveBeenCalledTimes(1);
});

test('a write during a typing run leaves it one undo step', async () => {
  const { project } = await opened();
  project.typeAt(0, 0, 'a', ATTRS);
  await autosave.flush();
  expect(project._stroke?.typing).toBe(true);
  project.typeAt(1, 0, 'b', ATTRS);
  await autosave.flush();
  expect(project._stroke?.typing).toBe(true);
  expect(await writtenChars(project.documentId)).toEqual(['0,0:a', '1,0:b']);

  project.undo();
  expect(project.editCells.size).toBe(0);
  expect(project.canUndo).toBe(false);
});

test('a long typing run is written as it goes, and restores as unsaved', async () => {
  const { project } = await opened();
  project.markSaved();
  const step = SAVE_AFTER_MS - 100; // never pausing long enough to end the run
  for (let col = 0, elapsed = 0; elapsed <= SAVE_AT_LEAST_EVERY_MS; col++, elapsed += step) {
    project.typeAt(col, 0, 'a', ATTRS);
    vi.advanceTimersByTime(step);
  }
  await autosave.flush();
  expect(writeLatest).toHaveBeenCalled();
  expect(project._stroke?.typing).toBe(true);
  expect(project.isDirty).toBe(false); // the store doesn't count it until it commits
  expect((await readLatest(project.documentId)).record.dirty).toBe(true);
});

test('no write while a stroke is open; its end schedules one', async () => {
  const { project } = await opened();
  edit(project);
  project.paintEditPixels([{ x: 0, y: 0 }]);
  await pass(SAVE_AT_LEAST_EVERY_MS * 2);
  expect(writeLatest).not.toHaveBeenCalled();
  expect(project._stroke).toBeTruthy();

  project.commitEdit();
  await pass(SAVE_AFTER_MS);
  expect(writeLatest).toHaveBeenCalledTimes(1);
});

test('an edit before a stroke that is taken back is still written', async () => {
  const { project } = await opened();
  edit(project);
  project.paintEditPixels([{ x: 0, y: 0 }]);
  await pass(SAVE_AFTER_MS);
  expect(writeLatest).not.toHaveBeenCalled();

  project.cancelEdit();
  await pass(SAVE_AFTER_MS);
  expect(writeLatest).toHaveBeenCalledTimes(1);
  expect(await writtenChars(project.documentId)).toEqual(['0,0:a']);
});

test('a version comes after 5 minutes of changes, and none while idle', async () => {
  const { project } = await opened();
  const id = project.documentId;
  expect(await listVersions(id)).toEqual([]);

  edit(project, 0); // the first change: nothing to compare with yet
  await pass(SAVE_AFTER_MS);
  expect(await listVersions(id)).toHaveLength(1);

  edit(project, 1); // too soon for another
  await pass(SAVE_AFTER_MS);
  expect(await listVersions(id)).toHaveLength(1);

  await pass(VERSION_EVERY_MS * 3); // idle: no writes, no versions
  expect(await listVersions(id)).toHaveLength(1);

  edit(project, 2);
  await pass(SAVE_AFTER_MS);
  expect(await listVersions(id)).toHaveLength(2);
  expect((await listVersions(id))[0]).toMatchObject({ reason: 'timed', savedAt: Date.now() });
});

test('each document goes by its own versions', async () => {
  const { project } = await opened();
  const first = project.documentId;
  edit(project);
  await pass(SAVE_AFTER_MS);
  expect(await listVersions(first)).toHaveLength(1);

  await project.setBlankCanvas({ withLayer: true });
  await pass(SAVE_AFTER_MS);
  edit(project);
  await pass(SAVE_AFTER_MS);
  expect(await listVersions(project.documentId)).toHaveLength(1); // its first, however recent the other's

  project.replaceImage(project.image, project.imageBuffer, { documentId: first });
  await pass(SAVE_AFTER_MS);
  edit(project);
  await pass(SAVE_AFTER_MS);
  expect(await listVersions(first)).toHaveLength(1); // its own is too recent
});

test('a document swapped in during a write keeps the old one\'s write from being stored', async () => {
  const { project } = await opened();
  const first = project.documentId;
  const parts = project.projectParts;
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  vi.spyOn(project, 'projectParts').mockImplementationOnce(async () => {
    const built = await parts();
    await held;
    return built;
  });

  edit(project);
  vi.advanceTimersByTime(SAVE_AFTER_MS);
  await project.setBlankCanvas({ withLayer: true });
  release();
  await autosave.flush();
  expect(writeLatest).not.toHaveBeenCalledWith(expect.objectContaining({ id: first }));
  expect(await writtenChars(first)).toEqual([]);

  await pass(SAVE_AFTER_MS);
  expect(vi.mocked(writeLatest).mock.calls.map(([row]) => row.id)).toEqual([project.documentId]);
});

test('when the store fails, the toast shows once, and current stays false', async () => {
  const { project } = await opened();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(writeLatest).mockRejectedValue(new Error('no storage here'));

  edit(project, 0);
  await pass(SAVE_AFTER_MS);
  expect(toastMessage.value).toBe(BROKEN);
  expect(autosave.current.value).toBe(false);
  expect(warn).toHaveBeenCalledTimes(1);

  toastMessage.value = null;
  edit(project, 1);
  await pass(SAVE_AFTER_MS);
  expect(toastMessage.value).toBe(null);
  expect(autosave.current.value).toBe(false);
  expect(warn).toHaveBeenCalledTimes(2);
});

test('with no crypto.subtle (plain http), the same: a toast, and current stays false', async () => {
  const { project } = await opened();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  Object.defineProperty(crypto, 'subtle', { value: undefined, configurable: true });
  try {
    await project.setBlankCanvas({ withLayer: true }); // a new image: its hash isn't remembered
    await pass(SAVE_AFTER_MS);
  } finally {
    delete crypto.subtle;
  }
  expect(toastMessage.value).toBe(BROKEN);
  expect(autosave.current.value).toBe(false);
  expect(warn).toHaveBeenCalled();
});

test('the warning that autosave has failed stays long enough to read', async () => {
  const { project } = await opened();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(writeLatest).mockRejectedValue(new Error('no storage here'));
  edit(project);
  await pass(SAVE_AFTER_MS);
  expect(toastMessage.value).toBe(BROKEN);
  await pass(TOAST_MS - 100);
  expect(toastMessage.value).toBe(BROKEN);
  await pass(200);
  expect(toastMessage.value).toBe(null);
});

test('a new version over the cap evicts the least recently edited other document', async () => {
  const { project } = await opened();
  await seedDocument('older', 1, MAX_TOTAL_BYTES / 2 + 1);
  await seedDocument('newer', 2, MAX_TOTAL_BYTES / 2);

  edit(project);
  await pass(SAVE_AFTER_MS);
  expect(await listVersions(project.documentId)).toHaveLength(1);
  expect((await listDocuments()).map((d) => d.id).sort()).toEqual([project.documentId, 'newer'].sort());
});

const FULL = () => new DOMException('full', 'QuotaExceededError');

test('full storage removes the oldest other documents one at a time, until the write fits, and says so', async () => {
  const { project } = await opened();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  await seedDocument('oldest', 1, 10);
  await seedDocument('older', 2, 10);
  await seedDocument('newest', 3, 10);
  vi.mocked(writeLatest).mockRejectedValueOnce(FULL()).mockRejectedValueOnce(FULL());

  edit(project);
  await pass(SAVE_AFTER_MS);
  expect(writeLatest).toHaveBeenCalledTimes(3);
  expect((await listDocuments()).map((d) => d.id).sort()).toEqual([project.documentId, 'newest'].sort());
  expect(await writtenChars(project.documentId)).toEqual(['0,0:a']);
  expect(autosave.current.value).toBe(true);
  expect(toastMessage.value).toBe(STORAGE_FULL);
  expect(warn).not.toHaveBeenCalled();
});

test('full storage with no estimate to go by still removes what it can', async () => {
  const { project } = await opened();
  await seedDocument('other', 1, 10);
  vi.spyOn(navigator, 'storage', 'get').mockReturnValue(undefined);
  vi.mocked(writeLatest).mockRejectedValueOnce(FULL());

  edit(project);
  await pass(SAVE_AFTER_MS);
  expect((await listDocuments()).map((d) => d.id)).toEqual([project.documentId]);
  expect(autosave.current.value).toBe(true);
});

test('full storage with nothing left to remove says what was removed, and spares what is open', async () => {
  const { project } = await opened();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await seedDocument('closed', 1, 10);
  await seedDocument('open-elsewhere', 2, 10);
  const release = await otherTab('open-elsewhere');
  vi.mocked(writeLatest).mockRejectedValue(FULL());
  try {
    edit(project);
    await pass(SAVE_AFTER_MS);
  } finally {
    release();
  }
  expect(writeLatest).toHaveBeenCalledTimes(2);
  expect((await listDocuments()).map((d) => d.id).sort()).toEqual([project.documentId, 'open-elsewhere'].sort());
  expect(toastMessage.value).toBe(STORAGE_FULL_STILL);
  expect(autosave.current.value).toBe(false);
});

test('removing work is said even after the failure toast has had its one showing', async () => {
  const { project } = await opened();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(writeLatest).mockRejectedValue(new Error('refused'));
  edit(project);
  await pass(SAVE_AFTER_MS);
  expect(toastMessage.value).toBe(BROKEN);

  toastMessage.value = null;
  await seedDocument('closed', 1, 10);
  vi.mocked(writeLatest).mockRejectedValue(FULL());
  edit(project, 1);
  await pass(SAVE_AFTER_MS);
  expect(toastMessage.value).toBe(STORAGE_FULL_STILL);
});

test('a record larger than the browser\'s whole quota removes nothing', async () => {
  const { project } = await opened();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await seedDocument('other', 1, 10);
  vi.spyOn(navigator.storage, 'estimate').mockResolvedValue({ quota: 1, usage: 0 });
  vi.mocked(writeLatest).mockRejectedValue(FULL());

  edit(project);
  await pass(SAVE_AFTER_MS);
  expect(evict).not.toHaveBeenCalled();
  expect(writeLatest).toHaveBeenCalledTimes(1);
  expect((await listDocuments()).map((d) => d.id)).toContain('other');
  expect(toastMessage.value).toBe(BROKEN);
  expect(autosave.current.value).toBe(false);
});

// Paint on the layer, and a canvas that hands back null for it, as a browser out of memory does.
function paintThatWontEncode(project) {
  project.paintEditPixels([{ x: 1, y: 2, r: 255, g: 0, b: 0, alpha: 1 }]);
  project.commitEdit();
  return vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(null));
}

test('paint the canvas can\'t encode fails the write, rather than storing no paint', async () => {
  const { project } = await opened();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  paintThatWontEncode(project);
  await pass(SAVE_AFTER_MS);
  expect(writeLatest).not.toHaveBeenCalled();
  expect(toastMessage.value).toBe(BROKEN);
  expect(autosave.current.value).toBe(false);
});

test('a save that fails says so in the dialog, stays open and doesn\'t count as saved; trying again works', async () => {
  const { project, pinia } = await opened();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const encoding = paintThatWontEncode(project);
  const closed = vi.fn();
  const dialog = createApp(SaveDialog, { onClose: closed }).use(pinia).use(i18n);
  dialog.mount(document.createElement('div'));
  try {
    document.querySelector('.modal-dialog form').requestSubmit();
    await vi.waitUntil(() => document.querySelector('.modal-dialog [role=alert]'), PATIENT);
    expect(document.querySelector('.modal-dialog [role=alert]').textContent).toBe('Could not save the file.');
    expect(closed).not.toHaveBeenCalled();
    expect(project.savedToFile).toBe(false);

    encoding.mockRestore();
    document.querySelector('.modal-dialog form').requestSubmit();
    await vi.waitUntil(() => closed.mock.calls.length, PATIENT);
    expect(project.savedToFile).toBe(true);
  } finally {
    dialog.unmount();
  }
});

test('a blank canvas that can\'t be encoded says so and stays at the start', async () => {
  const { project } = await mounted();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(null));
  await project.setBlankCanvas({ withLayer: true });
  expect(alert).toHaveBeenCalledWith('Could not create a blank canvas.');
  expect(project.image).toBe(null);
});

test('a save that fails leaves the name as it was', async () => {
  const { project, pinia } = await opened();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const named = project.filename;
  paintThatWontEncode(project);
  const dialog = createApp(SaveDialog, { onClose: () => {} }).use(pinia).use(i18n);
  dialog.mount(document.createElement('div'));
  try {
    const input = document.querySelector('.modal-dialog input');
    input.value = 'renamed';
    input.dispatchEvent(new Event('input'));
    document.querySelector('.modal-dialog form').requestSubmit();
    await vi.waitUntil(() => document.querySelector('.modal-dialog [role=alert]'), PATIENT);
    expect(project.filename).toBe(named);
  } finally {
    dialog.unmount();
  }
});

test('an export that fails leaves the name as it was', async () => {
  const { project } = await opened();
  const named = project.filename;
  vi.spyOn(AnsiFile.prototype, 'toBlob').mockImplementation(() => { throw new Error('refused'); });
  await expect(project.exportFile('ans', { filename: 'renamed' })).rejects.toThrow('refused');
  expect(project.filename).toBe(named);
});

test('while a save is under way the dialog says so, and Cancel and Escape wait for it', async () => {
  const { project, pinia } = await opened();
  let finish;
  const parts = await project.projectParts();
  started.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(parts); }));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const closed = vi.fn();
  const dialog = createApp(SaveDialog, { onClose: closed }).use(pinia).use(i18n);
  dialog.mount(document.createElement('div'));
  try {
    const root = document.querySelector('.modal-dialog');
    root.querySelector('form').requestSubmit();
    await vi.waitUntil(() => finish, { ...PATIENT, interval: 5 });
    await nextTick();
    expect(root.querySelector('button.primary').textContent).toBe('Saving…');
    expect(root.querySelector('button.cancel').getAttribute('aria-disabled')).toBe('true');
    root.querySelector('button.cancel').click();
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(closed).not.toHaveBeenCalled();

    finish();
    await vi.waitUntil(() => closed.mock.calls.length, { ...PATIENT, interval: 5 });
  } finally {
    dialog.unmount();
  }
});

test('the browser is asked once to keep the storage, after the first write', async () => {
  const persist = vi.spyOn(navigator.storage, 'persist').mockResolvedValue(false);
  const { project } = await opened();
  expect(persist).toHaveBeenCalledTimes(1);
  edit(project);
  await pass(SAVE_AFTER_MS);
  expect(persist).toHaveBeenCalledTimes(1);
});

test('going hidden writes what is waiting', async () => {
  const { project } = await opened();
  started.mockClear();
  edit(project);
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  document.dispatchEvent(new Event('visibilitychange'));
  expect(started).toHaveBeenCalledTimes(1);
  await autosave.flush();
  expect(writeLatest).toHaveBeenCalledTimes(1);
  expect(autosave.current.value).toBe(true);
});

test('a version waits while a change is unwritten, for the write with that change in it', async () => {
  const { project } = await opened();
  const { release, reached } = await holdWrites();

  edit(project, 0);
  vi.advanceTimersByTime(SAVE_AFTER_MS);
  await reached();
  edit(project, 1); // the first write's bytes could pair the old image with what's here now
  release();
  await autosave.flush();

  const versions = await listVersions(project.documentId);
  expect(versions).toHaveLength(1);
  const { record } = await readVersion(versions[0].id);
  const { editCells } = await readProject(new Blob([record.rest]));
  expect([...editCells.keys()]).toEqual(['0,0', '1,0']);
});

test('a version due when only a save follows is taken by the write after it', async () => {
  const { project } = await opened();
  const { release, reached } = await holdWrites();

  edit(project);
  vi.advanceTimersByTime(SAVE_AFTER_MS);
  await reached();
  project.savedToFile = true; // not a change, but the record has to say it
  release();
  await autosave.flush();
  expect(await listVersions(project.documentId)).toHaveLength(1);
});

test('an opening write that fails after storing leaves no change to count', async () => {
  const { project } = await mounted();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(evict).mockRejectedValueOnce(new Error('not this time'));
  await project.setBlankCanvas({ withLayer: true });
  await pass(SAVE_AFTER_MS);
  expect(autosave.current.value).toBe(false);
  const { editedAt } = (await readLatest(project.documentId)).record;

  await vi.advanceTimersByTimeAsync(5);
  await autosave.flush();
  expect(autosave.current.value).toBe(true);
  expect((await readLatest(project.documentId)).record.editedAt).toBe(editedAt);
  expect(await listVersions(project.documentId)).toEqual([]);
});

test('an opening write that fails to store keeps its first edit time when it is retried', async () => {
  const { project } = await mounted();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(writeLatest).mockRejectedValueOnce(new Error('not this time'));
  await project.setBlankCanvas({ withLayer: true });
  const first = Date.now();
  await pass(SAVE_AFTER_MS);
  expect(autosave.current.value).toBe(false);
  await vi.advanceTimersByTimeAsync(5000);
  await autosave.flush();
  expect((await readLatest(project.documentId)).record.editedAt).toBe(first); // the opening write's, at once
  expect(await listVersions(project.documentId)).toEqual([]);
});

test('evicting spares the documents open in other tabs', async () => {
  const { project } = await opened();
  await seedDocument('open-elsewhere', 1, MAX_TOTAL_BYTES + 1);
  await seedDocument('closed', 2, 10);
  const release = await otherTab('open-elsewhere');
  try {
    edit(project);
    await pass(SAVE_AFTER_MS);
    const [keep] = vi.mocked(evict).mock.calls[0];
    expect(keep).toEqual(new Set([project.documentId, 'open-elsewhere']));
    expect((await listDocuments()).map((d) => d.id)).toContain('open-elsewhere');
  } finally {
    release();
  }
});

test('restoreDocument brings back the cells, both layers, the settings, the name and the file id, and no undo', async () => {
  const { project } = await opened();
  const id = project.documentId, fileId = project.fileId;
  project.filename = 'mine';
  project.brightness += 10;
  edit(project);
  project.paintEditPixels([{ x: 1, y: 2, r: 255, g: 0, b: 0, alpha: 1 }]);
  project.commitEdit();
  project.writeBase([{ x: 3, y: 4, hex: '#00ff00' }]);
  project.commitEdit();
  project.render();
  await settle(project);
  await autosave.flush();
  const before = {
    cells: JSON.stringify(project.cells),
    edits: [...project.editCells],
    paint: project.paintLayer.colorAt(1, 2),
    base: project.baseLayer.colorAt(3, 4),
    brightness: project.brightness,
  };
  expect(before.paint).toEqual({ r: 255, g: 0, b: 0 });
  expect(before.base).toEqual({ r: 0, g: 255, b: 0 });
  const saved = await readLatest(id);
  const { record, imageBuffer } = saved;
  project.clearImage();

  const notes = [], stop = watch(busyMessage, (note) => note && notes.push(note), { flush: 'sync' });
  await project.restoreDocument({ record, imageBuffer }, { documentId: id });
  stop();
  expect(notes).toEqual(['Opening mine…']); // the note while it takes a while (busy-note.test.js)
  await settle(project);
  expect({
    cells: JSON.stringify(project.cells),
    edits: [...project.editCells],
    paint: project.paintLayer.colorAt(1, 2),
    base: project.baseLayer.colorAt(3, 4),
    brightness: project.brightness,
  }).toEqual(before);
  expect(project.filename).toBe('mine');
  expect(project.documentId).toBe(id);
  expect(project.fileId).toBe(fileId);
  expect(project.canUndo).toBe(false);
});

test('restoreDocument brings back a layer\'s own character settings', async () => {
  const { project } = await opened();
  const id = project.documentId;
  project.setLayerChars('edit', { chars: '#', charChoice: 'best' });
  const own = project.charsOf('edit');
  await settle(project);
  await autosave.flush();
  const saved = await readLatest(id);
  project.clearImage();
  await project.restoreDocument(saved, { documentId: id });
  await settle(project);
  expect(project.charsOf('edit')).toEqual(own);
});

test('a drawing with only the base comes back with only the base, picked, and what was typed on it', async () => {
  const { project, workspace } = await mounted();
  await project.setBlankCanvas({ cols: 20, rows: 20 });
  edit(project);
  await settle(project);
  const id = project.documentId, shown = project.cells[0].char;
  await autosave.flush();
  const saved = await readLatest(id);
  project.clearImage();
  await project.restoreDocument(saved, { documentId: id });
  await settle(project);
  expect(project.layers.map((layer) => layer.id)).toEqual(['base']);
  expect(workspace.pickedLayer).toBe('base');
  expect(shown).toBe('a');
  expect(project.cells[0].char).toBe('a');
});

test('a restore renders once, though its first render moves the base\'s scale (autosave keeps none without paint)', async () => {
  const { project } = await opened();
  const id = project.documentId, layer = project.addLayer('cells', 'edit');
  project.setLayerChars(layer, { chars: '#', charChoice: 'best' }); // a layer with params of its own, made anew with the drawing's
  edit(project);
  await settle(project);
  await autosave.flush();
  const saved = await readLatest(id);
  project.clearImage();
  const pipeline = vi.spyOn(Renderer.prototype, 'render');
  await project.restoreDocument(saved, { documentId: id });
  await settle(project);
  expect(pipeline).toHaveBeenCalledTimes(1);
});

test('a reload renders once', async () => {
  await opened();
  await leave();
  const pipeline = vi.spyOn(Renderer.prototype, 'render');
  const back = await mounted();
  await settle(back.project);
  expect(back.project.image).toBeTruthy();
  expect(pipeline).toHaveBeenCalledTimes(1);
});

// A file in the origin's private file system: a real handle, which IndexedDB can keep, as the pickers' are.
async function privateFile(name) {
  const root = await navigator.storage.getDirectory();
  return root.getFileHandle(name, { create: true });
}

test('the file a project is saved to comes back with it after a reload, and stays through a version restored; a copy has none', async () => {
  const { project } = await opened();
  const handle = await privateFile('kept.phosphor');
  project.fileHandle = markRaw(handle);
  const older = await withVersions(project);
  await leave();

  const back = await mounted();
  expect(await back.project.fileHandle?.isSameEntry(handle)).toBe(true);

  const other = await privateFile('other.phosphor');
  back.project.fileHandle = markRaw(other);
  await autosave.restoreVersion(older.id); // its record says the first file
  expect(await back.project.fileHandle.isSameEntry(other)).toBe(true);

  await back.project.restoreDocument(await readLatest(back.project.documentId), { documentId: undefined });
  expect(back.project.fileHandle).toBe(null);
});

test('a project opened from its file is written at once with the file it saves to, for a reload straight after', async () => {
  const { project } = await mounted();
  await project.setBlankCanvas({ withLayer: true });
  const handle = await privateFile('opened.phosphor');
  const writable = await handle.createWritable();
  await writable.write(await writeProject({ ...await project.projectParts(), imageBuffer: project.imageBuffer }));
  await writable.close();
  await autosave.flush();
  vi.mocked(writeLatest).mockClear();
  await project.loadProject(Object.assign(await handle.getFile(), { fileHandle: handle }));
  await vi.waitUntil(() => vi.mocked(writeLatest).mock.calls.length, { timeout: 3000, interval: 5 });
  const [first] = vi.mocked(writeLatest).mock.calls[0];
  expect(first.asOpened).toBe(true); // the opening write, not one the handle set off later
  expect(await first.fileHandle?.isSameEntry(handle)).toBe(true);
});

test('a document that was unsaved stays unsaved after a restore; one that was saved does not', async () => {
  const { project } = await opened();
  const id = project.documentId;
  edit(project);
  await pass(SAVE_AFTER_MS);
  expect(project.isDirty).toBe(true);

  await project.restoreDocument(await readLatest(id), { documentId: id });
  expect(project.isDirty).toBe(true);
  expect(project.savedToFile).toBe(false);

  await project.saveProject();
  await pass(SAVE_AFTER_MS);
  await project.restoreDocument(await readLatest(id), { documentId: id });
  expect(project.isDirty).toBe(false);
  expect(project.savedToFile).toBe(true);
});

test('restoreDocument throws on a record it cannot read, leaving things as they were', async () => {
  const { project } = await mounted();
  await junkRecord('junk');
  await expect(project.restoreDocument(await readLatest('junk'), { documentId: 'junk' })).rejects.toThrow();
  expect(project.image).toBe(null);
  expect(project.documentId).toBe(null);
});

test('the tab keeps its document\'s id and holds its lock for as long as it has it', async () => {
  const { project } = await mounted();
  await project.setBlankCanvas({ withLayer: true });
  await pass(SAVE_AFTER_MS);
  const first = project.documentId;
  expect(sessionStorage.getItem(KEPT_ID)).toBe(first);
  await vi.waitUntil(async () => (await heldNames()).includes(`phosphor-autosave:${first}`), { ...PATIENT, interval: 5 });

  await project.setBlankCanvas({ withLayer: true });
  await pass(SAVE_AFTER_MS);
  const second = project.documentId;
  expect(sessionStorage.getItem(KEPT_ID)).toBe(second);
  await vi.waitUntil(async () => {
    const names = await heldNames();
    return names.includes(`phosphor-autosave:${second}`) && !names.includes(`phosphor-autosave:${first}`);
  }, { ...PATIENT, interval: 5 });

  project.clearImage();
  expect(sessionStorage.getItem(KEPT_ID)).toBe(null);
  await vi.waitUntil(async () => !(await heldNames()).includes(`phosphor-autosave:${second}`), { ...PATIENT, interval: 5 });
  await vi.waitUntil(() => autosave.recent.value.length === 2, { ...PATIENT, interval: 5 }); // going back to nothing shows the old work
  expect(autosave.recent.value.every((row) => !row.openElsewhere)).toBe(true);
});

test('a refresh restores the tab\'s document under its id, on the ANSI tab, its opening write no change', async () => {
  const { project } = await opened();
  const id = project.documentId;
  const { editedAt } = (await readLatest(id)).record;
  await vi.advanceTimersByTimeAsync(1000);
  await leave();

  const back = await mounted();
  expect(back.project.documentId).toBe(id);
  expect(back.workspace.editorTab).toBe('output');
  expect(back.project.canUndo).toBe(false);
  await vi.advanceTimersByTimeAsync(VERSION_EVERY_MS);
  await autosave.flush();
  expect(writeLatest).toHaveBeenCalled();
  expect((await readLatest(id)).record.editedAt).toBe(editedAt);
  expect(await listVersions(id)).toEqual([]); // a change would be due its first by now

  await back.project.saveProject(); // and it's no change after that, either
  await pass(SAVE_AFTER_MS);
  expect((await readLatest(id)).record).toMatchObject({ savedToFile: true, editedAt });
  expect(await listVersions(id)).toEqual([]);

  edit(back.project);
  await pass(SAVE_AFTER_MS);
  expect((await readLatest(id)).record.editedAt).toBe(Date.now());
  expect(await listVersions(id)).toHaveLength(1);
});

test('a change right after a restore moves the edit time, even if the first try at writing it fails', async () => {
  const { project } = await opened();
  const id = project.documentId;
  const { editedAt } = (await readLatest(id)).record;
  await leave();
  const back = await mounted();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(writeLatest).mockRejectedValueOnce(new Error('not this time'));
  await vi.advanceTimersByTimeAsync(5);

  edit(back.project);
  await pass(SAVE_AFTER_MS);
  await vi.advanceTimersByTimeAsync(5);
  await autosave.flush();
  const moved = (await readLatest(id)).record.editedAt;
  expect(moved).not.toBe(editedAt);
  expect(moved).toBeGreaterThan(editedAt);
});

test('a restore does not pull you off the SOCIAL tab', async () => {
  const { project } = await opened();
  await leave();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const { workspace, project: back } = await createTestApp();
  workspace.editorTab = 'social'; // back from signing in, say: SocialStore.start() ran first
  app = createApp({ setup() { autosave = useAutosave(); return () => null; } });
  app.mount(document.createElement('div'));
  await vi.waitUntil(() => autosave.ready.value, { timeout: 3000, interval: 5 });
  expect(back.documentId).toBe(project.documentId);
  expect(workspace.editorTab).toBe('social');
});

test('a restore stays on the tab the address named, and settles the document', async () => {
  const { project } = await opened();
  await leave();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const { workspace, project: back } = await createTestApp();
  workspace.editorTab = 'sauce'; // the router placed you on SAUCE before this ran
  app = createApp({ setup() { autosave = useAutosave(); return () => null; } });
  app.mount(document.createElement('div'));
  expect(workspace.documentSettled).toBe(false);
  await vi.waitUntil(() => autosave.ready.value, { timeout: 3000, interval: 5 });
  expect(back.documentId).toBe(project.documentId);
  expect(workspace.editorTab).toBe('sauce');
  expect(workspace.documentSettled).toBe(true);
  expect(workspace.documentAnswered).toBe(true);
});

test('a held lock that is let go within the wait is a reload: the document keeps its id', async () => {
  const { project } = await opened();
  const id = project.documentId;
  await leave();
  const name = `phosphor-autosave:${id}`;
  await vi.waitUntil(async () => !(await heldNames()).includes(name), { ...PATIENT, interval: 5 });
  const release = await otherTab(id);

  const coming = mounted();
  await vi.waitUntil(async () => (await navigator.locks.query()).pending.some((lock) => lock.name === name), { ...PATIENT, interval: 5 });
  release();
  const back = await coming;
  expect(back.project.documentId).toBe(id);
});

// A page starting up can be busy past the wait before it hears back about a lock that was free all along: the lock's
// answer and the wait's end are both due then, and the wait's could come first.
test('a reload whose page is busy past the wait, its lock free, keeps the document\'s id: no copy', async () => {
  const { project } = await opened();
  const id = project.documentId;
  await leave();
  await vi.waitUntil(async () => !(await heldNames()).includes(`phosphor-autosave:${id}`), { ...PATIENT, interval: 5 });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const { project: back, pinia } = await createTestApp();
  app = createApp({ setup() { autosave = useAutosave(); return () => null; } }).use(pinia);
  app.mount(document.createElement('div'));
  for (const until = performance.now() + 700; performance.now() < until;); // busy past the wait (half a second)
  await vi.waitUntil(() => autosave.ready.value, { timeout: 3000, interval: 5 });
  expect(back.documentId).toBe(id);
});

test('a lock still held after the wait is a duplicated tab: a copy with its own id and no versions', async () => {
  const { project } = await opened();
  const id = project.documentId;
  edit(project);
  await pass(SAVE_AFTER_MS);
  const { editedAt } = (await readLatest(id)).record;
  expect(await listVersions(id)).toHaveLength(1);
  await leave();
  await vi.waitUntil(async () => !(await heldNames()).includes(`phosphor-autosave:${id}`), { ...PATIENT, interval: 5 });
  const release = await otherTab(id);
  try {
    const back = await mounted();
    const copy = back.project.documentId;
    expect(copy).toBeTruthy();
    expect(copy).not.toBe(id);
    expect(sessionStorage.getItem(KEPT_ID)).toBe(copy);
    expect([...back.project.editCells.keys()]).toEqual(['0,0']);

    await autosave.flush(); // the copy's own write, begun while mounted waited (vi.waitUntil moves the timers): pass wouldn't see it start
    expect((await readLatest(copy)).record.editedAt).toBe(editedAt);
    expect(await listVersions(copy)).toEqual([]);
    expect(await listVersions(id)).toHaveLength(1);
  } finally {
    release();
  }
});

test.each([
  ['no record', () => {}],
  ['an unreadable record', () => junkRecord('gone')],
  ['a record whose image is missing', () => seedDocument('gone', 1, 10)],
  ['a record whose rest is not a Blob', async () => {
    await junkRecord('gone');
    await overwriteRest('gone', 'junk');
  }],
])('%s: a warning, the id forgotten, the zero state', async (_, seed) => {
  await seed();
  sessionStorage.setItem(KEPT_ID, 'gone');
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { project, workspace } = await mounted();
  expect(warn).toHaveBeenCalled();
  expect(sessionStorage.getItem(KEPT_ID)).toBe(null);
  expect(project.image).toBe(null);
  expect(workspace.editorTab).toBe('output');
  expect(autosave.ready.value).toBe(true);
  expect(autosave.recent.value.map((row) => row.id)).toEqual((await listDocuments()).map((d) => d.id));
  expect(await heldNames()).not.toContain('phosphor-autosave:gone');
});

test('no id: nothing is restored, and recent lists the documents, newest first, marking those open elsewhere', async () => {
  await seedDocument('older', 1, 10);
  await seedDocument('newer', 2, 10);
  const release = await otherTab('newer');
  try {
    const { project } = await mounted();
    expect(project.image).toBe(null);
    expect(autosave.recent.value).toEqual([
      expect.objectContaining({ id: 'newer', filename: 'newer', editedAt: 2, openElsewhere: true }),
      expect.objectContaining({ id: 'older', filename: 'older', editedAt: 1, openElsewhere: false }),
    ]);
  } finally {
    release();
  }
});

test('with the browser storage failing, the app is still ready, whether or not the tab has an id', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(indexedDB.open).mockImplementation(() => { throw new DOMException('no', 'SecurityError'); });
  await mounted();
  expect(autosave.ready.value).toBe(true);
  expect(autosave.recent.value).toEqual([]);
  app.unmount();

  sessionStorage.setItem(KEPT_ID, 'gone');
  await mounted();
  expect(autosave.ready.value).toBe(true);
  expect(warn).toHaveBeenCalled();
});

test('a document already open isn\'t restored over', async () => {
  const { project } = await opened();
  const id = project.documentId;
  await leave();
  vi.mocked(readLatest).mockImplementationOnce(async (...args) => {
    const { readLatest: real } = await vi.importActual('@/document/autosaveStore');
    const saved = await real(...args);
    await useProjectStore().setBlankCanvas({ withLayer: true }); // a dropped file, landing during the read
    return saved;
  });
  const back = await mounted();
  expect(back.project.documentId).not.toBe(id);
  expect(back.project.filename).toBe('Untitled');
  expect(back.workspace.editorTab).toBe('output');
  expect(sessionStorage.getItem(KEPT_ID)).toBe(back.project.documentId);
});

test('openRecent restores under that id, taking its lock', async () => {
  const { project } = await opened();
  const id = project.documentId;
  const { editedAt } = (await readLatest(id)).record;
  await leave();
  sessionStorage.removeItem(KEPT_ID);

  const back = await mounted();
  expect(back.project.image).toBe(null);
  expect(autosave.recent.value.map((row) => row.id)).toEqual([id]);
  await autosave.openRecent(id);
  expect(back.project.documentId).toBe(id);
  expect(back.workspace.editorTab).toBe('output');
  expect(sessionStorage.getItem(KEPT_ID)).toBe(id);
  expect(await heldNames()).toContain(`phosphor-autosave:${id}`);
  await pass(SAVE_AFTER_MS);
  expect((await readLatest(id)).record.editedAt).toBe(editedAt);
});

test('openRecent on a document Start New Project just left brings it back', async () => {
  const { project } = await opened();
  const id = project.documentId;
  edit(project);
  await pass(SAVE_AFTER_MS);
  const { editedAt } = (await readLatest(id)).record;
  project.clearImage();
  await vi.waitUntil(() => autosave.recent.value.length === 1, { ...PATIENT, interval: 5 });

  await autosave.openRecent(id);
  expect(project.documentId).toBe(id);
  expect([...project.editCells.keys()]).toEqual(['0,0']);
  await pass(SAVE_AFTER_MS);
  expect((await readLatest(id)).record.editedAt).toBe(editedAt);
});

// Picked up from the start screen's list with unsaved changes, a drawing is still unsaved (the list says Changed), but
// leaving it again asks nothing until it changes: nothing new would be lost, and it stays in the browser either way.
test('a drawing picked up with unsaved changes doesn\'t ask before New project until it changes again', async () => {
  const { project, workspace } = await opened();
  const id = project.documentId;
  edit(project);
  await pass(SAVE_AFTER_MS);
  const pickUp = async () => {
    project.clearImage();
    await vi.waitUntil(() => autosave.recent.value.length === 1, { ...PATIENT, interval: 5 });
    await autosave.openRecent(id);
    expect(project.isDirty).toBe(true);
  };
  await pickUp();
  workspace.newProject();
  expect(workspace.unsavedAsk).toBe(null);
  expect(project.image).toBe(null);
  expect((await readLatest(id)).record.dirty).toBe(true); // still Changed

  await pickUp();
  edit(project);
  workspace.newProject();
  expect(workspace.unsavedAsk?.name).toBe(null); // asked
  workspace.unsavedAsk = null;
  await pass(SAVE_AFTER_MS);

  await pickUp();
  project.brightness = 120;
  workspace.newProject();
  expect(workspace.unsavedAsk?.name).toBe(null); // a setting counts too
});

test('openRecent on a lock that turned out held: a warning, a toast, the list refreshed', async () => {
  await seedDocument('elsewhere', 1, 10);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { project } = await mounted();
  expect(autosave.recent.value[0].openElsewhere).toBe(false);
  const release = await otherTab('elsewhere');
  try {
    await autosave.openRecent('elsewhere');
    expect(project.image).toBe(null);
    expect(warn).toHaveBeenCalled();
    expect(toastMessage.value).toBe(COULD_NOT_OPEN);
    expect(autosave.recent.value[0].openElsewhere).toBe(true);
  } finally {
    release();
  }
});

test('a document let go of and then opened in another tab is marked once a click finds that out', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { project } = await opened();
  const id = project.documentId;
  project.clearImage();
  await vi.waitUntil(() => autosave.recent.value.length === 1, { ...PATIENT, interval: 5 });
  const release = await otherTab(id);
  try {
    await autosave.openRecent(id);
    expect(toastMessage.value).toBe(COULD_NOT_OPEN);
    expect(autosave.recent.value[0].openElsewhere).toBe(true);
  } finally {
    release();
  }
});

test('a document opening while openRecent waits for its lock gets no failure toast', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await seedDocument('waiting', 1, 10);
  const { project } = await mounted();
  const buffer = await (await fetch(GRADIENT)).arrayBuffer();
  const image = await decodeImage(buffer, 'image/png');

  const opening = autosave.openRecent('waiting');
  project.replaceImage(image, buffer, { cols: 20, rows: 20 });
  await opening;
  expect(project.image).not.toBe(null);
  expect(toastMessage.value).toBe(null);
});

test('a write still running when another document comes back doesn\'t count as that document\'s change', async () => {
  const { project } = await opened();
  const first = project.documentId;
  const { editedAt } = (await listDocuments()).find((d) => d.id === first);
  project.clearImage();
  await pass(SAVE_AFTER_MS);
  await loadImage(project, GRADIENT, { cols: 20, rows: 20 });
  await pass(SAVE_AFTER_MS);
  await vi.advanceTimersByTimeAsync(60_000);

  const { release, reached } = await holdWrites();
  edit(project);
  await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);
  await reached();
  project.clearImage();
  await autosave.openRecent(first);
  vi.mocked(addVersion).mockClear();
  release();
  await autosave.flush();
  await pass(SAVE_AFTER_MS);

  expect(project.documentId).toBe(first);
  expect((await listDocuments()).find((d) => d.id === first).editedAt).toBe(editedAt);
  expect(addVersion).not.toHaveBeenCalledWith(first, expect.anything());
});

test('a database that never answers doesn\'t hold back the start screen', async () => {
  vi.mocked(listDocuments).mockImplementationOnce(() => new Promise(() => {}));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const { workspace } = await createTestApp();
  app = createApp({ setup() { autosave = useAutosave(); return () => null; } });
  app.mount(document.createElement('div'));
  await vi.advanceTimersByTimeAsync(READY_WAIT_MS - 1);
  expect(autosave.ready.value).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(autosave.ready.value).toBe(true);
  expect(workspace.documentSettled).toBe(true); // or a landing would wait on it forever
  expect(workspace.documentAnswered).toBe(false); // the restore is still on its way: a room coming back waits for it
});

test('a restore that answers after the wait still brings the document back', async () => {
  const { project: before } = await opened();
  const id = before.documentId;
  await leave();

  const real = vi.mocked(readLatest).getMockImplementation() ?? (await vi.importActual('@/document/autosaveStore')).readLatest;
  let answer;
  vi.mocked(readLatest).mockImplementationOnce((...args) => new Promise((resolve) => { answer = () => resolve(real(...args)); }));
  const { project, workspace } = await createTestApp();
  app = createApp({ setup() { autosave = useAutosave(); return () => null; } });
  app.mount(document.createElement('div'));
  await vi.waitUntil(() => answer, { ...PATIENT, interval: 5 });
  await vi.advanceTimersByTimeAsync(READY_WAIT_MS);
  expect(autosave.ready.value).toBe(true);
  expect(project.image).toBe(null);

  answer();
  await vi.waitUntil(() => project.image, { ...PATIENT, interval: 5 });
  expect(project.documentId).toBe(id);
  expect(workspace.editorTab).toBe('output');
});

test('openRecent on a record that fails to restore: a warning, a toast, the lock let go, the list refreshed', async () => {
  await junkRecord('junk');
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { project } = await mounted();
  vi.mocked(listDocuments).mockClear();
  await autosave.openRecent('junk');
  expect(project.image).toBe(null);
  expect(warn).toHaveBeenCalled();
  expect(toastMessage.value).toBe(COULD_NOT_OPEN);
  expect(listDocuments).toHaveBeenCalled();
  expect(sessionStorage.getItem(KEPT_ID)).toBe(null);
  await vi.waitUntil(async () => !(await heldNames()).includes('phosphor-autosave:junk'), { ...PATIENT, interval: 5 });
});

test('a record that fails to restore leaves alone a file opened while it was being read', async () => {
  await junkRecord('junk');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { project } = await mounted();
  const restoreDocument = project.restoreDocument;
  vi.spyOn(project, 'restoreDocument').mockImplementationOnce(async (...args) => {
    await project.setBlankCanvas({ withLayer: true });
    return restoreDocument(...args);
  });
  await autosave.openRecent('junk');
  expect(project.image).not.toBe(null);
  expect(project.filename).toBe('Untitled');
});

test('a restore that fails partway leaves the zero state, not half a document to write', async () => {
  const { project } = await opened();
  const id = project.documentId;
  const saved = await readLatest(id);
  await leave();
  sessionStorage.removeItem(KEPT_ID);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const back = await mounted();
  vi.spyOn(back.project, 'render').mockImplementationOnce(() => { throw new Error('partway'); });
  await autosave.openRecent(id);
  expect(back.project.image).toBe(null);
  expect(back.project.documentId).toBe(null);
  expect(toastMessage.value).toBe(COULD_NOT_OPEN);
  await pass(SAVE_AFTER_MS);
  expect((await readLatest(id)).record.editedAt).toBe(saved.record.editedAt);
});

// A document with two versions: the first edit's and, past 5 minutes, the second's. Returns the older.
async function withVersions(project) {
  edit(project, 0);
  await pass(SAVE_AFTER_MS);
  await vi.advanceTimersByTimeAsync(VERSION_EVERY_MS);
  edit(project, 1);
  await pass(SAVE_AFTER_MS);
  const versions = await listVersions(project.documentId);
  expect(versions).toHaveLength(2);
  return versions[1];
}

// Going back and forth between versions: nothing new to keep, whatever the document holds.
describe.each([
  ['typed cells', () => {}],
  ['soft paint', (project) => {
    project.paintEditPixels([{ x: 1, y: 2, r: 200, g: 100, b: 50 }, { x: 2, y: 3, r: 13, g: 77, b: 201 }], 37);
    project.commitEdit();
  }],
  ['the base layer\'s pixels', (project) => {
    project.paintEditPixels([{ x: 4, y: 4, r: 1, g: 2, b: 3 }], 100);
    project.commitEdit();
    project.mergeDown('edit');
  }],
])('with %s', (_, draw) => {
  test('restoring a version and going back makes no duplicates', async () => {
    const { project } = await opened();
    const id = project.documentId;
    draw(project);
    const older = await withVersions(project);
    const newest = (await listVersions(id))[0];
    const count = (await listVersions(id)).length;

    for (const versionId of [older.id, newest.id, older.id]) {
      await autosave.restoreVersion(versionId);
      await pass(SAVE_AFTER_MS);
      await vi.advanceTimersByTimeAsync(VERSION_EVERY_MS); // a timed version is due, if the art were new
      await autosave.flush();
    }
    expect(await listVersions(id)).toHaveLength(count);
  });
});

test('an edit made after a restore is a new version, and undoing back to one is not', async () => {
  const { project } = await opened();
  const id = project.documentId;
  const older = await withVersions(project);
  await autosave.restoreVersion(older.id);
  await pass(SAVE_AFTER_MS);
  await vi.advanceTimersByTimeAsync(VERSION_EVERY_MS);
  edit(project, 5);
  await pass(SAVE_AFTER_MS);
  expect(await listVersions(id)).toHaveLength(3);

  await vi.advanceTimersByTimeAsync(VERSION_EVERY_MS);
  project.undo();
  await pass(SAVE_AFTER_MS);
  expect(await listVersions(id)).toHaveLength(3);
});

test('a version that already existed doesn\'t put off the next one', async () => {
  const { project } = await opened();
  const id = project.documentId;
  const older = await withVersions(project);
  await vi.advanceTimersByTimeAsync(VERSION_EVERY_MS);
  await autosave.restoreVersion(older.id);
  await pass(SAVE_AFTER_MS); // a version is due, and this state already has one
  expect(await listVersions(id)).toHaveLength(2);

  edit(project, 5);
  await pass(SAVE_AFTER_MS);
  expect(await listVersions(id)).toHaveLength(3);
});

test('what was open stays a Before restoring version when it isn\'t one yet', async () => {
  const { project } = await opened();
  const id = project.documentId;
  const older = await withVersions(project);
  edit(project, 7);
  await pass(SAVE_AFTER_MS);
  await autosave.restoreVersion(older.id);
  await autosave.flush();
  const versions = await listVersions(id);
  expect(versions).toHaveLength(3);
  expect(versions[0].reason).toBe('before-restore');
});

test('restoring a version keeps what was open as a version, starts a fresh undo history and counts as unsaved', async () => {
  const { project } = await opened();
  const id = project.documentId;
  const older = await withVersions(project);
  edit(project, 2); // not in any version yet
  await project.saveProject();
  await pass(SAVE_AFTER_MS);
  expect(project.isDirty).toBe(false);

  await autosave.restoreVersion(older.id);
  expect(project.documentId).toBe(id);
  expect([...project.editCells.keys()]).toHaveLength(1);
  expect(project.canUndo).toBe(false);
  expect(project.isDirty).toBe(true);
  const kept = (await listVersions(id)).find((v) => v.reason === 'before-restore');
  expect(kept).toBeTruthy();
  expect([...(await readProject(new Blob([(await readVersion(kept.id)).record.rest]))).editCells.keys()]).toHaveLength(3);
});

test('a restored version\'s write is a change: it moves the edit time, and the version it would make already exists', async () => {
  const { project } = await opened();
  const id = project.documentId;
  const older = await withVersions(project);
  await leave(); // a refresh: the document comes back as a restored one, not a changed one
  const back = await mounted();
  expect(back.project.documentId).toBe(id);
  await vi.advanceTimersByTimeAsync(VERSION_EVERY_MS);
  const before = (await listVersions(id)).length;

  await autosave.restoreVersion(older.id);
  await pass(SAVE_AFTER_MS);
  expect((await readLatest(id)).record.editedAt).toBe(Date.now());
  expect((await listVersions(id)).length).toBe(before); // what was open and the restored one are both there
  expect(await writtenChars(id)).toHaveLength(1);
});

// Frames go in the record: a Version brings them back, and going to another frame is kept but is no edit.
const writtenFrame = async (id) => (await readProject(new Blob([(await readLatest(id)).record.rest]))).animation?.frame;

test('a version restored brings its frames back', async () => {
  const { project } = await opened();
  const id = project.documentId;
  project.setAnimate(true);
  edit(project, 2);
  project.addFrame('blank');
  await pass(SAVE_AFTER_MS);
  expect(await listVersions(id)).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(VERSION_EVERY_MS);
  project.addFrame('blank');
  await pass(SAVE_AFTER_MS);
  const versions = await listVersions(id);
  expect(versions).toHaveLength(2);

  await autosave.restoreVersion(versions[1].id);
  await settle(project);
  expect([project.frame, project.frames.length]).toEqual([1, 2]);
  project.showFrame(0);
  await settle(project);
  expect(project.cells[2].char).toBe('a');
});

test('going to another frame alone isn\'t an edit for autosave, though the frame is kept', async () => {
  const { project } = await opened();
  const id = project.documentId;
  project.setAnimate(true);
  project.addFrame('blank');
  await pass(SAVE_AFTER_MS);
  expect(await writtenFrame(id)).toBe(1);
  const { editedAt } = (await readLatest(id)).record, version = project.editVersion;
  await vi.advanceTimersByTimeAsync(VERSION_EVERY_MS); // a change now would move the edit time
  project.showFrame(0);
  await pass(SAVE_AFTER_MS);
  expect(await writtenFrame(id)).toBe(0);
  expect((await readLatest(id)).record.editedAt).toBe(editedAt);
  expect(project.editVersion).toBe(version);
});

test('a restore that fails partway puts back what was open, and rethrows', async () => {
  const { project } = await opened();
  const id = project.documentId;
  const older = await withVersions(project);
  const cells = JSON.stringify([...project.editCells]);
  vi.spyOn(project, 'render').mockImplementationOnce(() => { throw new Error('partway'); });

  await expect(autosave.restoreVersion(older.id)).rejects.toThrow('partway');
  expect(project.documentId).toBe(id);
  expect(JSON.stringify([...project.editCells])).toBe(cells);
  expect(sessionStorage.getItem(KEPT_ID)).toBe(id);
  await vi.waitUntil(async () => (await heldNames()).includes(`phosphor-autosave:${id}`), { ...PATIENT, interval: 5 });
  const { editedAt } = (await readLatest(id)).record;
  await pass(SAVE_AFTER_MS);
  expect(await writtenChars(id)).toHaveLength(2);
  expect((await readLatest(id)).record.editedAt).toBe(editedAt);
});

test('a corrupt version leaves the document, its undo history and its selection as they were', async () => {
  const { project, workspace } = await opened();
  await withVersions(project);
  await junkRecord('junk');
  await addVersion('junk', { reason: 'timed', savedAt: 1 });
  const [corrupt] = await listVersions('junk');
  const selection = { col: 0, row: 0, cols: 1, rows: 1 };
  workspace.selection = selection;
  const document = project._document, cells = JSON.stringify([...project.editCells]);
  expect(project.canUndo).toBe(true);

  await expect(autosave.restoreVersion(corrupt.id)).rejects.toThrow();
  expect(project._document).toBe(document);
  expect(JSON.stringify([...project.editCells])).toBe(cells);
  expect(project.canUndo).toBe(true);
  expect(workspace.selection).toEqual(selection);
});

test('a restore that fails partway and can\'t put back what was open leaves the zero state, not a half to write', async () => {
  const { project } = await opened();
  const id = project.documentId;
  const older = await withVersions(project);
  const { editedAt } = (await readLatest(id)).record;
  vi.spyOn(project, 'render').mockImplementationOnce(() => { throw new Error('partway'); });
  const restoreDocument = project.restoreDocument;
  vi.spyOn(project, 'restoreDocument').mockImplementationOnce(restoreDocument).mockRejectedValueOnce(new Error('again'));

  await expect(autosave.restoreVersion(older.id)).rejects.toThrow('partway');
  expect(project.image).toBe(null);
  await pass(SAVE_AFTER_MS);
  expect((await readLatest(id)).record.editedAt).toBe(editedAt);
  expect(await writtenChars(id)).toHaveLength(2);
});

test('a restore while writes are failing rejects before changing anything, since what is open could not be kept', async () => {
  const { project } = await opened();
  const id = project.documentId;
  const older = await withVersions(project);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(writeLatest).mockRejectedValue(new Error('quota'));
  edit(project, 2);
  await pass(SAVE_AFTER_MS);
  expect(autosave.current.value).toBe(false);
  const cells = JSON.stringify([...project.editCells]);
  const restoring = vi.spyOn(project, 'restoreDocument');

  await expect(autosave.restoreVersion(older.id)).rejects.toThrow();
  expect(restoring).not.toHaveBeenCalled();
  expect(JSON.stringify([...project.editCells])).toBe(cells);
  expect((await listVersions(id)).map((v) => v.reason)).toEqual(['timed', 'timed']);
});

test('a restore whose before-restore version was not kept rejects before changing anything', async () => {
  const { project } = await opened();
  const older = await withVersions(project);
  const cells = JSON.stringify([...project.editCells]);
  const restoring = vi.spyOn(project, 'restoreDocument');
  vi.mocked(addVersion).mockResolvedValueOnce(undefined);

  await expect(autosave.restoreVersion(older.id)).rejects.toThrow();
  expect(restoring).not.toHaveBeenCalled();
  expect(JSON.stringify([...project.editCells])).toBe(cells);
});

test('restoring a version that is gone rejects and changes nothing', async () => {
  const { project } = await opened();
  edit(project);
  await pass(SAVE_AFTER_MS);
  const cells = JSON.stringify([...project.editCells]);
  await expect(autosave.restoreVersion(9999)).rejects.toThrow();
  expect(JSON.stringify([...project.editCells])).toBe(cells);
  expect((await listVersions(project.documentId)).map((v) => v.reason)).toEqual(['timed']);
});

test('without Web Locks, every lock is available', async () => {
  Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true });
  try {
    const { project } = await opened();
    const id = project.documentId;
    edit(project);
    await pass(SAVE_AFTER_MS);
    expect(vi.mocked(evict).mock.calls[0][0]).toEqual(new Set([id]));
    await leave();
    const back = await mounted();
    expect(back.project.documentId).toBe(id);
    back.project.clearImage();
    await vi.waitUntil(() => autosave.recent.value.length === 1, { ...PATIENT, interval: 5 });
    expect(autosave.recent.value[0].openElsewhere).toBe(false);
  } finally {
    delete navigator.locks;
  }
});

// The start screen on its own, as a component mounted without App has it.
function startScreen(props) {
  const element = document.createElement('div');
  const screen = createApp(ZeroState, props).use(i18n);
  screen.mount(element);
  return { element, unmount: () => screen.unmount() };
}

test('the start screen waits for ready, and shows its drop zone without being told', () => {
  const waiting = startScreen({ ready: false, recent: [{ id: 'a', filename: 'a', editedAt: 1, openElsewhere: false }] });
  expect(waiting.element.querySelector('.drop-zone')).toBe(null);
  expect(waiting.element.querySelector('li')).toBe(null);
  waiting.unmount();

  const plain = startScreen({});
  expect(plain.element.querySelector('.drop-zone')).not.toBe(null);
  expect(plain.element.textContent).not.toContain('Pick up where you left off');
  plain.unmount();
});

test('the start screen lists at most 5 recent documents; one open elsewhere is disabled', () => {
  const opened = [];
  const recent = Array.from({ length: 7 }, (_, i) => ({ id: `d${i}`, filename: `art ${i}`, editedAt: 1, openElsewhere: i === 1 }));
  const { element, unmount } = startScreen({ recent, openRecent: (id) => opened.push(id) });
  expect(element.textContent).toContain('Pick up where you left off');
  const rows = element.querySelectorAll('li');
  expect(rows).toHaveLength(5);
  expect(rows[0].textContent).toContain('art 0');
  expect(rows[1].querySelector('button').disabled).toBe(true);
  expect(rows[1].querySelector('.go').textContent.trim()).toBe('In another tab');
  rows[1].querySelector('button').click();
  rows[0].querySelector('button').click();
  expect(opened).toEqual(['d0']);
  unmount();
});

test('the versions dialog says so when a restore fails, and stays open with the document as it was', async () => {
  const { project, pinia } = await opened();
  edit(project);
  await pass(SAVE_AFTER_MS);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const closed = vi.fn();
  const restoreVersion = vi.fn().mockRejectedValue(new Error('partway'));
  const dialog = createApp(VersionsDialog, { flush: autosave.flush, restoreVersion, onClose: closed }).use(pinia).use(i18n);
  dialog.mount(document.createElement('div'));
  try {
    await vi.waitUntil(() => document.querySelector('.modal-dialog li button'), { ...PATIENT, interval: 5 });
    document.querySelector('.modal-dialog li button').click();
    await vi.waitUntil(() => document.querySelector('[role=alert]'), { ...PATIENT, interval: 5 });
    expect(document.querySelector('[role=alert]').textContent).toBe('Could not restore this version.');
    expect(restoreVersion).toHaveBeenCalledTimes(1);
    expect(closed).not.toHaveBeenCalled();
    expect(document.querySelector('.modal-dialog li button').disabled).toBe(false);
  } finally {
    dialog.unmount();
  }
});

// The versions dialog over a document with a version; its Close button and a Restore button.
async function versionsDialog(props) {
  const { project, pinia } = await opened();
  edit(project);
  await pass(SAVE_AFTER_MS);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const dialog = createApp(VersionsDialog, { flush: autosave.flush, restoreVersion: vi.fn(), ...props }).use(pinia).use(i18n);
  dialog.mount(document.createElement('div'));
  await vi.waitUntil(() => document.querySelector('.modal-dialog [role=alert], .modal-dialog li button'), { ...PATIENT, interval: 5 });
  return {
    close: document.querySelector('.modal-dialog button.cancel'),
    restore: document.querySelector('.modal-dialog li button'),
    unmount: () => dialog.unmount(),
  };
}

test('the versions dialog can\'t be closed while a restore is under way', async () => {
  let finish;
  const closed = vi.fn();
  const restoreVersion = () => new Promise((resolve) => { finish = resolve; });
  const { close, restore, unmount } = await versionsDialog({ restoreVersion, onClose: closed });
  try {
    restore.click();
    await vi.waitUntil(() => restore.disabled, { ...PATIENT, interval: 5 });
    close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    close.click();
    document.querySelector('dialog.modal-dialog').click();   // at 0, 0: the backdrop
    expect(closed).not.toHaveBeenCalled();

    finish();
    await vi.waitUntil(() => closed.mock.calls.length, { ...PATIENT, interval: 5 });
    expect(closed).toHaveBeenCalledTimes(1);
  } finally {
    unmount();
  }
});

test('after a failed restore, focus is on Close and the dialog closes again', async () => {
  const closed = vi.fn();
  const { close, restore, unmount } = await versionsDialog({ restoreVersion: () => Promise.reject(new Error('partway')), onClose: closed });
  try {
    restore.focus();
    restore.click();
    await vi.waitUntil(() => document.querySelector('[role=alert]'), { ...PATIENT, interval: 5 });
    expect(document.activeElement).toBe(close);
    close.click();
    expect(closed).toHaveBeenCalledTimes(1);
  } finally {
    unmount();
  }
});

test('Up and Down move between the versions\' Restore buttons and Close', async () => {
  const { close, restore, unmount } = await versionsDialog();
  const press = (key) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  try {
    const restores = [...document.querySelectorAll('.modal-dialog li button')];
    restore.focus();
    restores.forEach(() => press('ArrowDown'));
    expect(document.activeElement).toBe(close);
    press('ArrowUp');
    expect(document.activeElement).toBe(restores.at(-1));
  } finally {
    unmount();
  }
});

// The panel's project menu over a drawing named gradient, with these versions kept (newest first, as listVersions gives
// them): the five newest by how long ago and All versions…; beside the name, × closes the project.
const MIN = 60e3;
const SEVEN = [['timed', 2], ['timed', 18], ['timed', 180], ['before-restore', 240], ['opened', 2880], ['timed', 5000], ['timed', 6000]];
async function projectMenu({ kept = SEVEN, restoreVersion = vi.fn() } = {}) {
  const { project, workspace, pinia } = await opened();
  const now = Date.now();
  if (kept) vi.mocked(listVersions).mockResolvedValue(kept.map(([reason, mins], i) => ({ id: 100 + i, reason, savedAt: now - mins * MIN, bytes: 1 })));
  else vi.mocked(listVersions).mockRejectedValue(new Error('unreadable')); // kept: null, versions that can't be read
  const menu = createApp(ProjectMenu).use(pinia).use(i18n).provide('autosave', { flush: autosave.flush, restoreVersion });
  const host = document.body.appendChild(document.createElement('div'));
  menu.mount(host);
  const open = async () => {
    await nextTick(); // a menu shut by a pick is gone from the page
    host.querySelector('.dropdown-trigger').click();
    await nextTick(); // its items wait for the versions
    await vi.waitUntil(() => document.querySelector('.dropdown-content button'), { ...PATIENT, interval: 5 });
    await nextTick();
  };
  await open();
  const rows = () => [...document.querySelectorAll('.dropdown-content > *')].map((el) => (el.tagName === 'HR' ? '—' : [...el.children].map((c) => c.textContent).join(' · ') || el.textContent));
  const item = (text) => [...document.querySelectorAll('.dropdown-content button')].find((b) => b.textContent.startsWith(text));
  const close = () => host.querySelector('div.name-line button.close');
  return { project, workspace, host, rows, item, close, open, restoreVersion, unmount: () => { menu.unmount(); host.remove(); vi.mocked(listVersions).mockReset(); } };
}

test('the project\'s menu lists the five newest versions by how long ago, then All versions…; × beside it is Close project', async () => {
  const { host, rows, close, unmount } = await projectMenu();
  try {
    expect(host.querySelector('.dropdown-trigger').textContent).toBe('gradient');
    expect(rows()).toEqual(['Go back to', '2 mins ago', '18 mins ago', '3 hrs ago', 'Before restore · 4 hrs ago', 'As opened · 2 days ago', 'All versions…']);
    expect(close().getAttribute('aria-label')).toBe('Close project');
  } finally {
    unmount();
  }
});

test('a version picked in the project\'s menu is restored; All versions… opens the dialog; × closes the drawing', async () => {
  const { project, workspace, item, close, open, restoreVersion, unmount } = await projectMenu();
  try {
    item('18 mins ago').click();
    await vi.waitUntil(() => restoreVersion.mock.calls.length, { ...PATIENT, interval: 5 });
    expect(restoreVersion).toHaveBeenCalledWith(101);
    await open();
    item('All versions…').click();
    expect(workspace.versionsOpen).toBe(true);
    close().click();
    await vi.waitUntil(() => !project.image && autosave.recent.value.length, { ...PATIENT, interval: 5 }); // the start screen's list read, so nothing's left open
  } finally {
    unmount();
  }
});

test('a restore from the project\'s menu that fails says so', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { project, item, unmount } = await projectMenu({ restoreVersion: vi.fn().mockRejectedValue(new Error('partway')) });
  const image = project.image;
  try {
    item('2 mins ago').click();
    await vi.waitUntil(() => toastMessage.value, { ...PATIENT, interval: 5 });
    expect(toastMessage.value).toBe('Could not restore this version.');
    expect(project.image).toBe(image);
  } finally {
    unmount();
  }
});

// A restore reads, keeps what's open and only then swaps: what's drawn meanwhile would be lost when it lands, so the
// page is busy (a press starts nothing) and the menu's versions and × are off until it has.
test('a restore from the project\'s menu holds the page until it lands', async () => {
  let land;
  const restoreVersion = vi.fn(() => new Promise((resolve) => { land = resolve; }));
  const { item, close, open, unmount } = await projectMenu({ restoreVersion });
  try {
    item('2 mins ago').click();
    await vi.waitUntil(() => restoreVersion.mock.calls.length, { ...PATIENT, interval: 5 });
    expect(busyMessage.value).toBe('Restoring…');
    await open();
    expect([item('18 mins ago').disabled, close().disabled]).toEqual([true, true]);
    land();
    await vi.waitUntil(() => !busyMessage.value, { ...PATIENT, interval: 5 });
    await nextTick();
    expect([item('18 mins ago').disabled, close().disabled]).toEqual([false, false]);
  } finally {
    unmount();
  }
});

// The items wait for the list, so none moves under the pointer as the versions come in; a list read for the drawing
// that was open before isn't shown in another's menu.
test('the project\'s menu shows its items once the versions are read, and only for the drawing open', async () => {
  const { project, host, rows, open, unmount } = await projectMenu();
  try {
    host.querySelector('.dropdown-trigger').click(); // shut
    await nextTick();
    let read;
    vi.mocked(listVersions).mockImplementationOnce(() => new Promise((resolve) => { read = resolve; }));
    host.querySelector('.dropdown-trigger').click();
    await vi.waitUntil(() => read, { ...PATIENT, interval: 5 });
    await nextTick();
    expect(rows()).toEqual([]);
    const id = project.documentId;
    project.documentId = 'another';
    read([{ id: 1, reason: 'timed', savedAt: Date.now() - MIN, bytes: 1 }]);
    for (let i = 0; i < 5; i++) await nextTick(); // the read lands
    expect(rows()).toEqual([]);
    project.documentId = id;
    host.querySelector('.dropdown-trigger').click(); // shut
    await open();
    expect(rows()[0]).toBe('Go back to');
  } finally {
    unmount();
  }
});

// Drawing in someone's room, the host's numbering is the room's, so going back isn't the artist's to do.
test('drawing in someone\'s room, the project\'s menu versions are off, saying why, and a press restores nothing', async () => {
  const { project, item, restoreVersion, unmount } = await projectMenu();
  try {
    project._sharing = { role: 'artist' };
    await nextTick();
    const row = item('2 mins ago');
    expect([row.disabled, row.title, row.hasAttribute('data-off-reason')]).toEqual([true, "Only the room's host can change this.", true]);
    row.click();
    await nextTick();
    expect(restoreVersion).not.toHaveBeenCalled();
  } finally {
    project._sharing = null;
    unmount();
  }
});

// Versions that can't be read leave the menu's other ways out: All versions… says what went wrong.
test('versions that can\'t be read leave the project\'s menu with All versions…', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { rows, unmount } = await projectMenu({ kept: null });
  try {
    expect(rows()).toEqual(['All versions…']);
  } finally {
    unmount();
  }
});

test('with no versions yet the project\'s menu has All versions… only', async () => {
  const { rows, unmount } = await projectMenu({ kept: [] });
  try {
    expect(rows()).toEqual(['All versions…']);
  } finally {
    unmount();
  }
});

test('before a drawing the project\'s section says New project, with no menu and no buttons', async () => {
  const { pinia } = await mounted();
  const host = document.body.appendChild(document.createElement('div'));
  const menu = createApp(ProjectMenu).use(pinia).use(i18n);
  menu.mount(host);
  try {
    expect(host.textContent).toBe('New project');
    expect(host.querySelectorAll('button')).toHaveLength(0);
  } finally {
    menu.unmount();
    host.remove();
  }
});

test('versions that can\'t be read say so, not that there are none', async () => {
  const flush = async () => { vi.mocked(listVersions).mockRejectedValueOnce(new Error('no database')); };
  const { unmount } = await versionsDialog({ flush });
  try {
    expect(document.querySelector('[role=alert]').textContent).toBe('Could not load saved versions.');
    expect(document.querySelector('.modal-dialog').textContent).not.toContain('No versions yet');
  } finally {
    unmount();
  }
});

test('a flush answers whether what\'s open is written', async () => {
  const { project } = await opened();
  expect(await autosave.flush()).toBe(true);
  vi.mocked(writeLatest).mockRejectedValue(new Error('no'));
  await project.setBlankCanvas({ withLayer: true });
  expect(await autosave.flush()).toBe(false);
});

test('autosave brings shapes back, and drawing a shape counts as an edit', async () => {
  const { rectShape } = await import('@/document/shapes.js');
  const { project } = await opened();
  const key = project.addShape(rectShape(2, 2, 12, 10, { fill: '#ff0000' }));
  await pass(SAVE_AFTER_MS);
  expect(writeLatest).toHaveBeenCalledTimes(1);
  const { record } = await readLatest(project.documentId);
  expect(record.dirty).toBe(true);
  expect([...(await readProject(new Blob([record.rest]))).shapes.keys()]).toEqual([key]);
  await settle(project);
  const cells = project.cells.map((c) => c.char + c.fg.hex + c.bg.hex);
  await leave();

  const back = await mounted();
  await settle(back.project);
  expect([...back.project.shapes.keys()]).toEqual([key]);
  expect(back.project.cells.map((c) => c.char + c.fg.hex + c.bg.hex)).toEqual(cells);
});

test('a layer renamed or hidden is written, and restores with its name and eye', async () => {
  const { project } = await opened();
  project.renameLayer('edit', 'Logo');
  project.setLayerHidden('base', true);
  await pass(SAVE_AFTER_MS);
  expect(writeLatest).toHaveBeenCalledTimes(1);
  const { record, imageBuffer } = await readLatest(project.documentId);
  project.clearImage();

  await project.restoreDocument({ record, imageBuffer }, { documentId: record.documentId ?? 'restored' });
  expect(project.layerById('edit').name).toBe('Logo');
  expect(project.layerById('base').hidden).toBe(true);
  expect(project.hasVectorLayer).toBe(false);
});

test('picking another layer schedules no write; going to another frame still does', async () => {
  const { project } = await opened();
  const l1 = project.addLayer('cells', 'edit');
  edit(project);
  await pass(SAVE_AFTER_MS);
  started.mockClear();
  project.useLayer(l1);
  project.useLayer('edit');
  await pass(SAVE_AT_LEAST_EVERY_MS);
  expect(started).not.toHaveBeenCalled();
  project.addFrame('blank');
  await pass(SAVE_AFTER_MS);
  started.mockClear();
  project.showFrame(0);
  await pass(SAVE_AFTER_MS);
  expect(started).toHaveBeenCalledTimes(1);
  expect((await readLatest(project.documentId)).record.rest).toBeTruthy();
});

test('a stack of four layers survives a restore', async () => {
  const { project } = await opened();
  edit(project);
  const l1 = project.addLayer('cells', 'edit');
  project.addLayer('vector', 'base');
  project.renameLayer(l1, 'Logo');
  project.setLayerHidden('base', true);
  project.useLayer(l1);
  edit(project, 4);
  project.paintEditPixels([{ x: 1, y: 2, r: 255, g: 0, b: 0, alpha: 1 }]);
  project.commitEdit();
  project.render();
  await settle(project);
  await pass(SAVE_AFTER_MS);
  const layers = project.layers, ids = layers.map((l) => l.id);
  expect(ids).toEqual(['base', 'vector', 'edit', l1]);
  const cellsOf = () => Object.fromEntries(ids.map((id) => [id, [...project.cellsOf(id)]]));
  const before = { cells: JSON.stringify(project.cells), layerCells: cellsOf(), paint: project.paintOf(l1).colorAt(1, 2) };
  const { record, imageBuffer } = await readLatest(project.documentId);
  project.clearImage();

  await project.restoreDocument({ record, imageBuffer }, { documentId: 'restored' });
  project.useLayer(l1); // the one in use when it was written: what the view shows is its (until every layer is drawn)
  project.render();
  await settle(project);
  expect(project.layers).toEqual(layers);
  expect({ cells: JSON.stringify(project.cells), layerCells: cellsOf(), paint: project.paintOf(l1).colorAt(1, 2) }).toEqual(before);
});

test('a restored document with shapes and no layers key has its vector layer', async () => {
  const { rectShape } = await import('@/document/shapes.js');
  const { project } = await opened();
  project.addShape(rectShape(2, 2, 12, 10, { fill: '#ff0000' }));
  project.layers = project.layers.filter((l) => l.id !== 'vector'); // as a file from before layers has it
  await pass(SAVE_AFTER_MS);
  const { record, imageBuffer } = await readLatest(project.documentId);
  project.clearImage();
  expect(project.hasVectorLayer).toBe(false);

  await project.restoreDocument({ record, imageBuffer }, { documentId: 'restored' });
  expect(project.layers.map((l) => l.id)).toEqual(['base', 'vector', 'edit']);
});

// A file opened, kept as it opened ("As opened") once it changes: Versions can always take it back there.
const textFile = () => new File(['HELLO'], 'hello.txt');
const openedVersions = async (id) => (await listVersions(id)).filter((v) => v.reason === 'opened');

// Opens the text file onto the edit layer; its cells as opened, as charsOf gives them.
async function openText(project) {
  await project.openArtFile(textFile(), { layer: 'edit' });
  return [...project.editCells].map(([key, cell]) => `${key}:${cell.char}`);
}

test.each([
  ['an edit a while after it opens', SAVE_AFTER_MS * 3],
  ['an edit within the first second', 0],
])('a file opened keeps its state as opened as a version once it changes: %s', async (_, wait) => {
  const { project } = await mounted();
  const cells = await openText(project);
  const id = project.documentId;
  await vi.advanceTimersByTimeAsync(wait);
  edit(project);
  await pass(SAVE_AFTER_MS);
  await autosave.flush();

  const [kept, ...more] = await openedVersions(id);
  expect(more).toEqual([]);
  expect(await charsOf(await readVersion(kept.id))).toEqual(cells);
  expect(await writtenChars(id)).not.toEqual(cells);
  // The first timed version comes when it always did: the first change has its own.
  expect((await listVersions(id)).map((v) => v.reason)).toEqual(['timed', 'opened']);

  await autosave.restoreVersion(kept.id);
  expect([...project.editCells].map(([key, cell]) => `${key}:${cell.char}`)).toEqual(cells);
});

test.each([
  ['a picture', (project) => loadImage(project, GRADIENT)],
  ['a project file', async (project) => {
    await project.setBlankCanvas({ withLayer: true });
    const blob = await writeProject({ ...await project.projectParts(), imageBuffer: project.imageBuffer });
    await autosave.flush();
    started.mockClear();
    await project.loadProject(new File([blob], 'mine.phosphor'));
  }],
  ['an art file to draw on top of', (project) => project.openArtFile(textFile())],
  ['an SVG', (project) => project.openSvgFile(new File(['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="5" height="5" fill="red"/></svg>'], 'box.svg'))],
])('%s opened is kept As opened at its first change', async (_, open) => {
  const { project } = await mounted();
  await open(project);
  const id = project.documentId;
  expect(started).toHaveBeenCalledTimes(1); // written as it opened, at once
  await autosave.flush();
  const { record } = await readLatest(id);
  expect(record.asOpened).toBe(true);
  edit(project, 3);
  await pass(SAVE_AFTER_MS);
  const [kept] = await openedVersions(id);
  expect((await readVersion(kept.id)).record.rest).toEqual(record.rest);
});

test('the record keeps the extension the drawing came with, then the one it last went out as, and a refresh brings it back', async () => {
  const { project } = await mounted();
  await project.openArtFile(textFile());
  const id = project.documentId;
  await autosave.flush();
  const { editedAt } = (await readLatest(id)).record;
  expect((await readLatest(id)).record).toMatchObject({ filename: 'hello', fileExt: 'txt' });
  await vi.advanceTimersByTimeAsync(1000);
  await project.exportFile('ans');
  await pass(SAVE_AFTER_MS);
  expect((await readLatest(id)).record).toMatchObject({ fileExt: 'ans', editedAt, asOpened: true }); // written, but no change
  await project.saveProject();
  await pass(SAVE_AFTER_MS);
  expect((await readLatest(id)).record.fileExt).toBe('pho');
  await leave();

  const back = await mounted();
  expect(back.project.documentId).toBe(id);
  expect(back.project.fileExt).toBe('pho');
});

// Its row in Pick up where you left off then reads as the project, not as one of the exports opened beside it.
test('an export of a drawing saved as a project keeps the project\'s name and extension', async () => {
  const { project } = await mounted();
  const { release } = await holdWrites();
  await project.openArtFile(textFile());
  await project.saveProject('hello-fixed');
  await project.exportFile('ans', { filename: 'hello-fixed-20261118-221300' });
  await project.exportAnimation('cast', { filename: 'hello-fixed-20261118-221301' });
  expect({ filename: project.filename, fileExt: project.fileExt }).toEqual({ filename: 'hello-fixed', fileExt: 'pho' });
  realTimeout(release, 100); // the opening write still under way after the Save's write comes due, however the timers move
  await pass(SAVE_AFTER_MS);
  expect((await readLatest(project.documentId)).record).toMatchObject({ filename: 'hello-fixed', fileExt: 'pho' });
});

// Records written before .pho name the project's extension phosphor: it's a project all the same.
test('a project restored from a record that says phosphor keeps its name through an export', async () => {
  const { project } = await mounted();
  await project.openArtFile(textFile());
  const rest = await (await writeProject({ ...(await project.projectParts()), imageBuffer: new ArrayBuffer(0) })).arrayBuffer();
  const record = { rest, filename: 'older', fileExt: 'phosphor', savedToFile: true, dirty: false };
  await project.restoreDocument({ record, imageBuffer: project.imageBuffer }, { documentId: project.documentId });
  await project.exportFile('ans', { filename: 'older-20261122-215500' });
  expect({ filename: project.filename, fileExt: project.fileExt }).toEqual({ filename: 'older', fileExt: 'phosphor' });
});

test('a blank canvas has no As opened: there is nothing to go back to', async () => {
  const { project } = await mounted();
  await project.setBlankCanvas({ withLayer: true });
  await pass(SAVE_AFTER_MS);
  edit(project);
  await pass(SAVE_AFTER_MS);
  expect(await listVersions(project.documentId)).toHaveLength(1);
  expect(await openedVersions(project.documentId)).toEqual([]);
});

// A document's first write is at once, as a file's is (above), so a change in its first second is a write of its own:
// the first change of a blank canvas has its version, and a reload's first change counts toward one.
test('a change within a blank canvas\'s first second has a version of its own', async () => {
  const { project } = await mounted();
  await project.setBlankCanvas({ withLayer: true });
  await vi.advanceTimersByTimeAsync(100);
  edit(project);
  await pass(SAVE_AFTER_MS);
  await autosave.flush(); // the edit's write, queued behind the opening write
  const [version, ...more] = await listVersions(project.documentId);
  expect(more).toEqual([]);
  expect(await charsOf(await readVersion(version.id))).toEqual(['0,0:a']);
});

test('a change within a reload\'s first second has its version when one is due', async () => {
  const { project } = await mounted();
  await project.setBlankCanvas({ withLayer: true });
  const id = project.documentId;
  await pass(SAVE_AFTER_MS);
  edit(project);
  await pass(SAVE_AFTER_MS);
  await vi.advanceTimersByTimeAsync(VERSION_EVERY_MS);
  await leave();

  const back = await mounted();
  await vi.advanceTimersByTimeAsync(100);
  edit(back.project, 1);
  await pass(SAVE_AFTER_MS);
  await autosave.flush(); // the edit's write, queued behind the restore's own, which began while mounted waited
  const [newest, ...more] = await listVersions(id);
  expect(more).toHaveLength(1);
  expect(await charsOf(await readVersion(newest.id))).toEqual(['0,0:a', '1,0:a']);
});

test('a file opened and reloaded before any change still keeps As opened at its first change, even one right after the reload', async () => {
  const { project } = await mounted();
  const cells = await openText(project);
  const id = project.documentId;
  await pass(SAVE_AFTER_MS);
  await leave();

  const back = await mounted();
  expect(back.project.documentId).toBe(id);
  edit(back.project); // before the restore's own write
  await pass(SAVE_AFTER_MS);
  await autosave.flush();
  const [kept, ...more] = await openedVersions(id);
  expect(more).toEqual([]);
  expect(await charsOf(await readVersion(kept.id))).toEqual(cells);
});

test('a reload after the first change, and later changes, keep no second As opened', async () => {
  const { project } = await mounted();
  await openText(project);
  const id = project.documentId;
  edit(project);
  await pass(SAVE_AFTER_MS);
  await leave();

  const back = await mounted();
  await autosave.flush(); // the restore's own write, begun while mounted waited (vi.waitUntil moves the timers), done first
  for (const col of [1, 2]) {
    await vi.advanceTimersByTimeAsync(VERSION_EVERY_MS);
    edit(back.project, col);
    await pass(SAVE_AFTER_MS);
  }
  expect((await listVersions(id)).map((v) => v.reason)).toEqual(['timed', 'timed', 'timed', 'opened']);
});

test('an older record, written before the As opened mark, never gets one', async () => {
  const { project } = await mounted();
  await openText(project);
  const id = project.documentId;
  await pass(SAVE_AFTER_MS);
  await leave();
  await overwriteRecord(id, { asOpened: undefined });

  const back = await mounted();
  await autosave.flush(); // the restore's own write, begun while mounted waited (vi.waitUntil moves the timers), done first
  edit(back.project);
  await pass(SAVE_AFTER_MS);
  expect(await listVersions(id)).toHaveLength(1);
  expect(await openedVersions(id)).toEqual([]);
});

test('a save from inside an art layer, with nothing changed, is no edit to autosave', async () => {
  const { project } = await mounted();
  await project.openArtFile(textFile());
  const key = project.addShape(makeArt({ m: [1, 0, 0, 1, 0, 0], art: { cols: 1, rows: 1, cells: [[0, 'A', null, '#ff0000']] } }));
  await settle(project);
  await autosave.flush();
  project.asOpened = true; // as a file with an art layer opens
  expect(project.enterArt(key)).toBe(true);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  await project.saveProject();
  expect(project.artInside).toBe(key);
  expect(project.asOpened).toBe(true);
});
