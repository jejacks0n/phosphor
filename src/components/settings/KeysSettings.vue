<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { GROUPS, shownKeys } from '@/lib/commands';
import { isChanged, keysOf, resetKeys, setKeys } from '@/lib/keyChanges';
import { keyFromEvent, keyLabel, keysFor } from '@/lib/keymap';
import { isMac } from '@/lib/keyLabels';
import { clashesOf, lockedRows, remappableRows, swapKey, trySetKey } from '@/lib/remap';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';

// Settings > Keyboard: every command's keys by the ? list's groups, each a chip. A chip clicked listens for the key that
// replaces it, + Add for one more, × takes one away, Reset gives a changed row its own keys back. The key pressed while
// one listens is caught before anything else hears it (no command runs, the dialog doesn't shut on Escape, which stops
// listening, as does a click anywhere but the listening chip); a key refused says why, and one other commands have asks
// whether to swap, as does a Reset that would give back a key another command has now. Locked rows (keys that stay where
// they're handled) are shown, never changed. The changes are this platform's (keyChanges.js).
const { t, locale } = useI18n();
const project = useProjectStore();
const workspace = useWorkspaceStore();

const query = ref('');
const listening = ref(null); // { id, replacing }: the row listening, and the key it replaces (null: an Add)
const note = ref(null);      // { id, key, refused } or { id, key, clashes, replacing, reset }: under the row it's about

const words = (row) => (row.title ?? row.label)();
const labels = (row) => keysOf(row).map((key) => keyLabel(key));

const groups = computed(() => {
  const rows = remappableRows(project), locked = lockedRows();
  const found = (row, keys) => {
    const q = query.value.trim().toLowerCase();
    return !q || words(row).toLowerCase().includes(q) || keys.some((key) => key.toLowerCase().includes(q));
  };
  return GROUPS.map((group) => ({
    group,
    rows: rows.filter((row) => row.group === group && found(row, labels(row))),
    locked: locked.filter((row) => row.group === group && found(row, shownKeys(row))),
  })).filter(({ rows: shown, locked: kept }) => shown.length || kept.length);
});

const byId = (id) => remappableRows(project).find((row) => row.id === id);

function listen(row, replacing = null) {
  note.value = null;
  listening.value = { id: row.id, replacing };
}
const stop = () => { listening.value = null; };
const remove = (row, key) => {
  note.value = null;
  setKeys(row, keysOf(row).filter((each) => each !== key));
};
const resetAll = () => { stop(); note.value = null; resetKeys(); };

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
const names = (rows) => new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(rows.map(words));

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

const refusedWords = ({ key, refused }) => t(refused.path === 'preferences.keys.refused.needsChord' && isMac ? `${refused.path}Mac` : refused.path, { key: keyLabel(key) });
</script>

<template>
  <div class="keys-settings">
    <p class="intro">{{ t('preferences.keys.intro') }}</p>
    <div class="search">
      <input v-model="query" type="search" :placeholder="t('preferences.keys.search')" :aria-label="t('preferences.keys.search')">
      <button type="button" @click="resetAll">{{ t('preferences.keys.resetAll') }}</button>
    </div>
    <section v-for="{ group, rows, locked } in groups" :key="group">
      <h4>{{ t(`shortcuts.groups.${group}`) }}</h4>
      <template v-for="row in rows" :key="row.id">
        <div class="key-row" :class="{ changed: isChanged(row.id) }">
          <span class="words">{{ words(row) }}</span>
          <span class="keys">
            <span v-for="key in keysOf(row)" :key="key" class="chip" :class="{ listening: listening?.id === row.id && listening.replacing === key }">
              <template v-if="listening?.id === row.id && listening.replacing === key">
                <button type="button" class="key" @click="stop">{{ t('preferences.keys.press') }}</button>
              </template>
              <template v-else>
                <button type="button" class="key" :title="t('preferences.keys.change')" @click="listen(row, key)">{{ keyLabel(key) }}</button>
                <button type="button" class="remove" :aria-label="t('preferences.keys.remove', { key: keyLabel(key) })" @click="stop(); remove(row, key)">×</button>
              </template>
            </span>
            <span v-if="listening?.id === row.id && !listening.replacing" class="chip listening"><button type="button" class="key" @click="stop">{{ t('preferences.keys.press') }}</button></span>
            <button v-else type="button" class="add" @click="listen(row)">{{ t('preferences.keys.add') }}</button>
            <button v-if="isChanged(row.id)" type="button" class="reset link" @click="stop(); reset(row)">{{ t('preferences.keys.reset') }}</button>
          </span>
        </div>
        <div v-if="note?.id === row.id" class="key-note" :class="{ clash: note.clashes }" role="alert">
          <i18n-t v-if="note.clashes" keypath="preferences.keys.clash" tag="span">
            <template #key><b>{{ keyLabel(note.key) }}</b></template>
            <template #command><b>{{ names(note.clashes) }}</b></template>
          </i18n-t>
          <span v-else>{{ refusedWords(note) }}</span>
          <span class="note-actions">
            <template v-if="note.clashes">
              <button type="button" class="primary" @click="swap">{{ t('preferences.keys.swap') }}</button>
              <button type="button" @click="note = null">{{ t('common.cancel') }}</button>
            </template>
            <button v-else type="button" @click="note = null">{{ t('preferences.keys.ok') }}</button>
          </span>
        </div>
      </template>
      <div v-for="row in locked" :key="row.id" class="key-row locked">
        <span class="words">{{ row.label() }}</span>
        <span class="keys">
          <span v-for="key in shownKeys(row)" :key="key" class="chip"><span class="key">{{ key }}</span></span>
          <svg class="lock" viewBox="0 0 16 16" role="img" :aria-label="t('preferences.keys.locked')"><title>{{ t('preferences.keys.locked') }}</title><path d="M5 7V5a3 3 0 0 1 6 0v2h1v7H4V7zm1.5 0h3V5a1.5 1.5 0 0 0-3 0z"/></svg>
        </span>
      </div>
    </section>
  </div>
</template>

<style scoped>
p.intro {
  margin: 0 0 12px;
  color: var(--text-muted);
}
div.search {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}
div.search input {
  flex: 1;
}
div.search button {
  width: auto;
  padding: 6px 12px;
}
h4 {
  margin: 16px 0 4px;
  font-size: var(--ui-11, 11px);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--accent);
}
div.key-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 36px;
  padding: 2px 10px;
  border-radius: 6px;
}
div.key-row:hover,
div.key-row:focus-within {
  background: var(--surface-1);
}
span.keys {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 6px;
}
span.chip {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface-1);
}
div.key-row.changed span.chip:not(.listening) {
  border-color: var(--accent);
}
span.chip.listening {
  border-style: dashed;
  border-color: var(--accent);
  color: var(--accent);
}
span.chip button,
span.chip span.key,
button.add {
  width: auto;
  padding: 2px 8px;
  border: 0;
  background: none;
  font-size: var(--ui-12, 12px);
  color: inherit;
}
span.chip button.remove {
  padding: 2px 6px 2px 0;
  color: var(--text-muted);
}
button.add {
  border: 1px dashed var(--border);
  border-radius: 4px;
  color: var(--text-muted);
}
button.reset {
  width: auto;
  font-size: var(--ui-12, 12px);
}
div.key-row.locked svg.lock {
  width: 12px;
  height: 12px;
  fill: currentColor;
  color: var(--text-muted);
}
div.key-note {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 4px 0;
  padding: 8px 12px;
  border: 1px solid var(--danger, #e5484d);
  border-radius: 6px;
}
div.key-note.clash {
  border-color: var(--warning, #f5a524);
}
span.note-actions {
  display: flex;
  gap: 8px;
}
span.note-actions button {
  width: auto;
  padding: 4px 12px;
}
</style>
