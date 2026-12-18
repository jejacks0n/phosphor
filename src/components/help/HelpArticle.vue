<script setup>
import { computed, h } from 'vue';
import { useI18n } from 'vue-i18n';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { useProjectStore } from '@/store/ProjectStore';
import { getSetting } from '@/store/settings.js';
import { charRowsOf } from '@/lib/Cells.js';
import { layerName } from '@/store/project/shared.js';
import { HELP_GROUPS, videoUrl } from '@/help/articles.js';
import { HELP_ICONS } from '@/help/icons.js';
import { getTool, keyLabel, toolKeys } from '@/tools';
import ArrowIcon from '@/components/ArrowIcon.vue';

// An article in HELP: back to its group, its title (a tool's with its keys, as the person has them), the summary, the
// video card while its video has an address (a link out to Vimeo, or YouTube for the walkthrough; nothing of theirs loads here), the body as text
// (markdown.js's blocks, never markup), the related articles, and Full guide. At the top, when the last slider move
// showed nothing and this is its slider's article, why (project.sliderFinding), with Show them and Hide <layer> when a
// layer covers it. The pin keeps this article while the tool or slider in use changes.
const props = defineProps({
  article: { type: Object, required: true },   // { id, meta, blocks } (load.js)
  index: { type: Object, required: true },     // the index, for the related articles' titles
});
const emit = defineEmits(['open', 'back']);
const BASE = import.meta.env.BASE_URL;
const workspace = useWorkspaceStore();
const { t } = useI18n();

const meta = computed(() => props.article.meta);
const group = computed(() => HELP_GROUPS.find((g) => g.id === meta.value.group)?.title);
const keys = computed(() => {
  const tool = getTool(props.article.id);
  return tool.id === props.article.id ? toolKeys(tool).map(keyLabel) : [];
});
const video = computed(() => meta.value.video && videoUrl(meta.value.video));
const at = computed(() => {
  const s = meta.value.video?.at ?? 0;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
});
const related = computed(() => meta.value.related.filter((id) => props.index.articles[id]));

const project = useProjectStore();
const finding = computed(() => (project.sliderFindingNow?.article === props.article.id ? project.sliderFindingNow : null));
const labelOf = (key) => getSetting(key).label ?? t('help.finding.colorOf', { slider: getSetting(finding.value.slider).label }); // a color has none
const covering = computed(() => finding.value?.layer && project.layerById(finding.value.layer));
const findingWords = computed(() => {
  const f = finding.value, slider = labelOf(f.key);
  return t(`help.finding.${f.kind}`, { slider, n: f.count, layer: covering.value && layerName(covering.value), on: f.on && labelOf(f.on) }, f.count ?? 1);
});
// Show them: the cells it changed outlined over the art a moment (AnsiEditor's WandOverlay), the side panel shut on a phone.
const SHOW_MS = 2000;
let showing = 0;
function showCells() {
  const { cols } = project, height = charRowsOf(project.rows), mask = new Uint8Array(cols * height);
  for (const i of finding.value.cells) mask[i] = 1;
  workspace.sidePanelOpen = false;
  workspace.findingCells = { mask, width: cols, height };
  clearTimeout(showing);
  showing = setTimeout(() => { workspace.findingCells = null; }, SHOW_MS);
}

// A block's parts as text, bold, code, keys, inline UI icons and links: help:<id> opens that article here, https:// in a new tab.
const Inline = ({ parts }) => parts.map((p) => {
  if (p.bold) return h('b', p.bold);
  if (p.code) return h('code', p.code);
  if (p.key) return h('kbd', p.key);
  if (p.icon) return h('span', { class: 'icon', 'aria-hidden': 'true', innerHTML: HELP_ICONS[p.icon] ?? '' });
  // A link, not a button: a button is one box, so a long label wrapped inside it, centered, instead of with the line.
  if (p.article) return h('a', { href: '#', class: 'inline', onClick: (e) => { e.preventDefault(); emit('open', p.article); } }, p.link);
  if (p.href) return h('a', { href: p.href, target: '_blank', rel: 'noopener' }, p.link);
  return p.text;
});
Inline.props = ['parts'];
</script>

<template>
  <article>
    <div v-if="finding" class="finding">
      <div class="head"><span>{{ t('help.finding.title') }}</span><button type="button" class="close" :aria-label="t('help.finding.dismiss')" :title="t('help.finding.dismiss')" @click="project.sliderFinding = null">×</button></div>
      <p>{{ findingWords }}</p>
      <div v-if="covering" class="acts">
        <button type="button" @click="showCells">{{ t('help.finding.show') }}</button>
        <button type="button" @click="project.setLayerHidden(covering.id, true)">{{ t('help.finding.hide', { layer: layerName(covering) }) }}</button>
      </div>
    </div>
    <div class="crumb">
      <button type="button" class="back" @click="emit('back', meta.group)"><ArrowIcon shape="arrow" :turn="180" :size="11"/>{{ group }}</button>
      <button type="button" class="pin" :aria-pressed="workspace.helpPinned" :aria-label="t('help.pin')" :title="t('help.pin')" @click="workspace.helpPinned = !workspace.helpPinned">
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M6 2h4M7 2v4L4.5 9h7L9 6V2M8 9v5"/>
        </svg>
      </button>
    </div>
    <h2><span class="title">{{ meta.title }}</span> <kbd v-for="key in keys" :key="key">{{ key }}</kbd></h2>
    <p class="lede">{{ meta.summary }}</p>
    <a v-if="video" class="video" :href="video" target="_blank" rel="noopener">
      <img v-if="meta.poster" :src="`${BASE}help/posters/${meta.poster}`" alt="">
      <span class="cap"><span>{{ meta.chapter ?? t('help.tutorial') }}</span><i>{{ meta.video.url ? t('help.vimeo') : t('help.youtube', { at }) }}<ArrowIcon shape="out" :size="10"/></i></span>
    </a>
    <div class="body">
      <template v-for="(block, i) in article.blocks" :key="i">
        <h4 v-if="block.kind === 'heading'"><Inline :parts="block.inline"/></h4>
        <ul v-else-if="block.kind === 'list'"><li v-for="(item, j) in block.items" :key="j"><Inline :parts="item"/></li></ul>
        <p v-else><Inline :parts="block.inline"/></p>
      </template>
    </div>
    <div v-if="related.length" class="related">
      <button v-for="id in related" :key="id" type="button" @click="emit('open', id)">{{ index.articles[id].title }}</button>
    </div>
    <div v-if="meta.doc" class="foot">
      <a :href="meta.doc" target="_blank" rel="noopener">{{ t('help.fullGuide') }}<ArrowIcon shape="out" :size="10"/></a>
    </div>
  </article>
</template>

<style scoped>
article {
  font-size: var(--ui-12, 12px);
}
div.finding {
  margin: 6px 0 10px;
  padding: 8px 10px;
  border: 1px solid var(--warning);
  border-radius: 6px;
  background: color-mix(in srgb, var(--warning) 10%, transparent);
}
div.finding div.head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: var(--ui-10, 10px);
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--warning);
}
div.finding button.close {
  padding: 0 2px;
  border: 0;
  box-shadow: none;
  background: none;
  color: var(--text-muted);
}
div.finding p {
  margin: 4px 0 0;
  color: var(--text);
}
div.finding div.acts {
  display: flex;
  gap: 6px;
  margin-top: 8px;
}
div.finding div.acts button {
  padding: 2px 8px;
  font-size: var(--ui-11, 11px);
  font-weight: normal;
}
div.crumb {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 6px 0 2px;
}
div.crumb button {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 0;
  border: 0;
  box-shadow: none;
  background: none;
  font-size: var(--ui-11, 11px);
  font-weight: 500;
  color: var(--accent);
}
div.crumb button:hover {
  transform: none;
  box-shadow: none;
  background: none;
  color: var(--accent-hover);
}
div.crumb button.pin {
  padding: 4px;
  color: var(--text-faint);
}
div.crumb button.pin[aria-pressed='true'] {
  color: var(--accent);
}
h2 {
  margin: 2px 0 4px;
  font-size: var(--ui-18, 18px);
  font-weight: 600;
  color: var(--text);
}
h2 kbd {
  font-size: var(--ui-11, 11px);
  vertical-align: 3px;
}
p.lede {
  margin: 0 0 10px;
  color: var(--text-muted);
}
a.video {
  position: relative;
  display: block;
  margin: 4px 0 12px;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  overflow: hidden;
  text-decoration: none;
  background: var(--surface-0);
}
a.video img {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  filter: brightness(0.75);
}
a.video span.cap {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  color: var(--text);
}
a.video img + span.cap {
  position: absolute;
  inset: auto 0 0;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.85));
  color: #fff;
}
a.video i,
div.foot a {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-style: normal;
  color: var(--text-muted);
}
h4 {
  margin: 14px 0 4px;
  font-size: var(--ui-11, 11px);
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--text);
}
div.body p {
  margin: 0 0 8px;
}
div.body ul {
  margin: 0 0 8px;
  padding-left: 16px;
}
div.body li {
  margin-bottom: 3px;
}
article :deep(b) {
  font-weight: 600;
  color: var(--text);
}
article :deep(span.icon) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.05em;
  height: 1.05em;
  vertical-align: -0.16em;
  color: var(--text);
}
article :deep(span.icon svg) {
  display: block;
  width: 100%;
  height: 100%;
}
article :deep(span.icon svg:not([fill='none'])) {
  fill: currentColor;
}
article :deep(kbd),
article :deep(code) {
  padding: 0 4px;
  border: 1px solid var(--border-light);
  border-radius: 3px;
  background: var(--surface-3);
  font-family: var(--ui-mono-font-family);
  font-size: var(--ui-11, 11px);
  color: var(--text);
}
article :deep(a) {
  color: var(--accent);
  text-decoration: none;
  cursor: pointer;
}
article :deep(a.inline:hover) {
  text-decoration: underline;
}
div.related {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}
div.related button {
  padding: 2px 8px;
  border-radius: 12px;
  font-size: var(--ui-11, 11px);
  font-weight: normal;
}
div.foot {
  margin-top: 14px;
  padding-top: 8px;
  border-top: 1px solid var(--border-subtle);
  font-size: var(--ui-11, 11px);
}
div.foot a {
  color: var(--accent);
}
</style>
