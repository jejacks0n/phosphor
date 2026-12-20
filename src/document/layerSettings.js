// Layer settings: records plugins keep on layers, { plugin id: { kind id: { layer id: record } } }, as cell data is kept
// on cells (cellData.js) with no place under the layer: a record is cleanRecord's, read without any plugin, so a drawing
// opened with a plugin off or missing keeps what it kept. Each goes with its layer: copied by Duplicate, taken out by
// Delete (layers.js), dropped by a merge that takes its layer (merging.js joinRecords), never joined into another's. Not
// kept in localStorage (local: false) and never in a room, as cell data.
import { ID } from '../plugins/script.js';
import { goodPluginId } from '../plugins/manifest.js';
import { cleanRecord, plain } from './cellData.js';
import { isLayerId } from './layerInfo.js';

// A map from outside (a file, the browser's storage) as a drawing may hold it: what isn't a record of a plugin's kind on
// a layer id is left out, and a kind or plugin left with none. Anything else is {}. It can't know which layers the
// drawing has (settingsOnLayers).
export function cleanLayerSettings(value) {
  const clean = {};
  if (!plain(value)) return clean;
  for (const [pluginId, kinds] of Object.entries(value)) {
    if (!goodPluginId(pluginId) || !plain(kinds)) continue;
    for (const [kindId, layers] of Object.entries(kinds)) {
      if (!ID.test(kindId) || !plain(layers)) continue;
      const kept = {}; // set on the kind, never looked up there: a kind may be named constructor
      for (const [layerId, record] of Object.entries(layers)) {
        const good = isLayerId(layerId) ? cleanRecord(record) : undefined;
        if (good) kept[layerId] = good;
      }
      if (Object.keys(kept).length) (clean[pluginId] ??= {})[kindId] = kept;
    }
  }
  return clean;
}

// The map with one kind's record on a layer set, or (null) removed: a new map, a kind or plugin left with none gone, the
// ones not touched keeping their objects.
export function withSetting(settings, pluginId, kindId, layerId, record) {
  const layers = { ...settings[pluginId]?.[kindId] };
  if (record) layers[layerId] = record;
  else delete layers[layerId];
  const kinds = { ...settings[pluginId] };
  if (Object.keys(layers).length) kinds[kindId] = layers;
  else delete kinds[kindId];
  const next = { ...settings };
  if (Object.keys(kinds).length) next[pluginId] = kinds;
  else delete next[pluginId];
  return next;
}

// The map with a layer's settings made held ({ plugin id: { kind id: record } }, as cellData.js layerRecords takes them
// out, or null for none). Itself when there's nothing to take out or put in.
export function withLayerSettings(settings, layerId, held) {
  let next = settings;
  for (const [pluginId, kinds] of Object.entries(settings)) {
    for (const [kindId, layers] of Object.entries(kinds)) if (layerId in layers) next = withSetting(next, pluginId, kindId, layerId, null);
  }
  for (const [pluginId, kinds] of Object.entries(held ?? {})) {
    for (const [kindId, record] of Object.entries(kinds)) next = withSetting(next, pluginId, kindId, layerId, record);
  }
  return next;
}

// The settings on a layer not in ids (the drawing's layers) dropped: a layer id is used again (newLayerId), so they'd
// land on the next new layer. Itself when none go.
export function settingsOnLayers(settings, ids) {
  const has = new Set(ids);
  let next = settings;
  for (const kinds of Object.values(settings)) {
    for (const layers of Object.values(kinds)) for (const id of Object.keys(layers)) if (!has.has(id)) next = withLayerSettings(next, id, null);
  }
  return next;
}
