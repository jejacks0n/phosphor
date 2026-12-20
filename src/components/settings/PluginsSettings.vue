<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useTemplateRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import ChoiceDialog from '@/components/ChoiceDialog.vue';
import PluginMarket from '@/components/PluginMarket.vue';
import PluginDetail from '@/components/PluginDetail.vue';
import { usePluginStore, linksFiles, linksFolders } from '@/store/PluginStore';
import { filesOfDrop } from '@/plugins/package';
import { marketState, swatches } from '@/plugins/listing';
import { shownWords } from '@/plugins/words';
import { adds, installQuestion } from '@/plugins/installWords';
import { TRASH } from '@/components/icons';
import { themeRef } from '@/plugins/themes';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { vMore } from '@/lib/vMore';

// Settings > Plugins (docs/plugins.md), two tabs of its own at its top: Marketplace (PluginMarket) and Installed. It
// opens on Marketplace, and then on the tab last used this visit (the store's dialogTab); it loads the marketplace's list once a visit, on either tab, so Installed can show Update and No
// longer listed. Installed: what's installed, each switched on or off or removed, and a plugin installed from a folder,
// a .zip or a lone manifest, picked or dropped: the browser's folder picker can't choose a file nor its file picker a
// folder, so there's a button for each. Installing and removing ask first, in a ChoiceDialog over Settings (in the
// page's body, beside it); a plugin with a script is warned about, and nothing of it runs before Install. A manifest's words are the
// author's, shown as text. Where the browser can link a page to a file or folder (linksFiles, linksFolders), a plugin
// is picked with its picker and keeps its file or folder, for Reload and Follow file. A Reload that gives a plugin a
// script for the first time waits on its row (pendingCode) for Allow or Not now. A listed plugin (a card's button, or a
// row's Update) is read from its files, checked against the list, and asked about as any other, naming where it's from.
const DOCS = 'https://github.com/jejacks0n/phosphor/blob/main/docs/plugins.md';
// A theme plugin's row: Preview for each of its themes, shown over the theme kept (workspace.themePreview, useTheme)
// until Keep makes it the theme or Revert drops it. Closing Settings drops it too (SettingsDialog).
const workspace = useWorkspaceStore();
const themesOf = (record) => (record.enabled && !plugins.off ? record.manifest.themes.map((theme) => ({ ref: themeRef(record.id, theme.id), name: shownWords(theme.name) })) : []);
function keepPreview() {
  workspace.theme = workspace.themePreview;
  workspace.themePreview = null;
}
// A desktop window started with plugins off has no address to load again without them: a new window starts with them.
const STARTED_OFF = import.meta.env.VITE_DESKTOP === '1' ? 'plugins.startedOffDesktop' : 'plugins.startedOff';
const { t } = useI18n();
const plugins = usePluginStore();
// Another window may have changed them. The tab is chosen once they're read, then kept: an install doesn't move it.
onMounted(() => plugins.load().then(() => { plugins.dialogTab ??= tab.value; }));
onMounted(() => plugins.loadMarket());
const tab = computed(() => plugins.dialogTab ?? 'market');
// Its two tabs, each naming the panel below while it's the one shown; Installed says how many. Left and Right (wrapping)
// move to a tab and show it, as Settings' own do.
const tabs = computed(() => [
  { key: 'market', label: t('plugins.market.tab'), id: 'plugins-tab-market', controls: 'plugins-panel-market' },
  { key: 'installed', label: t('plugins.installedTab'), count: plugins.plugins.length, id: 'plugins-tab-installed', controls: 'plugins-panel-installed' },
]);
const strip = useTemplateRef('strip');
function onTabKey(event) {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!step) return;
  event.preventDefault();
  event.stopPropagation(); // not Settings' tabs as well
  const keys = tabs.value.map(({ key }) => key);
  plugins.dialogTab = keys[(keys.indexOf(tab.value) + step + keys.length) % keys.length];
  nextTick(() => strip.value?.querySelector('[aria-selected="true"]')?.focus());
}

// A file or folder dropped anywhere while this tab shows is its (the page behind Settings is inert): a plugin is
// asked about, and nothing dropped sends the tab off to the file. A folder's entries are read before anything awaits.
const onDragOver = (event) => event.preventDefault();
function onDrop(event) {
  event.preventDefault();
  if (asking.value) return;
  filesOfDrop(event.dataTransfer).then(take, () => { problem.value = t('plugins.errors.fileGone'); });
}
onMounted(() => {
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('drop', onDrop);
});
onBeforeUnmount(() => {
  window.removeEventListener('dragover', onDragOver);
  window.removeEventListener('drop', onDrop);
});

const fileInput = ref(null), folderInput = ref(null);
const problem = ref(null);
const asking = ref(null); // { install: { manifest, script, replaces, handle, listing? } } or { remove: record }
// The question is over Settings, which stays: answered or not, focus goes back to what asked it (a card's Install, a
// row's ×), or to the tab showing where that's gone or off.
// The last control focused in this tab (the question's own are in the body, apart), not what has focus as it's asked: a
// card's Install is off while its plugin is read, which leaves focus on the page. Given back once the question is out of
// the page, since Settings is inert till then.
let asker = null;
watch(() => !!asking.value, (open) => {
  if (open) return;
  // Installed from a detail view, its button is off now: its Back, then.
  const back = asker?.isConnected && !asker.disabled ? asker : asker?.closest('div.detail')?.querySelector('button.back') ?? strip.value?.querySelector('[aria-selected="true"]');
  back?.focus();
}, { flush: 'post' });

const address = (homepage) => homepage.replace(/^https:\/\//, '');

// A package (a file, a folder's files, or what a picker gave) read and asked about, or why it can't be.
async function take(source) {
  problem.value = null;
  if (!source || (Array.isArray(source) && !source.length) || plugins.unavailable) return;
  try {
    asking.value = { install: await plugins.read(source) };
  } catch (error) {
    if (!error.userMessage) throw error;
    problem.value = error.userMessage;
  }
}

// A listed plugin's files, read and asked about, or why they can't be. One read after another card's question is up
// (two clicked in turn) is dropped: the question showing is never swapped for another under the person's pointer.
// While its files are read, a card says so (reading, by id) and can't be pressed again.
const reading = reactive(new Set());
async function takeListed(entry) {
  problem.value = null;
  if (plugins.unavailable) return;
  const { id } = entry.manifest;
  let read;
  reading.add(id);
  try {
    read = await plugins.readListed(entry);
  } catch (error) {
    if (!error.userMessage) throw error;
    if (!asking.value) problem.value = error.userMessage;
    return;
  } finally {
    reading.delete(id);
  }
  if (!asking.value) asking.value = { install: read };
}

// The hidden inputs, for a browser that can't link a page to a file or folder: a file, or a folder's files by their
// paths in it (its own name first, as a dropped folder's are).
function onFile(event) {
  const [file] = event.target.files;
  event.target.value = ''; // the same file, picked again, is a change
  take(file);
}
function onFolder(event) {
  const files = [...event.target.files].map((file) => ({ path: file.webkitRelativePath || file.name, file }));
  event.target.value = '';
  take(files);
}

async function install(picker, input) {
  problem.value = null;
  if (!picker) return input.click();
  try {
    const picked = await picker();
    if (picked) asking.value = { install: picked };
  } catch (error) {
    if (!error.userMessage) throw error;
    problem.value = error.userMessage;
  }
}
// Allow or Not now: the question and its buttons go at once, so focus goes to the row's switch rather than the page.
const list = useTemplateRef('list');
async function answerCode(id, allow) {
  const done = allow ? plugins.allowCode(id) : plugins.declineCode(id);
  await nextTick();
  list.value?.querySelector(`li[data-id="${CSS.escape(id)}"] button.switch`)?.focus();
  await done;
}

const installFile = () => install(linksFiles() && (() => plugins.pick()), fileInput.value);
const installFolder = () => install(linksFolders() && (() => plugins.pickFolder()), folderInput.value);

function removeQuestion(record) {
  return {
    title: t('plugins.removeQuestion.title', { name: shownWords(record.manifest.name) }),
    sub: t('plugins.removeQuestion.sub'),
    choices: [{ id: 'yes', title: t('plugins.remove') }],
  };
}

async function answer() {
  const { install, remove } = asking.value;
  try {
    if (install) await plugins.install(install.manifest, { script: install.script, handle: install.handle, listing: install.listing });
    else await plugins.uninstall(remove.id);
  } catch (error) {
    console.warn('Could not keep the change to plugins', error);
    problem.value = error.userMessage ?? t('plugins.errors.notKept'); // a script refused says why in its own words
  }
  asking.value = null;
}

// A row's Read more, for a plugin with an about: its detail view in the list's place, with no button (it's installed).
// Back comes back to the list, on the row's Read more.
const detailId = ref(null); // the id of the installed plugin whose detail view shows
const readRecord = computed(() => plugins.plugins.find(({ id }) => id === detailId.value) ?? null);
async function backToList() {
  const id = detailId.value;
  detailId.value = null;
  await nextTick();
  list.value?.querySelector(`li[data-id="${CSS.escape(id)}"] button.more`)?.focus();
}
const recordPage = (record) => record.manifest.homepage || (record.listing?.repo ? `https://github.com/${record.listing.repo}` : '');

// A row's Update: the loaded list's entry when it's a higher version of the same listing.
const update = (record) => {
  const entry = plugins.marketFor(record.id);
  return entry && marketState(entry, record) === 'update' ? entry : null;
};
</script>

<template>
  <Teleport to="body">
    <ChoiceDialog
        v-if="asking"
        v-bind="asking.install ? installQuestion(asking.install) : removeQuestion(asking.remove)"
        @choose="answer"
        @cancel="asking = null"
    />
  </Teleport>
  <div class="plugins" @focusin="asker = $event.target">
    <div ref="strip" class="tabs" role="tablist" :aria-label="t('plugins.title')" @keydown="onTabKey">
      <button
          v-for="each in tabs"
          :id="each.id"
          :key="each.key"
          type="button"
          role="tab"
          :aria-selected="tab === each.key ? 'true' : 'false'"
          :aria-controls="tab === each.key ? each.controls : undefined"
          :tabindex="tab === each.key ? 0 : -1"
          @click="plugins.dialogTab = each.key"
      >{{ each.label }}<span v-if="each.count !== undefined" class="count">{{ ` ${each.count}` }}</span></button>
    </div>
    <p v-if="plugins.off" class="note" data-help="plugins-off">{{ t(STARTED_OFF) }}</p>
    <p v-if="plugins.unavailable" class="note">{{ t('plugins.unavailable') }}</p>

    <div :id="`plugins-panel-${tab}`" role="tabpanel" :aria-labelledby="`plugins-tab-${tab}`">
      <PluginMarket v-if="tab === 'market'" :reading="reading" @take="takeListed"/>
      <PluginDetail
          v-else-if="readRecord"
          :manifest="readRecord.manifest"
          :official="!!readRecord.listing?.official"
          :page="recordPage(readRecord)"
          @back="backToList"
      />
      <template v-else>
        <p class="intro">{{ t('plugins.sub') }}</p>
        <div v-if="plugins.plugins.length" class="list-frame">
          <ul v-more ref="list" data-help="installing-plugins">
            <li v-for="record in plugins.plugins" :key="record.id" :data-id="record.id">
              <div class="text">
                <div class="head">
                  <strong class="name">{{ shownWords(record.manifest.name) }}</strong>
                  <span class="version">{{ record.manifest.version }}</span>
                  <span v-if="record.listing?.official" class="badge">{{ t('plugins.official') }}</span>
                  <span v-if="update(record)" class="badge">{{ t('plugins.updateTo', { version: update(record).manifest.version }) }}</span>
                  <span v-if="plugins.notListed(record.id)" class="badge dim">{{ t('plugins.notListed') }}</span>
                </div>
                <p class="line">
                  <span v-if="!record.listing?.official">{{ t('plugins.by', { author: record.manifest.author }) }}</span>
                  <span v-if="record.manifest.themes.length">{{ adds(record.manifest) }}</span>
                  <span v-if="record.manifest.themes.length" class="swatches" aria-hidden="true">
                    <i v-for="(color, i) in swatches(record.manifest)" :key="i" :style="{ background: color }"/>
                  </span>
                  <template v-for="kind in ['solvers', 'brushes', 'shapes', 'filters', 'formats', 'cellData', 'layerSettings']" :key="kind">
                    <span v-if="plugins.partsOf(record.id)[kind]">{{ t(`plugins.${kind}`, plugins.partsOf(record.id)[kind]) }}</span>
                  </template>
                    <span v-if="record.manifest.script">{{ t('plugins.runsCode') }}</span>
                    <span v-if="record.listing && !record.listing.official">{{ t('plugins.fromMarket') }}</span>
                    <a v-if="record.manifest.homepage" :href="record.manifest.homepage" target="_blank" rel="noopener noreferrer">{{ address(record.manifest.homepage) }}</a>
                    <span v-if="record.handle">{{ record.handle.kind === 'directory' ? t('plugins.fromFolder') : t('plugins.fromFile') }}</span>
                  </p>
                  <p v-if="record.manifest.description" class="description">{{ shownWords(record.manifest.description) }}</p>
                </div>
                <div class="act">
                  <button
                      v-if="record.manifest.about"
                      type="button"
                      class="more"
                      :aria-label="t('plugins.detail.readMoreNamed', { name: shownWords(record.manifest.name) })"
                      @click="detailId = record.id"
                  >{{ t('plugins.market.readMore') }}</button>
                  <template v-for="theme in themesOf(record)" :key="theme.ref">
                    <span v-if="workspace.theme === theme.ref && !workspace.themePreview" class="in-use">{{ t('plugins.inUse', { name: theme.name }) }}</span>
                    <template v-else-if="workspace.themePreview === theme.ref">
                      <button type="button" data-help="plugin-themes" class="primary" :aria-label="t('plugins.keepNamed', { name: theme.name })" @click="keepPreview">{{ t('plugins.keep') }}</button>
                      <button type="button" data-help="plugin-themes" :aria-label="t('plugins.revertNamed', { name: theme.name })" @click="workspace.themePreview = null">{{ t('plugins.revert') }}</button>
                    </template>
                    <button v-else-if="workspace.theme !== theme.ref" type="button" data-help="plugin-themes" :aria-label="t('plugins.previewNamed', { name: theme.name })" @click="workspace.themePreview = theme.ref">{{ t('plugins.preview') }}</button>
                  </template>
                  <button
                      type="button"
                      role="switch"
                      class="switch"
                      :aria-checked="record.enabled ? 'true' : 'false'"
                      :aria-label="shownWords(record.manifest.name)"
                      @click="plugins.setEnabled(record.id, !record.enabled)"
                  >{{ record.enabled ? t('plugins.on') : t('plugins.off') }}</button>
                  <button
                      v-if="update(record)"
                      type="button"
                      class="update primary"
                      :aria-label="t('plugins.updateNamed', { name: shownWords(record.manifest.name) })"
                      @click="takeListed(update(record))"
                  >{{ t('plugins.market.update') }}</button>
                  <button
                      type="button"
                      class="remove"
                      :aria-label="t('plugins.removeNamed', { name: shownWords(record.manifest.name) })"
                      :title="t('plugins.removeNamed', { name: shownWords(record.manifest.name) })"
                      @click="asking = { remove: { id: record.id, manifest: record.manifest } }"
                      v-html="TRASH"
                  />
                </div>
                <div v-if="record.handle" class="file">
                  <button
                      type="button"
                      :aria-label="t('plugins.reloadNamed', { name: shownWords(record.manifest.name) })"
                      @click="plugins.reload(record.id)"
                  >{{ t('plugins.reload') }}</button>
                  <button
                      type="button"
                      role="switch"
                      class="switch"
                      :aria-checked="plugins.following[record.id] ? 'true' : 'false'"
                      :aria-label="t('plugins.followNamed', { name: shownWords(record.manifest.name) })"
                      @click="plugins.follow(record.id, !plugins.following[record.id])"
                  >{{ t('plugins.follow') }}</button>
                </div>
                <div v-if="plugins.pendingCode[record.id]" class="pending">
                  <p role="status">{{ t('plugins.nowRunsCode', { name: shownWords(record.manifest.name) }) }}</p>
                  <p class="warn">{{ t('plugins.install.warning') }}</p>
                  <div class="file">
                    <button type="button" :aria-label="t('plugins.allowNamed', { name: shownWords(record.manifest.name) })" @click="answerCode(record.id, true)">{{ t('plugins.allow') }}</button>
                    <button type="button" :aria-label="t('plugins.notNowNamed', { name: shownWords(record.manifest.name) })" @click="answerCode(record.id, false)">{{ t('plugins.notNow') }}</button>
                  </div>
                </div>
                <p v-if="plugins.problems[record.id]" class="problem" role="alert" :data-help="plugins.hungOff === record.id ? 'plugin-turned-off' : null">{{ plugins.problems[record.id] }}</p>
              </li>
            </ul>
          </div>
          <p v-else-if="!plugins.unavailable" class="none">
            {{ t('plugins.empty') }}
            <a :href="DOCS" target="_blank" rel="noopener noreferrer">{{ t('plugins.docs') }}</a>
          </p>

          <input ref="fileInput" type="file" accept=".zip,.json,application/zip,application/json" hidden @change="onFile">
          <input ref="folderInput" type="file" webkitdirectory hidden @change="onFolder">
          <div class="actions" data-help="installing-plugins">
            <button type="button" :disabled="plugins.unavailable" @click="installFile">{{ t('plugins.installFile') }}</button>
            <button type="button" :disabled="plugins.unavailable" @click="installFolder">{{ t('plugins.installFolder') }}</button>
          </div>
        </template>
      </div>

      <p v-if="problem" class="problem" role="alert">{{ problem }}</p>
    </div>
</template>

<style scoped src="../dialogActions.css"></style>
<style scoped>
/* Only the list scrolls: the tabs, the notes and the panel's own words and buttons stay. Settings' body is a column no
   taller than the window, so each column down to the list may shrink (min-height: 0) and the list takes the rest. */
div.plugins, div[role='tabpanel'] {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}

/* Marketplace and Installed: connected, as a row of toggle buttons (ToggleGroup), the one showing lit. */
div.tabs {
  display: flex;
  flex: none;
  margin-bottom: 14px;
}
div.tabs button {
  width: auto;
  height: 34px;
  padding: 4px 14px;
  border: 1px solid var(--border);
  border-radius: 0;
  font-size: var(--ui-12, 12px);
  color: var(--text-dim);
}
div.tabs button:first-child {
  border-radius: 3px 0 0 3px;
}
div.tabs button:last-child {
  border-radius: 0 3px 3px 0;
}
div.tabs button + button {
  margin-left: -1px;
}
div.tabs button:hover,
div.tabs button:focus-visible {
  position: relative;
  z-index: 1;
  transform: none;
}
div.tabs button[aria-selected='true'] {
  position: relative;
  z-index: 1;
  background: var(--accent);
  border-color: var(--accent);
  color: var(--text-on-accent);
}
div.tabs span.count {
  margin-left: 2px;
  opacity: 0.75;
}

p.intro {
  margin: 0 0 10px;
  font-size: var(--ui-13, 13px);
  line-height: 1.45;
  color: var(--text-muted);
}

/* The list's frame, apart from the list so its fade (v-more) leaves the border and background whole. */
div.list-frame {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  background: var(--surface-1);
}

ul {
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow: auto;
  list-style: none;
}

li {   /* its text, with its buttons beside it; under it on a narrow window */
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0 12px;
  padding: 10px 12px;
  font-size: var(--ui-13, 13px);
}
li > :not(div.text, div.act) {
  grid-column: 1 / -1;
}
div.act {
  display: flex;
  align-self: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 6px;
}
@media (max-width: 700px) {
  li {
    grid-template-columns: minmax(0, 1fr);
  }
  div.act {
    margin-top: 8px;
  }
}
li + li {
  border-top: 1px solid var(--border-subtle);
}

div.head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
}
strong.name {
  min-width: 0;
  overflow-wrap: anywhere;
}
span.version {
  color: var(--text-muted);
}
span.badge {   /* as a marketplace card's */
  align-self: center;
  padding: 1px 5px;
  border: 1px solid var(--accent);
  border-radius: 4px;
  font-size: var(--ui-9, 9px);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--accent);
}
span.badge.dim {
  border-color: var(--border-light);
  color: var(--text-muted);
}
div.act button, div.file button {
  padding: 4px 10px;
}
span.swatches {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
span.swatches i {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.15);
}
div.file {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}
span.in-use {
  align-self: center;
  color: var(--text-muted);
}
button.remove {
  display: inline-flex;
  align-items: center;
}
button.remove :deep(svg) {
  width: 14px;
  height: 14px;
  fill: currentColor;
}
button.switch[aria-checked='true'] {
  border-color: var(--accent);
  color: var(--text);
}

p.line {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 4px 0 0;
  color: var(--text-muted);
}
p.line a {
  color: var(--accent);
  overflow-wrap: anywhere;
}
p.description {
  margin: 4px 0 0;
  color: var(--text-dim);
  overflow-wrap: anywhere;
}

p.note, p.none {
  margin: 0 0 10px;
  font-size: var(--ui-13, 13px);
  color: var(--text-muted);
}
p.note {
  color: var(--warning);
}
p.none a {
  color: var(--accent);
}

div.pending p {
  margin: 8px 0 0;
}
div.pending p.warn {
  color: var(--warning);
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
