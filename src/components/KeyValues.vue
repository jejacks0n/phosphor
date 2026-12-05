<script setup>
import { computed, reactive } from 'vue';
import { useI18n } from 'vue-i18n';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { usePlayback } from '@/composables/usePlayback';
import { allPoints, invert, isGradient, multiply, rectShape, stacked, strokeOf, translation, withShape } from '@/document/shapes.js';
import { groupBounds, hasArtWithin, isGroup, movedBy, worldMatrixOf } from '@/document/groups.js';
import { isArt } from '@/document/artLayers.js';
import { transformValues, withTransformValue } from '@/lib/shapeValues.js';
import { pathOf, placedShapes } from '@/document/followers.js';
import { vMore } from '@/lib/vMore';

// One Keys panel row's values on the frame showing: typing one changes the shape there, which keys that part there
// (the store notes what an edit changed). A follower on its path shows its X and Y there, not typed (the path decides),
// and its Turn and Scale as its own (Face the path turns it on top); its Along is a percent, or, moving with the
// path's Start or End, that tip's, not typed. A shape in a group shows its X and Y where it shows too. A group's are
// those of the box round what's in it; one with an art layer in it only moves, so it has X and Y, on whole cells.
const props = defineProps({ part: { type: String, required: true }, shapeKey: { type: String, required: true } });
const { t } = useI18n();
const project = useProjectStore();
const workspace = useWorkspaceStore();
const playback = usePlayback();

const record = computed(() => project.shapes.get(props.shapeKey) ?? null); // which typing changes
// A group has no outline: a rectangle of the box round what's in it, in its own space, stands for it, carried by the
// transform given. Null for a shape, or a group with nothing showing.
const box = computed(() => (isGroup(record.value) ? groupBounds(project.shapes, props.shapeKey, project.pixelAspect) : null));
const standIn = (m) => withShape(rectShape(box.value.x0, box.value.y0, box.value.x1, box.value.y1), { m, in: record.value.in });
const shape = computed(() => (box.value ? standIn(record.value.m) : record.value));
const placed = computed(() => (box.value ? standIn(worldMatrixOf(project.shapes, props.shapeKey)) // where it shows
  : placedShapes(project).get(props.shapeKey)));
const cells = computed(() => !!box.value && hasArtWithin(project.shapes, props.shapeKey)); // a group that only moves
const onPath = computed(() => !!pathOf(placedShapes(project), props.shapeKey));
// X and Y where it shows (a follower's on its path), the rest its own.
const values = computed(() => {
  if (!shape.value || !placed.value) return null;
  const { x, y } = transformValues(placed.value, project.pixelAspect);
  return { ...transformValues(shape.value, project.pixelAspect), x, y };
});
// Moving with its path's Start or End: the path, whose tip it shows.
const tip = computed(() => (onPath.value && shape.value.follow.ride ? project.shapes.get(shape.value.follow.key) : null));
const look = computed(() => (shape.value ? strokeOf(shape.value) : null));
const pointCount = computed(() => allPoints(shape.value).length);
// The stacking order among what's beside it: in the same group, or at the top.
const beside = computed(() => stacked([...project.shapes].filter(([, each]) => each.in === record.value.in), project.shapeRank));
const place = computed(() => beside.value.findIndex(([key]) => key === props.shapeKey) + 1);
const FIELDS = [['x', 0.5], ['y', 0.5], ['turn', 1], ['scaleX', 1], ['scaleY', 1]];
// An art layer's: its corner, on whole cells (a column across, two grid pixels down).
const ART_FIELDS = [['x', 1, 'artX'], ['y', 2, 'artY']];
const CELL_FIELDS = [['x', 1], ['y', 2]]; // a group's with an art layer in it
const fields = computed(() => (isArt(shape.value) ? ART_FIELDS : cells.value ? CELL_FIELDS : FIELDS));

// What's being typed, until it's set or left: playing redraws the values with every frame, and a field bound to the
// value alone would be written back over the typing.
const typing = reactive({});
// Start, End and Along are shown as percents (of the outline, or the path), and stored as shares: Start and End held
// to 0 through 1, Along to -1 through 2 (a tween can carry it around a closed path), shown as it is. Typed, each is held to 0..100%.
const SHARES = ['start', 'end', 'along'];
const percent = (name, of = shape.value) => Math.round((of[name] ?? (name === 'end' ? 1 : 0)) * 100);
const alongPercent = computed(() => (tip.value ? percent(shape.value.follow.ride, tip.value) : percent('along')));
const set = (name, event) => {
  typing[name] = null;
  playback.pause();
  const value = parseFloat(event.target.value), share = SHARES.includes(name);
  if (Number.isFinite(value)) {
    const next = cells.value ? movedByCells(name, value)
      : name === 'width' ? withShape(shape.value, { width: Math.min(64, Math.max(0.5, value)) })
        : share ? withShape(shape.value, { [name]: Math.min(100, Math.max(0, value)) / 100 })
          : shape.value.in && (name === 'x' || name === 'y') ? movedThere(name, value)
            : withTransformValue(shape.value, name, value, project.pixelAspect);
    project.updateShapes([[props.shapeKey, box.value ? withShape(record.value, { m: next.m }) : next]]);
  }
  event.target.value = inUse(name);
};
// A group with an art layer in it moves by whole cells: a column across, two grid pixels down.
const movedByCells = (name, value) => {
  const by = name === 'x' ? translation(Math.round(value - values.value.x), 0) : translation(0, 2 * Math.round((value - values.value.y) / 2));
  return withShape(shape.value, { m: movedBy(project.shapes, props.shapeKey, by) });
};
// In a group, X and Y are where it shows: typed, it moves there, written back through the group.
const movedThere = (name, value) => {
  const there = withTransformValue(placed.value, name, value, project.pixelAspect);
  if (there === placed.value) return shape.value;
  return withShape(shape.value, { m: movedBy(project.shapes, props.shapeKey, multiply(there.m, invert(placed.value.m))) });
};
// Escape backs out of the typing: the field shows the value in use again, and the blur after it sets nothing.
const back = (name, event) => {
  typing[name] = null;
  event.target.value = inUse(name);
};
const inUse = (name) => (name === 'width' ? shape.value.width : SHARES.includes(name) ? percent(name) : values.value[name]);
const shown = (name, now) => typing[name] ?? now;

const chipStyle = (color) => {
  if (!color) return null;
  return { background: isGradient(color) ? `linear-gradient(90deg, ${color.stops.map(([, c]) => c).join(', ')})` : color };
};
const openColor = (slot) => {
  playback.pause();
  workspace.vectorSelected = [props.shapeKey];
  workspace.openColors(slot);
};
const cased = (word) => word[0].toUpperCase() + word.slice(1);
</script>

<template>
  <div v-more v-if="shape && placed" class="values">
    <template v-if="part === 'transform'">
      <label v-for="[name, step, title = name] in fields" :key="name" :title="t(`keysPanel.values.${title}Title`)">
        {{ t(`keysPanel.values.${name}`) }}
        <input type="number" :aria-label="t(`keysPanel.values.${title}Title`)" :step="step" :min="name === 'scaleX' ? 1 : undefined" :disabled="onPath && (name === 'x' || name === 'y')" :value="shown(name, values[name])" @input="typing[name] = $event.target.value" @change="set(name, $event)" @blur="typing[name] = null" @keydown.esc="back(name, $event)">
      </label>
    </template>
    <label v-else-if="part === 'width'" :title="t('keysPanel.values.widthTitle')">
      <input type="number" :aria-label="t('keysPanel.values.widthTitle')" min="0.5" max="64" step="0.5" :value="shown('width', shape.width)" @input="typing.width = $event.target.value" @change="set('width', $event)" @blur="typing.width = null" @keydown.esc="back('width', $event)">
    </label>
    <label v-else-if="part === 'start' || part === 'end'" :title="t(`keysPanel.values.${part}Title`)">
      <input type="number" :aria-label="t(`keysPanel.values.${part}Title`)" min="0" max="100" step="1" :value="shown(part, percent(part))" @input="typing[part] = $event.target.value" @change="set(part, $event)" @blur="typing[part] = null" @keydown.esc="back(part, $event)">
      %
    </label>
    <label v-else-if="part === 'along'" :title="t('keysPanel.values.alongTitle')">
      <input type="number" :aria-label="t('keysPanel.values.alongTitle')" step="1" :disabled="!!tip" :value="shown('along', alongPercent)" @input="typing.along = $event.target.value" @change="set('along', $event)" @blur="typing.along = null" @keydown.esc="back('along', $event)">
      %
    </label>
    <button v-else-if="part === 'fill'" class="chip" :class="{ none: !shape.fill }" :style="chipStyle(shape.fill)" :aria-label="t('keysPanel.values.fill')" :title="t('keysPanel.values.fill')" @click="openColor('fg')"></button>
    <button v-else-if="part === 'stroke'" class="chip" :class="{ none: !shape.stroke }" :style="chipStyle(shape.stroke)" :aria-label="t('keysPanel.values.stroke')" :title="t('keysPanel.values.stroke')" @click="openColor('bg')"></button>
    <span v-else-if="part === 'outline'" class="dim">{{ t('keysPanel.values.outline', { n: pointCount }, pointCount) }}</span>
    <span v-else-if="part === 'style'" class="dim">{{ t(`vector.cap${cased(look.cap)}`) }} · {{ t(`vector.join${cased(look.join)}`) }}</span>
    <span v-else-if="part === 'z'" class="dim">{{ t('keysPanel.values.stack', { n: place, m: beside.length }) }}</span>
  </div>
</template>

<style scoped>
div.values {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  margin-left: 18px;
  white-space: nowrap;
}
label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-dim);
}
input {
  width: 42px;
  height: 16px;
  min-height: 0;
  padding: 0 4px;
  box-sizing: border-box;
  font: var(--ui-11, 11px) var(--ui-mono-font-family, "JetBrains Mono", monospace);
  border-radius: 3px;
}
span.dim {
  color: var(--text-muted);
}
button.chip {
  width: 14px;
  height: 14px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 3px;
  box-shadow: none;
  transform: none;
  filter: none;
}
button.chip.none {
  background: repeating-linear-gradient(45deg, transparent 0 3px, var(--text-faint) 3px 4px);
}
</style>
