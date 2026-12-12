<script setup>
import { ref, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useProjectStore } from '@/store/ProjectStore';
import { usePaletteStore } from '@/store/PaletteStore';
import { UNICODE_BLOCKS, fitsGrid, fitsFont, parseFind, tookFrom } from '@/lib/charPalettes';
import { CP437, cp437Byte, isCp437 } from '@/lib/Cp437';
import { cellWidth } from '@/lib/CharWidth';
import { charsetOf, fromText, slotChars, slotOf, toText } from '@/lib/BitmapFont';
import GlyphZoom from '@/components/GlyphZoom.vue';
import { useGlyphZoom } from '@/composables/useGlyphZoom';
import { vMore } from '@/lib/vMore';

// The characters to pick from, as the character palette's editor and the Fonts page (a TrueType font's Blocks, Lines
// and Sets) show them: tabs for CP437 (a bitmap font's own 256 slots), Unicode by block, what's in the drawing and
// what was used lately, and a find field. A click picks a glyph (pick); one can be dragged as `glyph:<char>` in
// text/plain (droppedGlyph); a long press shows it large; the line under them says what's hovered.
const props = defineProps({
  font: { type: Object, default: null }, // a bitmap font: only its glyphs are offered
  family: { type: String, default: '' }, // the CSS font family the glyphs draw in, else the display font's
  inset: { type: Array, default: () => [] }, // the characters already in what's being made: marked, and their slot said
  accepts: { type: Function, default: null }, // a narrower rule for what can be picked (one cell wide, say)
});
const emit = defineEmits(['pick', 'closed']); // closed: the large glyph put away
const { t } = useI18n();
const project = useProjectStore();
const palettes = usePaletteStore();

const find = ref('');
const source = ref('cp437');
const block = ref(0);
const hoveredChar = ref(null);

const fits = (char) => fitsFont(char, props.font) && (!props.accepts || props.accepts(char));
const code = (char) => `U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;
// A glyph as text: in a Latin-1 font, the character its slot is (a cell holds é as CP437's Θ: BitmapFont.toText).
const asText = (char) => toText(char, props.font);
const latin1 = computed(() => charsetOf(props.font) === 'latin1');

// The glyphs the pane shows, plus a note above them.
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i));
const findResult = computed(() => parseFind(find.value));
const visibleBlocks = computed(() => {
  const query = findResult.value?.kind === 'block' ? findResult.value.query.toLowerCase() : '';
  return UNICODE_BLOCKS.map((b, i) => ({ name: b[0], index: i })).filter(b => !query || b.name.toLowerCase().includes(query));
});
// A bitmap font has no Unicode tab: its font tab stands in for it (a block find still shows under it, filtered).
const tab = computed(() => (props.font && source.value === 'unicode' ? 'cp437' : source.value));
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
// With a bitmap font, only its glyphs: CP437 is its 256 slots (slot 0 too), the other panes what it holds of theirs.
const pane = computed(() => {
  const shown = allPane.value, font = props.font;
  if (!font) return shown;
  if (tab.value === 'cp437' && !findResult.value) return { ...shown, chars: slotChars(font) };
  // Unicode's characters are text: a Latin-1 font holds é at its own byte (fromText), and has none of what Latin-1 lacks.
  const held = latin1.value ? [...new Set(shown.chars.flatMap((c) => { const h = fromText(c, font); return h === ' ' && c !== ' ' ? [] : [h]; }))] : shown.chars;
  return { ...shown, chars: held.filter((c) => slotOf(c, font) !== null) };
});
const sourceTab = computed(() => (findResult.value?.kind === 'block' && !props.font ? 'unicode' : tab.value));

// The glyphs drawn as the Fonts page's sheet draws a font's slots: a bitmap font at its size, twice it when it's too small
// to read, else 16px; a long press shows one large (a click picks it).
const paneHeight = computed(() => props.font?.height ?? 16);
const paneSize = computed(() => `${paneHeight.value < 12 ? 2 * paneHeight.value : paneHeight.value}px`);
const gridStyle = computed(() => ({ fontSize: paneSize.value, '--display-font-size': paneSize.value, ...(props.family && { '--display-font-family': props.family }) }));
const { zoom, show, close: closeZoom, press, release, pressedLong } = useGlyphZoom('button.g');
const pressGlyph = (event, i, char) => press(event, (e) => zoom.value?.n !== i && show(e, i, char, props.family || 'var(--display-font-family)', paneHeight.value));
const zoomLabel = (char) => (props.font ? t('palette.fonts.slot', { n: slotOf(char, props.font), char: asText(char) }) : `${code(char)} ${char}`);
const zoomOut = () => { closeZoom(); emit('closed'); };
watch(() => pane.value.chars, closeZoom);

const info = computed(() => {
  const char = hoveredChar.value;
  if (!char) return t('palette.layer.hoverDefault');
  const took = tookFrom(char, props.font);
  if (took) return [t('palette.fonts.slot', { n: took.n, char }), t('palette.layer.infoBlockTook', took)].join(' · ');
  const byte = latin1.value ? slotOf(char, props.font) : cp437Byte(char); // a Latin-1 font's byte is its slot
  const slot = props.inset.indexOf(char);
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

const pick = (char) => { if (char && fits(char)) emit('pick', char); };
</script>

<template>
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
        <div class="grid" :style="gridStyle">
          <button
              v-for="(char, i) in pane.chars"
              :key="i + char"
              class="g"
              :class="{ inset: char && inset.includes(char), utf: char && !isCp437(char) && !font, bad: char && !fits(char) }"
              :disabled="!char"
              :aria-disabled="char && !fits(char) ? 'true' : undefined"
              :draggable="!!char && fits(char)"
              @mouseenter="char && (hoveredChar = char)"
              @dragstart="$event.dataTransfer.setData('text/plain', `glyph:${char}`)"
              @pointerdown="char && fits(char) && pressGlyph($event, i, char)"
              @pointerup="release"
              @pointerleave="release"
              @pointercancel="release"
              @contextmenu.prevent
              @click="pressedLong(i) || pick(char)"
          ><span class="glyph-cell">{{ char || ' ' }}</span></button>
        </div>
        <GlyphZoom v-if="zoom" :key="zoom.n" :char="zoom.char" :family="zoom.family" :size="zoom.size" :cell="zoom.cell" :label="zoomLabel(zoom.char)" @close="zoomOut"/>
      </div>
    </div>
    <div class="info">{{ info }}</div>
  </div>
</template>

<style scoped>
div.sources {
  container-type: inline-size; /* the find field takes a line of its own when it's narrow (a phone) */
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  gap: 6px;
}

/* The tabs as the Fonts page's Blocks | Lines | Sets: small capitals, the one open underlined, a rule under them. */
div.sources div.tabs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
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
  box-sizing: border-box;
  width: 240px;
  padding: 3px 8px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: var(--ui-11, 11px);
}

@container (max-width: 600px) {
  div.sources div.tabs input {
    width: 100%;
  }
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
