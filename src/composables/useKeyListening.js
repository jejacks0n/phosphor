import { onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { resetKeys } from '@/lib/keyChanges';
import { keyFromEvent, keyLabel, keysFor } from '@/lib/keymap';
import { isMac } from '@/lib/keyLabels';
import { clashesOf, remappableRows, swapKey, trySetKey } from '@/lib/remap';
import { useWorkspaceStore } from '@/store/WorkspaceStore';

// A command's key changed by pressing the new one (Settings > Keyboard, the command list): listen(row, replacing) waits
// for a key, which replaces replacing (null: one more). The key pressed while it listens is caught before anything else
// hears it (no command runs, a dialog doesn't shut on Escape, which stops listening, as does a press anywhere but the
// listening chip, `.chip.listening`); a key refused says why, and one other commands have asks whether to swap, as does a
// Reset that would give back a key another command has now (note). The changes are this platform's (keyChanges.js).
export function useKeyListening(project) {
  const { t, locale } = useI18n();
  const workspace = useWorkspaceStore();
  const listening = ref(null); // { id, replacing }: the row listening, and the key it replaces (null: an Add)
  const note = ref(null);      // { id, key, refused } or { id, key, clashes, replacing, reset }: under the row it's about

  const words = (row) => (row.title ?? row.label)();
  const byId = (id) => remappableRows(project).find((row) => row.id === id);

  function listen(row, replacing = null) {
    note.value = null;
    listening.value = { id: row.id, replacing };
  }
  const stop = () => { listening.value = null; };

  // A row's own keys back, unless one is another command's now: then asked, as a key pressed would be.
  const ownKeys = (row) => keysFor(row.keys ?? [], { mac: isMac });
  function reset(row) {
    note.value = null;
    const taken = ownKeys(row).filter((key) => clashesOf(row, key, { project }).length);
    if (!taken.length) return resetKeys(row.id);
    note.value = { id: row.id, key: taken[0], clashes: [...new Set(taken.flatMap((key) => clashesOf(row, key, { project })))], reset: true };
  }

  function take(key) {
    const { id, replacing } = listening.value, row = byId(id);
    stop();
    const result = trySetKey(row, key, { replacing, project });
    if (result.refused) note.value = { id, key, refused: result.refused };
    else if (result.clashes) note.value = { id, key, clashes: result.clashes, replacing };
  }
  function onKey(event) {
    if (!listening.value) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === 'Escape') return stop();
    const key = keyFromEvent(event);
    if (key) take(key); // else a lone modifier: wait for the rest
  }
  // The desktop menu took the key before the page heard it (useDesktopMenu hands it here).
  const onMenuKey = (event) => { if (listening.value) take(event.detail); };
  const onPointer = (event) => { if (!event.target.closest?.('.chip.listening')) stop(); };

  const swap = () => {
    const { id, key, clashes, replacing, reset: resetting } = note.value, row = byId(id);
    note.value = null;
    if (!resetting) return swapKey(row, key, clashes, { replacing });
    for (const own of ownKeys(row)) swapKey(row, own, clashesOf(row, own, { project }));
    resetKeys(id);
  };

  // While a row listens the page hears no key, and the desktop menu runs no command (useDesktopMenu) until a moment after,
  // since its accelerator may arrive after the key that ended the listening.
  const LISTEN_EVENTS = [['keydown', onKey], ['pointerdown', onPointer], ['phosphor:menu-key', onMenuKey]];
  let quiet = null;
  watch(listening, (now) => {
    clearTimeout(quiet);
    if (now) workspace.listeningForKey = true;
    else quiet = setTimeout(() => { workspace.listeningForKey = false; }, 250); // ponytail: a guess at the menu's lag
    for (const [name, handler] of LISTEN_EVENTS) window[now ? 'addEventListener' : 'removeEventListener'](name, handler, true);
  });
  onBeforeUnmount(() => {
    clearTimeout(quiet);
    for (const [name, handler] of LISTEN_EVENTS) window.removeEventListener(name, handler, true);
    workspace.listeningForKey = false;
  });

  // What the note says: the commands a key clashes with, and why a key was refused.
  const names = (rows) => new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(rows.map(words));
  const refusedWords = ({ key, refused }) => t(refused.path === 'preferences.keys.refused.needsChord' && isMac ? `${refused.path}Mac` : refused.path, { key: keyLabel(key) });
  const isListening = (row, replacing) => listening.value?.id === row.id && listening.value.replacing === replacing;

  return { listening, note, listen, stop, reset, swap, names, refusedWords, isListening };
}
