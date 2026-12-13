// The Transforms, Adjustments and Image Filters sliders (and the plugin filters' values) as undo steps: a drag, a run of
// key nudges, a color pick, RESET and RESET ALL are one step each, and so is iCE colors (setIceColors). Owns _sliderBefore (the values before a move)
// and _lastSlider (the step a nudge can extend), and for "No visible change · Why?" _sliderShot (the cells as the move
// began) and _sliderCheck (a committed move's comparison, waiting for its render: shared.js checkSlider).
import { nextTick, markRaw } from 'vue';
import { SLIDER_KEYS, NUDGE_MS, checkSlider, putSettings } from '@/store/project/shared.js';
import { RESET_GROUPS, groupDefaults, sameSetting } from '@/store/settings.js';
import { lessMotion } from '@/lib/blink.js';
import { toast } from '@/composables/useToast.js';
import { t } from '@/i18n';

export const sliderActions = {
  // iCE colors (the SAUCE tab's box), one undo step: it changes how the whole drawing shows and exports, so it goes back
  // as a slider does. Turned off where the system asks for reduced motion, a toast says nothing will blink. With no drawing yet it's the next one's, with nothing to undo. In a room only the host does it.
  setIceColors(on) {
    if (this.sauceIceColors === on) return;
    this.sauceIceColors = on;
    if (!on && lessMotion()) toast(t('sauce.iceStill')); // the ANSI view won't blink them, so it says so
    if (!this.image) return;
    this.commitPending();
    this.pushEdit({ settingsOnly: true, undo: () => { this.sauceIceColors = !on; }, redo: () => { this.sauceIceColors = on; } });
  },

  // RESET ALL and a group's RESET: one undo step each.
  resetSliders() {
    this._sliderBefore ??= this.sliderValues();
    RESET_GROUPS.forEach(group => putSettings(this, groupDefaults(group)));
    this.commitSliders();
  },

  resetGroup(group) {
    this._sliderBefore ??= this.sliderValues();
    putSettings(this, groupDefaults(group));
    this.commitSliders();
  },

  sliderValues() {
    return Object.fromEntries(SLIDER_KEYS.map(key => [key, this[key]]));
  },

  // A slider moving (a drag, a nudge, a color being picked): the values from before it are noted
  // once, and commitSliders makes the move one undo step when it ends. As it begins, the last finding goes, and the cells
  // showing are kept (replaced, never changed in place, so a reference is enough) for its own; with a render still on its
  // way, a nudge run's are those from before the run, and another slider's move has none.
  setSlider(key, value) {
    if (!this._sliderBefore) {
      const check = this._sliderCheck;
      const base = this._renderedRecords === this.baseRecords ? this.renderedCells : null; // a pin since: not comparable
      this._sliderShot = !this._renderQueued && !this._rendering ? markRaw({ shown: this.cells, base }) : check?.key === key ? check.shot : null;
      this._sliderCheck = this.sliderFinding = null;
    }
    this._sliderBefore ??= this.sliderValues();
    this[key] = value;
  },

  // The move ended: one undo step from the noted values to these, none if nothing changed. A key
  // nudge on the same slider a moment after the last nudge, with nothing else recorded between,
  // extends that step (a drag is always a step of its own).
  commitSliders(key = null, { nudge = false } = {}) {
    const before = this._sliderBefore, shot = this._sliderShot;
    this._sliderBefore = this._sliderShot = null;
    if (!before) return;
    const after = this.sliderValues(), last = this._lastSlider;
    if (nudge && last?.key === key && last.version === this.history.version && Date.now() - last.at < NUDGE_MS) {
      last.at = Date.now();
      last.entry.after = after;
      return void findLater(this, key, shot);
    }
    if (SLIDER_KEYS.every(k => before[k] === after[k] || (typeof before[k] === 'object' && sameSetting(before[k], after[k])))) return; // filterOptions by its JSON
    this.commitPending();
    const entry = { settingsOnly: true, after, undo: () => putSettings(this, before), redo: () => putSettings(this, entry.after) }; // settingsOnly: kept when the grid changes (rendering.js dropEdits)
    this.pushEdit(entry);
    this._lastSlider = nudge ? { key, entry, version: this.history.version, at: Date.now() } : null;
    findLater(this, key, shot);
  },
};

// A slider's own move (not RESET, nor a plugin filter's values) compared once its render is done: after the watchers
// that queue that render have run (nextTick), then as renders end (rendering.js), so a huge drawing's cells are passed
// over once a move, never as it moves.
function findLater(project, key, shot) {
  if (!shot || !SLIDER_KEYS.includes(key)) return;
  project._sliderCheck = markRaw({ key, shot, version: project.historyVersion });
  nextTick(() => checkSlider(project));
}
