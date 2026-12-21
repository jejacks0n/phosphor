# Changelog

What's changed in each version of Phosphor that someone using it would notice: new features, changes to how something
works, and fixes to bugs they could have hit. The newest version comes first, and what's on main but not released yet is
under Unreleased.

## Unreleased

### Added

- A plugin's layer settings (plugin API level 8) can show a field only while another holds a value (`when`), give a
  number a value meaning none, drawn as a checkbox beside its box (`off`), and keep a place in a box, picked from a
  grid of dots or typed (`position`).

### Changed

- A plugin's choice of two or three (a solver's, a filter's, a format's, a cell data record's or a layer setting's) is
  a row of buttons, one lit, in place of a menu.
- A plugin's settings on a layer are a section of their own in the settings column, after Layer, for the layer picked,
  in place of a box; the layer's ⋯ menu opens it. Only the fields that apply show.

### Fixed

- A plugin's number and text boxes in the tool options row are as short as the row's buttons and menus, not as tall as
  the settings column's fields.
- A vector layer's shapes over a drawing layer's characters blend their soft edges with those characters, not with the
  picture under that layer, with any character settings, a plugin's solver too. In ANSI they blend with the characters
  as they look: a white shape over a logo drawn on black showed a black ring around it (Outlines traced one in lines),
  and the ring went away when the logo's layer was merged down. In ASCII and Color ASCII they blend with the colors the
  characters merge into the base as, so a shape's edge over them no longer changes when their layer is merged.
- In Color ASCII, a character on a background of its own color (a space on magenta, a `▄` on gray) stays that colored
  box when it's merged onto the base. Before, the space went black and the `▄` lost its top half. Cells merged before
  this stay as they are.

## 0.9.3-beta (2026-12-20)

### Added

- A plugin can keep settings on a layer, edited from the layer's ⋯ menu (the base's too), and say which layers take its
  cell data: the Cell data tool puts none on a layer that refuses it, and a setting change that makes a layer refuse it
  removes what's there, in one undo step.
- A plugin's format that writes the whole file can lay the drawing out first, moving each layer by its own map or
  refitting its picture to a box: the base's picture converted again at the new size, its own painted pixels scaled
  with it and the `▄`s a merge left there moved with them, a cells layer's paint resampled with its half blocks (smoothly, or
  hard-edged when the format asks), a vector layer's shapes scaled and drawn again, sharp, and characters left where
  they were drawn. The layout can make the grid smaller than drawn, and a layer it leaves alone
  is then cut at the right and bottom.
- An **8px** / **9px** button in the ANSI view's status bar, before **iCE**: it shows the drawing's Letter spacing, and a
  click switches it, updating the SAUCE tab, as one undo step.
- A **Help** tab in the side panel, beside **LAYERS** and **SOCIAL**: every topic grouped on its contents page, a
  search that finds an article by its title, summary, headings or keywords, and short articles that link to each other.
  While Help shows, it follows the tool you pick and the controls you press, unless you pin the article. A
  setting's or slider's ⓘ still shows its line when you hover it, and a click or tap on it opens its article.
- Tutorial videos in Help: an article with one has a card under its summary that opens it on Vimeo. Bake, Dither,
  Draw with, Eraser, The Marketplace, New from clipboard, Rulers and guides, and Versions have theirs so far.
- **What's this?**: press **F1**, the **?** beside Help's search, or choose it in the command list, then click or tap
  any control to read about it in Help. The control itself does nothing meanwhile; the ☰, a section's title and a menu
  still open, so you can reach what's inside them. **Escape** or **Cancel** ends it.
- **No visible change · Why?**: when a slider's move changes nothing you can see, a mark under it says so, and **Why?**
  opens its Help article with the reason at the top: a layer covering those cells (with **Show them** and **Hide** that
  layer), the base hidden, characters pinned there, a slider it waits on, or every cell picking the same as before. It
  only says why when it can tell, and it goes at your next change.
- The command list (**Cmd+K**) changes a command's key, as **Settings > Keyboard** does: click its key, or press
  **Cmd+Enter** (Ctrl+Enter on Windows and Linux) on the row picked, then the new key. A key another command has asks
  first, under the row.
- A plugin for [Orca](https://github.com/stablyai/orca), in `orca/`, opens a `.pho` file in Phosphor inside Orca's tab,
  laid out as on a phone, with a pin that keeps **LAYERS** beside the art. Each change goes into Orca's tab, which saves
  it, plugins' parts of the file included; it follows the file as it changes outside, and ships the plugins a build names
  ([Phosphor in Orca](docs/orca.md)).
- The desktop app draws a `.pho` from the command line, with no window: `--render` writes one export at the size you
  give, and `--serve` keeps running and answers one request after another, so a program (a BBS, say) can have each
  screen made to its caller's terminal ([Rendering from the command line](docs/desktop.md#rendering-from-the-command-line)).
- The desktop app's command-line rendering loads plugins named with `--plugins`, from the Marketplace by id or from a
  file or folder (`--plugins phosphor.outlines,./my-plugins`), so a drawing that uses Outlines, or a format a plugin
  adds, is drawn as it is in the app. It says which plugins a drawing used that it didn't have, and a plugin it can't
  load ends the start with the reason.
- A plugin's format can write the whole file itself (plugin API level 6), handed the drawing's cells and the plugin's
  records on its cells ([Writing the whole file](docs/plugins.md#writing-the-whole-file)). In the command line's
  `--render` and `--serve` such a format is handed the columns and rows asked as the size, and the drawing's grid is
  left as drawn.
- A plugin's records on cells are each on a layer, the one they were put on, and a plugin's `save` and whole-file format
  are handed them layer by layer as `drawing.layers` (plugin API level 7), with `drawing.data` all of them together as
  before ([`save`](docs/plugins.md#save)). A drawing saved before this has each record put on the topmost cells
  layer with something at its cell as it opens, else on the base.

### Changed

- A plugin's records on cells, such as stretch marks, belong to the layer they're put on and go with it: duplicated,
  deleted, merged and cropped with it. Other layers' show faint.
- **?** opens **Help**, as the start screen's **Keyboard** box and the desktop app's **Help > Phosphor Help** do, and
  the keyboard shortcuts list is gone: every key is in **Settings > Keyboard**, those you can change and those you can't,
  and every command with a key in the command list (**Cmd+K**). On a Mac, **Settings > Keyboard** says when F1–F12 need
  **Fn**.
- The **Preview** at the foot of **LAYERS** is a small copy of the ANSI view: your drawing as you see it there, shrunk
  to fit. Its **Overlay** slider and **All cells** box are gone: **Pixels**, beside its title, shows the drawing as the
  Paint Bucket and the Magic Wand see it instead, the picture and paint as they are with the characters as they look.
- A theme's button in **Settings > Plugins** says **Preview**, not Preview and the theme's name, so a long name no
  longer stretches it.
- The animation bar calls the ghost the ghost, as Help does: **Add frame**'s menu and the **Ghost** button's tooltip no
  longer say "onion skin", and **Blank** says it carries what earlier frames drew, not that it's an empty layer.

### Fixed

- **Letter spacing 9px** on the SAUCE tab now draws the cells 9 pixels wide in every font, not only bitmap fonts, so the
  ANSI view and PNG and GIF exports match what 16colo.rs and other viewers show: line and block characters join across
  the ninth column and everything else gets a gap. Changing it is one undo step.
- The dots of shade blocks (`░`, `▒`, `▓`) no longer slide around as you zoom the ANSI view in: from 100% up, each cell
  shows the same pattern at every zoom, growing with the cell. Under 100% they stay even, tiny dots across the drawing.
- `░` and `▒` put their dots where the VGA font does, one column over from before, so they match 16colo.rs and other
  viewers dot for dot.
- `▀` and `▄` split where the VGA font's do, 7 rows over 9 of 16, so a half-block drawing looks as it does on 16colo.rs
  and in its PNG. The quadrants keep exact halves, and painting still covers each half of a cell.
- The note where **Image filters** would be, on a blank canvas, no longer says **Bake** turns the canvas into an image:
  it doesn't. It points to Merge down's **Blend into source image**, which draws a layer into the picture.
- Zooming in fast toward 800% no longer flickers: the ANSI and VECTOR views showed an empty strip for a frame as each
  step moved the view.
- In Safari, dragging the **Preview**'s box or its top edge no longer selects the text it passes over.

## 0.9.1-beta.2 (2026-12-13)

### Changed

- **Outlines** 1.1.0 draws one line along each edge, where it drew two side by side, and finds the edges it missed:
  thin lines in line art, an edge between two colors as bright as each other, and an edge on a slope at a lower
  contrast. A slope or a painted stroke gets an even run of lines, not `|` and `\` by turns. A line is drawn in the
  other side's color, so a shape keeps its size: dark paint no longer turns into a thin line. In Color ASCII a line
  takes the more colorful side's color, else the lighter side's, as the background is black, so it no longer
  disappears. **Clean up** removes specks and dots that don't join an edge.

### Fixed

- A plugin solver such as **Outlines** works on what you paint: over the picture or on a layer with character settings
  of its own, it sees the cells around each one, as it does on the picture, so the edges of a stroke get their lines.
  It saw each painted cell alone, and drew none. On a layer of its own, a line it traces beside what the layer draws
  shows in the cell beside it, so light paint or a light shape on a dark picture keeps its outline, and Merge down keeps
  those lines.

## 0.9.1-beta (2026-12-12)

### Added

- The **Cell data** tool, for plugins that keep data of their own on the drawing's cells (plugin API level 5): **Paint**
  stamps a plugin's record on the cells a drag crosses, **Erase** takes records away, and **Select** drags a region
  whose records move, clear or change together. A click on a record opens its box, to change its fields, add or remove
  other values, or delete it. The plugin draws its records over the art while the tool is chosen. They're kept in the
  drawing, its autosave and its saved files, and never sent into a room. On **Save**, such a plugin can write its own
  part of the `.pho` file, beside the project, for tools that read it.
- **Blocks**, **Lines** and **Sets** on the Fonts page for every font, not only bitmap ones. In a TrueType font or a
  built-in one, each block, line piece and set is any character, picked from the character palette's pane where a
  bitmap font has its sheet (braille for paint and shades, ╭╮╰╯ for rounded corners), kept with that font in this
  browser. The art, PNG and GIF exports, `.utf8ans`, `.txt` and
  copied text draw and write the characters you chose; **Reset blocks** in the **…** menu puts the blocks back.
- **Preview** at the foot of LAYERS: the whole drawing as its pixels, with a box where the view is. A long drawing
  scrolls in it, kept as far down as the view is down the art, and can be scrolled on its own, with **Your view** to
  bring the box back. A click or tap moves the view there, and the box drags it. Its **Overlay** shows the cells over
  the picture, and **All cells** shows every cell, not only those of someone's own. Its top edge drags it taller or
  shorter, and a double-click fits it again.
- **Grid** on the ANSI view's Hard Eraser and Magic Wand: **Cell**, as they start, works in whole cells; **Pixel** works
  in pixels, half a cell tall. The Eraser then erases a pixel at a time, at its pixel Size, and the Wand selects pixels
  by color.
- The Eyedropper in the ANSI view has **From**, **Cell** or **Pixel**: with Pixel, it picks the one color of the
  half-cell pixel under the pointer into the foreground or the background (Shift the other), in place of the cell's two
  colors.
- A dialog over the page is a step in the browser's history: Back, or a phone's swipe back, closes it and stays in
  Phosphor, even on a page you've only just opened. Settings (and its Plugins and Keyboard tabs), About, the keyboard
  shortcuts and the Terms, Privacy Policy and Community Guidelines are in the address (`?dialog=settings`, say), so a
  reload keeps them open and a link opens one. On a phone, Settings opens over the settings drawer instead of shutting
  it, so closing Settings finds the drawer still open.
- Settings, from Settings… at the foot of the settings panel (Preferences… in the desktop app, Cmd+, on a Mac): your
  own preferences, kept in this browser and never in a drawing. General has the language, the theme, how long messages
  stay, the chat's sound, the touch screen's button, and Import/export to bring your settings to another browser or
  computer. Plugins has the Marketplace and your installed plugins, and Keyboard changes any command's keys.
- Edit Mode on a phone or tablet opens the screen's own keyboard: tapping the art places the cursor and opens it, as
  a tap in a text field does. A typing pad floats over the view's bottom right: one button that opens into arrows to
  move the cursor, held to repeat, around a button that opens and closes the keyboard, and folds back again.
  Tapping the art moves the cursor with the keyboard still up, its return and delete keys do what Enter and Backspace
  do, and the page shrinks to what the keyboard leaves showing, with the cursor kept in view. Another tool or tab
  closes it.
- On a phone, a swipe in from the art's right edge pulls the side panel (LAYERS, SOCIAL or CHAT) out under your finger,
  and one from its left edge pulls out the settings, on the start screen too. Let go past halfway, or with a flick, and
  it opens; let go short of that, or going back, and it slides away again. A finger put down at either edge draws
  nothing. An open one swipes back the same way, from the strip of art beside it or close to its inner edge; further in,
  a swipe is the drawer's own, for scrolling or selecting text. With the screen's keyboard up in Edit Mode, it stays up.
- The official Synchronet plugin, in the Marketplace, opens and exports Synchronet Ctrl-A files, the `.msg` and `.asc`
  screens of a Synchronet board. They open with their colors, through the same choices an `.ans` gets; codes a drawing
  can't keep (pauses, delays, dates and times, access codes, hot spots, included files, the board's own colors and any
  other code) are left out, and a note on opening says how many. Export has Synchronet Ctrl-A, a drawing in the 16 CGA
  colors written as a Synchronet board's own screens are, as a `.msg` or an `.asc`, picked where the Export dialog
  shows the extension, with SAUCE if wanted. Its words are in English and French.
- A file the official plugins open, a `.msg` for one, is offered by File > Open, the desktop app's Open With and the
  installed web app's file handlers with no plugin installed. Opening a file Phosphor can't read when a plugin can
  asks first: to install the plugin from the Marketplace and open the file (Phosphor's own plugins before anyone
  else's, and one that isn't says so), to turn on an installed plugin that's off, or to update an older copy from the
  Marketplace that doesn't open it yet. A plugin that stopped Phosphor responding isn't offered, and with plugins off
  nothing is asked. Otherwise the file says it can't be opened, as before, adding why when the Marketplace couldn't be
  reached or the plugin that opens it stopped Phosphor responding.
- Export's ASCII saves plain text as a `.txt`, `.asc`, `.nfo` or `.diz`: the extension beside the file name is a menu
  for a format with more than one, and typing a name that ends in one of them picks it.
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
- On VECTOR, Alt+arrows (Option+arrows on a Mac) nudge the selected shapes a tenth of a pixel, for placing one finely,
  and step a follower along its path by 0.1%. An art layer in the selection still moves by whole cells.
- A plugin has a detail view in Settings > Plugins: what it does, where to find it and how to use it, under what its card
  says with its license and homepage. In the Marketplace a plugin with a script says Read more in place of Install,
  and is installed from its detail view, so you read what it does first; a theme keeps its Install. Installed has Read
  more for a plugin that has one. Back or Escape goes back to the list where you left it. The official plugins with a
  script (Aberration, Outlines, Smear, Superformula and Synchronet) each have one, Synchronet's in English and French,
  and Outlines' card says more plainly what it does. A plugin gives its detail view's text in its manifest's `about`
  (plugin API level 4).

### Changed

- Flatten keeps the Art style: a drawing in Monochrome or Color ASCII stays in it, where it used to switch to ANSI.
- Switching to a font of another height in a drawing with something drawn moves nothing: typed characters, pins,
  paint, the picture and vector shapes keep their cells, so a stroke stays beside the text typed next to it, and the
  drawing is as tall as its lines are in the new font. Before, the lines changed to keep the picture's shape and paint
  stretched with them while typed text stayed put. A drawing with frames takes a font of another height now, the same
  way, where it was refused. With nothing drawn, a switch still refits the lines to the picture.
- A plugin solver on a vector layer with its own character settings looks at the cells around each cell, as it does on
  the base: Outlines traces a shape's edges there with `- | / \`, where before every cell got By shape's pick, and a
  white shape in Monochrome ASCII came out as a block of `@`. Merge down onto the base keeps the lines it traced. A drawing
  layer's paint is still matched a cell at a time.
- The PIXEL tab is gone: everything is drawn in the ANSI view (or VECTOR). The **Preview** at the foot of LAYERS shows
  the whole drawing as its pixels, the Hard Eraser's and Magic Wand's **Grid: Pixel** work in pixels, and the
  Eyedropper's **From: Pixel** picks a pixel's color. An address or bookmark to `/pixel` opens the ANSI view, and
  Alt+1 shows VECTOR with a vector layer picked, else ANSI.
- The settings column's sections (Layer, Transforms, Adjustments, Image filters and a plugin's filters) start folded.
  Open one on its title and it stays open in this browser, as a fold did before.
- Close project is the × at the end of the project's name in the settings panel, beside the name's menu (▾), instead of
  the last item in that menu. It's off in someone's room and while a version is being restored, as before.
- In Color ASCII with a Color palette (CGA, VGA, a Custom color list, Limited count), each character's color is the
  palette's color nearest the average of its cell's two pixels, so the art shows only the palette's colors. It used to
  show the average itself, colors the palette doesn't have (white over light gray as #d5d5d5 on CGA), while an `.ans`,
  `.xb` or `.bin` export wrote another color for the cell: what you exported wasn't what you saw. Flattening a Color
  ASCII drawing now keeps its palette.
- The settings panel is reorganized around Settings: the project's name, Save and Export… are at its top, with its
  versions and Close project in the name's menu; Characters and Picture are one Layer section for the picked layer; and
  the language, the theme and Plugins have moved into Settings.
- On a touch screen, the label that shows a guide's or zero's position while you drag it sits above your finger (or
  pen), not under it.
- On a phone, opening the settings (☰) shrinks the art a little as it slides aside, into a card with rounded corners at its foot, tilted toward you on its right.
- The Export dialog fits a small window: its list of formats scrolls on its own, and so does what the picked format
  says when that's long, while the title, the file's name and the buttons stay in view. On a phone the list keeps to
  the top part of the screen and scrolls there.
- A list, panel or dialog that scrolls fades at an edge while there's more past it, as the status bar's row of buttons
  does, so one cut off between two rows doesn't look like all there is where scrollbars are hidden: the settings, the
  side panel, the chat, the dialogs, the color layer's and character palette's lists and the lobby among them.
- Dragging out or reshaping a shape filled with one color on a vector layer with its own character settings is quicker,
  most of all under By shape and on a phone: each move works out again only the cells along the shape's edges, where it
  changed, not every cell under it. A gradient, which a drag stretches under every cell, is as before.
- Drawing on the base layer under By shape with Floyd–Steinberg Dither is quicker, while you drag and when you let go:
  the cells under the stroke are worked out as with no Dither, and the whole drawing settles a moment after you stop,
  a little at a time, or as you start the next edit if that comes first. Saving, exporting, copying or merging right
  away settles it first. Best match is as before.

### Fixed
- The shades (░▒▓) on the F-key strip, in the character palettes and in a tool's menu show as their dots again,
  rather than as solid bars: they were drawn bold, and a font with no bold of its own was thickened until the dots ran
  together.
- On a phone, the character palette editor's find field takes a line of its own under its tabs, rather than running
  off the right edge.
- Under a Color palette, a color exactly halfway between two of the palette's colors shows as the first of them
  everywhere. The picture could snap it to the other one, so a cell merged onto the base or written as it showed could
  come out a palette step off.
- Pressing a diamond in the Keys panel while the movie plays pauses it at once. It used to go on playing until the
  pointer moved, so the lanes could page on under it and the key land well past where you let go of it.
- In Edit Mode, undoing typing after Escape put the cursor back, so the next letter typed on the art instead of choosing
  a tool. The cursor now stays away, and T brings it back where the typing started.
- In a drawing with a bitmap font, a character you type that the font has no slot for (ő, Ж) is kept as you typed it,
  as the docs say, so it comes back when you choose a font that has it. That holds for the Text tool and for the
  character field of the Shapes tool and the Paint Bucket's Set → Char; it used to be stored as `?`. A two-column
  character (中) takes two cells, as it does with no font, so it can't go in the last column. While the font is on,
  the character shows and exports as its nearest classic stand-in when the font has one, and blank when it has none,
  where it was `?`. In a Latin-1 font a character with no lookalike (€) goes in as a space.
- In ANSI, paint over a letter on a layer above tints it as the same paint does on the layer below. A letter the paint
  below brought to one color (solid black over it, say) turned into other characters, and with a Color palette a letter
  could come out a palette color off.
- With a Color palette, paint on a layer above paint on the layer below converts as the two would on one layer, and
  the Preview shows it as it would on one. It converted over the palette's colors the paint below showed as, so a
  faint stroke over a soft one came out other characters, or a palette color off.
- In Color ASCII, a faint stroke over a letter on black tints it faintly: the paint took the black behind the letter for
  half of it, so 5% white turned a light gray letter nearly dark gray. A letter with a background of its own keeps it
  under paint, tinted as in ANSI, and Merge down keeps it too.
- In Color ASCII, paint over a letter on a layer above tints it as the same paint does on the layer below. A soft
  stroke under letters already lit by white paint on the layer below turned them dark gray; on the white's own layer it
  left them light. Letters painted solid black on the layer below no longer turn to dots under paint on the layer above. A copy of such letters keeps the colors it keeps with both strokes on one layer.
- In Color ASCII with a Color palette, merging a layer onto the base with Keep crisp cells keeps letters tinted by soft
  paint as they showed. They used to lose their tint (a light gray letter under 50% white came out white, one under a
  magenta stroke plain magenta).
- In Safari, a slider you click takes the keyboard, so the arrow keys move it; they used to move the view.
- Add and Subtract did nothing, without a word, when the page was older than the site (left open across an update) and
  their math couldn't load. They now say to reload the page, as a video export does in the Export dialog. And they
  combine the shapes selected when you chose them, though the selection changes while the math loads.
- Reloading the page could bring the drawing back as a separate copy, without its versions, as if it were open in
  another tab, when the page was slow to start. It now comes back as itself unless another tab really has it open.
- A vector layer with its own Floyd–Steinberg Dither under Best match or By shape didn't dither its shapes at all:
  while its Dither matched the base's, it dithered with the picture, but moving its Dither slider gave it one of its
  own and the grain went, a gradient fill showing as flat bands. Its shapes now carry the error from cell to cell as
  the base's do. So that each edit still shows at once, the layer's grain settles a moment after you stop: while you
  draw, nudge or paint, the pattern away from the change holds still.
- A picture opened while the last drawing was still being converted (a slow By shape, say) could show the last
  drawing's characters until the next change. It now shows its own.
- With the Paint Bucket's **All layers** off, a fill ran out of a box of `█` or of colored spaces typed on the
  layer and covered everything around it, as if they weren't there; the Gradient's did too. They hold it now, as a box
  of lines or letters did.
- About spells Phosphor's name right: its last paragraph said "Phosphore".
- About in French says its link to the Moebius fork in French; it read "fork of the Moebius ANSI editor" in the
  middle of a French sentence.
- With a palette and **Solids** at 0, By shape under Pattern light could turn an area of one color into a character
  drawn in that one color twice: it looked like the solid, but the text held a letter. It's the solid now.
- By shape in ANSI reads the two colors of a character with thin strokes (a line, a letter) as they are. It took each
  from the samples under the ink and beside it, which under a thin stroke are a blend of both, so a light gray line on
  black came out dark gray: in a converted picture, and in a file opened with **Open as an image**, whose thin lines
  now come back in the colors they had. In a bitmap font the half blocks `▄ ▀` are read the same way.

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
