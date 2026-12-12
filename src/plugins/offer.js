// Which plugin would open a file Phosphor can't read (docs/plugins.md, When someone opens your file first): an installed
// one that's off, else the Marketplace's entries whose opens names its extension, official ones only when any official
// one does, else third-party ones. A copy installed from a file or folder is never offered over, and a plugin Phosphor
// turned off this visit for freezing the page isn't offered to be turned on. A code typed that no format on offer keeps
// is offered the same way, by its board's file. Nothing here runs a plugin's script.
import { extensionOf } from '@/lib/ArtFile';
import { marketState } from '@/plugins/listing';
import { shownWords } from '@/plugins/words';
import { busyWhile } from '@/composables/useBusy';
import { CODES_LEVEL } from '@/plugins/manifest';
import { t } from '@/i18n';

const opensExt = (manifest, ext) => (manifest.opens ?? []).includes(ext);

// An installed plugin that's off and opens ext, one Phosphor didn't turn off for hanging, at the plugin API level least
// or above: enable. The hung one is held back for pickOffer's hung answer, and one below least for its update.
function offPlugin(ext, records, hungOff, least) {
  const record = records.find(({ id, enabled, manifest }) => !enabled && id !== hungOff && opensExt(manifest, ext) && (manifest.phosphor ?? 0) >= least);
  return record ? { kind: 'enable', record } : null;
}

// The offer for an extension: enable, update, install (entries by shown name) or none (why: null, hung or unreachable).
// The plugin turned off for hanging (hungOff) is offered nothing, neither turned on nor updated: when it's the only
// installed plugin that could open the file, the answer is none, hung. least: the plugin API level an installed plugin
// needs to be turned on (a code's, CODES_LEVEL), else it's updated.
export function pickOffer(ext, { records, hungOff, entries, marketStatus, least = 0 }) {
  const off = offPlugin(ext, records, hungOff, least);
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
  const update = offered.find(({ state, record }) => state === 'update' && record.id !== hungOff);
  if (update) return { kind: 'update', entry: update.entry, record: update.record };
  const hung = records.find(({ id, enabled, manifest }) => id === hungOff && !enabled
    && (opensExt(manifest, ext) || offered.some(({ record }) => record?.id === id)));
  if (hung) return { kind: 'none', why: 'hung', record: hung };
  const installs = offered.filter(({ state }) => state === 'install');
  if (installs.length) return { kind: 'install', entries: installs.map(({ entry }) => entry) };
  return { kind: 'none', why: marketStatus === 'failed' ? 'unreachable' : null };
}

// The offer for a file by its name. plugins is the plugin store, taken before any await. The Marketplace's list is
// asked for, under the busy note, only when no installed plugin can be turned on to open it: loaded if it hasn't been,
// asked again if it failed, and waited for if a load is under way.
export const findOffer = (name, plugins) => offerFor(extensionOf(name), plugins, t('document.opening', { name }));

// The offer for a typed code no format on offer keeps (setCode's noFormat): the plugin that opens the board's files, one
// at the level that keeps codes (an older one off, Synchronet 1.0, is updated rather than turned on).
// ponytail: Synchronet's .msg, the one board whose codes are typed; a table by kind (codeKinds' ids) when there's a second.
export const findCodeOffer = (plugins) => offerFor('msg', plugins, t('plugins.market.loading'), CODES_LEVEL);

async function offerFor(ext, plugins, busy, least = 0) {
  if (plugins.off || plugins.unavailable) return { kind: 'none', why: null };
  const off = offPlugin(ext, plugins.plugins, plugins.hungOff, least);
  if (off) return off;
  const status = plugins.market.status; // read now: the busy note's first frame comes before the work
  if (status !== 'ready') {
    await busyWhile(busy, async () => {
      if (status !== 'loading') await plugins.loadMarket({ again: true });
      while (plugins.market.status === 'loading') await plugins.loadMarket(); // the load under way, the latest one
    });
  }
  return pickOffer(ext, { records: plugins.plugins, hungOff: plugins.hungOff, entries: plugins.market.entries, marketStatus: plugins.market.status, least });
}
