<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, useTemplateRef, nextTick } from 'vue';
import { useLocalStorage } from '@vueuse/core';
import { useI18n } from 'vue-i18n';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { usePaletteStore } from '@/store/PaletteStore';
import { UNICODE_BLOCKS, fitsGrid, parseFind } from '@/lib/charPalettes';
import { CP437, cp437Byte, isCp437 } from '@/lib/Cp437';
import { cellWidth } from '@/lib/CharWidth';
import { SLOT_CHARS, charsetOf, fromText, slotChars, slotOf, toText } from '@/lib/BitmapFont';
import { ownsKey } from '@/lib/fields';
import { toast } from '@/composables/useToast';
import { writePaletteFile, readPaletteFile, paletteFileName } from '@/lib/PaletteFile';
import { downloadBlob } from '@/document/projectIO';
import FontsPage from '@/components/FontsPage.vue';
import FloatingPanel from '@/components/FloatingPanel.vue';
import ArrowIcon from '@/components/ArrowIcon.vue';
import DropdownMenu from '@/components/DropdownMenu.vue';
import GlyphZoom from '@/components/GlyphZoom.vue';
import { useGlyphZoom } from '@/composables/useGlyphZoom';
import { vMore } from '@/lib/vMore';

// The character palette layer: one element in two sizes. Compact, it's the list of palettes (each
// shown as its 12 glyphs) for choosing one; Edit grows the same element into the editor, with the
// selected palette's slots and glyph sources. Built-ins are locked: the first edit makes your copy.
// The list puts the drawing's bitmap font's palettes first, then yours, the built-ins, and (folded)
// yours for fonts not loaded. Beside the Palettes page is the Fonts page (FontsPage), always the wide size. Its frame,
// the sizes and forms the layer takes, is FloatingPanel's.
const emit = defineEmits(['close']);
const { t } = useI18n();
const project = useProjectStore();
const workspace = useWorkspaceStore();
const palettes = usePaletteStore();
const panel = useTemplateRef('panel');
const root = computed(() => panel.value?.root); // the layer's element, which has the keyboard

const editing = ref(false);
const currentId = ref(palettes.active.id); // the highlighted row; the palette being edited
const target = ref(0);                     // the aimed slot
const filter = ref('');
const find = ref('');
const source = ref('cp437');
const block = ref(0);
const hint = ref({ text: '', warn: false });
const hoveredChar = ref(null);
const tieOpen = ref(false);         // the editor head's tie menu
const moreOpen = ref(false);        // the editor head's … menu: Duplicate and Export
const importer = useTemplateRef('importer');
const onFonts = computed(() => workspace.paletteLayerPage === 'fonts');
const fontsPage = useTemplateRef('fontsPage');

const current = computed(() => palettes.all.find(p => p.id === currentId.value) ?? palettes.active);
const matches = (p) => {
  const f = filter.value.trim().toLowerCase();
  return !f || p.name.toLowerCase().includes(f) || p.glyphs.join('').includes(f);
};
const font = computed(() => palettes.currentFont); // the drawing's bitmap font: its glyphs are the only ones a cell takes
const inUse = computed(() => palettes.fontInUse); // the font a palette can be tied to: that one, or the TrueType font in use
const isUnloaded = (p) => palettes.unloaded.some(u => u.id === p.id);
const groups = computed(() => [
  // a bitmap font's group always shows, to offer + New; another font's once a palette is tied to it
  (font.value || palettes.tied.length) && { key: 'tied', label: t('palette.layer.forFont', { name: inUse.value.name }), rows: palettes.tied.filter(matches) },
  { key: 'yours', label: t('common.yours'), rows: palettes.general.filter(matches) },
  { key: 'builtin', label: t('common.builtIn'), rows: palettes.builtins.filter(matches) },
  palettes.unloaded.length && { key: 'unloaded', label: t('palette.layer.unloaded'), rows: palettes.unloaded.filter(matches) },
].filter(Boolean));
// Every group folds on its title, as the Fonts page's do, and stays folded in this browser; For fonts not loaded starts
// folded. A fold only tidies the list: Built-in's Hide is what takes the built-ins off the strip.
const folds = useLocalStorage('phosphor.charPaletteGroups', ['unloaded']);
const open = (key) => !folds.value.includes(key);
const fold = (key) => { folds.value = open(key) ? [...folds.value, key] : folds.value.filter((k) => k !== key); };
// The rows on screen, in order (a folded group has none).
const visible = computed(() => groups.value.flatMap(g => (open(g.key) ? g.rows : [])));
// The current palette's row brought into view: its group unfolded if it was folded, and the list scrolled to it. For a
// palette just made (New, Duplicate, a built-in's copy on its first edit) and a step with the arrow keys.
const reveal = (id) => {
  const group = groups.value.find(g => g.rows.some(p => p.id === id));
  if (group && !open(group.key)) fold(group.key);
  nextTick(() => root.value?.querySelector('.row.current')?.scrollIntoView({ block: 'nearest' }));
};

// Whether a glyph can go in a cell: one or two columns wide, as a terminal lays it out; with a drawing font, one it holds.
// A slot whose own character a block took has none to put in (tookFrom).
const fits = (char) => fitsGrid(char) && (!project.drawingFont || (slotOf(char, project.drawingFont) !== null && !tookFrom(char)));
const code = (char) => `U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;
// A glyph as text: in a Latin-1 font, the character its slot is (a cell holds é as CP437's Θ: BitmapFont.toText).
const asText = (char) => toText(char, project.drawingFont);
const latin1 = computed(() => charsetOf(project.drawingFont) === 'latin1');

// The glyphs the source pane shows, plus a note above them.
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i));
const findResult = computed(() => parseFind(find.value));
const visibleBlocks = computed(() => {
  const query = findResult.value?.kind === 'block' ? findResult.value.query.toLowerCase() : '';
  return UNICODE_BLOCKS.map((b, i) => ({ name: b[0], index: i })).filter(b => !query || b.name.toLowerCase().includes(query));
});
// With a drawing font, only its glyphs: CP437 is its 256 slots (slot 0 too), the other panes what it holds of theirs.
const pane = computed(() => {
  const shown = allPane.value;
  if (!project.drawingFont) return shown;
  if (tab.value === 'cp437' && !findResult.value) return { ...shown, chars: slotChars(project.drawingFont) };
  // Unicode's characters are text: a Latin-1 font holds é at its own byte (fromText), and has none of what Latin-1 lacks.
  const held = latin1.value ? [...new Set(shown.chars.flatMap((c) => { const h = fromText(c, project.drawingFont); return h === ' ' && c !== ' ' ? [] : [h]; }))] : shown.chars;
  return { ...shown, chars: held.filter((c) => slotOf(c, project.drawingFont) !== null) };
});
// A font drawing has no Unicode tab: its font tab stands in for it (a block find still shows under it, filtered).
const tab = computed(() => (font.value && source.value === 'unicode' ? 'cp437' : source.value));
const allPane = computed(() => {
  const found = findResult.value;
  if (found?.kind === 'code') return { note: t('palette.layer.notes.codePoint'), chars: found.chars };
  if (found?.kind === 'paste') return { note: t('palette.layer.notes.pasted'), chars: found.chars };
  if (found?.kind === 'block' || tab.value === 'unicode') {
    const shown = visibleBlocks.value;
    const index = shown.some(b => b.index === block.value) ? block.value : shown[0]?.index ?? 0;
    return { blocks: shown, block: index, chars: range(UNICODE_BLOCKS[index][1], UNICODE_BLOCKS[index][2]) };
  }
  if (tab.value === 'drawing') return { note: t('palette.layer.notes.inDrawing'), chars: [...new Set(project.cells.map(c => c.char))] };
  if (tab.value === 'recent') return { note: t('palette.layer.notes.recent'), chars: palettes.recentChars };
  return { chars: [...CP437].map((c, i) => (i === 0 ? '' : c)) };
});
// The glyphs drawn as the Fonts page's sheet draws a font's slots: a bitmap font at its size, twice it when it's too small
// to read, else 16px; a long press shows one large (a click picks it).
const paneHeight = computed(() => project.drawingFont?.height ?? 16);
const paneSize = computed(() => `${paneHeight.value < 12 ? 2 * paneHeight.value : paneHeight.value}px`);
const { zoom, show, close: closeZoom, press, release, pressedLong } = useGlyphZoom('button.g');
const pressGlyph = (event, i, char) => press(event, (e) => zoom.value?.n !== i && show(e, i, char, 'var(--display-font-family)', paneHeight.value));
const zoomLabel = (char) => (project.drawingFont ? t('palette.fonts.slot', { n: slotOf(char, project.drawingFont), char: asText(char) }) : `${code(char)} ${char}`);
const zoomOut = () => { closeZoom(); keepKeys(); };
watch(() => pane.value.chars, closeZoom);
const sourceTab = computed(() => (findResult.value?.kind === 'block' && !font.value ? 'unicode' : tab.value));

const setHint = (text = '', warn = false) => { hint.value = { text, warn }; };
const aimHint = () => {
  const slot = target.value + 1;
  const next = target.value + 2;
  const text = target.value < 11
    ? t('palette.layer.aimingNext', { slot, next })
    : t('palette.layer.aimingLast', { slot });
  setHint(text);
};

// Every edit goes through the store; the first edit to a built-in edits your copy instead.
const followFork = ({ id, forked }) => {
  currentId.value = id;
  if (!forked) return;
  reveal(id);
  toast(t('palette.forkedToast', { name: forked }));
};
const assign = (index, char, advance = true) => {
  if (char && !fits(char)) {
    setHint(t('palette.layer.unusableChar', { char }), true);
    return;
  }
  followFork(palettes.setSlot(current.value.id, index, char));
  if (char && advance) target.value = Math.min(11, index + 1);
  if (char && !isCp437(char) && !project.drawingFont) setHint(t('palette.layer.notCp437Warning', { char }), true);
  else aimHint();
};
const pickGlyph = (char) => {
  if (!char || !fits(char)) return;
  if (!editing.value) startEditing();
  assign(target.value, char);
};

// Only a palette that shows can be the one in use; one for a font not loaded opens in the editor instead.
const use = (id) => {
  if (palettes.shown.some(p => p.id === id)) palettes.activeId = id;
};
const onRowClick = (p) => {
  currentId.value = p.id;
  if (!editing.value && isUnloaded(p)) {
    startEditing();
  } else if (editing.value) {
    target.value = 0;
    aimHint();
  } else {
    use(p.id);
  }
};
const startEditing = () => {
  editing.value = true;
  target.value = 0;
  aimHint();
};
const toggleEditing = () => (editing.value ? (editing.value = false) : startEditing());

// + New under For <font> makes one tied to it; under Yours, one for any font.
const createPalette = (tied) => {
  const id = palettes.create();
  palettes.tie(id, tied ? inUse.value : null);
  currentId.value = id;
  reveal(id);
  startEditing();
};
const tie = (to) => {
  palettes.tie(current.value.id, to);
  tieOpen.value = false;
  keepKeys();
};

const exportPalettes = (list, name) => downloadBlob(new Blob([writePaletteFile(list)], { type: 'application/json' }), paletteFileName(name));
const exportYours = () => exportPalettes(palettes.all.filter(p => !p.builtin), t('common.yours'));
const onImport = async (event) => {
  const [file] = event.target.files;
  event.target.value = ''; // so the same file can be picked again
  if (!file) return;
  try {
    const list = readPaletteFile(await file.text(), file.name);
    const { added, waiting, unused } = palettes.importPalettes(list);
    // Palettes for a font not in use are said apart, each sentence counting those for its fonts.
    const says = (key, fonts) => {
      const n = list.filter(p => fonts.includes(p.font?.name)).length;
      return fonts.length ? [t(key, { n, fonts: fonts.join(', ') }, n)] : [];
    };
    const notes = [...says('palette.file.addedWaiting', waiting), ...says('palette.file.addedUnused', unused)];
    toast(notes.length ? notes.join(' ') : t('palette.file.added', { n: added }, added));
  } catch (error) {
    toast(error.message);
  }
};
const duplicate = () => {
  const id = palettes.duplicate(current.value.id);
  if (!id) return;
  currentId.value = id;
  reveal(id);
};
const remove = () => {
  palettes.remove(current.value.id);
  currentId.value = palettes.active.id;
};
const rename = (event) => {
  const name = event.target.textContent.trim();
  if (name) palettes.rename(current.value.id, name);
  else event.target.textContent = current.value.name;
};

// Drag a glyph onto a slot, or a slot onto another to swap them.
const dragOver = ref(-1);
const onDragStart = (event, payload) => event.dataTransfer.setData('text/plain', payload);
const onDrop = (event, index) => {
  dragOver.value = -1;
  const data = event.dataTransfer.getData('text/plain');
  // Dropping something onto where it already is changes nothing (and mustn't fork a built-in).
  if (data.startsWith('slot:')) {
    const from = Number(data.slice(5));
    if (from !== index) followFork(palettes.swapSlots(current.value.id, from, index));
  } else if (data.startsWith('glyph:') && current.value.glyphs[index] !== data.slice(6)) {
    assign(index, data.slice(6), false);
  }
};

// A font slot whose own character a block took (Blocks, on the Fonts page) has a private-use stand-in in the sheet.
// A Latin-1 font's are its letters' (Û at DB), held by number whatever block it draws.
const tookFrom = (char) => {
  const n = char.codePointAt(0) - 0xE000, font = project.drawingFont;
  if (!font || latin1.value || n < 0 || n > 255) return null;
  const from = slotOf(SLOT_CHARS[n], font);
  return from === null ? null : { n, char: SLOT_CHARS[n], from };
};
const info = computed(() => {
  const char = hoveredChar.value;
  if (!char) return t('palette.layer.hoverDefault');
  const took = tookFrom(char);
  if (took) return [t('palette.fonts.slot', { n: took.n, char }), t('palette.layer.infoBlockTook', took)].join(' · ');
  const byte = latin1.value ? slotOf(char, project.drawingFont) : cp437Byte(char); // a Latin-1 font's byte is its slot
  const slot = current.value.glyphs.indexOf(char);
  const parts = [
    `${asText(char)}  ${code(asText(char))}`,
    byte !== null && (latin1.value || isCp437(char)) ? t(latin1.value ? 'palette.layer.infoLatin1' : 'palette.layer.infoCp437', { byte }) : t('palette.layer.infoUtf8Only'),
  ];
  if (!fitsGrid(char)) parts.push(t('palette.layer.infoDoesntFit'));
  else if (!fits(char)) parts.push(t('palette.layer.infoCantUse'));
  else if (cellWidth(char) === 2) parts.push(t('palette.layer.infoWide'));
  if (slot >= 0) parts.push(t('palette.layer.infoOnSlot', { slot: slot + 1 }));
  return parts.join(' · ');
});

const onGlyphHover = (char) => {
  if (char) hoveredChar.value = char;
};

const onKeyDown = (event) => {
  if (ownsKey(event.target, event)) {
    if (event.key === 'Escape') event.target.blur();
    return;
  }
  if (onFonts.value) { // the Fonts page: the arrow keys choose a font, Escape closes
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') fontsPage.value?.step(event.key === 'ArrowDown' ? 1 : -1);
    else if (event.key === 'Escape') emit('close');
    else return;
    event.preventDefault();
    return;
  }
  const list = visible.value;
  const i = list.findIndex(p => p.id === currentId.value);
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    const next = list[Math.max(0, Math.min(list.length - 1, i + (event.key === 'ArrowDown' ? 1 : -1)))];
    if (next) {
      currentId.value = next.id;
      if (!editing.value) use(next.id);
      reveal(next.id);
    }
  } else if (event.key === 'Enter' && event.target === root.value) {
    use(currentId.value);
  } else if (event.key.toLowerCase() === 'e' && !event.metaKey && !event.ctrlKey && !event.altKey) {
    toggleEditing();
  } else if (event.key === 'Backspace' && editing.value) {
    assign(target.value, '', false);
  } else if (event.key === 'Escape') {
    if (tieOpen.value || moreOpen.value) tieOpen.value = moreOpen.value = false;
    else if (editing.value && !fromFonts.value) editing.value = false;
    else emit('close');
  } else {
    return;
  }
  event.preventDefault();
};

// A press anywhere but in the tie or the head's … menu shuts it (a press outside the layer is FloatingPanel's: it closes the layer).
const onPointerDown = (event) => {
  if (tieOpen.value && !event.target.closest?.('.tie')) tieOpen.value = false;
  if (moreOpen.value && !event.target.closest?.('.head .more')) moreOpen.value = false;
};

// Leaving the editor unmounts whatever had focus in it: keep the keyboard on the layer.
watch(editing, (on) => {
  if (!on) nextTick(() => root.value?.focus());
});
// The same for any button that goes away once pressed (a page's, the tie menu's, the Fonts page's actions).
const keepKeys = () => panel.value?.keepKeys();
// From the wide Fonts page, the Palettes page opens in the editor, so the layer keeps its width; Escape there closes
// the layer, as it does on Fonts, rather than shrinking it to the list.
const fromFonts = ref(false);
watch(() => workspace.paletteLayerPage, (page, was) => {
  if (page === 'palettes' && was === 'fonts') {
    startEditing();
    fromFonts.value = true;
  }
  keepKeys();
});
watch(editing, (on) => { if (!on) fromFonts.value = false; });

watch([currentId, editing], () => { tieOpen.value = moreOpen.value = false; });

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown, true);
  nextTick(() => root.value?.focus());
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true);
  workspace.paletteLayerOpen = false; // however it closes, the Text tool gets its keys back
});
</script>

<template>
  <FloatingPanel ref="panel" class="palette-layer" :wide="editing || onFonts" :label="t('palette.layer.dialogAria')" keep="[data-palette-toggle]" @keydown="onKeyDown" @close="emit('close')">
    <template #tabs>
      <div class="tablist" role="tablist" :aria-label="t('palette.pages.aria')">
        <button role="tab" :class="{ on: !onFonts }" :aria-selected="!onFonts" @click="workspace.paletteLayerPage = 'palettes'">{{ t('palette.pages.palettes') }}</button>
        <button role="tab" :class="{ on: onFonts }" :aria-selected="onFonts" @click="workspace.paletteLayerPage = 'fonts'">{{ t('palette.pages.fonts') }}</button>
      </div>
    </template>
    <FontsPage v-if="onFonts" ref="fontsPage" :stage="panel?.stage" @acted="keepKeys"/>
    <!-- the Palettes page -->
    <div v-else class="page" :class="{ editing }">
      <!-- the list: choose a palette -->
      <div class="list-side">
        <div class="top">
          <input v-model="filter" type="search" :placeholder="t('palette.layer.filterPlaceholder')" :aria-label="t('palette.layer.filterAria')">
          <button @click="toggleEditing">{{ editing ? t('palette.layer.doneBtn') : t('palette.layer.editBtn') }}</button>
        </div>
        <div v-more class="list">
          <template v-for="g in groups" :key="g.key">
            <div class="group">
              <button class="group-head" :aria-expanded="open(g.key)" @click="fold(g.key)">
                <svg class="chevron" viewBox="0 0 448 512" aria-hidden="true"><path d="M201.4 342.6c12.5 12.5 32.8 12.5 45.3 0l160-160c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0L224 274.7 86.6 137.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3l160 160z"/></svg>
                <span class="label">{{ g.label }}</span><span class="n"> · {{ g.rows.length }}</span>
              </button>
              <span v-if="g.key === 'tied'" class="actions">
                <button class="new" @click="createPalette(true)">{{ t('palette.layer.newBtn') }}</button>
              </span>
              <!-- a popover, so the list's scrolling doesn't cut it off, flipped above the … where there's no room below -->
              <DropdownMenu v-if="g.key === 'yours'" class="more" :label="t('palette.layer.yoursMoreAria')" :trigger-label="t('palette.layer.yoursMoreAria')">
                <template #trigger>…</template>
                <button @click="createPalette(false); keepKeys()">{{ t('palette.layer.newPalette') }}</button>
                <button @click="importer.click()">{{ t('palette.layer.import') }}</button>
                <button :disabled="!palettes.all.some(p => !p.builtin)" @click="exportYours(); keepKeys()">{{ t('palette.layer.export') }}</button>
              </DropdownMenu>
            </div>
            <template v-if="open(g.key)">
              <div
                  v-for="p in g.rows"
                  :key="p.id"
                  class="row"
                  :class="{ current: p.id === currentId, active: p.id === palettes.active.id }"
                  @click="onRowClick(p)"
                  @dblclick="use(p.id); startEditing()"
              >
                <div class="name"><span>{{ g.key === 'unloaded' ? `${p.name} · ${p.font.name}` : p.name }}</span><em v-if="p.builtin">{{ p.glyphs.every(c => !c || isCp437(c)) ? '' : t('palette.layer.utf8') }}</em></div>
                <div class="glyphs"><span v-for="(c, i) in p.glyphs" :key="i" class="glyph-cell" :class="{ empty: !c }">{{ c || '·' }}</span></div>
              </div>
            </template>
          </template>
        </div>
        <input ref="importer" type="file" accept=".json,application/json" hidden @change="onImport">
      </div>

      <!-- the editor: slots and glyph sources -->
      <div v-if="editing" class="edit-side">
        <div class="head">
          <span
              class="title"
              :contenteditable="!current.builtin"
              spellcheck="false"
              @blur="rename"
              @keydown.enter.prevent="$event.target.blur()"
          >{{ current.name }}</span>
          <span v-if="current.builtin" class="lock"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><path d="M192 288V192A128 128 0 0 1 448 192V288H384V192A64 64 0 0 0 256 192V288ZM176 288H464A48 48 0 0 1 512 336V528A48 48 0 0 1 464 576H176A48 48 0 0 1 128 528V336A48 48 0 0 1 176 288Z"/></svg>{{ t('palette.layer.lockedNote') }}</span>
          <span v-if="!current.builtin" class="tie">
            <button class="ghost" :aria-expanded="tieOpen" @click="tieOpen = !tieOpen">{{ current.font ? t('palette.layer.forFont', { name: current.font.name }) : t('palette.layer.anyFont') }}<ArrowIcon :turn="90" :size="12"/></button>
            <span v-if="tieOpen" class="menu">
              <button v-if="current.font" @click="tie(null)">{{ t('palette.layer.untie') }}</button>
              <button v-if="current.font?.id !== inUse.id" @click="tie(inUse)">{{ t('palette.layer.tieTo', { name: inUse.name }) }}</button>
            </span>
          </span>
          <span class="spacer"></span>
          <span class="more">
            <button class="ghost" :title="t('palette.layer.moreAria')" :aria-label="t('palette.layer.moreAria')" :aria-expanded="moreOpen" @click="moreOpen = !moreOpen">…</button>
            <span v-if="moreOpen" class="menu">
              <button @click="moreOpen = false; duplicate(); keepKeys()">{{ t('palette.layer.duplicateBtn') }}</button>
              <button @click="moreOpen = false; exportPalettes([current], current.name); keepKeys()">{{ t('palette.layer.export') }}</button>
              <button v-if="!current.builtin" @click="moreOpen = false; remove(); keepKeys()">{{ t('palette.layer.deletePalette') }}</button>
            </span>
          </span>
        </div>

        <div class="slots">
          <div
              v-for="(g, i) in current.glyphs"
              :key="i"
              class="slot"
              :class="{ target: i === target, over: i === dragOver, bad: g && !fits(g) }"
              role="button"
              tabindex="0"
              :aria-label="t('palette.layer.aimAtAria', { n: i + 1 })"
              :draggable="!!g"
              @click="target = i; aimHint()"
              @keydown.enter.space.prevent.stop="target = i; aimHint()"
              @dragstart="onDragStart($event, `slot:${i}`)"
              @dragover.prevent="dragOver = i"
              @dragleave="dragOver = -1"
              @drop.prevent="onDrop($event, i)"
          >
            <small>F{{ i + 1 }}</small>
            <span class="glyph-cell">{{ g || ' ' }}</span>
            <button v-if="g" class="clear" :title="t('common.clear')" :aria-label="t('palette.layer.clearSlotAria')" @click.stop="assign(i, '', false)">×</button>
            <span v-if="g && !isCp437(g)" class="badge">{{ t('palette.layer.utf8') }}</span>
          </div>
        </div>
        <div class="hint" :class="{ warn: hint.warn }">{{ hint.text }}</div>

        <div class="sources">
          <div class="tabs">
            <div class="tab-row"><!-- the rule is under the tabs only, not the find field's own border -->
              <button :class="{ on: sourceTab === 'cp437' }" @click="source = 'cp437'; find = ''">{{ font ? t('palette.layer.fontTab') : t('palette.layer.tabs.cp437') }}</button>
              <button v-if="!font" :class="{ on: sourceTab === 'unicode' }" @click="source = 'unicode'; find = ''">{{ t('palette.layer.tabs.unicode') }}</button>
              <button :class="{ on: sourceTab === 'drawing' }" @click="source = 'drawing'; find = ''">{{ t('palette.layer.tabs.inDrawing') }}</button>
              <button :class="{ on: sourceTab === 'recent' }" @click="source = 'recent'; find = ''">{{ t('palette.layer.tabs.recent') }}</button>
            </div>
            <input v-model="find" :placeholder="t('palette.layer.findPlaceholder')" :aria-label="t('palette.layer.findAria')">
          </div>
          <div class="pane-frame">
            <div v-more class="pane">
              <div v-if="pane.note" class="note">{{ pane.note }}</div>
              <div v-if="pane.blocks" class="blocks">
                <button v-for="b in pane.blocks" :key="b.index" :class="{ on: b.index === pane.block }" @click="block = b.index">{{ b.name }}</button>
              </div>
              <div class="grid" :style="{ fontSize: paneSize, '--display-font-size': paneSize }">
                <button
                    v-for="(char, i) in pane.chars"
                    :key="i + char"
                    class="g"
                    :class="{ inset: char && current.glyphs.includes(char), utf: char && !isCp437(char) && !project.drawingFont, bad: char && !fits(char) }"
                    :disabled="!char"
                    :aria-disabled="char && !fits(char) ? 'true' : undefined"
                    :draggable="!!char && fits(char)"
                    @mouseenter="onGlyphHover(char)"
                    @dragstart="onDragStart($event, `glyph:${char}`)"
                    @pointerdown="char && fits(char) && pressGlyph($event, i, char)"
                    @pointerup="release"
                    @pointerleave="release"
                    @pointercancel="release"
                    @contextmenu.prevent
                    @click="pressedLong(i) || pickGlyph(char)"
                ><span class="glyph-cell">{{ char || ' ' }}</span></button>
              </div>
              <GlyphZoom v-if="zoom" :key="zoom.n" :char="zoom.char" :family="zoom.family" :size="zoom.size" :cell="zoom.cell" :label="zoomLabel(zoom.char)" @close="zoomOut"/>
            </div>
          </div>
          <div class="info">{{ info }}</div>
        </div>
      </div>
    </div>
  </FloatingPanel>
</template>

<style scoped src="./tabStrip.css"></style>
<style scoped>
/* The Palettes page's own; the layer's frame and the rules every page shares are FloatingPanel's. While editing, a
   palette's row of glyphs isn't cut short. */
div.page.editing div.row div.glyphs {
  overflow: visible;
}

/* Yours' …: a plain ghost button, as the editor head's is, and its menu doesn't take the group title's capitals. */
div.group .more :deep(button.dropdown-trigger) {
  height: auto;
  padding: 4px 8px;
  border: none;
  background: transparent;
  color: var(--text-dim);
  font-size: var(--ui-12, 12px);
}
div.group .more :deep(button.dropdown-trigger:hover:not(:disabled)) {
  background: var(--surface-3);
  color: var(--text);
}
div.group .more :deep(div.dropdown-content) {
  font-weight: normal;
  letter-spacing: normal;
  text-transform: none;
}

button.new {
  padding: 2px 6px;
  border: none;
  border-radius: 3px;
  background: transparent;
  color: var(--accent);
  font: inherit;
  cursor: pointer;
}

button.new:hover:not(:disabled) {
  background: var(--surface-3);
}

button.new:disabled {
  opacity: 0.4;
  cursor: default;
}

div.glyphs {
  display: flex;
  gap: 2px;
  overflow: hidden;
}

span.title[contenteditable="true"]:focus {
  background: var(--surface-2);
  box-shadow: 0 0 0 1px var(--accent);
}

span.lock {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--ui-11, 11px);
  color: var(--text-muted);
}

span.lock svg {
  width: 11px;
  height: 11px;
  fill: currentColor;
}

div.slots {
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  gap: 4px;
}

div.slot {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 4px 2px 2px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface-2);
  cursor: pointer;
  user-select: none;
}

div.slot:hover {
  border-color: var(--text-muted);
}

div.slot.target {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}

/* A slot holding what the drawing's font lacks (kept, marked as the sources mark it). */
div.slot.bad span.glyph-cell {
  opacity: 0.4;
  text-decoration: line-through;
}

div.slot.over {
  border-color: var(--accent);
  background: var(--surface-3);
}

div.slot small {
  font-size: var(--ui-8, 8px);
  color: var(--text-muted);
  line-height: 1;
}

div.slot span.glyph-cell {
  font-size: 16px; /* fixed: a character as the art has it */
  line-height: 1.2;
}

button.clear {
  position: absolute;
  top: 1px;
  right: 1px;
  width: 14px;
  height: 14px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--text-muted);
  font-size: var(--ui-11, 11px);
  line-height: 1;
  cursor: pointer;
  display: none;
}

div.slot:hover button.clear {
  display: block;
}

button.clear:hover {
  color: var(--text);
  background: var(--surface-4);
}

span.badge {
  position: absolute;
  bottom: 1px;
  right: 2px;
  font-size: var(--ui-7, 7px);
  color: var(--accent);
  line-height: 1;
}

div.hint {
  min-height: 16px;
  font-size: var(--ui-11, 11px);
  color: var(--text-muted);
}

div.hint.warn {
  color: var(--accent-hot);
}

div.sources {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  gap: 6px;
}

/* The sources' tabs as the Fonts page's Blocks | Lines | Sets: small capitals, the one open underlined, a rule under them. */
div.sources div.tabs {
  display: flex;
  align-items: center;
  gap: 10px;
}

div.sources div.tab-row {
  display: flex;
  flex: 1;
  align-self: stretch;
  border-bottom: 1px solid var(--surface-3);
}

div.sources div.tabs button {
  align-self: stretch;
  padding: 4px 10px 6px 0;
  margin-right: 10px;
  border: none;
  border-radius: 0;
  background: none;
  box-shadow: none;
  color: var(--text-muted);
  font: inherit;
  font-size: var(--ui-11, 11px);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.3s ease;
}

div.sources div.tabs button:hover {
  transform: none;
  background: none;
}

div.sources div.tabs button:not(.on):hover {
  color: var(--accent);
}

div.sources div.tabs button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

div.sources div.tabs button.on {
  color: var(--text);
  box-shadow: inset 0 -2px var(--accent);
}

div.sources div.tabs input {
  width: 240px;
  padding: 3px 8px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: var(--ui-11, 11px);
}

/* The pane's frame, apart from the pane so its fade (v-more) leaves the border and background whole. */
div.pane-frame {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 108px; /* the pane's 96px and its padding; as tall as the layer lets it be */
  overflow: hidden;
  border: 1px solid var(--surface-3);
  border-radius: 4px;
  background: var(--surface-0);
}

div.pane {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow: auto; /* across too, on a phone: 16 glyphs to a row */
  padding: 6px;
  gap: 6px;
}

div.blocks {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 2px;
}

div.blocks button {
  padding: 2px 6px;
  border: 1px solid var(--border);
  border-radius: 3px;
  background: var(--surface-1);
  color: var(--text-dim);
  font: inherit;
  font-size: var(--ui-11, 11px);
  cursor: pointer;
}

div.blocks button.on {
  background: var(--accent);
  color: var(--text-on-accent);
  border-color: var(--accent);
}

/* 16 to a row, as the Fonts page's sheet: a glyph never narrower than 28px or a little more than itself. */
div.pane div.grid {
  grid-template-columns: repeat(16, minmax(max(28px, 1.25em), 1fr));
  line-height: 1;
}

button.g {
  -webkit-touch-callout: none; /* a long press is a closer look, not the phone's menu */
  user-select: none;
  display: flex;
  font-size: inherit; /* the grid's: its glyph is the sheet's size */
  align-items: center;
  justify-content: center;
  aspect-ratio: 1;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 3px;
  background: var(--surface-1);
  color: var(--text);
  cursor: pointer;
  position: relative;
}

button.g:hover:not(:disabled) {
  border-color: var(--accent);
  background: var(--surface-2);
}

button.g.inset {
  box-shadow: inset 0 0 0 1px var(--text-muted);
}

button.g.utf {
  border-bottom-color: var(--accent);
}

button.g.bad {
  opacity: 0.3;
  cursor: not-allowed;
  text-decoration: line-through;
}

button.g:disabled {
  opacity: 0.25;
  cursor: default;
}
</style>
