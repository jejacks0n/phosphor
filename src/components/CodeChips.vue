<script setup>
// A drawing's codes, drawn over the art while they're shown: a typed code as a chip over its own cells, any other code
// as a chip above the cell it comes before, holding the code's own text (^A standing for the Ctrl-A byte). A kept chip
// pressed without moving opens as a text box, dragged its code moves as far as the chip did, and while a code is being
// placed the next press on the art opens an empty one there.
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import { useEventListener } from '@vueuse/core';
import { useI18n } from 'vue-i18n';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { useDrawingStore } from '@/store/DrawingStore';
import { usePluginStore } from '@/store/PluginStore';
import { findCodeOffer } from '@/plugins/offer';
import { toast } from '@/composables/useToast';
import { cellAt, charRowsOf } from '@/lib/Cells';
import { placeKey, typedCode, typedCodes } from '@/lib/codes';
import { typeTextAt } from '@/composables/useTextTool';

const props = defineProps({
  typed: { type: Array, default: () => [] },   // the typed codes in the cells drawn: { col, row, length, text }
  cell: { type: Object, required: true },      // a cell's size in CSS pixels: { width, height }
  place: { type: Function, required: true },   // (col, row) -> { left, top } of that cell in the overlay
  coordsAt: { type: Function, default: null }, // an event's place in grid pixels (half-cells down), for the presses
  active: { type: Boolean, default: true },     // whether the view they're over is the ANSI tab, the one place they show
});
const { t } = useI18n();
const project = useProjectStore();
const workspace = useWorkspaceStore();
const drawing = useDrawingStore();
const plugins = usePluginStore();

// The box: open at workspace.codeDraft's place, holding what's typed and, when Enter was refused, why. loaded is the
// text it opened with or last took from the record, so it's untouched while draft is still that.
const draft = ref(''), refused = ref(''), root = useTemplateRef('root');
let loaded = '';
const editing = computed(() => (workspace.codeDraft ? placeKey(workspace.codeDraft.col, workspace.codeDraft.row) : null));
const dragging = ref(null); // a kept chip being pressed: { place, pointer, x, y, cols, lines, moved }

const px = (n) => `${n}px`;
const MIN_BOX = 6; // cells
const chips = computed(() => {
  const { width: cw, height: ch } = props.cell;
  const lines = charRowsOf(project.rows), artWidth = project.cols * cw;
  const list = props.typed.map(({ col, row, length, text }) => ({
    key: `typed:${col},${row}`, kind: 'typed', place: `${col},${row}`, text,
    style: { ...props.place(col, row), width: px(length * cw), height: px(ch) },
  }));
  const kept = Object.entries(project.codes).map(([key, { text }]) => [key, text]);
  if (editing.value && !project.codes[editing.value]) kept.push([editing.value, '']);
  for (const [key, text] of kept) {
    const [col, row] = key.split(',').map(Number);
    if (!(col >= 0 && col < project.cols && (row < lines || (row === lines && col === 0)) && row >= 0)) continue;
    const open = key === editing.value;
    const width = (open ? Math.max(MIN_BOX, [...(draft.value || t('codes.boxHint'))].length + 1) : [...text].length) * cw;
    const atEnd = row === lines;
    const above = atEnd ? lines - 1 : row > 0 ? row - 1 : 1; // above its cell, below on the top row, the last row at the end
    const left = atEnd ? artWidth - width : Math.min(col * cw, artWidth - width);
    const origin = props.place(0, above);
    // A stem to its cell from the chip's left edge, which is over that cell unless the chip was pulled in from the right.
    const stem = atEnd || left !== col * cw ? null : row > 0 ? 'down' : 'up';
    const moving = dragging.value?.place === key && dragging.value.moved;
    list.push({
      key: `kept:${key}`, kind: 'kept', place: key, text, open, stem, front: open || moving,
      style: {
        ...origin, left: `${parseFloat(origin.left) + Math.max(0, left)}px`, width: px(width), height: px(ch),
        ...(moving && { transform: `translate(${dragging.value.cols * cw}px, ${dragging.value.lines * ch}px)` }), // where it will land
      },
    });
  }
  return list;
});
const show = computed(() => props.active && project.hasCodes && workspace.codesShown);
// Placing and a drag are the chips' own, so they end when the chips stop being shown (hidden, another tab, codes off).
watch(() => !show.value && (workspace.placingCode || dragging.value), (stale) => {
  if (!stale) return;
  workspace.placingCode = false;
  dragging.value = null;
});
const fontSize = computed(() => `${Math.min(props.cell.height * 0.75, props.cell.width * 1.6)}px`);

// The press is kept from the view (a tool would draw), as the group tag's is (VectorOverlay.vue).
function keep(event) {
  event.stopPropagation();
  event.preventDefault();
}
const cellUnder = (event) => {
  const at = props.coordsAt?.(event);
  return at ? cellAt(at.x, at.y, project.cols, project.rows) : null;
};

// A kept chip's press: followed on the window by its pointer, as GuideRulers.vue follows a guide's. Under DRAG_PX of
// travel at release it opens; past that it's a drag, ended unchanged by Escape. The chip moves by the pointer's travel
// in whole cells and lines, drawn where it will land, and let go its code moves as far from its own place: a sideways
// drag keeps the row, a chip dropped over another's joins it (back where it was when the two can't join), and one
// brought back to where it began moves nothing. In a room only the host does either.
const DRAG_PX = 4;
function press(chip, event) {
  if (chip.open) return event.stopPropagation(); // the box's own press: its caret
  keep(event);
  if (event.button || drawing.hostOnly) return;
  if (workspace.codeDraft) { put(); close({ toArt: false }); } // another box open: what's typed there is kept as leaving keeps it
  dragging.value = { place: chip.place, pointer: event.pointerId, x: event.clientX, y: event.clientY, cols: 0, lines: 0, moved: false };
}
const held = (event) => dragging.value?.pointer === event.pointerId;
function track(event) {
  const d = dragging.value, dx = event.clientX - d.x, dy = event.clientY - d.y;
  d.moved ||= Math.hypot(dx, dy) >= DRAG_PX;
  d.cols = Math.round(dx / props.cell.width);
  d.lines = Math.round(dy / props.cell.height);
}
useEventListener(window, 'pointermove', (event) => { if (held(event)) track(event); });
useEventListener(window, 'pointercancel', (event) => { if (held(event)) dragging.value = null; });
useEventListener(window, 'pointerup', (event) => {
  if (!held(event)) return;
  track(event);
  const d = dragging.value;
  dragging.value = null;
  const [col, row] = d.place.split(',').map(Number);
  if (!d.moved) workspace.codeDraft = { col, row };
  else if (d.cols || d.lines) project.moveCode({ col, row }, { col: col + d.cols, row: row + d.lines });
});
// Escape that ends a drag or calls off placing does only that: taken first, it never reaches the editor's keys (which
// would drop the selection or put the typing cursor away).
useEventListener(window, 'keydown', (event) => {
  if (event.key !== 'Escape' || !show.value || !(dragging.value || workspace.placingCode)) return;
  event.preventDefault();
  event.stopPropagation();
  dragging.value = null;
  workspace.placingCode = false;
}, { capture: true });

// Placing: the next press on the art opens the box at the cell under it. Another button's press does nothing.
function placeAt(event) {
  keep(event);
  if (event.button) return;
  workspace.placingCode = false;
  const cell = cellUnder(event);
  if (cell) workspace.codeDraft = cell;
}

// The box opens with the place's text, focused and picked, and closes by Enter taken, Escape or leaving it. Closing
// clears the draft first, so a blur that follows (the box removed, focus sent to the art) finds nothing open.
const textAt = (place) => project.codes[place]?.text ?? '';
watch(editing, async (place) => {
  if (!place) return;
  draft.value = loaded = textAt(place);
  refused.value = '';
  await nextTick();
  const field = root.value?.querySelector('.code-chip input');
  field?.focus({ preventScroll: true });
  field?.select();
});
// The record at the open place changed (an undo, a host's list): an untouched box takes its text, so leaving it doesn't
// write the old one back.
watch(() => (editing.value ? textAt(editing.value) : null), (text) => {
  if (text !== null && draft.value === loaded) draft.value = loaded = text;
});
function close({ toArt = true } = {}) {
  workspace.codeDraft = null;
  if (toArt) root.value?.closest('article')?.focus({ preventScroll: true });
}
// What's typed: a code typed in the art alone (@ALIAS@), which a new box types into the cells from its place when the
// row has room and a kept chip's refuses; anything else read as the code it means (typedCode), the store deciding.
// true, false (typing refused, which says why), or why not ('noRoom', 'typedInArt', or setCode's).
function isTypedCode(text) {
  const found = typedCodes(text);
  return found.length === 1 && found[0].length === text.length;
}
function put() {
  const { col, row } = workspace.codeDraft, text = draft.value.trim();
  if (!isTypedCode(text)) return project.setCode(col, row, typedCode(draft.value));
  if (project.codes[placeKey(col, row)]) return 'typedInArt';
  if (col + text.length > project.cols) return 'noRoom';
  return typeTextAt(project, workspace, col, row, text);
}
function enter(event) {
  if (event.isComposing || !workspace.codeDraft) return; // confirming an IME's word, not the code
  event.preventDefault();
  const result = put();
  if (['refused', 'full', 'noRoom', 'typedInArt'].includes(result)) return void (refused.value = t(`codes.${result}`));
  if (result === false) return; // typing refused, which says why
  const code = { col: workspace.codeDraft.col, row: workspace.codeDraft.row, text: typedCode(draft.value) };
  close();
  if (result === 'noFormat') offerFormat(code);
}
// A code no format on offer keeps: the plugin that would keep it is offered (PluginOffer), which sets it once it's on.
async function offerFormat(code) {
  const offer = await findCodeOffer(plugins);
  if (offer.kind === 'none') toast(t('codes.noFormat'));
  else workspace.pluginOffer = { code, offer };
}
// Leaving keeps a text the drawing takes, and otherwise the record is as it was. Focus going to another field stays there.
// A box already closed or another one open since (its blur can come late, as it's taken away) leaves nothing.
function leave(place, event) {
  if (editing.value !== place) return;
  put();
  close({ toArt: !event.relatedTarget });
}
</script>

<template>
  <div v-if="show" ref="root" class="code-chips" :style="{ fontSize }">
    <div v-for="c in chips" :key="c.key" class="code-chip" :class="[c.kind, c.stem && `stem-${c.stem}`, { front: c.front }]" :data-place="c.place" :style="c.style"
         :title="c.kind === 'kept' ? drawing.hostOnly : null"
         @pointerdown="press(c, $event)" @mousedown.stop @touchstart.stop @touchmove.stop @touchend.stop @touchcancel.stop>
      <template v-if="c.open">
        <input
            v-model="draft" maxlength="256" :aria-label="t('codes.boxLabel')" :placeholder="t('codes.boxHint')"
            autocomplete="off" autocapitalize="off" spellcheck="false"
            @input="refused = ''" @keydown.enter="enter" @keydown.esc.prevent.stop="close()" @blur="leave(c.place, $event)"
        >
        <div v-if="refused" class="refused" role="alert">{{ refused }}</div>
      </template>
      <template v-else>
        <span v-for="(ch, i) in [...c.text]" :key="i" :style="{ width: `${props.cell.width}px` }">{{ ch }}</span>
      </template>
    </div>
    <div v-if="workspace.placingCode" class="code-place" @pointerdown="placeAt" @mousedown.stop @touchstart.stop @touchmove.stop @touchend.stop @touchcancel.stop></div>
  </div>
</template>

<style scoped>
.code-chips {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.code-chip {
  position: absolute;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  background: #ff9a1f;
  color: #000;
  box-shadow: inset 0 0 0 1px #000; /* an edge that takes no room: each character stays over its own cell */
  font-family: 'JetBrains Mono', monospace;
  line-height: 1;
  white-space: pre;
  overflow: visible;
  z-index: 1002; /* above the text cursor's */
}

.code-chip.front {
  z-index: 1003; /* the one being edited or dragged, over the chips it covers */
}

.code-chip span {
  flex: none;
  text-align: center;
}

.code-chip.typed {
  pointer-events: none;
}

.code-chip.kept {
  pointer-events: auto;
  cursor: grab;
  touch-action: none;
}

/* A stem from a kept chip's corner to the cell it comes before: down to it, or up from below on the top row. */
.code-chip.stem-down::after,
.code-chip.stem-up::after {
  content: '';
  position: absolute;
  left: 0;
  width: 1px;
  height: 3px;
  background: #000;
}

.code-chip.stem-down::after {
  top: calc(100% - 1px);
}

.code-chip.stem-up::after {
  bottom: calc(100% - 1px);
}

.code-chip input {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-width: 0;
  margin: 0;
  padding: 0 2px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  outline: none;
  cursor: text;
}

.refused {
  position: absolute;
  left: 0;
  top: calc(100% + 3px);
  padding: 2px 6px;
  background: #000;
  color: #fff;
  border: 1px solid #ff9a1f;
  font-family: var(--ui-font-family, system-ui), sans-serif;
  font-size: 12px;
  line-height: 1.3;
  white-space: nowrap;
}

.code-place {
  position: absolute;
  inset: 0;
  pointer-events: auto;
  cursor: crosshair;
  z-index: 1004; /* over the chips: the next press is the place */
}
</style>
