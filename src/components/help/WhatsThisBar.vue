<script setup>
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { useWhatsThis } from '@/composables/useWhatsThis';

// What's this?'s bar at the top while it's on (Cancel and Escape end it), and under a mouse the control with an article
// ringed, its summary below it. The mode's listeners come with it (useWhatsThis), so App mounts it once.
const workspace = useWorkspaceStore();
const { t } = useI18n();
const { hover, none } = useWhatsThis();
const px = (n) => `${Math.round(n)}px`;
// The ring's 2 px line 2 px clear of the control on every side.
const ring = computed(() => {
  const box = hover.value?.box;
  return box && { left: px(box.left - 4), top: px(box.top - 4), width: px(box.width + 8), height: px(box.height + 8) };
});
// The ? pointer only over a control with an article; elsewhere the pointer is what it always is.
watch(hover, (on) => document.documentElement.classList.toggle('whats-this-article', !!on));
const tip = computed(() => {
  const box = hover.value?.box;
  return box && { left: px(Math.max(8, Math.min(box.left, innerWidth - 248))), top: px(box.bottom + 10) };
});
</script>

<template>
  <template v-if="workspace.whatsThis">
    <div class="whats-this-bar" role="status">
      <span>{{ none ? t(none === 'failed' ? 'help.failed' : 'help.noArticle') : t('help.whatsThisBar') }}</span>
      <kbd>{{ t('help.escKey') }}</kbd>
      <button type="button" @click="workspace.whatsThis = false">{{ t('common.cancel') }}</button>
    </div>
    <template v-if="hover">
      <div class="whats-this-ring" :style="ring"></div>
      <div class="whats-this-tip" :style="tip"><b>{{ hover.title }}</b>{{ hover.summary }}<i>{{ t('help.clickToRead') }}</i></div>
    </template>
  </template>
</template>

<style>
html.whats-this-article,
html.whats-this-article * {
  cursor: help !important;
}
/* No hover lift or press while it's on, so the ring sits where the control is. */
html.whats-this button:hover,
html.whats-this button:active,
html.whats-this input[type=color]:hover {
  transform: none;
}
</style>

<style scoped>
div.whats-this-bar {
  position: fixed;
  top: calc(var(--seen-top, 0px) + 8px);
  left: 50%;
  translate: -50% 0;
  z-index: 10001;
  display: flex;
  gap: 10px;
  align-items: center;
  max-width: calc(100vw - 16px);
  padding: 4px 6px 4px 14px;
  border-radius: 16px;
  background: var(--accent);
  color: var(--text-on-accent);
  font-size: var(--ui-12, 12px);
  font-weight: 600;
  box-shadow: 0 4px 18px color-mix(in srgb, var(--shadow) 60%, transparent);
}
@media (max-width: 600px) {
  div.whats-this-bar {
    top: auto;
    bottom: calc(env(safe-area-inset-bottom, 0px) + 84px);   /* above the status bar and the touch button, clear of the ☰ and « */
    left: 8px;
    right: 8px;
    translate: none;
  }
}
div.whats-this-bar kbd {
  padding: 0 5px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--tooltip) 25%, transparent);
  font-family: var(--ui-mono-font-family);
  font-size: var(--ui-11, 11px);
}
div.whats-this-bar button {
  padding: 2px 10px;
  border-radius: 12px;
  font-size: var(--ui-11, 11px);
}
div.whats-this-ring {
  position: fixed;
  box-sizing: border-box;
  z-index: 10000;
  border: 2px solid var(--accent-hot);
  border-radius: 6px;
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent-hot) 25%, transparent);
  pointer-events: none;
}
div.whats-this-tip {
  position: fixed;
  z-index: 10000;
  max-width: 230px;
  padding: 6px 9px;
  border: 1px solid var(--accent);
  border-radius: 5px;
  background: var(--tooltip);
  color: var(--text-on-accent);
  font-size: var(--ui-12, 12px);
  line-height: 1.4;
  pointer-events: none;
}
div.whats-this-tip b {
  display: block;
}
div.whats-this-tip i {
  display: block;
  margin-top: 2px;
  font-style: normal;
  font-size: var(--ui-11, 11px);
  color: var(--text-muted);
}
</style>
