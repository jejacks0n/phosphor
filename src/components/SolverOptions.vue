<script setup>
import { computed, nextTick } from 'vue';
import RangeField from '@/components/RangeField.vue';
import ToggleGroup from '@/components/ToggleGroup.vue';
import PositionField from '@/components/PositionField.vue';
import { asPlainText } from '@/plugins/manifest';
import { fieldNumber, fieldShown } from '@/plugins/solvers';
import { shownWords } from '@/plugins/words';

// A plugin solver's options, drawn from what it declares (plugins/solvers.js): a slider, a checkbox, a color or a choice each
// (and a cell data kind's text and number fields, in a record's box: CellDataOverlay), in the plugin's own words, shown as text, in
// the app's language where it gave several (shownWords). Each change emits change(values), every option's value with the
// one changed; commit({ nudge }) ends it, for the undo step: a slider's drag or nudge as RangeField's, a checkbox, a
// choice or a number at once, a text when it's left. The container (ControlPanel) styles .field and its label. A choice of
// two or three is a row of buttons, of more a select. A layer setting's fields (level 8) may show only while others hold
// given values (a hidden one keeps its value), a number may have an off (a checkbox, its box shown while it's ticked),
// and a field may be a position (PositionField).
const props = defineProps({
  options: { type: Array, required: true },
  values: { type: Object, required: true },
  idPrefix: { type: String, default: 'solver' }, // the fields' ids are this and each option's id: a plugin filter's group has its own
});
const emit = defineEmits(['change', 'commit']);

const idOf = (option) => `${props.idPrefix}-${option.id}`;
const decimals = (step) => (String(step).split('.')[1] ?? '').length;
const setting = (option) => ({ key: idOf(option), label: shownWords(option.name), min: option.min, max: option.max, step: option.step, decimals: decimals(option.step) });
// The options shown: a field with a when only while it holds (fieldShown).
const shown = computed(() => props.options.filter((option) => fieldShown(option, props.values)));
// The colors shown right after a slider sit in its slot, beside the slider, as ControlPanel puts Edges' color.
const colorsAfter = (option) => {
  const list = [];
  for (let i = shown.value.indexOf(option) + 1; shown.value[i]?.kind === 'color'; i++) list.push(shown.value[i]);
  return list;
};
const inSlot = computed(() => new Set(shown.value.flatMap((option) => (option.kind === 'slider' ? colorsAfter(option) : []))));
const set = (option, value) => emit('change', { ...props.values, [option.id]: value });
function pick(option, value) {
  set(option, value);
  emit('commit', {});
}
// A choice of two or three as ToggleGroup's buttons: keyed by index, the value's lit.
const toggles = (option) => option.choices.map((choice, i) => ({ key: String(i), label: shownWords(choice) }));
const picked = (lit) => Number(Object.keys(lit).find((key) => lit[key]));
// A number with an off, ticked: its default unless that's its off, then its min, its box focused with the text selected,
// so what's typed replaces it. Unticked: its off. Never through fieldNumber, which holds a value to the range.
async function ticked(option, check) {
  if (!check.checked) return pick(option, option.off);
  pick(option, option.default === option.off ? option.min : option.default);
  await nextTick();
  const box = check.closest('.field').querySelector('input[type=number]');
  box?.focus();
  box?.select();
}
// A number field (a cell data kind's): what's typed, held to its range and step, and shown as held; nothing a number
// keeps the value it had.
function typed(option, input) {
  const value = fieldNumber(option, input.value);
  if (value !== null && value !== props.values[option.id]) pick(option, value);
  input.value = String(value ?? props.values[option.id]);
}
</script>

<template>
  <div class="solver-options">
    <template v-for="option in shown" :key="option.id">
      <RangeField
          v-if="option.kind === 'slider'" :setting="setting(option)" :model-value="props.values[option.id]"
          @update:model-value="set(option, $event)" @commit="emit('commit', $event)"
      >
        <input
            v-for="color in colorsAfter(option)" :id="idOf(color)" :key="color.id" type="color"
            :aria-label="shownWords(color.name)" :title="shownWords(color.name)" :value="props.values[color.id]"
            @input="set(color, $event.target.value)" @change="emit('commit', {})"
        >
      </RangeField>
      <div v-else-if="option.kind === 'checkbox'" class="field">
        <label class="check"><input :id="idOf(option)" type="checkbox" :checked="props.values[option.id]" @change="pick(option, $event.target.checked)"> {{ shownWords(option.name) }}</label>
      </div>
      <div v-else-if="option.kind === 'color' && !inSlot.has(option)" class="field">
        <label :for="idOf(option)">{{ shownWords(option.name) }}</label>
        <input
            :id="idOf(option)" type="color" :value="props.values[option.id]"
            @input="set(option, $event.target.value)" @change="emit('commit', {})"
        >
      </div>
      <div v-else-if="option.kind === 'choice' && option.choices.length <= 3" class="field"><!-- a color in a slider's slot is drawn there, nothing here -->
        <label>{{ shownWords(option.name) }}</label>
        <ToggleGroup
            :id="idOf(option)" single :options="toggles(option)" :label="shownWords(option.name)"
            :model-value="{ [props.values[option.id]]: true }" @update:model-value="pick(option, picked($event))"
        />
      </div>
      <div v-else-if="option.kind === 'choice'" class="field">
        <label :for="idOf(option)">{{ shownWords(option.name) }}</label>
        <select :id="idOf(option)" :value="props.values[option.id]" @change="pick(option, Number($event.target.value))">
          <option v-for="(choice, i) in option.choices" :key="i" :value="i">{{ shownWords(choice) }}</option>
        </select>
      </div>
      <div v-else-if="option.kind === 'number' && option.off !== undefined" class="field">
        <div class="off">
          <label class="check"><input :id="idOf(option)" type="checkbox" :checked="props.values[option.id] !== option.off" @change="ticked(option, $event.target)"> {{ shownWords(option.name) }}</label>
          <input
              v-if="props.values[option.id] !== option.off" :id="`${idOf(option)}-value`" type="number" :aria-label="shownWords(option.name)"
              :min="option.min" :max="option.max" :step="option.step" :value="props.values[option.id]" @change="typed(option, $event.target)"
          >
        </div>
      </div>
      <div v-else-if="option.kind === 'number'" class="field">
        <label :for="idOf(option)">{{ shownWords(option.name) }}</label>
        <input
            :id="idOf(option)" type="number" :min="option.min" :max="option.max" :step="option.step"
            :value="props.values[option.id]" @change="typed(option, $event.target)"
        >
      </div>
      <div v-else-if="option.kind === 'text'" class="field">
        <label :for="idOf(option)">{{ shownWords(option.name) }}</label>
        <input
            :id="idOf(option)" type="text" :maxlength="option.most" :value="props.values[option.id]"
            @input="set(option, asPlainText($event.target.value))" @change="emit('commit', {})"
        >
      </div>
      <div v-else-if="option.kind === 'position'" class="field">
        <label>{{ shownWords(option.name) }}</label>
        <PositionField :id="idOf(option)" :name="shownWords(option.name)" :value="props.values[option.id]" @pick="pick(option, $event)"/>
      </div>
    </template>
  </div>
</template>

<style scoped>
label.check {
  display: flex;
  align-items: center;
  gap: 6px;
}

/* A number with an off: its checkbox, named in plain words, and its box beside it, the row as tall as the box
   whether it shows or not, so ticking moves nothing below. */
div.off {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
}

div.off label.check {
  flex: 1;
  gap: 8px;
  font-size: var(--ui-13, 13px);
  font-weight: normal;
  letter-spacing: normal;
  text-transform: none;
  color: var(--text);
}

div.off input[type=number] {
  width: 80px;
}
</style>
