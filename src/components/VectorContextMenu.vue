<script setup>
// VECTOR's right-click menu, at the pointer (EditorViewport opens it): every command for shapes and groups, always in
// the same order, the ones that can't run now off with why in their tooltip, keys on the right. The rows are the
// commands table's (src/lib/commands.js). The menu is DropdownMenu's, so Escape or a press outside shuts it; its button
// is an empty one where the pointer was. Open, the keyboard is its own (keys). On the body, out of the art: a press on
// an item is no stroke.
import { nextTick, onMounted, ref, shallowRef, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';
import DropdownMenu from '@/components/DropdownMenu.vue';
import { commandById, commandContext, reasonWords, runCommand, shownKeys } from '@/lib/commands';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';

const GROUPS = [['group', 'ungroup'], ['stepIn', 'stepOut'], ['duplicate', 'toFront', 'toBack', 'delete'], ['join', 'add', 'subtract']];

const { t } = useI18n();
const project = useProjectStore(), workspace = useWorkspaceStore();
const menu = useTemplateRef('menu'), root = useTemplateRef('root');
const at = ref({ left: '0px', top: '0px' });
const groups = shallowRef([]); // as they are when it opens; what's chosen is asked again as it runs
const trigger = () => root.value.querySelector('.dropdown-trigger');
onMounted(() => { trigger().tabIndex = -1; }); // nothing to see, so no stop for Tab

async function open(x, y) {
  const ctx = commandContext(project, workspace);
  groups.value = GROUPS.map((names) => names.map((name) => {
    const command = commandById(`vector.${name}`), why = command.available(ctx);
    return { id: command.id, words: command.name(), keys: command.menuKey ?? shownKeys(command)[0], off: why === true ? null : reasonWords(why) };
  }));
  menu.value.close();
  at.value = { left: `${x}px`, top: `${y}px` };
  await nextTick();
  menu.value.open();
  await nextTick();
  if (root.value) trigger().focus({ preventScroll: true }); // so ↓ goes into the items
}
// Open, ↑ and ↓ walk the items, stopping at the ends; Enter and Space press one; Tab shuts the menu. No other key
// reaches the art or the app's shortcuts, Cmd and Ctrl ones included (the app's Save, Open and Export don't fall through
// to the browser's). Taken on the way down, before DropdownMenu's own arrows, which walk out to its button.
function keys(event) {
  if (!root.value.querySelector('.dropdown-content')) return;
  event.stopPropagation();
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  const fileChord = (event.metaKey || event.ctrlKey) && ['s', 'o', 'e'].includes(event.key.toLowerCase());
  if (step || fileChord || event.key === 'Tab') event.preventDefault();
  if (event.key === 'Tab') return menu.value.close();
  if (!step) return;
  const on = [...root.value.querySelectorAll('.dropdown-content button:not(:disabled)')];
  on[Math.min(Math.max(on.indexOf(event.target) + step, 0), on.length - 1)]?.focus();
}
// Shut, it keeps no focus: Space there would open it again, where the pointer was.
const leave = () => {
  if (root.value?.contains(document.activeElement)) document.activeElement.blur();
};
const choose = (id) => {
  menu.value.close();
  runCommand(id, commandContext(project, workspace));
};
defineExpose({ open });
</script>

<template>
  <Teleport to="body">
    <!-- A press takes no focus, so one on an off item or the padding leaves the keys with the menu. -->
    <div ref="root" class="vector-context" :style="at" @contextmenu.prevent @pointerdown.prevent @keydown.capture="keys">
      <DropdownMenu ref="menu" align="left" :label="t('vector.menu')" :trigger-label="t('vector.menu')" :close-on-select="false" @close="leave">
        <template #trigger><span></span></template>
        <template v-for="(group, i) in groups" :key="i">
          <div v-if="i" class="divider"></div>
          <button v-for="item in group" :key="item.id" :disabled="!!item.off" :title="item.off ?? ''" :data-off-reason="item.off ? '' : undefined" @click="choose(item.id)">
            <span class="name">{{ item.words }}</span><span class="keys">{{ item.keys }}</span>
          </button>
        </template>
      </DropdownMenu>
    </div>
  </Teleport>
</template>

<style scoped>
div.vector-context {
  position: fixed;
  width: 0;
  height: 0;
}

/* The button the menu hangs from: nothing to see, and no size. */
div.vector-context :deep(article.dropdown) {
  display: block;
  width: 0;
  height: 0;
}
div.vector-context :deep(button.dropdown-trigger) {
  display: block;
  width: 0;
  min-width: 0;
  height: 0;
  min-height: 0;
  padding: 0;
  border: 0;
  overflow: hidden;
  opacity: 0;
}

div.vector-context :deep(div.dropdown-content) {
  min-width: 200px;
}
div.vector-context :deep(div.dropdown-content button) {
  display: flex;
  justify-content: space-between;
  gap: 24px;
}
/* An off item still takes the pointer, for its tooltip to say why (a disabled button takes none elsewhere). */
div.vector-context :deep(div.dropdown-content button:disabled) {
  pointer-events: auto;
  transform: none;
  box-shadow: 0 1px 2px color-mix(in srgb, var(--shadow) 20%, transparent);
}
span.keys {
  color: var(--text-muted);
}
div.divider {
  height: 1px;
  margin: 2px 6px;
  background: var(--border);
}
</style>
