// The drawing's cell data (src/document/cellData.js), the records plugins keep on grid cells, as undo steps. The map is
// replaced on every change, never changed in place, so a record nothing touched stays the same object. Nothing that
// edits the art moves or drops a record: only a crop does (rendering.js cropTo). In a room nobody does these, as no
// plugin's script runs there; it's in HOST_ONLY_ACTIONS too.
import { MOST_CELL_DATA_JSON, cellDataSize, isPlace, kindRecords, withChanges } from '@/document/cellData.js';
import { cellKindFor, fieldValues } from '@/plugins/solvers.js';

const sameRecord = (a, b) => !!a && !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((id) => a[id] === b[id]);

export const cellDataActions = {
  // A kind's records set, changed or (null) removed: changes is { 'col,row': values | null }, each values held to the
  // kind's fields (fieldValues). One undo step: true; false with no such kind registered, in a room, a key that isn't a
  // place as placeKey writes it (nothing written), or when nothing changes; 'full' past MOST_CELL_DATA_JSON, with nothing written. Not settingsOnly: a record sits on a cell, so it
  // holds the grid as a drawn cell does (resizesCanvas).
  putCellData(ref, changes) {
    const kind = cellKindFor(ref);
    if (!kind || this._sharing || !Object.keys(changes).every(isPlace)) return false;
    const kindId = ref.slice(ref.lastIndexOf('/') + 1), before = this.cellData, had = kindRecords(before, kind.pluginId, kindId);
    const made = {};
    for (const [key, values] of Object.entries(changes)) {
      const record = values === null ? null : Object.freeze(fieldValues(kind.def, values));
      if (record === null ? key in had : !sameRecord(record, had[key])) made[key] = record;
    }
    const after = withChanges(before, kind.pluginId, kindId, made);
    if (after === before) return false;
    const bytes = cellDataSize(after);
    if (bytes > MOST_CELL_DATA_JSON) return 'full';
    this.commitPending();
    this.cellData = after;
    this.pushEdit({ cellDataOp: true, bytes, undo: () => { this.cellData = before; }, redo: () => { this.cellData = after; } });
    return true;
  },
};
