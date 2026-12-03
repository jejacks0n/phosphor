<script setup>
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import ModalDialog from '@/components/ModalDialog.vue';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { fileStem, timestamped } from '@/document/projectIO';

// Save Project: the filename (it renames the document; every browser downloads with it, Safari included), and whether
// the project is laid out for a terminal, kept for the next Save, a save in place's too (saveForTerminal). The exports
// are the Export dialog's (ExportModal).
const emit = defineEmits(['close']);
const { t } = useI18n();
const project = useProjectStore();
const workspace = useWorkspaceStore();

const name = ref(timestamped(project.filename ?? 'untitled'));
const saving = ref(false);
const problem = ref('');
const stem = computed(() => fileStem(name.value, 'pho'));

async function save() {
  if (!stem.value || saving.value) return;
  saving.value = true;
  problem.value = '';
  try {
    await project.saveProject(stem.value);
    emit('close');
  } catch (error) {
    console.warn('Could not save the file', error);
    problem.value = error.userMessage ?? t('save.saveFailed');
    saving.value = false;
  }
}

// Not while a save is under way: if it fails, this is where that's said.
function cancel() {
  if (!saving.value) emit('close');
}
</script>

<template>
  <ModalDialog :title="t('save.formats.phosphor.title')" :sub="t('save.formats.phosphor.sub')" @cancel="cancel">
    <form @submit.prevent="save">
      <label for="save-filename">{{ t('save.fileName') }}</label>
      <div class="name">
        <input id="save-filename" v-model="name" autofocus autocomplete="off" spellcheck="false" @focus="$event.target.select()">
        <span class="ext">.pho</span>
      </div>

      <label class="choice"><input v-model="workspace.saveForTerminal" type="checkbox"> {{ t('save.forTerminal') }}</label>
      <i18n-t v-if="workspace.saveForTerminal" keypath="save.forTerminalHint" tag="p" class="hint">
        <template #cat><code>cat</code></template>
      </i18n-t>

      <p v-if="problem" class="problem" role="alert">{{ problem }}</p>

      <div class="actions">
        <button type="button" class="cancel" :aria-disabled="saving" @click="cancel">{{ t('common.cancel') }}</button>
        <button type="submit" class="primary" :disabled="!stem">{{ saving ? t('common.saving') : t('common.save') }}</button>
      </div>
    </form>
  </ModalDialog>
</template>

<style scoped>
label {
  display: block;
  margin-bottom: 4px;
  font-size: var(--ui-12, 12px);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--accent-hot);
}

div.name {
  display: flex;
  align-items: center;
  gap: 6px;
}

div.name input {
  flex: 1;
  min-width: 0;
}

label.choice {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 14px 0 0;
  font-size: var(--ui-13, 13px);
  font-weight: normal;
  letter-spacing: normal;
  text-transform: none;
  color: var(--text);
}

span.ext {
  flex-shrink: 0;
  font-family: var(--ui-mono-font-family, "JetBrains Mono", monospace);
  font-size: var(--ui-13, 13px);
  color: var(--text-muted);
}

p.hint code {
  font-family: var(--ui-mono-font-family, "JetBrains Mono", monospace);
}

p.hint {
  margin: 6px 0 0;
  font-size: var(--ui-12, 12px);
  color: var(--text-muted);
}

p.problem {
  margin: 8px 0 0;
  font-size: var(--ui-13, 13px);
  color: var(--danger);
}

div.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}

button.cancel {
  padding: 6px 4px;
  border: 0;
  background: none;
  box-shadow: none;
  color: var(--text-muted);
  font: inherit;
}

button.cancel[aria-disabled="true"] {
  opacity: 0.5;
  cursor: default;
}

button.primary {
  min-width: 90px;
}
</style>
