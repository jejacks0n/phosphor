<script setup>
import { ref, onMounted, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';
import ModalDialog from '@/components/ModalDialog.vue';
import { useProjectStore } from '@/store/ProjectStore';
import { arrowsBetween } from '@/lib/focus';
import { listVersions } from '@/document/autosaveStore';
import { formatMediumDateTime } from '@/i18n/format';
import { vMore } from '@/lib/vMore';

// The versions autosave has kept of this document, newest first, to go back to. useAutosave is called
// once, in App, so it hands over what this needs. Up and Down move between the Restore buttons and Close.
const props = defineProps({
  flush: { type: Function, required: true }, // writes what's waiting, so the list is up to date
  restoreVersion: { type: Function, required: true },
});
const emit = defineEmits(['close']);
const { t } = useI18n();
const project = useProjectStore();

const versions = ref(null); // null until they're read, so "No versions yet" doesn't flash
const problem = ref('');
const restoring = ref(false);
const closeButton = useTemplateRef('closeButton');

const when = (ms) => formatMediumDateTime(ms);
const arrows = (event) => arrowsBetween(event, event.currentTarget.closest('dialog').querySelectorAll('button'));
const size = (bytes) => (bytes < 2 ** 20 ? t('versions.kb', { n: Math.max(1, Math.round(bytes / 1024)) }) : t('versions.mb', { n: (bytes / 2 ** 20).toFixed(1) }));

onMounted(async () => {
  try {
    await props.flush();
    versions.value = await listVersions(project.documentId);
  } catch (error) {
    console.warn('Autosave could not list versions', error);
    problem.value = t('versions.readError');
  }
});

// Not while a restore is under way: anything drawn meanwhile would be lost when it lands.
function close() {
  if (!restoring.value) emit('close');
}

async function restore(id) {
  restoring.value = true;
  problem.value = '';
  try {
    await props.restoreVersion(id);
    emit('close');
  } catch (error) {
    console.warn('Autosave could not restore the version', error);
    problem.value = t('versions.restoreError');
    restoring.value = false;
    closeButton.value.focus(); // the Restore button had it, and lost it on being disabled
  }
}
</script>

<template>
  <ModalDialog
    :title="t('versions.title')"
    :sub="t('versions.sub')"
    @cancel="close"
  >
    <div v-if="versions?.length" class="list-frame" data-help="versions">
      <ul v-more :aria-label="t('versions.title')" @keydown="arrows">
        <li v-for="version in versions" :key="version.id">
          <span class="when">{{ when(version.savedAt) }}</span>
          <span v-if="version.reason === 'before-restore'" class="reason">{{ t('versions.beforeRestore') }}</span>
          <span v-else-if="version.reason === 'opened'" class="reason">{{ t('versions.asOpened') }}</span>
          <span class="size">{{ size(version.bytes) }}</span>
          <button type="button" :disabled="restoring" @click="restore(version.id)">{{ t('common.restore') }}</button>
        </li>
      </ul>
    </div>
    <p v-else-if="versions" class="none" data-help="versions">{{ t('versions.empty') }}</p>

    <p v-if="problem" class="problem" role="alert">{{ problem }}</p>

    <div class="actions" data-help="versions" @keydown="arrows">
      <button ref="closeButton" type="button" class="cancel" @click="close">{{ t('common.close') }}</button>
    </div>
  </ModalDialog>
</template>

<style scoped src="./dialogActions.css"></style>
<style scoped>
/* As long as it needs to be, scrolling past a few rows. */
/* The list's frame, apart from the list so its fade (v-more) leaves the border and background whole. */
div.list-frame {
  display: flex;
  flex-direction: column;
  max-height: 268px; /* the list's 260px and its padding */
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  background: var(--surface-1);
}

ul {
  min-height: 0;
  margin: 0;
  padding: 4px 0;
  overflow-y: auto;
  list-style: none;
}

li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 3px 12px;
  font-size: var(--ui-13, 13px);
}

span.reason {
  color: var(--accent-hot);
}

span.size {
  margin-left: auto;
  color: var(--text-muted);
}

p.none {
  margin: 0;
  font-size: var(--ui-13, 13px);
  color: var(--text-muted);
}

p.problem {
  margin: 8px 0 0;
  font-size: var(--ui-13, 13px);
  color: var(--danger);
}

div.actions {
  margin-top: 16px;
}
</style>
