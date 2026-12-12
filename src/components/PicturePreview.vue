<script setup>
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import { useLocalStorage } from '@vueuse/core';
import { t } from '@/i18n';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { ctx2d } from '@/lib/Canvas';
import { usePixelPicture } from '@/composables/usePixelPicture';
import RangeField from '@/components/RangeField.vue';
import ArrowIcon from '@/components/ArrowIcon.vue';

// The whole drawing as its grid pixels, at the foot of LAYERS: the picture with the cells over it at Overlay's opacity
// (usePixelPicture), and a box where the ANSI or VECTOR view is (ansiViewBox), the rest dimmed. A drawing taller than
// the preview scrolls in it, kept at the same place in its scroll as the view is in the art's (pinned); scrolled on its
// own, it stays where it was put until the view moves again, and Your view brings the box back. A click or tap centers
// the view on that point (ansiCenterOn), and the box drags. Folded or open, and its height, kept in this browser.
const project = useProjectStore(), workspace = useWorkspaceStore();
const { drawPicture } = usePixelPicture();
const open = useLocalStorage('phosphor.preview.open', true);
const section = useTemplateRef('section');
const scroller = useTemplateRef('scroller');
const canvas = useTemplateRef('canvas');

const OVERLAY = computed(() => ({ key: 'ansiOverlay', label: t('preview.overlay'), title: t('preview.overlayTitle'), min: 0, max: 100, unit: '%', readout: true }));
const showing = computed(() => !!project.image && workspace.editMode && project.cols > 0);
const navigable = computed(() => workspace.editorTab === 'output' || workspace.editorTab === 'vector');
const box = computed(() => (navigable.value ? workspace.ansiViewBox : null));
const pct = (n) => `${n * 100}%`;
const boxStyle = computed(() => box.value && { left: pct(box.value.x), top: pct(box.value.y), width: pct(box.value.w), height: pct(box.value.h) });
const aspect = computed(() => `${project.cols} / ${project.rows * project.pixelAspect}`);

// One draw a frame, of the whole grid at one canvas pixel a grid pixel; CSS scales it to the panel's width.
let frame = 0;
const draw = () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const c = canvas.value, { cols, rows } = project;
    if (!c || !cols || !rows) return;
    if (c.width !== cols || c.height !== rows) Object.assign(c, { width: cols, height: rows });
    const ctx = ctx2d(c);
    ctx.clearRect(0, 0, cols, rows);
    drawPicture(ctx, { col: 0, row: 0, cols, rows }, cols, rows);
  });
};
watch([() => project.cells, () => project.shownCells, () => workspace.played, () => workspace.ansiOverlay, () => workspace.ansiOverlayAll, open, showing], () => nextTick(draw), { immediate: true });

// Pinned: the preview's scroll is as far down its range as the view is down the art's. A scroll of its own unpins it
// (the scroll the pin makes is told apart by where it lands); the view moving pins it again, unless the preview moved it.
const pinned = ref(true), top = ref(0), height = ref(0);
let pinnedAt = null, ownUntil = 0;
const pin = () => {
  const el = scroller.value, b = workspace.ansiViewBox;
  if (!el || !b) return;
  const range = el.scrollHeight - el.clientHeight;
  el.scrollTop = pinnedAt = b.h >= 1 ? 0 : Math.round((b.y / (1 - b.h)) * range);
};
watch(() => workspace.ansiViewBox, () => {
  if (performance.now() < ownUntil) return;
  pinned.value = true;
  pin();
});
const onScroll = () => {
  const el = scroller.value;
  top.value = el.scrollTop;
  height.value = el.clientHeight;
  if (pinnedAt === null || Math.abs(el.scrollTop - pinnedAt) > 1) pinned.value = false;
  pinnedAt = null;
};
const backToView = () => {
  pinned.value = true;
  pin();
};
// Your view, while the box is out of the preview's sight: above it or below.
const away = computed(() => {
  const el = scroller.value, b = box.value;
  if (pinned.value || !el || !b) return null;
  const whole = el.scrollHeight;
  if ((b.y + b.h) * whole < top.value) return 'up';
  if (b.y * whole > top.value + (height.value || el.clientHeight)) return 'down';
  return null;
});

// A point of the picture as fractions of it.
const pointAt = (e) => {
  const r = canvas.value.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
};
const centerOn = (x, y) => {
  if (!navigable.value) return;
  ownUntil = performance.now() + 250;
  workspace.ansiCenterOn = { x: Math.min(Math.max(x, 0), 1), y: Math.min(Math.max(y, 0), 1) };
};
const jump = (e) => {
  if (e.target.closest('.box')) return;
  const p = pointAt(e);
  centerOn(p.x, p.y);
};
// The box held where it was grabbed, not by its middle.
let grab = null;
const boxDown = (e) => {
  const b = box.value, p = pointAt(e);
  grab = { dx: p.x - (b.x + b.w / 2), dy: p.y - (b.y + b.h / 2) };
  e.currentTarget.setPointerCapture(e.pointerId);
};
const boxMove = (e) => {
  if (!grab) return;
  const p = pointAt(e);
  centerOn(p.x - grab.dx, p.y - grab.dy);
};
const boxUp = () => { grab = null; };

// Its top edge drags its height (null: as tall as it needs, up to 55% of LAYERS), never past what it shows, nor so tall
// that no row of the list is left; a double-click puts it back, and the arrow keys step it.
const MIN_HEIGHT = 96, KEY_STEP = 16;
const tall = useLocalStorage('phosphor.preview.height', null, { serializer: { read: (v) => (v ? Number(v) || null : null), write: String } });
const sizeStyle = computed(() => (open.value && tall.value ? { '--preview-height': `${tall.value}px` } : null));
const setHeight = async (px) => {
  tall.value = Math.round(Math.max(MIN_HEIGHT, px));
  await nextTick();
  const shown = section.value?.getBoundingClientRect().height;
  if (shown && shown < tall.value) tall.value = Math.round(shown); // no taller than it can be
};
let resize = null;
const edgeDown = (e) => {
  resize = { y: e.clientY, height: section.value.getBoundingClientRect().height };
  e.currentTarget.setPointerCapture(e.pointerId);
};
const edgeMove = (e) => { if (resize) tall.value = Math.round(Math.max(MIN_HEIGHT, resize.height + resize.y - e.clientY)); };
const edgeUp = () => {
  if (resize) setHeight(tall.value);
  resize = null;
};
const edgeKey = (e) => {
  const by = { ArrowUp: KEY_STEP, ArrowDown: -KEY_STEP }[e.key];
  if (!by) return;
  e.preventDefault();
  setHeight(section.value.getBoundingClientRect().height + by);
};
</script>

<template>
  <section v-if="showing" ref="section" class="preview" :class="{ open, sized: !!sizeStyle }" :style="sizeStyle">
    <div
        v-if="open"
        class="grip" role="separator" aria-orientation="horizontal" tabindex="0" :aria-label="t('preview.resizeAria')"
        @pointerdown="edgeDown" @pointermove="edgeMove" @pointerup="edgeUp" @pointercancel="edgeUp" @lostpointercapture="edgeUp"
        @dblclick="tall = null" @keydown="edgeKey"
    ></div>
    <div class="head">
      <button class="fold link" :aria-expanded="open" @click="open = !open">
        <ArrowIcon :turn="open ? 90 : 0" :size="10"/>
        <span>{{ t('preview.title') }}</span>
      </button>
      <div v-if="open" class="controls">
        <RangeField compact :setting="OVERLAY" v-model="workspace.ansiOverlay"/>
        <label class="all" :title="t('preview.allCellsTitle')">
          <span>{{ t('preview.allCells') }}</span>
          <input type="checkbox" v-model="workspace.ansiOverlayAll"/>
        </label>
      </div>
    </div>
    <div v-if="open" class="frame">
      <div ref="scroller" class="scroll" @scroll.passive="onScroll">
        <div class="picture" :class="{ navigable }" @click="jump">
          <canvas ref="canvas" :style="{ aspectRatio: aspect }" :aria-label="t('preview.aria')" role="img"/>
          <div v-if="boxStyle" class="box" :style="boxStyle" @pointerdown="boxDown" @pointermove="boxMove" @pointerup="boxUp" @pointercancel="boxUp"/>
        </div>
      </div>
      <button v-if="away" class="your-view" @click="backToView">
        <ArrowIcon :turn="away === 'up' ? -90 : 90" :size="10"/>
        <span>{{ t('preview.yourView') }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
section.preview {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-top: 1px solid var(--border);
}
section.preview.open {
  max-height: 55%;
}
section.preview.sized {
  max-height: min(var(--preview-height), calc(100% - 140px)); /* the list keeps its head and a row or two */
}
/* The top edge, a few px either side of it, drags the height (as the side panel's grip its width). */
div.grip {
  position: absolute;
  top: -4px;
  left: 0;
  right: 0;
  z-index: 1;
  height: 8px;
  cursor: ns-resize;
  touch-action: none;
}
div.grip:hover,
div.grip:focus-visible {
  outline: none;
  background: linear-gradient(transparent 3px, var(--accent) 3px, var(--accent) 5px, transparent 5px);
}
div.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  padding: 6px 12px;
}
button.fold {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-right: auto;
  font-size: var(--ui-11, 11px);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text);
}
div.controls {
  display: flex;
  flex: 1 0 100%;
  align-items: center;
  gap: 8px;
}
label.all {
  margin-left: auto;
}
div.controls :deep(label) {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--ui-11, 11px);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-muted);
  white-space: nowrap;
  user-select: none;
}
div.controls :deep(div.range-wrapper) {
  flex: 1;
}
div.controls :deep(input[type=range]) {
  width: 100%;
  accent-color: var(--accent);
}
div.controls :deep(span.readout) {
  min-width: 4ch;
  font-size: var(--ui-11, 11px);
  font-variant-numeric: tabular-nums;
  color: var(--text);
}
div.frame {
  position: relative;
  display: flex;
  min-height: 0;
  margin: 0 12px 12px;
}
div.scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 4px;
}
div.picture {
  position: relative;
  overflow: hidden; /* the box's shade stops at the picture */
}
div.picture.navigable {
  cursor: crosshair;
}
canvas {
  display: block;
  width: 100%;
  height: auto;
  image-rendering: pixelated;
}
div.box {
  position: absolute;
  box-sizing: border-box;
  min-width: 4px;
  min-height: 4px;
  border: 1px solid #fff;
  box-shadow: 0 0 0 1px #000, 0 0 0 9999px rgb(0 0 0 / 45%);
  cursor: grab;
  touch-action: none;
}
div.box:active {
  cursor: grabbing;
}
button.your-view {
  position: absolute;
  bottom: 10px;
  left: 50%;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border-radius: 999px;
  transform: translateX(-50%);
}
</style>
