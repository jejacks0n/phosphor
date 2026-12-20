// The drawing's cell data (src/document/cellData.js), the records plugins keep on grid cells, as undo steps. The map is
// replaced on every change, never changed in place, so a record nothing touched stays the same object. Nothing that
// edits the art moves or drops a record but a crop (rendering.js cropTo); they go with their layer, copied, taken out
// (layers.js takeOut, putBack) or joined into another (merging.js joinRecords). In a room nobody does these: the room
// never gets the host's records, and no plugin's script runs there; it's in HOST_ONLY_ACTIONS too. The settings plugins
// keep on layers (src/document/layerSettings.js) are the same, with no place: they go with their layer, never joined.
import { cleanRecord, isPlace, kindIdOf, kindRecords, withChanges } from '@/document/cellData.js';
import { withSetting } from '@/document/layerSettings.js';
import { cellKindFor, layerSettingFor } from '@/plugins/solvers.js';

const sameRecord = (a, b) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);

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
    const bytes = JSON.stringify(kept).length + JSON.stringify(had ?? null).length;
    this.pushEdit({ settingsOnly: true, cellDataOp: true, bytes, undo: () => { this.layerSettings = before; }, redo: () => { this.layerSettings = after; } });
    return true;
  },
};
