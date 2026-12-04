<script setup>
import { useI18n } from 'vue-i18n';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { usePaletteStore } from '@/store/PaletteStore';
import { typeAtCursor, toggleKeyboard } from '@/composables/useTextTool';
import { commandById } from '@/lib/commands';
import { keyLabel, keysFor } from '@/lib/keymap';

// The Text tool's F-key strip: the active palette's 12 glyphs (tap one to type it, which is how
// touch screens use F-keys), and the palette controls on the right. No palette name, so the strip
// never shifts; names are in the palette layer (EditToolbar's, which this opens on its Palettes page).
const { t } = useI18n();
const project = useProjectStore();
const workspace = useWorkspaceStore();
const palettes = usePaletteStore();
const keyOf = (id) => keyLabel(keysFor(commandById(id).keys)[0]); // the character set's steps (Ctrl+, and Ctrl+.)

const toggle = () => {
  if (!workspace.paletteLayerOpen) workspace.paletteLayerPage = 'palettes';
  workspace.paletteLayerOpen = !workspace.paletteLayerOpen;
};

const use = (glyph) => {
  if (!glyph) return;
  workspace.activeChar = glyph;
  typeAtCursor(project, workspace, glyph);
};
</script>

<template>
  <div class="palette-strip">
    <!-- A touch screen's own keyboard (no other way to open it there), first so a phone's row shows it unscrolled. -->
    <button
        class="nav keyboard"
        :class="{ on: workspace.softKeyboard }"
        :title="t('palette.strip.keyboard')"
        :aria-label="t('palette.strip.keyboard')"
        :aria-pressed="workspace.softKeyboard"
        data-keyboard-toggle
        @mousedown.prevent
        @click="toggleKeyboard(workspace)"
    ><svg viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" d="M2 3h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm1 2v2h2V5Zm3 0v2h2V5Zm3 0v2h2V5Zm3 0v2h2V5ZM3 8v2h2V8Zm3 0v2h2V8Zm3 0v2h2V8Zm3 0v2h2V8Zm-7 3v1h6v-1Z"/></svg></button>
    <div class="keys">
      <button
          v-for="(glyph, i) in palettes.active.glyphs"
          :key="i"
          class="key"
          :class="{ flash: palettes.flashIndex === i, empty: !glyph }"
          :title="glyph ? t('palette.strip.slotFilled', { n: i + 1, glyph }) : t('palette.strip.slotEmpty', { n: i + 1 })"
          :aria-label="t('palette.strip.slotAria', { n: i + 1 })"
          @mousedown.prevent
          @click="use(glyph)"
      >
        <small>F{{ i + 1 }}</small>
        <span class="glyph-cell">{{ glyph || ' ' }}</span>
      </button>
    </div>
    <div class="spacer"></div>
    <!-- Clicks don't take focus, so a following Space/Enter types instead of re-pressing the button. -->
    <button class="nav" :title="t('palette.strip.prevTitle', { key: keyOf('characters.setPrev') })" :aria-label="t('palette.strip.prevAria')" @mousedown.prevent @click="palettes.flip(-1)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11 2v12L3 8z"/></svg></button>
    <button
        class="nav"
        :class="{ on: workspace.paletteLayerOpen }"
        data-palette-toggle
        :title="t('palette.strip.palettes')"
        :aria-label="t('palette.strip.palettes')"
        @mousedown.prevent
        @click="toggle"
    ><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" aria-hidden="true"><rect x="144" y="42" width="60" height="60" rx="8"/><rect x="226" y="42" width="60" height="60" rx="8"/><rect x="308" y="42" width="60" height="60" rx="8"/><rect x="144" y="154" width="60" height="60" rx="8"/><rect x="226" y="154" width="60" height="60" rx="8"/><rect x="308" y="154" width="60" height="60" rx="8"/><rect x="144" y="266" width="60" height="60" rx="8"/><rect x="226" y="266" width="60" height="60" rx="8"/><rect x="308" y="266" width="60" height="60" rx="8"/><rect x="144" y="377" width="60" height="60" rx="8"/><rect x="226" y="377" width="60" height="60" rx="8"/><rect x="308" y="377" width="60" height="60" rx="8"/></svg></button>
    <button class="nav" :title="t('palette.strip.nextTitle', { key: keyOf('characters.setNext') })" :aria-label="t('palette.strip.nextAria')" @mousedown.prevent @click="palettes.flip(1)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 2v12l8-6z"/></svg></button>
  </div>
</template>

<style scoped>
/* As wide as the row, or its content when the row is narrower (the row scrolls). */
div.palette-strip {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  min-width: max-content;
}

div.keys {
  display: flex;
  gap: 3px;
}

/* A tight column: the F-label, then the glyph cell, with no padding or line-box slack. */
button.key {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 30px;
  margin-top: -2px;
  margin-bottom: -1px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: var(--surface-3);
  color: var(--text);
  text-align: center;
  cursor: pointer;
}

button.key small {
  padding-top: 2px;
  font-size: var(--ui-8, 8px);
  line-height: 1;
  color: var(--text-muted);
}

button.key.empty {
  opacity: 0.5;
}

button.key.flash {
  animation: slot-flash 1.2s ease-out;
}

@keyframes slot-flash {
  0% { background: var(--accent-hot); }
  100% { background: var(--surface-3); }
}

.spacer {
  flex: 1;
}

button.nav {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 26px;
  min-width: 28px;
  padding: 0 6px;
  border: none;
  border-radius: 4px;
  background: var(--surface-3);
  color: var(--text-dim);
  cursor: pointer;
}

button.nav svg {
  width: 16px;
  height: 16px;
  fill: currentColor;
}

button.nav.on {
  background: var(--accent);
  color: var(--text-on-accent);
}

/* A mouse's screen has a keyboard of its own. */
button.keyboard {
  display: none;
}
@media (pointer: coarse) {
  button.keyboard {
    display: flex;
  }
}
</style>
