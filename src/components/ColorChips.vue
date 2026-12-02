<script setup>
// The small color chips and their thin poles, as CodeChips works them out (their places, sizes and squeeze), drawn apart
// from the rest so a change of what's pointed at, a keystroke in a kept chip's box or a step of a drag draws none of them
// again: there can be thousands. A press on one goes on to the art; pointing at one with no button down says which.
import { computed, shallowRef } from 'vue';

const props = defineProps({
  chips: { type: Array, required: true }, // { key, place, text, style, squeeze, pole: { style, join } }
  half: { type: Number, required: true }, // half a cell's width in CSS pixels: a character at half the size
});
const emit = defineEmits(['point']); // the pointed chip's key, or null

// A touch's events go to the element it began on, and reach the art only while that element is in the page. So the
// chip a touch began on stays, unseen, until the touch ends, though a stroke or a pan took it away meanwhile.
const held = shallowRef(null);
const drawn = computed(() => (held.value && !props.chips.some((c) => c.key === held.value.key) ? [...props.chips, { ...held.value, gone: true }] : props.chips));
</script>

<template>
  <div v-for="c in drawn" :key="c.key" class="code-chip color" :class="{ gone: c.gone }" :data-place="c.place" :style="c.style" aria-hidden="true"
       @pointerenter="$event.buttons || emit('point', c.key)" @pointerleave="emit('point', null)"
       @touchstart="held = c" @touchend="held = null" @touchcancel="held = null">
    <span class="squeeze" :style="c.squeeze"><span v-for="(ch, i) in [...c.text]" :key="i" :style="{ width: `${props.half}px` }">{{ ch }}</span></span>
  </div>
  <template v-for="c in drawn" :key="`pole:${c.key}`">
    <div v-if="!c.gone" class="code-pole thin" :class="`join-${c.pole.join}`" :data-place="c.place" :style="c.pole.style"></div>
  </template>
</template>

<style scoped>
/* As a kept chip (CodeChips.vue), half its height, its text at half the size and squeezed to fit (scaleX from its left). */
.code-chip {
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
  overflow: visible;
  pointer-events: auto; /* for pointing at it; a press goes on to the art */
  z-index: 1002;
}

.code-chip.gone {
  visibility: hidden;
}

.squeeze {
  display: flex;
  flex: none;
  font-size: 0.5em;
  transform-origin: left;
}

.squeeze span {
  flex: none;
  text-align: center;
}

/* A color chip's pole: a thin line, orange with one dark pixel on its cell's side (the right of a cell's left edge, the
   left of the last cell's right edge), joined to its chip over the chip's edge where they meet (::before). */
.code-pole {
  position: absolute;
  box-sizing: border-box;
  background: #ff9a1f;
  pointer-events: none;
  z-index: 1002;
}

.code-pole::before {
  content: '';
  position: absolute;
  background: #ff9a1f;
}

.code-pole.join-down,
.code-pole.join-up {
  box-shadow: inset -1px 0 #000;
}

.code-pole.join-down::before {
  inset: -1px 1px auto 0;
  height: 1px;
}

.code-pole.join-up::before {
  inset: auto 1px -1px 0;
  height: 1px;
}

.code-pole.join-end {
  box-shadow: inset 1px 0 #000;
}

.code-pole.join-end::before {
  inset: 50% auto 1px -1px;
  width: 2px;
}
</style>
