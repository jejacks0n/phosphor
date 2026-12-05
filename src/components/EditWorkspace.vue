<script setup>
import { computed, ref, watch, watchEffect, onMounted } from 'vue';
import { useEventListener, useMediaQuery } from '@vueuse/core';
import { useI18n } from 'vue-i18n';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { useDrawingStore } from '@/store/DrawingStore';
import { toast } from '@/composables/useToast';
import { busyWhile } from '@/composables/useBusy';
import { desktop, fileFrom } from '@/social/desktop';
import { desktopQuery } from '@/social/config';
import { holdsProject, loadImage, pickFile, PROJECT_EXTENSION, OLD_PROJECT_EXTENSION, savesInPlace } from '@/document/projectIO';
import { formatsReady, isOpenableArt } from '@/plugins/formats';
import { knownExtensions } from '@/plugins/official';
import { findOffer } from '@/plugins/offer';
import { shownWords } from '@/plugins/words';
import { usePluginStore } from '@/store/PluginStore';
import { isSvgFile, readySvg } from '@/lib/SvgFile.js';
import { SLOT_CHARS } from '@/lib/BitmapFont';
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts';
import { useLayerName } from '@/composables/useLayerName';
import { usePlayback } from '@/composables/usePlayback';
import { followParams } from '@/store/project/rendering';

import EditTabs from '@/components/EditTabs.vue';
import { sidePanelPull } from '@/components/SidePanel.vue';
import { drawerPull } from '@/lib/drawerPull';
import ZeroState from '@/components/ZeroState.vue';
import SauceEditor from '@/components/SauceEditor.vue';
import DropZone from '@/components/DropZone.vue';
import AnimationBar from '@/components/AnimationBar.vue';
import KeysPanel from '@/components/KeysPanel.vue';
import AnsiEditor from '@/components/AnsiEditor.vue';
import InputEditor from '@/components/InputEditor.vue';
import EditToolbar from '@/components/EditToolbar.vue';
import CharPaletteLayer from '@/components/CharPaletteLayer.vue';
import ColorLayer from '@/components/ColorLayer.vue';
import WatchRoomPage from '@/components/social/WatchRoomPage.vue';
import ChoiceDialog from '@/components/ChoiceDialog.vue';
import PluginOffer from '@/components/PluginOffer.vue';

defineProps({
  ready: { type: Boolean, default: true },
  recent: { type: Array, default: () => [] },
  openRecent: Function,
});

const { t } = useI18n();
const project = useProjectStore();
const workspace = useWorkspaceStore();
const drawing = useDrawingStore();
const DESKTOP = import.meta.env.VITE_DESKTOP === '1';
useKeyboardShortcuts(project, workspace);
const playback = usePlayback();

onMounted(() => project.render());
followParams(project);
// The frames near the one showing are a ghost from their pictures: built when the frames or how many the Ghost box
// asks for change, or they went stale (a render).
watch(() => [project.frame, project.frames, project.renderedCells, project.animate, workspace.ghost, workspace.playing, project.ghostReach], () => {
  if (!workspace.playing && workspace.ghost) project.buildGhost();
});

// The file chooser: the start screen's button and Cmd/Ctrl+O (the workspace's openRequest) both open it, and what it
// picks goes the way a dropped file does. A phone's picker greys out any file it can't match to the list, and it can't
// match .pho or .phosphor (no type it knows), so on a touch screen there's no list; a file that isn't an image, a project or an
// art file says so when it fails to open.
const chooser = ref(null);
const touch = useMediaQuery('(pointer: coarse)');

// On a narrow screen some presses on the art (or the start screen, before there's any) aren't the art's. With the settings drawer open (it slides the art aside, a
// strip of it showing) a press there only shuts the drawer. With nothing open, a finger put down within EDGE px of the
// art's right or left edge is a swipe in: once it has gone SLOP px in, more across than down, it pulls the side panel
// (from the right) or the settings (from the left) out under it, and its speed as it lifts carries the drawer on, open
// or back (drawerPull); one that went down first does nothing. Either is taken in the capture phase, before the art's own handlers, and so are that press's moves and lift (a
// finger's touches and pointer events both), so no tool starts a stroke: a finger's stroke can't start at that edge. A
// wide screen's settings sit beside the art, which paints, and its side panel has no edge swipe.
const EDGE = 16, SLOP = 8, SPEED_MS = 100;   // the finger's speed as it lifts: over its last SPEED_MS of moves
const wide = useMediaQuery(desktopQuery);
const area = ref(null);   // the DropZone: the art, or the start screen
let taken = null;   // the press taken: true, or a swipe in: { x, y } where it started, its drawer, pulling, and its moves ({ x, t })
// The settings, pulled by a swipe from the left: the art goes as far aside as the drawer's open (SETTINGS_SHIFT, the
// CSS's 260px), shrinking and tilting as it goes (--pulled, 0 to 1).
const SETTINGS_SHIFT = 260;
const settingsPull = drawerPull(() => SETTINGS_SHIFT, (open) => open && workspace.toggleSettings());
const settingsPulled = settingsPull.pulled;
const PRESS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'touchcancel'];
useEventListener(() => area.value?.$el, PRESS, (e) => {
  if (e.type === 'pointerdown' && e.pointerType !== 'touch') taken = null; // a pen's or a mouse's lifted off the art
  if (!taken && (e.type === 'pointerdown' || e.type === 'touchstart')) {
    if (wide.value) return;
    const finger = e.type === 'pointerdown' ? e.pointerType === 'touch' && e : e.touches.length === 1 && e.touches[0].touchType !== 'stylus' && e.touches[0];
    if (workspace.settingsOpen) {
      taken = true;
      workspace.toggleSettings();
    } else if (finger && !workspace.sidePanelOpen) {
      const box = area.value.$el.getBoundingClientRect();
      const drawer = box.right - finger.clientX <= EDGE ? sidePanelPull : finger.clientX - box.left <= EDGE ? settingsPull : null;
      if (!drawer) return;
      taken = { x: finger.clientX, y: finger.clientY, drawer, pulling: false, moves: [] };
    } else return;
  }
  if (!taken) return;
  e.stopPropagation();
  if (e.cancelable) e.preventDefault(); // no mouse events after it, nor a click
  if (taken.moves && e.type === 'touchmove') {
    const { clientX: x, clientY: y } = e.touches[0], down = Math.abs(y - taken.y);
    const across = taken.drawer === sidePanelPull ? taken.x - x : x - taken.x;   // in from its edge
    if (!taken.pulling && Math.max(across, down) > SLOP) {
      if (across > down) taken.pulling = true;
      else taken = true; // not a swipe in: the rest of the press is swallowed
    }
    if (taken.pulling) {
      taken.drawer.pull(across);
      taken.moves.push({ x, t: e.timeStamp });
    }
  }
  // A finger's press ends with its last touch (its pointerup comes first); a pen's or a mouse's with the pointer's.
  if (e.type.startsWith('touch') ? (e.type === 'touchend' || e.type === 'touchcancel') && !e.touches.length : (e.type === 'pointerup' || e.type === 'pointercancel') && e.pointerType !== 'touch') {
    if (taken.pulling) {
      const moves = taken.moves.filter((m) => m.t >= e.timeStamp - SPEED_MS), first = moves[0], last = moves.at(-1);
      const speed = moves.length > 1 ? (last.x - first.x) / (last.t - first.t || 1) : 0;   // rightward
      taken.drawer.release(taken.drawer === sidePanelPull ? -speed : speed);
    }
    taken = null;
  }
}, { capture: true, passive: false });

// A touch screen's own keyboard covers the bottom of the page without the layout shrinking (the visual viewport does),
// and the browser pans the page up to show the field it's typing in. While it's open, the page is as tall as what's
// left above it and starts where the pan put the top of the screen (App.vue, and a phone's workspace below), so the
// art and its cursor stay in sight (AnsiEditor brings the cursor back into the smaller view).
watchEffect((onCleanup) => {
  const seen = window.visualViewport, root = document.documentElement.style;
  if (!workspace.softKeyboard || !seen) return;
  const fit = () => {
    root.setProperty('--seen-height', `${seen.height}px`);
    root.setProperty('--seen-top', `${seen.offsetTop}px`);
  };
  fit();
  seen.addEventListener('resize', fit);
  seen.addEventListener('scroll', fit);
  onCleanup(() => {
    seen.removeEventListener('resize', fit);
    seen.removeEventListener('scroll', fit);
    root.removeProperty('--seen-height');
    root.removeProperty('--seen-top');
  });
});
const plugins = usePluginStore();
// What the open picker offers: a plugin's format adds its extensions while it's on.
const extensions = computed(() => ['.svg', PROJECT_EXTENSION, OLD_PROJECT_EXTENSION, ...knownExtensions(plugins).map((e) => `.${e}`)]);
const accept = computed(() => ['image/*', ...extensions.value].join(','));
watch(() => workspace.openRequest, () => (DESKTOP ? openChosen() : browse()));
// Where the browser savesInPlace, its open picker, so a project opened keeps its handle for Save to write over.
function browse() {
  if (!savesInPlace()) return chooser.value?.click();
  pickFile([{ description: t('save.openFileType'), accept: { 'image/*': [], 'application/octet-stream': extensions.value } }]).then((file) => {
    if (file) handleFileSelected(file);
  }, (error) => {
    console.warn('Could not open the file', error);
    toast(t('menu.openFailed'));
  });
}
// Desktop: the system's own chooser, in the main process, which can then save a project back where it came from; and
// files it was asked to open (double-clicked, Open Recent), as the workspace's fileRequest.
async function openChosen() {
  try {
    const file = await desktop.openFile();
    if (file) handleFileSelected(fileFrom(file));
  } catch (error) {
    console.warn('Could not open the file', error);
    toast(t('menu.openFailed'));
  }
}
watch(() => workspace.fileRequest, (file) => {
  if (!file) return;
  workspace.fileRequest = null;
  handleFileSelected(file);
});
function onChosen(e) {
  const file = e.target.files[0];
  e.target.value = ''; // choosing the same file again still fires
  if (file) handleFileSelected(file);
}

// Every file dropped or chosen comes through here. A picture, a project, an art file or an SVG opens; anything else
// says so, naming the file. A file with no type (some phones give none for a photo) is tried as a picture first.
const knownKind = (file, isProject) => isProject || isOpenableArt(file.name, plugins) || isSvgFile(file.name);
async function canOpen(file, isProject) {
  if (file.type.startsWith('image/') || knownKind(file, isProject)) return true;
  if (file.type) return false;
  try {
    await loadImage(file, '');
    return true;
  } catch {
    return false;
  }
}

// A plugin's format may claim the file, so the plugins' first load is waited for (a while at most, and not for a picture
// or a project, which no format reads) before anything's decided. A file nothing reads may be one a plugin does: it's
// offered (PluginOffer). Each file closes a question up for another, as Not now, and is handled from the start.
let files = 0;
async function handleFileSelected(file) {
  const mine = ++files;
  workspace.pluginOffer = null;
  await formatsReady(file.name, plugins);
  const isProject = await holdsProject(file); // a .pho or .phosphor, or a .png with a project inside: read once
  if (!(await canOpen(file, isProject))) return offerPlugin(file, mine);
  // An art or SVG file over a drawing asks whether to add it or open it (artDrop), even in a room: adding is a
  // paste. An SVG is never a picture: it's shapes.
  if (project.image && (isOpenableArt(file.name, plugins) || isSvgFile(file.name))) return workspace.askArt(file);
  // Desktop: nothing opens in place of a drawing. A project, or a picture where adding isn't offered (an animation, a
  // drawing shared with a room), opens in a new window without asking.
  if (DESKTOP && project.image && (isProject || project.hasFrames || project._sharing || drawing.offWithOthers)) return openInNewWindow(file);
  if (drawing.offWithOthers) return toast(drawing.offWithOthers);
  // From the start screen, an art file asks how to open it: to edit, to draw on top of, or as an image.
  if (isOpenableArt(file.name, plugins)) return workspace.askArt(file);
  // A picture over a still drawing (not shared with a room) asks too: added as a layer's paint, or opened in its place.
  if (project.image && !isProject && !project.hasFrames && !project._sharing) return workspace.askArt(file, { picture: true });
  workspace.confirmLeave(file.name, () => openFile(file, isProject)); // over unsaved work, asked first (UnsavedDialog)
}

// The plugin that would open a file nothing reads now, asked about; else "cannot open", saying why no plugin was offered
// when there's a reason. A lookup that finishes after another file came in asks nothing.
async function offerPlugin(file, mine) {
  const offer = await findOffer(file.name, plugins);
  if (mine !== files) return;
  if (offer.kind !== 'none') return void (workspace.pluginOffer = { file, offer });
  const why = offer.why === 'hung' ? t('plugins.offer.hung', { name: shownWords(offer.record.manifest.name) })
    : offer.why === 'unreachable' ? t('plugins.offer.unreachable') : null;
  toast([t('actions.cantOpen', { name: file.name }), why].filter(Boolean).join(' '));
}

// The question's answer: what opens its file once the plugin's on, unless another file came in meanwhile.
function opener() {
  const mine = files;
  return (file) => mine === files && handleFileSelected(file);
}

async function openFile(file, isProject) {
  if (!project.image) workspace.editorTab = isSvgFile(file.name) ? 'vector' : 'output'; // from the start screen, chosen first: the address moves once
  if (isProject) await project.loadProject(file);
  else if (isOpenableArt(file.name, plugins) || isSvgFile(file.name)) return openArt(file);
  else { await project.setImageFromFile(file); workspace.pickLayer('base'); }
  workspace.editorTab = 'output';
}

// Desktop: the file in a window of its own (or the window that has it open, brought forward); this one stays as it is.
async function openInNewWindow(file) {
  try {
    if (await desktop.openInNewWindow(file)) return;
  } catch (error) {
    console.warn('Could not open the file in a new window', error);
  }
  toast(t('menu.openFailed'));
}

// A blank canvas opens on ANSI, as everything else does (chosen first, so the address moves once).
function startBlank() {
  workspace.editorTab = 'output';
  project.setBlankCanvas();
}

// An art file opens on ANSI, onto the layer chosen ('edit' or 'base') or as an image ('picture'); an SVG on VECTOR
// (openSvgFile chooses it).
async function openArt(file, layer, art) {
  const svg = isSvgFile(file.name);
  try {
    await (svg ? project.openSvgFile(file) : project.openArtFile(file, { layer, art }));
  } catch (error) {
    if (!error.userMessage) throw error;
    return toast(error.userMessage); // nothing changed, so stay where we are
  }
  if (!svg) workspace.editorTab = 'output';
}

// The art file's question. On the start screen: edit it (its art on the edit layer), draw on top of it (its art the
// base layer), or open it as an image (its art drawn into the picture). Dropped on a drawing: added as a paste is
// (floating and selected, where it was dropped or at the view's top-left), an SVG as shapes on VECTOR, or a picture as
// paint on the cells layer picked (else a new one); or opened in place of this drawing, an art file in any of those
// three ways (not in a room where opening is off). On the desktop, opening is in a new window instead, offered in a
// room too.
const layerName = useLayerName();
const addText = (drop) => (drop.picture ? (workspace.pickedCells ? t('actions.pictureAddText', { name: layerName(workspace.pickedLayer) }) : t('actions.pictureAddNew'))
  : isSvgFile(drop.file.name) ? t('actions.svgAddText') : t(drop.at ? 'actions.artAddWhere' : 'actions.artAddTopLeft', { name: layerName(project.editId) }));
const artChoices = computed(() => {
  const drop = workspace.artDrop;
  if (!drop) return [];
  if (!project.image) {
    return [
      { id: 'edit', title: t('actions.artEdit'), text: t('actions.artEditText') },
      { id: 'base', title: t('actions.artDrawOn'), text: t('actions.artDrawOnText') },
      { id: 'picture', title: t('actions.artPicture'), text: t('actions.artPictureText') },
    ];
  }
  if (DESKTOP) return [{ id: 'add', title: t('actions.artAdd'), text: addText(drop) }, { id: 'window', title: t('actions.artOpenWindow'), text: t('actions.artOpenWindowText') }];
  // Opening in its place says what happens to unsaved changes there, so there's no second question.
  const note = project.unsavedChanges || project._stroke ? t('actions.replacesUnsaved') : null; // a typing run still open counts
  const open = drop.picture || isSvgFile(drop.file.name) ? [{ id: 'open', title: t('actions.artOpen'), text: t('actions.artOpenText'), note }] : [
    { id: 'edit', title: t('actions.artOpenEdit'), text: t('actions.artOpenEditText'), note },
    { id: 'base', title: t('actions.artOpenDrawOn'), text: t('actions.artOpenDrawOnText'), note },
    { id: 'picture', title: t('actions.artOpenPicture'), text: t('actions.artOpenPictureText'), note },
  ];
  return [{ id: 'add', title: t('actions.artAdd'), text: addText(drop) }, ...(drawing.offWithOthers ? [] : open)];
});
const artTitle = computed(() => t(project.image ? 'actions.artDropTitle' : 'actions.artOpenTitle', { name: workspace.artDrop?.file.name }));
const artSub = computed(() => (!project.image ? t('actions.artOpenSub') : DESKTOP ? t('actions.artDropSubWindow') : drawing.offWithOthers ? t('actions.artDropSubAddOnly') : t('actions.artDropSub')));
async function chooseArt(choice) {
  const { file, at, picture, art } = workspace.artDrop;
  workspace.artDrop = null;
  if (choice === 'window') return openInNewWindow(file);
  if (picture) {
    if (choice === 'add') return project.addPictureToLayer(file);
    await project.setImageFromFile(file); // its question said what happens to unsaved changes
    workspace.pickLayer('base');
    workspace.editorTab = 'output';
    return;
  }
  if (choice !== 'add') { // 'edit', 'base' or 'picture' (how an art file opens), or 'open' (an SVG)
    if (!project.image) workspace.editorTab = 'output'; // from the start screen, chosen first: the address moves once
    return openArt(file, choice, art); // its question said what happens to unsaved changes
  }
  if (playback.playing) playback.pause(); // it lands on the frame showing
  if (isSvgFile(file.name)) return addSvg(file);
  if (project._paused) return; // refused, as a paste is
  // Dropped beside the drawing (or on the SAUCE tab): the top-left of the art view last shown, which comes back.
  workspace.editorTab = workspace.viewTab;
  const { col, row } = at ?? (workspace.viewTab === 'output' ? workspace.ansiViewOrigin : workspace.pixelViewOrigin);
  // A font's slot 0 (␀) is that font's own glyph; a drawing with no font has none, and CP437 shows byte 0 as a space.
  const cells = project.drawingFont ? art.cells : art.cells.map((cell) => (cell.char === SLOT_CHARS[0] ? { ...cell, char: ' ' } : cell));
  return busyWhile(t('busy.pasting'), () => {
    const pasted = project.pasteSelection({ w: art.cols, h: art.rows, cells }, col, row); // a block's h is lines, as the reader's rows are
    if (pasted) workspace.selectAll(pasted); // selected, with the Select tool, to drag into place
  });
}

// An SVG added to this drawing: its shapes on VECTOR (chosen first, as addSvg picks Vector select there), or the
// tab it was on when nothing came in.
async function addSvg(file) {
  if (project._paused) return; // refused, as a paste is
  const was = workspace.editorTab, text = await file.text();
  await busyWhile(t('document.opening', { name: file.name }), () => readySvg(text)); // paper.js's chunk can take a moment
  workspace.editorTab = 'vector';
  let keys = [];
  try {
    keys = project.addSvg(text, file.name);
  } catch (error) {
    if (!error.userMessage) throw error;
    toast(error.userMessage);
  }
  if (!keys.length) workspace.editorTab = was;
}
</script>

<template>
  <section
      class="edit-workspace"
      :class="{ 'settings-open': workspace.settingsOpen, 'settings-pulled': settingsPulled !== null, editing: workspace.editMode, image: !!project.image }"
      :style="settingsPulled === null ? null : { '--pulled': settingsPulled / SETTINGS_SHIFT }"
      @click="workspace.settingsOpen && workspace.toggleSettings()"
  >
    <EditTabs v-model="workspace.editorTab"/>
    <input ref="chooser" class="open-input" type="file" :accept="touch ? null : accept" hidden @change="onChosen">
    <WatchRoomPage v-if="workspace.editorTab === 'room'"/>
    <template v-else>
      <EditToolbar v-if="project.image && workspace.editMode"/>
      <!-- With no drawing (Manage fonts or Palettes on the start screen), the palette layer or the color layer opens at the
           work area's top right, mounted side by side as in EditToolbar, so the one opening can close the other. -->
      <div v-else-if="!project.image && (workspace.paletteLayerOpen || workspace.colorBox)" class="layer-anchor">
        <CharPaletteLayer v-if="workspace.paletteLayerOpen" @close="workspace.paletteLayerOpen = false"/>
        <ColorLayer v-if="workspace.colorBox"/>
      </div>
      <DropZone ref="area" @file-dropped="handleFileSelected">
        <div class="edit-viewport viewport" :class="{ editing: workspace.editMode }" v-if="project.image">
          <InputEditor v-if="workspace.editorTab === 'input'"/>
          <AnsiEditor v-if="workspace.editorTab === 'output' || workspace.editorTab === 'vector'" :view="workspace.editorTab"/>
          <SauceEditor v-if="workspace.editorTab === 'sauce'"/>
        </div>

        <ZeroState v-else :ready="ready" :recent="recent" :open-recent="openRecent" @browse="browse" @start-blank="startBlank"/>
      </DropZone>
      <ChoiceDialog
          v-if="workspace.artDrop"
          :title="artTitle"
          :sub="artSub"
          :choices="artChoices"
          @choose="chooseArt"
          @cancel="workspace.artDrop = null"
      />
      <KeysPanel v-if="project.image && project.animate && workspace.editMode && workspace.editorTab === 'vector' && workspace.keysOpen"/>
      <AnimationBar v-if="project.image && project.animate && workspace.editMode"/>
    </template>
    <PluginOffer v-if="workspace.pluginOffer" :opener="opener"/>
    <div v-if="workspace.softKeyboard" class="under-keyboard" aria-hidden="true"></div>
  </section>
</template>

<style scoped>
section.edit-workspace {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  flex: 1;
  border-radius: 5px;
  background: var(--surface-1);
  border: 1px solid var(--accent);
  overscroll-behavior: none;
}

section.edit-workspace.editing.image {
  background-size: 20px 20px;
  background-position: 0 0, 0 10px, 10px -10px, -10px 0;
  background-color: var(--checkerboard);
  background-image: linear-gradient(45deg, var(--surface-dark) 25%, transparent 25%),
  linear-gradient(-45deg, var(--surface-dark) 25%, transparent 25%),
  linear-gradient(45deg, transparent 75%, var(--surface-dark) 75%),
  linear-gradient(-45deg, transparent 75%, var(--surface-dark) 75%);
}

/* Below what a touch screen's keyboard leaves showing, the workspace's plain ground: a keyboard you can see through
   (iOS's), or its gap as it slides in, would show the settings drawer under the workspace. Fixed, so the workspace's
   clip doesn't hide it. */
div.under-keyboard {
  position: fixed;
  top: calc(var(--seen-top, 0px) + var(--seen-height, 100dvh));
  left: 0;
  right: 0;
  height: 100lvh;
  background: var(--surface-1);
  pointer-events: none;
}

div.layer-anchor {
  position: relative;
  height: 0;
}

div.viewport {
  display: flex;
  flex: 1;
  min-width: 100%;
  min-height: 100%;
}

@media (max-width: 768px) {
  section.edit-workspace {
    position: fixed;
    width: 100vw;
    height: var(--seen-height, 100dvh);
    top: var(--seen-top, 0px);
    left: 0;
    border: 0;
    border-radius: 0;
    transform-origin: left center;
    transition: transform 0.2s ease, border-radius 0.2s ease, box-shadow 0.2s ease;
    box-shadow: 0 4px 12px color-mix(in srgb, var(--shadow) 40%, transparent);
  }

  /* The settings drawer open: the workspace shifts over and shrinks a little, a card with square top corners and
     the screen's own at its foot, tilted on its left edge with its right side toward you. No browser says how round a
     screen's corners are, so --screen-radius is a guess (a recent iPhone's); the shrink would shrink it too, so it's set
     that much larger. Pulled by a swipe from the left (settings-pulled), it's that far along the way, --pulled of it, at
     once, as the finger goes. */
  section.edit-workspace.settings-open,
  section.edit-workspace.settings-pulled {
    --pulled: 1;
    --shrink: calc(1 - 0.03 * var(--pulled));
    --tilt: calc(-6deg * var(--pulled));
    --screen-radius: calc(48px * var(--pulled));
    transform: perspective(800px) translateX(calc(260px * var(--pulled))) scale(var(--shrink)) rotateY(var(--tilt));
    border-radius: 0 0 calc(var(--screen-radius) / var(--shrink)) calc(var(--screen-radius) / var(--shrink));
    box-shadow: 0 0 40px color-mix(in srgb, var(--shadow) calc(50% * var(--pulled)), transparent);
  }
  section.edit-workspace.settings-pulled {
    --pull-transition: none;   /* what moves with it inside (EditTabs' ☰) follows the finger too */
    transition: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  section.edit-workspace {
    transition: none;
  }
}
</style>
