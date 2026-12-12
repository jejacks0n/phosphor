// The drawing's kept codes (src/lib/codes.js) as undo steps: which board's codes it has (setCodeKind), and a record set,
// changed, removed (setCode) or moved onto another place (moveCode). The map is replaced on every change, never changed
// in place. In a room only the host does these.
import { charRowsOf } from '@/lib/Cells.js';
import { goodCodeText } from '@/lib/codeCheck.js';
import { MOST_CODES_JSON, codesSize, movedCode, placeKey, withCode } from '@/lib/codes.js';
import { typedCodeOk } from '@/plugins/formats.js';
import { usePluginStore } from '@/store/PluginStore.js';

// Whether a record may be at a place: on the grid, or at the end of the screen (column 0 of the line past the last)
// where one is already, so it can be edited and never made.
function codePlace(project, col, row) {
  const lines = charRowsOf(project.rows);
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col >= project.cols || row < 0) return false;
  return row < lines || (row === lines && col === 0 && !!project.codes[placeKey(col, row)]);
}

// The map replaced, one undo step.
function putCodes(project, next) {
  const before = project.codes;
  project.commitPending();
  project.codes = next;
  project.pushEdit({ settingsOnly: true, undo: () => { project.codes = before; }, redo: () => { project.codes = next; } });
}

export const codeActions = {
  // The drawing's code kind, '' or 'synchronet', one undo step. With no drawing yet it's the next one's, with nothing to undo.
  setCodeKind(kind) {
    if (this.codeKind === kind || (kind !== '' && kind !== 'synchronet')) return;
    const before = this.codeKind;
    this.codeKind = kind;
    if (!this.image) return;
    this.commitPending();
    this.pushEdit({ settingsOnly: true, undo: () => { this.codeKind = before; }, redo: () => { this.codeKind = kind; } });
  },

  // A place's record set, changed, or with '' removed, as a person types it: true, or why not ('place', 'refused',
  // 'full', or 'noFormat' when no format on offer keeps codes like it). A text that changes the record is asked of the
  // format its codes start (typedCodeOk), and one it doesn't keep is refused.
  setCode(col, row, text) {
    if (!codePlace(this, col, row)) return 'place';
    if (text !== '' && !goodCodeText(text)) return 'refused';
    const next = withCode(this.codes, col, row, text);
    if (next === this.codes) return true;
    if (text !== '') {
      const typed = typedCodeOk(text, usePluginStore());
      if (typed !== 'ok') return typed === 'noFormat' ? 'noFormat' : 'refused';
    }
    if (codesSize(next) > MOST_CODES_JSON) return 'full';
    putCodes(this, next);
    return true;
  },

  // A record moved to another place, after the one already there: false, with nothing changed, when there's none to
  // move, the place is off the grid, or the two together aren't a good text.
  moveCode(from, to) {
    if (!codePlace(this, to.col, to.row)) return false;
    const next = movedCode(this.codes, from, to);
    if (next === this.codes) return false;
    if (!goodCodeText(next[placeKey(to.col, to.row)].text) || codesSize(next) > MOST_CODES_JSON) return false;
    putCodes(this, next);
    return true;
  },
};
