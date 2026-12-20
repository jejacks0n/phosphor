// The drawing's cell data (src/document/cellData.js), the records plugins keep on grid cells, as undo steps. The map is
// replaced on every change, never changed in place, so a record nothing touched stays the same object. Nothing that
// edits the art moves or drops a record but a crop (rendering.js cropTo); they go with their layer, copied, taken out
// (layers.js takeOut, putBack) or joined into another (merging.js joinRecords). In a room nobody does these: the room
// never gets the host's records, and no plugin's script runs there; it's in HOST_ONLY_ACTIONS too. The settings plugins
// keep on layers (src/document/layerSettings.js) are the same, with no place: they go with their layer, never joined.
import { cleanRecord, isPlace, kindIdOf, kindRecords, withChanges } from '@/document/cellData.js';
import { withSetting } from '@/document/layerSettings.js';
import { cellKindFor, layerSettingFor } from '@/plugins/solvers.js';
import { acceptsLayer, pluginLayer } from '@/tools/pluginTool.js';
import { usePluginStore } from '@/store/PluginStore.js';
import { toast } from '@/composables/useToast';
import { t } from '@/i18n/index.js';

const sameRecord = (a, b) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);

// The plugin's cell data kinds whose records on the layer its accepts now refuses in words (the layer as pluginLayer has
// it, its settings as they stand): [{ kindId, name (as shown), records, words }].
function refusedRecords(project, pluginId, layerId) {
  const plugins = usePluginStore(), layer = pluginLayer(project, plugins, pluginId, project.layerById(layerId)), out = [];
  for (const [ref, { pluginId: owner, name }] of Object.entries(plugins.cellKinds)) {
    const found = owner === pluginId && cellKindFor(ref), records = found && kindRecords(project.cellData, pluginId, found.def.id, layerId);
    if (!records || !Object.keys(records).length) continue;
    const words = acceptsLayer('cellData', ref, found, layer, plugins);
    if (typeof words === 'string') out.push({ kindId: found.def.id, name, records, words });
  }
  return out;
}

export const cellDataActions = {
  // A kind's records on the layer with the id set, changed or (null) removed: changes is { 'col,row': values | null }, each values a whole
  // record, stored as it's given (cleaned and frozen), so a value that no longer fits its field stays what it was until
  // that field is changed; whatever reads a record holds its fields to the kind (recordValues). One undo step: true; false
  // with no such kind registered, a layer the drawing hasn't, in a room, a key that isn't a place as placeKey writes it or values that aren't a
  // record (cleanRecord; nothing written), or when nothing changes. Not settingsOnly: a record sits on a cell, so it
  // holds the grid as a drawn cell does (resizesCanvas).
  putCellData(ref, layerId, changes) {
    const kind = cellKindFor(ref);
    if (!kind || !this.layerById(layerId) || this._sharing) return false;
    const records = {};
    for (const [key, values] of Object.entries(changes)) {
      const record = values === null ? null : cleanRecord(values);
      if (!isPlace(key) || record === undefined) return false;
      records[key] = record;
    }
    const kindId = kindIdOf(ref), before = this.cellData, had = kindRecords(before, kind.pluginId, kindId, layerId);
    const made = {};
    for (const [key, record] of Object.entries(records)) {
      if (record === null ? key in had : !sameRecord(record, had[key])) made[key] = record;
    }
    const after = withChanges(before, kind.pluginId, kindId, layerId, made);
    if (after === before) return false;
    this.commitPending();
    this.cellData = after;
    // What the step holds that nothing else does: the changed records, before and after (the maps share the rest).
    const bytes = JSON.stringify(made).length + JSON.stringify(Object.keys(made).map((key) => had[key] ?? null)).length;
    this.pushEdit({ cellDataOp: true, bytes, undo: () => { this.cellData = before; }, redo: () => { this.cellData = after; } });
    return true;
  },

  // A kind's record on the layer with the id set, changed or (null) removed, stored as it's given (cleaned and frozen), as
  // putCellData's. One undo step: true; false with no such kind registered, a layer the drawing hasn't, in a room, a
  // record cleanRecord refuses (nothing written), or when nothing changes. cellDataOp, so the steps from before going
  // live go when a layer does (dropRecordSteps), as a record's; settingsOnly, as a layer's own character settings' step:
  // a setting sits on no cell, so it neither holds the grid (resizesCanvas) nor is dropped by a grid change (dropEdits).
  // The plugin's cell data kinds with records on the layer are asked of it as the setting leaves it (acceptsLayer): a
  // kind that refuses it in words loses its records there, in the same step, said with a count; one that takes it or
  // fails keeps them, so a plugin's fault never takes a person's marks. A step that removes records holds the grid as
  // putCellData's does (not settingsOnly).
  putLayerSetting(ref, layerId, record) {
    const kind = layerSettingFor(ref);
    if (!kind || !this.layerById(layerId) || this._sharing) return false;
    const kept = record === null ? null : cleanRecord(record);
    if (kept === undefined) return false;
    const kindId = kindIdOf(ref), before = this.layerSettings, had = before[kind.pluginId]?.[kindId]?.[layerId];
    if (kept === null ? !had : sameRecord(kept, had)) return false;
    const after = withSetting(before, kind.pluginId, kindId, layerId, kept);
    this.commitPending();
    this.layerSettings = after;
    const [cellsBefore, removed] = [this.cellData, refusedRecords(this, kind.pluginId, layerId)];
    let cellsAfter = cellsBefore, bytes = JSON.stringify(kept).length + JSON.stringify(had ?? null).length;
    for (const { kindId: refused, records } of removed) {
      cellsAfter = withChanges(cellsAfter, kind.pluginId, refused, layerId, Object.fromEntries(Object.keys(records).map((key) => [key, null])));
      bytes += JSON.stringify(records).length;
    }
    this.cellData = cellsAfter;
    // Records only in a step that removed some: a settingsOnly step outlives a room's grid change (dropEdits), and its
    // undo mustn't put back records from before the record steps that went.
    const put = (settings, cellData) => (removed.length ? () => { this.layerSettings = settings; this.cellData = cellData; } : () => { this.layerSettings = settings; });
    this.pushEdit({ settingsOnly: !removed.length, cellDataOp: true, bytes, undo: put(before, cellsBefore), redo: put(after, cellsAfter) });
    for (const { name, records, words } of removed) {
      const count = Object.keys(records).length;
      toast(t('plugins.recordsRemoved', { count, name, words }, count));
    }
    return true;
  },
};
