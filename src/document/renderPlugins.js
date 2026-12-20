// The render service's plugins (desktop/renderPlugins.js reads what --plugins names; the page installs it here): each
// source installed through the plugin store, what loaded reported, and what a drawing uses that isn't there named.
import { offeredFormats } from '@/plugins/formats.js';
import { filterFor, layerSettingFor, pluginOfSolver, solverFor, solverRef } from '@/plugins/solvers.js';

const UNREACHABLE = 'Couldn\'t reach the Marketplace';
const refused = (entry, error) => {
  const userMessage = `${entry}: ${error?.userMessage ?? error?.message ?? error}`;
  return Object.assign(new Error(userMessage), { userMessage });
};

// A source as what the store's read takes: a zip or manifest as a File, a folder's files as { path, file }.
const packageOf = ({ zip, manifest, files }) => {
  if (files) return files.map(({ path, bytes }) => ({ path, file: new File([bytes], path) }));
  const { name, bytes } = zip ?? manifest;
  return new File([bytes], name);
};

// plugins: the plugin store. Each source installed in turn; one that can't be throws with its entry and the store's words.
// Gives { id, version, from } once for each plugin id, in the order first named, as the last source naming it left it.
export async function installRenderPlugins(plugins, sources) {
  const loaded = new Map();
  for (const source of sources) {
    try {
      let read, from = 'file';
      if (source.id) {
        from = 'marketplace';
        await plugins.loadMarket();
        if (plugins.market.status !== 'ready') throw new Error(plugins.market.reason && plugins.market.reason !== 'unreachable' ? `The Marketplace's list can't be read (${plugins.market.reason})` : UNREACHABLE);
        const entry = plugins.market.entries.find(({ manifest }) => manifest.id === source.id);
        if (!entry) throw new Error(`${source.id} isn't on the Marketplace`);
        read = await plugins.readListed(entry);
      } else {
        read = await plugins.read(packageOf(source));
      }
      await plugins.install(read.manifest, { script: read.script, listing: read.listing ?? null });
      loaded.set(read.manifest.id, { id: read.manifest.id, version: read.manifest.version, from });
    } catch (error) {
      throw refused(source.entry, error);
    }
  }
  return [...loaded.values()];
}

// The refs of the formats on offer that write.
export const writableFormats = (plugins) => offeredFormats(plugins).filter(([, , def]) => def.write).map(([ref]) => ref);

// The ids of the plugins a drawing uses (a layer's solver, a filter, a setting on a layer) that aren't there, sorted, each
// once: not on, or on without that solver, filter or setting kind (a drawing made with another version), as the app
// decides a stand-in.
export function missingPlugins(project, plugins) {
  const solverOrFilter = (ref) => solverFor(ref) || filterFor(ref);
  const uses = [ // [ref, whether what it names is there]: a setting is there as a setting kind alone
    ...project.pluginSolverLayers.map(({ id }) => {
      const chars = project.charsOf(id);
      return [project.renderStyle === 'ansi' ? chars.charChoice : chars.charChoiceAscii, solverOrFilter];
    }),
    ...Object.keys(project.filterOptions ?? {}).map((ref) => [ref, solverOrFilter]),
    ...Object.entries(project.layerSettings ?? {}).flatMap(([pluginId, kinds]) => Object.keys(kinds).map((kindId) => [solverRef(pluginId, kindId), layerSettingFor])),
  ];
  const missing = ([ref, there]) => pluginOfSolver(ref) && (plugins.pluginState(pluginOfSolver(ref)) !== 'on' || !there(ref));
  return [...new Set(uses.filter(missing).map(([ref]) => pluginOfSolver(ref)))].sort();
}
