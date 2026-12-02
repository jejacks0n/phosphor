// Which plugin would open a file Phosphor can't read (docs/plugins.md, When someone opens your file first): an installed
// one that's off, else the Marketplace's entries whose opens names its extension, official ones only when any official
// one does, else third-party ones. A copy installed from a file or folder is never offered over, and a plugin Phosphor
// turned off this visit for freezing the page isn't offered to be turned on. Nothing here runs a plugin's script.
import { extensionOf } from '@/lib/ArtFile';
import { marketState } from '@/plugins/listing';
import { shownWords } from '@/plugins/words';
import { busyWhile } from '@/composables/useBusy';
import { t } from '@/i18n';

const opensExt = (manifest, ext) => (manifest.opens ?? []).includes(ext);

// An installed plugin that's off and opens ext: enable, or none (hung) when it's the one turned off for hanging.
function offPlugin(ext, records, hungOff) {
  const record = records.find(({ enabled, manifest }) => !enabled && opensExt(manifest, ext));
  if (!record) return null;
  return record.id === hungOff ? { kind: 'none', why: 'hung', record } : { kind: 'enable', record };
}

// The offer for an extension: enable, update, install (entries by shown name) or none (why: null, hung or unreachable).
export function pickOffer(ext, { records, hungOff, entries, marketStatus }) {
  const off = offPlugin(ext, records, hungOff);
  if (off) return off;
  const listed = entries.filter(({ manifest }) => opensExt(manifest, ext));
  const official = listed.filter((entry) => entry.official);
  const offered = (official.length ? official : listed)
    .map((entry) => {
      const record = records.find(({ id }) => id === entry.manifest.id);
      return { entry, record, state: marketState(entry, record) };
    })
    .filter(({ state }) => state === 'install' || state === 'update') // never over a copy from a file, nor one installed
    .sort((a, b) => shownWords(a.entry.manifest.name).localeCompare(shownWords(b.entry.manifest.name)) || a.entry.manifest.id.localeCompare(b.entry.manifest.id));
  const update = offered.find(({ state }) => state === 'update');
  if (update) return { kind: 'update', entry: update.entry, record: update.record };
  if (offered.length) return { kind: 'install', entries: offered.map(({ entry }) => entry) };
  return { kind: 'none', why: marketStatus === 'failed' ? 'unreachable' : null };
}

// The offer for a file by its name. plugins is the plugin store, taken before any await; the Marketplace's list is
// loaded (under the busy note) only when no installed plugin answers and it hasn't been asked for this visit.
export async function findOffer(name, plugins) {
  if (plugins.off || plugins.unavailable) return { kind: 'none', why: null };
  const ext = extensionOf(name);
  const off = offPlugin(ext, plugins.plugins, plugins.hungOff);
  if (off) return off;
  if (plugins.market.status === 'idle') await busyWhile(t('document.opening', { name }), () => plugins.loadMarket());
  const { entries, status } = plugins.market;
  return pickOffer(ext, { records: plugins.plugins, hungOff: plugins.hungOff, entries, marketStatus: status });
}
