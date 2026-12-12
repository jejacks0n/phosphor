<script setup>
// A drawing's codes, drawn over the art while they're shown: a typed code as a chip over its own cells, any other code
// (a kept one, or a pipe color the color list caught up to the art gives) as a chip above the cell it comes before,
// holding the code's own text (^A standing for the Ctrl-A byte), on a pole at that cell's left edge; the cell is lit
// while the chip is pointed at, open or dragged. A kept chip pressed without moving opens as a text box, dragged its
// code moves as far as the chip did, and while a code is being placed the next press on the art opens an empty one
// there. A color chip follows the art: a press on it is the art's. At a kept chip's place it's a part of its own beside
// the kept chip, which is drawn as it is without pipe colors. With @-codes on, a record a board lays out (codeLayout.js)
// is a chip for each of its codes that takes cells, lying on them, and one on its pole for those that take none; each
// chip's box edits its own codes in the record, and a code a value fills has a Placeholder in its box.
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
import { CENTER, MOST_VALUE_TEXT, cleanCodeValues, hasAtPart, layRow, recordParts } from '@/lib/codeLayout';
import { parseAtCode, valueOf } from '@/lib/atCodes';
import { typeTextAt } from '@/composables/useTextTool';
import ColorChips from '@/components/ColorChips.vue';
import HelpInfo from '@/components/HelpInfo.vue';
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

// The box: open at workspace.codeDraft's place, on a laid chip's code (its part) or else on the record's pole, holding
// what's typed, the Placeholder's value and, when Enter was refused, why. loaded is the text it opened with or last took
// from the record, so it's untouched while draft is still that.
const draft = ref(''), value = ref(''), refused = ref(''), root = useTemplateRef('root');
let loaded = '', valueLoaded = '';
const editing = computed(() => (workspace.codeDraft ? placeKey(workspace.codeDraft.col, workspace.codeDraft.row) : null));
const editingPart = computed(() => workspace.codeDraft?.part ?? null);
const dragging = ref(null); // a kept or laid chip being pressed: { place, part, pointer, x, y, cols, lines, moved }

// The records laid out by place, while @-codes are on. A code takes cells of its own but for a @CENTER@, whose cells are
// the art it passes: it's on the pole.
const laidAt = computed(() => new Map([...project.laidCodes.rows.values()].flat().map((laid) => [laid.place, laid])));
const takesCells = (part) => part.width > 0 && part.text !== CENTER;
const openPart = computed(() => (editingPart.value === null ? null : laidAt.value.get(editing.value)?.parts[editingPart.value] ?? null));

const hovered = ref(null); // the place of the kept chip pointed at with no button down

const px = (n) => `${n}px`;
const MIN_BOX = 6; // cells
// A kept chip's pole: orange a quarter of a cell wide (never under 2 pixels) with a dark edge on each side.
const poleWidth = computed(() => Math.max(2, Math.round(props.cell.width / 4)) + 2);
// A color chip's: a thin line, orange a tenth of a cell wide (never under a pixel) with no dark edge.
const thinWidth = computed(() => Math.max(1, Math.round(props.cell.width / 10)));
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
  const moved = dragging.value?.moved && dragging.value.place;
  return chips.value.filter((c) => c.kind === 'kept' && c.text && c.place !== moved && colorAt.value.has(c.place)).map((c) => c.place).join(' ');
});
const chips = computed(() => {
  const { width: cw, height: ch } = props.cell;
  const lines = charRowsOf(project.rows), x0 = parseFloat(props.place(0, 0).left);
  const boxWidth = () => Math.max(MIN_BOX, [...(draft.value || t('codes.boxHint'))].length + 1) * cw;
  const list = props.typed.map(({ col, row, length, text }) => ({
    key: `typed:${col},${row}`, kind: 'typed', place: `${col},${row}`, text,
    style: { ...props.place(col, row), width: px(length * cw), height: px(ch) },
  }));
  // A laid record's codes that take cells, each a chip lying on them, its text squeezed into them when it's longer, and
  // dragged with its record; open, a box as wide as what's typed, pulled in from the art's right edge.
  const d = dragging.value, moving = (place) => d?.place === place && d.moved;
  for (const laid of laidAt.value.values()) {
    const row = Number(laid.place.split(',')[1]);
    laid.parts.forEach((part, i) => {
      const cells = Math.min(part.width, project.cols - part.at), open = laid.place === editing.value && editingPart.value === i;
      if (!takesCells(part) || (cells <= 0 && !open)) return;
      const fit = cells * cw, full = [...part.text].length * cw, width = open ? boxWidth() : fit, at = props.place(part.at, row);
      list.push({
        key: `laid:${laid.place}:${i}`, kind: 'laid', place: laid.place, part: i, text: part.text, open, front: open || moving(laid.place),
        value: part.value, hint: part.value ? valueOf(parseAtCode(part.text), {}) ?? part.text : null, squeezed: full > fit,
        squeeze: { width: px(full), ...(full > fit && { transform: `scaleX(${+(fit / full).toFixed(4)})` }) },
        style: {
          top: at.top, left: px(Math.max(x0, Math.min(parseFloat(at.left), x0 + project.cols * cw - width))), width: px(width), height: px(ch),
          ...(moving(laid.place) && { transform: `translate(${d.cols * cw}px, ${d.lines * ch}px)` }),
        },
      });
    });
  }
  // A record's codes on its pole: all of them, or a laid record's that take no cells, while ctrlA is on, or at for a
  // record with an @-code (as it's counted); a box opened on a pole is there either way (setting it turns its kinds on).
  const ctrlA = project.kinds.includes('ctrlA'), at = project.kinds.includes('at');
  const kept = Object.entries(project.codes).flatMap(([key, { text }]) => {
    if (!ctrlA && !(at && hasAtPart(text))) return [];
    const laid = laidAt.value.get(key), pole = laid ? laid.parts.filter((part) => !takesCells(part)).map((part) => part.text).join('') : text;
    return pole ? [[key, pole]] : [];
  });
  if (editing.value && editingPart.value === null && !kept.some(([key]) => key === editing.value)) kept.push([editing.value, '']);
  for (const [key, text] of kept) {
    const [col, row] = key.split(',').map(Number);
    if (!(col >= 0 && col < project.cols && (row < lines || (row === lines && col === 0)) && row >= 0)) continue;
    const open = key === editing.value && editingPart.value === null;
    const width = open ? boxWidth() : [...text].length * cw;
    const { top, left, join } = flag(col, row, width);
    // Dragged, the pole is at the cell the code will land on.
    const by = d?.place === key ? d : null;
    const at = mark(col + (by?.cols ?? 0), row + (by?.lines ?? 0));
    const pole = at && { style: at.pole, join: at.end ? 'end' : join === 'up' ? 'up' : 'down' };
    list.push({
      key: `kept:${key}`, kind: 'kept', place: key, text, open, pole, cell: at, front: open || moving(key) || (hovered.value === key && !d),
      style: {
        top, left: px(left), width: px(width), height: px(ch),
        ...(moving(key) && { transform: `translate(${d.cols * cw}px, ${d.lines * ch}px)` }), // where it will land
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
const pointedChip = computed(() => (pointed.value ? colorChips.value.find((c) => c.key === pointed.value) ?? chips.value.find((c) => c.key === pointed.value) : null));
// A laid chip pointed at shows its text whole too, where it's squeezed, at rest and closed.
const whole = computed(() => {
  const c = pointedChip.value;
  if (!c || c.squeezed === false || c.open || dragging.value) return null;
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

// A kept or laid chip's press: followed on the window by its pointer, as GuideRulers.vue follows a guide's. Under
// DRAG_PX of travel at release it opens; past that it's a drag, ended unchanged by Escape. The chip moves by the
// pointer's travel in whole cells and lines, drawn where it will land (a laid one with its record's other chips), and
// let go its record moves as far from its own place: a sideways drag keeps the row, a chip dropped over another's joins
// it (back where it was when the two can't join), a record that takes cells goes back from another's cells, and one
// brought back to where it began moves nothing. In a room only the host does either; an artist's press on a laid chip
// opens its box to read.
const DRAG_PX = 4;
const openBox = (place, part) => { const [col, row] = place.split(',').map(Number); workspace.codeDraft = { col, row, part }; };
function press(chip, event) {
  if (chip.open) return event.stopPropagation(); // the box's own press: its caret
  keep(event);
  if (event.button) return;
  if (drawing.hostOnly) return void (chip.kind === 'laid' && openBox(chip.place, chip.part));
  const record = project.codes[chip.place];
  if (workspace.codeDraft) { put(); close({ toArt: false }); } // another box open: what's typed there is kept as leaving keeps it
  if (project.codes[chip.place] !== record) return; // its code changed or moved with that row: pressed again, it opens
  dragging.value = { place: chip.place, part: chip.part, pointer: event.pointerId, x: event.clientX, y: event.clientY, cols: 0, lines: 0, moved: false };
}
// Whether a record that takes cells, dropped at to, would start in the cells another record's codes take.
function intoCells(place, to) {
  if (!laidAt.value.get(place)?.parts.some(takesCells)) return false;
  return (project.laidCodes.rows.get(to.row) ?? []).some((laid) => laid.place !== place
    && laid.parts.some((part) => takesCells(part) && to.col >= part.at && to.col < part.at + part.width));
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
  const [col, row] = d.place.split(',').map(Number), to = { col: col + d.cols, row: row + d.lines };
  if (!d.moved) openBox(d.place, d.part);
  else if ((d.cols || d.lines) && !intoCells(d.place, to)) {
    const said = MOVE_REFUSED[project.moveCode({ col, row }, to)]; // the art it would move: said as the box says it
    if (said) toast(t(`codes.${said}`, { row: project._refusedRow + 1 }));
  }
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

// The box opens with its codes' text, focused and picked, and closes by Enter taken, Escape or leaving it. Closing
// clears the draft first, so a blur that follows (the box removed, focus sent to the art) finds nothing open. A value
// code's box opens with its Placeholder's value; an artist's says why nothing in it changes.
const textAt = (place) => project.codes[place]?.text ?? '';
const textsAt = (place) => (recordParts(textAt(place)) ?? []).map((part) => part.text);
// The record's codes a box edits, by their order in it: a laid chip's own, or else those on its pole (every one, or a
// laid record's that take no cells).
function own(place, part) {
  if (part !== null) return [part];
  const laid = laidAt.value.get(place);
  return (laid?.parts ?? textsAt(place)).flatMap((each, i) => (laid && takesCells(each) ? [] : [i]));
}
const ownText = (place, part) => { const texts = textsAt(place); return own(place, part).map((i) => texts[i] ?? '').join(''); };
// The record with what's typed in place of its own codes: each code typed in one of their places in turn, the rest after
// the last of them, and places left over emptied, so no other code moves; before the record when it has none of its own.
function rebuilt(place, mine, typed) {
  const texts = textsAt(place), given = recordParts(typed)?.map((part) => part.text) ?? [typed];
  if (!mine.length) return typed + texts.join('');
  return texts.map((text, i) => {
    const k = mine.indexOf(i);
    return k < 0 ? text : i === mine.at(-1) ? given.slice(k).join('') : given[k] ?? '';
  }).join('');
}
// The name a placeholder is kept under for a text that's one code a value fills, else null.
function valueName(text) {
  const { parts } = layRow({ row: 0, records: [[0, text]], values: {} })[0];
  return parts.length === 1 && parts[0].value ? parts[0].name : null;
}
const valueShown = () => (openPart.value?.value ? project.codeValues[openPart.value.name] ?? '' : '');
watch(() => editing.value && `${editing.value}:${editingPart.value}`, async (key) => {
  if (!key) return;
  draft.value = loaded = ownText(editing.value, editingPart.value);
  value.value = valueLoaded = valueShown();
  refused.value = drawing.hostOnly ?? '';
  await nextTick();
  const field = root.value?.querySelector('.code-chip .code-field');
  field?.focus({ preventScroll: true });
  field?.select();
});
// The record at the open place changed (an undo, a host's list): an untouched field takes its text or value, so leaving
// it doesn't write the old one back. A laid chip's box whose code no longer takes cells there closes, keeping nothing.
watch(() => editing.value && [ownText(editing.value, editingPart.value), valueShown()], (now) => {
  if (!now) return;
  if (draft.value === loaded) draft.value = loaded = now[0];
  if (value.value === valueLoaded) value.value = valueLoaded = now[1];
});
watch(() => editingPart.value !== null && !(openPart.value && takesCells(openPart.value)), (gone) => gone && (workspace.codeDraft = null));
function close({ toArt = true } = {}) {
  workspace.codeDraft = null;
  if (toArt) root.value?.closest('article')?.focus({ preventScroll: true });
}
// What's typed: one whole code of a text kind (%UN), or an @-code with @-codes off, which a new box types into the cells
// from its place when the row has room, turning a text kind on, and a kept chip's refuses; a pipe color, refused (it's
// painted); anything else read as the code it means (typedCode) in place of the box's own codes in the record, with the
// Placeholder's value for its name, the store deciding (setCodeAndValues turns the record's kinds on and moves its row).
// true, false (typing refused, which says why), or why not ('noRoom', 'typedInArt', 'color', 'placeholderRefused' for a
// value a drawing can't hold, or setCodeAndValues's, the row's move's said as lineFull, framesOff and artLayerOff). An
// artist's box changes nothing.
const MOVE_REFUSED = { noRoom: 'lineFull', frames: 'framesOff', art: 'artLayerOff' };
function put() {
  if (drawing.hostOnly) return true;
  const { col, row } = workspace.codeDraft, place = placeKey(col, row), text = draft.value.trim(), kind = kindOfCode(text);
  if (kind && !(kind === 'at' && project.kinds.includes('at'))) {
    if (project.codes[place]) return 'typedInArt';
    return typeTextAt(project, workspace, col, row, text, { kind: kind === 'at' ? null : kind });
  }
  if (isPipeColors(text)) return 'color';
  // An untouched Placeholder goes only to its own name: one renamed keeps the value the new name has.
  const name = openPart.value?.value && valueName(typedCode(draft.value));
  const given = name && (name === openPart.value.name || value.value !== valueLoaded) ? { [name]: value.value } : {};
  if (given[name] && cleanCodeValues(given)[name] !== given[name]) return 'placeholderRefused';
  const result = project.setCodeAndValues(col, row, recordText(), given);
  return MOVE_REFUSED[result] ?? result;
}
// The record as the box sets it: what's typed in place of the box's own codes (rebuilt).
const recordText = () => rebuilt(editing.value, own(editing.value, editingPart.value), typedCode(draft.value));
const SAID = ['refused', 'full', 'noRoom', 'typedInArt', 'color', 'placeholderRefused', ...Object.values(MOVE_REFUSED)];
// Only a field's Enter: the (i)'s opens its tip. (Bound on the chip, beside Escape: a second keydown handler on the field
// would have Vue drop the chip's for a key pressed the millisecond the box opened.)
function enter(event) {
  if (event.isComposing || !workspace.codeDraft || event.target.tagName !== 'INPUT') return; // an IME's word, not the code
  event.preventDefault();
  const result = put();
  if (SAID.includes(result)) return void (refused.value = t(`codes.${result}`, { row: project._refusedRow + 1 }));
  if (result === false) return; // typing refused, which says why
  const code = { col: workspace.codeDraft.col, row: workspace.codeDraft.row, text: recordText() };
  close();
  if (result === 'noFormat') offerFormat(code);
}
// A code no format on offer keeps: the plugin that would keep it is offered (PluginOffer), which sets the record once
// it's on.
async function offerFormat(code) {
  const offer = await findCodeOffer(plugins);
  if (offer.kind === 'none') toast(t('codes.noFormat'));
  else workspace.pluginOffer = { code, offer };
}
// Escape leaves the box, but for one that shut the (i)'s open tip, which is all it does (HelpInfo.vue).
function escape(event) {
  if (event.defaultPrevented) return;
  event.preventDefault();
  close();
}
// Leaving keeps a text the drawing takes, and otherwise the record is as it was. Focus going to the box's other field or
// its (i) keeps it open, and to another field outside stays there. A box already closed or another one open since (its
// blur can come late, as it's taken away) leaves nothing.
function leave(c, event) {
  if (editing.value !== c.place || editingPart.value !== (c.part ?? null)) return;
  if (event.target.closest('.code-chip')?.contains(event.relatedTarget)) return;
  put();
  close({ toArt: !event.relatedTarget });
}
// Pointing at a chip with no button down: a kept one lights its cell, a laid one shows its text whole.
const point = (c, event) => event.buttons || (c.kind === 'laid' ? (pointed.value = c.key) : (hovered.value = c.place));
</script>

<template>
  <div v-if="show" ref="root" class="code-chips" :style="{ fontSize }">
    <div v-if="lit" class="code-cell" :class="{ end: lit.end }" :style="lit.cell"></div>
    <!-- Back to front: the small color chips, the color parts beside kept chips, the laid chips, the kept chips. A part
         takes no press (it goes on to the art) and is kept from a screen reader, as a small one is. An open box's keys:
         Enter in a field takes both fields, Escape leaves both; a press on it anywhere but a field keeps the focus. -->
    <ColorChips :chips="colorChips" :half="props.cell.width / 2" @point="pointed = $event"/>
    <div v-for="c in drawnParts" :key="c.key" class="code-chip color part" :class="{ front: c.front, gone: c.gone }" :data-place="c.place" :style="c.style" aria-hidden="true"
         @touchstart="hold(c, $event)" @touchend="letGo" @touchcancel="letGo">
      <span v-for="(ch, i) in [...c.text]" :key="i" :style="{ width: `${props.cell.width}px` }">{{ ch }}</span>
    </div>
    <div v-for="c in chips" :key="c.key" class="code-chip" :class="[c.kind, { front: c.front }]" :data-place="c.place" :style="c.style"
         :title="c.kind === 'typed' ? null : drawing.hostOnly"
         @pointerenter="point(c, $event)" @pointerleave="hovered = pointed = null"
         @pointerdown="press(c, $event)" @mousedown.stop="c.open && !$event.target.closest('input') && $event.preventDefault()"
         @touchstart.stop @touchmove.stop @touchend.stop @touchcancel.stop @keydown.enter="enter" @keydown.esc.stop="escape"
         @input="refused = ''">
      <template v-if="c.open">
        <input
            v-model="draft" class="code-field" maxlength="256" :aria-label="t('codes.boxLabel')" :placeholder="t('codes.boxHint')"
            :readonly="!!drawing.hostOnly" autocomplete="off" autocapitalize="off" spellcheck="false" @blur="leave(c, $event)"
        >
        <div v-if="c.value || refused" class="below">
          <div v-if="c.value" class="value">
            <label>{{ t('codes.placeholder') }}
              <input
                  v-model="value" class="value-field" :maxlength="MOST_VALUE_TEXT" :placeholder="c.hint" :readonly="!!drawing.hostOnly"
                  autocomplete="off" autocapitalize="off" spellcheck="false" @blur="leave(c, $event)"
              >
            </label>
            <HelpInfo :name="t('codes.placeholder')" :text="t('codes.placeholderInfo')" @focusout="leave(c, $event)"/>
          </div>
          <div v-if="refused" class="refused" role="alert">{{ refused }}</div>
        </div>
      </template>
      <span v-else-if="c.kind === 'laid'" class="squeeze" :style="c.squeeze">
        <span v-for="(ch, i) in [...c.text]" :key="i" :style="{ width: `${props.cell.width}px` }">{{ ch }}</span>
      </span>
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

.code-chip.kept,
.code-chip.laid {
  pointer-events: auto;
  cursor: grab;
  touch-action: none;
}

/* A laid chip's text, squeezed from its left into its cells when it's longer (as a small color chip's, ColorChips.vue). */
.squeeze {
  display: flex;
  flex: none;
  transform-origin: left;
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

.code-field {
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

/* Under an open box: a value code's Placeholder with its (i), and why Enter was refused. */
.below {
  position: absolute;
  left: 0;
  top: calc(100% + 3px);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  font-family: var(--ui-font-family, system-ui), sans-serif;
  font-size: 12px;
  line-height: 1.3;
  cursor: auto;
}

.value,
.refused {
  padding: 2px 6px;
  background: #000;
  color: #fff;
  border: 1px solid #ff9a1f;
  white-space: nowrap;
}

.value {
  display: flex;
  align-items: center;
  gap: 6px;
}

.value-field {
  width: 16ch;
  margin: 0 0 0 4px;
  padding: 1px 3px;
  border: 1px solid #666;
  background: #222;
  color: #fff;
  font: 12px 'JetBrains Mono', monospace;
}

.code-place {
  position: absolute;
  inset: 0;
  pointer-events: auto;
  cursor: crosshair;
  z-index: 1004; /* over the chips: the next press is the place */
}
</style>
