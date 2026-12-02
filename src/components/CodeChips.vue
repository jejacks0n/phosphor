<script setup>
// A drawing's codes, drawn over the art while they're shown: a typed code as a chip over its own cells, any other code
// as a chip above the cell it comes before, holding the code's own text (^A standing for the Ctrl-A byte).
import { computed } from 'vue';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { charRowsOf } from '@/lib/Cells';

const props = defineProps({
  typed: { type: Array, default: () => [] },   // the typed codes in the cells drawn: { col, row, length, text }
  cell: { type: Object, required: true },      // a cell's size in CSS pixels: { width, height }
  place: { type: Function, required: true },   // (col, row) -> { left, top } of that cell in the overlay
  coordsAt: { type: Function, default: null }, // an event's place in cells, for the chips that can be pressed
});
const project = useProjectStore();
const workspace = useWorkspaceStore();

const px = (n) => `${n}px`;
const chips = computed(() => {
  const { width: cw, height: ch } = props.cell;
  const lines = charRowsOf(project.rows), artWidth = project.cols * cw;
  const list = props.typed.map(({ col, row, length, text }) => ({
    key: `typed:${col},${row}`, kind: 'typed', place: `${col},${row}`, text,
    style: { ...props.place(col, row), width: px(length * cw), height: px(ch) },
  }));
  for (const [key, { text }] of Object.entries(project.codes)) {
    const [col, row] = key.split(',').map(Number);
    if (!(col >= 0 && col < project.cols && (row < lines || (row === lines && col === 0)) && row >= 0)) continue;
    const width = text.length * cw;
    const atEnd = row === lines;
    const above = atEnd ? lines - 1 : row > 0 ? row - 1 : 1; // above its cell, below on the top row, the last row at the end
    const left = atEnd ? artWidth - width : Math.min(col * cw, artWidth - width);
    const origin = props.place(0, above);
    list.push({
      key: `kept:${key}`, kind: 'kept', place: key, text,
      style: { ...origin, left: `${parseFloat(origin.left) + Math.max(0, left)}px`, width: px(width), height: px(ch) },
    });
  }
  return list;
});
const show = computed(() => project.hasCodes && workspace.codesShown);
const fontSize = computed(() => `${Math.min(props.cell.height * 0.75, props.cell.width * 1.6)}px`);
</script>

<template>
  <div v-if="show" class="code-chips" :style="{ fontSize }">
    <div v-for="c in chips" :key="c.key" class="code-chip" :class="c.kind" :data-place="c.place" :style="c.style">
      <span v-for="(ch, i) in [...c.text]" :key="i" :style="{ width: `${props.cell.width}px` }">{{ ch }}</span>
    </div>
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
  border: 1px solid #000;
  font-family: 'JetBrains Mono', monospace;
  line-height: 1;
  white-space: pre;
  overflow: visible;
  z-index: 1002; /* above the text cursor's */
}

.code-chip span {
  flex: none;
  text-align: center;
}

.code-chip.typed {
  pointer-events: none;
}

.code-chip.kept {
  pointer-events: auto;
}

/* A stem from a kept chip's corner to the cell it comes before. */
.code-chip.kept::after {
  content: '';
  position: absolute;
  left: -1px;
  top: 100%;
  width: 1px;
  height: 3px;
  background: #000;
}
</style>
