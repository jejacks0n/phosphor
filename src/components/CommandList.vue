<script setup>
import { computed, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import KeyNote from '@/components/KeyNote.vue';
import ModalDialog from '@/components/ModalDialog.vue';
import { useKeyListening } from '@/composables/useKeyListening';
import { GROUPS, commandById, commandContext, listedCommands, reasonWords, shownKeys } from '@/lib/commands';
import { keyLabel, matches } from '@/lib/keymap';
import { keysOf } from '@/lib/keyChanges';
import { remappableRows } from '@/lib/remap';
import { searchCommands } from '@/lib/commandSearch';
import { recentCommands } from '@/lib/recentCommands';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { vMore } from '@/lib/vMore';

// The command list, opened with Cmd+K (Ctrl+K off a Mac) or the desktop's Help menu: one field, and under it every
// command the table can run here (src/lib/commands.js), found by its words' letters in order (commandSearch.js). Each
// row is its words and its key, when it has one; one that can't run now is grayed with why, and found after the ones that
// can. The first that can run is picked, ↑ ↓ move the row picked while focus stays in the field, Enter runs it, Escape
// closes. With nothing typed: the commands last run from it,
// then all of them by group. It closes with the id chosen (or none), and App.vue runs it once the list has gone
// (chooseCommand); focus goes back where it was as it goes. A row whose key can change (as in Settings > Keyboard) changes
// it here too: Mod+Enter on the picked row, or a click on its key,
// listens for the new one (useKeyListening), which replaces its first; a key refused or taken says so under the row, and
// Enter there swaps or dismisses it, Escape dismisses it, as does picking another row. The hint under the list says so
// while the picked row can; on a touch screen, with no keys to press, a tap on a key runs its row as before.
const emit = defineEmits(['close']);
const { t } = useI18n();
const project = useProjectStore(), workspace = useWorkspaceStore();

const from = document.activeElement;
onUnmounted(() => { if (from?.isConnected) from.focus({ preventScroll: true }); });

const ctx = commandContext(project, workspace);
const changeable = new Set(remappableRows(project).map((c) => c.id));
const rows = listedCommands(ctx).filter((c) => c.id !== 'ui.commandList').map((c) => {
  const reason = c.available?.(ctx) ?? true;
  return { id: c.id, command: c, group: c.group, words: (c.title ?? c.label)(), changeable: changeable.has(c.id), reason: reason === true ? null : reasonWords(reason) };
});
const keyShown = (row) => shownKeys(row.command)[0];   // the key as changed, too

const { note, listen, swap, names, refusedWords, isListening } = useKeyListening(project);
const replacing = (row) => keysOf(row.command)[0] ?? null;
const changeKey = (row) => { if (row?.changeable) listen(row.command, replacing(row)); };
const byId = new Map(rows.map((row) => [row.id, row]));

const query = ref('');
const sections = computed(() => {
  if (query.value.trim()) {
    const found = searchCommands(query.value, rows).map(({ id }) => byId.get(id));
    return [{ title: '', rows: found.sort((a, b) => !!a.reason - !!b.reason) }]; // a stable sort: best first on each side
  }
  const recent = recentCommands.read().map((id) => byId.get(id)).filter(Boolean);
  const rest = rows.filter((row) => !recent.includes(row));
  return [{ title: t('shortcuts.list.recent'), rows: recent }, ...GROUPS.map((group) => ({ title: t(`shortcuts.groups.${group}`), rows: rest.filter((row) => row.group === group) }))]
    .filter((section) => section.rows.length);
});
const listed = computed(() => sections.value.flatMap((section) => section.rows));

const firstRunnable = () => Math.max(0, listed.value.findIndex((row) => !row.reason));
const active = ref(firstRunnable());
// A note goes with its row, so Enter runs the row picked now.
watch(query, () => { active.value = firstRunnable(); note.value = null; });
watch(active, () => { note.value = null; });
const optionId = (row) => `command-${row.id}`;
const list = useTemplateRef('list');
watch(active, () => list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }), { flush: 'post' });

const choose = (row) => { if (row && !row.reason) emit('close', row.id); };
function onKey(event) {
  if (event.isComposing) return;
  if (note.value && (event.key === 'Enter' || event.key === 'Escape')) {
    event.preventDefault();
    event.stopPropagation();   // the note's, not the row's, and Escape doesn't close the list
    if (event.key === 'Enter' && note.value.clashes) swap();
    else note.value = null;
    return;
  }
  if (matches(event, 'Mod+Enter')) {
    event.preventDefault();
    return changeKey(listed.value[active.value]);
  }
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (step) {
    event.preventDefault();
    active.value = Math.max(0, Math.min(listed.value.length - 1, active.value + step));
  } else if (event.key === 'Enter') {
    event.preventDefault();
    choose(listed.value[active.value]);
  } else if (keysOf(commandById('ui.commandList')).some((key) => matches(event, key))) {
    event.preventDefault(); // its own key again: not the browser's search box
  }
}
</script>

<template>
  <ModalDialog :title="t('shortcuts.list.title')" closable full @cancel="emit('close', null)">
    <input
        v-model="query"
        type="search"
        data-help="command-list"
        role="combobox"
        aria-expanded="true"
        aria-autocomplete="list"
        aria-controls="command-list-rows"
        :aria-activedescendant="listed[active] ? optionId(listed[active]) : undefined"
        :aria-label="t('shortcuts.list.search')"
        :placeholder="t('shortcuts.list.search')"
        autocomplete="off"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="go"
        autofocus
        @keydown="onKey"
    >
    <div v-more id="command-list-rows" ref="list" class="rows" data-help="command-list" role="listbox" :aria-label="t('shortcuts.list.title')">
      <div v-for="section in sections" :key="section.title" role="group" :aria-label="section.title || undefined">
        <h4 v-if="section.title" aria-hidden="true">{{ section.title }}</h4>
        <template v-for="row in section.rows" :key="row.id">
          <div
              :id="optionId(row)"
              role="option"
              :aria-selected="row === listed[active] ? 'true' : 'false'"
              :aria-disabled="row.reason ? 'true' : undefined"
              :class="{ active: row === listed[active], off: !!row.reason }"
              @mousedown.prevent
              @click="choose(row)"
          >
            <span class="words">{{ row.words }}</span>
            <span v-if="row.reason" class="reason">{{ row.reason }}</span>
            <button v-if="row.changeable && keyShown(row)" type="button" tabindex="-1" class="chip" :class="{ listening: isListening(row.command, replacing(row)) }" data-help="key-remapping" :title="t('shortcuts.list.changeKey')" @click.stop="changeKey(row)">
              <kbd>{{ isListening(row.command, replacing(row)) ? t('preferences.keys.press') : keyShown(row) }}</kbd>
            </button>
            <kbd v-else-if="keyShown(row)">{{ keyShown(row) }}</kbd>
          </div>
          <KeyNote v-if="note?.id === row.id" :note="note" :names="names" :refused-words="refusedWords" @mousedown.prevent @swap="swap" @dismiss="note = null"/>
        </template>
      </div>
    </div>
    <p v-if="!listed.length" class="none" role="status">{{ t('shortcuts.list.none') }}</p>
    <p class="hint" :class="{ unseen: !listed[active]?.changeable }">{{ t('shortcuts.list.changeHint', { key: keyLabel('Mod+Enter') }) }}</p>
  </ModalDialog>
</template>

<style scoped>
/* One height whatever is found, so the box doesn't change size as you type; the whole window on a phone. */
div.rows {
  height: min(50vh, 400px);
  margin: 10px -18px 0;
  padding: 0 10px;
  overflow-y: auto;
}
@media (max-width: 700px) {
  div.rows {
    flex: 1;
    height: auto;
    min-height: 0;
  }
}

h4 {
  margin: 12px 8px 4px;
  font-size: var(--ui-11, 11px);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-faint);
}

/* The words take what the reason leaves, and a reason takes at most half the row: each wraps in its own column. */
[role="option"] {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 5px 8px;
  border-radius: 4px;
  font-size: var(--ui-13, 13px);
  cursor: pointer;
}
[role="option"].active {
  background: var(--surface-3);
}
[role="option"].off {
  color: var(--text-muted);
  cursor: default;
}

span.words {
  flex: 1;
  min-width: 0;
}

span.reason {
  max-width: 50%;
  font-size: var(--ui-12, 12px);
  text-align: right;
}

kbd {
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--surface-3);
  color: var(--text);
  font: var(--ui-12, 12px) var(--ui-font-family); /* the system font draws ⌃⌥⇧⌘ as the Mac's menus do; a monospace one's ⇧ is tiny */
  letter-spacing: 0.1em;
  white-space: nowrap;
}
[role="option"].active kbd {
  background: var(--surface-4);
}

/* A key that changes: a click on it listens. */
button.chip {
  padding: 0;
  border: 0;
  background: none;
  box-shadow: none;
}
button.chip:hover kbd,
button.chip.listening kbd {
  outline: 1px solid var(--accent);
}

p.hint {
  margin: 8px 0 0;
  font-size: var(--ui-11, 11px);
  color: var(--text-faint);
}
@media (hover: none) {
  p.hint {
    display: none;
  }
  button.chip {
    pointer-events: none; /* a phone: the tap is the row's */
  }
}
p.hint.unseen {
  visibility: hidden; /* kept in place, so the box doesn't change size */
}

p.none {
  margin: 12px 0 0;
  font-size: var(--ui-13, 13px);
  color: var(--text-muted);
}
</style>
