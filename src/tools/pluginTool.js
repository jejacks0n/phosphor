import { fieldValues, optionValues } from '@/plugins/solvers.js';
import { shownWords } from '@/plugins/words.js';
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
