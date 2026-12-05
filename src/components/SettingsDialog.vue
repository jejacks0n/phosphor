<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import ModalDialog from '@/components/ModalDialog.vue';
import GeneralSettings from '@/components/settings/GeneralSettings.vue';
import KeysSettings from '@/components/settings/KeysSettings.vue';
import BackupSettings from '@/components/settings/BackupSettings.vue';
import { useWorkspaceStore } from '@/store/WorkspaceStore';

// Settings (docs/settings.md): a person's own preferences, never a drawing's. Three tabs: Keyboard (the keys, changed),
// General (the language, the theme, how long toasts stay and the rest) and Back up (all of it saved to a file and read
// back). workspace.settingsDialog is the tab showing.
const emit = defineEmits(['close']);
const { t } = useI18n();
const workspace = useWorkspaceStore();

const tab = computed(() => workspace.settingsDialog || 'general');
const tabs = computed(() => ['keys', 'general', 'backup'].map((key) => ({
  key, label: t(`preferences.tabs.${key}`), id: `settings-tab-${key}`, controls: `settings-panel-${key}`,
})));
</script>

<template>
  <ModalDialog :label="t('preferences.title')" :tabs="tabs" :tab="tab" wide tall :focus="false" closable @update:tab="workspace.settingsDialog = $event" @cancel="emit('close')">
    <div :id="`settings-panel-${tab}`" class="settings-panel" role="tabpanel" :aria-labelledby="`settings-tab-${tab}`">
      <KeysSettings v-if="tab === 'keys'"/>
      <GeneralSettings v-else-if="tab === 'general'"/>
      <BackupSettings v-else/>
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
