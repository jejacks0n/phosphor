<script setup>
import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { useDrawingStore } from '@/store/DrawingStore';
import { usePluginStore } from '@/store/PluginStore';
import { useRoomStore } from '@/store/RoomStore';
import { useLayerName } from '@/composables/useLayerName';
import { useMergeDown } from '@/composables/useMergeDown';
import { useStandIn } from '@/composables/useStandIn';
import { MOST_LAYERS } from '@/document/layerInfo.js';
import { addOff as addWhy, pausedOff as pausedWhy, reasonWords } from '@/lib/offReasons';
import { fieldValues, layerSettingFor } from '@/plugins/solvers.js';
import { acceptsLayer, pluginLayer } from '@/tools/pluginTool.js';
import DropdownMenu from '@/components/DropdownMenu.vue';
import ModalDialog from '@/components/ModalDialog.vue';
import SolverOptions from '@/components/SolverOptions.vue';

// The drawing's layers, top of the stack first (project.layers, reversed), the base at the bottom. Picking a row
// decides the tabs and what the tools act on; its eye hides or shows the layer; a click on the picked row's name, a
// double-click on any name, or F2 renames it, Enter or leaving the box keeps the name and Escape doesn't. ↑ ↓ Home End
// walk the rows. Each row but
// the bottom has a ⋯ menu (Rename, Duplicate, Delete, Merge down, Move up, Move down, then a plugin's settings on the layer)
// and drags to another place in the stack, never below the bottom, whose ⋯, when it has one, holds only the settings.
// A header over the list counts the layers (of the most a drawing holds), and its two icon buttons, Add layer and Add
// vector layer, add a layer directly above the picked one and pick it. The side panel's LAYERS and the phone's Layers
// dialog both show it.

const project = useProjectStore(), workspace = useWorkspaceStore(), drawing = useDrawingStore(), plugins = usePluginStore(), room = useRoomStore();
const { t } = useI18n();
const layerName = useLayerName();
const standIn = useStandIn();
const list = useTemplateRef('list');
const uid = useId();   // for the off rows' reasons: the side panel and the phone dialog may both hold a list

const ICONS = {   // a 16-unit box: cells, a path with its points, pixels
  cells: 'M2 3h5v4H2zM9 3h5v4H9zM2 9h5v4H2zM9 9h5v4H9z',
  vector: 'M2 13C4 4 12 12 14 3l1 .3C13 13 5 5 3 13.3z M1 12h3v3H1zM12 1h3v3h-3z',
  base: 'M2 2h4v4H2zM10 2h4v4h-4zM6 6h4v4H6zM2 10h4v4H2zM10 10h4v4h-4z',
};

const showing = computed(() => !!project.image && workspace.editMode);
const layers = computed(() => [...project.layers].reverse().map(({ id, kind, hidden }, i, all) => ({
  id,
  at: all.length - 1 - i,   // its place in the stack, bottom first
  icon: ICONS[id === 'base' ? 'base' : kind],
  name: layerName(id),
  hidden,
  standIn: standIn(id),   // why By shape shows in place of its plugin solver: a ⚠ beside its name says so
  off: id === 'base' ? drawing.hostOnly ?? (project.artInside ? t('art.baseOff') : null) : null,
})));

// A click picks the row; a click on the picked row's name renames it (a phone has no double-click). Enter and Space
// press the row, not its name, so they only pick. The click a drag ends with picks nothing.
function pick(layer, e) {
  // Picked with the pointer (a click's detail counts presses; Enter and Space make none), the row lets go of the focus,
  // so the arrow keys go back to the art and nudge a selection on the layer just picked. Reached by the keys, it walks.
  if (e.detail) e.currentTarget.blur();
  if (layer.off || dragged) return;
  if (workspace.shownPick === layer.id && e.target.closest('span.name')) rename(layer);
  else workspace.pickLayer(layer.id);
}

// While a room's drawing is paused, nothing changes the stack (the project refuses it too): adding, renaming, copying,
// deleting and moving are off with this reason. Picking and the eyes, each person's own, go on working.
const pausedOff = computed(() => reasonWords(pausedWhy(drawing)));

// Add layer and Add vector layer: directly above the pick, and picked (workspace.addLayerAbovePick). Off at the most layers.
const ADD_BADGE = 'M11.7 9h1.6v2.7H16v1.6h-2.7V16h-1.6v-2.7H9v-1.6h2.7z';   // the + on an add button's layer icon, its bottom right
const addOff = computed(() => reasonWords(addWhy(project, drawing)));
const add = (kind) => workspace.addLayerAbovePick(kind);

// The ⋯ menu's Duplicate (the copy goes directly above and is picked, project.duplicateLayer) and Delete, each an undo
// step alone: Duplicate off at the most layers. In a room Delete asks first (DeleteLayerDialog): no one can undo it.
const duplicateOff = addOff;
const duplicate = (layer) => project.duplicateLayer(layer.id);
// Its row (and ⋯) gone, focus goes to the row picked now (the one under it) rather than the page.
function remove(layer) {
  if (workspace.removeLayer(layer.id)) backToRow(workspace.pickedLayer);
}
// In a room the delete is done once the layer's gone (DeleteLayerDialog's ask, going, then goes), and focus goes to the row
// picked now as well, unless it's somewhere else by then. Watched as it changes (sync): the host's ask goes to going and
// then goes in one tick, and a list mounted after the question (a narrow screen's sheet) would otherwise hear of both at
// once, after the question has already let the ask go, and never see it going.
watch(() => workspace.deleteLayerAsk, async (now, was) => {
  if (!was?.going || project.layerById(was.id)) return;
  await nextTick();
  if (!document.activeElement || document.activeElement === document.body) backToRow(workspace.pickedLayer);
}, { flush: 'sync' });

// ↑ ↓ Home End walk the rows, picking as they go, as the tabs do, past a row that's off; ← and → do nothing. The rows own
// them (data-walk, ownsKey), so the view doesn't take focus for them, and they stop here, so a focused row never moves
// Edit Mode's cursor or nudges a selection. With a modifier they're someone else's (Alt+↑ puts a line in at the cursor).
const WALKED = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);
function walk(layer, e) {
  if (!WALKED.has(e.key) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  e.stopPropagation();
  const rows = layers.value, here = rows.findIndex((row) => row.id === layer.id);
  const [from, by] = { ArrowUp: [here, -1], ArrowDown: [here, 1], Home: [-1, 1], End: [rows.length, -1] }[e.key] ?? [];
  if (!by) return; // ← and →
  for (let at = from + by; rows[at]; at += by) {
    if (rows[at].off) continue;
    workspace.pickLayer(rows[at].id);
    return backToRow(rows[at].id);
  }
}

// The ⋯ menu's Merge down: the layer into the one under it, as the toolbar's (off with its reason, asking how into the base).
const { offFor: mergeOff, mergeDown } = useMergeDown();

// The ⋯ menu's moves: a step up or down the stack, as an undo step alone (project.moveLayer).
const moveOff = (layer, by) => pausedOff.value ?? ((by > 0 ? layer.at === project.layers.length - 1 : layer.at === 1) ? '' : null);
const move = (layer, by) => project.moveLayer(layer.id, layer.at + by);

// A plugin's settings on a layer (docs/plugins.md, Keeping settings on layers), in its ⋯ after the rest: { [layer id]:
// [{ ref, name }] }, each kind of a plugin that's on whose accepts takes the layer (acceptsLayer: one that refuses it or
// fails isn't offered), in the plugins' order and each script's. None in a room, where no plugin's script runs, nor with
// plugins off.
const settingsOffered = computed(() => {
  if (room.inRoom || plugins.off) return {};
  const kinds = plugins.plugins.flatMap(({ id, enabled }) => (enabled ? Object.entries(plugins.layerKinds).filter(([, kind]) => kind.pluginId === id).sort(([, a], [, b]) => a.index - b.index) : []));
  return Object.fromEntries(project.layers.map((layer) => [layer.id, kinds.filter(([ref, { pluginId }]) => {
    const found = layerSettingFor(ref);
    return found && acceptsLayer('layerSettings', ref, found, pluginLayer(project, plugins, pluginId, layer), plugins) === true;
  }).map(([ref, { name }]) => ({ ref, name }))]));
});
// The setting open in its box: its fields, the record's values or (with none) their defaults, each change written whole by
// putLayerSetting, one undo step (a slider's drag once it commits). It closes when the setting's no longer offered there
// (the layer's gone, the plugin's off, a room).
const editing = ref(null);   // { ref, id }
const setting = computed(() => {
  const at = editing.value, found = at && settingsOffered.value[at.id]?.some(({ ref }) => ref === at.ref) && layerSettingFor(at.ref);
  if (!found) return null;
  const record = project.layerSettings[found.pluginId]?.[found.def.id]?.[at.id] ?? {};
  return { ...at, def: found.def, record, title: t('layers.settingTitle', { name: plugins.layerKinds[at.ref].name, layer: layerName(at.id) }) };
});
watch(() => !!editing.value && !setting.value, (gone) => { if (gone) editing.value = null; });
// Closed, the box leaves focus on its row's ⋯ (or, with the row gone, the row picked now) rather than the page.
watch(editing, async (now, was) => {
  if (now || !was) return;
  await nextTick();
  if (document.activeElement && document.activeElement !== document.body) return;
  const trigger = list.value?.querySelector(`li[data-id="${was.id}"] button.dropdown-trigger`);
  if (trigger) trigger.focus();
  else backToRow(workspace.pickedLayer);
});
const settingEdits = ref(null);   // the fields as a slider's drag has them, till it commits
const settingShown = computed(() => settingEdits.value ?? fieldValues(setting.value.def, setting.value.record));
function openSetting(layer, ref) {
  settingEdits.value = null;
  editing.value = { ref, id: layer.id };
}
// The record as stored with the fields changed, as the Cell data tool's box writes one: a value that no longer fits its
// field stays till that field is changed. Nothing changed (a slider dragged back to where it was) writes nothing, so a
// layer with no record doesn't get an empty one.
function commitSetting() {
  const values = settingEdits.value;
  settingEdits.value = null;
  if (!values || !setting.value) return;
  const { ref, id, def, record } = setting.value, now = fieldValues(def, record);
  const changed = Object.entries(values).filter(([field, value]) => value !== now[field]);
  if (changed.length) project.putLayerSetting(ref, id, { ...record, ...Object.fromEntries(changed) });
}

// Dragging a row (pointer events on it, with the mouse; a touch scrolls) moves its layer to where it's dropped: between
// two rows, or directly above the bottom, never below it. A press that doesn't move is the click it always was: the
// pointer is captured only once it has moved (captured at the press, the click would go to the row, not its button).
const drag = ref(null);   // { id, y0, moved, slot }: slot, the row (top first) the layer would go before, or the rows' count for directly above the bottom
let dragged = false;
function dragStart(layer, e) {
  if (layer.id === 'base' || e.button !== 0 || renaming.value || pausedOff.value || e.target.closest('button.eye, .dropdown')) return;
  drag.value = { id: layer.id, y0: e.clientY, moved: false, slot: null };
}
function dragLeave() {
  if (drag.value && !drag.value.moved) drag.value = null;   // left the row before it was a drag
}
function dragMove(e) {
  const d = drag.value;
  if (!d || (!d.moved && Math.abs(e.clientY - d.y0) < 4)) return;
  if (!d.moved) e.currentTarget.setPointerCapture(e.pointerId);
  d.moved = true;
  const rows = [...list.value.querySelectorAll('li')].slice(0, -1);   // the bottom's no slot
  let slot = rows.length;
  for (let i = 0; i < rows.length; i++) {
    const { top, height } = rows[i].getBoundingClientRect();
    if (e.clientY < top + height / 2) { slot = i; break; }
  }
  d.slot = slot;
}
function dragEnd() {
  const d = drag.value;
  drag.value = null;
  if (!d?.moved) return;
  dragged = true;
  setTimeout(() => { dragged = false; }, 0);   // past the click this press ends with
  const ids = layers.value.map((layer) => layer.id), from = ids.indexOf(d.id);
  const at = d.slot > from ? d.slot - 1 : d.slot;   // its place among the other rows, top first
  project.moveLayer(d.id, ids.length - 1 - at);
}
const dropClass = (layer, i) => drag.value?.moved && ({ 'drop-before': drag.value.slot === i, 'drop-after': drag.value.slot === layers.value.length - 1 && i === layers.value.length - 2, dragging: drag.value.id === layer.id });

// Renaming: the row's name turns into a box holding it.
const renaming = ref(null), draft = ref('');
async function rename(layer) {
  if (pausedOff.value) return;
  renaming.value = layer.id;
  draft.value = layer.name;
  await nextTick();
  list.value.querySelector('input')?.select();
}
// The command list's Rename (workspace.renameRequest): the row's box, here, in the list that shows it. Taken by a list
// mounted after the ask too (a narrow screen's panel, opened by it); one for no row here is let go, so it can't open a
// box later.
watch(() => workspace.renameRequest, (id) => {
  if (!id) return;
  workspace.renameRequest = null;
  const layer = showing.value && layers.value.find((row) => row.id === id);
  if (layer) rename(layer);
}, { immediate: true, flush: 'post' });
// Enter and Escape put focus back on the row; leaving the box (the blur Enter's own unmounting brings, too) doesn't.
function keep() {
  if (!renaming.value) return;
  project.renameLayer(renaming.value, draft.value);
  renaming.value = null;
}
async function backToRow(id) {
  await nextTick();
  list.value?.querySelector(`li[data-id="${id}"] button.pick`)?.focus();
}
function enter(e) {
  if (e.isComposing) return;   // confirming an IME's word, not the name
  e.preventDefault();
  const id = renaming.value;
  keep();
  backToRow(id);
}
function cancel() {
  const id = renaming.value;
  renaming.value = null;
  backToRow(id);
}
</script>

<template>
  <div class="layers-list" data-help="layers">
    <p v-if="!showing" class="none">{{ t('layers.none') }}</p>
    <template v-else>
      <div class="head">
        <span class="count">{{ t('layers.count', { n: project.layers.length, most: MOST_LAYERS }, project.layers.length) }}</span>
        <button
            v-for="kind in ['cells', 'vector']" :key="kind" class="add" data-help="layer-actions" :disabled="addOff !== null"
            :aria-label="t(kind === 'cells' ? 'layers.addCells' : 'layers.addVector')" :title="addOff ?? t(kind === 'cells' ? 'layers.addCells' : 'layers.addVector')" @click="add(kind)"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path :d="ICONS[kind]" transform="scale(.7)"/><path :d="ADD_BADGE"/></svg>
        </button>
      </div>
      <ul ref="list">
        <li
            v-for="(layer, i) in layers" :key="layer.id" :data-id="layer.id" :class="[{ picked: workspace.shownPick === layer.id, hidden: layer.hidden }, dropClass(layer, i)]"
            @pointerdown="dragStart(layer, $event)" @pointermove="dragMove" @pointerup="dragEnd" @pointercancel="drag = null" @pointerleave="dragLeave"
        >
          <input
              v-if="renaming === layer.id" v-model="draft" maxlength="40" :aria-label="t('layers.renameAria', { name: layer.name })"
              @keydown.enter="enter" @keydown.esc.prevent.stop="cancel" @blur="keep"
          >
          <button
              v-else class="pick" :aria-pressed="workspace.shownPick === layer.id" :title="layer.off ?? layer.name"
              :aria-disabled="layer.off ? 'true' : null" :aria-describedby="layer.off ? `${uid}-${layer.id}-off` : null"
              data-walk @click="pick(layer, $event)" @keydown.f2.prevent="rename(layer)" @keydown="walk(layer, $event)"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true"><path :d="layer.icon"/></svg>
            <span class="name" @dblclick="rename(layer)">{{ layer.name }}</span>
          </button>
          <span v-if="layer.standIn" class="stand-in" role="img" :title="layer.standIn" :aria-label="layer.standIn">⚠</span>
          <span v-if="layer.off" :id="`${uid}-${layer.id}-off`" class="unseen">{{ layer.off }}</span><!-- why the row is off, for screen readers (the title says it on hover) -->
          <button
              class="eye link" data-help="layer-actions" :aria-label="t(layer.hidden ? 'layers.showAria' : 'layers.hideAria', { name: layer.name })"
              :title="t(layer.hidden ? 'layers.showAria' : 'layers.hideAria', { name: layer.name })" @click="project.setLayerHidden(layer.id, !layer.hidden)"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 3C4 3 1.5 6 .5 8c1 2 3.5 5 7.5 5s6.5-3 7.5-5c-1-2-3.5-5-7.5-5zm0 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6z"/>
              <path v-if="layer.hidden" d="M2 1l13 13-1 1L1 2z"/>
            </svg>
          </button>
          <DropdownMenu v-if="layer.id !== 'base' || settingsOffered.base?.length" class="menu" :label="t('layers.menuAria', { name: layer.name })" :trigger-label="t('layers.menuAria', { name: layer.name })">
            <template #trigger>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6.5h3v3H2zM6.5 6.5h3v3h-3zM11 6.5h3v3h-3z"/></svg>
            </template>
            <template v-if="layer.id !== 'base'">
              <button data-help="layer-actions" :disabled="pausedOff !== null" :title="pausedOff" :data-off-reason="pausedOff !== null ? '' : undefined" @click="rename(layer)">{{ t('layers.rename') }}</button>
              <button data-help="layer-actions" :disabled="duplicateOff !== null" :title="duplicateOff" :data-off-reason="duplicateOff !== null ? '' : undefined" @click="duplicate(layer)">{{ t('layers.duplicate') }}</button>
              <button data-help="layer-actions" :disabled="pausedOff !== null" :title="pausedOff" :data-off-reason="pausedOff !== null ? '' : undefined" @click="remove(layer)">{{ t('layers.delete') }}</button>
              <button data-help="merge-down" :disabled="mergeOff(layer.id) !== null" :title="mergeOff(layer.id)" :data-off-reason="mergeOff(layer.id) !== null ? '' : undefined" @click="mergeDown(layer.id)">{{ t('toolbar.mergeDown') }}</button>
              <button data-help="layer-actions" :disabled="moveOff(layer, 1) !== null" :title="moveOff(layer, 1) || null" :data-off-reason="moveOff(layer, 1) !== null ? '' : undefined" @click="move(layer, 1)">{{ t('layers.moveUp') }}</button>
              <button data-help="layer-actions" :disabled="moveOff(layer, -1) !== null" :title="moveOff(layer, -1) || null" :data-off-reason="moveOff(layer, -1) !== null ? '' : undefined" @click="move(layer, -1)">{{ t('layers.moveDown') }}</button>
            </template>
            <button v-for="offer in settingsOffered[layer.id]" :key="offer.ref" data-help="layer-actions" @click="openSetting(layer, offer.ref)">{{ t('layers.settingItem', { name: offer.name }) }}</button>
          </DropdownMenu>
        </li>
      </ul>
    </template>
    <ModalDialog v-if="setting" :title="setting.title" closable @cancel="editing = null">
      <div class="setting" data-help="layer-actions">
        <SolverOptions
            :options="setting.def.fields" :values="settingShown" id-prefix="layer-setting"
            @change="settingEdits = $event" @commit="commitSetting"
        />
        <div class="actions">
          <button type="button" @click="editing = null">{{ t('common.done') }}</button>
        </div>
      </div>
    </ModalDialog>
  </div>
</template>

<style scoped src="./unseen.css"></style>
<style scoped src="./dialogActions.css"></style>
<style scoped>
div.layers-list {
  font-size: var(--ui-12, 12px);
}
p.none {
  margin: 0;
  padding: 16px 12px;
  color: var(--text-muted);
}
ul {
  margin: 0;
  padding: 6px 0;
  list-style: none;
}
li {
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 6px 0 4px;
  border-left: 2px solid transparent;
  touch-action: pan-y;   /* a finger scrolls the list; the mouse drags a row */
}
li:hover {
  background: var(--surface-2);
}
li.picked {
  border-left-color: var(--accent);
  background: var(--surface-3);
}
li.dragging {
  opacity: 0.5;
}
li.drop-before {
  box-shadow: inset 0 2px 0 var(--accent);
}
li.drop-after {
  box-shadow: inset 0 -2px 0 var(--accent);
}
button.pick {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  height: 100%;
  padding: 0 6px;
  border: 0;
  background: none;
  box-shadow: none;
  font-size: var(--ui-12, 12px);
  text-align: left;
  color: var(--text-dim);
}
/* The row has the hover look; its name button takes none of the buttons' own (lift, shadow, border, press). */
button.pick:hover,
button.pick:active:not(:disabled) {
  transform: none;
  filter: none;
  background: none;
  border-color: transparent;
  box-shadow: none;
}
li.picked button.pick {
  color: var(--text);
}
li.hidden button.pick {
  color: var(--text-muted);
}
button.pick[aria-disabled='true'] {
  color: var(--text-faint);
  cursor: not-allowed;
}
span.stand-in {
  flex-shrink: 0;
  color: var(--warning);
  cursor: default;
}
span.name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
svg {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  fill: currentColor;
}
input {
  flex: 1;
  min-width: 0;
  height: 22px;
  margin: 0 6px;
  padding: 0 6px;
  box-sizing: border-box;
  border: 1px solid var(--accent);
  border-radius: 3px;
  background: var(--surface-0);
  font: inherit;
  color: var(--text);
}
button.eye {
  padding: 4px;
  color: var(--text-muted);
}
li:not(.hidden) button.eye {
  color: var(--text-dim);
}
.menu :deep(button.dropdown-trigger) {   /* a plain ⋯, like the eye */
  height: 22px;
  padding: 4px;
  border: 0;
  background: none;
  color: var(--text-muted);
}
.menu :deep(button.dropdown-trigger:hover:not(:disabled)) {
  background: none;
  color: var(--text);
}
.menu :deep(button.dropdown-trigger svg) {
  width: 14px;
  height: 14px;
}
div.head {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 8px 6px 12px;
  border-bottom: 1px solid var(--border);
}
span.count {
  flex: 1;
  color: var(--text-muted);
}
/* A setting's box: its fields one under another, as a plugin format's options in Export, then Done. */
div.setting {
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: var(--ui-13, 13px);
  color: var(--text);
}
div.setting :deep(div.field) {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
button.add {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 24px;
  padding: 0;
}
</style>
