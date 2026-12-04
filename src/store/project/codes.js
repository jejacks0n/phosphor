// The drawing's codes (src/lib/codes.js) as undo steps: which kinds are on (setCodeKinds, keepKindOn), and a kept
// record set, changed, removed, with the placeholders (setCodeAndValues, setCode), or moved onto another place
// (moveCode), its row moving when its width changes (shared.js: relay). The map is replaced on every change, never
// changed in place. In a room only the host does these.
import { charRowsOf } from '@/lib/Cells.js';
import { goodCodeText } from '@/lib/codeCheck.js';
import { cleanCodeValues, recordParts } from '@/lib/codeLayout.js';
import { MOST_CODES_JSON, cleanKinds, codesSize, movedCode, placeKey, withCode, withKinds } from '@/lib/codes.js';
import { typedCodeOk } from '@/plugins/formats.js';
import { usePluginStore } from '@/store/PluginStore.js';
import { carry, movesCells, refusal, relaid, relay } from '@/store/project/shared.js';

// Whether a record may be at a place: on the grid, or at the end of the screen (column 0 of the line past the last)
// where one is already, so it can be edited and never made.
function codePlace(project, col, row) {
  const lines = charRowsOf(project.rows);
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col >= project.cols || row < 0) return false;
  return row < lines || (row === lines && col === 0 && !!project.codes[placeKey(col, row)]);
}

// The placeholders with the given ones set ('' removes one), cleaned; the same object when that changes nothing, and
// null when one given isn't a placeholder a drawing can hold (cleanCodeValues).
function withValues(values, given) {
  const next = { ...values };
  for (const [name, text] of Object.entries(given)) {
    if (text === '') delete next[name];
    else next[name] = text;
  }
  const clean = cleanCodeValues(next);
  if (Object.entries(given).some(([name, text]) => text !== '' && clean[name] !== text)) return null;
  return JSON.stringify(clean) === JSON.stringify(values) ? values : clean;
}

// The codes, the placeholders and the kinds changed as one undo step: when no art moves, a settings step of their own,
// as before rows moved (inside an art layer too, whose step keeps no settings: commitArt); else an edit that moves it
// (relay), and refused, with nothing changed, when it can't. True, or why not.
function relayed(project, codes, values, kinds) {
  const plan = relaid(project, codes, values);
  if (!plan.rows.some(movesCells)) {
    const refused = refusal(project, plan.rows); // a record pushed past the edge
    if (refused) return refused;
    const before = { codes: project.codes, codeValues: project.codeValues, codeKinds: project.codeKinds };
    const after = { codes: plan.codes, codeValues: values, codeKinds: kinds }, keys = Object.keys(after).filter((key) => before[key] !== after[key]);
    if (!keys.length) return true;
    const put = (side) => { for (const key of keys) project[key] = side[key]; };
    project.commitPending();
    put(after);
    project.pushEdit({ settingsOnly: true, undo: () => put(before), redo: () => put(after) });
    return true;
  }
  project.commitPending();
  project.ensureLayer();
  project.beginEdit();
  const done = relay(project, codes, values);
  if (done !== true) {
    project.cancelEdit();
    return done;
  }
  if (kinds !== project.codeKinds) {
    carry(project, 'codeKinds');
    project.codeKinds = kinds;
  }
  project.commitEdit();
  return true;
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

  // A place's record set, changed, or with '' removed, as a person types it, and the placeholders given set ({ name:
  // text }, '' removing one), one undo step: true, or why not ('place', 'refused', 'full', 'noFormat' when no format on
  // offer keeps codes like it, or relay's 'frames', 'art' or 'noRoom', with nothing changed, and the line relay refused
  // it on in _refusedRow, else null). A text that changes the record is asked of the format its Ctrl-A codes start
  // (typedCodeOk), and one it doesn't keep is refused. A record set turns on the kinds its codes are (at for an @-code,
  // ctrlA for a Ctrl-A one) in the same step, so it's seen; one set to the text it holds turns them on alone.
  setCodeAndValues(col, row, text, values) {
    this._refusedRow = null;
    if (!codePlace(this, col, row)) return 'place';
    if (text !== '' && !goodCodeText(text)) return 'refused';
    const next = withCode(this.codes, col, row, text), nextValues = withValues(this.codeValues, values);
    if (!nextValues) return 'refused';
    if (codesSize(next) > MOST_CODES_JSON) return 'full'; // before a format is asked, so no plugin is offered for it
    if (next !== this.codes && text !== '') {
      const typed = typedCodeOk(text, usePluginStore());
      if (typed !== 'ok') return typed === 'noFormat' ? 'noFormat' : 'refused';
    }
    const kinds = withKinds(this.codeKinds, [...new Set((recordParts(text) ?? []).map(({ kind }) => kind))], true);
    return relayed(this, next, nextValues, kinds);
  },

  setCode(col, row, text) {
    return this.setCodeAndValues(col, row, text, {});
  },

  // A record moved to another place, after the one already there, its old row closing and its new one opening as it
  // takes its cells (relay): true, or with nothing changed false when there's none to move, the place is off the grid
  // or the two together aren't a good text, or relay's 'frames', 'art' or 'noRoom' (the line it's refused on in
  // _refusedRow, else null).
  moveCode(from, to) {
    this._refusedRow = null;
    if (!codePlace(this, to.col, to.row)) return false;
    const next = movedCode(this.codes, from, to);
    if (next === this.codes) return false;
    if (!goodCodeText(next[placeKey(to.col, to.row)].text) || codesSize(next) > MOST_CODES_JSON) return false;
    return relayed(this, next, this.codeValues, this.codeKinds);
  },
};
