<script setup>
import { ref, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { downloadBlob } from '@/document/projectIO';
import { commandById } from '@/lib/commands';
import { isKey, keyLabel } from '@/lib/keymap';
import { exportSettings, importSettings, storesNow } from '@/store/preferences';
import { useWorkspaceStore } from '@/store/WorkspaceStore';

// Settings > General's Import/export: every preference and key in one file (phosphor-settings.json) to take to another browser or
// computer, and a file read back, which replaces the settings it names and adds its fonts. What wasn't taken is listed
// after: a plugin from the Marketplace with a way to find it there.
const { t } = useI18n();
const stores = storesNow();
const picker = useTemplateRef('picker');
const result = ref(null); // { error } or { applied, newer, listed }

const save = async () => downloadBlob(new Blob([await exportSettings(stores)], { type: 'application/json' }), 'phosphor-settings.json');
async function read(event) {
  const [file] = event.target.files;
  event.target.value = '';
  if (file) result.value = await importSettings(await file.text(), stores);
}
// Settings' Plugins tab, on the Marketplace, searched for the plugin (General, with this list, kept for coming back:
// SettingsDialog).
const workspace = useWorkspaceStore();
function findInMarket(name) {
  stores.plugins.dialogTab = 'market';
  stores.plugins.marketView.search = name;
  workspace.settingsDialog = 'plugins';
}

// What a listed item is about: a command's words where it's one, else the setting's name as the file has it.
const about = ({ key }) => commandById(key)?.label() ?? key;
const values = (item) => ({ ...item.values, key: isKey(item.values?.key) ? keyLabel(item.values.key) : item.values?.key, about: about(item) }); // a bad key as the text it was
</script>

<template>
  <div class="backup">
    <div class="actions">
      <button type="button" @click="save">{{ t('preferences.backup.export') }}</button>
      <button type="button" @click="picker.click()">{{ t('preferences.backup.import') }}</button>
      <input ref="picker" type="file" accept=".json,application/json" hidden @change="read">
    </div>
    <p class="hint">{{ t('preferences.backup.intro') }}</p>
    <ul class="holds">
      <li>{{ t('preferences.backup.holds') }}</li>
      <li>{{ t('preferences.backup.leaves') }}</li>
    </ul>
    <div v-if="result" class="import-result" role="status">
      <p v-if="result.error">{{ t('preferences.backup.notSettings') }}</p>
      <template v-else>
        <p>{{ t('preferences.backup.applied', { n: result.applied }, result.applied) }}</p>
        <p v-if="result.newer">{{ t('preferences.backup.newer') }}</p>
        <ul v-if="result.listed.length">
          <li v-for="(item, i) in result.listed" :key="i" :data-reason="item.reason" :data-key="item.key">
            {{ t(`preferences.backup.reasons.${item.reason}`, values(item)) }}
            <button v-if="item.reason === 'pluginMarket'" type="button" class="link" @click="findInMarket(item.values.name)">{{ t('preferences.backup.findInMarket') }}</button>
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>

<style scoped>
p.hint {
  margin: 10px 0 6px;
  color: var(--text-muted);
}
ul.holds {
  margin: 0;
  padding-left: 18px;
  color: var(--text-muted);
}
div.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
div.import-result {
  margin-top: 16px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
}
div.import-result p {
  margin: 0 0 8px;
}
div.import-result p:last-child,
div.import-result ul {
  margin-bottom: 0;
}
div.import-result ul {
  padding-left: 18px;
  color: var(--text-muted);
}
</style>
