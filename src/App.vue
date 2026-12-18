<script setup>
import { watch, provide, onMounted, onBeforeUnmount } from 'vue';
import { useMediaQuery } from '@vueuse/core';
import { storeToRefs } from 'pinia';
import { useAutosave } from '@/composables/useAutosave';
import { useScreenAwake } from '@/composables/useScreenAwake';
import { useTheme } from '@/composables/useTheme';
import { useDisabledReason } from '@/composables/useDisabledReason';
import { useFontSetup } from '@/composables/useFontSetup';
import { desktopQuery } from '@/social/config';
import { desktop } from '@/social/desktop';
import { onLaunchedFiles } from '@/document/projectIO';
import { renderRequest } from '@/document/renderRequest';
import { installRenderPlugins, writableFormats } from '@/document/renderPlugins';
import { usePluginStore } from '@/store/PluginStore';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { useRoomStore } from '@/store/RoomStore';
import { useDrawingStore } from '@/store/DrawingStore';
import { setGlyphRasterizer, rasterizeCoverage, useBitmapCoverage } from '@/lib/GlyphCoverage';
import { bitmapOf, setDisplayFont } from '@/lib/displayFonts';
import { loadFonts } from '@/lib/userFonts';
import { charRowsOf } from '@/lib/Cells';
import { isGroup } from '@/document/groups.js';
import { chooseCommand } from '@/lib/commands';

import EditWorkspace from '@/components/EditWorkspace.vue';
import SidePanel from '@/components/SidePanel.vue';
import EndRoomDialog from '@/components/social/EndRoomDialog.vue';
import SocialDialogs from '@/components/social/SocialDialogs.vue';
import ControlPanel from '@/components/ControlPanel.vue';
import AboutPhosphor from '@/components/AboutPhosphor.vue';
import IssueReportDialog from '@/components/IssueReportDialog.vue';
import LegalDialog from '@/components/LegalDialog.vue';
import SaveDialog from '@/components/SaveDialog.vue';
import UnsavedDialog from '@/components/UnsavedDialog.vue';
import DeleteLayerDialog from '@/components/DeleteLayerDialog.vue';
import ExportModal from '@/components/ExportModal.vue';
import VersionsDialog from '@/components/VersionsDialog.vue';
import SettingsDialog from '@/components/SettingsDialog.vue';
import CommandList from '@/components/CommandList.vue';
import WhatsThisBar from '@/components/help/WhatsThisBar.vue';
import AppToast from '@/components/AppToast.vue';
import BusyNote from '@/components/BusyNote.vue';

const DESKTOP = import.meta.env.VITE_DESKTOP === '1';
// The render service's hidden window (desktop/render.js): it writes nothing and guards no unload, since the main process
// reloads it after a request that ran too long.
const RENDER = DESKTOP && !!desktop.renderMode;
const project = useProjectStore();
const workspace = useWorkspaceStore();
const room = useRoomStore();
const { image } = storeToRefs(project);
const wide = useMediaQuery(desktopQuery);   // a narrow screen's settings are a drawer
const { activeTool, isPainting, isCtrlPressed, isAltPressed, isMiddleClick, showAboutModal, issueReportOpen, settingsDialog, saveDialog, exportModal, commandListOpen, legalPage, versionsOpen } = storeToRefs(workspace);

useTheme();

watch(() => project.fileId, (id) => workspace.showGuidesFor(id), { immediate: true }); // each drawing has its own guides

const autosave = useAutosave({ writes: !RENDER });
provide('autosave', autosave); // the panel's project menu: its versions, as the Versions dialog has them
useScreenAwake();
useDisabledReason();
useFontSetup(); // a drawing whose font has no lower half says so until it's fixed
const { ready, openRecent } = autosave;
// Orca's editor (docs/orca.md) opens the file Orca has, and only that: its start screen, a moment's before the file opens, lists no others.
const recent = import.meta.env.VITE_ORCA === '1' ? [] : autosave.recent;
const drawing = useDrawingStore();
drawing.autosavedBy(autosave.flush);
onLaunchedFiles((file) => { workspace.fileRequest = file; }); // the installed web app, opening a file

// Unsaved work: changes that aren't safe in the browser, or whose art has never been saved to a file.
function unsavedWork() {
  project.commitPending(); // text typed a moment ago counts
  return !!(project.image && project.unsavedChanges && !(project.savedToFile && autosave.current.value));
}
// The desktop app asks each window before it closes or quits (a room hosted there is handed on after, not asked about).
if (DESKTOP && !RENDER) desktop.onUnsaved(unsavedWork);

// Leaving with unsaved work asks first. A room you host always asks.
function onBeforeUnload(e) {
  if (room.goingBack) return; // what's open is written, or it wouldn't be going
  if (unsavedWork() || room.role === 'host') {
    e.preventDefault();
    e.returnValue = '';
  }
}

// The Pen's shape ends, an open curve, when you choose another tool or tab (one held, like the Hand on Space,
// leaves it going).
watch(() => [workspace.activeTool, workspace.editorTab], () => {
  if (project._stroke?.pen && !workspace.heldTool) project.finishPen();
});

// The Node tool edits the points of the first selected shape when it's chosen; another tool stops (one held,
// like the Hand on Space, doesn't).
watch(() => workspace.activeTool, (tool) => {
  if (workspace.heldTool) return;
  if (tool !== 'vnode') workspace.vectorPoints = workspace.vectorPoint = null;
  if (tool !== 'vnode') workspace.vectorStop = null;
  // A group has no points of its own.
  else if (!workspace.vectorPoints) workspace.vectorPoints = workspace.vectorSelected.find((key) => project.shapes.has(key) && !isGroup(project.shapes.get(key))) ?? null;
});

// VECTOR's selection, and the groups stepped into, follow the shapes: one undone, deleted, or gone with a frame or a
// room's change drops out.
watch(() => project.shapes, (shapes) => {
  const path = workspace.groupPath;
  if (path.length !== workspace.vectorInside.length) workspace.vectorInside = path;
  const kept = workspace.vectorSelected.filter((key) => shapes.has(key));
  if (kept.length !== workspace.vectorSelected.length) workspace.vectorSelected = kept;
  if (workspace.vectorPoints && !shapes.has(workspace.vectorPoints)) workspace.vectorPoints = workspace.vectorPoint = null;
});

// When the grid changes (in either view), the Text cursor stays on the grid and the selection (and
// the Picker's last pick), which may no longer fit, are dropped. A new document drops them too
// (ProjectStore.newDocument).
watch(() => [project.cols, project.rows], () => {
  workspace.selection = null;
  workspace.lastPick = workspace.pointerCell = null;
  const cursor = workspace.textCursor;
  if (cursor) {
    workspace.textCursor = {
      col: Math.min(cursor.col, Math.max(0, project.cols - 1)),
      row: Math.min(cursor.row, Math.max(0, charRowsOf(project.rows) - 1)),
    };
  }
});

// The fonts you've loaded, from this browser. Until they're read, no font is set (the one chosen may
// be one of them).
loadFonts().then((fonts) => { workspace.userFonts = fonts; }, () => { workspace.userFonts = []; });

// Glyph coverage is measured in the font the art is drawn in, which loads lazily; either view can be
// shown first, so install the rasterizer here once that font is ready (again when it or its size
// changes: that drops what was measured before), then re-render. A drawing's bitmap font is measured
// from its own pixels, blocks and the space too.
let fontChange = 0;
watch(() => workspace.userFonts && JSON.stringify(workspace.displayFontSpec), (spec) => {
  if (!spec) return;
  const font = JSON.parse(spec), change = ++fontChange;
  setDisplayFont(font).then(() => {
    if (change !== fontChange) return; // changed again meanwhile
    const bitmap = font.bitmap && bitmapOf(font);
    if (bitmap) useBitmapCoverage(bitmap);
    else setGlyphRasterizer(rasterizeCoverage);
    workspace.displayFontLoaded = font;
    if (project.image) project.render();
  });
}, { immediate: true });

// Smooth (anti-aliased) or sharp text, for the art's text styled in CSS (the DOM view, glyph cells,
// the Characters field); the canvas view follows the setting itself (AnsiEditor).
watch(() => workspace.smoothText, (smooth) => {
  const style = document.documentElement.style;
  style.setProperty('--display-font-smoothing', smooth ? 'antialiased' : 'none');
  style.setProperty('--display-moz-font-smoothing', smooth ? 'grayscale' : 'unset');
}, { immediate: true });

onMounted(() => {
  if (!RENDER) return window.addEventListener('beforeunload', onBeforeUnload);
  // An Error crossing to the preload keeps only its message, so the words to show are put there.
  desktop.onRenderRequest((request) => renderRequest(project, request).catch((error) => { throw new Error(error?.userMessage || error?.message || String(error)); }));
  (async () => {
    try {
      const plugins = usePluginStore();
      await plugins.load();
      const loaded = await installRenderPlugins(plugins, await desktop.renderPlugins());
      desktop.renderReady({ plugins: loaded, formats: writableFormats(plugins) });
    } catch (error) {
      desktop.renderReady({ error: error?.userMessage ?? error?.message ?? String(error) });
    }
  })();
});
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload));
</script>

<template>
  <main :class="[`tool-${activeTool}`, { 'is-painting': isPainting, 'with-image': !!image, 'ctrl-pressed': isCtrlPressed, 'alt-pressed': isAltPressed, 'middle-clicking': isMiddleClick }]">
    <!-- First: What's this?'s window listeners, added in its setup, come before any another part adds. -->
    <WhatsThisBar/>
    <!-- On a phone the settings are a drawer under the workspace: out of reach until it opens. -->
    <ControlPanel :inert="!wide && !workspace.settingsOpen"/>
    <EditWorkspace :ready="ready" :recent="recent" :open-recent="openRecent"/>
    <SidePanel/>
    <SocialDialogs/>
    <EndRoomDialog v-if="room.askingEnd" @end="room.answerEnd(true)" @cancel="room.answerEnd(false)"/>
    <AboutPhosphor v-if="showAboutModal" @close="showAboutModal = false"/>
    <IssueReportDialog v-if="issueReportOpen" @close="issueReportOpen = false"/>
    <SettingsDialog v-if="settingsDialog" @close="settingsDialog = false"/>
    <UnsavedDialog/>
    <DeleteLayerDialog/>
    <SaveDialog v-if="saveDialog" @close="saveDialog = null"/>
    <ExportModal v-if="exportModal" @close="exportModal = false"/>
    <VersionsDialog v-if="versionsOpen && !drawing.offWithOthers" :flush="autosave.flush" :restore-version="autosave.restoreVersion" @close="versionsOpen = false"/>
    <CommandList v-if="commandListOpen" @close="chooseCommand($event, project, workspace)"/>
    <LegalDialog v-if="legalPage" :page="legalPage" @open="legalPage = $event" @close="legalPage = null"/>
    <BusyNote/>
    <AppToast/>
  </main>
</template>

<style scoped>
main {
  display: flex;
  flex-direction: row;
  height: var(--seen-height, 100svh); /* a touch screen's keyboard open: what it leaves (EditWorkspace) */
  margin-top: var(--seen-top, 0px);
  width: 100%;
  gap: 2px;
  padding: 8px;
  box-sizing: border-box;
  background: var(--background) radial-gradient(circle at 270px 0, var(--background-highlight) 0, transparent 400px);
  overscroll-behavior: none;
}
</style>
