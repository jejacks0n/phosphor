<script setup>
import { computed, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import ModalDialog from '@/components/ModalDialog.vue';
import GeneralSettings from '@/components/settings/GeneralSettings.vue';
import KeysSettings from '@/components/settings/KeysSettings.vue';
import PluginsSettings from '@/components/settings/PluginsSettings.vue';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { usePluginStore } from '@/store/PluginStore';

// Settings (docs/settings.md): a person's own preferences, never a drawing's. Three tabs: General (the language, the
// theme, how long toasts stay and the rest, ending with Import/export: all of it saved to a file and read back), Plugins (the
// Marketplace and what's installed: docs/plugins.md) and Keyboard (the keys, changed). workspace.settingsDialog is the
// tab showing. General is kept while another tab shows, so Import/export's import list is still there after its Find in the
// Marketplace goes to Plugins and back.
const emit = defineEmits(['close']);
const { t } = useI18n();
const workspace = useWorkspaceStore();
const plugins = usePluginStore();
onUnmounted(() => {
  workspace.themePreview = null; // a theme previewed in Plugins and not kept goes with Settings
  plugins.marketView.open = null; // and a plugin's detail view: Settings opens again on the cards
});

const tab = computed(() => workspace.settingsDialog || 'general');
const tabs = computed(() => ['general', 'plugins', 'keys'].map((key) => ({
  key, label: t(`preferences.tabs.${key}`), id: `settings-tab-${key}`, controls: `settings-panel-${key}`,
})));
</script>

<template>
  <ModalDialog :label="t('preferences.title')" :tabs="tabs" :tab="tab" wide tall :focus="false" closable :back="false" @update:tab="workspace.settingsDialog = $event" @cancel="emit('close')">
    <div :id="`settings-panel-${tab}`" class="settings-panel" role="tabpanel" :aria-labelledby="`settings-tab-${tab}`">
      <KeepAlive include="GeneralSettings">
        <KeysSettings v-if="tab === 'keys'"/>
        <PluginsSettings v-else-if="tab === 'plugins'"/>
        <GeneralSettings v-else/>
      </KeepAlive>
    </div>
  </ModalDialog>
</template>

<style scoped>
div.settings-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
</style>
