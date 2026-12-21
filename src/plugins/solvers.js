// The solvers, brushes, shapes, filters and formats plugins add, held outside Pinia (functions don't belong in reactive state). The plugin store keeps a small
// reactive slice over this (PluginStore.useScript); everything that registers or unregisters goes through the store.
import { plainText } from './manifest.js';

const PREFIX = 'plugin:';

export const solverRef = (pluginId, solverId) => `${PREFIX}${pluginId}/${solverId}`;
export const isSolverRef = (value) => typeof value === 'string' && value.startsWith(PREFIX) && value.includes('/');
export const pluginOfSolver = (ref) => (isSolverRef(ref) ? ref.slice(PREFIX.length, ref.lastIndexOf('/')) : null);

const KINDS = ['solvers', 'brushes', 'shapes', 'filters', 'formats', 'cellData', 'layerSettings'];
const plugins = new Map();   // pluginId -> { hash, save, kinds: { solvers: Map(id -> def), brushes, shapes, filters, formats, cellData, layerSettings } }
const failures = new Map();  // ref -> message
const listeners = new Set();
const filterListeners = new Set();

function clearFailures(pluginId) {
  for (const ref of failures.keys()) if (pluginOfSolver(ref) === pluginId) failures.delete(ref);
}

const dropListeners = new Set();
// A plugin's script dropped or replaced (what's kept for it, a shader's program, goes): listener(pluginId).
export function onScriptDropped(listener) {
  dropListeners.add(listener);
  return () => dropListeners.delete(listener);
}
const dropped = (pluginId) => { for (const listener of dropListeners) listener(pluginId); };

// A plugin's script registered: parts has any of { solvers, brushes, shapes, filters, formats, cellData, layerSettings } (defs) and save; a missing one is none.
export function registerScript(pluginId, hash, parts) {
  clearFailures(pluginId);
  if (plugins.has(pluginId)) dropped(pluginId);
  const kinds = Object.fromEntries(KINDS.map((kind) => [kind, new Map((parts[kind] ?? []).map((def) => [def.id, def]))]));
  plugins.set(pluginId, { hash, save: parts.save ?? null, kinds });
}

export function unregisterScript(pluginId) {
  clearFailures(pluginId);
  plugins.delete(pluginId);
  dropped(pluginId);
}

// The script a plugin's parts were registered from, or null.
export const registeredHash = (pluginId) => plugins.get(pluginId)?.hash ?? null;

function found(kind, ref) {
  const pluginId = pluginOfSolver(ref);
  const entry = plugins.get(pluginId);
  const def = entry?.kinds[kind].get(ref.slice(ref.lastIndexOf('/') + 1));
  return def ? { def, hash: entry.hash, pluginId } : null;
}
export const solverFor = (ref) => found('solvers', ref);
export const brushFor = (ref) => found('brushes', ref);
export const pluginShapeFor = (ref) => found('shapes', ref);
export const filterFor = (ref) => found('filters', ref);
export const formatFor = (ref) => found('formats', ref);
export const cellKindFor = (ref) => found('cellData', ref);
export const layerSettingFor = (ref) => found('layerSettings', ref);
// A plugin's save function and the hash of the script it came from, or null when it has none.
export const saverFor = (pluginId) => {
  const entry = plugins.get(pluginId);
  return entry?.save ? { save: entry.save, hash: entry.hash } : null;
};

// Whether a plugin's brush is on offer as a tool: out of a room (inRoom, the room store's), with plugins on, its plugin
// on and its brush registered. pluginTools (tools/index.js) lists these, and the workspace's activeTool reads a chosen
// brush that isn't as the Brush; both ask here, so they can't drift. plugins is the plugin store: its brushes slice is
// read too, so a computed asking this runs again when the scripts' parts change. Here, and not in tools/index.js, so
// the workspace store needn't import the tools (a tool's module imports the stores).
export const brushOffered = (ref, plugins, inRoom) => !inRoom && !plugins.off && !!plugins.brushes[ref] && !!brushFor(ref)
  && plugins.plugins.some(({ id, enabled }) => enabled && id === pluginOfSolver(ref));

// Whether a plugin's cell data is on offer: out of a room, with plugins on and some kind's plugin on, as brushOffered asks.
export const cellDataOffered = (plugins, inRoom) => !inRoom && !plugins.off
  && Object.values(plugins.cellKinds).some(({ pluginId }) => plugins.plugins.some(({ id, enabled }) => enabled && id === pluginId));

// Every registered def of a kind, [[ref, pluginId, def, index]] (index: its place in its plugin's script), for the store's
// reactive slices.
export const allOf = (kind) => [...plugins].flatMap(([pluginId, { kinds }]) =>
  [...kinds[kind].values()].map((def, index) => [solverRef(pluginId, def.id), pluginId, def, index]));

// A filter's shader didn't build, or its context was lost: why is { log } or { lost: true }. hash as failSolver's.
export function failFilter(ref, why, hash = filterFor(ref)?.hash) {
  if (hash !== filterFor(ref)?.hash) return;
  for (const listener of filterListeners) listener(ref, why);
}
export function onFilterFailure(listener) {
  filterListeners.add(listener);
  return () => filterListeners.delete(listener);
}

// A solver's pass threw. hash: the script it was resolved with; a failure from a script since replaced (a Reload while it
// ran) is the old one's, and isn't heard.
export function failSolver(ref, message, hash = solverFor(ref)?.hash) {
  if (hash !== solverFor(ref)?.hash) return;
  failures.set(ref, message);
  for (const listener of listeners) listener(ref, message);
}
export const failureOf = (ref) => failures.get(ref) ?? null;
export function onSolverFailure(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// A resolve held some of a solver's results to the set's first character (it returned one it doesn't draw with): told
// once a resolve. hash as failSolver's.
const faultListeners = new Set();
export function faultSolver(ref, hash = solverFor(ref)?.hash) {
  if (hash !== solverFor(ref)?.hash) return;
  for (const listener of faultListeners) listener(ref);
}
export function onSolverFault(listener) {
  faultListeners.add(listener);
  return () => faultListeners.delete(listener);
}

// A solver's shader is off for the visit (the renderer's check): why is { log } (it didn't build), { lost: true } (the
// context was lost while it ran) or { count, total, col, line } (cells that differed from its JavaScript, the first's
// place). hash as failSolver's.
const shaderListeners = new Set();
export function offShader(ref, why, hash = solverFor(ref)?.hash) {
  if (hash !== solverFor(ref)?.hash) return;
  for (const listener of shaderListeners) listener(ref, why);
}
export function onShaderOff(listener) {
  shaderListeners.add(listener);
  return () => shaderListeners.delete(listener);
}

// Why a layer shows a stand-in for the solver it chose, or null when the solver runs.
export function standInOf({ ref, renderStyle, inRoom, pluginsOff, pluginState }) {
  if (inRoom) return 'room';
  if (pluginsOff) return 'pluginsOff';
  const state = pluginState(pluginOfSolver(ref));
  if (state === 'absent') return 'missing';
  if (state === 'off') return 'off';
  const found = solverFor(ref);
  if (!found) return 'missing';
  if (!found.def.styles.includes(renderStyle)) return 'style';
  return failures.has(ref) ? 'failed' : null;
}

const HEX = /^#[0-9a-f]{6}$/;
const POSITION_PART = /^[+-]?(?:\d+\.?\d*|\.\d+)%?$/;
// A position's value (level 8) as its x and y: one or two parts apart by spaces, each a percentage or a plain number
// (CSS object-position's lengths, no keywords), a missing y 50%; null for anything else.
export function positionParts(text) {
  if (typeof text !== 'string') return null;
  const parts = text.trim().split(/\s+/);
  if (parts.length > 2 || !parts.every((part) => POSITION_PART.test(part))) return null;
  return [parts[0], parts[1] ?? '50%'];
}
// Whether a value is good for an option or a field: a number's in its range or its off (level 8), a text's one line
// that fits its most, if it has one, a position's one that reads.
export const valid = (option, value) => {
  if (option.kind === 'slider' || option.kind === 'number') return typeof value === 'number' && ((value >= option.min && value <= option.max) || value === option.off);
  if (option.kind === 'checkbox') return typeof value === 'boolean';
  if (option.kind === 'color') return typeof value === 'string' && HEX.test(value);
  if (option.kind === 'text') return typeof value === 'string' && plainText(value) && (option.most === undefined || value.length <= option.most);
  if (option.kind === 'position') return positionParts(value) !== null;
  return Number.isInteger(value) && value >= 0 && value < option.choices.length;
};
export const optionValues = (def, stored) => Object.fromEntries(def.options.map((option) =>
  [option.id, valid(option, stored?.[option.id]) ? stored[option.id] : option.default]));
// A cell data kind's or a layer setting's values: optionValues over its fields.
export const fieldValues = (def, stored) => Object.fromEntries(def.fields.map((field) =>
  [field.id, valid(field, stored?.[field.id]) ? stored[field.id] : field.default]));
// Whether a field shows (level 8): always without a when, else while every field it names holds one of its values.
export const fieldShown = (field, values) => !field.when || Object.entries(field.when).every(([id, list]) => list.includes(values[id]));
// What's typed in a number field, as its value: held to its range and to its step from min; null for nothing a number.
export function fieldNumber(field, typed) {
  const value = typeof typed === 'string' && typed.trim() ? Number(typed) : NaN;
  if (!Number.isFinite(value)) return null;
  const stepped = field.min + Math.round((value - field.min) / field.step) * field.step;
  return Math.min(field.max, Math.max(field.min, Number(stepped.toFixed(10)))); // toFixed: 0.1 steps without 0.30000000000000004
}
// A whole record: its declared fields held as fieldValues holds them, every other value as stored (a record is open).
export const recordValues = (def, stored) => ({ ...stored, ...fieldValues(def, stored) });

// A solver's option values as its JavaScript gets them (by id, frozen): a color's '#rrggbb' as { r, g, b } (0..255),
// every other value as it is. The raw values stay what's stored, compared and sent to a shader.
export const scriptOptions = (def, values) => Object.freeze(Object.fromEntries(Object.entries(values).map(([id, value]) => {
  const color = def.options.find((option) => option.id === id)?.kind === 'color' && HEX.test(value);
  return [id, color ? Object.freeze({ r: parseInt(value.slice(1, 3), 16), g: parseInt(value.slice(3, 5), 16), b: parseInt(value.slice(5), 16) }) : value];
})));
