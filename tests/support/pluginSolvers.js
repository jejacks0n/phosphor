// A plugin "on" with the parts given, for tests: a theme-only manifest installed, then its script's parts registered.
import midnight from '../../plugins/midnight/phosphor-plugin.json';
import synchronetManifest from '../../plugins/synchronet/phosphor-plugin.json';
import synchronetScript from '../../plugins/synchronet/synchronet.js?raw';
import { readManifest } from '@/plugins/manifest';
import { usePluginStore } from '@/store/PluginStore';
import { solverRef } from '@/plugins/solvers';

// pinia: the test's own (createTestApp's), as a store asked for after an await may be a test's that finished late
// (docs/testing.md). manifest: the fields over Midnight's (its theme), a name by language, say.
// parts may hold save, a script's one function, beside its lists.
export async function onPlugin(parts, { pluginId = 'phosphor.outlines', hash = 'h', pinia, manifest = {} } = {}) {
  const plugins = usePluginStore(pinia);
  await plugins.install(readManifest(JSON.stringify({ ...midnight, ...manifest, id: pluginId })));
  plugins.useScript(pluginId, hash, parts);
  return Object.fromEntries(Object.entries(parts).filter(([, defs]) => Array.isArray(defs)).map(([kind, defs]) => [kind, defs.map((def) => solverRef(pluginId, def.id))]));
}

// The official Synchronet plugin installed, its own manifest and script, as from the Marketplace: its format's ref. The
// registry outlives a Pinia, so a test drops it after (dropScript(SYNCHRONET)); the install writes to IndexedDB, so a
// file gives itself its own database first (ownDatabase).
export const SYNCHRONET = 'phosphor.synchronet';
export async function onSynchronet({ pinia } = {}) {
  await usePluginStore(pinia).install(readManifest(JSON.stringify(synchronetManifest)), { script: synchronetScript });
  return solverRef(SYNCHRONET, 'ctrl-a');
}

export async function onSolver(def, opts) {
  return (await onPlugin({ solvers: [def] }, opts)).solvers[0];
}
