<script setup>
// A drawing's codes, drawn over the art while they're shown: a typed code as a chip over its own cells, any other code
// (a kept one, or a pipe color the color list caught up to the art gives) as a chip above the cell it comes before, holding the code's own text (^A standing for the Ctrl-A byte), on a pole
// at that cell's left edge; the cell is lit while the chip is pointed at, open or dragged. A kept chip pressed without
// moving opens as a text box, dragged its code moves as far as the chip did, and while a code is being
// placed the next press on the art opens an empty one there. A color chip follows the art: a press on it is the art's.
// At a kept chip's place it's a part of its own beside the kept chip, which stays as 2a draws it.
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
import { isPipeColors, kindOfCode, placeKey, typedCode } from '@/lib/codes';
import { typeTextAt } from '@/composables/useTextTool';
import ColorChips from '@/components/ColorChips.vue';
import { useTouchHold } from '@/composables/useTouchHold';

const props = defineProps({
  typed: { type: Array, default: () => [] },   // the typed codes in the cells drawn: { col, row, length, text }
  colors: { type: Array, default: () => [] },  // the color chips to draw: { col, row, text }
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

const hovered = ref(null); // the place of the kept chip pointed at with no button down

const px = (n) => `${n}px`;
const MIN_BOX = 6; // cells
// A kept chip's pole: orange a quarter of a cell wide (never under 2 pixels) with a dark edge on each side.
const poleWidth = computed(() => Math.max(2, Math.round(props.cell.width / 4)) + 2);
// A color chip's: a thin line, orange a tenth of a cell wide (never under a pixel) with a dark pixel on its cell's side.
const thinWidth = computed(() => Math.max(1, Math.round(props.cell.width / 10)) + 1);
// Where a kept code's place is drawn: the cell it comes before, its pole on that cell's left edge; or, for the end of
// the screen, the last cell, its pole on that cell's right edge. Null off the grid. pole: its pole's width, a kept chip's unless given.
function mark(col, row, pole = poleWidth.value) {
  const { width: cw, height: ch } = props.cell, lines = charRowsOf(project.rows), end = row === lines && col === 0;
  if (!end && !(col >= 0 && col < project.cols && row >= 0 && row < lines)) return null;
  const at = end ? props.place(project.cols - 1, lines - 1) : props.place(col, row);
  const left = end ? `${parseFloat(at.left) + cw - pole}px` : at.left;
  return { end, cell: { ...at, width: px(cw), height: px(ch) }, pole: { left, top: at.top, width: px(pole), height: px(ch) } };
}
// Where a chip with no cell of its own stands, width px wide: above its cell, below it on the top row, pulled in from the
// right edge to stay inside, and at the end of the screen beside its pole on the last cell's right edge. Its top, its
// left in the overlay and how its pole joins it: at its bottom (the chip above), its top (below) or its right (the end).
function flag(col, row, width) {
  const lines = charRowsOf(project.rows), artWidth = project.cols * props.cell.width, atEnd = row === lines;
  const origin = props.place(0, atEnd ? lines - 1 : row > 0 ? row - 1 : 1);
  const left = atEnd ? artWidth - width - poleWidth.value : Math.min(col * props.cell.width, artWidth - width);
  return { top: origin.top, left: parseFloat(origin.left) + Math.max(0, left), join: atEnd ? 'end' : row > 0 ? 'down' : 'up' };
}
// The color codes in view by place, and the kept chips' places that have one, a space apart: those are drawn as parts
// beside the kept chips, but for one being dragged (its color chip a small one at its cell meanwhile). A string, so the
// small chips aren't worked out again while it's the same.
const colorAt = computed(() => new Map(props.colors.map(({ col, row, text }) => [placeKey(col, row), text])));
const joined = computed(() => {
  if (!project.kinds.includes('ctrlA')) return '';
  const moved = dragging.value?.moved && dragging.value.place;
  return Object.keys(project.codes).filter((key) => key !== moved && colorAt.value.has(key)).join(' ');
});
const chips = computed(() => {
  const { width: cw, height: ch } = props.cell;
  const lines = charRowsOf(project.rows);
  const list = props.typed.map(({ col, row, length, text }) => ({
    key: `typed:${col},${row}`, kind: 'typed', place: `${col},${row}`, text,
    style: { ...props.place(col, row), width: px(length * cw), height: px(ch) },
  }));
  // The kept list's chips while ctrlA is on; a box opened is there either way (setting it turns ctrlA on).
  const kept = project.kinds.includes('ctrlA') ? Object.entries(project.codes).map(([key, { text }]) => [key, text]) : [];
  if (editing.value && !kept.some(([key]) => key === editing.value)) kept.push([editing.value, '']);
  for (const [key, text] of kept) {
    const [col, row] = key.split(',').map(Number);
    if (!(col >= 0 && col < project.cols && (row < lines || (row === lines && col === 0)) && row >= 0)) continue;
    const open = key === editing.value;
    const width = (open ? Math.max(MIN_BOX, [...(draft.value || t('codes.boxHint'))].length + 1) : [...text].length) * cw;
    const { top, left, join } = flag(col, row, width);
    const moving = dragging.value?.place === key && dragging.value.moved;
    // Dragged, the pole is at the cell the code will land on.
    const d = dragging.value?.place === key ? dragging.value : null;
    const at = mark(col + (d?.cols ?? 0), row + (d?.lines ?? 0));
    const pole = at && { style: at.pole, join: at.end ? 'end' : join === 'up' ? 'up' : 'down' };
    list.push({
      key: `kept:${key}`, kind: 'kept', place: key, text, open, pole, cell: at, front: open || moving || (hovered.value === key && !dragging.value),
      style: {
        top, left: px(left), width: px(width), height: px(ch),
        ...(moving && { transform: `translate(${dragging.value.cols * cw}px, ${dragging.value.lines * ch}px)` }), // where it will land
      },
    });
  }
  return list;
});
// A color chip at a kept chip's place: a part of its own at the kept chip's size, touching it, after it where that fits
// inside the art's right edge, else before it, and where neither end has room at the art's left edge, under what's there.
// Behind every kept chip and box, but in front with its own kept chip while that one's pointed at with no button down.
// One a touch began on stays in the page until the touch ends, as a small one does.
const parts = computed(() => {
  const ends = new Set(joined.value.split(' ')), x0 = parseFloat(props.place(0, 0).left), right = x0 + project.cols * props.cell.width;
  return chips.value.flatMap((c) => {
    if (c.kind !== 'kept' || !ends.has(c.place)) return [];
    const text = colorAt.value.get(c.place), width = [...text].length * props.cell.width;
    const start = parseFloat(c.style.left), end = start + parseFloat(c.style.width);
    const left = end + width <= right ? end : Math.max(x0, start - width);
    return [{ key: `part:${c.place}`, place: c.place, text, front: hovered.value === c.place && !dragging.value, style: { top: c.style.top, left: px(left), width: px(width), height: c.style.height } }];
  });
});
const { drawn: drawnParts, hold, letGo } = useTouchHold(() => parts.value);
// The small color chips: half a cell high, their text at half the size, in the lower half of the row above the cell (the
// upper half of the row below, on the top row; the end of the screen's in the last row's, beside its pole), so no two
// rows' share room. One is never wider than the room to the next on its row nor under a cell wide: its text is squeezed
// to fit, and shown whole while it's pointed at. Those drawn as parts beside kept chips aren't among them. A kept chip
// lies over the small ones it reaches, as it does the art.
const colorChips = computed(() => {
  const { width: cw, height: ch } = props.cell, list = props.colors, ends = new Set(joined.value.split(' '));
  const x0 = parseFloat(props.place(0, 0).left), right = x0 + project.cols * cw;
  return list.flatMap(({ col, row, text }, i) => {
    const at = mark(col, row, thinWidth.value), place = placeKey(col, row), full = ([...text].length * cw) / 2;
    if (!at || ends.has(place)) return [];
    const { top: band, join } = flag(col, row, 0), next = list[i + 1];
    const start = x0 + col * cw, stop = at.end ? right - thinWidth.value : next?.row === row ? x0 + next.col * cw : right;
    const width = Math.max(cw, at.end ? full : Math.min(full, stop - start)), left = at.end ? stop - width : start;
    return [{
      key: `color:${place}`, place, text, cell: at, pole: { style: at.pole, join }, grow: join === 'up' ? 'down' : 'up',
      squeeze: { width: px(full), ...(full > width && { transform: `scaleX(${+(width / full).toFixed(4)})` }) },
      style: { top: px(parseFloat(band) + (join === 'up' ? 0 : ch / 2)), left: px(left), width: px(width), height: px(ch / 2) },
    }];
  });
});
// The small color chip pointed at with no button down (a stroke passing over them shows none), by its key: shown whole,
// at the art's size, growing from its own left edge away from its cell, pulled in at the art's right edge as a kept chip
// is. One element, apart from the chips.
const pointed = ref(null);
const pointedChip = computed(() => (pointed.value ? colorChips.value.find((c) => c.key === pointed.value) : null));
const whole = computed(() => {
  const c = pointedChip.value;
  if (!c) return null;
  const { width: cw, height: ch } = props.cell, width = [...c.text].length * cw;
  const x0 = parseFloat(props.place(0, 0).left), top = parseFloat(c.style.top) - (c.grow === 'up' ? ch / 2 : 0);
  const left = Math.max(x0, Math.min(parseFloat(c.style.left), x0 + project.cols * cw - width));
  return { text: c.text, style: { left: px(left), top: px(top), width: px(width), height: px(ch) } };
});
// The cell lit: the one the chip being dragged will land on, the open box's, the kept chip's pointed at, or the small
// color chip's.
const lit = computed(() => {
  const place = dragging.value?.place ?? editing.value ?? hovered.value;
  return place ? chips.value.find((c) => c.kind === 'kept' && c.place === place)?.cell : pointedChip.value?.cell;
});
// Shown while the drawing has codes, and on one with none while a code is being placed or its box is open (the code
// kept turns its kind on).
const show = computed(() => props.active && workspace.codesShown && (project.hasCodes || workspace.placingCode || !!workspace.codeDraft));
// Placing and a drag are the chips' own, so they end when the chips stop being shown (hidden, another tab, codes off).
watch(() => !show.value && (workspace.placingCode || dragging.value || hovered.value || pointed.value), (stale) => {
  if (!stale) return;
  hovered.value = pointed.value = null; // its chip went without a pointerleave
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
  if (d.moved) hovered.value = null; // its chip is drawn anew where it lands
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
// What's typed: one whole code of a text kind (@ALIAS@, %UN), which a new box types into the cells from its place when
// the row has room, turning its kind on, and a kept chip's refuses; a pipe color, refused (it's painted); anything else
// read as the code it means (typedCode), the store deciding (setCode turns ctrlA on).
// true, false (typing refused, which says why), or why not ('noRoom', 'typedInArt', 'color', or setCode's).
function put() {
  const { col, row } = workspace.codeDraft, text = draft.value.trim(), kind = kindOfCode(text);
  if (kind) {
    if (project.codes[placeKey(col, row)]) return 'typedInArt';
    if (col + text.length > project.cols) return 'noRoom';
    return typeTextAt(project, workspace, col, row, text, { kind });
  }
  if (isPipeColors(text)) return 'color';
  return project.setCode(col, row, typedCode(draft.value));
}
function enter(event) {
  if (event.isComposing || !workspace.codeDraft) return; // confirming an IME's word, not the code
  event.preventDefault();
  const result = put();
  if (['refused', 'full', 'noRoom', 'typedInArt', 'color'].includes(result)) return void (refused.value = t(`codes.${result}`));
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
    <div v-if="lit" class="code-cell" :class="{ end: lit.end }" :style="lit.cell"></div>
    <!-- Back to front: the small color chips, the color parts beside kept chips, the kept chips. A part takes no press
         (it goes on to the art) and is kept from a screen reader, as a small one is. -->
    <ColorChips :chips="colorChips" :half="props.cell.width / 2" @point="pointed = $event"/>
    <div v-for="c in drawnParts" :key="c.key" class="code-chip color part" :class="{ front: c.front, gone: c.gone }" :data-place="c.place" :style="c.style" aria-hidden="true"
         @touchstart="hold(c, $event)" @touchend="letGo" @touchcancel="letGo">
      <span v-for="(ch, i) in [...c.text]" :key="i" :style="{ width: `${props.cell.width}px` }">{{ ch }}</span>
    </div>
    <div v-for="c in chips" :key="c.key" class="code-chip" :class="[c.kind, { front: c.front }]" :data-place="c.place" :style="c.style"
         :title="c.kind === 'kept' ? drawing.hostOnly : null"
         @pointerenter="$event.buttons || (hovered = c.place)" @pointerleave="hovered = null"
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
    <div v-if="whole" class="code-whole" :style="whole.style" aria-hidden="true">
      <span v-for="(ch, i) in [...whole.text]" :key="i" :style="{ width: `${props.cell.width}px` }">{{ ch }}</span>
    </div>
    <template v-for="c in chips" :key="`pole:${c.key}`">
      <div v-if="c.pole" class="code-pole" :class="[`join-${c.pole.join}`, { front: c.front }]" :data-place="c.place" :style="c.pole.style"></div>
    </template>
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
  pointer-events: none; /* a point or a touch lands on the chip itself */
}

.code-chip.typed {
  pointer-events: none;
}

.code-chip.kept {
  pointer-events: auto;
  cursor: grab;
  touch-action: none;
}

/* A color part beside a kept chip: pointed at, a press goes on to the art. */
.code-chip.part {
  pointer-events: auto;
}

.code-chip.part.gone {
  visibility: hidden; /* a touch is still on it: it stays in the page until the touch ends */
}

/* A small color chip pointed at (ColorChips.vue), shown whole at the art's size in front of the chips around it. */
.code-whole {
  position: absolute;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  background: #ff9a1f;
  color: #000;
  box-shadow: inset 0 0 0 1px #000;
  font-family: 'JetBrains Mono', monospace;
  line-height: 1;
  white-space: pre;
  pointer-events: none;
  z-index: 1003;
}

.code-whole span {
  flex: none;
  text-align: center;
}

/* A kept chip's pole, on the edge of the cell its code comes before: the chip's orange, its dark edge on the sides the
   chip's isn't, and over the chip's edge where the two meet (::before), so they're one shape: a flag on its pole. */
.code-pole {
  position: absolute;
  box-sizing: border-box;
  background: #ff9a1f;
  pointer-events: none;
  z-index: 1002;
}

.code-pole.front {
  z-index: 1003;
}

.code-pole::before {
  content: '';
  position: absolute;
  background: #ff9a1f;
}

.code-pole.join-down {
  box-shadow: inset 1px 0 #000, inset -1px 0 #000, inset 0 -1px #000;
}

.code-pole.join-down::before {
  inset: -1px 1px auto;
  height: 1px;
}

.code-pole.join-up {
  box-shadow: inset 1px 0 #000, inset -1px 0 #000, inset 0 1px #000;
}

.code-pole.join-up::before {
  inset: auto 1px -1px;
  height: 1px;
}

.code-pole.join-end {
  box-shadow: inset -1px 0 #000, inset 0 1px #000, inset 0 -1px #000;
}

.code-pole.join-end::before {
  inset: 1px auto 1px -1px;
  width: 1px;
}

/* The cell a kept chip's code comes before, lit while the chip is pointed at, open or dragged: an orange ring just
   inside its edge between dark ones, so it shows on any color; at the end of the screen, its right edge. */
.code-cell {
  position: absolute;
  box-sizing: border-box;
  box-shadow: 0 0 0 1px #000, inset 0 0 0 1px #ff9a1f, inset 0 0 0 2px #000;
  pointer-events: none;
  z-index: 1002;
}

.code-cell.end {
  box-shadow: 1px 0 #000, inset -1px 0 #ff9a1f, inset -2px 0 #000;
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
