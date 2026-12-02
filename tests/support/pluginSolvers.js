// A plugin "on" with the parts given, for tests: a theme-only manifest installed, then its script's parts registered.
import midnight from '../../plugins/midnight/phosphor-plugin.json';
import { readManifest } from '@/plugins/manifest';
import { usePluginStore } from '@/store/PluginStore';
import { solverRef } from '@/plugins/solvers';
import { readScript } from '@/plugins/script';
import synchronet from '../../plugins/synchronet/synchronet.js';

// pinia: the test's own (createTestApp's), as a store asked for after an await may be a test's that finished late
// (docs/testing.md).
export async function onPlugin(parts, { pluginId = 'phosphor.outlines', hash = 'h', pinia } = {}) {
  const plugins = usePluginStore(pinia);
  await plugins.install(readManifest(JSON.stringify({ ...midnight, id: pluginId })));
  plugins.useScript(pluginId, hash, parts);
  return Object.fromEntries(Object.entries(parts).map(([kind, defs]) => [kind, defs.map((def) => solverRef(pluginId, def.id))]));
}

// The official Synchronet plugin's format on, read as an install reads its script: its ref. The registry outlives a
// Pinia, so a test drops it after (dropScript(SYNCHRONET)); the install writes to IndexedDB, so a file gives itself its
// own database first (ownDatabase).
export const SYNCHRONET = 'phosphor.synchronet';
export async function onSynchronet(opts) {
  return (await onPlugin(readScript({ default: synchronet }, 3), { pluginId: SYNCHRONET, ...opts })).formats[0];
}

export async function onSolver(def, opts) {
  return (await onPlugin({ solvers: [def] }, opts)).solvers[0];
}
