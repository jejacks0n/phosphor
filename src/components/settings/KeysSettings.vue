<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import KeyNote from '@/components/KeyNote.vue';
import { useKeyListening } from '@/composables/useKeyListening';
import { GROUPS, shownKeys } from '@/lib/commands';
import { isChanged, keysOf, resetKeys, setKeys } from '@/lib/keyChanges';
import { keyLabel } from '@/lib/keymap';
import { isMac } from '@/lib/keyLabels';
import { lockedRows, remappableRows } from '@/lib/remap';
import { useProjectStore } from '@/store/ProjectStore';

// Settings > Keyboard: every command's keys by the command table's groups, each a chip. A chip clicked listens for the key
// that replaces it (useKeyListening), + Add for one more, × takes one away, Reset gives a changed row its own keys back.
// Locked rows (keys that stay where they're handled) are shown, never changed.
const { t } = useI18n();
const project = useProjectStore();
const { note, listen, stop, reset, swap, names, refusedWords, isListening } = useKeyListening(project);

const query = ref('');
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

const remove = (row, key) => {
  note.value = null;
  setKeys(row, keysOf(row).filter((each) => each !== key));
};
const resetAll = () => { stop(); note.value = null; resetKeys(); };
</script>

<template>
  <div class="keys-settings" data-help="key-remapping">
    <p class="intro">{{ t('preferences.keys.intro') }}</p>
    <p v-if="isMac" class="intro">{{ t('shortcuts.macFnNote') }}</p>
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
            <span v-for="key in keysOf(row)" :key="key" class="chip" :class="{ listening: isListening(row, key) }">
              <template v-if="isListening(row, key)">
                <button type="button" class="key" @click="stop">{{ t('preferences.keys.press') }}</button>
              </template>
              <template v-else>
                <button type="button" class="key" :title="t('preferences.keys.change')" @click="listen(row, key)">{{ keyLabel(key) }}</button>
                <button type="button" class="remove" :aria-label="t('preferences.keys.remove', { key: keyLabel(key) })" @click="stop(); remove(row, key)">×</button>
              </template>
            </span>
            <span v-if="isListening(row, null)" class="chip listening"><button type="button" class="key" @click="stop">{{ t('preferences.keys.press') }}</button></span>
            <button v-else type="button" class="add" @click="listen(row)">{{ t('preferences.keys.add') }}</button>
            <button v-if="isChanged(row.id)" type="button" class="reset link" @click="stop(); reset(row)">{{ t('preferences.keys.reset') }}</button>
          </span>
        </div>
        <KeyNote v-if="note?.id === row.id" :note="note" :names="names" :refused-words="refusedWords" @swap="swap" @dismiss="note = null"/>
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
</style>
