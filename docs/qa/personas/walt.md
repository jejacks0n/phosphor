# Walt: restores old ANSI files

## Who

Walt keeps an archive of scene packs and restores damaged or unfinished art: a wrong cell here, a missing SAUCE field
there, a file cut off mid-line. He knows the formats inside out (CP437, SAUCE, iCE colors, XBin, the long scrolling
member lists) and he's careful: he compares files byte for byte. He's used Phosphor a few times and trusts it only as
far as it's shown him it keeps files exact.

## Why they're here

He opens old and very long files, fixes a few cells, fills in SAUCE, and saves them back. Done is a file that differs
from what he opened only where he changed it, opened again by Phosphor and played in a terminal with no surprises, and
never a lost hour of work, whatever the browser does.

## What they bring

- The generated `long` file (the README's Files): 300 columns by 1,600 lines, 480,000 cells, about 10.6 MB, every
  color of the 256, SAUCE titled "QA Long". The same maker (`files.makeLongAns({ cols, lines })`) makes the over-limit
  files he tries: 300 by 1,700 (510,000 cells) and 301 by 100.
- The generated `blink` file: 20 by 4, SAUCE titled "QA Blink" with flags 2 (iCE colors left off) and no `ESC[?33h`,
  its bright backgrounds written as blink (SGR 5), as legacy art used it on purpose.
- The real packs in `input/qa/packs/` when they're there (`input/qa/README.txt` lists them): the biggest .ans
  (`blocktronics_blocktober/ungenannt_oceanvs.ans`, 137 KB), the longest (`acid-50a/RA-FIFTY.ANS`, about 1,675
  lines), the member list (`blocktronics_blocktober/__BLOCKTRONICS_BLOCKTOBER_MEMBERLIST_AND_STATS.ans`, about 240
  lines), .asc files from `acid-50a`, .txt from
  `impure88`, the XBins (`acid-55a/ACID-55.XB`, and those beside the other packs), and the formats he'd try even though Phosphor may not open them: `.sue`
  (`acid-55a/WE-WILL.SUE`), `.tnd` (`blocktronics_blocktober/_Pumpkin_by_TCF.tnd`), `.nfo` and `.diz`. When the folder
  is missing, those steps are skipped with a note. A BinaryText (`.bin`) is `tests/fixtures/ansi/binarytext.bin`, with
  any `.bin` from the packs.
- To drop a file: a headless browser can't drag from the desktop, so send the drop to the start screen or the
  canvas with the file in it, as `dropOn` in `tests/e2e/support.js` does (a DataTransfer holding the file).
- Habits: saves often, reloads to check things stuck, keeps two tabs open, uses Back and Forward, leaves the app
  open for hours.
- A desktop with a big screen, a mouse with a wheel.

## What they lean on

- Opening ANSI files with Edit artwork, Draw on top and Open as an image, the limits
  ([Opening ANSI and text files](../../layers.md#opening-ansi-and-text-files)).
- Edit Mode for one-cell fixes, the Eyedropper, scrolling and zoom.
- SAUCE, Export .ans, Save project ([Saving](../../characters.md#saving-utf8ans-and-ans)).
- Autosave, Versions, the start screen's "Pick up where you left off", the address with Back and Forward
  ([Saving](../../characters.md#saving-utf8ans-and-ans), [the address](../../README.md)).

## What makes them give up

- A round trip that changes a cell he didn't touch, or a SAUCE field cut short without warning.
- Work lost to a reload or a crash after he gave it time to save.
- A file that opens wrong, or doesn't open and says nothing.
- Waiting several seconds for every fix on a long file.

## Sizes

- 300 columns by 1,600 lines: 480,000 cells (the limits are 300 columns, 5,000 lines and 500,000 cells; at 300 columns
  1,666 lines). The .ans is about 10.6 MB; a .pho of it a few MB.
- Real files: 80 columns, up to about 1,675 lines (`RA-FIFTY.ANS`), up to 137 KB.
- SAUCE at its widths: Title 35, Author 20, Group 20 characters, comments up to 255 lines of 64.
- One or two layers. A session of an hour or more, with `qa.memory` at its start and end.

## Traits

All apply. He has no account and no partner. On a phone or tablet the long file is mostly scrolled by touch.

## Goals
- A file I fix and save differs from the one I opened only where I changed it: in the .ans export, when Phosphor reopens it or the project, and in a terminal.
- No SAUCE field is cut short without a warning, and SAUCE comes back the same after a round trip.
- A fix I gave time to save survives a reload.
- A fix on the long file shows as soon as I type it.
  Counted: ms on fix-cell, target 100, lower is better.

## Script

Each `##` heading after this one, up to Known, is a section of the script. Steps are numbered through the whole
script. Every section ends with Free time.

## The long file

### 1. Open the long file
- Does: takes `qa.memory`; writes the files; on the start screen chooses `long.ans` and picks Edit artwork, timing it from
  the choice to the art showing.
- Expects: 300 columns by 1,600 lines on Layer 1 over a black base, VGA (its colors are 256-color codes), SAUCE
  titled "QA Long"; nothing to undo; the view starts at the top-left, on line 1. Opening takes under the `file` budget;
  over it is a `performance` finding. While the file is read, and again while it opens, a note at the bottom says
  "Opening long.ans…" with a line moving under it, then goes.
- Probes: `back-out`: choose it and press Cancel at the question; `free`: drop it on the start screen instead, anywhere inside its dashed line.
- Rated: yes, wants Cmd+O, then Enter for Edit artwork

### 2. Scroll to the bottom and back
- Does: scrolls the ANSI view down to line 1,600 with the wheel (or a touch drag), then back to the top; then pans
  sideways to column 300 with Space held and a drag.
- Expects: the view keeps up with no long pauses: `qa.frames` keeps frames in the `frame` budget, with few over
  `longFrame`; the last line and column are reachable and drawn; Page Down, End and Home scroll it without a click
  first, after a click on a tab (PIXEL, then ANSI) too, and the shortcut list (?) names them under View.
- Probes: `speed`: scroll as fast as the wheel goes for three seconds; `interrupt`: switch to PIXEL and back mid-scroll
  and check where the view is.
- Rated: yes, wants Page Down and Home and End (or Cmd+arrows) to scroll the view, without clicking it first

### 3. See the whole file
- Does: zooms out with Cmd+minus, Ctrl+wheel (a pinch) or the Zoom tool (Z), then goes back to 100% with Cmd+0 and
  with the zoom in the status bar.
- Expects: the view zooms down to 25%; Cmd+minus halves the zoom about the middle of the view and Cmd+0 goes back to
  100%; with the Zoom tool, Alt-click (Option-click) zooms out a step around the point (100% to 50% to 25%), a click in
  a step, and the status bar's hint says so; the status bar shows the zoom away from 100% and pressing it goes back; zooming stays smooth at this size.
- Probes: `extremes`: zoom to 800% and to 25%; `speed`: zoom in and out quickly with `qa.frames`.
- Rated: yes, wants Cmd+minus and Cmd+0 (the app's own zoom keys in the art views, in place of the browser's)

### 4. Fix one cell
- Measured: fix-cell
- Does: goes to a cell near the middle (column 150, line 800) in Edit Mode, types one character over it.
- Expects: the character shows at once, within the `response` budget from the key; the status bar says Col 150 Row
  800, with Char, FG and BG, all of it in sight on the phone (the readout wraps; only its buttons scroll sideways, faded
  at the edge); moving the cursor doesn't change the bar's height; the rest of the file doesn't move.
- Probes: `undo-redo`: undo the fix, redo it, then type another and check redo is off, timing each against `response`;
  `again`: fix a second cell 1,000 lines away; `out-of-order`: with the caret still placed, press Cmd+O (the file
  chooser opens), then start a new project (no caret is left in it).
- Rated: yes, wants T, then a key to go to a cell (getting there by arrows is hundreds of keys)

### 5. Match a color and fix a cell's colors
- Does: with the Eyedropper (I), picks the colors of the cell next to his fix; then sets them on the fixed cell (Edit
  Mode retyping the character, or Set FG and Set BG on a one-cell selection: with Select and nothing selected, a tap on
  the cell selects it, and Set FG and Set BG are first on the row). Then the same from the keys in Edit Mode: the cursor
  on the cell next to the fix, Alt+U (on a Mac, where Option+U starts ü while typing, Cmd+K and `take colors`), the
  cursor back on the fix, retypes; on a cell whose two colors are the wrong way round, Alt+X.
- Expects: the pick sets both colors; the status bar shows each color and where it came from; the recolor is one undo
  step and changes only that cell. Alt+U sets both colors from the cursor's cell and types nothing; Alt+X swaps the
  cursor cell's colors, types no ≈ on a Mac, and one Cmd+Z swaps them back.
- Probes: `out-of-order`: Set FG with no selection (it's there but off, its tip says to select cells first, and the
  row says "Tap or drag to select, or:"); `undo-redo`: undo the recolor, then the one-cell selection.
- Rated: yes, wants T, then Alt+U (on a Mac, Cmd+K for now)

### 6. Save the project
- Does: presses Cmd+S, keeps the offered name, saves; times it.
- Expects: the dialog offers "long-" with the date and time, focus in the name; Enter saves; the download takes under
  the `file` budget, with "Saving long-….pho…" at the bottom if it takes over half a second; afterwards leaving the
  page doesn't ask once the latest edits are written.
- Probes: `again`: save twice and check the second name is new; `back-out`: open the dialog and press Escape, then
  check focus is where his keys work.
- Rated: yes, wants Cmd+S, then Enter

### 7. Export the .ans
- Does: presses Cmd+E (or Export .ans) and Enter in the file name; times it.
- Expects: nothing listed to replace (every character is CP437); Enter exports, as in Save project; it saves under the
  `file` budget; the shortcut list names Cmd+E.
- Probes: `again`: export twice and compare the two files' bytes (the same); `interrupt`: press a tool key while it's
  exporting and check the export still lands whole.
- Rated: yes, wants Cmd+E, then Enter

**Free time:** he'd hide Layer 1 and look at the black base, check the PIXEL tab at this size, select all with Cmd+A and
look at the status bar, and take `qa.memory` again.

## Exact round trips

### 8. The export plays the same in a terminal
- Does: plays the export in the headless terminal (cp437, 300 by 1,600) and compares with the cells on screen.
- Expects: `diffCells` empty after `normalizeHidden`.
- Probes: `extremes`: compare the original `long.ans` with the screen the same way.
- Rated: no (a check, outside the app)

### 9. Phosphor opens its own export unchanged
- Does: notes the cells on screen, starts a New project, opens the exported .ans with Edit artwork, and compares.
- Expects: `diffCells` empty: every character and color where it was, the fixes included; the SAUCE fields the same.
- Probes: `interrupt`: open it in a second tab instead and compare there; `undo-redo`: Cmd+Z after opening does nothing.
- Rated: yes, wants Cmd+O

### 10. The project reopens unchanged
- Does: opens the .pho saved in step 6 and compares its cells with the export's.
- Expects: New project shows the start screen (on a phone, the settings drawer closes); the same cells, the same
  SAUCE, the same size; opening takes under the `file` budget.
- Probes: `again`: open it twice in a row from the start screen's recent list, and check the rows can be told apart:
  each whole name with its extension (`.pho`, `.ans`), the seconds when two share a minute, and Unchanged,
  Changed or Saved; every row is the same two lines, long name or short, so the times line up; the drawing he saved
  in step 6 and then exported is listed under its `.pho` name, not the export's.
- Rated: yes, wants Cmd+O

### 11. Restore on top of the original
- Does: opens `long.ans` again with Draw on top, fixes a cell on Layer 1, exports, and reopens the export.
- Expects: the art is the base with every character pinned; his fix covers it on Layer 1; the export and its reopen
  differ from the original only at the fixed cell (a 256-color file's 16 and 231 come back as 16 and 231, not 0 and 15).
  Reopening the export asks once: an export isn't a save, so its Open choices say they replace his unsaved changes
  (the drawing stays under Pick up where you left off), and choosing one opens it with no second question.
- Probes: `out-of-order`: pick Base and erase a cell (black with a pinned space), then compare again; `undo-redo`: undo
  both fixes.
- Rated: yes, wants Cmd+O, then ↓ and Enter for Draw on top

**Free time:** he'd open the exported .ans as UTF-8 by renaming it .utf8ans (it should read as CP437, saying so), export .utf8ans and
compare it in the terminal, open `ansi/past-the-edge.ans` and judge its second row from the screenshot, and diff the
bytes of the original and the export outside the art.

## SAUCE at its limits

### 12. Fill the Title to the brim
- Does: on SAUCE, types a 40-character title.
- Expects: the field stops at 35, the count beside it reads 35 / 35, and a line under it says only 35 characters fit.
- Probes: `extremes`: paste 40 characters with `é`, `€` and an emoji (the emoji takes one of the 35, and the line
  says only 35 characters fit); `back-out`: type, press Escape, and check the field.
- Rated: yes, wants ← → with a tab focused, then Tab to Title

### 13. Author and Group at 20
- Does: types 25 characters into Author and Group each, with a CP437 accent and a character CP437 lacks.
- Expects: each stops at 20, with 20 / 20 beside it and a line saying only 20 characters fit; on export a character CP437 lacks is written as its stand-in or `?`,
  and the Export dialog lists it first, with what it becomes and the fields it's in.
- Probes: `undo-redo`: Cmd+Z in the field undoes his typing there; then outside it, Cmd+Z, and see what it undoes;
  `interrupt`: reload and check the fields came back; `extremes`: paste text with a tab, BEL and `ESC[31m` into
  Author: the control characters are left out, the line under the field says so, and the export has none.
- Rated: yes, wants Tab between the fields

### 14. Comments as long as SAUCE allows
- Does: pastes a long comment: 300 lines, some longer than 64 characters.
- Expects: the count under Comments says how many of 255 SAUCE lines the comments take and, past 255, from which line
  they won't be in the file; the Export dialog says the same before writing; the export's comments are lines of up to
  64, broken at a space, at most 255; reopening the export shows the comments back as the record holds them.
- Probes: `extremes`: paste 20,000 characters and check the field keeps them all (nothing cut silently); `again`:
  export twice and compare.
- Rated: yes, wants Tab to Comments

### 15. SAUCE survives the round trip
- Does: exports .ans, reopens it in a New project, and reads the SAUCE tab.
- Expects: Title, Author, Group, Date, Comments, Font name and Letter spacing as they were exported (with stand-ins
  for what CP437 lacks); long.ans's date (20261113) and font name (IBM VGA) show and come back unchanged.
- Probes: `interrupt`: save the project instead, reload, reopen it from the start screen, and check SAUCE there too.
- Rated: yes, wants Cmd+E, then Enter

### 16. Blink kept as the file had it
- Does: opens `blink.ans` (flags 2 in its record: iCE colors left off) with Edit artwork; looks at the ANSI view and the
  SAUCE tab; fixes a cell on the steady row (types over a letter of "steady"); exports .ans; then compares the export
  with `blink.ans` byte for byte outside the fixed cell's run. Then adds a layer, brushes bright red across the empty
  row, and exports again. Last, exports GIF.
- Expects: "BLINK" and the star line show on dark red and dark blue, their letters blinking; the steady row doesn't;
  PIXEL shows them bright and steady. SAUCE's iCE colors checkbox is off, and its line says "On: bright backgrounds.
  Off: they blink, as on DOS."; on the Colors page's BG side the bright swatches have a small spark (they blink). The
  export's record has flags 2, as it was; there's no `ESC[?33h`; the blink cells (SGR 5) are byte for byte the same.
  The brushed row shows bright red and never blinks, in the ANSI view and in the second export (no SGR 5 on that row:
  its bright red is a foreground, on `▀` or `█`); Undo after unchecking or checking iCE colors puts the box back.
  The status bar's **iCE** button, beside Smooth, is unlit, and lights when the checkbox is checked (and the other way).
  The Export dialog offers GIF for this still drawing, saying "Two frames, looping: the cells that blink, their letters
  on and off as in the ANSI view."; the file is two frames, "BLINK" there in one and gone in the other.
- Probes: `out-of-order`: switch the color mode to VGA (the checkbox goes off, saying "Only for 16-color drawings.") and
  back to CGA (it's off again, and the letters blink again); `again`: turn iCE colors on, export, and check the record's
  flags are 3 and the file starts with `ESC[?33h`; `interrupt`: save the project, reload, reopen it, and check iCE
  colors is still off; then play the saved .pho whole in the headless terminal (`encoding: 'file'`, 20 by 5), as `cat`
  prints it, and compare with the cells on screen: the same cells as the .utf8ans export's, and nothing of the PNG's
  bytes (docs/pho.md, In a terminal).
- Rated: yes, wants Tab to iCE colors, then Space

**Free time:** he'd check the SAUCE Date, Font name and Letter spacing (type a 9-digit date and a 25-character font
name, pick Amiga Topaz 2+ from the names Font name offers, set 9px and back to what the file had, and compare the
export's record byte for byte), clear every field and
export (an empty SAUCE: an opened file's empty date and font name stay empty), compare
SAUCE in a .utf8ans export with what its Export dialog lists, and check SAUCE's help text.

## Autosave, Versions, Back and Forward

### 17. My fix survives a reload
- Does: fixes a cell, waits a second and a half, and reloads.
- Expects: the fix is back, the document says it has unsaved changes, the file name is kept, the address brings back
  the tab; Undo starts empty (by design, not a finding).
- Probes: `interrupt`: reload a second time right after a fix (the last second may be lost, and that's fine);
  `speed`: make ten fixes quickly, wait, reload, and check all ten.
- Rated: no (a check of autosave)

### 18. A second tab offers my work
- Does: opens the app in a second tab of the same browser and looks at the start screen; then closes it.
- Expects: "Pick up where you left off" lists his work, marked as already open in another tab (dimmed, "In another tab");
  the first tab's work is as it was. Choose a file has focus as the page opens, so Down reaches the rest at once.
  Choose a file and Start with a blank canvas are the list's width, each half of it, their edges on the list's.
- Probes: `out-of-order`: open it in the second tab anyway, fix a cell there, close it, and see what the first tab has;
  `extremes`: narrow the window with both panels open, down to where the phone layout takes over, and check the two
  buttons stay the list's width (one over the other once they can't share a line) and nothing in a row runs under Resume.
- Rated: yes, wants Tab to the entry, then Enter

### 19. Go back to an earlier version
- Does: opens Versions right after opening his file (none yet); fixes a cell and opens it again; then keeps fixing
  cells, a snippet at a time, until more than five minutes of work have passed and Versions lists another snapshot (or
  waits, with an edit every minute); then restores the oldest, "As opened", and opens Versions again.
- Expects: Versions with none yet says "No snapshots saved yet."; after his first fix it lists "As opened" (the file as
  he opened it) and a snapshot with the fix; then snapshots every 5 minutes while he works (the last 20, "As opened"
  among them); restoring "As opened" brings back the file as it opened, and keeps what he had in the list as "Before
  restoring".
- Probes: `back-out`: open Versions and press Escape; `undo-redo`: after restoring, Cmd+Z, and see what it does.
- Rated: yes, wants a key for Versions

### 20. Back and Forward between tabs
- Does: from ANSI goes to PIXEL, then SAUCE; presses the browser's Back twice, Forward once; reloads on SAUCE.
- Expects: the address names each tab; Back and Forward move between them; the reload comes back to SAUCE; Back with a
  dialog open (Export) closes the dialog and the tab stays. Back past the first tab, after a file opened from the start
  screen, is the start screen again, with the file under Pick up where you left off (asked first with unsaved changes:
  Cancel stays on the tab) ([Navigation and URLs](../../README.md#navigation-and-urls)).
- Probes: `again`: Back past the first tab to the start screen and Forward again; `interrupt`: Back while a
  dialog is open, and Back while the unsaved-changes question is up.
- Rated: yes, wants ← → with a tab focused. Back and Forward themselves are the browser's (Cmd+[ and Cmd+], which do
  nothing headless, so use `page.goBack()` and `page.goForward()`); rate the step by the app's own keys, `mouse` if it
  has none.

**Free time:** he'd close the tab and reopen the app, try Versions after a reload, check what autosave keeps of the
long file (time the reload), and press Back from a fresh start screen.

## Real packs and the edges

### 21. Open the biggest real files
- Does: opens `ungenannt_oceanvs.ans` (the biggest) and `RA-FIFTY.ANS` (the longest) with Edit artwork, timing each, and compares each with the terminal
  check and with the app's reopen of its own export.
- Expects: each opens under the `file` budget at its SAUCE width (or 80); the app's export reopens unchanged; where the
  original uses a move right past the last column, the app wraps and a modern terminal doesn't, so note it and judge
  from the screenshot.
- Probes: `again`: open the member list too, then `RA-FIFTY.ANS` with Open as an image and set Blur to 3: it opens
  as a picture (nothing pinned, Choose characters on By shape with the file's own characters), looks like the file
  (though a few shades can turn into solid blocks; its lines, `─`, stay lines, and lines and letters keep the file's
  colors, none darker), and the Blur softens it; `extremes`:
  open them on a phone-sized view.
- Rated: yes, wants Cmd+O

### 22. Open .asc and .txt files
- Does: opens an .asc from `acid-50a` and a .txt from `impure88`. Then a Synchronet Ctrl-A file made in the snippet (a
  red word, a cursor-right, a delay and an @-code), opened as `screen.msg` and again as `screen.asc`, first on a fresh
  Phosphor without the Synchronet plugin, where opening `screen.msg` asks to install it and he takes **Install and
  open**, then `screen.asc` with it on; he checks the colors, the gap, and the note's count of two codes (its delay and
  its @-code) with a Show codes button, and as `screen.asc` one code (its delay) with Review beside Show codes; there he
  presses Review, checks @-codes in Codes in and presses Read. He opens it as an image too and reads that its one code
  was left out, its @-code text in the picture.
- Expects: the .asc and the .txt each open at their widest line, read as UTF-8 when they look like it and CP437
  otherwise; box characters show as they should. A pack file with text shaped like a board's code (a `|` and two
  digits, a `%` and two capitals) opens as it is, with a note that some of its text looks like codes and a Review
  button, which he leaves. Without the plugin, `screen.msg` asks to install Synchronet (naming the file, the plugin's
  description and that it's Phosphor's own; Not now leaves nothing installed) and `screen.asc` opens as plain text, its
  byte 1 a ☺. With it, the Ctrl-A file opens 80 columns wide in CP437 both times, as a board's caller sees it. As
  `screen.msg` its @-code is laid out as a board prints it, taking the room its value takes, the text after it moved
  along; as `screen.asc` it's text, and Review's Codes in lists it under @-codes, unchecked. Checked and Read, the
  file opens again with its @-code laid out as `screen.msg`'s is, with nothing to undo.
- Probes: `out-of-order`: drop one on an open drawing and pick Add to this drawing.
- Rated: yes, wants Cmd+O

### 23. Open an XBin, fix a cell, export it again
- Does: opens the pack's XBins (`acid-55a/ACID-55.XB` and the others) one at a time, and checks the cells, the font
  and the palette against what the file holds. Fixes one cell, exports XBin, and decodes the export, comparing its
  cells, font and palette with the file's (not its bytes: the compression may differ). Opens a 512-character XBin, made
  in the snippet by setting that flag in a file's header.
- Expects: the art, its font and its palette are the file's; the file's palette is CGA when it's exactly the 16 classic
  colors and a Custom list otherwise; an XBin whose header leaves NON_BLINK off opens with iCE colors off (its bright
  backgrounds blinking in the ANSI view) and its export leaves NON_BLINK off too; the export differs from the original only in the fixed cell; the 512-character
  file is refused with a message that says why, and a cut-short one says it's broken (the README's Files).
- Probes: `back-out`: Cancel any question it asks; `again`: export twice and compare the two decodes.
- Rated: yes, wants Cmd+O

### 24. Try the formats it may not open
- Does: drops `.sue`, `.tnd`, `.nfo` and `.diz` files on the start screen one at a time, then chooses one with
  Choose a file. Then the `.bin` files: the BinaryText fixture, a 160-column one with no SAUCE made in the snippet (two
  rows of `█` in yellow on blue, 640 bytes), and a PNG renamed `photo.bin` (one whose size isn't a whole number of 320 bytes, nor one byte more).
- Expects: each either opens, or is refused with a message saying why; nothing at all, or the wrong art, is a finding
  (the README's Files). The fixture opens 8 wide on CGA, `BIN TEXT` in eight colors over a row on bright backgrounds,
  with its SAUCE title "Bin"; the one with no record opens 160 wide, with a message saying it had no SAUCE record and
  was read as BinaryText 160 columns wide; `photo.bin` is refused: "photo.bin isn't a BinaryText file."
- Probes: `back-out`: Cancel any question it asks; `again`: drop the same file twice.
- Rated: yes, wants Cmd+O

### 25. Export a BinaryText and open it again
- Does: opens the BinaryText fixture, fixes one cell, and exports BinaryText (Export, then `.bin`), first trying to
  uncheck Include SAUCE; decodes the export in the snippet and compares its cells and record with the file's. Then
  makes a blank canvas 79 columns wide on CGA, types a line at its right edge, and exports it as BinaryText; then
  switches the Color palette to VGA and looks at BinaryText again.
- Expects: the export's cells are the file's but for the fixed one, with the `→` on byte 26 still `→`; its record is
  BinaryText's (data type 5, file type half the width, iCE colors as the file had it); Include SAUCE is checked and
  can't be unchecked, with a line saying a `.bin` keeps its width only in its record; the 79-column canvas's dialog
  says a blank column is added at the right, and the export opens 80 wide with that column blank; on VGA the Export
  button is off and the dialog says BinaryText holds the 16 CGA colors alone.
- Probes: `again`: export twice and compare the two decodes; `extremes`: type `漢` and `•` in a cell first, and check
  the dialog lists `漢` (becoming `?`) and not `•`.
- Rated: yes, wants Cmd+O

### 25a. Export a Synchronet Ctrl-A file and open it again
- Does: has the Synchronet plugin from step 22, or installs it from the Marketplace (Plugins, then Synchronet, Install).
  Then, on a CGA drawing with a bright background, exports Synchronet Ctrl-A (Export, then Synchronet Ctrl-A) once as
  `.msg`, then again as `.asc` picked from the menu where the extension shows, and opens each again. Then types
  `menu.asc` as the name and looks at the menu, picks `.msg` in it, and switches the Color palette to VGA and looks
  at Synchronet Ctrl-A again.
- Expects: Synchronet Ctrl-A is listed after Phosphor's own still formats, with a PLUGIN chip; both files open as the
  same drawing; the menu offers `.msg` and `.asc`, `.msg` first, the one in use marked, and typing the
  name `menu.asc` picks `.asc` and leaves the file named `menu.asc`; picking `.msg` then takes `.asc` off the name, so
  the file is `menu.msg`; with iCE colors on, the dialog says an older board shows bright backgrounds plain; on VGA the
  Export button is off and the dialog says Synchronet Ctrl-A holds the 16 CGA colors alone.
- Probes: `extremes`: type `♀` in a cell first, and check the dialog lists it for Synchronet Ctrl-A (a board clears
  the screen on its byte) and not for ANS; `scope`: open a Ctrl-A file with a delay in it, export it as Synchronet
  Ctrl-A, open that and count the same codes, then pick ANS and read the dialog's line saying how many codes that format
  leaves out.
- Rated: yes, wants Cmd+O

### 25b. Edit a Synchronet Ctrl-A file's codes and export it again
- Does: opens a Synchronet Ctrl-A file that has codes, clicks Show codes, points at a chip, clicks it, changes its text and presses
  Enter, tries a text that isn't a code, drags a chip to another cell, adds one of each kind with Add a code (Alt+K) on
  a cell he clicks (a Ctrl-A code's character alone, an @-code like `@ALIAS@`, then `%UN`, whose kind is off, and last
  `|07`), hides the codes again, then exports as Synchronet Ctrl-A and opens that.
- Expects: each chip holds its own code's text, and one with no cell of its own stands on a pole at the left edge of
  the cell it comes before, which lights while he points at the chip and, dragged, is the cell it will land on; the art doesn't move when the codes are shown or hidden; a text that
  isn't a code is refused with a line saying what a code looks like; Add a code's box shows the three forms it takes
  (`^AP, @CODE@ or %UN`); the character alone is kept as its `^A` code, and the @-code is kept as a code at the cell
  he clicked, laid out from there, a chip over the cells it takes; clicked, its box has the code and a Placeholder whose
  grayed hint is what shows with none, and an (i) saying it's kept with the project and in exported images, never in a
  file a board reads; `%UN` is typed into the art from its cell and turns Percent codes on with it (Codes
  in shows the row checked), one undo taking both; `|07` is refused with a line saying a color is painted; the dragged
  chip lands where he let it go; the exported file opens with the same Ctrl-A codes and @-codes, and `%UN` as text
  (a `.msg` opens with Synchronet's kinds alone), its note carrying Review beside Show codes.
- Probes: `again`: export twice and compare the two files; `back-out`: press Escape in a chip's text box.
- Rated: yes, wants Cmd+O

### 25c. Read a pipe-colored screen by kind and export it back
- Does: writes `menu.asc` in the snippet as a board's screen in Phosphor's own form: CP437, each row ending CR LF, a
  pipe color before each change (`|04`, `|02`, `|15|16`), a `░` byte, `%UN` on one row, no blank cells on black at a
  row's end and no row as wide as the screen with a code after its last character. Opens it with Edit artwork, reads the
  note, presses Review on it and then Leave as text; presses the status bar's Codes button, checks Pipe colors and
  Percent codes, and presses Read. With Edit Mode, retypes a letter in the middle of a colored word in another of the 16
  colors (yellow), looks at its chip, and undoes. Exports ASCII with the Encoding as the dialog picks it, and compares
  the bytes with his file; exports again with UTF-8 and opens that.
- Expects: the file opens as text (`|04` in the cells) with a note that some of its text looks like codes and a Review
  button; Review opens Codes in, listing Pipe colors and Percent codes first with their counts and samples, and the rest
  saying none; Leave as text changes nothing, and the Codes button, on a drawing with no codes, opens Codes in again.
  Read opens the file again with its colors (the `|04` word red), no `|` left in the cells, and the codes shown: a small
  color chip above each cell a color changes before (below it, on the top row), `%UN` a chip over its own cells, and the
  Codes button lit with a count of 1 (color chips aren't counted). The retyped letter's chip says the codes for its new
  colors, the next letter gets a chip putting the word's colors back, and the undo brings the file's own chips back. The
  Export dialog picks CP437 for ASCII and says the colors are written as pipe colors; the export is his file byte for
  byte. The UTF-8 export, opened again and read the same way with Review, is the same art and chips, `░` kept.
- Probes: `back-out`: press Escape in Codes in and check nothing changed; `undo-redo`: press Cmd+Z after Read (it
  opened the file again, so there's nothing to undo), then uncheck Percent codes in Codes in, Read, and undo it (one
  step brings the chip back); `extremes`: type `|12` in a cell with Edit Mode and check the Export dialog counts one
  place shaped like a pipe color.
- Rated: yes, wants Cmd+K, then `kinds` and Enter

### 25d. Type on a menu's laid-out lines
- Does: writes `menu.msg` in the snippet, a line `P @FileNoun@ scan@POS:20@|` and a line `@CENTER@Main Menu`, and opens
  it. With Edit Mode on the base in Insert mode, types a letter before `scan`, then **Backspace**, then **Alt+→** and
  **Alt+←** there, and again with the cursor after `P`, then **Alt+↑** and **Alt+↓** with the cursor on that
  line; types a letter on `@FileNoun@`'s second cell and presses **Backspace** right after its cells, then types a
  letter at its first cell and undoes it; paints across them with the Brush and shows and hides the codes; puts the
  cursor after `Menu` and types `!s`, then **Backspace** twice; undoes the run.
- Expects: the letter pushes `scan` right but `|` stays at column 20 (the `@POS:`'s padding takes it up), and
  **Backspace** puts it back; the column steps do the same, and after `P` they carry `@FileNoun@`'s chip and the text
  after it right and back, and the line steps move the whole line, its chips with it, down one and back; the letter on
  the code's second cell and the **Backspace** are each refused with a note that it's a code's room, nothing changing,
  and the letter at its first cell goes in before the code, which moves right one with the text after it; the Brush
  recolors the value (`File`, with codes hidden) and it still shows; `!` leaves `Main Menu!` where it was, `s` moves
  the line one left to stay centered, and the cursor stays after the text it typed each time; **Backspace** centers it
  back; undo takes the typing back, the line where it began.
- Probes: `undo-redo`: redo the run and check the line and cursor come back as typed; `scope`: add a frame first and
  check `!s` is typed with the line left where it was and nothing said, and that a letter typed at the start of `P`'s
  line in Insert mode is refused with the note, nothing moving (with frames a code stays where it is, so the shift would
  push `scan`'s `n` into the `@POS:`'s padding); `layers`: add a layer and, with Edit Mode on it in Insert mode, type
  three letters at the start of `P`'s line: `@FileNoun@`'s chip stays where it is, on the base's cells (a chip goes with
  the cells it sits on), and the third letter is refused with the note, as it would push the first into the code's
  cells; undo them, type a letter on the layer under `@FileNoun@`'s chip on the line below, and press **Alt+↓** with the
  cursor on `P`'s line: refused the same way, the letter would land in the code's cells; undo it, draw across
  `@FileNoun@`'s cells on the layer with the Pencil (spaces in its color there, the cells he sees now the layer's), and
  type a letter at the start of `P`'s line on the layer: the chip goes right one with those cells, and a letter typed
  there on the base leaves it where it is.
- Rated: yes, wants Cmd+O

### 25e. Give a menu's codes placeholders
- Does: writes `menu.msg` in the snippet in a stock menu's shape, CP437 with each line ending CR LF: a first line
  `@TRUNCATE@@HOT@@CLEAR@`, a title line `@CENTER@Main Menu`, a box 40 columns wide (`┌`, `─` and `┐` on top) with
  three rows `│ [F] @FileNoun@ list@POS:40@│`, `│ [P] Protocol: @PROTNAME-L15@@POS:40@│` and
  `│ [Q] @Quit@ to @Main@@POS:40@│` (a Ctrl-A bright cyan before `@Quit@`, yellow before `@Main@` and the box's own
  color back before the `│`), and its bottom. Opens it with Edit artwork and looks at it with the codes hidden, then
  presses Show codes and points at `@FileNoun@`'s chip, then clicks it, reads its box and points at the (i); types
  `Files` in the Placeholder and presses Enter, and hides the codes again; undoes and redoes. Gives `@Quit@` the
  Placeholder `Logoff` the same way and hides the codes. Exports PNG, saves the project as a `.pho`, and exports
  Synchronet Ctrl-A as `.msg`; opens the `.msg`, then the `.pho`.
- Expects: the menu opens laid out as the board prints it: the first line takes no row (its codes and the title's
  `@CENTER@` are one chip on a pole at the title's first letter), `Main Menu` is centered on 80 columns, and the box's
  right border is in column 40 on every row. Hidden, the codes read as a caller sees them: `File`, `Quit to Main`, and
  `PROTNAME` padded with spaces to 15 cells. Shown, each is a chip over its cells, `@FileNoun@`'s text squeezed into its
  four and whole while he points at it, and the art doesn't move. The box has the Code `@FileNoun@` and an empty
  Placeholder with `File` grayed in it, and the (i) says it's saved with the Phosphor project and shown in exported
  images, ANSI and text exports keeping the code for the board to fill in. Enter closes the box and the focus goes back
  to the art; hidden, the row reads `Files list`, `list` one column right of where it was, and the border still in
  column 40 (the `@POS:`'s padding takes up the difference); one undo puts `File` back and `list` with it, and redo
  takes it again. `Logoff` shows bright cyan, `to` and `Main` two columns right and `Main` still yellow, the border in
  column 40. The PNG shows `Files` and `Logoff`, in those colors. The Ctrl-A file holds `@FileNoun@` and `@Quit@`, not
  `Files` or `Logoff`, with `@Quit@` and `@Main@` each after its own color code, and opens laid out as the menu first
  did, `File` and `Quit` showing (a placeholder is never in a file a board reads); the `.pho` opens with `Files` and
  `Logoff`.
- Probes: `back-out`: type a placeholder and press Escape, and check nothing changed; `extremes`: a placeholder of 30
  characters moves the border on its row right (the `@POS:` has no room left for it), one of 80 is refused in the box
  with the line it's on and nothing changed, and one with an `@` is refused, the box saying what a placeholder holds.
- Rated: yes, wants Cmd+O

### 25f. Move a menu's line with a selection
- Does: opens 25e's `menu.msg` with three blank lines added after the box's bottom, with Edit artwork, and presses Show
  codes. With the Select tool, selects the `[Q]` row across the box and drags it three rows down, below the box, presses
  the up arrow once, then clicks outside it and undoes. Selects the `[F]` row, copies it (Cmd+C), pastes it (Cmd+V),
  which floats over the row, and drags the pasted block down onto a blank line below the box; hides the codes and
  exports Synchronet Ctrl-A as `.msg`. Then selects the pasted row and presses Delete.
- Expects: the `@Quit@` and `@Main@` chips ride with their row as it's dragged and nudged, each over its own cells, and
  hidden, `Quit` is bright cyan and `Main` yellow where the row lands; the row's old place keeps no chip. One undo puts
  the row and its chips back where they began. The pasted block carries a copy of `@FileNoun@`'s chip as it's dragged,
  the `[F]` row keeping its own, so hidden, both rows read `File list`, and the exported file holds `@FileNoun@` twice.
  Delete takes the pasted row's chip with its cells.
- Probes: `undo-redo`: redo the drag and check the chips land with the row again; `scope`: add a frame and drag the
  `[Q]` row: it doesn't move, and a note, said once, says a selection that holds a code can't be moved, cut, deleted,
  rotated or resized in a drawing with frames, and Cmd+X on it puts nothing on the clipboard; `layers`: add a layer and,
  on it with All layers off, select the `[Q]` row and drag it: the chips stay with Layer 1's cells.
- Rated: yes, wants Cmd+O

### 26. Files over the limits are refused
- Does: makes a 300 by 1,700 file and a 301 by 100 file with `files.makeLongAns`, and with unsaved work drops each on
  his open drawing.
- Expects: neither opens; a message gives the file's size and the limits (300 columns, 5,000 lines, 500,000 cells)
  before anything is asked (no Add or Open question), and the drawing he had stays open,
  unchanged.
- Probes: `extremes`: an empty .ans (a 0-byte file written from the snippet: "There's no art in this file.");
  `again`: try the same file twice.
- Rated: yes, wants Cmd+O

### 26a. A file over the limits only for its pipe colors
- Does: writes `rule.asc` in the snippet, a row of 80 dashes with a pipe color before each (`|08-|07-`, 320 characters)
  and a second row with `|04` and a word, and drops it on the start screen. Presses Read pipe colors on the message,
  then Edit artwork. Opens Codes in (Cmd+K, `kinds`), unchecks Pipe colors and presses Read.
- Expects: the file doesn't open and nothing is asked; the message gives its size and the limits, then the size it would
  be with its pipe colors read as colors (80 × 2), with a Read pipe colors button, and stays until it's pressed, closed
  or another message comes. Read pipe colors asks how to open the file; Edit artwork opens it 80 columns wide in its
  colors, no `|` in the cells, with pipe colors on and the color chips shown. Unchecking Pipe colors and Read gives the
  file's size again, with no button, and the drawing stays as it is with Codes in still open.
- Probes: `back-out`: close the message without pressing its button and check nothing opened; `extremes`: a row of `|07`
  and 301 `x` (too wide either way) is refused with the usual message and no button; `again`: drop the file a second
  time and press the button again.
- Rated: yes, wants Cmd+O

### 27. Grow the grid to its limit
- Does: on the long file, sets Dimensions' lines to 1,700 (3,400 pixel rows), then 1,666; then turns Lock aspect ratio
  off and does it again.
- Expects: with the lock on, the size stays at 1,600 lines and a message says the lock keeps the shape, 300 × 3200 the
  largest it fits; with it off, it stops at what 300 columns allow (1,666 lines), adding lines at the bottom; it lands
  within the `setting` budget.
- Probes: `undo-redo`: undo after the grow and check it puts the old size back with his cells
  where they were, and a second undo takes back his last cell fix (a size change is an undo step, and mustn't forget
  the steps before it), then redo both; `extremes`: 5,000 lines at 100 columns.
- Rated: yes, wants Tab to Dimensions

### 28. Fill, merge and delete across the long file
- Does: adds a layer, fills the whole of it with the Paint Bucket (a click on the blank layer), clicks again while it
  fills, then Merge down; Select all, Cmd+C, Delete on the base, then Cmd+V the copy back; changes the character set.
- Expects: each lands as one undo step; one taking over half a second says so at the bottom ("Filling…", "Merging…",
  "Deleting…", "Pasting…", "Working out the characters…") and the note goes when it's done; the click during the fill
  fills nothing more and draws nothing. Merge down takes several seconds; the rest about a second or less.
- Probes: `speed`: time each from the press to the drawing redrawn; `out-of-order`: press a Pencil stroke while
  "Merging…" is up (it draws nothing); `undo-redo`: undo each and redo it.
- Rated: no (a check of speed)

### 29. Memory after a long session
- Does: takes `qa.memory` and compares it with step 1's; reopens the long file once more and takes it again.
- Expects: no steady growth: reopening the same file doesn't add its size each time.
- Probes: `again`: open and close the long file three times, taking `qa.memory` after each.
- Rated: no (a check of memory)

**Free time:** he'd open a pack file with Draw on top and Flatten it, export a pack file and diff its bytes with
the original, try opening a .phosphor from an older version (`projects/live-main.phosphor`), press Save, and see it ask where with `live-main.pho` suggested, the old file left as it was, then leave the session idle
for a few minutes and come back.

## Known

