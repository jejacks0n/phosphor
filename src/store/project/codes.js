// The drawing's codes (src/lib/codes.js) as undo steps: which kinds are on (setCodeKinds, keepKindOn), and a kept
// record set, changed, removed (setCode) or moved onto another place (moveCode). The map is replaced on every change,
// never changed in place. In a room only the host does these.
import { charRowsOf } from '@/lib/Cells.js';
import { goodCodeText } from '@/lib/codeCheck.js';
import { MOST_CODES_JSON, cleanKinds, codesSize, movedCode, placeKey, withCode, withKinds } from '@/lib/codes.js';
import { typedCodeOk } from '@/plugins/formats.js';
import { usePluginStore } from '@/store/PluginStore.js';
import { carry } from '@/store/project/shared.js';

// Whether a record may be at a place: on the grid, or at the end of the screen (column 0 of the line past the last)
// where one is already, so it can be edited and never made.
function codePlace(project, col, row) {
  const lines = charRowsOf(project.rows);
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col >= project.cols || row < 0) return false;
  return row < lines || (row === lines && col === 0 && !!project.codes[placeKey(col, row)]);
}

// The map replaced, and the kinds with it when they change, one undo step.
function putCodes(project, next, kinds = project.codeKinds) {
  const before = project.codes, kindsBefore = project.codeKinds;
  project.commitPending();
  project.codes = next;
  project.codeKinds = kinds;
  project.pushEdit({
    settingsOnly: true,
    undo: () => { project.codes = before; if (kinds !== kindsBefore) project.codeKinds = kindsBefore; },
    redo: () => { project.codes = next; if (kinds !== kindsBefore) project.codeKinds = kinds; },
  });
}

export const codeActions = {
  // The kinds on, their ids a space apart (cleaned: '' for none), one undo step, after the open edit's (which ends as
  // it left them when it carried the kinds: keepKindOn). With no drawing yet they're the next one's, with nothing to undo.
  setCodeKinds(kinds) {
    const next = cleanKinds(kinds);
    if (this.codeKinds === next) return;
    if (this.image) this.commitPending();
    const before = this.codeKinds;
    this.codeKinds = next;
    if (!this.image) return;
    this.pushEdit({ settingsOnly: true, undo: () => { this.codeKinds = before; }, redo: () => { this.codeKinds = next; } });
  },

  // A kind turned on, if it isn't. With an edit open it's part of that edit, its undo takes it back (shared.js: carry);
  // with none, or inside an art layer (whose step keeps no settings: commitArt), a step of its own (setCodeKinds).
  keepKindOn(id) {
    const next = withKinds(this.codeKinds, [id], true);
    if (next === this.codeKinds) return;
    if (!this._stroke || this._artInside) return this.setCodeKinds(next);
    carry(this, 'codeKinds');
    this.codeKinds = next;
  },

  // A place's record set, changed, or with '' removed, as a person types it: true, or why not ('place', 'refused',
  // 'full', or 'noFormat' when no format on offer keeps codes like it). A text that changes the record is asked of the
  // format its codes start (typedCodeOk), and one it doesn't keep is refused. A record set turns ctrlA on, in the same
  // undo step, so it's seen; one set to the text it holds turns it on alone.
  setCode(col, row, text) {
    if (!codePlace(this, col, row)) return 'place';
    if (text !== '' && !goodCodeText(text)) return 'refused';
    const next = withCode(this.codes, col, row, text);
    if (next === this.codes) {
      if (text !== '') this.setCodeKinds(withKinds(this.codeKinds, ['ctrlA'], true));
      return true;
    }
    if (text !== '') {
      const typed = typedCodeOk(text, usePluginStore());
      if (typed !== 'ok') return typed === 'noFormat' ? 'noFormat' : 'refused';
    }
    if (codesSize(next) > MOST_CODES_JSON) return 'full';
    putCodes(this, next, text === '' ? this.codeKinds : withKinds(this.codeKinds, ['ctrlA'], true));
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
