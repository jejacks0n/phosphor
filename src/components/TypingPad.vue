<script setup>
import { computed, onBeforeUnmount, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { moveTextCursor, toggleKeyboard } from '@/composables/useTextTool';
import ArrowIcon from '@/components/ArrowIcon.vue';

// A touch screen's button over the art's bottom right, on every art view (ANSI, VECTOR) whatever the tool, and
// over the start screen's, unless Settings turned it off (workspace.touchButton; its parents mount it). Outside Edit Mode
// it's Commands: a tap opens the command list. In Edit Mode (ANSI with Text) it's the typing pad, what a phone's own keyboard lacks. Folded, one
// button; open, the arrows that move the cursor around the button that opens and shuts the keyboard (useTextTool's
// toggleKeyboard), the fold where the folded button was, and Commands in the corner across from it. An arrow held
// repeats, as a key does. Presses take no focus (pointerdown and mousedown prevented), so the keyboard stays up until
// Commands takes it for the list's filter (given back as the list closes). Shown on a touch screen only
// (its style); whether the pad is open is kept in this browser (workspace.typingPadOpen).
const { t } = useI18n();
const project = useProjectStore();
const workspace = useWorkspaceStore();

const ARROWS = [
  { id: 'up', dc: 0, dr: -1, turn: -90 },
  { id: 'left', dc: -1, dr: 0, turn: 180 },
  { id: 'right', dc: 1, dr: 0, turn: 0 },
  { id: 'down', dc: 0, dr: 1, turn: 90 },
];
const REPEAT_AFTER = 400, REPEAT_EVERY = 80; // ms: a held arrow, as a key's repeat

let repeat = null;
const stop = () => {
  clearTimeout(repeat);
  clearInterval(repeat);
  repeat = null;
};
const press = ({ dc, dr }) => {
  stop();
  const step = () => moveTextCursor(project, workspace, dc, dr);
  step();
  repeat = setTimeout(() => { repeat = setInterval(step, REPEAT_EVERY); }, REPEAT_AFTER);
};
onBeforeUnmount(stop);

const typing = computed(() => !!project.image && workspace.editorTab === 'output' && workspace.activeTool === 'text');
watch(typing, (on) => { if (!on) stop(); }); // an arrow held as Edit Mode ends goes with it, never let go

// The list's filter takes the focus and the keyboard with it (useTextTool's onFocusOut); the focus comes back as the
// list closes, and the keyboard with it if it was up and Edit Mode still is, so the typing goes on.
let keyboardUp = false;
const commands = () => {
  keyboardUp = typing.value && workspace.softKeyboard;
  workspace.commandListOpen = true;
};
watch(() => workspace.commandListOpen, (open) => {
  if (!open && keyboardUp && typing.value) workspace.softKeyboard = true;
  if (!open) keyboardUp = false;
});

const KEYBOARD = 'M2 3h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm1 2v2h2V5Zm3 0v2h2V5Zm3 0v2h2V5Zm3 0v2h2V5ZM3 8v2h2V8Zm3 0v2h2V8Zm3 0v2h2V8Zm3 0v2h2V8Zm-7 3v1h6v-1Z';
// A terminal's prompt in a rounded screen: commands to run, the same on any phone. Stroked.
const PROMPT = 'M3 2.5h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM4.5 6l2 2-2 2M8.5 10.5h3';
</script>

<template>
  <div class="typing-pad" data-help="phone" :class="{ open: typing && workspace.typingPadOpen }" @pointerdown.prevent @mousedown.prevent>
    <button v-if="!typing" type="button" class="unfold" :aria-label="t('tools.text.pad.commands')" data-pad="commands" @click="commands">
      <svg class="stroked" viewBox="0 0 16 16" aria-hidden="true"><path :d="PROMPT"/></svg>
    </button>
    <template v-else-if="workspace.typingPadOpen">
      <button type="button" class="commands" :aria-label="t('tools.text.pad.commands')" data-pad="commands" @click="commands">
        <svg class="stroked" viewBox="0 0 16 16" aria-hidden="true"><path :d="PROMPT"/></svg>
      </button>
      <button
          v-for="arrow in ARROWS"
          :key="arrow.id"
          type="button"
          :class="arrow.id"
          :aria-label="t(`tools.text.pad.${arrow.id}`)"
          :data-pad="arrow.id"
          @pointerdown="press(arrow)"
          @pointerup="stop"
          @pointercancel="stop"
          @pointerleave="stop"
      ><ArrowIcon shape="chevron" :turn="arrow.turn" :size="20"/></button>
      <button
          type="button"
          class="keyboard"
          :class="{ on: workspace.softKeyboard }"
          :aria-label="t('tools.text.pad.keyboard')"
          :aria-pressed="workspace.softKeyboard"
          data-pad="keyboard"
          @click="toggleKeyboard(workspace)"
      ><svg viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" :d="KEYBOARD"/></svg></button>
      <button type="button" class="fold" :aria-label="t('tools.text.pad.fold')" data-pad="fold" @click="workspace.typingPadOpen = false">
        <ArrowIcon shape="chevron" :turn="45" :size="18"/>
      </button>
    </template>
    <button v-else type="button" class="unfold" :aria-label="t('tools.text.pad.open')" aria-expanded="false" data-pad="open" @click="workspace.typingPadOpen = true">
      <svg viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" :d="KEYBOARD"/></svg>
    </button>
  </div>
</template>

<style scoped>
/* A mouse's screen has the keys themselves. */
div.typing-pad {
  display: none;
}

@media (pointer: coarse) {
  div.typing-pad {
    position: absolute;
    right: 16px;
    bottom: 12px;
    z-index: 5;
    display: grid;
    grid-template: 44px / 44px; /* folded: its one button, nothing around it to catch a tap meant for the art */
    gap: 4px;
    touch-action: none; /* a held arrow doesn't scroll the page */
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
}

div.typing-pad.open {
  grid-template: repeat(3, 44px) / repeat(3, 44px);
  right: 10px; /* its fold where the folded button was */
  bottom: 6px;
  padding: 6px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--surface-2) 85%, transparent);
  box-shadow: 0 4px 12px color-mix(in srgb, var(--shadow) 40%, transparent);
}

button {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  border-radius: 10px;
  background: var(--surface-3);
  color: var(--text);
}

button svg {
  width: 20px;
  height: 20px;
  fill: currentColor;
}

button svg.stroked {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

button.commands { grid-area: 1 / 1; }
button.up { grid-area: 1 / 2; }
button.left { grid-area: 2 / 1; }
button.keyboard { grid-area: 2 / 2; }
button.right { grid-area: 2 / 3; }
button.down { grid-area: 3 / 2; }
button.fold { grid-area: 3 / 3; background: none; color: var(--text-dim); }

button.keyboard.on {
  background: var(--accent);
  color: var(--text-on-accent);
}

/* Folded: one round button, where the open pad's fold is. */
button.unfold {
  border-radius: 50%;
  background: color-mix(in srgb, var(--surface-2) 85%, transparent);
  box-shadow: 0 4px 12px color-mix(in srgb, var(--shadow) 40%, transparent);
}
</style>
