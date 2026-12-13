<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePluginStore } from '@/store/PluginStore';
import PluginDetail from '@/components/PluginDetail.vue';
import { marketState, swatches } from '@/plugins/listing';
import { shownWords } from '@/plugins/words';
import { vMore } from '@/lib/vMore';

// Settings > Plugins' Marketplace (docs/plugins.md): the loaded list as cards, Official first, then by name,
// searched and filtered. A plugin's words given in several languages show in the app's (shownWords), the cards sorted by
// the name shown; the search looks through every language's. Each card's button reads by what's installed with the same id (marketState); taking one is the
// dialog's (`take`, the entry), which reads its files and asks, the card saying Reading… meanwhile (`reading`, the ids
// being read). A manifest's words, its preview among them, are the author's, shown as text. Only the cards scroll; the
// words and the search above them stay. The search, the filter and where the cards were scrolled to are the store's
// (marketView), so they come back after a question (which takes this tab's place) and on the next visit to the tab.
// A plugin with a script says Read more in place of Install: its detail view (PluginDetail) takes the cards' place, and
// is the one place it's installed from. Which plugin's is open is the store's too (marketView.open, its id), so the
// question comes back to it; Back comes back to the cards where they were, on its Read more.
const { reading } = defineProps({ reading: { type: Set, default: () => new Set() } });
const emit = defineEmits(['take']);
const { t } = useI18n();
const plugins = usePluginStore();

const view = plugins.marketView;
const cards = useTemplateRef('cards');
const keepScroll = () => { if (cards.value) view.scroll = cards.value.scrollTop; };
const restoreScroll = () => nextTick(() => { if (cards.value) cards.value.scrollTop = view.scroll; });
onMounted(restoreScroll);
onBeforeUnmount(keepScroll);
const opened = computed(() => plugins.market.entries.find((entry) => entry.manifest.id === view.open) ?? null);
function readMore(entry) {
  keepScroll();
  view.open = entry.manifest.id;
}
async function back() {
  const id = view.open;
  view.open = null;
  await restoreScroll();
  cards.value?.querySelector(`li[data-id="${CSS.escape(id)}"] div.foot button`)?.focus();
}
const FILTERS = {
  all: () => true,
  official: (entry) => entry.official,
  themes: (entry) => entry.manifest.themes.length > 0,
  scripts: (entry) => !!entry.manifest.script,
};

const every = (words) => (typeof words === 'string' ? [words] : Object.values(words));
const shown = computed(() => {
  const words = view.search.trim().toLowerCase();
  const matches = ({ manifest: { name, author, description, id } }) => [...every(name), author, ...every(description), id].some((field) => field.toLowerCase().includes(words));
  return plugins.market.entries.filter((entry) => FILTERS[view.filter](entry) && matches(entry))
    .sort((a, b) => b.official - a.official || shownWords(a.manifest.name).localeCompare(shownWords(b.manifest.name)));
});

const state = (entry) => marketState(entry, plugins.plugins.find(({ id }) => id === entry.manifest.id));
const page = ({ manifest, repo }) => manifest.homepage || `https://github.com/${repo}`;
function adds({ themes, script }) {
  const count = themes.length ? t('plugins.themes', themes.length) : '';
  if (!script) return count;
  return count ? t('plugins.market.themesAndScript', { adds: count }) : t('plugins.market.script');
}
const nameId = (entry) => `market-${entry.manifest.id}`;
</script>

<template>
  <PluginDetail
      v-if="opened"
      :manifest="opened.manifest"
      :official="opened.official"
      :page="page(opened)"
      :state="state(opened)"
      :reading="reading.has(opened.manifest.id)"
      @back="back"
      @take="emit('take', opened)"
  />
  <div v-else class="market" data-help="marketplace">
    <p class="intro">{{ t('plugins.market.intro') }}</p>
    <div class="find">
      <input v-model="view.search" type="search" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search" :placeholder="t('plugins.market.search')" :aria-label="t('plugins.market.search')">
      <select v-model="view.filter" :aria-label="t('plugins.market.show')">
        <option v-for="(_, id) in FILTERS" :key="id" :value="id">{{ t(`plugins.market.${id}`) }}</option>
      </select>
    </div>

    <div v-if="plugins.market.status === 'failed'" class="none">
      <p role="alert">{{ t(plugins.market.reason === 'newer' ? 'plugins.errors.listNewer' : 'plugins.errors.listUnavailable') }}</p>
      <button type="button" @click="plugins.loadMarket({ again: true })">{{ t('plugins.market.tryAgain') }}</button>
    </div>
    <p v-else-if="plugins.market.status !== 'ready'" class="none">{{ t('plugins.market.loading') }}</p>
    <p v-else-if="!shown.length" class="none">{{ t('plugins.market.none') }}</p>

    <ul v-more v-if="shown.length" ref="cards" class="cards">
      <li v-for="entry in shown" :key="entry.manifest.id" class="card" :data-id="entry.manifest.id">
        <div v-if="entry.manifest.preview" class="art preview" aria-hidden="true">{{ shownWords(entry.manifest.preview) }}</div>
        <div v-else class="art" aria-hidden="true">
          <i v-for="(color, i) in swatches(entry.manifest)" :key="i" :style="{ background: color }"/>
        </div>
        <div class="in">
          <div class="head">
            <a :id="nameId(entry)" class="name" :href="page(entry)" target="_blank" rel="noopener noreferrer">{{ shownWords(entry.manifest.name) }}</a>
            <span class="version">{{ entry.manifest.version }}</span>
            <span v-if="entry.official" class="badge">{{ t('plugins.official') }}</span>
            <span v-else class="author">{{ t('plugins.by', { author: entry.manifest.author }) }}</span>
          </div>
          <p v-if="entry.manifest.description" class="description" :title="shownWords(entry.manifest.description)">{{ shownWords(entry.manifest.description) }}</p>
          <div class="foot">
            <span>{{ adds(entry.manifest) }}</span>
            <button
                v-if="entry.manifest.script"
                type="button"
                :aria-describedby="nameId(entry)"
                @click="readMore(entry)"
            >{{ t('plugins.market.readMore') }}</button>
            <button
                v-else
                type="button"
                :class="{ primary: ['install', 'update'].includes(state(entry)) }"
                :disabled="state(entry) === 'installed' || reading.has(entry.manifest.id)"
                :aria-describedby="nameId(entry)"
                @click="emit('take', entry)"
            >{{ reading.has(entry.manifest.id) ? t('plugins.market.reading') : t(`plugins.market.${state(entry)}`) }}</button>
          </div>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped src="./cards.css"></style>
<style scoped>
div.market {   /* a column in the dialog's tab panel, the cards taking what's left (PluginsSettings) */
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}

p.intro {
  margin: 0 0 10px;
  font-size: var(--ui-13, 13px);
  line-height: 1.45;
  color: var(--text-muted);
}

div.find {
  display: flex;
  gap: 8px;
  margin: 0 0 12px;
}
div.find input {
  flex: 1;
  min-width: 0;
}
div.find select {
  flex: none;
  width: auto;
}

.none {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin: 0;
  font-size: var(--ui-13, 13px);
  color: var(--text-muted);
}
div.none p {
  margin: 0;
}
div.none button {
  padding: 4px 12px;
}
</style>
