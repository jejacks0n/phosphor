<script>
// The kinds whose draw threw, by ref and script hash: not drawn again this visit until a new script (a Reload, an update)
// brings a new hash. Kept outside the component, so a view mounted again doesn't say it twice.
const failed = new Set();
// The drawing and grid the region and the box were last seen on: kept outside the component too, so a new drawing or
// grid size while the ANSI view wasn't showing (another tab) still drops them when it's mounted again.
let seenOn = null;
</script>

<script setup>
// The records a plugin keeps on grid cells (docs/plugins.md, Keeping data on cells), over the ANSI view while the Cell
// data tool is the tool: each record in view drawn by its kind's draw, clipped to its cell, on a canvas over the cells in
// view (one more each way, so a scroll inside a cell needs no redraw), the selected layer's (cellDataLayer) as they are
// and every other shown layer's faint, on a canvas of their own under it; the tool's region as a marquee; and a record's box
// (workspace.cellDataBox), which edits its fields, adds and removes its other values, and deletes it, each one
// putCellData with the whole record on its cell and a wide character's other column, so one undo step.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { cellsAs } from '@/lib/BitmapFont.js';
import { charRowsOf } from '@/lib/Cells';
import { ctx2d } from '@/lib/Canvas';
import { vMore } from '@/lib/vMore';
import { goodValue, placeKey } from '@/document/cellData.js';
import { cellKindFor, fieldValues, recordValues, scriptOptions } from '@/plugins/solvers.js';
import { lookOf } from '@/plugins/cellData.js';
import { shownWords } from '@/plugins/words';
import { cellDataDraft, cellDataLayer, recordsOf, shownKind, standing, widePartner } from '@/tools/cellData.js';
import { firstUnderMark, sayFailed } from '@/tools/pluginTool.js';
import { usePluginStore } from '@/store/PluginStore';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import SolverOptions from '@/components/SolverOptions.vue';

const props = defineProps({
  cell: { type: Object, default: null },     // a cell's size in CSS px, { width, height }; null until it's measured
  place: { type: Function, required: true }, // a cell's top-left in the overlay: (col, row) => { left, top }, as CSS
});
const { t } = useI18n();
const project = useProjectStore(), workspace = useWorkspaceStore(), plugins = usePluginStore();
const canvasRef = useTemplateRef('canvas'), faintRef = useTemplateRef('faint'), boxRef = useTemplateRef('box');

// The kind drawn: the tool's, while it's the tool on the ANSI tab and a kind is offered.
const shown = computed(() => (workspace.editorTab === 'output' && workspace.activeTool === 'celldata' ? shownKind(workspace, plugins) : null));
// The selected layer, whose records the tool writes and the box edits; and the other layers that show, whose records are
// drawn faint and never opened. Another hidden layer's aren't drawn.
const layer = computed(() => cellDataLayer(project));
const faintLayers = computed(() => project.layers.filter(({ id, hidden }) => id !== layer.value && !hidden).map(({ id }) => id));

let frame = 0;
function draw() {
  frame = 0;
  const kind = shown.value, found = kind && cellKindFor(kind), { cell } = props;
  if (!canvasRef.value || !faintRef.value) return;
  const canvases = [[canvasRef.value, [layer.value]], [faintRef.value, faintLayers.value]];
  const hide = () => canvases.forEach(([canvas]) => { canvas.style.display = 'none'; });
  const run = found && `${kind}\u0000${found.hash}`;
  if (!found || !cell || failed.has(run)) return hide();
  const { col, row } = workspace.ansiViewOrigin, { cols, rows } = workspace.ansiViewSize, lines = charRowsOf(project.rows);
  const c0 = Math.max(0, col - 1), r0 = Math.max(0, row - 1), c1 = Math.min(project.cols, col + cols + 1), r1 = Math.min(lines, row + rows + 1);
  const dpr = window.devicePixelRatio, w = Math.max(0, c1 - c0) * cell.width, h = Math.max(0, r1 - r0) * cell.height;
  const width = Math.ceil(w * dpr), height = Math.ceil(h * dpr);
  const { def, hash, pluginId } = found, fields = { options: def.fields };
  // The rows in view, their characters as text as save's cells have them (a Latin-1 font's own); and the cells in view,
  // not every record: a drawing may hold far more records than the view shows.
  const cells = cellsAs(project.shownCells.slice(r0 * project.cols, r1 * project.cols), project.charFont, 'text');
  for (const [canvas, ids] of canvases) {
    const ctx = ctx2d(canvas);
    // A new size makes a new bitmap, cleared; the same size keeps it, cleared here.
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    else ctx.clearRect(0, 0, width, height);
    Object.assign(canvas.style, { display: 'block', width: `${w}px`, height: `${h}px`, ...props.place(c0, r0) });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const id of ids) {
      const records = standing(project, kind, id);
      for (let r = r0; r < r1; r++) {
        for (let c = c0; c < c1; c++) {
          const record = records[placeKey(c, r)], shownCell = cells[(r - r0) * project.cols + c];
          if (!record || !shownCell) continue; // no cell yet: a grid grown before its cells are made
          const box = Object.freeze({ x: (c - c0) * cell.width, y: (r - r0) * cell.height, width: cell.width, height: cell.height });
          const values = scriptOptions(fields, recordValues(def, record)), look = lookOf(shownCell);
          ctx.save();
          try {
            ctx.beginPath();
            ctx.rect(box.x, box.y, box.width, box.height);
            ctx.clip();
            firstUnderMark('celldata', kind, hash, pluginId, () => def.draw(ctx, values, box, look));
          } catch (error) {
            failed.add(run);
            hide();
            sayFailed('tools.cellData.drawFailed', shownWords(def.name), pluginId, error, plugins);
            return;
          } finally {
            ctx.restore();
          }
        }
      }
    }
  }
}
const queue = () => { frame ||= requestAnimationFrame(draw); };
watch([
  shown, () => plugins.cellKinds, () => project.cellData, layer, faintLayers, cellDataDraft, () => project.shownCells, () => project.charFont, () => project.cols, () => project.rows,
  () => workspace.ansiViewOrigin.col, () => workspace.ansiViewOrigin.row, () => workspace.ansiViewSize.cols, () => workspace.ansiViewSize.rows,
  () => props.cell?.width, () => props.cell?.height,
], queue);
onMounted(queue);
onBeforeUnmount(() => cancelAnimationFrame(frame));

// The region, a dashed line around its cells as a selection's marquee is.
const marquee = computed(() => {
  const region = workspace.cellDataRegion, { cell } = props;
  if (!shown.value || !region || !cell) return null;
  return { ...props.place(region.c0, region.r0), width: `${(region.c1 - region.c0 + 1) * cell.width}px`, height: `${(region.r1 - region.r0 + 1) * cell.height}px` };
});

// A new drawing or a grid of a new size, now or while the view wasn't mounted: the region and the box were of the one
// before.
watch(() => `${project.documentId} ${project.cols} ${project.rows}`, (on) => {
  if (seenOn !== null && on !== seenOn) {
    workspace.cellDataRegion = null;
    workspace.cellDataBox = null;
  }
  seenOn = on;
}, { immediate: true });

// The box: the record at workspace.cellDataBox, of the kind shown.
const opened = computed(() => {
  const at = workspace.cellDataBox, kind = shown.value, found = kind && cellKindFor(kind);
  const record = found && at && recordsOf(project, kind, layer.value)[placeKey(at.col, at.row)];
  return record ? { ...at, kind, def: found.def, record } : null;
});
const close = () => { workspace.cellDataBox = null; };
// It closes when the tool, the tab, the kind or the selected layer changes, or its record goes (an undo, an erase). A tab
// that leaves no ANSI view unmounts this before the watch on shown would run.
watch([shown, layer], close);
onBeforeUnmount(close);
watch(() => !!workspace.cellDataBox && !opened.value, (gone) => { if (gone) close(); });

// The fields as a slider's drag or a color's picking has them, till it commits; null when nothing's being changed.
const edits = ref(null);
const fieldsShown = computed(() => edits.value ?? fieldValues(opened.value.def, opened.value.record));
const declared = computed(() => new Set(opened.value.def.fields.map(({ id }) => id)));
// What JSON makes of a value, or an ellipsis for one too deep for it to write.
const asJson = (value) => {
  try {
    return JSON.stringify(value);
  } catch {
    return '…';
  }
};
const others = computed(() => Object.entries(opened.value.record).filter(([name]) => !declared.value.has(name)).map(([name, value]) => ({ name, text: asJson(value) })));

// The whole record, written on its cell and a wide character's other column: one step.
function write(record) {
  const { col, row, kind } = opened.value, partner = widePartner(project, col, row);
  project.putCellData(kind, layer.value, { [placeKey(col, row)]: record, ...(partner !== null && { [placeKey(partner, row)]: record }) });
}
// The record as stored, with the fields changed: a value that no longer fits its field stays till that field is changed.
// A change heard after the record went (an undo before the box is drawn again) writes nothing.
function commit() {
  const values = edits.value;
  edits.value = null;
  if (!values || !opened.value) return;
  const { def, record } = opened.value, shownNow = fieldValues(def, record);
  write({ ...record, ...Object.fromEntries(Object.entries(values).filter(([id, value]) => value !== shownNow[id])) });
}
// Names are a stranger's text, so a value is put by a computed key and taken out by rest, never set: __proto__ is a name too.
// The button goes with its row, and focus with it: the box takes it, so Escape still reaches the box.
async function remove(name) {
  const { [name]: _gone, ...rest } = opened.value.record; // eslint-disable-line no-unused-vars
  write(rest);
  await nextTick();
  if (boxRef.value && !boxRef.value.contains(document.activeElement)) boxRef.value.focus({ preventScroll: true });
}
function deleteRecord() {
  const { col, row, kind } = opened.value, partner = widePartner(project, col, row);
  project.putCellData(kind, layer.value, { [placeKey(col, row)]: null, ...(partner !== null && { [placeKey(partner, row)]: null }) });
  close();
}

// Add: a name not empty nor a field's, and a value read as JSON when that's a value a record may hold (a list, a number),
// as the text typed otherwise.
const addName = ref(''), addValue = ref('');
const canAdd = computed(() => addName.value !== '' && !declared.value.has(addName.value));
function readValue(text) {
  try {
    const value = JSON.parse(text);
    return goodValue(value) ? value : text;
  } catch {
    return text;
  }
}
function add() {
  if (!canAdd.value) return;
  write({ ...opened.value.record, [addName.value]: readValue(addValue.value) });
  addName.value = addValue.value = '';
}

// Opened on a cell: beside it, flipped to its left or moved up where the view's edge would cut it, with its first field
// focused. Measured again when its rows change (a value added or removed), which changes its height.
const nudge = ref({ left: false, up: 0 });
async function fit() {
  nudge.value = { left: false, up: 0 };
  await nextTick();
  const box = boxRef.value, view = box?.closest('article');
  if (!box || !view) return;
  const b = box.getBoundingClientRect(), v = view.getBoundingClientRect();
  nudge.value = { left: b.right > v.right, up: Math.max(0, Math.min(b.bottom - v.bottom, b.top - v.top)) };
}
const boxStyle = computed(() => {
  const at = opened.value, { cell } = props;
  if (!at || !cell) return null;
  const { left, top } = props.place(nudge.value.left ? at.col : at.col + 1, at.row);
  return { left, top, transform: `translate(${nudge.value.left ? '-100%' : '0'}, ${-nudge.value.up}px)` };
});
watch(() => opened.value && `${opened.value.kind} ${opened.value.col},${opened.value.row}`, async (open) => {
  edits.value = null;
  addName.value = addValue.value = '';
  if (!open) return;
  await nextTick();
  boxRef.value?.querySelector('input, select, button')?.focus({ preventScroll: true });
  fit();
}, { immediate: true });
watch(() => (opened.value ? others.value.length : null), (rows, was) => { if (rows !== null && was !== null) fit(); });
</script>

<template>
  <canvas ref="faint" class="cell-data-overlay faint" data-cell-data-faint></canvas>
  <canvas ref="canvas" class="cell-data-overlay" data-cell-data-overlay></canvas>
  <div v-if="marquee" class="marquee" :style="marquee"></div>
  <!-- Inside the art's viewport, whose press starts a stroke and whose wheel scrolls the art: a press, a touch, a wheel
       or Escape here stays here, so the box scrolls itself. -->
  <div
      v-if="opened && boxStyle" ref="box" v-more class="cell-data-box" role="dialog" tabindex="-1" :aria-label="shownWords(opened.def.name)" :style="boxStyle"
      @pointerdown.stop @mousedown.stop @touchstart.stop @touchmove.stop @touchend.stop @wheel.stop @keydown.esc.stop="close"
  >
    <SolverOptions
        :options="opened.def.fields" :values="fieldsShown" id-prefix="cell-data-box"
        @change="edits = $event" @commit="commit"
    />
    <div v-for="other in others" :key="other.name" class="other">
      <span class="name">{{ other.name }}</span>
      <code class="value">{{ other.text }}</code>
      <button type="button" :aria-label="t('tools.cellData.removeNamed', { name: other.name })" @click="remove(other.name)">{{ t('tools.cellData.remove') }}</button>
    </div>
    <form class="add" @submit.prevent="add">
      <input v-model="addName" type="text" :placeholder="t('tools.cellData.name')" :aria-label="t('tools.cellData.name')" spellcheck="false">
      <input v-model="addValue" type="text" :placeholder="t('tools.cellData.value')" :aria-label="t('tools.cellData.value')" spellcheck="false">
      <button type="submit" :disabled="!canAdd">{{ t('tools.cellData.add') }}</button>
    </form>
    <div class="actions">
      <button type="button" class="danger" @click="deleteRecord">{{ t('tools.cellData.delete') }}</button>
      <button type="button" @click="close">{{ t('tools.cellData.close') }}</button>
    </div>
  </div>
</template>

<style scoped>
canvas.cell-data-overlay {
  position: absolute;
  pointer-events: none;
  z-index: 1001;
}

/* Other layers' records: there to see, not the ones the tool works on. */
canvas.cell-data-overlay.faint {
  opacity: 0.35;
}

.marquee {
  position: absolute;
  box-sizing: border-box;
  pointer-events: none;
  z-index: 1001;
  /* The selection's line: white dashes over black, one pixel, inside the box. */
  border: 1px solid black;
  outline: 1px dashed white;
  outline-offset: -1px;
}

div.cell-data-box {
  position: absolute;
  outline: none;
  z-index: 1002;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 260px;
  max-height: 320px;
  padding: 10px;
  overflow-y: auto;
  box-sizing: border-box;
  background: var(--surface-1);
  border: 1px solid var(--accent);
  border-radius: 8px;
  box-shadow: 0 10px 34px color-mix(in srgb, var(--shadow) 65%, transparent);
}

div.other,
form.add,
div.actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

div.other code.value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

form.add input {
  flex: 1;
  min-width: 0;
}

div.actions {
  justify-content: flex-end;
}
</style>
