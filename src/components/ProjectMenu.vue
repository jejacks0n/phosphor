<script setup>
import { inject, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';
import DropdownMenu from '@/components/DropdownMenu.vue';
import CloseButton from '@/components/CloseButton.vue';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { useDrawingStore } from '@/store/DrawingStore';
import { listVersions } from '@/document/autosaveStore';
import { formatAgo } from '@/i18n/format';
import { toast } from '@/composables/useToast';
import { busyMessage, busyWhile } from '@/composables/useBusy';

// The top of the settings panel: the project's name, a menu of the versions autosave kept (the five newest, the rest in
// the Versions dialog), and at the line's end × (Close project), then Save and Export. Before a drawing, a heading alone. It sits above the
// Drawing settings, out of their lock, so an artist in a room can still save and export. App provides the autosave
// (flush, restoreVersion), as it hands them to the Versions dialog.
const SHOWN = 5;
// Orca's editor (docs/orca.md) has its file open, and saves and exports nothing yet: no Save, Export or close.
const ORCA = import.meta.env.VITE_ORCA === '1';
const { t } = useI18n();
const project = useProjectStore();
const { image } = storeToRefs(project);
const workspace = useWorkspaceStore();
const drawing = useDrawingStore();
const autosave = inject('autosave', null);

// Read as the menu opens, so it's what autosave holds now. The items wait for it, so none moves under the pointer as the
// versions come in, and a list that lands for a drawing no longer open, or after a later read, isn't shown.
const versions = ref(null);
let reads = 0;
async function readVersions() {
  const read = ++reads;
  versions.value = null;
  let list = [], id;
  try {
    await autosave?.flush(); // which may give a new drawing its id
    id = project.documentId;
    list = (await listVersions(id)).slice(0, SHOWN);
  } catch (error) {
    console.warn('Autosave could not list versions', error);
  }
  if (read === reads && (id === undefined || id === project.documentId)) versions.value = list;
}
const named = { opened: 'versions.asOpened', 'before-restore': 'versions.beforeRestore' };

// The menu shuts as a version is picked, but the restore reads, keeps what's open and only then swaps: anything drawn
// meanwhile would be lost when it lands, so the page is busy until it has (a press starts nothing), as the Versions
// dialog stays up for it, and the versions and × are off while it, or other busy work, runs.
async function restore(id) {
  try {
    await busyWhile(t('busy.restoring'), () => autosave.restoreVersion(id));
  } catch (error) {
    console.warn('Autosave could not restore the version', error);
    toast(t('versions.restoreError'));
  }
}
</script>

<template>
  <h2 v-if="!image" class="project-menu new">{{ t('project.newProject') }}</h2>
  <div v-else class="project-menu">
    <div class="name-line">
      <DropdownMenu :label="t('project.menu')" align="left" data-help="versions" @open="readVersions">
        <template #trigger>
          <span class="name">{{ project.filename || t('common.untitled') }}</span>
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 512" aria-hidden="true"><path d="M137.4 374.6c12.5 12.5 32.8 12.5 45.3 0l128-128c9.2-9.2 11.9-22.9 6.9-34.9s-16.6-19.8-29.6-19.8L32 192c-12.9 0-24.6 7.8-29.6 19.8s-2.2 25.7 6.9 34.9l128 128z"/></svg>
        </template>
        <template v-if="versions">
          <template v-if="versions.length">
            <p class="heading">{{ t('project.goBackTo') }}</p>
            <button
                v-for="version in versions" :key="version.id" type="button"
                :disabled="!autosave || !!busyMessage || !!drawing.offWithOthers" :title="drawing.offWithOthers" :data-off-reason="drawing.offWithOthers ? '' : undefined"
                @click="restore(version.id)"
            >
              <template v-if="named[version.reason]"><span>{{ t(named[version.reason]) }}</span><span class="ago">{{ formatAgo(version.savedAt) }}</span></template>
              <span v-else>{{ formatAgo(version.savedAt) }}</span>
            </button>
          </template>
          <button type="button" :disabled="!!drawing.offWithOthers" :title="drawing.offWithOthers" :data-off-reason="drawing.offWithOthers ? '' : undefined" @click="workspace.versionsOpen = true">{{ t('project.allVersions') }}</button>
        </template>
      </DropdownMenu>
      <CloseButton
          v-if="!ORCA"
          :label="t('actions.closeProject')"
          data-help="start-screen"
          :disabled="!!busyMessage || !!drawing.offWithOthers"
          :title="drawing.offWithOthers || t('actions.closeProject')"
          :data-off-reason="drawing.offWithOthers ? '' : undefined"
          @click="workspace.newProject()"
      />
    </div>
    <div v-if="!ORCA" class="actions">
      <button type="button" class="primary" data-help="saving" :aria-label="t('actions.saveProject')" :title="t('actions.saveProject')" @click="workspace.saveFile()">{{ t('project.save') }}</button>
      <button type="button" class="secondary" data-help-opens @click="workspace.exportModal = true">{{ t('actions.export') }}</button>
    </div>
  </div>
</template>

<style scoped>
h2.new {
  margin: 10px 0 15px;
  padding: 4px 0 6px;
  font-size: var(--ui-15, 15px);
  font-weight: 600;
  color: var(--text-muted);
  border-bottom: 1px solid var(--border-subtle);
}

div.project-menu {
  margin: 10px 0 0;
}

div.name-line {   /* the name's menu, and × at the line's end */
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  padding: 0 0 6px;
  border-bottom: 1px solid var(--border-subtle);
}

/* The name is the trigger: a heading's size and never a box; pointed at or open, it takes the accent. */
div.name-line :deep(button.dropdown-trigger),
div.name-line :deep(button.dropdown-trigger:is(:hover, :active)) {
  max-width: 100%;
  height: auto;
  padding: 4px 8px;
  gap: 8px;
  font-size: var(--ui-15, 15px);
  color: var(--text);
  background: transparent;
  border-color: transparent;
  box-shadow: none;
  transform: none;
  filter: none;
}
div.name-line :deep(button.dropdown-trigger:hover:not(:disabled)),
div.name-line :deep(article.dropdown.open button.dropdown-trigger) {
  color: var(--accent);
}
/* Pulled left by the trigger's padding, so the name lines up with the fields under it. On the menu, not the trigger:
   a trigger's own negative margin would come off the width the menu shrinks to, and cut the name short. */
div.name-line :deep(article.dropdown) {
  min-width: 0;
  max-width: calc(100% + 8px);
  margin-left: -8px;
}
span.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* The caret is this component's, so DropdownMenu's scoped size for its own doesn't reach it. */
div.name-line svg {
  flex: none;
  width: 10px;
  height: 10px;
  fill: currentColor;
  opacity: 0.7;
}

p.heading {
  margin: 0;
  padding: 6px 10px 4px;
  font-size: var(--ui-10, 10px);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text-faint);
}
span.ago {
  margin-left: auto;
  padding-left: 16px;
  color: var(--text-faint);
  font-variant-numeric: tabular-nums;
}

div.actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin: 10px 0 0;
}
div.actions button {
  min-width: 0;
}
</style>
