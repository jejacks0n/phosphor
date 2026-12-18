// Writes the document to the browser as you work (document/autosaveStore.js), going by the rules in
// document/autosaveRules.js, and brings it back: a refresh restores the tab's document, a new tab offers
// recent ones. A safety net: saving to a file is unchanged.
import { ref, toRaw, watch, onBeforeUnmount } from 'vue';
import { useEventListener } from '@vueuse/core';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { settingsJson } from '@/store/project/shared';
import { writeProject } from '@/document/projectIO';
import { writeLatest, addVersion, listVersions, evict, readLatest, readVersion, listDocuments } from '@/document/autosaveStore';
import { SAVE_AFTER_MS, SAVE_AT_LEAST_EVERY_MS, READY_WAIT_MS, versionDue } from '@/document/autosaveRules';
import { toast } from '@/composables/useToast';
import { t } from '@/i18n/index.js';

export const autosaveFailingWords = () => t('autosave.failing');
const KEPT_DOCUMENT = 'phosphor-autosave-document'; // in sessionStorage: this tab's document
const LOCK_PREFIX = 'phosphor-autosave:'; // a Web Lock per open document: the tab holding it has it open
const RELOAD_WAIT_MS = 500; // a reload can get here before the old page has let go of the lock

export const keepDocument = (id) => {
  try {
    if (id) sessionStorage.setItem(KEPT_DOCUMENT, id);
    else sessionStorage.removeItem(KEPT_DOCUMENT);
  } catch { /* no storage: a refresh comes back to the zero state */ }
};
const keptDocument = () => {
  try {
    return sessionStorage.getItem(KEPT_DOCUMENT);
  } catch {
    return null;
  }
};

// Takes a document's lock; answers with the function that lets it go, or null if another tab has it (or
// still does when the options' signal gives up). Without Web Locks, every lock is available.
const takeLock = (id, options) => new Promise((resolve) => {
  if (!navigator.locks) return resolve(() => {});
  navigator.locks.request(LOCK_PREFIX + id, options, (lock) => {
    if (!lock) return resolve(null);
    return new Promise((release) => resolve(release));
  }).catch(() => resolve(null));
});

// The ids of the documents open in any tab, this one's too.
async function openDocuments() {
  const { held = [] } = await navigator.locks?.query() ?? {};
  return held.map((lock) => lock.name).filter((name) => name.startsWith(LOCK_PREFIX)).map((name) => name.slice(LOCK_PREFIX.length));
}

// writes: false (the render service's hidden window) stores nothing: every write, a reload's too, is none.
export function useAutosave({ writes = true } = {}) {
  const project = useProjectStore();
  const workspace = useWorkspaceStore();
  const current = ref(false); // the last write finished and nothing has changed since
  const ready = ref(false); // whether there's anything to restore has been settled
  const recent = ref([]); // what the zero state offers
  let unwritten = false;
  let edited = false; // a real change is among what's unwritten, not only what's saved to a file
  let editedAt = null; // when the document last really changed, for its record
  let quiet = null, deadline = null; // the timers: edits stopped, and edits going on too long
  let running = null, again = false; // the write under way, and that another is due after it
  let openedId = null, lastVersionAt = null; // the document that's had its opening write, and its newest version
  let openedKept = null; // the document whose stored latest state is a file as it opened (project.asOpened)
  let held = null, leftId = null, lockTurn = 0; // the lock this tab has, the id it last let go of, and the latest ask
  let openingRecent = false;
  let persistAsked = false, warned = false;
  let removedWork = false; // the write under way made room by removing other documents

  const clearTimers = () => {
    clearTimeout(quiet);
    clearTimeout(deadline);
    quiet = deadline = null;
  };

  // A document's first write is at once, once it's all there (a timer runs after the swap and whatever the restore does
  // after it), as a file's is (asOpened, below): a change made in its first second is then a write of its own, which
  // counts toward a version, where it would be folded into the opening write, which doesn't.
  function schedule() {
    current.value = false;
    unwritten = true;
    clearTimeout(quiet);
    quiet = setTimeout(write, project.documentId === openedId ? SAVE_AFTER_MS : 0);
    deadline ??= setTimeout(write, SAVE_AT_LEAST_EVERY_MS);
  }

  const keeping = async (id) => new Set([id, ...await openDocuments()]);

  // Removes the least recently edited document that isn't open; whether there was one. Nothing, when
  // this record is larger than the browser would ever hold: removing work wouldn't make it fit.
  async function makeRoom(record, id) {
    const { quota } = await navigator.storage?.estimate?.() ?? {};
    if (record.rest.byteLength + record.imageBuffer.byteLength > quota) return false;
    const total = (await listDocuments()).reduce((sum, { bytes }) => sum + bytes, 0);
    return (await evict(await keeping(id), total - 1)).length > 0;
  }

  // The browser's storage being full costs as little of the other work as it takes.
  async function put(record, id) {
    removedWork = false;
    for (;;) {
      try {
        await writeLatest(record);
        if (removedWork) toast(t('autosave.evictedOldest'));
        removedWork = false;
        return;
      } catch (error) {
        if (error.name !== 'QuotaExceededError' || !await makeRoom(record, id)) throw error;
        removedWork = true;
      }
    }
  }

  async function writeOnce() {
    const id = project.documentId, imageBuffer = toRaw(project.imageBuffer);
    if (!id || !imageBuffer) {
      unwritten = edited = false;
      return;
    }
    // Committing a stroke schedules a write, but taking it back doesn't: look again. A typing run is
    // written as it goes, since committing it here would split its undo step.
    if (project._stroke && !project._stroke.typing) {
      quiet = setTimeout(write, SAVE_AFTER_MS);
      return;
    }
    const doc = project._document;
    const opening = id !== openedId;
    const real = edited, asOpened = project.asOpened; // as of the parts read below
    const now = Date.now();
    unwritten = edited = false;
    if (real) editedAt = now; // a new document's id counts as a change; a restored one's opening write doesn't
    try {
      const record = {
        id, imageBuffer,
        filename: project.filename,
        fileExt: project.fileExt,
        editedAt,
        savedToFile: project.savedToFile,
        fileHandle: project.fileHandle, // the file Save writes over, which IndexedDB can keep (the browser asks again)
        dirty: project.isDirty || !!project._stroke, // an open typing run isn't counted by isDirty yet
        savedSettings: project.savedSettings,
        ledgerN: project.documentNumber(), // with what's read next: the picture stands at this number
        asOpened, // a reload's first change still keeps it
      };
      const parts = await project.projectParts();
      // Empty layers don't come back from a restore, so they'd make the same art read as different.
      if (!parts.settings.hasPaint && !parts.baseBlob) { // the drawing's, kept aside inside an art layer
        parts.paintBlob = null;
        parts.settings = { ...parts.settings, paintScale: null, baseScale: null };
      }
      parts.settings = { ...parts.settings, fileId: project.fileId }; // a restore keeps the drawing's id
      const rest = await writeProject({ ...parts, imageBuffer: new ArrayBuffer(0) });
      record.rest = await rest.arrayBuffer();
      if (project._document !== doc) return; // parts of two documents; the swap scheduled its own write

      if (opening) lastVersionAt = (await listVersions(id))[0]?.savedAt ?? null;
      // The first change of a file as it opened: what's stored is still that, kept As opened before it's written over.
      // lastVersionAt stays, so the change has its timed version as any first change does.
      if (openedKept === id && !asOpened) await addVersion(id, { reason: 'opened', savedAt: now });
      // A host's ledger first, so it's never behind the document: a reload can end this page between the two, and
      // a document behind the ledger catches up from its tail, where one ahead of it would start the undo over.
      await project.keepLedger();
      await put(record, id);
      if (asOpened) openedKept = id;
      else if (openedKept === id) openedKept = null;
      openedId = id;
      if (opening) {
        await evict(await keeping(id));
      } else if (unwritten) {
        // A change landed during this write, whose image and edits may not match (Merge into the image):
        // the version is for the next write, even if what's waiting is only a save.
        edited ||= real && project._document === doc; // not if another document's come back since
      } else if (versionDue({ lastVersionAt, now, changed: real })) {
        await addVersion(id, { reason: 'timed', savedAt: now });
        lastVersionAt = (await listVersions(id))[0]?.savedAt ?? null; // not now: this state may already have had its version
        await evict(await keeping(id));
      }
      current.value = !unwritten;
      if (!persistAsked) {
        persistAsked = true;
        navigator.storage?.persist?.().catch(() => {});
      }
    } catch (error) {
      unwritten = true;
      edited ||= real && !opening && project._document === doc; // opening isn't a change; if it wasn't stored, the next write is the opening again
      console.warn('Autosave failed', error);
      if (removedWork) toast(t('autosave.stillFull'));
      else if (!warned) toast(autosaveFailingWords());
      removedWork = false;
      warned = true;
    }
  }

  // One write at a time; writeOnce never rejects.
  async function drain() {
    do {
      again = false;
      await writeOnce();
    } while (again);
    running = null;
  }

  function write() {
    clearTimers();
    if (!writes) return running;
    if (running) again = true;
    else running = drain();
    return running;
  }

  // Answers whether what's open is written.
  const flush = async () => {
    await (unwritten ? write() : running);
    return current.value;
  };

  // Waits out the write under way, and any due behind it, without starting one as flush does.
  const settled = () => running;

  let swaps = project._frameSwaps, frame = project.frame;
  const CELLS = 2; // editCells' place below
  watch([
    () => project.documentId,
    () => project.editVersion,
    () => project.editCells, // a typing run changes these long before its commit changes editVersion
    () => project.shapes, // and a Pen's shape these
    () => JSON.stringify(project.layers), // a layer's name, eye, or a layer added
    () => settingsJson(project),
    () => project.filename,
    () => project.imageBuffer, // merging into the image swaps it
  ], (values, before) => {
    if (project._frameSwaps === swaps) { // going to another frame or layer replaces editCells, and is no edit
      edited = true;
      project.asOpened = false;
    } else {
      swaps = project._frameSwaps;
      const picked = project.frame === frame && values.every((value, i) => i === CELLS || value === before[i]);
      frame = project.frame;
      if (picked) return; // a layer picked: nothing of the record changed
    }
    schedule(); // a frame change: the frame's kept
  }, { flush: 'sync' }); // sync: beforeunload commits a typing run and reads current straight after

  // A save to a file isn't a change to the art, but the record has to say it happened, and which file (and an export,
  // the extension it went out as). Opening a document marks it saved too, in the same tick, so that's still the one
  // opening write.
  watch([
    () => project.fileExt,
    () => project.savedToFile,
    () => project.fileHandle,
    () => project.savedEditVersion,
    () => project.savedSettings,
  ], schedule, { flush: 'sync' });

  // A file that's just opened is written at once, before anything can change it, so what's stored is the file as it
  // opened. (ponytail: a write of the last document still running waits this one; a change made meanwhile is in it, and
  // there's no As opened then.) A reload's file is stored as it opened already.
  watch(() => project.asOpened, (now) => {
    if (now && openedKept !== project.documentId) write();
  }, { flush: 'sync' });

  // Lets go of the lock this tab has and, with an id, takes that one in its place; whether it got it.
  async function holdLock(id, options = { ifAvailable: true }) {
    const turn = ++lockTurn;
    if (held) {
      held.release();
      leftId = held.id;
      held = null;
    }
    if (!id) return false;
    const release = await takeLock(id, options);
    if (turn !== lockTurn) { // the document changed while it waited
      release?.();
      return false;
    }
    if (release) held = { id, release };
    else if (id === leftId) leftId = null; // not just let go of any more: another tab has it
    return !!release;
  }

  async function loadRecent() {
    try {
      const [documents, open] = await Promise.all([listDocuments(), openDocuments()]);
      // Letting go of a lock takes a moment to show: the one just let go of isn't open elsewhere.
      recent.value = documents.map((row) => ({ ...row, openElsewhere: row.id !== leftId && open.includes(row.id) }));
    } catch (error) {
      console.warn('Autosave could not list documents', error);
    }
  }

  async function restore(saved, documentId, options = {}) {
    project._documentN = saved.record.ledgerN ?? null;
    await project.restoreDocument(saved, { documentId, ...options });
    project._ledger.n = saved.record.ledgerN ?? project._ledger.n; // numbers go on from what's written with it
    // Its watchers have fired by now. None of that was a change.
    edited = false;
    editedAt = saved.record.editedAt;
    // A file as it opened, unchanged: still to keep at its first change. A copy's isn't stored yet: it's written at once.
    openedKept = saved.record.asOpened ? documentId ?? null : null;
    project.asOpened = !!saved.record.asOpened;
  }

  // Brings back one of this document's versions, as a change like any other: unsaved, with the next
  // write moving editedAt and counting toward a version. What was open is kept as a version first, so
  // picking one can't lose it. Throws, for the dialog to say so; the document is left as it was.
  async function restoreVersion(versionId) {
    project.commitPending();
    await flush();
    const id = project.documentId;
    if (!id) throw new Error('No document to restore into');
    // The version kept below is a copy of the stored latest state: if writing is failing, it isn't what's open.
    if (!current.value) throw new Error('The document is not written, so what is open could not be kept');
    // Before addVersion, which may drop the oldest version, the one being asked for.
    const saved = await readVersion(versionId);
    if (!saved) throw new Error(`No version ${versionId}`);
    const kept = await addVersion(id, { reason: 'before-restore', savedAt: Date.now() });
    if (!kept) throw new Error('What is open could not be kept');
    const { fileHandle } = project; // the file stays the one it's saved to, whatever the version's was
    try {
      await project.restoreDocument(saved, { documentId: id });
      project.fileHandle = fileHandle;
    } catch (error) {
      if (project.image) throw error; // nothing was swapped: what's open is as it was
      // Gone wrong partway, which left no document. Put back what was open.
      try {
        await project.restoreDocument(await readVersion(kept), { documentId: id });
        edited = false; // putting it back isn't a change
      } catch { /* the zero state, then, with what was open kept as a version */ }
      throw error;
    }
    // It may match no file, whatever the version says.
    project.savedEditVersion = project.editVersion - 1;
  }

  // A held lock is a duplicated tab (a copy from here on, its own document) once the wait is over. A free one is taken
  // first, with no wait: a page busy past the wait as it starts would otherwise hear the wait's end and the lock's answer
  // at once, and could take the end first.
  async function comeBack(id) {
    try {
      const free = await holdLock(id) || await holdLock(id, { signal: AbortSignal.timeout(RELOAD_WAIT_MS) });
      const saved = await readLatest(id);
      if (project.image) return false; // something else is open already
      if (!saved) throw new Error(`No record for ${id}`);
      await restore(saved, free ? id : undefined);
      return true;
    } catch (error) {
      console.warn('Autosave could not restore the document', error);
      if (!project.image) {
        holdLock(null);
        keepDocument(null);
      }
      return false;
    }
  }

  async function start() {
    const id = import.meta.env.VITE_ORCA === '1' ? null : keptDocument();   // Orca's tab is the file Orca opens, never the tab's last drawing
    const restored = id && await comeBack(id);
    if (!restored && !project.image) await loadRecent();
    ready.value = true;
    workspace.documentSettled = workspace.documentAnswered = true;
  }

  async function openRecent(id) {
    if (openingRecent) return; // a second click
    openingRecent = true;
    try {
      if (!await holdLock(id)) throw new Error(`${id} is open in another tab`);
      const saved = await readLatest(id);
      if (project.image) return; // something else opened meanwhile
      if (!saved) throw new Error(`No record for ${id}`);
      workspace.editorTab = 'output'; // chosen first, so the address moves once
      await restore(saved, id, { pickedUp: true });
    } catch (error) {
      console.warn('Autosave could not open the document', error);
      if (project.image) return; // something else opened meanwhile, which is what's wrong with this one
      holdLock(null);
      toast(t('autosave.openFailed'));
      await loadRecent();
    } finally {
      openingRecent = false;
    }
  }

  watch(() => project.documentId, (id) => {
    keepDocument(id);
    if (id !== (held?.id ?? null)) holdLock(id);
    if (!id) loadRecent();
  }, { flush: 'sync' });

  useEventListener(document, 'visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  // A reload or a link away: the page goes once the next one arrives, and hidden comes only then, too late
  // for a write. Begun here, what's waiting is written while the next page loads.
  useEventListener(window, 'beforeunload', () => {
    project.commitPending(); // text typed a moment ago counts
    flush();
  });
  onBeforeUnmount(() => {
    clearTimers();
    holdLock(null);
  });

  start();
  setTimeout(() => { ready.value = workspace.documentSettled = true; }, READY_WAIT_MS); // a late restore still lands, unless something's opened by then

  return { current, flush, settled, ready, recent, openRecent, restoreVersion };
}
