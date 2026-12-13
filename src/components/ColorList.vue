<script setup>
import { onBeforeUnmount, ref, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useEventListener, useMediaQuery, useRafFn } from '@vueuse/core';
import { edgeStep } from '@/composables/useEditorInteractions';
import { closeToast, toast } from '@/composables/useToast';
import { downloadBlob, fileStem } from '@/document/projectIO';
import { MOST_COLORS, firstColors, hexFile, listColors, moved, sameColors, withColor, withCopy, without, writeList } from '@/lib/colorList';
import ArrowIcon from '@/components/ArrowIcon.vue';
import { TRASH } from '@/components/icons';
import { vMore } from '@/lib/vMore';

// The Custom color list's editor, in This drawing's details on the color layer's Palettes page: the list as swatches, one of them picked, and under them the picked
// color's chip (the system color picker), its hex, arrows to move it and Remove. It writes the setting only when
// something is edited, so a list it didn't write stays as it was typed. The pick is a place, not a color, so a color
// the list holds twice is no trouble. While the system picker is open the list follows it, and `picking` says when a
// pick starts and ends, so whoever holds the list can send it on as one change, as a slider drag goes.
// `disabled` turns off every control (the holder's lock: the editor sits in no disabled fieldset).
const props = defineProps({ modelValue: { type: String, default: '' }, name: { type: String, default: '' }, disabled: Boolean });
const emit = defineEmits(['update:modelValue', 'picking']);
const { t } = useI18n();

const colors = computed(() => listColors(props.modelValue));
// The place picked, read inside the list whatever its holder did with a write (+ picks the copy's place before the list
// holds it, and a holder may not take it), and kept there when the list shrinks.
const place = ref(0);
const picked = computed({
  get: () => Math.max(0, Math.min(place.value, colors.value.length - 1)),
  set: (i) => { place.value = i; },
});
watch(() => colors.value.length, () => { place.value = picked.value; });
const current = computed(() => colors.value[picked.value] ?? '');

const write = (list) => {
  if (!sameColors(list, colors.value)) emit('update:modelValue', writeList(list));
};
// The list with the picked color changed; a list with none takes it as its first.
const recolored = (hex) => (colors.value.length ? withColor(colors.value, picked.value, hex) : [hex.toLowerCase()]);

// What's typed is applied on Enter or on leaving the field: one color is the picked one's, two or more are the whole
// list (with Put back, as Import's, since the field shows one color and what it replaced can't be seen), and none
// changes nothing. The field then shows the picked color of the list written (its prop is the old list until the next
// render, and a color typed as it was, in capitals, isn't a new value to show).
const apply = (event) => {
  const typed = listColors(event.target.value);
  let list = colors.value;
  if (typed.length === 1) write((list = recolored(typed[0])));
  else if (typed.length) {
    const { colors: first, of } = firstColors(typed);
    list = first;
    if (!sameColors(list, colors.value)) replace(list, of ? t('colorList.typedCut', { n: of }) : t('colorList.typed', { n: typed.length }));
  }
  event.target.value = list[Math.min(picked.value, list.length - 1)] ?? '';
};
const putBack = (event) => { event.target.value = current.value; };

const move = (to) => {
  write(moved(colors.value, picked.value, to));
  picked.value = to;
};
const add = () => {
  write(withCopy(colors.value, picked.value));
  picked.value = colors.value.length; // the copy's place, once the list holds it
};
const remove = () => {
  const rest = without(colors.value, picked.value);
  write(rest);
  picked.value = Math.min(picked.value, rest.length - 1); // its neighbor: the next one, or the one before the last
};

// The system picker's chip: every color it moves through is applied, and the pick ends when it closes, or when the chip
// loses focus (a picker moved and brought back to where it started closes with no change).
let picking = false, quiet = null;
// A pick also ends when the chip has been still this long: a system panel that isn't modal (macOS's) can stay open with
// neither change nor blur to come, and a pick that never ends would keep a room from hearing the host for good. A move
// after it starts another.
const PICK_QUIET_MS = 1000;
const onPick = (event) => {
  if (!picking) emit('picking', (picking = true));
  clearTimeout(quiet);
  quiet = setTimeout(endPick, PICK_QUIET_MS);
  write(recolored(event.target.value));
};
const endPick = () => {
  clearTimeout(quiet);
  if (picking) emit('picking', (picking = false));
};
onBeforeUnmount(endPick);
// A pick still open when the controls went off is over, since a disabled chip may never say it ended.
watch(() => props.disabled, (off) => { if (off) endPick(); });

// The swatches are one Tab stop, the picked one, and the keys walk them as the grid they're drawn in: Left and Right
// a swatch, Up and Down a row, Home and End to the first and last, stopping at the ends. Each picks the swatch it
// reaches. The keys stop here, so they don't reach the app's (data-walk tells ownsKey the swatch keeps them). A row is
// as many swatches as the laid-out grid holds in one (those sharing the first one's top), which changes as the layer is
// resized, so Up and Down always land on the swatch above and below.
const columnsOf = (grid) => {
  const cells = [...grid.querySelectorAll('div.swatch')];
  return Math.max(1, cells.filter((cell) => cell.offsetTop === cells[0].offsetTop).length);
};
const onSwatchKey = (event, i) => {
  if (event.altKey || event.metaKey || event.ctrlKey) return;
  const grid = event.currentTarget.closest('div.swatches');
  const last = colors.value.length - 1, row = columnsOf(grid);
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -row, ArrowDown: row };
  const to = { Home: 0, End: last }[event.key] ?? (step[event.key] === undefined ? null : i + step[event.key]);
  if (to === null) return;
  event.preventDefault();
  event.stopPropagation();
  if (to < 0 || to > last) return;
  picked.value = to;
  grid.querySelectorAll('button.swatch')[to].focus();
};

// With a mouse or a pen a swatch can be dragged to another place; a finger's drag scrolls the details, so it can't.
// While it's dragged the swatches are shown in the order a drop would leave, with a dashed placeholder where it would
// land: over another swatch, the placeholder takes that one's place. Each is keyed by its color (and which of that
// color it is, when the list holds one twice), so the one dragged is moved, not drawn again, and its drag goes on, and
// after a drop every swatch is the one the preview showed, none redrawn in another color. The swatches the placeholder
// passes slide to their places (the TransitionGroup's `shifting`), as they do for ◂ ▸.
const mouse = useMediaQuery('(pointer: fine)');
let dragged = null;
const landing = ref(null); // where the swatch dragged would land; null when none is
const shown = computed(() => {
  const seen = new Map();
  const all = colors.value.map((hex, i) => {
    const color = hex.toLowerCase(), n = (seen.get(color) ?? 0) + 1;
    seen.set(color, n);
    return { hex, i, key: `${color} ${n}` };
  });
  return landing.value === null ? all : moved(all, dragged, landing.value);
});
// Near the swatches' top or bottom, or past it, the drag scrolls them as a Select drag scrolls the view (edgeStep): the
// pointer is read from every dragover in the page, so it's known above or below them too, and over them only.
let box = null, pointer = null;
useEventListener(document, 'dragover', (event) => {
  if (dragged !== null) pointer = { x: event.clientX, y: event.clientY };
});
const edgeScroll = useRafFn(({ delta }) => {
  const r = box?.getBoundingClientRect();
  if (!pointer || !r || pointer.x < r.left || pointer.x > r.right) return;
  box.scrollTop += edgeStep(pointer.y, r.top, r.bottom, delta);
}, { immediate: false });
const onDragStart = (event, i) => {
  dragged = i;
  box = event.currentTarget.closest('div.swatches');
  edgeScroll.resume();
  event.dataTransfer?.setData('text/plain', colors.value[i]); // some browsers start no drag without data
  // The browser takes the drag image from the swatch as it is once this returns, so the placeholder comes a moment later.
  setTimeout(() => {
    if (dragged === i && landing.value === null) landing.value = i;
  });
};
// Over the swatches a drop is taken, and the placeholder goes to the swatch under the pointer (its place as shown). A
// dragenter is taken too: when what's under the pointer changes (the placeholder just moved there) Chrome sends that,
// not a dragover, and a drop let go then would be refused if it weren't. A swatch still sliding is no place to land: the
// pointer finds it on its way, not where it goes, and the placeholder would be sent back and forth.
const onDragOver = (event) => {
  if (dragged === null) return;
  event.preventDefault();
  const over = event.target.closest('div.swatch');
  if (over && !over.classList.contains('shifting')) landing.value = [...event.currentTarget.children].indexOf(over);
};
const onDrop = () => {
  if (dragged !== null && landing.value !== null && landing.value !== dragged) {
    picked.value = dragged; // the swatch dragged goes where it's dropped, picked
    move(landing.value);
  }
  endDrag();
};
const endDrag = () => {
  dragged = box = pointer = null;
  edgeScroll.pause();
  landing.value = null;
};

// A list typed or a file imported replaces the whole list, and its toast puts back the list as it was, as it was
// written. The toast goes when the editor does (and the Palettes page makes a new editor for another drawing), so no
// Put back is left that does nothing or writes one drawing's list onto another.
let replacedToast = null;
onBeforeUnmount(() => {
  if (replacedToast) closeToast(replacedToast);
});
const replace = (list, message) => {
  const before = props.modelValue;
  write(list);
  replacedToast = toast(message, { action: { label: t('colorList.putBack'), run: () => emit('update:modelValue', before) } });
};

// A .hex file (Lospec's: six digits a line) or any text with colors in it replaces the list. A file past MOST_BYTES
// isn't read: no list of colors is that big, and reading one would hold the page.
const MOST_BYTES = 1024 * 1024;
const file = ref(null);
const onFile = async (event) => {
  const [chosen] = event.target.files;
  event.target.value = ''; // so the same file can be chosen again
  if (!chosen) return;
  if (chosen.size > MOST_BYTES) return toast(t('colorList.tooBig', { name: chosen.name }));
  const found = listColors(await chosen.text());
  if (!found.length) return toast(t('colorList.noColors', { name: chosen.name }));
  const { colors: list, of } = firstColors(found);
  replace(list, of ? t('colorList.importedCut', { name: chosen.name, n: of }) : t('colorList.imported', { name: chosen.name }));
};
const exportList = () => downloadBlob(new Blob([hexFile(colors.value)], { type: 'text/plain' }), `${fileStem(props.name, 'hex') || 'palette'}.hex`);
</script>

<template>
  <div class="color-list" data-help="custom-colors">
    <div class="head">
      <span class="title">{{ t('panel.quantize.palette') }}</span>
      <span class="meta">{{ t('colorList.count', colors.length) }}</span>
    </div>
    <div class="actions">
      <button type="button" class="ghost import" :disabled="disabled" :title="t('colorList.importTitle')" @click="file.click()">{{ t('colorList.import') }}</button>
      <button type="button" class="ghost export" :disabled="disabled || !colors.length" :title="t('colorList.exportTitle')" @click="exportList">{{ t('colorList.export') }}</button>
    </div>
    <TransitionGroup v-more tag="div" class="swatches" move-class="shifting" :css="false" @dragenter="onDragOver" @dragover="onDragOver" @drop.prevent="onDrop">
      <div v-for="{ hex, i, key } in shown" :key="key" class="swatch" :class="{ placeholder: landing !== null && i === dragged }">
        <button
            type="button"
            class="swatch"
            :style="{ backgroundColor: landing !== null && i === dragged ? 'transparent' : hex }"
            :aria-label="t('colorList.swatch', { hex, n: i + 1, count: colors.length })"
            :title="hex"
            :aria-pressed="String(i === picked)"
            :tabindex="i === picked ? 0 : -1"
            :disabled="disabled"
            data-walk
            :draggable="mouse && !disabled"
            @click="picked = i"
            @keydown="onSwatchKey($event, i)"
            @dragstart="onDragStart($event, i)"
            @dragend="endDrag"
        ></button>
        <span aria-hidden="true">{{ hex }}</span>
      </div>
      <button
          key="add"
          type="button"
          class="add"
          :aria-label="t('colorList.add')"
          :title="t('colorList.add')"
          :disabled="disabled || !colors.length || colors.length >= MOST_COLORS"
          @click="add"
      >+</button>
    </TransitionGroup>
    <div class="picked">
      <input type="color" class="chip" :aria-label="t('colorList.color')" :title="t('colorList.color')" :disabled="disabled" :value="current || '#000000'" @input="onPick" @change="endPick" @blur="endPick">
      <input
          id="palette"
          type="text"
          class="mono"
          :aria-label="t('colorList.hex')"
          spellcheck="false"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          enterkeyhint="done"
          :disabled="disabled"
          :value="current"
          @keydown.enter="apply"
          @keydown.esc="putBack"
          @blur="apply"
      >
      <button type="button" class="earlier" :aria-label="t('colorList.earlier')" :title="t('colorList.earlier')" :disabled="disabled || picked <= 0" @click="move(picked - 1)"><ArrowIcon shape="triangle" :turn="180"/></button>
      <button type="button" class="later" :aria-label="t('colorList.later')" :title="t('colorList.later')" :disabled="disabled || picked >= colors.length - 1" @click="move(picked + 1)"><ArrowIcon shape="triangle"/></button>
      <button type="button" class="remove" :aria-label="t('colorList.remove')" :title="t('colorList.remove')" :disabled="disabled || colors.length <= 1" @click="remove" v-html="TRASH"/>
    </div>
    <input ref="file" type="file" class="hex-file" accept=".hex,.txt,text/plain" hidden :disabled="disabled" @change="onFile">
  </div>
</template>

<style scoped src="./textLink.css"></style>
<style scoped>
/* The details' own head, actions and swatches (FloatingPanel's and the Palettes page's) lay the list out; the swatches
   scroll inside the details when they're many, so the actions stay in reach. Keyed on this root, so no rule ties a shared
   one's class and property. */
div.color-list {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
}

/* The picked swatch's ring is drawn 3px outside it (its outline and offset), and a scrolling box cuts off what's past
   its edges: room for the ring inside, taken back outside, so the swatches sit where they did. The browser doesn't
   keep a swatch in view as the placeholder moves during a drag (scroll anchoring), which scrolled a row and put
   another swatch under the pointer. */
div.color-list > div.swatches {
  flex: 0 1 auto;
  align-content: start;
  min-height: 0;
  margin: -3px;
  padding: 3px;
  overflow-y: auto;
  overflow-anchor: none;
}

div.color-list button.swatch {
  width: 100%;
  aspect-ratio: 3 / 2;
  min-width: 0;
  padding: 0;
  border: 1px solid var(--border-light);
  border-radius: 3px;
  box-shadow: none;
}

div.color-list button.swatch:hover {
  transform: none;
}

/* A swatch's color changes at once (not the buttons' fade through every property), and a swatch moving to another
   place slides there, unless motion is reduced. */
div.color-list button.swatch {
  transition-property: transform, filter;
}

@media (prefers-reduced-motion: no-preference) {
  div.color-list div.swatch.shifting {
    transition: transform 0.18s cubic-bezier(0.2, 0, 0, 1);
  }
}

div.color-list button.swatch[aria-pressed=true] {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

/* Where the swatch dragged would land: a dashed outline in its place, with no color, ring or hex. */
div.color-list div.swatch.placeholder button.swatch {
  border: 1px dashed var(--text-muted);
  outline: none;
}

div.color-list div.swatch.placeholder span {
  visibility: hidden;
}

div.color-list button.add {
  align-self: start;
  aspect-ratio: 3 / 2;
  min-width: 0;
  padding: 0;
  border: 1px solid var(--border-light);
  border-radius: 3px;
  box-shadow: none;
  background: transparent;
  font-size: var(--ui-14, 14px);
  line-height: 1;
  color: var(--text-muted);
}

div.picked {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
}

/* Square, at the hex field's height, and the field's padding and arrows narrow, so a whole #rrggbb shows. */
div.picked input.chip {
  flex: none;
  width: 34px;
  height: 34px;
}

div.picked input#palette {
  flex: 1;
  min-width: 0;
  padding: 8px 6px;
}

button.earlier,
button.later,
button.remove {
  display: flex;
  align-items: center;
  flex: none;
  height: 34px;
  padding: 0 6px;
}

/* Under a finger the arrows are a fingertip wide, on a line of their own with Remove, and the whole hex shows over them. */
@media (pointer: coarse) {
  div.picked {
    flex-wrap: wrap;
  }
  div.picked input#palette {
    flex-basis: calc(100% - 38px); /* beside the chip (34px and the gap) */
  }
  button.earlier,
  button.later,
  button.remove {
    width: 44px;
    justify-content: center;
  }
  div.picked button.remove {
    margin-left: auto;
  }
  div.color-list div.actions button.ghost {
    min-height: 32px; /* a press a little above and below the words */
  }
}

button.remove {
  margin-left: 4px;
}

button.remove :deep(svg) { /* a trash can */
  width: 14px;
  height: 14px;
  fill: currentColor;
}
</style>
