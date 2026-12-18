<script setup>
// VECTOR's options row. With Vector select: Copy, Cut and Paste, and with shapes selected Forward and Back (the
// stacking order), Group and Ungroup, Make clip (Release clip with a clip, or a group with one, selected), Join,
// Separate, Add, Subtract and Delete (one shape's gradient's selected stop, or else the shapes), each one undo step,
// and on one shape with two gradients Fill or Stroke. Fill and Stroke, and the stroke's width, caps, joins and miter
// limit, are the color pair's (ColorsPage, useVectorStyle). While Follow a path… picks (the Keys panel's), the hint
// says how, on a phone too. While a shape's points are edited, the Point row: the selected point Smooth, Free or Sharp,
// and Delete (the selected stop of its gradient, or else the point); Esc or empty canvas ends it. Group, Ungroup, Make
// clip, Release clip, Join, Add, Subtract and Delete run the commands table's rows, and one that can't run is off with
// its reason in its title. With one art layer selected, Edit art steps into it. On a shape with two gradients, Fill or
// Stroke too. The buttons are icons, named in their titles; a phone's rows have no label or hint.
import { computed } from 'vue';
import { useMediaQuery } from '@vueuse/core';
import { phoneQuery } from '@/social/config';
import { useI18n } from 'vue-i18n';
import { TRASH } from '@/components/icons';
import { useProjectStore } from '@/store/ProjectStore';
import { useDrawingStore } from '@/store/DrawingStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { useVectorStyle } from '@/composables/useVectorStyle.js';
import { allPoints, isGradient, setFree, setSmooth } from '@/document/shapes.js';
import { isArt } from '@/document/artLayers.js';
import { isClip } from '@/document/clips.js';
import { commandById, commandContext, keyOf, reasonWords, runCommand } from '@/lib/commands';
import { clipGroupsAt } from '@/lib/offReasons';
import { gradientKey, gradientSlot, removeStop } from '@/tools/gradientHandles.js';
import { deleteSelectedPoint, pickedPoints } from '@/tools/vnode.js';
import { copyShapes, cutShapes, pasteShapes } from '@/composables/vectorClipboard.js';
import { shortcut } from '@/lib/keyLabels';
import ToggleGroup from '@/components/ToggleGroup.vue';

const { t } = useI18n();
const project = useProjectStore();
const drawing = useDrawingStore();
const workspace = useWorkspaceStore();
const phone = useMediaQuery(phoneQuery);
const style = useVectorStyle(), { selected } = style;

const editing = computed(() => workspace.activeTool === 'vselect' && selected.value.length > 0);
const styling = computed(() => ['vselect', 'vnode', 'pen', 'vshape'].includes(workspace.activeTool));

const copy = () => copyShapes(project, workspace);
const cut = () => cutShapes(project, workspace);
const paste = () => pasteShapes(project, workspace);
// The Paste button pastes only what was copied in this tab: another tab's is Cmd/Ctrl+V's.
const pasteTitle = computed(() => (workspace.vectorClipboard
  ? t('vector.pasteTitle', { key: shortcut('mod', 'V') })
  : t('toolbar.selection.pasteElsewhereTitle', { key: shortcut('mod', 'V') })));
// The commands table's rows: run as a key or the right-click menu runs them, and why each can't run now (or null).
const run = (id) => runCommand(id, commandContext(project, workspace));
const off = computed(() => {
  const ctx = commandContext(project, workspace);
  return Object.fromEntries(['group', 'ungroup', 'makeClip', 'releaseClip', 'join', 'add', 'subtract'].map((name) => {
    const why = commandById(`vector.${name}`).available(ctx);
    return [name, why === true ? null : reasonWords(why)];
  }));
});
// The one button for clips: Release clip when everything selected is a clip or a group with one; else Make clip (a clipped
// group and a plain shape together are for a new clip).
const clipAction = computed(() => {
  const groups = clipGroupsAt(project, selected.value);
  const mine = (key) => isClip(project.shapes.get(key)) || groups.includes(key);
  return selected.value.length && selected.value.every(mine) ? 'releaseClip' : 'makeClip';
});
// Separate: off for a clip; the selection afterwards is what it made.
const canSeparate = computed(() => {
  const shape = project.shapes.get(selected.value[0]);
  return !!shape?.more && !isClip(shape);
});
const separate = () => {
  const keys = project.separateShape(selected.value[0]);
  if (keys) workspace.vectorSelected = keys;
};
// Edit art: one art layer selected. Stepping in shows the ANSI tab, where the usual tools draw in it. Off while someone
// else in the room is drawing in it, and its title says who.
const artKey = computed(() => (selected.value.length === 1 && isArt(project.shapes.get(selected.value[0])) ? selected.value[0] : null));
const artLocked = computed(() => artKey.value && drawing.lockedWords(artKey.value));
const editArt = () => {
  if (project.enterArt(artKey.value)) workspace.editorTab = 'output';
};
// The Point row: the shape whose points are edited, and its selected point.
const pointsOf = computed(() => workspace.activeTool === 'vnode' && workspace.vectorPoints && project.shapes.get(workspace.vectorPoints));
const point = computed(() => (pointsOf.value && workspace.vectorPoint !== null ? allPoints(pointsOf.value)[workspace.vectorPoint] : null));
// Each taken: those taken with it (Shift, a box) change with it.
const eachPicked = (change) => project.updateShapes([[workspace.vectorPoints, pickedPoints(workspace, pointsOf.value).reduce(change, pointsOf.value)]]);
const smooth = (on) => eachPicked((shape, i) => setSmooth(shape, i, on));
// Smooth, Free or Sharp, the selected point's: its handles in line, apart (each moving on its own; Alt-dragging one
// does that too), or none.
const POINT_KINDS = computed(() => ['smooth', 'free', 'sharp'].map((key) => ({ key, label: t(`vector.${key}`), title: t(`vector.${key}Title`), disabled: !point.value })));
const pointKind = computed({
  get: () => {
    const p = point.value, handles = !!p && !!(p[2] || p[3] || p[4] || p[5]);
    return { smooth: !!p?.[6], free: !!p && !p[6] && handles, sharp: !!p && !p[6] && !handles };
  },
  set: (next) => {
    if (next.free) eachPicked(setFree);
    else smooth(next.smooth);
  },
});
const removeSelected = () => (workspace.vectorStop !== null ? removeStop(project, workspace) : deleteSelectedPoint(project, workspace));
// The shape whose points are edited, when it has two gradients to choose between.
const twoGradients = computed(() => {
  const key = gradientKey(project, workspace), shape = key && project.shapes.get(key);
  return shape && isGradient(shape.fill) && isGradient(shape.stroke) ? shape : null;
});
const gradientOf = (slot) => {
  workspace.vectorGradientSlot = slot;
  workspace.vectorStop = null;
};

</script>

<template>
  <div v-if="pointsOf" class="tool-setting-group vector-options">
    <span v-if="!phone" class="option-label">{{ t('vector.point') }}</span>
    <ToggleGroup v-model="pointKind" single :options="POINT_KINDS" :label="t('vector.point')"/>
    <button :disabled="!point && workspace.vectorStop === null" :title="t('vector.deletePointTitle')" :aria-label="t('common.delete')" aria-keyshortcuts="Delete Backspace" @click="removeSelected" v-html="TRASH"/>
    <template v-if="twoGradients">
      <div class="divider"/>
      <span v-if="!phone" class="option-label">{{ t('vector.gradientLabel') }}</span>
      <button v-for="slot in ['fill', 'stroke']" :key="slot" data-help="fill-stroke" class="text" :title="t('vector.gradientSlotTitle')" :aria-pressed="gradientSlot(twoGradients, workspace) === slot" @click="gradientOf(slot)">{{ t(`vector.${slot}`) }}</button>
    </template>
    <span v-if="!phone" class="hint extra">{{ t('vector.pointsHint') }}</span>
  </div>
  <div v-else-if="editing || styling" class="tool-setting-group vector-options">
    <template v-if="workspace.activeTool === 'vselect'">
      <button data-help="shape-actions" :title="t('toolbar.selection.copyTitle', { key: shortcut('mod', 'C') })" :aria-label="t('toolbar.selection.copyTitle', { key: shortcut('mod', 'C') })" :disabled="!selected.length" @click="copy"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><path d="M240 64H528A48 48 0 0 1 576 112V400A48 48 0 0 1 528 448H448V384H512V128H256V192H192V112A48 48 0 0 1 240 64ZM112 192H400A48 48 0 0 1 448 240V528A48 48 0 0 1 400 576H112A48 48 0 0 1 64 528V240A48 48 0 0 1 112 192Z"/></svg></button>
      <button data-help="shape-actions" :title="t('toolbar.selection.cutTitle', { key: shortcut('mod', 'X') })" :aria-label="t('toolbar.selection.cutTitle', { key: shortcut('mod', 'X') })" :disabled="!selected.length" @click="cut"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><path fill-rule="evenodd" d="M192 368A96 96 0 1 1 192 560A96 96 0 1 1 192 368ZM192 416A48 48 0 1 0 192 512A48 48 0 1 0 192 416ZM448 368A96 96 0 1 1 448 560A96 96 0 1 1 448 368ZM448 416A48 48 0 1 0 448 512A48 48 0 1 0 448 416Z"/><path d="M480 48L544 88L310 408L254 372ZM160 48L96 88L330 408L386 372Z"/></svg></button>
      <button data-help="shape-actions" :title="pasteTitle" :aria-label="pasteTitle" :disabled="!workspace.vectorClipboard" @click="paste"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><path fill-rule="evenodd" d="M160 96H208V176H432V96H480A64 64 0 0 1 544 160V528A64 64 0 0 1 480 592H160A64 64 0 0 1 96 528V160A64 64 0 0 1 160 96ZM160 224V528H480V224Z"/><path d="M256 48H384A32 32 0 0 1 416 80V144H224V80A32 32 0 0 1 256 48Z"/></svg></button>
    </template>
    <template v-if="editing">
      <button v-if="artKey" class="text" :title="artLocked || t('art.editTitle')" :disabled="!!artLocked" :data-off-reason="artLocked ? '' : undefined" @click="editArt">{{ t('art.edit') }}</button>
      <div class="divider"/>
      <button data-help="shape-actions" :title="t('vector.forwardTitle')" :aria-label="t('vector.forward')" @click="run('vector.forward')"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><path fill-rule="evenodd" d="M320 32 496 208H384V352H256V208H144ZM320 384 576 480 320 576 64 480ZM320 432 192 480 320 528 448 480Z"/></svg></button>
      <button data-help="shape-actions" :title="t('vector.backTitle')" :aria-label="t('vector.back')" @click="run('vector.backward')"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><path fill-rule="evenodd" d="M256 32H384V176H496L320 352 144 176H256ZM320 384 576 480 320 576 64 480ZM320 432 192 480 320 528 448 480Z"/></svg></button>
      <div class="divider"/>
      <button data-help="vector-groups" :title="off.group ?? t('vector.groupTitle', { key: keyOf('vector.group') })" :aria-label="t('vector.groupAction')" :disabled="!!off.group" :data-off-reason="off.group ? '' : undefined" @click="run('vector.group')"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><path d="M64 64H208V112H112V208H64ZM432 64H576V208H528V112H432ZM64 432H112V528H208V576H64ZM528 432H576V576H432V528H528ZM176 176H312V312H176ZM328 328H464V464H328Z"/></svg></button>
      <button data-help="vector-groups" :title="off.ungroup ?? t('vector.ungroupTitle', { key: keyOf('vector.ungroup') })" :aria-label="t('vector.ungroup')" :disabled="!!off.ungroup" :data-off-reason="off.ungroup ? '' : undefined" @click="run('vector.ungroup')"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><path d="M80 80H288V288H80ZM352 352H560V560H352ZM400 64H576V240H528V112H400ZM64 400H112V528H240V576H64Z"/></svg></button>
      <button data-help="clip-mask" :title="off[clipAction] ?? t(`vector.${clipAction}Title`)" :aria-label="t(`vector.${clipAction}`)" :disabled="!!off[clipAction]" :data-off-reason="off[clipAction] ? '' : undefined" @click="run(`vector.${clipAction}`)"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><path d="M64 64H192V112H112V192H64ZM448 64H576V192H528V112H448ZM64 448H112V528H192V576H64ZM528 448H576V576H448V528H528Z"/><path fill-rule="evenodd" d="M320 128A192 192 0 1 1 320 512A192 192 0 1 1 320 128ZM320 176A144 144 0 1 0 320 464A144 144 0 1 0 320 176Z"/><path d="M240 240H400V400H240Z"/></svg></button>
      <div class="divider"/>
      <button data-help="shape-actions" :title="off.join ?? t('vector.joinTitle')" :aria-label="t('vector.join')" :disabled="!!off.join" :data-off-reason="off.join ? '' : undefined" @click="run('vector.join')"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><circle cx="232" cy="320" r="168"/><circle cx="408" cy="320" r="168"/></svg></button>
      <button data-help="shape-actions" :title="t('vector.separateTitle')" :aria-label="t('vector.separate')" :disabled="!canSeparate" @click="separate"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><circle cx="168" cy="320" r="128"/><circle cx="472" cy="320" r="128"/></svg></button>
      <button data-help="shape-actions" :title="off.add ?? t('vector.addTitle')" :aria-label="t('vector.add')" :disabled="!!off.add" :data-off-reason="off.add ? '' : undefined" @click="run('vector.add')"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><path d="M96 96H384V256H544V544H256V384H96Z"/></svg></button>
      <button data-help="shape-actions" :title="off.subtract ?? t('vector.subtractTitle')" :aria-label="t('vector.subtract')" :disabled="!!off.subtract" :data-off-reason="off.subtract ? '' : undefined" @click="run('vector.subtract')"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><path d="M96 96H384V256H256V384H96Z"/><path fill-rule="evenodd" opacity=".45" d="M256 256H544V544H256ZM296 296V504H504V296Z"/></svg></button>
      <button data-help="shape-actions" :title="t('vector.deleteTitle')" :aria-label="t('common.delete')" aria-keyshortcuts="Delete Backspace" @click="run('vector.delete')" v-html="TRASH"/>
      <template v-if="twoGradients">
        <div class="divider"/>
        <span v-if="!phone" class="option-label">{{ t('vector.gradientLabel') }}</span>
        <button v-for="slot in ['fill', 'stroke']" :key="slot" data-help="fill-stroke" class="text" :title="t('vector.gradientSlotTitle')" :aria-pressed="gradientSlot(twoGradients, workspace) === slot" @click="gradientOf(slot)">{{ t(`vector.${slot}`) }}</button>
      </template>
      <span v-if="workspace.pickingPath" class="hint">{{ t('vector.pickPathHint') }}</span>
      <span v-else-if="!phone" class="hint extra">{{ t('vector.selectHint') }}</span>
    </template>
  </div>
</template>

<style scoped>
</style>
