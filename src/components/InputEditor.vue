<script setup>
import { computed, useTemplateRef, watch, onMounted, onBeforeUnmount } from 'vue';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { ctx2d } from '@/lib/Canvas';
import { charRowsOf } from '@/lib/Cells';
import { usePixelPicture } from '@/composables/usePixelPicture';
import { viewWindow, viewIn, wholeCellsIn, scrollToCell } from '@/lib/viewWindow';
import { maskShown } from '@/lib/selectionMask';
import WandOverlay from '@/components/WandOverlay.vue';
import { clampZoom, PIXEL_ZOOM_START } from '@/lib/zoom';
import EditorViewport from '@/components/EditorViewport.vue';

// The PIXEL view: the composited output canvas scaled up by editZoom. The canvas covers only the
// grid pixels in view, plus a margin (viewWindow), inside a sizer the whole grid's size: the sizer
// is the display everything measures against.
const projectStore = useProjectStore();
const workspaceStore = useWorkspaceStore();
// A selection's mask, made in either view, in this view's units (as the ANSI view's).
const wand = computed(() => maskShown(workspaceStore, projectStore, 'input'));
const viewport = useTemplateRef('viewport');
const sizerRef = useTemplateRef('sizer');
const canvasRef = useTemplateRef('displayCanvas');
const { drawPicture } = usePixelPicture();
const zoom = { get: () => workspaceStore.editZoom, set: workspaceStore.setEditZoom, clamp: clampZoom, start: PIXEL_ZOOM_START };

// Draws the window of grid pixels around the viewport, against the layout as it is now. Its CSS
// size is exactly the window's (fractional at a fractional zoom); the backing store is whole pixels.
let viewportEl = null;
let drawnWindow = null; // the window the canvas holds, from the last redraw

// The canvas over its window at a unit (CSS px per grid pixel, across and down).
const place = (dc, win, u) => Object.assign(dc.style, { width: `${win.cols * u.x}px`, height: `${win.rows * u.y}px`, left: `${win.col * u.x}px`, top: `${win.row * u.y}px` });

const redrawDisplay = () => {
  const dc = canvasRef.value, sizer = sizerRef.value;
  const played = workspaceStore.playing && workspaceStore.played?.output;
  const output = played || projectStore.renderer.shownCanvas(); // the upper layers' pixels over it
  if (!dc || !sizer || !viewportEl || !output) return;
  const u = unit.value, view = viewIn(sizer, viewportEl);
  // A grid pixel is a column wide and half a line tall: the whole cells in view, and the zoom they're
  // at, are what a room's watchers are shown. Set only when they changed, so a redraw doesn't send the view again.
  const cells = { ...wholeCellsIn(view, { cellWidth: u.x, lineHeight: 2 * u.y }, projectStore.cols, charRowsOf(projectStore.rows)), zoom: u.x };
  // Not over a room's view that's coming back (restoreView).
  if (workspaceStore.viewToRestore?.tab !== 'input' && Object.keys(cells).some((k) => cells[k] !== workspaceStore.inputView[k])) workspaceStore.inputView = cells;
  const win = viewWindow(view, u, projectStore.cols, projectStore.rows);
  const width = win.cols * u.x, height = win.rows * u.y;
  // Resizing clears the canvas, so only when the window's size changes; otherwise a clear, for an
  // output with transparent pixels.
  const ctx = ctx2d(dc);
  if (dc.width !== Math.ceil(width) || dc.height !== Math.ceil(height)) {
    dc.width = Math.ceil(width);
    dc.height = Math.ceil(height);
  } else {
    ctx.clearRect(0, 0, dc.width, dc.height);
  }
  place(dc, win, u);
  drawnWindow = win;
  // Drawn to the backing size, not the CSS size: at a fractional zoom the two differ by under a pixel.
  drawPicture(ctx, win, dc.width, dc.height);
};

// A room's view coming back: scrolled to in a redraw's frame, after the viewport's own placing, once the
// art is there: its first cells would center the view (below), and the sizer has its size by then.
const restoreView = () => {
  const to = workspaceStore.viewToRestore, sizer = sizerRef.value;
  if (to?.tab !== 'input' || !sizer || !viewportEl || projectStore.cells.length !== projectStore.cols * charRowsOf(projectStore.rows)) return;
  const u = unit.value;
  const { left, top } = scrollToCell(viewIn(sizer, viewportEl), { cellWidth: u.x, lineHeight: 2 * u.y }, to.col, to.row);
  viewportEl.scrollLeft += left;
  viewportEl.scrollTop += top;
  viewportEl.dispatchEvent(new Event('scroll'));   // now, not next frame: the viewport's first resize, this frame, keeps the place it last heard
  workspaceStore.viewToRestore = null;
};

// One redraw a frame, from whatever asked for it (scrolls, resizes, edits, zoom).
let redrawFrame = null;
const queueRedraw = () => {
  if (redrawFrame) return;
  redrawFrame = requestAnimationFrame(() => {
    redrawFrame = null;
    restoreView();
    redrawDisplay();
    publishOrigin();
  });
};

const coordsAt = (event) => {
  const displayEl = sizerRef.value;
  if (!displayEl) return null;
  const rect = displayEl.getBoundingClientRect();
  const clientX = event.touches ? event.touches[0].clientX : event.clientX;
  const clientY = event.touches ? event.touches[0].clientY : event.clientY;
  return {
    x: (clientX - rect.left) / unit.value.x,
    y: (clientY - rect.top) / unit.value.y,
  };
};

// CSS px per grid pixel: editZoom across, and down in the drawing's cell shape (pixelAspect: half that in an 8×8 font).
// Even in a font of odd height its pixels are all one height here; only the ANSI view splits a cell unevenly.
const unit = computed(() => ({ x: workspaceStore.editZoom, y: workspaceStore.editZoom * projectStore.pixelAspect }));
const contentSize = computed(() => ({
  width: projectStore.cols * unit.value.x,
  height: projectStore.rows * unit.value.y,
}));

// The Select tool's rectangle: marching ants around its cells (a grid pixel wide, two tall), offset
// while its outline is dragged.
const marquee = computed(() => {
  const sel = workspaceStore.selection, { x, y } = unit.value;
  if (!sel || sel.mask) return null; // a mask shows its own outline (WandOverlay)
  const { dc, dr } = workspaceStore.selectionOffset ?? { dc: 0, dr: 0 };
  return {
    left: `${(sel.c0 + dc) * x}px`, top: `${2 * (sel.r0 + dr) * y}px`,
    width: `${(sel.c1 - sel.c0 + 1) * x}px`, height: `${2 * (sel.r1 - sel.r0 + 1) * y}px`,
  };
});

// The top-left whole cell on screen, where a paste lands with no selection (as ansiViewOrigin is the
// ANSI view's).
const publishOrigin = () => {
  const sizer = sizerRef.value, view = sizer?.closest('article');
  if (!sizer || !view) return;
  const p = sizer.getBoundingClientRect(), v = view.getBoundingClientRect(), u = unit.value;
  const clamp = (n, max) => Math.max(0, Math.min(max, n));
  workspaceStore.pixelViewOrigin = {
    col: clamp(Math.ceil((v.left - p.left) / u.x), projectStore.cols - 1),
    row: clamp(Math.ceil((v.top - p.top) / (2 * u.y)), charRowsOf(projectStore.rows) - 1),
  };
};

// Every render and every paint replaces cells; re-center when the output size changes
// (including when the first render arrives).
const sizeOf = (canvas) => canvas && `${canvas.width}x${canvas.height}`;
let lastOutputSize = sizeOf(projectStore.renderer.outputCanvas); // a remount keeps the restored scroll
watch(() => workspaceStore.played, queueRedraw);
watch(() => projectStore.shownCells, queueRedraw); // the ghost goes on and off with the cells unchanged
watch(() => projectStore.cells, () => {
  queueRedraw();
  const size = sizeOf(projectStore.renderer.outputCanvas);
  if (size && size !== lastOutputSize) {
    lastOutputSize = size;
    if (workspaceStore.viewToRestore?.tab === 'input') return;   // that places it, not the centering
    requestAnimationFrame(() => {
      viewport.value?.centerContent();
      redrawDisplay(); // the window was placed against the scroll from before the centering
    });
  }
});
// Queued, not drawn at once: a zoom lands here before Vue has given the sizer its new size and the
// padded layout has re-centered, so a window placed now would be placed against the old layout. But
// the canvas already drawn is scaled to the new zoom at once, as the sizer is: a frame painted before
// the redraw (a pinch on a phone can land late in a frame) shows it where it belongs, a little soft,
// rather than out of line with everything around it (a flicker on every step of a fast zoom).
watch(unit, (u) => {
  if (drawnWindow && canvasRef.value) place(canvasRef.value, drawnWindow, u);
  queueRedraw();
});
watch(() => [workspaceStore.ansiOverlay, workspaceStore.ansiOverlayAll], queueRedraw);

// A scroll, or a viewport or sizer of a new size, brings other grid pixels into view.
let resizeObserver = null;
onMounted(() => {
  workspaceStore.viewTab = 'input'; // the view a room's watchers are shown
  viewportEl = sizerRef.value?.closest('article') ?? null;
  viewportEl?.addEventListener('scroll', queueRedraw, { passive: true });
  resizeObserver = new ResizeObserver(queueRedraw);
  if (viewportEl) resizeObserver.observe(viewportEl);
  if (sizerRef.value) resizeObserver.observe(sizerRef.value);
  redrawDisplay();
  queueRedraw(); // after the viewport's scroll restore, which was queued first
});

onBeforeUnmount(() => {
  if (redrawFrame) cancelAnimationFrame(redrawFrame);
  viewportEl?.removeEventListener('scroll', queueRedraw);
  resizeObserver?.disconnect();
});
</script>

<template>
  <EditorViewport
      ref="viewport"
      :display="sizerRef"
      :coords-at="coordsAt"
      :zoom="zoom"
      scroll-key="input"
      :content-size="contentSize"
      view="input"
      :unit="unit"
  >
    <!-- Sized to exactly cols*zoom (fractional at a fractional zoom): coordinates, the brush preview
         and the viewport layout all assume the exact size. -->
    <div ref="sizer" class="display pixel-display" :style="{ width: `${contentSize.width}px`, height: `${contentSize.height}px` }">
      <canvas ref="displayCanvas"/>
      <div v-if="marquee" class="pixel-marquee" :style="marquee"></div>
    </div>
    <div v-if="workspaceStore.editZoom >= 16" class="grid-overlay"></div>
    <template #overlay>
      <WandOverlay v-if="wand" :wand="wand" :unit="unit" :display="sizerRef" :tint="workspaceStore.activeTool === 'wand'"/>
    </template>
  </EditorViewport>
</template>

<style scoped>
div.display {
  position: relative;
  outline: 2px dashed var(--border-light);
}

.display canvas {
  position: absolute;
  display: block;
  image-rendering: pixelated;
}

.pixel-marquee {
  position: absolute;
  box-sizing: border-box;
  pointer-events: none;
  z-index: 1;
  /* The Magic Wand's line: white dashes over black, one pixel, inside the box. */
  border: 1px solid black;
  outline: 1px dashed white;
  outline-offset: -1px;
}

div.grid-overlay {
  position: absolute;
  inset: 0;
  top: -1px;
  left: -1px;
  pointer-events: none;
  background-size: v-bind('unit.x + "px"') v-bind('unit.y + "px"');
  background-image:
      linear-gradient(to right, rgba(255, 255, 255, 0.1) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255, 255, 255, 0.1) 1px, transparent 1px),
      linear-gradient(to right, rgba(0, 0, 0, 0.1) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(0, 0, 0, 0.1) 1px, transparent 1px);
  background-position: 0 0, 0 0, 0.5px 0.5px, 0.5px 0.5px;
}
</style>
