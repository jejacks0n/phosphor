<script setup>
// Connected toggle buttons over an object of booleans (v-model): any number lit, never none (a
// click that would turn the last one off does nothing); or, single, a click lights its one alone (none lit is
// fine until then). options: [{ key, label, title, disabled?, reason?, icon? }] (reason: a tap on it disabled shows its title;
// icon: an SVG of the app's own, never a plugin's, before its words).
const value = defineModel({ type: Object, required: true });
const props = defineProps({
  options: { type: Array, required: true },
  label: { type: String, default: '' }, // for screen readers; the toolbar shows its own
  single: { type: Boolean, default: false },
});

function toggle(key) {
  if (props.single) {
    if (!value.value[key]) value.value = Object.fromEntries(props.options.map((o) => [o.key, o.key === key]));
    return;
  }
  const next = { ...value.value, [key]: !value.value[key] };
  if (Object.values(next).some(Boolean)) value.value = next;
}
</script>

<template>
  <div class="toggle-group" role="group" :aria-label="label">
    <button
        v-for="{ key, label: name, title, disabled, reason, icon } in options"
        :key="key"
        :class="{ on: value[key] }"
        :aria-pressed="!!value[key]"
        :title="title"
        :disabled="disabled"
        :data-off-reason="disabled && reason ? '' : undefined"
        @click="toggle(key)"
    ><span v-if="icon" class="icon" v-html="icon"></span>{{ name }}</button>
  </div>
</template>

<style scoped>
/* Connected: one bar, rounded only at its ends. */
div.toggle-group {
  display: flex;
}

div.toggle-group button {
  width: auto;
  padding: 4px 10px;
  border: 1px solid var(--border);
  border-radius: 0;
  font-size: var(--ui-12, 12px);
  color: var(--text-dim);
}

div.toggle-group button:has(span.icon) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

div.toggle-group span.icon :deep(svg) { /* v-html: not scoped */
  display: block;
  width: 13px;
  height: 13px;
  fill: currentColor;
}

div.toggle-group button:first-child {
  border-radius: 3px 0 0 3px;
}

/* The buttons overlap by their shared border; the lit or hovered one draws on top, so its edge shows. */
div.toggle-group button + button {
  margin-left: -1px;
}

div.toggle-group button:last-child {
  border-radius: 0 3px 3px 0;
}

div.toggle-group button:hover,
div.toggle-group button:focus-visible {
  position: relative;
  z-index: 1;
  transform: none;
}

div.toggle-group button.on {
  position: relative;
  z-index: 1;
  background: var(--accent);
  border-color: var(--accent);
  color: var(--text-on-accent);
}
</style>
