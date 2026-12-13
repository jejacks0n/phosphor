<script setup>
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { HELP_GROUPS, searchIndex } from '@/help/articles.js';
import { loadArticle, loadIndex } from '@/help/load.js';
import { vMore } from '@/lib/vMore';
import { useHelpFollow } from '@/composables/useHelpFollow';
import HelpArticle from './HelpArticle.vue';

// The HELP tab (docs: public/help/*.md): a search box and the ? over the contents (every article, grouped, a long group
// folded after ten), the results while there's a search (↑ ↓ pick, Return opens, Escape clears), or the article
// workspace.helpArticle names. Contents and search read only the index; an article's file is fetched when it opens. A
// failed fetch says so, with Retry.
const FOLD = 10;
const workspace = useWorkspaceStore();
const { t } = useI18n();
const scroller = useTemplateRef('scroller');
const root = useTemplateRef('root');

const index = ref(null), article = ref(null), failed = ref(false);
async function load() {
  const id = workspace.helpArticle;
  failed.value = false;
  try {
    index.value = await loadIndex();   // first: with it, a failed article can go back to the contents
    const read = id && await loadArticle(id);
    if (id && workspace.helpArticle === id) {   // not one asked for since
      article.value = { id, ...read };
      scroller.value?.scrollTo(0, 0);
    }
  } catch {
    if (workspace.helpArticle === id) failed.value = true;
  }
}
watch(() => workspace.helpArticle, load, { immediate: true });
useHelpFollow(index, root);
const shown = computed(() => (workspace.helpArticle && article.value?.id === workspace.helpArticle ? article.value : null));

const groupTitle = (id) => HELP_GROUPS.find((g) => g.id === id)?.title ?? id;
const unfolded = ref(new Set());
const rows = (group) => (unfolded.value.has(group.id) ? group.articles : group.articles.slice(0, FOLD));
const unfold = (id) => { unfolded.value = new Set(unfolded.value).add(id); };

const query = ref(''), picked = ref(-1);
const results = computed(() => (index.value && query.value.trim() ? searchIndex(index.value, query.value) : []));
watch(query, () => { picked.value = -1; });

function open(id) {
  query.value = '';
  workspace.helpArticle = id;
}
// Back to the contents, at the article's group.
async function back(group) {
  workspace.helpArticle = null;
  await nextTick();
  scroller.value?.querySelector(`[data-group="${group}"]`)?.scrollIntoView({ block: 'start' });
}
function key(event) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (event.key === 'Escape') {
    if (!query.value) return;   // the panel's own (a narrow screen's shuts)
    query.value = '';
  } else if (step && results.value.length) {
    picked.value = Math.min(results.value.length - 1, Math.max(0, picked.value + step));
    nextTick(() => scroller.value?.querySelector('.results li.on')?.scrollIntoView({ block: 'nearest' }));
  } else if (event.key === 'Enter' && results.value.length) {
    open(results.value[Math.max(0, picked.value)].id);
  } else return;
  event.preventDefault();
}
</script>

<template>
  <aside ref="root" class="help" :aria-label="t('sidePanel.help')">
    <div class="head">
      <label class="search">
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>
        <input v-model="query" type="search" :placeholder="t('help.search')" :aria-label="t('help.search')" @keydown="key">
      </label>
      <button type="button" class="whats" :class="{ on: workspace.whatsThis }" :aria-pressed="workspace.whatsThis" :aria-label="t('help.whatsThis')" :title="t('help.whatsThis')" @click="workspace.whatsThis = !workspace.whatsThis">?</button>
    </div>
    <div ref="scroller" v-more class="scroller">
      <template v-if="index && query.trim()">
        <ul v-if="results.length" class="results">
          <li v-for="(hit, i) in results" :key="hit.id" :class="{ on: i === picked }">
            <button type="button" class="row" @click="open(hit.id)">
              <span class="group">{{ groupTitle(hit.group) }}</span>
              <span class="title">{{ hit.title }}</span>
              <span class="summary">{{ hit.summary }}</span>
            </button>
          </li>
        </ul>
        <p v-else class="none">{{ t('help.noResults') }}</p>
      </template>
      <div v-else-if="failed" class="failed">
        <p>{{ t('help.failed') }}</p>
        <button type="button" @click="load">{{ t('help.retry') }}</button>
        <button v-if="index && workspace.helpArticle" type="button" @click="workspace.helpArticle = null">{{ t('help.contents') }}</button>
      </div>
      <HelpArticle v-else-if="shown" :article="shown" :index="index" @open="open" @back="back"/>
      <template v-else-if="index && !workspace.helpArticle">
        <section v-for="group in index.groups" :key="group.id" class="group" :data-group="group.id">
          <h3><span class="name">{{ group.title }}</span><span class="count">{{ group.articles.length }}</span></h3>
          <ul>
            <li v-for="entry in rows(group)" :key="entry.id">
              <button type="button" class="row" :class="{ star: entry.star }" @click="open(entry.id)">{{ entry.title }}</button>
            </li>
          </ul>
          <button v-if="rows(group).length < group.articles.length" type="button" class="row more" @click="unfold(group.id)">{{ t('help.more', { n: group.articles.length - FOLD }) }}</button>
        </section>
      </template>
    </div>
  </aside>
</template>

<style scoped>
aside.help {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  font-size: var(--ui-12, 12px);
  line-height: 1.45;
  color: var(--text-dim);
}
div.head {
  display: flex;
  gap: 6px;
  align-items: center;
  padding: 10px 12px;
  border-bottom: 1px solid var(--border-subtle);
}
label.search {
  position: relative;
  flex: 1;
  display: flex;
  align-items: center;
  color: var(--text-muted);
}
label.search svg {
  position: absolute;
  left: 8px;
  pointer-events: none;
}
label.search input {
  height: 28px;
  padding: 4px 8px 4px 26px;
  border-radius: 4px;
  font-size: var(--ui-12, 12px);
}
button.whats {
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 4px;
  font-size: var(--ui-13, 13px);
}
button.whats.on {
  background: var(--accent);
  color: var(--text-on-accent);
}
div.scroller {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 6px 12px 16px;
}
/* A row of the contents or the results: a button that reads as text. */
button.row {
  display: block;
  width: 100%;
  padding: 3px 0 3px 8px;
  border: 0;
  border-left: 1px solid var(--border);
  border-radius: 0;
  box-shadow: none;
  background: none;
  font-weight: normal;
  text-align: left;
  color: var(--text-dim);
}
button.row:hover {
  transform: none;
  box-shadow: none;
  background: none;
  color: var(--accent);
}
button.row:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
section.group {
  margin-top: 12px;
}
section.group h3 {
  display: flex;
  justify-content: space-between;
  margin: 0 0 4px;
  font-size: var(--ui-10, 10px);
  font-weight: 600;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--accent-hot);
}
section.group h3 .count {
  letter-spacing: 0;
  color: var(--text-faint);
}
button.row.star {
  color: var(--text);
}
button.row.star::after {
  content: ' ★';
  font-size: var(--ui-10, 10px);
  color: var(--warning);
}
button.row.more {
  font-size: var(--ui-11, 11px);
  color: var(--text-muted);
}
ul.results button.row {
  display: grid;
  grid-template-columns: 1fr auto;
  padding: 7px 0;
  border-left: 0;
  border-bottom: 1px solid var(--border-subtle);
}
ul.results li.on button.row {
  margin: 0 -12px;
  padding: 7px 10px;
  width: calc(100% + 24px);
  border-left: 2px solid var(--accent);
  background: var(--accent-faint);
}
ul.results .title {
  grid-row: 1;
  font-size: var(--ui-13, 13px);
  color: var(--text);
}
ul.results .group {
  grid-row: 1;
  grid-column: 2;
  font-size: var(--ui-10, 10px);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-faint);
}
ul.results .summary {
  grid-column: 1 / -1;
  font-size: var(--ui-11, 11px);
  color: var(--text-muted);
}
p.none,
div.failed p {
  margin: 12px 0 8px;
  color: var(--text-muted);
}
div.failed button {
  margin-right: 6px;
  padding: 6px 12px;
}
</style>
