<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { positionParts } from '@/plugins/solvers';

// A plugin field's position (level 8): an x and a y as CSS's object-position has them, without keywords. A grid of nine
// dots picks a corner, an edge's middle or the center; the X and Y boxes take any part that reads. Each emits
// pick(value), both parts always written; a box whose part doesn't read goes back to what it was.
const props = defineProps({
  id: { type: String, required: true },
  name: { type: String, required: true },
  value: { type: String, required: true },
});
const emit = defineEmits(['pick']);
const { t } = useI18n();

const STOPS = ['0%', '50%', '100%'];
const DOTS = ['topLeft', 'top', 'topRight', 'left', 'center', 'right', 'bottomLeft', 'bottom', 'bottomRight'];
const parts = computed(() => positionParts(props.value) ?? ['50%', '50%']);
const lit = computed(() => {
  const [x, y] = parts.value.map((part) => STOPS.indexOf(part));
  return x < 0 || y < 0 ? -1 : y * 3 + x;
});
function put(next) {
  if (next !== props.value) emit('pick', next);
}
function typed(axis, input) {
  const part = input.value.trim(), next = [...parts.value];
  next[axis] = part;
  const reads = part && positionParts(next.join(' ')); // a part with a space in it makes three: doesn't read
  if (reads) put(next.join(' '));
  input.value = reads ? part : parts.value[axis];
}
</script>

<template>
  <div class="position" role="group" :aria-label="props.name">
    <div class="dots">
      <button
          v-for="(dot, i) in DOTS" :key="dot" type="button" :class="{ on: i === lit }" :aria-pressed="i === lit"
          :aria-label="t(`plugins.position.${dot}`)" :title="t(`plugins.position.${dot}`)"
          @click="put(`${STOPS[i % 3]} ${STOPS[Math.floor(i / 3)]}`)"
      ></button>
    </div>
    <div class="xy">
      <label :for="`${props.id}-x`">X</label>
      <input :id="`${props.id}-x`" type="text" :value="parts[0]" @change="typed(0, $event.target)">
      <label :for="`${props.id}-y`">Y</label>
      <input :id="`${props.id}-y`" type="text" :value="parts[1]" @change="typed(1, $event.target)">
    </div>
  </div>
</template>

<style scoped>
div.position {
  display: flex;
  align-items: center;
  gap: 12px;
}

div.dots {
  display: grid;
  grid-template: repeat(3, 18px) / repeat(3, 18px);
  gap: 3px;
  padding: 4px;
  border: 1px solid var(--text-faint);
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.25);
}

div.dots button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  background: none;
}

div.dots button::after {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-faint);
  opacity: 0.6;
}

div.dots button.on::after {
  width: 10px;
  height: 10px;
  background: var(--accent);
  opacity: 1;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 35%, transparent);
}

div.xy {
  display: grid;
  grid-template-columns: 12px 1fr;
  gap: 6px;
  align-items: center;
  flex: 1;
}

div.xy label { /* over the container's field labels */
  font-size: var(--ui-11, 11px);
  font-weight: normal;
  letter-spacing: normal;
  color: var(--text-faint);
}

div.xy input {
  width: 100%;
}
</style>
