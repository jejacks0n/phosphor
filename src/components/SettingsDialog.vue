<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import ModalDialog from '@/components/ModalDialog.vue';
import GeneralSettings from '@/components/settings/GeneralSettings.vue';
import KeysSettings from '@/components/settings/KeysSettings.vue';
import PluginsSettings from '@/components/settings/PluginsSettings.vue';
import BackupSettings from '@/components/settings/BackupSettings.vue';
import { useWorkspaceStore } from '@/store/WorkspaceStore';

// Settings (docs/settings.md): a person's own preferences, never a drawing's. Four tabs: Keyboard (the keys, changed),
// General (the language, the theme, how long toasts stay and the rest), Plugins (the Marketplace and what's installed:
// docs/plugins.md) and Back up (all of it saved to a file and read back). workspace.settingsDialog is the tab showing.
// Back up's import list is kept while another tab shows: its Find in Marketplace goes to Plugins and back.
const emit = defineEmits(['close']);
const { t } = useI18n();
const workspace = useWorkspaceStore();

const tab = computed(() => workspace.settingsDialog || 'general');
const tabs = computed(() => ['keys', 'general', 'plugins', 'backup'].map((key) => ({
  key, label: t(`preferences.tabs.${key}`), id: `settings-tab-${key}`, controls: `settings-panel-${key}`,
})));
</script>

<template>
  <ModalDialog :label="t('preferences.title')" :tabs="tabs" :tab="tab" wide tall :focus="false" closable @update:tab="workspace.settingsDialog = $event" @cancel="emit('close')">
    <div :id="`settings-panel-${tab}`" class="settings-panel" role="tabpanel" :aria-labelledby="`settings-tab-${tab}`">
      <KeepAlive include="BackupSettings">
        <KeysSettings v-if="tab === 'keys'"/>
        <GeneralSettings v-else-if="tab === 'general'"/>
        <PluginsSettings v-else-if="tab === 'plugins'"/>
        <BackupSettings v-else/>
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
