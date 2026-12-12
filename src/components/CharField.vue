<script setup>
// The character a shape or a fill draws with: typed into a field, or chosen from the palette's glyphs and every slot
// of the drawing's font. A choice writes no palette. The last grapheme typed counts, and a wide one is refused. In a
// drawing's font the character is kept as the font names its slot, or as typed when it has none (as typing keeps it,
// ProjectStore.typeAt), and drawn as its stand-in; the picker shows what's drawn.
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useProjectStore } from '@/store/ProjectStore';
import { usePaletteStore } from '@/store/PaletteStore';
import DropdownMenu from '@/components/DropdownMenu.vue';
import { cellWidth, graphemes, usableChar } from '@/lib/CharWidth';
import { SLOT_CHARS, fitFont, fromText, slotChars, slotIn } from '@/lib/BitmapFont';

// font: the font it's for, if not the drawing's (null: none, as the Fonts page's outline fonts take any character).
const props = defineProps({ modelValue: String, label: String, font: { type: Object, default: undefined } });
const emit = defineEmits(['update:modelValue']);
const { t } = useI18n();
const project = useProjectStore();
const palettes = usePaletteStore();

const font = computed(() => (props.font === undefined ? project.drawingFont : props.font));
const shown = (g) => (font.value ? fitFont(g, font.value) : g);
const held = (g) => (font.value ? slotIn(g, font.value) ?? g : g);
const palette = computed(() => palettes.active.glyphs.filter(Boolean));
const slots = computed(() => slotChars(font.value));
// A font's slot 0 (␀) is that font's own glyph; a drawing with no font has none, and CP437 shows byte 0 as a space.
const slotPicked = (c) => emit('update:modelValue', !font.value && c === SLOT_CHARS[0] ? ' ' : c);

function typed(event) {
  const g = graphemes(event.target.value).at(-1);
  if (g && usableChar(g) && cellWidth(g) === 1) emit('update:modelValue', held(fromText(g, font.value))); // typed text: a Latin-1 font's é at its byte
  event.target.value = props.modelValue; // a refused one puts the character back; an accepted one is shown by the prop
}
</script>

<template>
  <div class="char-field">
    <input class="glyph-cell char-input" :value="modelValue" :aria-label="label" :title="t('tools.charField.title')" @input="typed"/>
    <DropdownMenu align="left" :label="t('tools.charField.choose')">
      <div class="char-palette">
        <button v-for="(g, i) in palette" :key="i" class="glyph-cell" :data-char="g" @click="emit('update:modelValue', held(g))">{{ shown(g) }}</button>
      </div>
      <div class="char-slots">
        <button v-for="(c, i) in slots" :key="i" class="glyph-cell" :data-char="c" @click="slotPicked(c)">{{ c === '␀' ? ' ' : shown(c) }}</button>
      </div>
    </DropdownMenu>
  </div>
</template>

<style scoped>
.char-field {
  display: flex;
  align-items: center;
  gap: 2px;
}

.char-input {
  box-sizing: content-box;
  width: 2ch;
  padding: 2px 4px;
}

.char-palette,
.char-slots {
  display: grid;
  gap: 1px;
  padding: 4px;
}

.char-palette {
  grid-auto-flow: column;
  grid-auto-columns: min-content;
}

.char-slots {
  grid-template-columns: repeat(16, 1fr);
}

.char-palette button,
.char-slots button {
  padding: 2px;
}
</style>
