<script setup>
import { computed, onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';
import ArrowIcon from '@/components/ArrowIcon.vue';
import { aboutBlocks } from '@/plugins/about';
import { swatches } from '@/plugins/listing';
import { shownWords } from '@/plugins/words';
import { vMore } from '@/lib/vMore';

// A plugin's detail view (docs/plugins.md), in Settings > Plugins' tab in place of its cards or rows: its art with Back
// over it, what a card says with the license and the homepage, then the plugin's about (about.js), the one part that
// scrolls, and with a state (a Marketplace entry's marketState) a foot with its button, where the Marketplace installs a
// plugin with a script (`take`). Every word is the author's, shown as text. Escape goes Back rather than closing Settings.
const props = defineProps({
  manifest: { type: Object, required: true },
  official: { type: Boolean, default: false },
  page: { type: String, default: '' },                // where its name links: its homepage, or its repo's
  state: { type: String, default: null },             // install, update, replace or installed; none, no foot
  reading: { type: Boolean, default: false },         // its files being read for the question
});
const emit = defineEmits(['back', 'take']);
const { t } = useI18n();

const name = computed(() => shownWords(props.manifest.name));
const blocks = computed(() => (props.manifest.about ? aboutBlocks(shownWords(props.manifest.about)) : []));
const adds = computed(() => {
  const { themes, script } = props.manifest;
  const count = themes.length ? t('plugins.themes', themes.length) : '';
  if (!script) return count;
  return count ? t('plugins.market.themesAndScript', { adds: count }) : t('plugins.market.script');
});
const address = (url) => url.replace(/^https:\/\//, '');

// Escape anywhere in Settings while this shows, focus on its text or on Settings itself as much as on a button: caught
// before Settings hears it. Not a question's over Settings (the install question), which is its own.
const back = useTemplateRef('back');
const root = useTemplateRef('root');
function onKey(event) {
  const dialog = root.value?.closest('dialog');
  if (event.key !== 'Escape' || !dialog || !(event.target instanceof Node) || !dialog.contains(event.target)) return;
  event.preventDefault();
  event.stopPropagation(); // not Settings' close as well
  emit('back');
}
onMounted(() => {
  back.value?.focus();
  window.addEventListener('keydown', onKey, true);
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true));
</script>

<template>
  <div ref="root" class="detail" data-help="marketplace">
    <div class="frame">
      <div class="band">
        <div v-if="manifest.preview" class="art preview" aria-hidden="true">{{ shownWords(manifest.preview) }}</div>
        <div v-else class="art" aria-hidden="true">
          <i v-for="(color, i) in swatches(manifest)" :key="i" :style="{ background: color }"/>
        </div>
        <button ref="back" type="button" class="back" @click="emit('back')"><ArrowIcon :turn="180" :size="12"/>{{ t('plugins.detail.back') }}</button>
      </div>
      <div class="head">
        <h3 class="name">
          <a v-if="page" :href="page" target="_blank" rel="noopener noreferrer">{{ name }}</a>
          <template v-else>{{ name }}</template>
        </h3>
        <span class="version">{{ manifest.version }}</span>
        <span v-if="official" class="badge">{{ t('plugins.official') }}</span>
        <span v-else class="author">{{ t('plugins.by', { author: manifest.author }) }}</span>
      </div>
      <p v-if="manifest.description" class="description">{{ shownWords(manifest.description) }}</p>
      <p class="meta">
        <span v-if="adds">{{ adds }}</span>
        <span v-if="manifest.license">{{ t('plugins.detail.license', { license: manifest.license }) }}</span>
        <a v-if="manifest.homepage" :href="manifest.homepage" target="_blank" rel="noopener noreferrer">{{ address(manifest.homepage) }}</a>
      </p>
      <div v-if="blocks.length" v-more class="about">
        <template v-for="(block, i) in blocks" :key="i">
          <h4 v-if="block.kind === 'heading'">{{ block.text }}</h4>
          <ul v-else-if="block.kind === 'list'">
            <li v-for="(item, j) in block.items" :key="j">{{ item }}</li>
          </ul>
          <p v-else>{{ block.text }}</p>
        </template>
      </div>
    </div>
    <div v-if="state" class="foot">
      <span>{{ manifest.script ? t('plugins.detail.runsCode') : '' }}</span>
      <button
          type="button"
          :class="{ primary: ['install', 'update'].includes(state) }"
          :disabled="state === 'installed' || reading"
          @click="emit('take')"
      >{{ reading ? t('plugins.market.reading') : t(`plugins.market.${state}`) }}</button>
    </div>
  </div>
</template>

<style scoped src="./cards.css"></style>
<style scoped>
div.detail {   /* a column in the tab panel: the art, the words over the about and the foot stay; the about scrolls */
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  font-size: var(--ui-13, 13px);
}

div.frame {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  background: var(--surface-1);
}
div.frame > * {
  flex: none;
}
div.frame > :not(div.band) {
  margin-inline: 14px;
}

div.band {   /* the art, with Back over its left end */
  position: relative;
}
button.back {
  position: absolute;
  top: 50%;
  left: 10px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px 4px 6px;
  translate: 0 -50%;
}
div.head {
  margin-top: 12px;
}
h3.name {
  margin: 0;
  font-size: var(--ui-16, 16px);
  letter-spacing: normal;
  text-transform: none; /* the name as its author wrote it, as on its card */
  overflow-wrap: anywhere;
}
h3.name a {
  color: var(--text);
  text-decoration: none;
}
h3.name a:hover {
  color: var(--accent);
  text-decoration: underline;
}
p.description {   /* whole here, not cut short as on a card */
  display: block;
  margin-top: 6px;
  -webkit-line-clamp: none;
  line-clamp: none;
}
p.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 6px 0 0;
  font-size: var(--ui-12, 12px);
  color: var(--text-muted);
}
p.meta a {
  color: var(--accent);
  overflow-wrap: anywhere;
}

div.about {   /* the one part that scrolls, its words in from the frame's edges as the rest's */
  flex: 0 1 auto;
  min-height: 0;
  overflow: auto;
  margin-top: 6px;
  padding: 8px 0 14px;
  border-top: 1px solid var(--border-subtle);
  line-height: 1.55;
  color: var(--text-dim);
  overflow-wrap: anywhere;
}
div.about p, div.about ul {
  margin: 8px 0 0;
}
div.about ul {
  padding-left: 18px;
}
div.about li + li {
  margin-top: 4px;
}
div.about h4 {
  margin: 16px 0 0;
  font-size: var(--ui-11, 11px);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-muted);
}
div.frame > p.meta:last-child {
  margin-bottom: 14px;
}

div.foot {
  flex: none;
  margin-top: 0;
  padding-top: 12px;
}
</style>
