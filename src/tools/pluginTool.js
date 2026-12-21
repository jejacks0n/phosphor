import { fieldValues, layerSettingFor, onScriptDropped, optionValues, pluginOfSolver, recordValues, scriptOptions } from '@/plugins/solvers.js';
import { plainText } from '@/plugins/manifest.js';
import { shownWords } from '@/plugins/words.js';
import { layerName } from '@/store/project/shared.js';
import { beginRun, endRun } from '@/plugins/hangMark';
import { usePluginStore } from '@/store/PluginStore';
import { toast } from '@/composables/useToast';
import { t } from '@/i18n/index.js';

// What a plugin's tools share, whatever their kind ('brush': tools/pluginBrush.js, 'shape': tools/vshape.js): the
// options they declare as toolbar options, the first call of a visit run under the hang mark, and a failure said. A ref
// is unique only within its kind, so the kind is in every key kept here.

// The digits a step shows: those after its point, less its exponent when it's written 1e-7 style (toFixed takes up to 100).
const decimals = (step) => {
  const [digits, exponent] = String(step).split('e');
  return Math.min(100, Math.max(0, (digits.split('.')[1] ?? '').length - Number(exponent ?? 0)));
};

// The options a plugin's brush or shape declares are kept in workspace.pluginTools (and the browser) under its kind and
// ref, { [optionId]: value }, and read back through optionValues, so a value that no longer fits (a plugin's update
// changed a range) is its default. A cell data kind's fields (kind 'celldata', the Cell data tool's row) are read
// through fieldValues, which knows a text field.
const keptAt = (kind, ref) => `${kind}:${ref}`;
export const valuesOf = (workspace, kind, ref, def) => (kind === 'celldata' ? fieldValues : optionValues)(def, workspace.pluginTools[keptAt(kind, ref)]);

// One declared option as a toolbar option: the plugin's words for its label, and get and set over the kept values.
export function toolOption(kind, ref, def, option) {
  const at = keptAt(kind, ref);
  const base = {
    key: `${ref}/${option.id}`, // RangeField's element id: unique on the page, whatever ids plugins pick
    label: shownWords(option.name), // the tools are made again when the language changes (pluginTools' stamp, refreshScripts)
    title: shownWords(option.name),
    get: (workspace) => valuesOf(workspace, kind, ref, def)[option.id],
    set: (workspace, value) => { workspace.pluginTools[at] = { ...workspace.pluginTools[at], [option.id]: value }; },
  };
  if (option.kind === 'slider') return { ...base, min: option.min, max: option.max, step: option.step, decimals: decimals(option.step), size: option.id === def.size };
  if (option.kind === 'checkbox') return { ...base, type: 'checkbox' };
  if (option.kind === 'color') return { ...base, type: 'color' };
  if (option.kind === 'text') return { ...base, type: 'text', most: option.most }; // a cell data kind's field
  if (option.kind === 'number') return { ...base, type: 'number', field: option }; // and so is this
  return { ...base, type: 'dropdown', choices: option.choices.map((label, value) => ({ value, label: shownWords(label) })) };
}

// The plugin calls that have run this visit, by kind, ref and script hash: the first of each (a brush's first begin,
// move and end, a shape's first outline) runs under the hang mark (plugins/hangMark.js), so one that freezes the page
// is turned off next time.
const ran = new Set();
export function firstUnderMark(kind, ref, hash, pluginId, fn) {
  const run = `${kind}\u0000${ref}\u0000${hash}`;
  if (ran.has(run)) return fn();
  ran.add(run);
  const mark = beginRun(pluginId);
  try {
    return fn();
  } finally {
    endRun(mark);
  }
}

const MAX_MESSAGE = 200; // the longest of a plugin's own words shown in a toast and its row

// A plugin's call failed: the locale's key given the item's name, the error's message (read safely and cut short) and
// any more the words name.
export function failedWords(key, name, error, more = {}) {
  let message;
  try {
    message = String(error?.message ?? error).slice(0, MAX_MESSAGE);
  } catch {
    message = '?';
  }
  return t(key, { ...more, name, message });
}

// A plugin's brush or shape failed: its words (failedWords') in a toast and in its plugin's row until a Reload. plugins:
// the store in hand, for a caller that's past an await (the active one may be another app's then).
export function sayFailed(key, name, pluginId, error, plugins = usePluginStore()) {
  const words = failedWords(key, name, error);
  toast(words);
  plugins.problems[pluginId] = words;
}

// A layer as a plugin's accepts is handed it: frozen { id, kind: 'base' | 'cells' | 'vector', name (as LAYERS shows it),
// settings: the plugin's layer settings on it by kind id, each record's fields held to its kind (a kind with no record
// there, its defaults), a color as { r, g, b }, the rest as stored }, for the kinds its script declares now. plugins:
// the plugin store.
const own = (map, key) => (map && Object.hasOwn(map, key) ? map[key] : undefined); // a kind may be named constructor
export function pluginLayer(project, plugins, pluginId, layer) {
  const settings = {};
  for (const [ref, kind] of Object.entries(plugins.layerKinds)) {
    const def = kind.pluginId === pluginId && layerSettingFor(ref)?.def;
    if (def) settings[def.id] = scriptOptions({ options: def.fields }, recordValues(def, own(own(own(project.layerSettings, pluginId), def.id), layer.id)));
  }
  return Object.freeze({ id: layer.id, kind: layer.id === 'base' ? 'base' : layer.kind, name: layerName(layer), settings: Object.freeze(settings) });
}

const MOST_REFUSAL = 300; // a refusal's words, as long as a format's claims may say
// The kinds whose accepts failed, by list, ref and script hash: not asked again till the plugin's script is registered
// again (a Reload, Follow file, a new script, off and on), when they're forgotten as its row's words are.
const failedAccepts = new Set();
onScriptDropped((pluginId) => {
  for (const run of failedAccepts) if (pluginOfSolver(run.split('\u0000')[1]) === pluginId) failedAccepts.delete(run);
});
// What a kind's accepts says of a layer (pluginLayer's): true when it takes it (a kind without accepts takes every
// layer), the plugin's words when it refuses it (plain text, as a format's claims refuses a file), or null when it
// failed: it threw or answered anything else, which is said and kept on the plugin's row, once a registered script.
// list: the script's list the kind is in ('layerSettings', 'cellData'), found what layerSettingFor or cellKindFor gives
// for ref.
export function acceptsLayer(list, ref, { def, hash, pluginId }, layer, plugins = usePluginStore()) {
  if (!def.accepts) return true;
  const run = `${list}\u0000${ref}\u0000${hash}`;
  if (failedAccepts.has(run)) return null;
  try {
    const answer = firstUnderMark(`accepts ${list}`, ref, hash, pluginId, () => def.accepts(layer));
    if (answer === true) return true;
    if (plainText(answer) && answer !== '' && answer.length <= MOST_REFUSAL) return answer;
    throw new Error(t('plugins.acceptsAnswer'));
  } catch (error) {
    failedAccepts.add(run);
    sayFailed('plugins.acceptsFailed', shownWords(def.name), pluginId, error, plugins);
    return null;
  }
}

// A plugin's settings a layer takes (docs/plugins.md, Keeping settings on layers): [{ ref, name, pluginName }], each kind
// of a plugin that's on whose accepts takes the layer (acceptsLayer: one that refuses it or fails isn't offered), in the
// plugins' order and each script's, with its plugin's name. None in a room (room: the room store), where no plugin's
// script runs, nor with plugins off. LAYERS' ⋯ and the settings column's sections both offer these.
export function layerSettingsOffered(project, plugins, room, layer) {
  if (room.inRoom || plugins.off) return [];
  return plugins.plugins.flatMap(({ id, enabled, manifest }) => (enabled ? Object.entries(plugins.layerKinds)
    .filter(([ref, kind]) => {
      const found = kind.pluginId === id && layerSettingFor(ref);
      return found && acceptsLayer('layerSettings', ref, found, pluginLayer(project, plugins, id, layer), plugins) === true;
    })
    .sort(([, a], [, b]) => a.index - b.index)
    .map(([ref, { name }]) => ({ ref, name, pluginName: shownWords(manifest.name) })) : []));
}
// The record a layer holds of a setting, as stored ({} with none), and its kind's def: { def, record }.
export function layerSettingOn(project, ref, layerId) {
  const { pluginId, def } = layerSettingFor(ref);
  return { def, record: own(own(own(project.layerSettings, pluginId), def.id), layerId) ?? {} };
}
