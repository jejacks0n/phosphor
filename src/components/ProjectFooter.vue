<script setup>
import { useI18n } from 'vue-i18n';
import { useWorkspaceStore } from '@/store/WorkspaceStore';

const { t } = useI18n();
const workspace = useWorkspaceStore();
// Where the settings are a drawer (a phone), it shuts as the Settings dialog opens.
const openSettings = () => Object.assign(workspace, { settingsOpen: false, settingsDialog: 'general' });
const year = new Date().getFullYear();
</script>

<template>
  <footer class="project-footer">
    <button type="button" class="footer-button" @click="openSettings">{{ t('preferences.open') }}</button>
    <div class="copyright">{{ t('footer.copyright', { year }) }}</div>
  </footer>
</template>

<style scoped>
footer.project-footer {
  margin: 12px 0 50px; /* as wide as the buttons above */
  font-size: var(--ui-10, 10px);
  text-align: center;
  line-height: 1.6;
  color: var(--text);
}

.footer-button {
  width: 100%;
  padding: 6px 12px;
  margin-bottom: 10px;
}
div.copyright {
  opacity: 0.5;
}
</style>
