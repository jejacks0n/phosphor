<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { composedIntoCells, slotChars, slotOf, typeIntoCells } from '@/lib/BitmapFont';
import { nextId } from '@/lib/FontLines';
import { oneCellChar } from '@/lib/charSetup';
import { TRASH } from '@/components/icons';

// The Fonts page's Sets section: the font's own character sets, kept as slots, and one switch for the stock sets. A
// set is picked by focusing its characters; the page passes a click on the sheet to slot(n), which appends it. An outline
// font's sets are kept as the characters themselves (charSetup.js): any typed or pasted that take one cell.
const props = defineProps({
  font: { type: Object, required: true }, // { name, height, bytes, blocks?, sets? }
  family: { type: String, required: true }, // the CSS font family it draws in
  picked: { type: String, default: null }, // the id of the set a click on the sheet adds to
  disabled: { type: Boolean, default: false },
  reason: { type: String, default: '' }, // why it's disabled
});
const emit = defineEmits(['pick', 'change', 'removed']); // removed: { entry, at }, a set deleted and where it was
const { t } = useI18n();

const sets = computed(() => props.font.sets ?? { hideStock: false, sets: [] });
const chars = computed(() => slotChars(props.font));
const key = computed(() => (props.font.outline ? 'chars' : 'slots')); // what a set keeps
const shown = (values) => (props.font.outline ? values : values.map((s) => chars.value[s])).join('');
const charsOf = (set) => shown(set[key.value]);
const pickedSet = computed(() => sets.value.sets.find((s) => s.id === props.picked));

const change = (list, hideStock = sets.value.hideStock) => emit('change', { hideStock, sets: list });
const setSlots = (id, slots) => change(sets.value.sets.map((s) => (s.id === id ? { ...s, [key.value]: slots } : s)));
// A name left empty, or only spaces, is the one + New gives (the field shows it too).
const rename = (id, field) => {
  const name = field.value = field.value.trim() ? field.value : t('palette.fonts.setName', { n: id.slice(1) });
  change(sets.value.sets.map((s) => (s.id === id ? { ...s, name } : s)));
};
const remove = (id) => {
  if (props.picked === id) emit('pick', null);
  const at = sets.value.sets.findIndex((s) => s.id === id), entry = sets.value.sets[at];
  change(sets.value.sets.filter((s) => s.id !== id));
  emit('removed', { entry, at });
};
const add = () => {
  const id = nextId(sets.value.sets, 's');
  change([...sets.value.sets, { id, name: t('palette.fonts.setName', { n: id.slice(1) }), [key.value]: [] }]);
  emit('pick', id);
};
// A field's characters as the font's slots, dropping those it has none for (an outline font's, those that aren't one cell).
const slotsOf = (field) => (props.font.outline
  ? [...field.value].filter(oneCellChar)
  : [...field.value].map((c) => slotOf(c, props.font)).filter((s) => s !== null));
// Typing shows only what's kept; the set takes it when the field is done (change, or leaving it: a Backspace's value
// is set here, which no change follows), as one undo step for the visit.
const typed = (event) => { event.target.value = shown(slotsOf(event.target)); };
const done = (set, event) => {
  const slots = slotsOf(event.target);
  const was = set[key.value];
  if (slots.length !== was.length || slots.some((s, i) => s !== was[i])) setSlots(set.id, slots);
};
// Backspace with nothing selected takes the last slot off, wherever the caret is (clicks add at the end).
const backspace = (event) => {
  if (event.target.selectionStart !== event.target.selectionEnd) return;
  event.preventDefault();
  event.target.value = shown(slotsOf(event.target).slice(0, -1));
};

const slot = (n) => {
  if (!props.disabled && pickedSet.value) setSlots(pickedSet.value.id, [...pickedSet.value[key.value], n]);
};
defineExpose({ slot });
</script>

<template>
  <div class="sets">
    <div v-for="s in sets.sets" :key="s.id" class="set">
      <input class="name" :value="s.name" maxlength="40" :aria-label="t('palette.fonts.setNameAria')" :disabled="disabled" @change="rename(s.id, $event.target)">
      <input
          class="chars"
          :class="{ picked: picked === s.id }"
          :value="charsOf(s)"
          :style="{ fontFamily: family }"
          :aria-label="t('palette.fonts.setCharsAria', { name: s.name })"
          :disabled="disabled"
          :title="disabled ? reason : undefined"
          @focus="emit('pick', s.id)"
          @beforeinput="typeIntoCells($event, font)"
          @compositionend="composedIntoCells($event, font)"
          @input="typed"
          @change="done(s, $event)"
          @blur="done(s, $event)"
          @keydown.backspace="backspace"
      >
      <button class="ghost delete" :disabled="disabled" :aria-label="t('common.delete')" :title="disabled ? reason : t('common.delete')" @click="remove(s.id)" v-html="TRASH"/>
    </div>
    <div><button class="ghost" :disabled="disabled" :title="disabled ? reason : undefined" @click="add">{{ t('palette.fonts.newSet') }}</button></div>
    <label class="stock">
      <input type="checkbox" :checked="!sets.hideStock" :disabled="disabled" @change="change(sets.sets, !$event.target.checked)">
      {{ t('palette.fonts.showStockSets') }}
    </label>
  </div>
</template>

<style scoped>
div.sets {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

div.set {
  display: flex;
  align-items: center;
  gap: 8px;
}

div.set input {
  min-width: 0;
  padding: 5px 8px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: var(--ui-13, 13px);
}

div.set input.name {
  flex: 0 1 140px;
}

div.set input.chars {
  flex: 1;
  font-size: 16px; /* fixed: the font's characters */
  line-height: 1.2;
}

div.set input.chars.picked {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}

label.stock {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--ui-13, 13px);
  color: var(--text);
}

button.delete { /* a trash can */
  display: inline-flex;
  align-items: center;
}

button.delete :deep(svg) {
  width: 14px;
  height: 14px;
  fill: currentColor;
}

button.ghost:disabled,
input:disabled {
  opacity: 0.4;
  cursor: default;
}
</style>
