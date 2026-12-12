// The drawing's cell data (src/document/cellData.js), the records plugins keep on grid cells, as undo steps. The map is
// replaced on every change, never changed in place, so a record nothing touched stays the same object. Nothing that
// edits the art moves or drops a record: only a crop does (rendering.js cropTo). In a room nobody does these: the room
// never gets the host's records, and no plugin's script runs there; it's in HOST_ONLY_ACTIONS too.
import { cellDataSize, cleanRecord, isPlace, kindIdOf, kindRecords, withChanges } from '@/document/cellData.js';
import { cellKindFor, recordValues } from '@/plugins/solvers.js';

const sameRecord = (a, b) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);

export const cellDataActions = {
  // A kind's records set, changed or (null) removed: changes is { 'col,row': values | null }, each values a whole
  // record, its declared fields held to the kind's (recordValues) and its other values kept. One undo step: true; false
  // with no such kind registered, in a room, a key that isn't a place as placeKey writes it or values that aren't a
  // record (cleanRecord; nothing written), or when nothing changes. Not settingsOnly: a record sits on a cell, so it
  // holds the grid as a drawn cell does (resizesCanvas).
  putCellData(ref, changes) {
    const kind = cellKindFor(ref);
    if (!kind || this._sharing) return false;
    const records = {};
    for (const [key, values] of Object.entries(changes)) {
      const record = values === null ? null : cleanRecord(values);
      if (!isPlace(key) || record === undefined) return false;
      records[key] = record;
    }
    const kindId = kindIdOf(ref), before = this.cellData, had = kindRecords(before, kind.pluginId, kindId);
    const made = {};
    for (const [key, values] of Object.entries(records)) {
      const record = values && Object.freeze(recordValues(kind.def, values));
      if (record === null ? key in had : !sameRecord(record, had[key])) made[key] = record;
    }
    const after = withChanges(before, kind.pluginId, kindId, made);
    if (after === before) return false;
    this.commitPending();
    this.cellData = after;
    this.pushEdit({ cellDataOp: true, bytes: cellDataSize(after), undo: () => { this.cellData = before; }, redo: () => { this.cellData = after; } });
    return true;
  },
};
