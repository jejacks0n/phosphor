# Changelog

What's changed in each version of Phosphor that someone using it would notice: new features, changes to how something
works, and fixes to bugs they could have hit. The newest version comes first, and what's on main but not released yet is
under Unreleased.

## Unreleased

### Added

- The official Synchronet plugin, in the Marketplace, opens and exports Synchronet Ctrl-A files, the `.msg` and `.asc`
  screens of a Synchronet board. They open with their colors, through the same choices an `.ans` gets. Synchronet 1.1
  (plugin API level 4) keeps their pauses, delays, access codes and the rest with the drawing, hidden when it opens, and
  a note says how many, with a button that shows them. Open as an image and Add to this drawing bring none, and the note
  says so. Export has Synchronet Ctrl-A, a drawing in the 16 CGA colors written as a Synchronet board's own screens
  are, as a `.msg` or an `.asc`, picked where the Export dialog shows the extension, with SAUCE if wanted. It writes a
  drawing's kept codes back; every other format leaves them out, and the Export dialog says how many. Its words are in
  English and French.
- A Codes button in the ANSI tab's status bar: on a drawing with none it opens Codes in; on one with codes it hides
  them, so the art shows as a caller sees it, or shows them. Shown, each code is a chip holding its own text: a click
  edits its text in place, and a drag moves it to another cell. A code with no cell of its own stands on a pole at the
  left edge of the cell it comes before, and pointing at its chip lights that cell. A code typed with no plugin on to
  keep it asks to install, update or turn on the one that does. Add a code (Alt+K) places a new one of any kind, at
  the cursor or on the
  next cell clicked, and the code placed turns its own kind on: a Ctrl-A code's character alone, a code like %UN typed
  into the art from there, or with @-codes on a code like @ALIAS@ laid out there (typed in as text while they're off). A
  pipe color is refused, since a color is painted. A code follows its cell when typing shifts the row, when a line or
  column is inserted or deleted, and through Crop, on the layer that holds the cell (the topmost shown if more than one
  does, the layer in use when none does). A selection moved, nudged or dragged carries the codes on its cells along, Cut
  and Delete take them out, and a paste or a Stamp puts copies down where it lands, in another drawing or tab too. For
  an artist in a room, or in a drawing with frames, a selection holding a code isn't moved, cut, deleted, rotated or
  resized, a note saying why, and a refused Cut copies nothing; an artist's paste brings none. The Command List has
  showing and hiding, Add a code, and a command that turns codes off for the drawing, which leaves @-codes on while a
  code holds one, and says so.
- A file whose text looks like a board's codes (pipe colors like `|07`, @-codes, percent codes, Mystic's or ENiGMA½'s)
  opens as it is, its codes left as text, and a note says so with a Review button. A Synchronet file's note carries
  Review too when its text holds codes of another kind. A file too big to open only for the room its pipe colors take as
  text says the size it would be with them read as colors, and its message has a Read pipe colors button that opens it
  that way.
- Codes in, a dialog, lists every kind of code (Synchronet Ctrl-A, pipe colors, @-codes, percent codes, Mystic's and
  ENiGMA½'s) with how many the drawing has and a few of them, and Read turns on the kinds checked, the rest staying
  text, as one undo step. Review opens it, as do the Codes button on a drawing with none and a new command, Choose which
  kinds of codes the drawing has. Checking or unchecking pipe colors, @-codes, or Synchronet Ctrl-A for an `.asc` the
  Synchronet plugin took for one, reads the file again when it was last read the other way, and opens it the way it was
  opened, asking first over unsaved changes; a row that didn't change keeps how the file was read. An `.asc`, `.ans` or
  `.txt` keeps its @-codes as text, and checking @-codes reads it again with them laid out, as a `.msg` opens;
  unchecking reads them as text again. With no file to read them again (none held, or one with none), @-codes can be
  turned on while the art has none typed as text and off while no code holds one. With the file no longer held,
  unchecking pipe colors leaves the colors painted. Pipe colors need the CGA color palette.
- With pipe colors on, the codes shown include a chip for each change of color, holding its pipe code (`|07`) on a thin
  pole above the cell it comes before. A color chip is small, half a cell high just above its cell, its text squeezed to
  fit when the next one is close, and pointing at it shows it whole. At a kept code's place it stands beside that code's
  chip, at its size. They follow the art: a cell painted another color gets the codes that give it its colors, and an
  undo brings the file's own back. A color chip can't be edited or moved, pointing at it lights its cell, and the Codes
  count leaves them out. Only those over the cells in view are drawn, and none where more than 2,000 would be in view,
  until you zoom in, with a note saying so.
- A file the official plugins open, a `.msg` for one, is offered by File > Open, the desktop app's Open With and the
  installed web app's file handlers with no plugin installed. Opening a file Phosphor can't read when a plugin can
  asks first: to install the plugin from the Marketplace and open the file (Phosphor's own plugins before anyone
  else's, and one that isn't says so), to turn on an installed plugin that's off, or to update an older copy from the
  Marketplace that doesn't open it yet. A plugin that stopped Phosphor responding isn't offered, and with plugins off
  nothing is asked. Otherwise the file says it can't be opened, as before, adding why when the Marketplace couldn't be
  reached or the plugin that opens it stopped Phosphor responding.
- Export's ASCII saves plain text as a `.txt`, `.asc`, `.nfo` or `.diz`: the extension beside the file name is a menu
  for a format with more than one, and typing a name that ends in one of them picks it.
- Export's ASCII has an encoding, UTF-8 or CP437. CP437 writes a board's bytes, each row ending CR LF, and the dialog
  lists the characters it replaces, as it does for ANS. It's picked to begin with on a drawing with pipe colors on.
- On a drawing with pipe colors on, Export's ASCII writes the colors back as pipe colors, like `|07`: a screen opened
  with them comes back as the same art with the same color codes, each row ending at its last character or colored
  cell. The Export dialog counts text in the art shaped like a pipe color, which a board will take as a color.
- Plugins can add kinds of files to open and to export. A plugin's format reads files with its own extensions, or
  claims files of Phosphor's own (an `.asc`, say) before Phosphor reads them, in the Plugins dialog's order, and the
  open picker offers them while the plugin is on. One that writes is in the Export dialog after Phosphor's own, with a
  PLUGIN chip, its notes and options, and in the command list. A file a format can't open says why, and a format that
  fails is said and marked on its plugin's row. Formats work in rooms. The Plugins dialog counts them ("1 format").
  In the desktop app, File > Open, Open Recent and a drop take a format's extensions; a double-click stays
  Phosphor's own. A plugin's manifest names the extensions its formats open (`opens`), and one whose `opens` doesn't
  match what its formats read isn't installed.
- A plugin can give its words in more than one language: its name, description and preview, its themes' names, and the
  names, options and choices of what its script adds. Phosphor shows the words for the language it's shown in, else
  the plugin's first, and changes them when the language changes; the Marketplace sorts by the name shown.
- From Synchronet 1.1, a Synchronet menu (`.msg`) opens laid out as a board prints it: each @-code takes the room
  its value takes, `@POS:` pads to its column, `@FILL:` repeats its text to the line's end, `@CENTER@` centers its line,
  and a word code like `@FileNoun@` starts from its own name (`File`). With codes hidden, the ANSI view shows each one
  as a caller sees it, and shown, each is a chip over its cells. A code's box has a Placeholder, the value to show in
  its place for every code of that name, saved with the project. A placeholder longer or shorter than the last, or a
  code's text that changes its room, moves the rest of its line up to the next `@POS:` or `@FILL:`, which takes up the
  difference, in every layer and the base, as one undo step, and a centered line centers again; dragging a code closes
  up its old line and opens its new one. Each code keeps its colors as its line moves, and a code added or dragged takes
  the colors of the cell it's placed before. That's refused, with a note saying why and nothing changed, when a code, or
  art on a layer that moves (a hidden one too), would be pushed past the drawing's right edge, in a drawing with frames,
  or on a line an art layer has art on. On a line laid out, typing (Insert mode, **Backspace**, **Delete**) and Edit
  Mode's column steps stop at the next `@POS:` too, which takes up the difference, and an @-code goes with the cells it
  sits on: typing or a column or line step on the layer that holds them (the topmost shown, if more than one does) moves
  it, another layer's leaves it, and one on cells no layer holds is the layer in use's (in a drawing with frames it
  stays where it is). A code's cells take colors, not characters: typing there (but for Insert or Partial typing at a
  code's first cell, which goes in before it), or a **Backspace**, **Delete**, column step or line step that would take
  one of them or land a character in one (a character of any layer, a hidden one's too), is refused with a note, and a
  character a tool writes there is a space in its colors. A crop from the left keeps each `@POS:` where its art is, and
  typing on a centered line centers it again, the cursor moving with the text. PNG, GIF, MP4, `.cast`, `.bin` and XBin
  exports, and a `.pho`'s picture and its terminal text, show the placeholders; a file a board reads (Synchronet Ctrl-A,
  and an `.ans`, `.utf8ans` or `.txt` while @-codes are on) writes each code where it was and leaves its room for the
  board to fill, never a placeholder, and the Export dialog counts only the codes a format leaves out, and for a picture
  says its @-codes show as a caller sees them rather than counting them as left out. Exported as Synchronet Ctrl-A, a
  code at the end of the screen goes after the last row's line break, and through Synchronet 1.2 a row of a drawing
  wider than 80 columns ends at its last character. Open as an image and Add to this drawing bring a `.msg`'s @-codes
  as text.

### Changed

- The Export dialog fits a small window: its list of formats scrolls on its own, and so does what the picked format
  says when that's long, while the title, the file's name and the buttons stay in view. On a phone the list keeps to
  the top part of the screen and scrolls there.

### Fixed

- About spells Phosphor's name right: its last paragraph said "Phosphore".
- About in French says its link to the Moebius fork in French; it read "fork of the Moebius ANSI editor" in the
  middle of a French sentence.
- With a palette and **Solids** at 0, By shape under Pattern light could turn an area of one color into a character
  drawn in that one color twice: it looked like the solid, but the text held a letter. It's the solid now.
- By shape in ANSI reads the two colors of a character with thin strokes (a line, a letter) as they are. It took each
  from the samples under the ink and beside it, which under a thin stroke are a blend of both, so a light gray line on
  black came out dark gray: in a converted picture, and in a file opened with **Open as an image**, whose thin lines
  now come back in the colors they had. In a bitmap font the half blocks `▄ ▀` are read the same way.
- When the ANSI view grows with no scroll (a panel shut, say), what follows the view sees the new part at once: a paste
  with nothing selected lands in the view as it now is, and in a room those following your view see what you see.

## 0.9.0-beta (2026-11-30)

### Added

- An SVG's groups come in as groups. The whole file lands in one group named after it (a file that is one group lands as
  that group, named for the file; a file of one shape lands as that shape), with the file's own groups inside, named by
  their Inkscape label, `data-name` or id. Groups that wouldn't fit under the limits are folded into the one above them
  before the file is refused.
- An SVG's clip paths come in as clips you can step into and edit: a clipped shape, group or `use` lands as a clipped
  group, the clip path's shapes its clips, so art from design tools (a Figma frame, an Illustrator clip group) looks as
  it did, outlines crossing the clip's edge included. One with no name from the file is "Clip n", as Make clip names
  one. A clip with no paint of its own that becomes an ordinary shape (released, ungrouped, or copied on its own) gets
  the style a new shape would get, so it shows. A file with more clipped groups than fit, or a clip too big to keep as a
  shape, folds those groups, their clips left out and said, rather than being refused. Masks that show or hide come in
  as clips too (white shows and black hides, or under `mask-type: alpha` any painted shape shows), so a Figma alpha mask
  or a window cut out of a panel lands as it looks; a mask that fades is still left out and said. A clip path or mask on
  the outermost `svg` clips the file's group. A clip given as a CSS shape (`clip-path: circle(…)`, `ellipse()`,
  `inset()`, `polygon()` or `path()`, with or without a box such as `fill-box`) comes in as a clip too, sized as
  browsers size it.
- On VECTOR, shapes and art layers can be put in **groups**, and groups in groups: **Cmd+G** (**Ctrl+G**) or the
  **Group** button, and **Shift+Cmd+G** or **Ungroup** to take one apart. A click selects the whole group, to move,
  scale, rotate, copy, restack and color as one, and a double-click steps into it (Esc steps out). Groups are named, and
  renamed on the tag of the one you're in. In an animation a group can be keyed and tweened as a whole, with what's in
  it keyed on its own. Merge down and Bake take a group whole: a shape in one brings the rest of it.
- On VECTOR, a shape can be a **clip** that shows the rest of its group only inside it. **Make clip** (a button after
  Ungroup, the right-click menu and the command list) groups the selected shapes with the one on top as the clip, which
  draws nothing itself. A double-click steps in, where the clip is dotted black and white, what it cuts away is traced
  in thin gray lines, and the clip moves and reshapes as any shape. A group the clip hides whole shows the clip's dotted
  outline, where a click takes the group. An art layer under a clip shows by whole cells. **Release clip** makes it an
  ordinary shape again.
- A **right-click menu** on VECTOR: Group, Ungroup, Make clip, Release clip, Step into group, Step out, Duplicate, To
  front, To back, Delete, Join, Add and Subtract, with their keys, the ones that can't run now grayed with the reason.
  The command list has them too.
- A bitmap font has a **Character set**, CP437 or **Latin-1**, guessed from its name (the Amiga's Topaz, MicroKnight,
  P0T-NOoDLE and mOsOul are Latin-1) and set on the Fonts page. In a Latin-1 font, text you type or paste, a `.utf8ans`
  or `.txt` you open, and the character palette's Unicode characters go in as Latin-1's (é, ß, £ as the Amiga has
  them), and the `.utf8ans`, `.txt`, Cast and copied text, the status bar and the character palette say them; `.ans`,
  `.bin` and XBin files keep their bytes.
- The SAUCE tab's **Font name** offers SAUCE's own font names as you type (IBM VGA, IBM VGA25G, IBM EGA43, the Amiga
  fonts, C64 PETSCII, Atari ATASCII and the rest), and still takes any name. **IBM VGA25G** is now one of the names the
  font library knows: an `.ans` that names it opens in the 8×19 CP437 font, and using that font sets the name.
- The Select tool adds to and takes away from a selection: **Shift**-drag adds a rectangle, **Alt**-drag (**Option** on a
  Mac) takes one away, and both together keep only the overlap, so two rectangles apart, or one with a hole, are one
  selection. The Magic Wand takes the same keys: **Alt**-click takes what matches away, **Shift+Alt**-click keeps only
  what matches inside the selection. The pointer shows **+**, **−** or **×** while a key is held.
- **Crop**, on the Select tool's options row beside **Set FG** and **Set BG** and in the command list, cuts the drawing to
  the selection: every layer's cells and paint, the base's pixels and pinned characters, the shapes and art layers on
  every frame, and the rulers' guides and zero move up and left to the corner, and the grid becomes the selection's
  size. The picture stays under the art as it was, its colors in every cell kept. One undo step brings back all of it,
  what was cut off too; in a room only the host crops, and is asked first.
- A selection of paint and picture pixels resizes by handles on its corners and sides, **Shift** keeping its shape. The
  pixels land as ▄ half-blocks, the block floats like a moved one, and the resizes and moves together are one undo step.
  The handles don't show while the selection has characters, as Rotate is off then.
- With Vector select, a click again in the same place a moment later selects the shape under the one selected, and the
  next one down after that, back to the top after the bottom one, so a shape covered by another can be selected and
  dragged.
- **OLED**, an official theme in the Marketplace for OLED screens: the page behind the panels is pure black, so those
  pixels stay off, the panels and the checkerboard around the art are only a step up from black, borders tell the panels
  apart, and words read clearly on all of it.
- On a phone, **Commands** under **Plugins** at the bottom of the settings opens the command list, so a command with
  only a key can be reached.
- **Mirror mode**: what the drawing tools lay on one side of the rulers' zeros is laid again on the other, characters
  turned as Flip turns them: left to right down the middle (or at the top ruler's zero), and top to bottom too once the
  left ruler's zero is moved. **Alt+M** (**Option+M** on a Mac) turns it on and off, as do **Mirror mode** in the
  **⋯** menu where the rulers meet and **Mirror drawing** on the Hand's row. It's off each time the app loads.
- **Ink only**, a **Draw with** choice for the Pencil and the Brush in the ANSI view, in ANSI and Color ASCII: it
  recolors the characters a stroke crosses in the foreground color, as **Set FG** recolors a selection, and leaves their
  backgrounds and every cell with no character alone. On the base the recolored characters are pinned.
- **Shade**, a **Draw with** choice for the Pencil and the Brush in the ANSI view: each pass steps the cells it crosses
  one shade further in the foreground color, `░` `▒` `▓` `█`, and **Lighter** (or holding Cmd, Ctrl on Windows and
  Linux) steps them back to a space. One step a cell a stroke, written as typed characters, in every art style.
- Export as BinaryText (`.bin`), beside `.ans` and `.xb`: the 16 CGA colors and CP437, its width in a SAUCE record that's
  always written, with a blank column added to an odd width.
- Pen pressure for the Brush, the Soft Eraser and the Retouch tools: pressing harder with an Apple Pencil or another
  pen that senses it makes the Brush wider and lay more paint, the Soft Eraser take more and Blur, Dodge and Burn work
  more strongly.
- Once a pen has drawn on the art, fingers no longer draw: one finger pans the view and two pinch to zoom, so a hand
  resting on the screen leaves no marks.
- A plugin's theme can set the interface's fonts as well as its colors: the face of its words and of its numbers and
  names, how much bigger or smaller they are, and a pixel size to round them to, so a pixel font stays sharp. The art
  keeps the font the drawing chooses. A theme can also color the checkerboard around the art apart from the fields.
  A theme with fonts needs plugin API level 2 ([Plugins](docs/plugins.md#a-themes-fonts)).
- BBS, an official theme in the Marketplace: text mode as an old BBS drew it, the interface in IBM's VGA font and
  nothing but the 16 CGA colors, with the art on black.

### Changed

- On VECTOR, a shape you drag out with the **Shape** tool shows its outline and box while you drag, not only once you
  let go, so a shape in the background's color can be seen as it's drawn.
- The character palette's Palettes page lists **Yours** above **Built-in**, as the Fonts page does.
- On VECTOR, the tools reach the shapes on the vector layer selected in LAYERS, and those alone: clicks, boxes, the
  Node tool and **Select all** pass over other layers' shapes, and selecting another layer deselects. Before, a click
  took the top shape on any layer, so deleting a shape could delete a copy of it on another layer. Going to PIXEL or
  ANSI and back now keeps the vector layer you were on.
- The font library's **Latin-1** character set holds the fonts Phosphor reads as Latin-1 (the Amiga's, ISO 8859-1,
  CP819, CP1252); the other Latin code pages (ISO 8859-2 and on, Windows 1250, the Polish and Czech Topazes) are under
  **Other Latin**.
- The Magic Wand's selection works with the Select tool: copy, cut, **Delete**, moves, **Stamp**, flips and Rotate act
  on its cells alone, leaving the rest of the rectangle around them as it is. Drag one of its cells to move it.
- With Vector select, a click on a shape inside the selection's box selects that shape, the top one there; it used to
  keep the selection. A drag there still moves the selection, and a click on a shape already selected keeps it.
- The rulers' corner is a **⋯** menu, with any tool: **Reset positions** puts both zeros back (a double-click on the
  corner did) and **Mirror mode** turns mirror mode on and off. A drag from the corner still moves both.
- A ruler's zero triangle shows a hand under the pointer, so it reads as something to drag.
- A ruler's zero moves by its triangle or the corner with any tool, without picking the Hand or holding Space. Guides
  are still placed and moved only with the Hand (or Space held).
- The arrow keys move a selection past the canvas's edge, as dragging it does, so **Select all** and an arrow key move a
  whole layer a cell. A cell of the block always stays on the canvas, and what's past the edge comes back while it floats.
- The browser tab's icon is an SVG, so it's sharp at any size.
- Under **Best match** with **Full color**, **Pattern light** is hidden: there the half block already shows each cell's
  two halves exactly. It shows with a color palette, and with **By shape** on any palette, as before.

### Fixed

- A **Limited count** palette now counts the characters on your layers, their color and background both. An `.ans`
  opened with **Edit artwork** came out all black under Limited count, as the palette was picked from the black base
  under it alone, and a character you typed showed in the nearest color the picture had rather than its own. A color
  that doesn't show (a space's color, a `█`'s background) isn't counted, on a layer or the base, so art drawn on top
  no longer gives a palette place to the gray of its blank cells. Drawings with characters can pick slightly different
  colors now.
- Zooming the ANSI view with an 8×14 bitmap font (or any font whose shape has no whole step, as 8×12 and 9×16) now
  grows its cells both ways together. Every few steps a cell got wider without getting taller, so the art wobbled
  between squatter and taller as you zoomed.
- After you clicked a row in **LAYERS**, the arrow keys walked the layers instead of nudging the selection on the art.
  A row clicked or tapped now lets go of the focus, so the arrows move the selection; a row reached with **Tab** still
  walks the layers.
- **By shape** never picked a shade (`░ ▒ ▓`) in ANSI: it always drew a cell that mixed two colors as one solid
  color. With the CGA or VGA palette, a shade now gets the two palette colors whose mix comes closest, as with
  **Best match**, so a picture's flat mixes come out as shades, and art opened with **Open as an image** keeps most of
  its shades.
- **Open as an image** turned thin lines (`─`) and other fine marks into solid blocks, and the half blocks `▌ ▐` could
  blur. The art is now drawn into the source image so that each cell lines up with how By shape samples it, and a
  shade's mix of its two colors is drawn as By shape sees it at the drawing's **Pattern light**.
- The **…** menu beside **Yours** on the character palette's Palettes page was cut off by the bottom of the list. It
  now opens over the layer, and above the **…** when there's no room below it.
- A palette you made, duplicated or copied on the character palette's Palettes page could be out of view in the list,
  or in a folded group. The list now scrolls to it, and unfolds its group.
- A change to a layer's **Choose characters** or other character settings made while **Blend into source image** was
  still working went with the layer, and the base didn't take it. Those settings now hold until it's done.
- On VECTOR, **Forward** and **Back** judged a shape following a path by where its own place was, not where it shows on
  the path, so it passed shapes it wasn't over and not the ones it was. **New from Clipboard** of a follower copied with
  its path made the canvas round its own place too. Both go by where it shows. And a paste landed 2 grid pixels off
  where it was copied from when the shape there had since been put on a path, which had moved it away.
- Where VECTOR's options row was too narrow for its buttons (a phone, say), the ones moved under ⋯ stayed in the row
  too, and every button ended up listed there. The row now keeps what fits, and ⋯ has the rest.
- Social could say the browser didn't support what rooms need when it did: a signing key saved in the browser that
  couldn't be read back (seen in Safari on an iPhone) stopped it. Phosphor now makes a new key in its place. A guest
  gets a new nickname; signed in, you stay signed in.
- When Social can't run, it now says which it is: the browser lacks the signing rooms use, the page isn't on https, or
  the browser wouldn't keep the key in its storage. The browser's console has the error.
- A Social that couldn't run stayed that way until the page was reloaded. Opening Social again now checks again.
- An Amiga file in a Latin-1 font shows its Û, Ü, Ý, Þ and ß, and its ° ± ², where CP437 keeps the blocks and shades:
  they showed as stand-ins or were taken for blocks. A cell keeps its byte from font to font, so a block a font
  doesn't draw shows that byte's glyph in a Latin-1 font.
- With the tool in use in the toolbar's ⋯ menu, the menu's other icons took that tool's color, so they all but vanished
  under Light. Hovered or tapped, the ⋯ and a tool group's corner took a lit button's color on an unlit button, hard to
  see under Light too. A menu whose words don't fit beside its button now opens on the other side rather than wrapping
  them.
- Installing from the Marketplace failed on a Phosphor opened over plain http at an address other than localhost (a
  development server reached from a phone, say): the browser gives such a page no way to check a plugin's files, so
  Phosphor now checks them itself there.
- With the Brush or the Eraser picked, the pointer over the rulers was hidden and the tool's outline lay across them,
  and a press on a ruler drew or erased the art the outline reached. Over the rulers the pointer is now theirs, and the
  tool shows nothing there or while a guide or zero is dragged out of them.
- On a phone, the rulers could end up off to the side of the art after the settings drawer shut.
- The Brush's **Opacity** and **Build up** no longer carry over into the Pencil, Shapes, the Paint Bucket and the
  Gradient: with the Brush at 50%, a filled circle came out half see-through. They paint at full opacity.
- An art layer holding nearly all it can no longer costs work: duplicating its vector layer, or **Make art layer**, is
  refused, saying why, where it left a drawing that opened again with no shapes, or took the cells and made nothing.
- A font of another height leaves a shape scaled to almost nothing as it was, where it left a drawing that opened again
  with no shapes.
- In an animation, Undo could bring back what you had deleted or erased on a frame: with a shape or a cell deleted on a
  later frame and then on an earlier one, undoing the earlier delete could show it on the later frame again. A cell you
  typed could be lost the same way, where an earlier frame had come to show the same.
- In an animation brought down to one frame, Undo could put a shape back as it was before a key was moved there.
- **Crop** and **New from Clipboard** could move an art layer holding nearly all it can past its limit, and the drawing
  then opened again with no shapes. Each is now refused, saying why.

## 0.9.0-alpha (2026-11-26)

The first public release.
