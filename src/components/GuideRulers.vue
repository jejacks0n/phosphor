<script setup>
import { computed, ref, useTemplateRef, watch, watchEffect } from 'vue';
import { useI18n } from 'vue-i18n';
import { useEventListener, useMutationObserver, useResizeObserver } from '@vueuse/core';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { charRowsOf } from '@/lib/Cells';
import { cellCount, guideLabel, rulerMarks, shownZero, snapHalf } from '@/lib/rulers';
import { CHECK_ICON, MORE_ICON } from '@/lib/icons';
import { commandContext, keyOf, runCommand } from '@/lib/commands';
import DropdownMenu from '@/components/DropdownMenu.vue';

// The character rulers along the view's top and left, and the guides across it, over the view (box) whatever
// it's scrolled to. They count characters on every view; zero and the guides are in characters from the top
// left (whole: an edge, half: a middle). The rulers take the pointer with any tool, so it's never a tool's over them:
// the pink triangle moves that ruler's zero and the corner both. Guides are placed and moved only with the Hand (or
// Space held): out of a ruler comes a guide, and one let go on a ruler or off the view goes. Nothing here changes the store until a
// drag is let go. The corner is a ⋯ menu too: Reset positions and Mirror mode.
const props = defineProps({
  box: { type: Object, required: true },        // the view's client box, fixed (EditorViewport's overArt)
  root: { type: Object, default: null },        // the scrolling element
  display: { type: Object, default: null },     // the element cells are measured against
  unit: { type: Object, required: true },       // { x, y }: CSS px per grid pixel (a character is x by 2y)
  coordsAt: { type: Function, required: true }, // (event) => { x, y } in fractional grid pixels, or null
  hover: { type: Object, default: null },       // { col, row }: the character under the pointer, or null
});
const emit = defineEmits(['drag']);   // (true | false): a drag out of a ruler, the corner or a guide is under way
const project = useProjectStore();
const workspace = useWorkspaceStore();
const { t } = useI18n();
const overlay = useTemplateRef('overlay');
const topRuler = useTemplateRef('top');
const leftRuler = useTemplateRef('left');

const TOP = 20, LEFT = 30;   // the rulers' thickness, in CSS px
const NEAR_ZERO = 8;         // how close to a triangle a press grabs zero

const moved = ref(0);   // the view scrolled, resized or zoomed, or the theme changed: everything is placed again
const bump = () => { moved.value++; };
useEventListener(() => props.root, 'scroll', bump, { passive: true });
useResizeObserver(() => props.root, bump);
useResizeObserver(() => props.display, bump);
useMutationObserver(document.documentElement, bump, { attributeFilter: ['data-theme'] });

const isHand = computed(() => workspace.activeTool === 'hand');
const cols = computed(() => project.cols);
const rows = computed(() => charRowsOf(project.rows));
const cellsOf = (axis) => (axis === 'x' || axis === 'v' ? cols.value : rows.value);   // 'v' guides lie along columns

// The drag under way, by one pointer: { kind: 'guide', axis: 'v' | 'h', index (null: a new one), offset, pos (null: off the art) },
// { kind: 'zero', axis: 'x' | 'y', offset, zero } or { kind: 'corner', zero }, with the pointer at client and
// zero as it showed when the press began (shown).
const drag = ref(null);
watch(() => !!drag.value, (on) => emit('drag', on));   // the view's tool shows nothing meanwhile

// Zero as drawn and counted: a zero being dragged where it is, and past the drawing's edge at the edge.
const zero = computed(() => {
  const z = { ...workspace.rulerZero, ...drag.value?.zero };
  return { x: shownZero(z.x, cols.value), y: shownZero(z.y, rows.value) };
});

// Where the drawing's top-left corner is, in px from the box's.
const origin = computed(() => {
  void moved.value, props.unit, props.box, cols.value, rows.value;
  const { root, display } = props;
  if (!root || !display) return null;
  const seen = root.getBoundingClientRect(), at = display.getBoundingClientRect();
  return { x: at.left - seen.left + display.clientLeft, y: at.top - seen.top + display.clientTop };
});
const sizeOf = (axis) => (axis === 'x' || axis === 'v' ? props.unit.x : 2 * props.unit.y);   // a character's px along an axis
const pxOf = (axis, pos) => (axis === 'x' || axis === 'v' ? origin.value.x : origin.value.y) + pos * sizeOf(axis);

// The guides shown: those on the drawing, one being dragged where it would land (hidden off the art), a new one.
const lines = computed(() => {
  if (!origin.value) return [];
  const d = drag.value?.kind === 'guide' ? drag.value : null;
  const all = workspace.guides.map((g, index) => (d?.index === index ? { ...g, index, pos: d.pos, ghost: true } : { ...g, index }));
  if (d && d.index === null && d.pos !== null) all.push({ axis: d.axis, pos: d.pos, index: null, ghost: true });
  return all.filter((g) => g.pos === null || g.pos <= cellsOf(g.axis)).map((g) => ({
    ...g,
    style: g.pos === null ? null : g.axis === 'v' ? { left: `${pxOf('v', g.pos) - 5}px` } : { top: `${pxOf('h', g.pos) - 5}px` },
  }));
});

// Each ruler's moving label: the hovered character's count from zero, at its middle.
const pills = computed(() => {
  const hover = props.hover;
  if (!hover || drag.value || !origin.value) return null;
  return {
    top: { text: guideLabel(cellCount(hover.col, zero.value.x)), style: { left: `${pxOf('x', hover.col + 0.5)}px` } },
    left: { text: guideLabel(cellCount(hover.row, zero.value.y)), style: { top: `${pxOf('y', hover.row + 0.5)}px` } },
  };
});

// Where zero is, in the 1-based columns and rows used everywhere else: on one, between two, or at an edge.
function zeroText(axis, z) {
  const kind = axis === 'x' ? 'Column' : 'Row';
  if (z % 1) return t(`rulers.zeroOn${kind}`, { n: Math.floor(z) + 1 });
  if (z === 0) return t(`rulers.zeroBefore${kind}`, { n: 1 });
  if (z === cellsOf(axis)) return t(`rulers.zeroAfter${kind}`, { n: z });
  return t(`rulers.zeroBetween${kind}s`, { a: z, b: z + 1 });
}

// The label beside the pointer while dragging, and the dashed zero lines. A finger's (or a pen's, the hand under it) is
// above it, clear of the fingertip, centered on it but kept on the screen at its edges; a mouse's is below and right.
const ABOVE = 44;   // px from the touch to the label's foot
const dragPill = computed(() => {
  const d = drag.value;
  if (!d?.client) return null;
  let text;
  if (d.kind === 'guide') text = d.pos !== null ? guideLabel(d.pos - zero.value[d.axis === 'v' ? 'x' : 'y']) : d.index !== null ? t('rulers.remove') : null;
  else if (d.kind === 'zero') text = zeroText(d.axis, zero.value[d.axis]);
  else text = `${zeroText('x', zero.value.x)} · ${zeroText('y', zero.value.y)}`;
  const { x, y } = d.client;
  const style = d.touch
    ? { left: `${x}px`, top: `max(24px, ${y - ABOVE}px)`, transform: `translate(clamp(${-x}px, -50%, calc(100vw - ${x}px - 100%)), -100%)` }
    : { left: `${x + 14}px`, top: `${y + 14}px` };
  return text && { text, zeroing: d.kind !== 'guide', style };
});
const zeroLines = computed(() => {
  const d = drag.value;
  if (!origin.value || (d?.kind !== 'zero' && d?.kind !== 'corner')) return [];
  return (d.kind === 'corner' ? ['x', 'y'] : [d.axis]).map((axis) => (axis === 'x'
    ? { axis: 'v', style: { left: `${pxOf('x', zero.value.x)}px` } }
    : { axis: 'h', style: { top: `${pxOf('y', zero.value.y)}px` } }));
});

// A pointer's place in characters along an axis.
function cellsAt(event, axis) {
  const at = props.coordsAt(event);
  return at && (axis === 'x' || axis === 'v' ? at.x : at.y / 2);
}
// Over a ruler, or off the view.
function offArt(event) {
  const r = overlay.value.getBoundingClientRect();
  const x = event.clientX - r.left, y = event.clientY - r.top;
  return x < LEFT || y < TOP || x >= r.width || y >= r.height;
}
function nearZero(axis, event) {
  const r = overlay.value.getBoundingClientRect();
  return origin.value && Math.abs((axis === 'x' ? event.clientX - r.left : event.clientY - r.top) - pxOf(axis, zero.value[axis])) <= NEAR_ZERO;
}
// The pointer over a ruler ({ axis, clientX, clientY }), so its triangle shows a hand: open over it, closed while
// it's dragged.
const overRuler = ref(null);
const grabbing = (axis) => drag.value?.kind === 'zero' && drag.value.axis === axis;
const grab = (axis) => !drag.value && overRuler.value?.axis === axis && nearZero(axis, overRuler.value);
const hoverRuler = (axis, { clientX, clientY }) => { overRuler.value = { axis, clientX, clientY }; };

// Mirror mode from the corner's menu, as Alt+M has it (its toast too).
const toggleMirror = () => runCommand('edit.mirror', commandContext(project, workspace));
const mirrorKey = computed(() => keyOf('edit.mirror'));

// The press is kept from the view, so the view's focus is taken here, as a press on it would: a toolbar field
// (the Rulers checkbox) kept would swallow the tool keys.
// The left button's press is the rulers' (keep), and the middle button's goes on to the view, which pans, as over the art.
function keep(event) {
  if (event.button) return false;
  event.stopPropagation();
  event.preventDefault();
  return true;
}
function start(event, d) {
  if (!keep(event)) return;
  props.root?.focus({ preventScroll: true });
  drag.value = { ...d, client: null, shown: { ...zero.value }, pointer: event.pointerId, touch: event.pointerType === 'touch' || event.pointerType === 'pen' };
}
// A ruler: its triangle drags zero, anywhere else, with the Hand, a new guide (out of the top ruler a horizontal one);
// with another tool nothing, but the press is still the ruler's, so it draws nothing either.
function pressRuler(axis, event) {
  if (nearZero(axis, event)) start(event, { kind: 'zero', axis, offset: (cellsAt(event, axis) ?? 0) - zero.value[axis], zero: null });
  else if (isHand.value) start(event, { kind: 'guide', axis: axis === 'x' ? 'h' : 'v', index: null, offset: 0, pos: null });
  else keep(event);
}
// A guide is held where it was grabbed, so a press alone doesn't move it.
function pressGuide(guide, event) {
  start(event, { kind: 'guide', axis: guide.axis, index: guide.index, offset: (cellsAt(event, guide.axis) ?? guide.pos) - guide.pos, pos: guide.pos });
}

function track(event) {
  const d = drag.value;
  d.client = { x: event.clientX, y: event.clientY };
  if (d.kind === 'corner') {
    const x = cellsAt(event, 'x'), y = cellsAt(event, 'y');
    if (x !== null) d.zero = { x: snapHalf(x, cols.value), y: snapHalf(y, rows.value) };
    return;
  }
  const at = cellsAt(event, d.axis);
  if (at === null) return;
  const pos = snapHalf(at - d.offset, cellsOf(d.axis));
  if (d.kind === 'zero') d.zero = { [d.axis]: pos };
  else d.pos = offArt(event) ? null : pos;
}
// The drag goes on whatever the tool is by now (Space let go mid-drag), and ends where it's let go: the corner
// only where it was dragged to, so a click (or a double-click) on it moves nothing. Another finger is ignored.
const held = (event) => drag.value?.pointer === event.pointerId;
useEventListener(window, 'pointermove', (event) => { if (held(event)) track(event); });
useEventListener(window, 'pointercancel', (event) => { if (held(event)) drag.value = null; });
useEventListener(window, 'pointerup', (event) => {
  if (!held(event)) return;
  const d = drag.value;
  if (d.kind !== 'corner') track(event);
  drag.value = null;
  if (d.kind === 'zero') hoverRuler(d.axis, event);   // the triangle came along under the pointer
  if (d.kind === 'guide') {
    if (d.index !== null && !workspace.guides[d.index]) return;   // the drawing changed under the drag
    if (d.index === null) { if (d.pos !== null) workspace.addGuide(d.axis, d.pos); }
    else if (d.pos === null) workspace.removeGuide(d.index);
    else if (d.pos !== workspace.guides[d.index].pos) workspace.moveGuide(d.index, d.pos);
    return;
  }
  // A zero left where it showed stays as it's kept, even past the drawing's edge (it shows at the edge).
  for (const [axis, pos] of Object.entries(d.zero ?? {})) if (pos !== d.shown[axis] && pos !== workspace.rulerZero[axis]) workspace.setRulerZero(axis, pos);
});

// One ruler on its canvas: the drawing's span, the hovered character, the ticks and labels, the guides' ticks
// and zero's triangle (with a "0" beside it on an edge). Colors are the theme's.
function paint(canvas, axis) {
  if (!canvas || !origin.value) return;
  const top = axis === 'x';
  const W = top ? parseFloat(props.box.width) - LEFT : LEFT, H = top ? TOP : parseFloat(props.box.height) - TOP;
  if (!(W > 0 && H > 0)) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const css = getComputedStyle(canvas), color = (name) => css.getPropertyValue(name).trim();
  const size = sizeOf(axis), cells = cellsOf(axis), z = zero.value[axis];
  const start = pxOf(axis, 0) - (top ? LEFT : TOP), length = top ? W : H, thick = top ? H : W;
  const band = (from, span) => (top ? ctx.fillRect(from, 0, span, H) : ctx.fillRect(0, from, W, span));
  const tick = (p, l) => (top ? ctx.fillRect(Math.round(p), H - l, 1, l) : ctx.fillRect(W - l, Math.round(p), l, 1));

  ctx.fillStyle = color('--surface-1');
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = color('--surface-3');
  band(start, cells * size);
  const hovered = props.hover && !drag.value ? props.hover[top ? 'col' : 'row'] : null;
  if (hovered !== null) {
    ctx.fillStyle = color('--accent');
    ctx.globalAlpha = 0.45;
    band(start + hovered * size, size);
    ctx.globalAlpha = 1;
  }
  const marks = rulerMarks({ cells, zero: z, size, start, length, gap: top ? 28 : 14 });   // a row's label needs less room than a column's
  ctx.fillStyle = color('--text-muted');
  for (const p of marks.edges) tick(p, 4);
  for (const p of marks.fives) tick(p, thick * 0.38);
  for (const p of marks.tens) tick(p, thick * 0.55);
  ctx.fillStyle = color('--text');
  ctx.font = '600 9px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = top ? 'center' : 'left';
  for (const { at, text } of marks.labels) top ? ctx.fillText(text, at, 6) : ctx.fillText(text, 2, at);
  ctx.fillStyle = color('--guide');
  for (const g of lines.value) if (g.pos !== null && (g.axis === 'v') === top) tick(start + g.pos * size, thick);
  const zp = start + z * size;
  ctx.fillStyle = color('--accent-hot');
  ctx.beginPath();
  if (top) { ctx.moveTo(zp - 6, 0); ctx.lineTo(zp + 6, 0); ctx.lineTo(zp, 9); }
  else { ctx.moveTo(0, zp - 6); ctx.lineTo(0, zp + 6); ctx.lineTo(9, zp); }
  ctx.fill();
  if (z % 1 === 0) {
    ctx.textAlign = 'left';
    top ? ctx.fillText('0', zp + 7, 6) : ctx.fillText('0', 11, zp);
  }
  ctx.fillStyle = color('--border');
  top ? ctx.fillRect(0, H - 1, W, 1) : ctx.fillRect(W - 1, 0, 1, H);
}
watchEffect(() => {
  paint(topRuler.value, 'x');
  paint(leftRuler.value, 'y');
}, { flush: 'post' });
</script>

<template>
  <div v-if="workspace.rulers" ref="overlay" class="guide-rulers" data-help="rulers-guides" :class="{ hand: isHand }" :style="[box, { '--ruler-opacity': workspace.rulerOpacity / 100 }]">
    <div
        v-for="g in lines"
        :key="g.index ?? 'new'"
        class="guide"
        :class="[g.axis, { ghost: g.ghost }]"
        :data-index="g.index ?? undefined"
        :hidden="g.pos === null"
        :style="g.style"
        :title="t('rulers.guideTitle')"
        @pointerdown="pressGuide(g, $event)"
        @mousedown.stop
        @touchstart.stop
    ></div>
    <div v-for="line in zeroLines" :key="line.axis" class="ruler-zero" :class="line.axis" :style="line.style"></div>
    <canvas ref="top" class="ruler top" :class="{ grab: grab('x'), grabbing: grabbing('x'), pull: isHand && !grab('x') && !grabbing('x') }" @pointermove="hoverRuler('x', $event)" @pointerleave="overRuler = null" @pointerdown="pressRuler('x', $event)" @mousedown.stop @touchstart.stop @dblclick="nearZero('x', $event) && workspace.resetRulerZero('x')"></canvas>
    <canvas ref="left" class="ruler left" :class="{ grab: grab('y'), grabbing: grabbing('y'), pull: isHand && !grab('y') && !grabbing('y') }" @pointermove="hoverRuler('y', $event)" @pointerleave="overRuler = null" @pointerdown="pressRuler('y', $event)" @mousedown.stop @touchstart.stop @dblclick="nearZero('y', $event) && workspace.resetRulerZero('y')"></canvas>
    <!-- A drag from it ends off it, so only a click opens the menu. -->
    <div class="ruler-corner" @pointerdown="start($event, { kind: 'corner', zero: null })" @mousedown.stop @touchstart.stop>
      <DropdownMenu align="left" :label="t('rulers.cornerTitle')">
        <template #trigger><span v-html="MORE_ICON"></span></template>
        <button :disabled="!workspace.rulerZero.x && !workspace.rulerZero.y" @click="workspace.resetRulerZero()">{{ t('rulers.resetZero') }}</button>
        <button role="menuitemcheckbox" data-help="mirror-drawing" :aria-checked="workspace.mirror" @click="toggleMirror">
          <span class="check" v-html="workspace.mirror ? CHECK_ICON : ''"></span><span class="name">{{ t('rulers.mirror') }}</span><kbd>{{ mirrorKey }}</kbd>
        </button>
      </DropdownMenu>
    </div>
    <template v-if="pills">
      <div class="ruler-pill top" :style="pills.top.style">{{ pills.top.text }}</div>
      <div class="ruler-pill left" :style="pills.left.style">{{ pills.left.text }}</div>
    </template>
    <div v-if="dragPill" class="ruler-drag-pill" :class="{ zeroing: dragPill.zeroing }" :style="dragPill.style">{{ dragPill.text }}</div>
  </div>
</template>

<style scoped>
div.guide-rulers {
  position: fixed;   /* over the view whatever it's scrolled to, as the sharing overlay is */
  z-index: 140;      /* over the art; under the Brush's circle (145) and others' cursors (150) */
  overflow: hidden;
  pointer-events: none;
}

canvas.ruler, div.ruler-corner {
  opacity: var(--ruler-opacity, 1);   /* Ruler opacity, on the Hand's row */
}
canvas.ruler, div.ruler-corner, div.guide {
  position: absolute;
  display: block;
  touch-action: none;
}
canvas.ruler, div.guide-rulers.hand div.guide {
  pointer-events: auto;   /* a guide only with the Hand: over the art it would catch a stroke */
}
div.guide[hidden] {
  display: none;
}

canvas.ruler {
  cursor: default;   /* not the tool's, which may hide the pointer */
}
canvas.ruler.top {
  left: 30px;
  top: 0;
  width: calc(100% - 30px);
  height: 20px;
}
canvas.ruler.left {
  left: 0;
  top: 20px;
  width: 30px;
  height: calc(100% - 20px);
}
/* With the Hand, a guide comes out; grab and grabbing are over the triangle, and only one of the three is on. */
canvas.ruler.top.pull {
  cursor: s-resize;
}
canvas.ruler.left.pull {
  cursor: e-resize;
}
canvas.ruler.grab {
  cursor: grab;
}
canvas.ruler.grabbing {
  cursor: grabbing;
}
div.ruler-corner {
  left: 0;
  top: 0;
  width: 30px;
  height: 20px;
  box-sizing: border-box;
  background: var(--surface-1);
  border-right: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  pointer-events: auto;
}
div.ruler-corner :deep(article.dropdown) {
  display: block;
  height: 100%;
}
div.ruler-corner :deep(button.dropdown-trigger) {
  width: 100%;
  height: 100%;
  padding: 0;
  justify-content: center;
  border: 0;
  border-radius: 0;
  background: transparent;
}
div.ruler-corner :deep(button.dropdown-trigger span) {
  display: flex;   /* the ⋯ centered, not on the text's baseline */
}
div.ruler-corner :deep(button.dropdown-trigger svg) {
  width: 14px;
  height: 14px;
  fill: currentColor;
}
div.ruler-corner button[role="menuitemcheckbox"] {
  display: flex;
  align-items: center;   /* the check level with its label */
}
div.ruler-corner span.check {
  display: inline-flex;
  min-width: 14px;
  fill: currentColor;
}
div.ruler-corner span.name {
  flex: 1;
}
div.ruler-corner kbd {
  margin-left: 16px;
  color: var(--text-muted);
  font-family: inherit;
}

/* A guide: a 1 px line in the middle of an 11 px grab area. */
div.guide.v {
  top: 20px;
  bottom: 0;
  width: 11px;
  cursor: ew-resize;
}
div.guide.h {
  left: 30px;
  right: 0;
  height: 11px;
  cursor: ns-resize;
}
div.guide::after {
  content: "";
  position: absolute;
  background: var(--guide);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45);
}
div.guide.v::after {
  left: 5px;
  top: 0;
  bottom: 0;
  width: 1px;
}
div.guide.h::after {
  top: 5px;
  left: 0;
  right: 0;
  height: 1px;
}
div.guide.ghost::after {
  opacity: 0.6;
}

div.ruler-zero {
  position: absolute;
}
div.ruler-zero.v {
  top: 20px;
  bottom: 0;
  border-left: 1px dashed var(--accent-hot);
}
div.ruler-zero.h {
  left: 30px;
  right: 0;
  border-top: 1px dashed var(--accent-hot);
}

div.ruler-pill, div.ruler-drag-pill {
  position: absolute;
  font: 600 11px/1 'JetBrains Mono', monospace; /* fixed: as the ruler's numbers, drawn on its canvas */
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  padding: 4px 6px;
  border-radius: 4px;
  color: #ffffff;
  background: var(--accent);
}
div.ruler-pill.top {
  top: 1px;
  transform: translateX(-50%);
}
div.ruler-pill.left {
  left: 1px;
  transform: translateY(-50%);
}
div.ruler-drag-pill {
  position: fixed;   /* beside the pointer, even off the view */
  background: #000000;
  border: 1px solid var(--guide);
  color: var(--guide);
}
div.ruler-drag-pill.zeroing {
  border-color: var(--accent-hot);
  color: #ffb3ff;
}
</style>
