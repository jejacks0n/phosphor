import { onMounted, onBeforeUnmount, watch } from 'vue';
import { textKeyAction, moveCursor, typedText } from '@/lib/TextKeys';
import { typingYields } from '@/lib/commands';
import { charRowsOf } from '@/lib/Cells';
import { usePaletteStore } from '@/store/PaletteStore';
import { toast } from '@/composables/useToast';
import { cellWidth } from '@/lib/CharWidth';
import { fromText } from '@/lib/BitmapFont.js';
import { isFormField, isTextInput, typesIn } from '@/lib/fields';
import { snapCursor } from '@/document/wideChars';
import { t } from '@/i18n/index.js';
import { refusesHidden, sayColorsKept } from '@/tools';
import { refusedNoCells, sayBaseOnEveryFrame } from '@/store/project/shared.js';

// Type one character at the Text tool's cursor and move right by its width (the keyboard and the
// F-key strip). The cursor never rests on a wide character's trail. char: as a cell holds it (a palette's glyph); typed
// text goes through typeKey, which gives it the byte the drawing's font's set does (BitmapFont.fromText).
export function typeAtCursor(project, workspace, char) {
  const cursor = workspace.textCursor;
  if (!cursor || refusesHidden({ project, workspace })) return;
  sayBaseOnEveryFrame(project);
  const typed = project.typeAt(cursor.col, cursor.row, char, workspace.typingAttrs(), { mode: workspace.typingMode });
  if (typed === false) toast(t('palette.wideLastColToast'));
  if (!typed) return; // false, or nothing at all: refused while paused
  sayColorsKept({ workspace });
  workspace.textCursor = snapCursor(project.cells, project.cols, moveCursor(cursor, cellWidth(char), 0, project.cols, charRowsOf(project.rows)), 1);
}

// Moebius's lines and columns (Alt+arrows, the command list): a line or column of the picked layer in at the Text tool's
// cursor or out, one undo step that ends a run of typing. The cursor stays where it was, off a wide character's trail
// that moved under it. Falsy when refused.
export function lineStep(project, workspace, type, delta) {
  const { col, row } = workspace.textCursor;
  project.commitPending();
  sayBaseOnEveryFrame(project);
  const step = type === 'line'
    ? (delta > 0 ? project.insertLine(row) : project.deleteLine(row))
    : (delta > 0 ? project.insertColumn(col) : project.deleteColumn(col));
  if (step) workspace.textCursor = snapCursor(project.cells, project.cols, workspace.textCursor, 0);
  return step;
}

// Alt+X (the command table's): the cursor's cell flipped as the Flip tool flips one, refused where it refuses (a hidden
// layer, no cells layer), a wide character's trail flipping its lead; one undo step that ends a run of typing.
export function flipAtCursor(project, workspace) {
  project.commitPending();
  if (refusesHidden({ project, workspace }) || refusedNoCells(project)) return;
  sayBaseOnEveryFrame(project);
  const { col, row } = snapCursor(project.cells, project.cols, workspace.textCursor, 0);
  project.flipCell(col, row);
  project.commitEdit();
}

// Text from the keyboard, an input method or a paste, at the cursor: in a Latin-1 font, é at its byte.
const typeKey = (project, workspace, char) => typeAtCursor(project, workspace, project.drawingFont ? fromText(char, project.drawingFont) : char);

// A paste: typed from the cursor (typeLines), one undo step of its own.
export function typeText(project, workspace, text) {
  project.commitPending();
  typeLines(project, workspace, text);
  project.commitPending();
}

// Text as typing, from the Text tool's cursor (an input method, the emoji picker, a paste): a line
// break goes to the next row at the column the text started in, once a row is full the rest of that
// line is dropped, and lines with no row left are dropped too.
function typeLines(project, workspace, text) {
  const start = workspace.textCursor;
  if (!start || refusesHidden({ project, workspace }) || refusedNoCells(project)) return; // said once, not once a character
  let full = false;
  for (const action of typedText(text)) {
    if (action.type === 'newline') {
      const { row } = workspace.textCursor;
      if (row === charRowsOf(project.rows) - 1) break;
      full = false;
      workspace.textCursor = snapCursor(project.cells, project.cols, moveCursor({ col: start.col, row }, 0, 1, project.cols, charRowsOf(project.rows)), 0);
    } else if (!full) {
      const before = workspace.textCursor.col;
      typeKey(project, workspace, action.char);
      full = workspace.textCursor.col - before < cellWidth(action.char);
    }
  }
}

// The Text tool's keyboard, while it's active in the ANSI view with a cursor placed. Keys aimed
// at a field (or anything TextKeys doesn't map) are left alone. Text arrives through textInput, a
// hidden textarea at the cursor that has focus while the tool is in use: an input method's
// compositions, dead keys, the emoji picker and pastes all type into cells from there; the other
// keys (arrows, Backspace, F-keys...) still come through keydown.
// Keys belong elsewhere while focus is in a form field or a dialog (the color picker, the palette layer). Not on a
// button: with the cursor placed, Space and Enter there type, as everything else does (Tab only moved past it).
const inDialog = (el) => !!el.closest?.('dialog, [role="dialog"]');
const editableFocus = () => {
  const el = document.activeElement;
  return isFormField(el) || (!!el && !isTextInput(el) && inDialog(el));
};
// Edit Mode's typing: the Text tool with its cursor placed, in the ANSI view.
export const typingNow = (workspace) => workspace.editorTab === 'output' && workspace.activeTool === 'text' && !!workspace.textCursor;
// Whether the Text tool's keydown takes Edit Mode's keys now (its onKeyDown asks the same), so a command that must not
// let a key through (Alt+←, the browser's Back) can take it when typing won't.
export const typingTakesKeys = (workspace) => typingNow(workspace) && !workspace.paletteLayerOpen && !editableFocus();

// The Text tool's cursor moved dc columns and dr rows (the arrow keys, the typing pad's arrows), off a wide character's
// trail. Moving the cursor ends a run of typing (Backspace's move is part of it).
export function moveTextCursor(project, workspace, dc, dr, { typing = false } = {}) {
  if (!workspace.textCursor) return;
  if (!typing) project.commitPending();
  workspace.textCursor = snapCursor(project.cells, project.cols, moveCursor(workspace.textCursor, dc, dr, project.cols, charRowsOf(project.rows)), dc);
}

// A touch screen's own keyboard, opened by the typing pad's Keyboard button (TypingPad) or a tap on the art with the Text tool
// (AnsiEditor). A phone opens it only for a field focused in the tap itself, so the textarea is focused here, not later
// by useTextTool's watch; blurred first, since a field that already has the focus doesn't read its inputmode again.
// Off, inputmode none (AnsiEditor) keeps it shut while the textarea has the focus, for a keyboard that's plugged in.
export function openKeyboard(workspace) {
  const el = document.querySelector('[data-text-input]');
  if (!el || (workspace.softKeyboard && document.activeElement === el)) return;
  el.blur();
  workspace.softKeyboard = true;
  el.inputMode = 'text';
  el.focus({ preventScroll: true });
}

// The typing pad's Keyboard button: open, or shut. No cursor (Escape put it away): Edit Mode's. The palette layer, which has the
// keys while it's open, closes.
export function toggleKeyboard(workspace) {
  if (workspace.softKeyboard) {
    workspace.softKeyboard = false;
    return document.querySelector('[data-text-input]')?.blur();
  }
  if (!workspace.textCursor) workspace.setActiveTool('text');
  workspace.paletteLayerOpen = false;
  openKeyboard(workspace);
}

export function useTextTool(project, workspace, textInput) {
  const palettes = usePaletteStore();

  const move = (dc, dr, options) => moveTextCursor(project, workspace, dc, dr, options);

  const apply = (action) => {
    const { col, row } = workspace.textCursor ?? {};
    const mode = workspace.typingMode;
    switch (action.type) {
      case 'char': typeKey(project, workspace, action.char); break;
      case 'move': move(action.dc, action.dr); break;
      case 'home': move(-col, 0); break;
      case 'end': move(project.cols, 0); break;
      case 'newline': move(-col, 1); break;
      case 'backspace':
        if (refusesHidden({ project, workspace })) break;
        move(-(project.backspaceAt(col, row, workspace.typingAttrs(), { mode }) ?? 0), 0, { typing: true }); // nothing, while paused
        break;
      case 'delete': if (!refusesHidden({ project, workspace })) project.deleteAt(col, row, { mode }); break;
      case 'toggleInsert': workspace.cycleTypingMode(); break;
      case 'line': case 'column': lineStep(project, workspace, action.type, action.delta); break;
      case 'slot': {
        const glyph = palettes.active.glyphs[action.index];
        if (!glyph) break;
        workspace.activeChar = glyph;
        typeAtCursor(project, workspace, glyph);
        break;
      }
      case 'grab': {
        // Ctrl+Shift+F-key: the character under the cursor (what's showing there) goes onto that slot.
        const char = project.underlyingAt(col, row).char;
        if (!char) break;
        const { forked } = palettes.setSlot(palettes.active.id, action.index, char);
        palettes.flash(action.index);
        if (forked) toast(t('palette.forkedToast', { name: forked }));
        break;
      }
    }
  };

  // A key another handler took is done, even if it chose this tool: T or K after the Select tool
  // comes back to the cursor without typing the letter.
  const onKeyDown = (event) => {
    if (event.defaultPrevented) return;
    if (workspace.editorTab !== 'output' || workspace.activeTool !== 'text' || workspace.paletteLayerOpen) return;
    // Escape in a field (a size, the Characters set, a menu reached with Tab), once the field has done its own (put its
    // value back): typing has the keyboard again, the cursor where it was. A dialog's fields are the dialog's.
    if (event.key === 'Escape' && inUse() && isFormField(document.activeElement) && !inDialog(document.activeElement)) {
      event.preventDefault();
      return textInput?.value?.focus({ preventScroll: true });
    }
    const action = textKeyAction(event, { editable: editableFocus(), yields: (e) => typingYields(e) });
    if (!action) return;
    // Without a cursor only slot choices apply (a slot still sets the character to draw with).
    if (!workspace.textCursor && action.type !== 'slot') return;
    if (action.type === 'char' && isTextInput(document.activeElement)) return; // the textarea's input event types it
    event.preventDefault();
    apply(action);
  };

  // An input method commits with compositionend (its in-progress input events are skipped: Safari
  // and Firefox follow compositionend with one more, which would type it twice); everything else
  // inserted is typed as it arrives: keys and the emoji picker as typing, anything else (a paste, a
  // drop) as a paste. A paste's text is in the field, not the event.
  const COMPOSING = new Set(['insertCompositionText', 'insertFromComposition']);
  const onInput = (event) => {
    if (event.isComposing || COMPOSING.has(event.inputType)) return;
    const type = event.inputType === 'insertText' ? typeLines : typeText;
    if (event.inputType?.startsWith('insert')) type(project, workspace, event.data ?? event.target.value);
    event.target.value = '';
  };
  // Typing's undo is the document's, not the field's. The browser's undo is one list for the whole page, so a
  // Cmd+Z in another field (the save dialog's name) would otherwise come here once that field has none left,
  // and take the focus out of it.
  // A touch screen's keyboard may send Backspace and Enter as edits of the field, with no key a keydown could read
  // (Android's): they do what the keys do. A key the keydown took never gets here.
  const EDITS = { deleteContentBackward: 'backspace', insertLineBreak: 'newline', insertParagraph: 'newline' };
  const onBeforeInput = (event) => {
    if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') event.preventDefault();
    const type = EDITS[event.inputType];
    if (!type || event.isComposing || !inUse()) return;
    event.preventDefault();
    apply({ type });
  };
  const onCompositionEnd = (event) => {
    if (event.data) typeLines(project, workspace, event.data);
    event.target.value = '';
  };

  // The textarea has focus while the tool is in use (after the click that placed the cursor has
  // focused whatever it focuses, and after the color box, the shortcuts list, the command list, the save
  // dialog or Versions closes), and never takes it from a real field, nor from a row of a list walked by the
  // arrows (data-walk: LAYERS') reached by the keys, whose walk onto a cells layer brings typing back while the arrows go
  // on walking. A row clicked is any button clicked: typing has the keys again.
  const inUse = () => typingNow(workspace) && !workspace.paletteLayerOpen;
  watch(() => [inUse(), workspace.textCursor, workspace.colorBox, workspace.shortcutsOpen, workspace.commandListOpen, workspace.saveDialog, workspace.versionsOpen], () => setTimeout(() => {
    const el = textInput?.value;
    if (!el) return;
    if (!inUse()) {
      workspace.softKeyboard = false; // another tool or tab, the palette layer: the keyboard shuts
      if (document.activeElement === el) el.blur();
    } else if (document.activeElement !== el && !editableFocus() && (byPointer || document.activeElement?.dataset?.walk === undefined)) {
      el.focus({ preventScroll: true });
    }
  }));

  // A click elsewhere (a toolbar button, the F-key strip) takes focus too; the textarea takes it
  // back, so an input method keeps typing into cells. Only after a pointer: Tab and other keyboard
  // moves keep their focus.
  let pointerDown = false;
  let byPointer = false; // the last press was a pointer's, not a key's (onChange)
  const onPointerDown = () => { pointerDown = byPointer = true; };
  const onPointerUp = () => setTimeout(() => { pointerDown = false; });
  // A touch screen's keyboard goes with the focus given up for good: to a field or a dialog, or with no press at all
  // (the keyboard's own Done, Tab). A press on a button only borrows it (Android's buttons take the focus).
  const onFocusOut = () => {
    if (!pointerDown) return void (workspace.softKeyboard = false);
    setTimeout(() => {
      const el = textInput?.value;
      if (!el || document.activeElement === el) return;
      if (inUse() && !editableFocus()) el.focus({ preventScroll: true });
      else workspace.softKeyboard = false;
    });
  };

  // A setting that doesn't type (a menu, a checkbox), changed with the pointer, hands the keyboard back as a pressed
  // button does: left there, letters would go to the Font menu while the cursor blinks. One changed with the keyboard
  // (Tab to it, the arrows) keeps it until Escape; so does a field that types, and a slider, clicked to be nudged by its
  // arrows. (Not :focus-visible, which a menu matches after a click too.)
  const onAnyKey = () => { byPointer = false; };
  const onChange = ({ target }) => {
    if (!byPointer || !inUse() || !isFormField(target) || typesIn(target) || target.type === 'range' || inDialog(target)) return;
    textInput?.value?.focus({ preventScroll: true });
  };

  onMounted(() => {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keydown', onAnyKey, true);
    document.addEventListener('change', onChange, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointerup', onPointerUp, true);
    textInput?.value?.addEventListener('beforeinput', onBeforeInput);
    textInput?.value?.addEventListener('input', onInput);
    textInput?.value?.addEventListener('compositionend', onCompositionEnd);
    textInput?.value?.addEventListener('focusout', onFocusOut);
  });
  onBeforeUnmount(() => {
    workspace.softKeyboard = false; // PIXEL, SAUCE, SOCIAL: the textarea goes, and the keyboard with it
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keydown', onAnyKey, true);
    document.removeEventListener('change', onChange, true);
    window.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('pointerup', onPointerUp, true);
    textInput?.value?.removeEventListener('beforeinput', onBeforeInput);
    textInput?.value?.removeEventListener('input', onInput);
    textInput?.value?.removeEventListener('compositionend', onCompositionEnd);
    textInput?.value?.removeEventListener('focusout', onFocusOut);
  });
}
