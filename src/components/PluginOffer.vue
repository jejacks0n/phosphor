<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import ChoiceDialog from '@/components/ChoiceDialog.vue';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { usePluginStore } from '@/store/PluginStore';
import { addsWords, source, warning } from '@/plugins/installWords';
import { isOpenableArt } from '@/plugins/formats';
import { shownWords } from '@/plugins/words';
import { busyWhile } from '@/composables/useBusy';
import { toast } from '@/composables/useToast';

// The question for a file Phosphor can't read that a plugin can (workspace.pluginOffer, findOffer's offer): install it
// from the Marketplace, update an older copy, or turn on one that's off, then open the file. Its words are the Plugins
// dialog's install question's (installWords.js). Nothing is fetched or run until the person answers; then the file is
// handed back (open) to go on as it would have with the plugin there. Not now and Escape do nothing more. open is a
// prop, not an event: the question closes at the answer, before the install, and an unmounted component's events go
// nowhere.
const props = defineProps({ open: { type: Function, required: true } });
const { t, locale } = useI18n();
const workspace = useWorkspaceStore();
const plugins = usePluginStore();

const name = (manifest) => shownWords(manifest.name);
const listedSource = (entry) => source({ manifest: entry.manifest, listing: entry });
const question = computed(() => {
  const { file, offer } = workspace.pluginOffer;
  if (offer.kind === 'enable') {
    const { manifest } = offer.record;
    return { title: t('plugins.offer.enable', { file: file.name, name: name(manifest) }), sub: source(offer.record), choices: [{ id: 0, title: t('plugins.offer.enableGo') }] };
  }
  const entries = offer.entries ?? [offer.entry];
  const official = entries[0].official; // all official, or all not
  const one = entries.length === 1;
  const names = new Intl.ListFormat(locale.value, { type: 'disjunction' }).format(entries.map(({ manifest }) => name(manifest)));
  const go = offer.kind === 'update' ? t('plugins.offer.updateGo') : t('plugins.offer.installGo');
  return {
    title: t(offer.kind === 'update' ? 'plugins.offer.update' : 'plugins.offer.install', { name: names, file: file.name }),
    sub: [one || official ? listedSource(entries[0]) : null, official ? null : t('plugins.offer.notOfficial')].filter(Boolean).join(' '),
    // several: a choice per plugin, by name, each saying where it's from when that isn't the sub's
    choices: entries.map((entry, i) => ({
      id: i, title: one ? go : name(entry.manifest), note: warning(entry.manifest),
      text: one || official ? addsWords(entry.manifest) : `${listedSource(entry)} ${addsWords(entry.manifest)}`,
    })),
  };
});

async function choose(i) {
  const { file, offer } = workspace.pluginOffer;
  const { open } = props;
  workspace.pluginOffer = null;
  const entry = offer.entry ?? offer.entries?.[i];
  const id = entry?.manifest.id ?? offer.record.id;
  try {
    await busyWhile(t('document.opening', { name: file.name }), async () => {
      if (entry) {
        const read = await plugins.readListed(entry);
        await plugins.install(read.manifest, { script: read.script, listing: read.listing });
      }
      if (plugins.pluginState(id) !== 'on') await plugins.setEnabled(id, true); // an update keeps a copy that was off, off
    });
  } catch (error) {
    console.warn('Could not install the plugin', error);
    return toast(error.userMessage ?? t('plugins.errors.notKept')); // a script refused says why in its own words
  }
  // a script that couldn't be turned on says why (on its row too), rather than asking again
  if (!isOpenableArt(file.name, plugins)) return toast(plugins.problems[id] ?? t('actions.cantOpen', { name: file.name }));
  open(file);
}
</script>

<template>
  <ChoiceDialog v-bind="question" :cancel="t('plugins.offer.notNow')" @choose="choose" @cancel="workspace.pluginOffer = null"/>
</template>
