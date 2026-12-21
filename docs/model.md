# Cells and paint: the model

What a drawing layer holds, how paint lays over each kind of thing, and what the operations that move them (Merge
down, Retouch, Colors only, the Preview) must keep. These are the engineering rules; [layers.md](layers.md)
describes the behavior for people who draw. When the code and this file disagree, this file wins and one of them is
fixed. A change to a rule changes this file in the same commit, and the tests named under it.

Every rule says where it lives (the one function every path goes through) and which tests hold it. A test that holds a
rule names it (`R2: …`), so a failure says which expectation broke, and `grep R2 tests/` finds every check of it.

## The kinds

A cells layer holds a sparse map of entries (`src/document/editCells.js`) and a paint layer of grid pixels with alpha.
Each cell of it is one of these:

| Kind | What it is | Converted? | Paint over it |
| --- | --- | --- | --- |
| **Paint** | Pixels with alpha, no character, kept finer than the grid (a grid pixel of it reads and shows as its block's average: `PaintLayer.average`) | Yes, where it lies, by its layer's settings | Mixes in, converts again |
| **Paint block** `{ char: '▄' }` | Paint with a hint: in ANSI, show my two halves as a ▄ (the drawing font's lower half, drawn from whatever slot the font keeps it in; ▀ the same for its upper half). Not a cell of anyone's; outside ANSI it's nothing (`shownEntry`) | As paint (ANSI shows the ▄) | As paint |
| **A character of someone's own** | A character someone chose: typed, opened from a file, pasted, pinned on the base, an art layer's | Never | Tints its ink; the character stays (R2), except on the base in Monochrome ASCII, where paint takes the pin (R13) |
| **Frozen cell** `{ …, frozen: true }` | Paint, still there under it, with Merge down's pinned conversion of it over it: the character and colors it showed, kept because it would convert otherwise in its new place. Paint to everything but the converter, which shows the pin instead of converting the paint | Never again, until paint is written or erased in it: then the pin goes and it's paint | As paint: mixes into its halves, converts (R3) |
| **Laid block** `{ …, laid: true }` | A block a drawing tool laid: the Shapes tool's Half-column detail (`halfCells`: its ▌ ▐ █ and quadrants, and the BG spaces inside a filled ellipse) and Write block glyphs (Full block's shades, and its BG spaces). A character of someone's own to everything but the Soft Eraser and the Hard Eraser in pixels (on Grid's Pixel), which take it whole, as they take a paint block | Never | Tints its ink; the character stays (R2) |

The base is the picture plus pinned characters (`baseRecords.pins`); a pin is a character of someone's own. A frozen
cell merged onto the base becomes an ordinary pin, and so does a laid one.

## Rules

### R1. One answer to whose a character is.

`ownEntry(entry, renderStyle)` (`src/document/editCells.js`) says whether a cell holds a character of someone's own:
its entry is shown in this style (`shownEntry`: a paint block outside ANSI isn't), not frozen (`isFrozen`), and not a
paint block (paint's, in any style). The Renderer asks the wider `tintedEntry` (shown and not frozen) for whether paint
above tints the cell or converts over it: a shown ▄ block tints as a solid glyph does, into a ▄ with the paint in it, so
Colors only's half-blocks stay half-blocks under paint above. A ▄ block over a character of someone's own on a layer
under it, or a pin, takes that character's place (`blockOver`, R5). Every
path that treats someone's character differently from paint asks it, or the two it's made of; none asks
`entry.fg || entry.bg`, `cells.has(key)` or `char === '▄'` for that. That includes every path that walks a layer's
entries to act on them (the Paint Bucket's walls, Rotate, Insert and Delete, Keep crisp cells): an entry in the map isn't
a cell until `ownEntry` says so. Typing's Partial mode, and Delete in Overwrite, move characters of someone's own along
the row and leave paint, paint blocks and frozen cells where they are; its Insert mode moves everything the layer has
in the row, the paint and every entry with it, so it asks nothing (`shiftCells`; on the base `shiftBaseCells`, where a
pinned character is someone's own and every other pixel is paint). Lines and columns (`insertLine`, `deleteLine`, `insertColumn`, `deleteColumn` in `src/store/project/editLayer.js`) move the same way, a whole line or column of the picked layer at once: every entry and the paint, frozen cells and paint blocks with them, and on the base every cell's pixels as they show with its pin (`shiftBaseLines`, `shiftBaseColumns`), and what's pushed past the grid's edge goes. Rotate turns pixels and drops a frozen cell's pin with the paint it stood over; Resize (`scaleSelection`, the Select tool's handles) scales pixels and drops it the same way, and so does a format's layout scaling a cells layer to a box (`scaledCells` in `src/store/project/rendering.js`), its paint blocks going with the paint and its characters of someone's own staying in their cells. A font of another height or a cell of another width (a font drawn at its own narrow width, or at 9 for Letter spacing 9px: `setDrawingFontWidth`) moves nothing (`fontStep` in `src/store/project/font.js`): with something drawn or frames it's a settings step on the same grid, every character, pin, pixel of paint and the base, vector shape and art layer where it was, so what was drawn together stays together; with nothing drawn the grid rescales as a Columns change does (`newHeight`), the lines refitting to the picture. The mark travels with the entry (`mergeEntry` keeps
it when a whole entry moves, as Merge down's `completeAt` does), goes when a character or color is written over it
(that's someone's own now), is accepted from files and the clipboard only as `true` (`cleanEntry`), and is part of a
room change's hash as any field is.

A laid cell (`isLaid`) is a character of someone's own: `ownEntry` doesn't ask the mark, and only the Eraser does
(`eraser.move`). The Soft Eraser and the Hard Eraser in pixels (on Grid's Pixel) clear a laid cell whole when any pixel of a stamp reaches
either of its halves, whatever the stamp's alpha, as they clear a paint block whose paint they take; the Hard Eraser in
whole cells (the ANSI view's on Grid's Cell) clears whole cells anyway. A character typed by hand, the same ▌ or ▐, stays. The mark lives as the frozen
one does: `mergeEntry` keeps it when a whole entry moves (a moved, pasted, flipped or turned selection, the line still a
laid line; Merge down onto a layer, R3) and drops it when a character or color is written without it (a retype,
Retouch's recolor, R4, a selection's Set FG and Set BG, the Flip key) or paint is laid over it (Colors only's tint, R5,
or any stroke or fill: `unfreeze`), so a line laid over the
same typed character is laid. It's accepted from files and the clipboard (`cleanEntry`) and in a room's change
(`goodEntry`, `src/social/wire.js`) only as `true`, never as a cell by itself, and `sameEntry` tells a laid cell from a
typed one. Pins hold no mark: a laid line drawn on the base, merged onto it or flattened is pins (R11 says what the
erasers leave of one). Older files have no mark, and their cells stay characters of someone's own.

- Lives in: `src/document/editCells.js` (`isFrozen`, `isLaid`, `ownEntry`, `mergeEntry`, `cleanEntry`, `sameEntry`, `moveCells`); `fontStep`
  in `src/store/project/font.js`; `halfCells` in `src/tools/shapes.js`; `src/tools/eraser.js`; `unfreeze` in
  `src/store/project/editLayer.js` (paint over a laid cell drops its mark); `goodEntry` in `src/social/wire.js`.
- Checked by: `tests/unit/edit-cells.test.js › R1: …`; `tests/unit/social-wire.test.js` (the mark through a room's change,
  as `cleanEntry` takes it); `tests/browser/bucket.test.js › R1: …`; `tests/browser/block-chars.test.js › R1: shiftCells …`; `tests/browser/lines-columns.test.js › R1: …` (a line's paint, the base's pins);
  `tests/browser/selection-recolor.test.js › … Set FG over a frozen cell …`; `tests/browser/remap-layers.test.js › R1: a scaled cells layer's paint blocks …`; `tests/browser/merge.test.js › R1: Keep crisp
  cells …`; `tests/browser/selection-turn.test.js › R3: a frozen cell in a rotated block …` (and in an 8×8 font);
  `tests/browser/font-height.test.js › R1: …`; `tests/browser/font-height.test.js › R1: 7 → 8 → 7 with art keeps every cell …`;
  `tests/unit/edit-cells.test.js › R1: a laid cell keeps its mark …`; `tests/unit/social-wire.test.js` (the laid mark
  through a room's change); `tests/browser/eraser.test.js › R1: …` (the Soft Eraser and the Hard Eraser in pixels
  take a laid line and leave typed characters; a laid line moved; a laid cell typed over; one tinted by Colors only or
  painted over).

### R2. Paint over a character tints its ink and never picks another character. With no ink to tint, the paint shows as paint.

A character of someone's own under paint keeps its character; the paint colors the half it lies on (the top half the
background, the bottom half the foreground). A character with no ink to tint is open: in ANSI a solid or empty glyph
(a space, `█ ▀ ▄`) or one in its own background color; in Color ASCII and Monochrome ASCII one with no ink at all (a
space, or one in its own background color), `█` having ink there and staying. A layer's paint is its characters, so
over someone else's open character (a pin on the base, a lower layer's cell) it's converted with the layer's settings,
whether they're its own or the base's: in ANSI over the character's own two colors, in the ASCII styles over the
picture's pixels, as paint over a cell with no character is. A ▄ there would show the base's look in place of the
layer's, so a layer on Random painted half-blocks over a flattened drawing or an opened file, every cell of which is a
pin. In ANSI the paint over the layer's own open cells, a Half-block ▄ (a paint block, R5) among them, is a ▄ with the
paint in each half it covers; the ASCII styles convert those too. The base's own strokes are its pixels, not paint
over a cell (R7). In the ASCII styles a tinted character shows one ink, its two tinted halves folded (R8), and paint on
a layer above tints those halves, not the ink on black: the cell `coverCell` makes carries them, before the palette's
snap, and the next `coverCell` over it starts from them. Tinting the ink on black took its black for the top half, so
a soft stroke under a pinned letter lit by white below showed it #aaaaaa on the white's layer and #555555 one layer up
(Maya's F10). ANSI's letters carry theirs too (not a ▄ the paint made of a solid or empty cell, which is the layer's
paint): under a palette the layer above tinted the halves as the palette snapped them, so they were snapped twice, a
step off, and a letter the first snap brought to one color was taken for one with nothing to tint and converted. In
Color ASCII a letter on black is all ink, so paint tints the ink in both halves: tinting black for
the top half, a 5% white stroke took a light gray letter (#aaaaaa) near dark gray (#5c5c5c), where now it lightens it a
step. A letter with a background of its own keeps it under paint, the top half tinting its background and the bottom its
ink, as a pin whose two pixels differ shows them (`pinnedCell`, R8); folded into one ink, it lost its background. A
letter tinted into its own background color (solid black over it) still has its ink to tint: it carries
its halves, so the paint above doesn't take it for a cell that shows nothing (`opensToPaintAbove`, where `opensToPaint`
did), which converted the paint into dots. Only the renderer's paint over a cell asks that: Ink only and Colors only
still read a letter that shows nothing as having no ink. A layer's own letter its own paint hid is the exception
(`ownCovered`): a stroke on that layer would make it the layer's paint, so paint on a layer above converts over it too.
So the paint of two layers over a letter shows as the paint of one with both strokes in it, the letter kept, to
within the rounding of laying the paint in two passes, not one (a channel's step, which near a palette's boundary can
be the next color).

- Lives in: `Renderer.#paintOver` (`src/document/Renderer.js`), which every paint-over-cell path goes through: the lower
  group's `#composeOne` (the layer's own cells), a base pin under paint (`#paintedPin`) and the upper walk
  (`#upperCell`), and a Best match cell under the lower group's paint (`#shown`). In ANSI the last two hand an open character with no entry of the layer's own to the convert path over
  its halves (`halfColors`), and `#lookAt` follows them (R11). The predicate is `opensToPaint` in `src/lib/Cells.js`;
  `coverCell` there is the tint. `storedLookAt` (`src/store/project/reading.js`)
  mirrors it in stored colors (its `halves` the tinted halves `coverCell` carries, the lower group's paint folded into
  one ink in the ASCII styles as the renderer shows it), and Colors only (`paintStroke` in `src/store/project/editLayer.js`) uses the predicate to
  tell which of the layer's own cells become paint blocks.
- Checked by: `tests/browser/layer-stack.test.js › R2: …` (a typed space and a letter under paint, on the layer and on
  one above, in both ASCII styles); `tests/browser/incremental-cells.test.js › composeAll lays every kind of entry …`
  (the one-by-one reference converts open cells); `tests/browser/layer-stack.test.js › R2: in ANSI on CGA, paint over pinned letters …` (a sweep of letters
under paint split over two layers); `tests/unit/compose.test.js` (coverCell's tint in ANSI, and
in Color ASCII a letter's ink on black by as much as the paint, and a letter's background kept);
  `tests/browser/block-chars.test.js › R2: the report: paint on a layer with its own Random …` (a flattened drawing under
  a layer of its own Random, the Brush in ANSI), `› R2: paint on a layer that shares the base's Random …` (an opened
  file's spaces under the base's Random, then Merge down), `› R2: a layer's paint over pinned solid blocks …` (a █ and
  a ▄ keep their colors under a layer of its own Random) and `› R5: random: …` (a pinned space under the base's seed and
  its own), `› R2: in a font drawn at its own width of 7 …` (its █ measured over 7 columns, solid, so it opens to paint);
  `tests/browser/animation-build.test.js › built frames equal the still with a layer of its own characters …`;
  `tests/browser/brush.test.js › R2: in Color ASCII By shape a soft stroke over letters under 50% white …`, `…
  under solid black …` and the same By intensity, in ANSI on Random and in ANSI By shape, where the paint's layer is in the lower group (letters pinned and typed on the paint's layer, with and without a
  background; Maya's F10: the stroke on the first paint's layer and on the one above, what a copy of the letters keeps
  (`storedLookAt`), the Preview's look, a whole render, undo and redo, saved and
  opened, and Merge down of the one above into the white's).

### R3. Merge down moves each kind as itself, and nothing on the canvas changes but a soft edge, which stays paint.

A character of someone's own is completed against the look under it and written there (`completeAt`); paint is drawn
over the paint under it and stays paint; a paint block goes in as a block (where the layer under has no character of
its own there; in ANSI, where it has one, in its place, as it showed: its background goes into the paint under, as a
block written there does, R5) and its paint as paint. Only where paint would convert otherwise in its new place (`unlike`, compared
up to the layer merged into with `ROUNDING` steps of tolerance per channel, characters exact) and covers the cell whole
(both halves opaque, `freezeUnlike`) is it pinned: the paint stays, and the cell it showed is written over it
(`frozenCells`), marked frozen. A cell the paint covers only in part (a stroke's or a shape's soft edge) stays paint,
though it may convert otherwise (a character of the layer's own set, a color a step or a palette entry off): what it
showed held the colors under the paint (the picture's, or a hidden base's black), and a pin would keep them after they
changed, a gray or black border round a merged shape once the base is hidden or shown. The one exception is a vector
layer on a plugin solver that reads its neighbors, merged onto the base (`throughCells`, `readsBeside`): what it traced at
the soft edge can convert otherwise from the base's pixels (R12), so a cell there is pinned too where it would show otherwise. A vector layer merged into a
vector layer moves its shapes there as shapes, its groups whole, the shapes and groups at the top numbered to stay above
that layer's own and what's in a group keeping its own numbers (`shapesOnVector`), and only when the two layers'
character settings are the same: under other ones the shapes would convert otherwise, and there's nothing to freeze a
shape into. A merged vector layer's shapes go into
the paint at their own detail (the base layer's scale), not a grid pixel at a time, so By shape (and plugin solvers, R12) samples them as it
sampled the shapes (R7). The converter shows the pin and leaves the paint under it alone (the Renderer's `#composeOne` and `#upperCell` lay no paint of the cell's own layer over a
frozen entry; `layerOver` in `reading.js` the same). Everything else sees paint: the Preview draws the paint, the
layers above lay their paint over it as over converted paint (`#exactUnder`, `#upperCell`), so the check up to the
merged-into layer is enough, and paint written or erased in the cell (`paintEditPixels`, `putEditPixels`,
`eraseEditPixels`: every tool's one way in, Retouch and the Eraser included) drops the pin (`unfreeze`), so the paint
left converts as the layer converts paint. A frozen cell merged further down keeps its paint and its pin; merged onto the
base, its pin's colors go in and become a pin there, not the paint's. A laid cell (R1) goes as the character of someone's
own it is: onto a layer it keeps its mark (`completeAt` merges the whole entry), onto the base it's a pin, which holds no
mark. An art layer's characters are written as someone's
own, unmarked, the paint under them erased. Merged onto the base (Keep crisp cells), entries and paint become the base's
pixels, which the base snaps to the palette a pixel at a time. A half an entry leaves to the base (a typed letter's with
no background, its top half) with no paint over it isn't written: the base keeps its own pixels there, which show as
they showed (`mergeCellOf`'s `kept`). Written as a stored color instead, it shifted a palette step under a slider: the
base snaps on the graphics card, which breaks a tie between two palette colors its own way (VGA's `d7` and `ff` under
Midtones 2), and a picture's cell can show a mix of its pixels' snaps that no one stored color makes (Posterize). Where a cell would show otherwise there (`unlike`, the
same check: soft paint over a cell mixed into its colors before the snap instead of after, paint with no cell under it
that the converter picks again from the snapped pixels), it's written as it showed instead (`frozenCells`): its stored
colors as its two pixels, its character pinned.

Blend into source image (`mergeIntoPicture`) lays the layer's paint into the picture at its own detail, each picture
pixel the paint it covers weighted by area (`paintFine`), over the picture's own pixels: a cell of the converter's keeps
them under the paint, but a half where the base has its own pixels or an entry its colors, which go in as that half's
block. So By shape samples the strokes it sampled while they were the layer's, not a flat color a half, and a grid
pixel's block holds the paint's average exactly. The base reads the same pixels a little otherwise than a layer does,
so a cell can come back as a look-alike (euphio.pho: 49 of 1,920 seen cells, where flat halves changed 209). A character of someone's own (an
entry's that isn't laid, or a pin's under the layer's paint) merges exactly, pinned, as Keep crisp cells writes it
(`mergeKind`'s `own`): drawn in and picked again, a letter came back as the base's blocks and shades wherever its
characters had no letters, so a poem merged under Best match was lost; pinned, it stays a letter, and Blur on the base
still recolors it (R4). But a block element of someone's own (`▀`, `▐`, `▚`, `░`, `█`: U+2580 to U+259F, blocks drawn by
hand) is drawing in blocks, as the converter's and a shape's are: it goes in as a laid block does, below, so Blur
reaches it, and a space stays exact. One with no ink for the paint over it to tint (`opensToPaint`: a space, or a solid glyph in ANSI)
shows the paint (R2), so it goes in as paint does: an opened file's pinned spaces under strokes reach the picture, where
Blur reaches them. A frozen cell is paint (R1): its pin goes and its paint goes into the picture, as the converter's
own does, so the blocks a merge froze from a vector layer of its own characters blur with the rest. A laid block
(Half-column detail, Write block glyphs) and a paint block are the shape's: drawn into the picture as their glyph
(`drawGlyphCell`, in the drawing's font), the background mixed toward the foreground by the glyph's ink, each half's
paint laid over that half's pixels, unpinned, and picked again, so they can come back as other characters; in ANSI a
solid one (space, `█`, `▀`, `▄`) goes in as its two halves, unpinned too, so a shape's solid blocks blur with the paint
around them; in the ASCII styles, which show no halves, it's a glyph too. Picked again, a `▌` or `▐` comes back only
under By shape with them in the base's set: Best match sees each as half ink in each half (`GlyphCoverage`), as it
sees a shade, so it gives the cell one color. A wide character (its glyph is two cells wide) and anything in the letterbox merge exactly.

A vector layer directly on the base blends the same way (`mergeShapesIntoPicture`): it's the two merges above in one
undo step, with no rule of its own. Its shapes go as paint onto a cells layer put in its place (`shapesOnCells`, so a
cell the paint would show otherwise is frozen as it showed and an art layer's characters are entries), and that layer
goes into the picture (`mergeIntoPicture`). With character settings of its own its shapes can't be pressed into the
base as they show, so Keep crisp cells is the same two merges, into the base exactly (`throughCells`: `shapesOnCells`
then `onBase`, one undo step), and Blend redraws them in the base's characters, as a cells layer's own are.

No group is left half merged. Wherever a merge or Bake takes some of a vector layer's shapes, a shape in a group brings
everything in its outermost group, into the base (`pressedKeys`, where what any of it overlaps beneath comes too, as
under any shape pressed) or onto another vector layer (`shapesOnVector`). Pressed into the base or into a drawing layer,
that group and the groups in it are gone (`pressedOut`); a guide in it, which draws nothing and is never pressed, stays
a shape, out of the group, where it was. A merge that would leave such a guide more than a file keeps (stretched past it
by its groups) is refused, saying why (`afterPress`). In an animation Bake presses nothing, and keeps groups as they
are.

- Lives in: `onCells`, `onBase`, `mergeCellOf`, `shapesOnCells`, `shapesOnVector`, `unlike`, `frozenCells`,
  `freezeUnlike`, `mergeIntoPicture`, `mergeShapesIntoPicture`, `throughCells`, `bakedShape` in
  `src/store/project/merging.js`; `pressedKeys`, `pressShapes` in `src/store/project/vector.js`; `pressedOut` in
  `src/document/groups.js`; `afterPress` in `src/store/project/shared.js`; `mergeKind` in `src/document/editCells.js`;
  `drawGlyphCell` in `src/lib/glyphPicture.js`; `unfreeze` in `src/store/project/editLayer.js`; the Renderer's
  `#exactUnder`, `#upperCell` and `#composeOne` (`src/document/Renderer.js`); `layerOver` and `storedLookAt`
  (`src/store/project/reading.js`) mirror the walk; a paste keeps a frozen cell's paint
  (`src/store/project/selection.js`).
- Checked by: `tests/browser/vector-merge.test.js › Blend into source image puts a vector layer's shapes in the picture …`
  (the canvas within rounding, Blur reaching them, one undo step); `tests/browser/merge.test.js › R3: the report: Keep crisp cells under soft paint …` (Keep crisp cells on
  CGA under Best match, soft Brush and Blur strokes and a dithered vector layer above); `› R3: the report: a shape
  merged into Layer 1 leaves no border …` (the soft edge stays paint, the base shown or hidden before or after) and
  `› … keeps every cell with a palette and Levels on, the soft edges paint`;
  `› R3: Merge down of text with no background onto the base with a palette and a slider moved: …` (#201: VGA and CGA
  under Levels, Posterize, Contrast, Saturation, Brightness, Hue, Invert, and none; Keep crisp cells keeps the canvas,
  and Blend into source image the same, the letters pinned);
  `› R3: the report: Blend into source image lays a finely painted layer into the picture at its own detail`
  (euphio.pho: the picture is the paint over black pixel for pixel), `› Blend into source image reads a merged shape's
  soft edge as each grid pixel's average`, `› R3: Blend into source image keeps a typed letter pinned …` (a wide one too, a space under soft paint in as
  paint, undo bringing back the layer, the pins and the picture), `› R3: the report: Blend into source image keeps
  letters and lets the shapes' blocks blur` (a letter pinned and recolored by Blur, a frozen cell and a laid block into
  the picture, a typed block too), `› R3: the report: Blend into source image puts a shape's solid blocks and
  Half-block's in unpinned`, `› R3: Into the image takes a frozen cell's paint …`, `› R3: the report: Blend into source image in
  ASCII puts the strokes over pinned spaces where Blur reaches them` (vector-strokes-ascii.phosphor) and `› at neutral:
  the same look …` (typed blocks unpinned); `tests/browser/vector-merge.test.js › a vector layer with its own characters
  merges into the base in one step …` (the same as the two merges by hand); `tests/browser/eraser.test.js › R1: Write block glyphs lays its shades …`; `tests/unit/edit-cells.test.js › R3: mergeKind: …`;
  `tests/browser/merge.test.js › R3: the report: …` (two reports: the layer-blending file's two merges keep
  the canvas, the paint on the layer above included; the merge-dark-edge file's merge keeps the Preview, freezing
  nothing as saved (R7) and, with the shape's own characters, its frozen cells over their paint), `› Merge down of Colors only paint …`, `› a gradient shape merged down under By shape …` and
  `› Merge down of a vector layer into a cells layer puts its shapes in as paint …` and `› Merge down of a vector layer
  into the vector layer under it …`; `tests/browser/block-chars.test.js ›
  R3: the Eraser on Grid's Pixel, or paint laid, in a frozen cell drops the mark …`. Groups:
  `tests/browser/vector-merge.test.js › R3: merging down a vector layer with a group presses it as it shows`, `› R3: a
  merge that presses one shape of a group presses the whole group …`, `› R3: a guide in a pressed group stays a shape
  …`, `› R3: a merge that would lift a guide no file could keep out of its group is refused …`, `› R10: a vector layer
  merged into another moves its groups whole …` and `› R3: Bake keeps a group's records in an animation …`.

### R4. Retouch keeps a character of someone's own and recolors it; a frozen cell is paint to it.

On a drawing layer, Blur, Dodge and Burn change the layer's paint pixel by pixel, a frozen cell's paint among it (the
first pixel of it a stroke writes drops the pin, R3, so a merged shape's edge fades like a painted one; a frozen cell the
stroke doesn't change stays), and recolor its characters of someone's own a whole cell at a time, their characters kept
(Blur spreads their colors into the clear around them as a glow). A laid cell is recolored as a character of someone's
own, and the recolor drops its mark (R1): it's a recolored character now, which the Soft Eraser leaves. On the base, a
pin is someone's own (recolored).

- Lives in: `src/tools/retouch.js` (`ownCellAt`, `retouchOwnPaint`, `recolorOwnCells`); `unfreeze` in
  `src/store/project/editLayer.js`.
- Checked by: `tests/browser/retouch.test.js › R4: …` (both views), `tests/browser/merge.test.js › R4: …` (a merged
  shape's edge), and the typed-character tests in `retouch.test.js`.

### R5. Colors only makes paint of what's paint to it, and tints a character of someone's own.

The Brush's and Pencil's Colors only (and a plugin brush, whose paint is always laid so, over the layer's paint as the
Brush's is: what its `own` reads is what its writes land on, so over a character of the layer's own with ink that's the
paint over the character, not the character's colors, and a write at less than full alpha tints it that much) makes a
bare ▄ (a paint block) of each cell it reaches that shows no character (R2's predicate for the layer's own cells with colors: their
halves become paint first, `unlockCells`) and of each frozen cell, whatever its character (its paint is under it
already; the pin goes); a character of someone's own with ink keeps it and is tinted, a laid cell among them, whose tint drops its mark (R1). A cell the converter drew is paint
to it in full and gets no ▄, on the base and on any layer, whatever chooses its characters (a ▄ isn't converted, so
one would outlast a change of how characters are chosen): its character is a rendering of the pixels (R7), and the paint
becomes the character the layer's settings choose over the pixels under it (on the base the paint goes into the pixels).
Under Random that brings out the character a blank cell held in its own background color, which is Random's: a stroke on
a blank canvas shows Random's characters (the base's Random had kept a ▄ there, so the default Brush painted
half-blocks on a fresh canvas). Half-block is the way to draw ▄, and its ▄ (the Shape tool's Write block glyphs'
too) is a paint block over any cell: the character it replaces goes with its foreground, which a ▄ kept would show in
its bottom half, a whole cell where the paint drew half of one. A background of the cell's own stays, as paint under the
layer's; on the base a pinned character's block takes its background in both pixels (a ▄ pinned already, a stroke
passing back over it, keeps its halves), and a cell the converter drew keeps its halves. A block on a layer above a
character of someone's own (on a layer under it, or a pin) shows the same in ANSI: it takes the character's place, a
textured character's halves its background and a solid glyph's its own halves (`blockOver` in `src/lib/Cells.js`), where
it had shown the character's foreground in its bottom half; Merge down puts it there (R3). The Shape tool's Half-block
with Write block glyphs off lays paint, which is the layer's characters over a cell the converter drew (Random's out of
a blank canvas), and in ANSI makes a block of each cell that shows a character of someone's own on the layer in use or
under it (`ownCharAt`): R2's tint there took the whole cell from an edge on its top half (the background) and only
recolored the character from one on its bottom half, so a box half a cell up or down crossed a line otherwise. A pinned
character on the base, or a cell of the layer's own, is someone's own, as anywhere; over a character of someone's own
under the layer the paint shows as R2 has it, with no entry. A ▄ on the base (Colors only's
over a pin that shows no character, Half-block's, Write block glyphs') is made of the cell's own two pixels in every art
style, as ANSI shows them. The ASCII styles show a pin on black or in no colors at all, and a ▄ written in those colors
turned its top pixel black under paint that never reached it: stripes in the Preview.

A cell a shape covers under the layer (the topmost thing under it there is a vector layer's fill or stroke) is drawn
by the converter too and gets no ▄: a ▄ there made a stroke that crossed from the picture onto a shape switch from the
layer's Characters to half-blocks, so what a vector layer held changed how the layer above it painted. Inside an art
layer every cell is someone's own, and a blank one still takes a ▄ (`showsNoChar`).

- Lives in: `colorsOnlyCells` in `src/store/project/editLayer.js`, which `paintStroke` there calls for `blockChars: 'plain'`
  and a plugin brush for each call's writes that leave paint (`lay` in `src/tools/pluginBrush.js`; what it reads as the
  layer's own is `ownPaintAt` in `src/store/project/shared.js`, with `ownInked` there for a character that's tinted, and
  as what shows, `shownHalves` in `src/store/project/reading.js`: paint and cells both, so a write lands over what was
  read); `converted` says which cells the
  converter drew, with `showsNoChar` and `shapeUnder` there; Half-block's and Write block glyphs' ▄ in `writeBlocks`
  there (on the base both through `baseBlock`), which the Shape tool's Half-block asks for every cell with Write block glyphs on and for the cells `ownCharAt`
  (`src/store/project/reading.js`) names with it off (`apply` in `src/tools/shapes.js`); a block over a character under
  it in `blockOver` (`src/lib/Cells.js`), which the Renderer's `#upperCell` and
  `#composeOne`, `layerOver` in `src/store/project/reading.js` and Merge down's `onCells` use.
- Checked by: `tests/browser/block-chars.test.js › R5: …` (the base and a layer under Random, Best match and By shape;
  the reports: the Brush on a blank canvas under the base's Random, a layer with its own Random over a flat canvas; a
  flat shape under the layer; a second stroke on the base over a pin the first filled with one color, and a Half-block
  ▄ over a pinned character on the base, in each art style), `› with Colors only on the base, a cell that shows no character …`, `› with Colors only,
  a cell that shows no character (the black of an opened file's grown lines) …` and
  `› …with Colors only, a layer's own cell that shows no character becomes a plain ▄ …`; `› R5: the report: a Half-block
  box with Write block glyphs over a line box …`, `› R5: on the base, a Half-block box …`, `› R5: a Half-block box with
  Write block glyphs on the layer above a line …` (with Merge down and the stored look), `› blockOver: …`, `› R5: in a font
  drawn at its own width of 7 …` (blockOver over a narrow font's █ and ▀) and
  `› R5: the report: Half-block boxes over a line box …` (projects/boxes2.phosphor: the Shape tool and the Pencil, on the
  base and a layer, a half cell apart, Merge down and undo) and `› R5: the report: with Write block glyphs off …`
  (the crossings ▄s, Random's characters over the canvas, no ▄ written there); `tests/browser/plugin-brush.test.js › R5: in
  ANSI a put makes the cells Colors only would …` (a plugin brush's puts against the Brush's over the same pixels),
  `› R5: a put at half alpha over a letter of the layer's own tints it as the Brush at 50% does`, `› own reads the paint a write lands on …`, `› shown reads what shows at a pixel …` and `› a put lands over what shown
  read …`; `tests/browser/plugin-examples.test.js › Smear: red dragged
  across a typed letter leaves it a letter, tinted, with either Reads`.

### R7. The characters are a rendering of the pixels: an upper layer converts over the pixels under it.

Paint and shapes on an upper layer, where they don't tint a character of someone's own (R2), convert over the two
grid pixels under that layer: the lower group's picture with its paint, before the palette, with each upper layer below
laid over by its alpha. Not the output's pixels, which are the palette's snap of the picture and its paint: over them a
faint stroke above a soft one on the lower group came out a palette color off, and other characters, where the two on
one layer didn't. The Preview lays the upper layers over the same pixels and snaps them once (`shownCanvas`), so it
shows what the cells convert over: over the output it snapped them twice, a palette color off from the same paint on
one layer. Where the Preview shows Best match's or By shape's cells as they look (a shade one color in
both halves, R11), what's under is still the picture, not that look: over the look, a layer's paint moved above a vector
layer of its own characters mixed into other colors than it had in the lower group, and its cells changed with the
order. In the ASCII styles never over the shown character's
halves (those are ink on black, far darker than the pixels, so a faint stroke one layer up came out dark). Over a
character of someone's own there (the lower cells layer's, or an upper one's under a vector layer), what's under is the
two colors Merge down writes for it (`mergeCellOf`), which are the base's pixels once it's merged: its background over
its foreground, a half with no color of its own keeping what's under it, and in Color ASCII a character with no
background its ink in both, unless it's over a pin that shows one (R8), which it keeps. Over the picture under it instead, a white circle's soft edge over a red block converted to
gray, and merging the block's layer turned it pink. In ANSI,
under a character of someone's own (a pin, the lower cells layer's), the Preview shows the character's look (R11), so
that's what's under: its halves, not the two pixels the base stores under it (its background over its foreground). A
circle's soft edge over an opened file's red box lines mixed into black on every top half and red on every bottom one,
olive and black stripes by turns. An upper cells layer's character of its own under a vector layer is the same: the
shapes convert over its look (in ASCII, its merged colors), with the layers between laid over it by their alpha as over a pin's, not the picture
under that layer, which has no pixels of it. A white ellipse's soft edge
over such a layer's logo, on a black picture, showed a black ring, and merging the layer into the base took the ring
away. A vector layer right on the base draws its shapes into the converter's input, so
there each cell a shape takes holds the pin's look in place of its two pixels (each half the background and foreground
mixed by the glyph's ink in it), before the color settings, as the pixels would be; Merge down and Bake press them
into the base over that look, so nothing changes. Right on the base means in the whole stack, eyes aside: the lower
group is the whole stack's, and a hidden layer is only left out of it (`lowerGroup`'s `shows`). A new drawing
has one working scale, which its picture is processed at and its base, every cells layer's paint and every vector layer
share: the picture's own pixels a grid pixel, at most `MOST_SCALE` (4: one picture pixel to each of By shape's samples)
and at least `LEAST_SCALE` (4: a smaller picture enlarged to it pixel for pixel, so vector shapes keep detail inside a
grid pixel; one with fewer pixels than the grid in whole grid pixels, each the picture's pixel under its center), within the largest layer size (`prepare`'s `natural`). So a vector layer draws the same
pixels right on the base or above a cells layer, and moving or hiding a cells layer under it changes none of its
characters. A file saved with scales of its own keeps them: there a vector layer right on the base draws at the base's
scale and one above at the paint's, so a cells layer moved under one (or hidden there, had the group followed the eyes)
redraws its strokes at another scale, as other characters. The lower
group's own paint converts over the picture the same way, under Best match too: the character Best match picked from
the picture alone isn't someone's own, so paint over it is converted, not a tint (R2), and a layer's paint gives the
same cells in the lower group and above it. Under Best match each half of paint mixed into the picture snaps to its
nearest palette color before the character is picked (paint isn't dithered), so flat paint is that color, solid, and
not two colors in a shade. Under By shape (and plugin solvers, R12), which matches finer samples of the picture
(4 × 8 a cell), the layer above matches the same samples with the layers between and its own pixels laid over them
(`#fineUnder`), so a photo's detail under soft paint counts there as it does on the lower group; where the picture has no
samples (the lower group isn't By shape or a plugin solver) the two pixels stand in. Its own pixels are sampled as finely as they're drawn
(`#samplesAt`: a vector layer's shapes, and a cells layer's paint, which `#paintOver` is handed), so a picture added to
the layer, a block pasted on it or a shape merged into it keeps its detail there, as it would on the lower group; a
brush's paint, a grid pixel at a time, samples the same as its two pixels. An upper vector layer draws its shapes at the paint's
scale, and Merge down draws them into the paint as they are, so By shape (and plugin solvers, R12) samples the merged paint as it sampled the
shapes, and the Preview, which shows a grid pixel of paint as its block's average, shows them as it did. So the ASCII view says what the Preview shows, and paint
merged down converts to what it converted to above, except for the converter's own differences (a palette snapped at
another step, dither error, By shape's finer samples), which R3 freezes. The lower
group's paint, the base's own pixels and the layers the Preview and the Number palette lay over the picture are
laid over it in the page, as `mix` lays an upper layer's paint, never by the canvas's own blend: a canvas holds a
see-through pixel premultiplied and rounds the blend its own way on each kind of CPU, so a soft edge that came out
halfway between two palette colors snapped to one on a Mac and to the other on Linux.

- Lives in: `layOver` (`src/document/Renderer.js`), for the lower group's paint (`#drawLayerArea`, and again over the
  dither, `#ditherUnder`), the base's own pixels (`#drawBase`) and the upper layers in `shownCanvas` and `countCanvas`; the working scale, `prepare` (`src/lib/ImageProcessor.js`) and `ensureLayer` (`src/store/project/rendering.js`:
  a new drawing's paint at the base's scale, a rescale taking both); `lowerGroup` (`src/document/layerInfo.js`), with its `shows` from `ProjectStore.lowerGroup` and
  `FrameBuilder.prepare`; `Renderer.#pixelsUnder` and `#fineUnder` (`src/document/Renderer.js`), used by `#upperCell` for shapes and
  for `#paintOver`'s convert path (its snap under Best match), with `pictureUnder` for the lower group (`#shown`, a
  resolved cell under paint); the picture under a converted cell is `#lowerPx`'s, from `#underData`; the look under a character of someone's own
  comes from `composeUpper`'s reader (`#lowerPx`; in ASCII the lower cells layer's merged colors, `mergedColor` and
  `#lowerOwn`), and `#fineUnder` steps aside there; an upper layer's, which
  `#lowerPx` doesn't see, is its halves (in ASCII, `mergedColor`'s) where it's drawn with the layers since laid over (`#look`, `#laidOver`), for
  `#upperCell`'s and `#ditherLayer`'s shapes and a plugin solver's whole solve (`#solveUpper`, by `#lookUnder`, R12); on the bottom, `ShapeLayer`'s
  `#looks` (in `#draw` and `pressed`, turned on by `lookUnder` in ANSI), which draws a cell again when its pin changes
  alone (`#pinsChanged`), and `writeBaseCells` composites again after its pins; `storedLookAt` (`src/store/project/reading.js`)
  tracks the stored pixels under the same way.
- Checked by: `tests/browser/layer-stack.test.js › R7: …` (faint red over white, in Color ASCII by intensity and By
  shape and in ANSI; a faint stroke over a soft one on the lower group, the same as their composite painted on it, cells and the
  Preview, in both ASCII styles and ANSI on Random, on CGA and VGA, Dither 0 and 3; the report's file; a soft edge over pinned blocks, on a layer above or on the base, then Merge
  down; a pin changed alone under a shape, and its undo; the report `projects/vector-edge-over-pins.phosphor`; the report
  `projects/vector-strokes-ascii.phosphor`, a cells layer hidden under a vector layer; the report
  `projects/euphio-blacktype.pho`, a vector layer's edge over an upper cells layer's characters, Merge down changing
  nothing, with Dither 0 and Floyd–Steinberg; and in both ASCII styles a shape's soft edge over a block of characters,
  on the lower group's layer or one of its own, the same before and after the block's merged, and in Color ASCII
  over a pin that shows a background, a letter with none); `tests/browser/matrix.test.js ›
  vector-over-characters` (the report and an ellipse over a block, in ANSI and both ASCII styles, the pictures locked); `tests/browser/paint-scale.test.js ›
  R7: moving a cells layer under a vector layer …` (one scale for a new drawing's layers, and the rule's cases);
  `tests/unit/layer-info.test.js ›
  lowerGroup: a hidden layer is left out of its part …`; `tests/browser/layer-hide.test.js › a cells layer with no paint
  hides and shows …`; `tests/browser/merge.test.js › R7: under By shape …` (soft paint over a photo
  merges down with nothing frozen) and `› R3: the report (as saved) …` (a shape merged into an upper By shape layer,
  nothing frozen); `tests/browser/layer-chars.test.js › R7: By shape on a picture added as a layer …` (the same
  characters on its own layer as in the lower group) and `› R7: under Best match paint on an upper cells layer …` (half
  paint snapped, the same in the lower group and above); `tests/browser/layer-stack.test.js › R7: the report: moving a vector layer with characters of its own under a cells layer …`,
  `› R7: flat paint shows as its nearest palette color …` and `› R7: paint on a cell's bottom half alone …`
  (Layer 1 moved above a vector layer of its own By shape, the cells and the Preview unchanged);
  `tests/browser/char-choice.test.js › R7: paint under Best match shows as its palette color …`;
  `tests/browser/layer-stack.test.js › R7: the lower group's soft paint lies over the picture as mix() lays it …` (every
  step of alpha over a gradient, against `mix`); `tests/browser/matrix.test.js` (its pictures, made on a Mac, match on
  Linux).

### R8. Color ASCII is ANSI in spirit: a character of someone's own keeps its background, on the base too.

Color ASCII converts the picture to ink on black, but a typed cell with a background shows it, in Color ASCII as in
ANSI. The base holds a cell as two pixels and a pin, so a pin in Color ASCII shows its two pixels as background and ink
where they differ or the pin is backed (`pinnedCell`), and Keep crisp cells writes a cell that shows a background (its own, or a pin's under
it) as its two colors, so the look survives the merge. Two pixels of one color show as that color's ink on black: what a
converted cell is, what Merge down wrote before pins kept a background, and what Set FG on the base writes (the base
can't easily be given a background by hand; a merge gives it one). A cell on black stays on black: the paint over it
is folded into its ink (the ink tinted in each half, averaged, as it showed) rather than laid over each pixel, which would
make them differ. A pin whose top pixel is black is on black too: black is no background in Color ASCII (`coverCell`). A cell whose
character is its own background's color (a space on magenta, a `▄` on its own gray: a plain colored box) has two pixels
of one color as well, so its pin is marked backed (the base's records' `backed`): its top pixel is a background even
where the bottom is its color, and it stays a box. Unmarked, it merged as that color's ink on black: a space went black
and a `▄` lost its top half (the report, `projects/euphio-blacktype.pho`, in Color ASCII); a drawing merged before the
mark keeps its pins unmarked. Merge down and Into the image mark a character of someone's own whose background (its own, or a
backed pin's under it) isn't black, in any style, so Color ASCII shows it after a switch; a character typed on the base
with a background, a cells layer's block landing there and an art file opened onto it are marked the same way, and
Flatten onto the base in Color ASCII marks every cell that showed a background. A paint block and a frozen cell are
pixels and aren't marked. Paint on the base over a pin drops the mark (painted to one color it's that color's ink on
black, as `coverCell` brings a letter with a background on a layer to one color; while its pixels differ it shows its
background anyway), as Erase and Set FG on the base do (Set FG writes ink on black); Ink only keeps the background and
the mark; the same character written over it with no word either way keeps it, and another drops it. The
mark goes where the pin goes, as R15's does: undo, a move of lines and columns, a resize and a layout, the project file
and a room's base, copy, turn and paste on the base. Under a palette (CGA, VGA, a Custom color list, Limited count) a cell's ink, the average of
its two halves, is snapped to the palette's nearest color, rounded first as a mixed color is and a tie going to the
first, as the base's own pixels snap: averaged and left as it was, white over light gray showed #d5d5d5 on CGA while the
cell kept its bottom half's index, and the `.ans` wrote light gray. So a cell shows a palette color and its index is the
one an export writes, the converter's, a pin's and a tinted one's alike (Flatten keeps the palette). Blend into source image is the exception: it draws a typed cell into the picture as its
glyph (R3), and the converter's cells are ink on black, so the background goes into the picture's pixels and the cell
comes back as ink on black.

- Lives in: `pinnedCell` in `src/lib/Cells.js`, used by `Renderer.#onBase` and `#lookAt` (a backed pin's mark read by
  `#backedAt`); the mark in `src/document/baseRecords.js` (`backed`, `isBackedPin`), set by `mergeCellOf`,
  `writeOnBottom`, `landOnBottom`, `flattenDrawing` and an art file's `writeBaseCells`, dropped by `dropIndexes` (paint),
  `recolorCells` and the Eraser's; the ink's snap in `buildCell` there, handed
  the palette by every caller (`coverCell`, `buildCells`, the Renderer's); `baseLook` (`src/store/project/reading.js`)
  completes an entry against such a pin, backed or with two pixels that differ, with its background; `mergeCellOf` (`src/store/project/merging.js`) writes the
  pixels, a pin's under paint on black too (`onBase`).
- Checked by: `tests/unit/compose.test.js › R8: …` (a backed pin of one color too); `tests/unit/base-records.test.js ›
  … R8, a pin marked backed goes where the pin goes`; `tests/browser/merge.test.js › R8: …` (the report's file, and a
  typed cell with and without a background, and Set FG's two equal pixels; a space and a `▄` on a background of their own
  color merged in Color ASCII and in ANSI, through Undo, Redo and the project file, moved, turned, then Ink only, Set FG
  and Erase on them; Into the image, and paint on a backed letter); `tests/browser/flatten.test.js › R8: …`;
  `tests/browser/matrix.test.js › vector-over-characters` and `tests/browser/plugin-render.test.js` (Euphio merged into
  the base in Color ASCII changes no cell); `tests/unit/cells.test.js › Cell model …`
  (the ink's snap, its rounding and a tie); `tests/browser/art-files.test.js › R8: Color ASCII on CGA shows a palette ink
  …` (By intensity and By shape, a pin, a letter tinted on its own layer and on one above, a vector layer of its own
  characters, and the `.ans` written cell for cell as it shows); `tests/browser/merge.test.js › R8: the report: Keep crisp
  cells in Color ASCII on CGA keeps letters tinted by soft paint …` (Maya's F13) and `› R8: Keep crisp cells in Color
  ASCII keeps letters under soft paint of every strength …` (CGA and VGA, By shape and By intensity).

### R6. The pixels as they look draw a layer's cell only where the pixels can't show it.

What the fills and the Wand read (`pixelsAsSeen`, R11), and the Preview with Pixels on, draw the cells of the layers
over the pixels. A cell that's paint in the current style (a paint block outside ANSI, a frozen cell) isn't drawn: its
paint is already the pixels. The Preview as a preview draws every cell (`shownCells`) as the ANSI view shows it, two
halves a cell (`halfColors`), so this rule isn't its.

- Lives in: `ownIndexes` (`src/document/editCells.js`), with `ownEntry`; the Preview's in `updateOverlay`
  (`src/composables/usePixelPicture.js`).
- Checked by: `tests/browser/look-read.test.js › R6: a paint block in Color ASCII and a frozen cell read as their paint …`
  and `tests/browser/pixel-overlay.test.js › R6: in Pixels, a paint block …`; the Preview's two views by
  `pixel-overlay.test.js › a preview finds no layer's cells …` and `tests/browser/animation-playback.test.js ›
  the Preview draws the cells shown …` and `› in Pixels …`.

### R11. A character on the base looks as the ANSI view shows it; what's stored stays its two pixels; fills, the Wand and a built frame read the look.

The base holds a character of someone's own as a pin and two pixels: its background the top one, its foreground the
bottom one (`writeBaseCells`), whatever the character is. An art layer's cells are drawn the same way. Shown as they
are, every such cell is its background over its foreground: a `█` is half a cell, and a line of `█ ░ ▒ ▓` a row of
dashes. So each one's look is drawn over those pixels: the cell the ANSI view shows there, at pixel scale.
Per half, its background blended toward its foreground by the ink the glyph has there (`halfColors`, as the Preview
draws a cell and `#showResolved` Best match's). The Preview with Pixels on draws the looks over the pixels. `█` is solid, `▓ ▒ ░` are three quarters, a half and a quarter of the way, `▐ ▌` a half (a grid pixel is a
column wide, so it can't split sideways), `▄` as it was, a thin character faint. The cell is the one the art style
shows (`pinnedCell`: R8's background in Color ASCII, white on black in Monochrome ASCII).

Display only. The output, the cells, saved files and exports hold the two colors as before. The Eyedropper and the
drawing tools read and write those (`shownCanvas`, the base's own pixels), not the look: the Eyedropper on a gray `▒`
picks one of its two colors, and the Brush on the base over a `█`'s upper pixel changes its background, which doesn't
show. The Paint Bucket, the Gradient (through the Bucket's area) and the Magic Wand in pixels read the look
(`pixelsAsSeen`), with the characters of the layers above drawn as their cells (R6): a fill covers a cell of spaces whose two colors differ whole, stays inside a block of `░`, and stops
at text typed on a layer above. With All layers off, a fill on the base reads the base's own look (its pixels, its pins
as they look: `baseLook`), and one on a cells layer that layer's paint over its own characters as they look, so a `█`
or a colored space it holds, which isn't a wall, is its color there and not clear (`ownPixels`, `src/tools/bucket.js`).
What a fill writes is still paint.

A pin an eraser leaves black is a black space. When the Hard Eraser in pixels or the Soft Eraser (both
through `eraseBasePixels`, as the Wand's Delete on Grid's Pixel is) leaves both of a pinned cell's pixels black, the pin
becomes `' '` with no indexes, which is what the Hard Eraser in whole cells leaves (`eraseBase`). It looks the same,
black on black, and the file no longer keeps a character no one can see: it's saved, and sent to a room, as a space. It
holds for every pin, a laid line's (R1) among them. A pin left partly colored (a soft stroke's edge, one of its two
colors erased) keeps its character.

What's over the character counts, bottom to top, as the cell itself is laid (`#composeOne`, `#paintedPin`,
`#upperCell`), so the look stays the ANSI view's cell while that's still the character:

- **Paint on a layer above** (the lower group's, an upper cells layer's) tints the character as the ANSI view tints it
  (`coverCell`, R2): it goes into the cell's two colors, each snapped as paint is, and the glyph's ink blends them
  again. Over a solid or empty glyph that's a `▄` with the paint in the half it's in; over a shade or a letter the
  paint is in its background (upper half) or foreground (lower half) and shows through the whole cell by the ink. The
  blend itself is never snapped: a shade's mix isn't a palette color, and the first trace of paint (a soft stroke's
  edge) would turn it into one, a hard ring round every stroke. Where the paint doesn't tint the character but is
  converted over the cell's two pixels (R2: in ANSI an open character with no entry of the layer's, in the ASCII styles any), the look is the character it converts to, as the ANSI view shows it. The two pixels
  aren't shown: under a space they're its background over its foreground, so soft paint over an opened file's spaces
  showed as horizontal stripes.
- **A paint block over it** (a Half-block's `▄`, R5) takes its place, as `blockOver` has it: a solid glyph's own
  halves, a textured character's background in both.
- **A frozen cell over it** (R3) is its paint, and the pixels show.
- **A shape reaching the cell** takes it, and makes it a rendering of the pixels under it (R7), which in ANSI are the
  look's halves with the shape over them: under the lower group's shapes the pin gives way (`pinAt`) and the pixels
  show, the look drawn into them; under an upper vector layer's, those halves with the shape and what's above it over
  them show, snapped.
- **An upper art layer's character** has a look of its own, of the cell `#upperCell` builds there.
- **A hidden base** has no pins. A layer's own characters aren't pixels at all: they're drawn as their cells (R6),
  over whatever is under them.
- **A frame built for playing** has the looks in its output (`FrameBuilder.build`), and the ghost dims an inherited
  cell toward the base's look where it has one (`baseLook`), not toward its two pixels.

So for a character on the base the look is, to the pixel, the cell the Preview draws there, soft paint over it
included.

The looks are one image the output's size (`looksCanvas`), see-through but in those cells. It's kept, and worked out
again only over the cells made again since (`#looksDirty`, marked by `composite`, `updateCells`, `composeAll` and
`composeUpper`: every way a cell is made), so a redraw is one more `drawImage` and an edit costs its own cells. A large
rect walks its pins, not its cells (`MOST_ASKED`): asking a cell for its pin makes a key, several times the cost of
reading one.

- Lives in: `looksCanvas`, `#lookAt`, `#lookPainted` and `baseLook` (`src/document/Renderer.js`); a pin erased black in
  `eraseBasePixels` (`src/store/project/baseLayer.js`); drawn by
  `drawPicture` and `drawVeil` (`src/composables/usePixelPicture.js`, for the Preview with Pixels on) and
  `FrameBuilder.build`; read by the fills and the Wand through `pixelsAsSeen` (`src/store/project/reading.js`), with
  the layers' cells (`ownIndexes`, `src/document/editCells.js`).
- Checked by: `tests/browser/pixel-characters.test.js › R11: …` (the report's file; a character written, written over
  and undone; paint over one on the layer above and on one above that, as the ANSI view tints it; on a palette, faint
  paint that leaves a shade as it was; an opened ANSI file under soft strokes, each cell as it looks; soft paint over spaces with no ink in both ASCII styles and under a layer of its own characters, with no
  stripes; a Half-block `▄` over a character; a `█` under a layer with its own characters; shapes; a hidden base; both ASCII styles;
  a palette with Best match; art layers above and in the lower group; a built frame; the ghost; the looks asked for again,
  asking no cell), and `tests/browser/look-read.test.js › R11: …` (spaces of two colors filled whole in both views,
  as in 022.xb; a `░`, a letter and a `█` filled whole with no leak; a `▀` by its top halves; the base's own look with
  All layers off; a layer's own `█`, `▓` and colored spaces holding a fill with All layers off; a fill on the base
  stopped by characters typed on a layer above, and running
  under them with All layers off; the Wand selecting what the fill fills). Timed by `tests/performance/preview.bench.js`.
  A pin erased black: `tests/browser/eraser.test.js › R11: a pin left partly colored keeps its character …` and
  `› R11: the Soft Eraser on the base …`, with `› R11: on the base a laid line's pin …` (the Hard Eraser in pixels, and
  the Soft Eraser).

### R9. A layer's change redraws what's over and under it, and changes nothing of theirs.

The views show one grid of cells, each a character and two colors, so the layers are composed into it: a shape drawn,
moved or deleted works out again the cells it covered, for the whole stack. That's all it does. It writes nothing on
another layer, and what it redraws over is the other layers as they are now.

An upper layer's redraw lays the upper layers over `lowerCells` as they stand (`recomposeUpper`, with pixels or, past
a quarter of the grid, every cell). It never goes through `applyEditCells`, which makes `lowerCells` again from
`renderedCells`: those are the last full render's, and paint laid on the lower group since is in the output and in
`lowerCells` (`updateCells`) but not in them. The report: with base, Layer 1 and a vector layer above it, a shape
dragged past a quarter of the grid made Layer 1's brush strokes vanish until the next render. `applyEditCells` is for
after `renderedCells` was made (`render`, `rebuildCells`).

- Lives in: `recomposeUpper` and `layUpper` in `src/store/project/rendering.js`; `redrawRects`
  (`src/store/project/vector.js`) and `commitEdit` (`src/store/project/history.js`) call it.
- Checked by: `tests/browser/layer-stack.test.js › R9: …`.

### R10. Which shape is over which is its vector layer's place first, then its number; a shape stays on its layer.

A shape's or group's `z` orders it among its siblings: top-level shapes and groups are numbered across every vector
layer, and what's in a group is numbered within that group. A record on a lower layer can have a higher `z` than one on
a layer above it, and records in different groups aren't compared by `z` at all. So `stacked(shapes)` alone is not the
order they show in. Everything that asks what's on top or underneath asks `stacked(shapes, project.shapeRank)`, of the
leaves `resolveGroups` gives (their `z` counts each one's place on its layer, through its groups; `placedShapes`) or of
one level's records: a click and a box (`shapeHits.js`), the Node tool's box, Join's and Add/Subtract's bottom shape, a
copy's order, Select all, the Keys panel's place. Bring forward and Send back step only past a shape on the same layer
(past one on another layer the press showed nothing). Merge down between vector layers numbers every shape and group at
the top again in that order, so the moved ones stay over the layer's own; what's in a group is numbered among its
siblings, and keeps its number.

A shape's `layer` field says which vector layer it's on (none: the first one, `'vector'`), and anything that builds a
shape's record again from parts must carry it: the Shape tool's drag and an art layer's drawing read back
(`setArtContent`) each dropped it once, and the shape jumped to the first vector layer. `withShape(shape, changes)` on
the stored shape keeps it; a record made from scratch needs `layer` named. VECTOR's selection is on the picked
layer: a click, a box, the Node tool, the right-click and Select all reach that layer's shapes alone, picking another
vector layer lets go of the selection, and one brought back on another layer (an undo) picks that layer.

- Lives in: `shapeRank` (`src/store/ProjectStore.js`), `stacked` (`src/document/shapes.js`), `src/lib/shapeHits.js`,
  `restackShapes`, `joinShapes`, `combineShapes`, `setArtContent` (`src/store/project/vector.js`), `resolveGroups`
  (`src/document/groups.js`), `reachable` (`src/tools/vselect.js`), `followLayerPick` (`src/store/WorkspaceStore.js`),
  `src/tools/vshape.js`, `shapesOnVector`
  (`src/store/project/merging.js`).
- Checked by: `tests/browser/vector-render.test.js › R10: …`; `tests/browser/art-layers.test.js › R10: …`;
  `tests/browser/vector-picked-layer.test.js`;
  `tests/browser/merge.test.js › Merge down of a vector layer into the vector layer under it …`;
  `tests/browser/vector-merge.test.js › R10: a vector layer merged into another moves its groups whole …`.

### R12. A plugin solver is a kind of By shape: it sees the neighbors in the picture, through paint and on an upper layer.

A layer whose Choose characters is a plugin's solver ([plugins.md](plugins.md#writing-a-solver)) is sampled as By shape is:
the same 32 samples a cell, the same Bayer nudge, the same finer samples under an upper layer (R7), the same set, palette
and style holding its answer. So every rule here that says By shape covers it ("By shape (and plugin solvers, R12)").
What differs is what it may read. Over the picture, on the lower group, a solver reads the samples of the cells within its
`reach` (pass 1) and pass 1's characters within it (pass 2, the `refine`). Through the lower group's paint it reads the
same, the paint over the samples of every cell it reads: each cell within what it reads (reach, twice that with a pass
2) of a cell the paint changed takes the answer with the paint there, so an outline is traced around a stroke, on the
cells beside it too, and a stroke redraws the cells within that distance of it. On a layer above the lower group (a
vector layer's shapes, a cells layer's paint) it reads the same: the layer is solved whole for each walk over it, over
the box of the cells it converts grown by reach (twice that with a pass 2), each cell's samples its shapes or paint over
what's under them as R7 has them (a vector layer's over an upper layer's character of its own: the character's look,
in ASCII its merged colors, `#lookUnder`), so an outline drawn on its own layer is traced as it is on the lower group, and a
change there redraws the cells within that distance of it, as the lower group's area grows. The cells the layer draws in
take its answer, and a cell within reach of them takes it only where it's one of the solver's own characters (`chars`): a
line it traced there (`#besideLine`). An edge on a cell's border is traced on its darker side (Outlines), which for light
paint over a dark picture is the cell beside it; everywhere else a cell beside them stays what the layers under it made,
as with any layer. Floyd–Steinberg's
error is carried by pass 1's walk only; pass 2 has none, and an upper layer on a solver carries none (`#layerFloyd`).

The consequence is R3's. Paint merged onto the base is the base's pixels, which a solver reads as it read the paint, so
a cell of it converts as it did, but for the converter's own differences (a soft edge's samples, a palette snapped at
another step). A vector layer on such a solver merged onto the base is pinned wherever it would convert otherwise, its
soft edge too (R3's exception), so its traced edges stay as they showed. A layer's lines beside what it draws go in the
same way (`besideCells`): checked with what it draws, and where they'd show otherwise, frozen (a pin on the base, a
character of its own on a cells layer where no paint covers the cell).
Merge down pins exactly those cells (`unlike`, `freezeUnlike`, R3) so the canvas stays as it showed, as it does for By
shape's finer samples. A solver that throws, or whose plugin is gone, off or doesn't do the style, is By shape for the
layer (a stand-in), and so the same rules.

- Lives in: `resolvePlugin` and `pluginMatcher` in `src/lib/PluginSolve.js` (`alone` is the own-cell case, and `origin`
  tells the solver the cell's place in the drawing); in the Renderer, `#resolveShapes` (the lower group: reach, pass 2,
  `resolvePluginBy`), `#resolvePainted` (paint over the picture, the cells within reach of it), `#solveUpper` and
  `#withinReach` (an upper layer solved whole for a walk, and a partial walk grown by what it reads, with `#lookUnder` for
  an upper layer's character under a vector layer), `#besideLine` and
  `#touched` (a line beside what an upper layer draws, and a whole walk visiting those cells), `besideCells` in
  `src/store/project/merging.js` (Merge down keeping them), and `#upperChar` /
  `#pluginCell` (a cell alone: a solver of reach 0 with no pass 2, or a cell outside the walk's box).
- Checked by: `tests/browser/plugin-render.test.js › R12: Merge down under a plugin solver keeps what it showed` (a
  white rect on Layer 1, its edge traced, merged onto the base: the canvas is the same and no cell needs a pin; unlike
  R3's tests it merges the paint onto the base and checks the pins), and in the same file `› R12: through
  paint, on the lower group or an upper cells layer, the solver reads its neighbors and their paint`, `› R12: Outlines
  traces a light paint on a layer of its own on every side, in ansi, and Merge down keeps it` (and in colorAscii, and a
  shape on a vector layer), `› R12: through paint, a solver with a pass 2 draws two strokes as a whole resolve does`, `› R12: on an upper vector layer the solver reads its
  neighbors and pass 1's characters, as in the lower group`, `› R12: on an upper vector layer the solver reads an upper
  cells layer's characters as they look (in ASCII, as they'll merge), so Merge down of that layer changes nothing` (the
  report `projects/euphio-blacktype.pho` on Outlines, in ANSI and both ASCII styles), `› R12: a shape moved on an upper vector layer redraws the
  cells within reach of it, as a whole walk would`, `› R12: Merge down of an upper vector layer under a plugin solver
  keeps what its cells showed, their traced edges too`, `› R12: Outlines traces a star on its own
  vector layer in Monochrome ASCII, as on the base, and Merge down keeps every cell`, `› a stroke recomputes only the grown area, and the result
  equals a whole resolve` and `› a solver keyed on the cell's col and line draws an upper layer as it draws the lower
  group`.

### R13. In Monochrome ASCII, paint on the base takes the pins it lands on.

Monochrome ASCII shows every pin as its character in white on black, so R2's tint has nothing to show there: a pinned
character under the Brush stayed as it was, and a drawing whose every cell is a pin (Flatten's Draw on top, an opened
ANSI file) took paint nowhere but its pinned `▄`s. So in Monochrome ASCII, paint laid on the base (the Brush, the Paint
Bucket, Gradient, a Shape's fill, Retouch) and the Eraser's black in pixels (Grid's Pixel, or Soft) take the pin of every
cell they reach, a part-covered one too, and the cell converts from its pixels again. As the pin goes, the cell's two
pixels take its look (the halves the Preview drew for it, R11) in place of the background over foreground it was
stored as, and the paint lands on that: a half the paint misses shows as it did. Left bare, a pinned space's black over
white showed as bands along a soft stroke's edge. A cell written onto the base with no colors of its own (the Brush's
`▄` from Colors only over a cell it reaches) takes the same: Monochrome ASCII's look of a base cell is its character
alone, so the `▄` went in black, and a soft stroke over white painted before drew a black rim. A pinned `▄` that's pixels stays: outside ANSI it's pixels already (`Renderer.pinAt`), and it keeps what ANSI
shows (Colors only pins one). One that's a character (R15) shows as `▄`, so it's taken like any pin. The ANSI view's Hard Eraser still leaves a pinned space, and writing cells still pins.
The other styles show a pin's colors, so there the pin stays, recolored (R2, R4, R8). The pins go as part of the edit,
so Undo brings them back.

- Lives in: `takePins` (`src/store/project/shared.js`), called by `paintEditPixels` (`src/store/project/editLayer.js`)
  on the base and by `eraseBasePixels` (`src/store/project/baseLayer.js`); `colored` in `writeOnBottom`
  (`src/store/project/editLayer.js`).
- Checked by: `tests/browser/brush.test.js › R13: …` (the report's file, `projects/ascii-pinned-paint.phosphor`: a
  drawing flattened onto the base, every cell pinned; the Brush and the Eraser in Monochrome ASCII, a half-covered cell
  keeping its look in the other half, a soft stroke over white painted before staying white, a pinned `▄` kept, Undo,
  and ANSI and Color ASCII keeping their pins).

### R14. Without iCE colors, only a character of someone's own blinks.

In a 16-color drawing with iCE colors off, a bright background (8 to 15) is DOS's blink bit: the cell shows on the
dark color under it, its letter blinking. Paint and the converter's cells put a cell's top half in its background, so
the first build made every bright color painted into a top half blink, and a solid bright area dark. A cell blinks only
where its character is someone's own: a pin, an entry `ownEntry` says is one (R1) on a cells layer that shows, or an
art layer's character. Every other cell is written as a DOS editor writes it, the bright color in the foreground
(`paintCell`): a half block whose other half isn't bright turns over (`▄` to `▀`), a cell all in one bright color or a
space on one is a `█` in it, and what can't be written so (two different bright halves, a converter's character on a
bright background, a font with no `▀` or `█`) keeps its shape on the background's dark color. The cells themselves keep
their bright backgrounds: this is how the ANSI view draws them and how every export writes them, so turning iCE colors
back on (one undo step, `setIceColors`) shows the drawing as it was. Ownership is asked by position, not by which layer
is on top: paint laid over someone's character on a lower layer is still theirs, a `▄` pinned on the base (Half-block,
Colors only) is someone's own as every pin is, and a frame that isn't showing doesn't count its art layers' characters.

- Lives in: `paintCell` (`src/lib/blink.js`), asked by `steadyCells` (`src/store/project/reading.js`), which the ANSI
  view (`steadyShown` in `src/components/AnsiEditor.vue`), `exportFile` and `animationCells`
  (`src/store/project/document.js`) all go through; `blinkCell` blinks what's left.
- Checked by: `tests/unit/blink.test.js › R14: …` (each case of `paintCell`); `tests/browser/ansi-blink.test.js › R14: …`
  (paint over a top half and a whole cell beside a typed character: the cells kept, what's drawn, the `.ans` written,
  and Undo); `tests/browser/art-files.test.js` (a file's blink, pins, exported byte for byte).

### R15. A `▄` pin is its cell's two pixels, unless it's a character.

A `▄` pinned on the base is mostly the picture's two halves as ANSI shows them: Half-block's paint blocks, Colors
only's, a merge's frozen cell. Outside ANSI those convert like the rest of the picture (R1), so the first build treated
every `▄` pin that way, and Keep crisp cells in Monochrome ASCII turned the Half-column detail circle's `▄`s into `@`,
`*` and the like: a shape's laid `▄` and a typed one are characters of someone's own (R1), and stayed `▄` on the layer.
The base's records now mark which `▄` pins are characters (`chars`): a laid or typed `▄` merged onto the base, a `▄`
typed or written there with colors of its own, a pasted one that was marked. A marked `▄` shows as `▄` in every
style. A paint block, a frozen cell and the base's own block (`baseBlock`) aren't marked. Writing `▄` over a marked `▄`
with no word either way (a recolor, a flip) keeps the mark; any other character drops it. The mark goes where the pin
goes: undo, a move of lines and columns, a resize, the project file and a room's base, copy and paste on the base.
A format's layout scaling the base to a box (`scaledPins` in `src/document/baseRecords.js`) moves the unmarked `▄` pins
with the pixels, as a resize does, and leaves the marked ones and every other character in their cells. A
file from before the mark has none, so its `▄` pins are pixels as they were. Monochrome ASCII's paint takes a marked
`▄` as it takes any pin (R13).

- Lives in: `chars`, `isCharPin` and `scaledPins` (`src/document/baseRecords.js`, with `withPins`' `glyph`); `#pinOf`
  (`src/document/Renderer.js`); `onBase` (`src/store/project/merging.js`); `writeOnBottom` and `baseBlock`
  (`src/store/project/editLayer.js`); `takePins` (`src/store/project/shared.js`); `shiftBaseCells`
  (`src/store/project/baseLayer.js`); the base's copy, turn and paste (`src/store/project/selection.js`,
  `src/lib/clipboardBlocks.js`, `src/composables/clipboard.js`); `applyBase` (`src/store/project/sharing.js`).
- Checked by: `tests/unit/base-records.test.js › … R15 …` (the mark set, kept, dropped, moved, saved and read back only
  beside a `▄`); `tests/browser/merge.test.js › R15: the report: …` (Keep crisp cells in Color ASCII and Monochrome
  ASCII keeping a laid and a typed `▄`, Half-block's still pixels, Undo, a style change, and `▄` typed on the base);
  `tests/browser/remap-layers.test.js › R15: a scaled base's ▄ pins …`.

### R16. Shade writes characters of someone's own, one step a cell a stroke, from what the cell shows.

The Pencil's and Brush's Draw with: Shade (ANSI art style, the ANSI view) builds shading as it's drawn by hand. Each
cell a stroke reaches (the Brush's Size, hard, at full flow: no soft edge reaches further) takes one step of the ramp
` ░ ▒ ▓ █` and no more until the stroke ends (`shadeSeen` on the stroke, as Colors only's `plainSeen`), so a stroke is
lifted and laid again to go further. The step is read from the cell as the views show it (`cells`, the whole stack:
another layer's shade, a pin's or the converter's counts, as the Pencil's lines read what shows), in the colors shown:
a shade in the foreground color (as the palette and sliders show it, `effective`) steps on, a cell all in it (a `█`, a
space on it) stays, and anything else starts at `░` in the foreground over the background it shows, which is
`blockOver`'s top half of the cell in stored colors (`storedLookAt`): a solid glyph's own color there, a textured
one's background. So a shade in another color starts again, and over a `█` the `░` lies on the `█`'s color, which
joins one ramp to the next. Back (Lighter, or Darker with Cmd or Ctrl at the press) steps any shade back, whatever its
color, to a space at the end, and leaves everything else.

What it writes is a character of someone's own (R1), as typing writes it (`writeEditCells` with `clearPaint`): on the
base a pin, so the sliders leave the cell alone; on a layer the layer's own entry, the paint in the cell erased. A step
writes its character alone, so the cell keeps its colors and their 256-color indexes (where the layer's own paint tints
it, R2, the write erases that paint, so the colors it showed go in with the character); a fresh `░` writes the foreground
(with its index) and the background read. Nothing is paint, so no rule of paint's applies, and no cell is laid or
frozen: the Soft Eraser leaves a shade as it leaves a typed one, and Merge down and Blend take it as a typed block (R3).
In a room the cells go out as any stroke's (`shadeCells` is a drawing action). Without iCE colors a shade on a bright
background blinks (R14: it's someone's own); turning it over (`░` in F on B is `▓` in B on F) would keep it steady but
change the character the next pass reads, so the first such stroke in a drawing says it blinks instead. The shades are the font's Light,
Medium, Dark and Full blocks: a bitmap font missing one has Shade off (`shadeOff`), the stroke refused with a toast
naming them. The ASCII styles shade the same ramp. In Color ASCII a fresh `░` over a cell the converter drew has no
background of its own, as the cell showed it on black, and over a `█` or a character with a background (R8) it lies on
that color. In Monochrome ASCII every character shows in the one ink, so any shade steps on and only a space starts again.

- Lives in: `shadeCells` in `src/store/project/editLayer.js`; `shadeStep` in `src/lib/Cells.js` (the ramp); `src/tools/shade.js`
  (the choice, which strokes shade, the way and its key, the font's check at the press), used by `src/tools/pencil.js` and
  `src/tools/brush.js`; `shadeOff` (`src/store/ProjectStore.js`) and `sayShadeOff` (`src/composables/useFontSetup.js`).
- Checked by: `tests/unit/cells.test.js › R16: shadeStep …`; `tests/browser/shade.test.js › R16: …` (the ramp a stroke at a
  time and once within one, back with Lighter and with Cmd or Ctrl, undo a stroke at a time, another color starting
  again over a `█`, a `▒` and a letter, pins on the base read again under VGA, a slider and a color off the palette, a
  pin read from the layer above, a shade the layer's paint tints, the Brush's hard reach and no paint, its options, both ASCII styles, a font with no
  shades, the blink toast); `tests/browser/social-sharing.test.js › R16: an artist's Shade stroke goes out …`.

### R17. Ink only is Set FG along a stroke: it recolors what shows a character, and nothing else.

The Pencil's and Brush's Draw with: Ink only (the ANSI view, in ANSI and Color ASCII; Monochrome ASCII shows no color, so
it isn't offered there and the tools draw Colors only) gives each cell a stroke reaches (the Brush's Size, hard, at full
flow, as Shade's) your foreground once a stroke (`inkSeen`), where the cell shows a character with ink for paint to tint:
R2's test, `opensToPaint`, of the cell as it shows (`cells`, the whole stack, as Colors only and Shade read it). So a
space, a character in its own background color and a blank canvas's cell are left alone, and in ANSI so are the solid
and half blocks (`█ ▀ ▄`), which show as paint does there (Colors only recolors them as paint); the shades and the other
block elements (`░ ▒ ▓ ▌ ▐`, the quadrants) are recolored. In Color ASCII a `█` has ink and is recolored. What shows
must also be the look the write starts from (`showsOwnLook`): a cell where a shown layer above the picked one has a
cell, paint or a shape, or where an upper vector layer under it reaches (`lookUnder` lays cells layers only, a known
departure below), is left alone, since the write would put down a look that isn't the one showing (under a letter on
the layer above, the canvas's hidden character in your color). Ink only acts on the picked layer, where Set FG with All
layers on takes the topmost that shows the cell: a stroke draws on the layer you picked, as every tool's does. A cell
already in your color is written all the same, so on the base it's pinned. All or nothing a cell: no softness blends the old foreground toward yours, so Opacity, Flow, Hardness and Build up go while it's shown.

What a cell takes is what Set FG writes there with All layers off (`recolorCells`, shared with `recolorSelection`): the
character and the background it shows kept, on the layer in use. On a layer, the layer's own entry, as it showed with the
new foreground, its paint erased (the colors the paint gave it go into the entry): a cell the converter drew or a lower
layer's becomes the layer's own, a frozen cell a character of its own unmarked, a laid one unmarked (R1). On the base the
color goes into the picture (its lower pixel) with the character pinned, so the sliders and Choose characters leave it
alone; in Color ASCII both pixels take it, as Set FG's do (R8: ink on black), except a pin that shows a background (its
two pixels differ), which keeps its upper pixel, so the background stays. Nothing is paint, so no rule of paint's
applies after; Merge down takes the cells as characters of someone's own (R3). In a room the cells go out as any
stroke's. Mirror mode recolors each side from its own cells. The Paint Bucket has no fill of this kind: a selection's
Set FG recolors an area.

- Lives in: `inkCells` and `showsOwnLook` in `src/store/project/editLayer.js`; `recolorCells` in `src/store/project/selection.js` (its
  `keepShownBg`); `inkChoice`, `inks` and `inkDrawn` in `src/tools/brush.js`, used by `src/tools/pencil.js`; `opensToPaint`
  in `src/lib/Cells.js`.
- Checked by: `tests/browser/ink.test.js › R17: …` (a letter and a shade recolored on a layer, a space, a character in
  its own background, `█`, `▀` and a blank cell left, one undo step; a letter the layer's paint tints; a frozen and a laid
  cell; the converter's cells on the base, pinned, and on a layer, CGA under Best match with a slider, as Set FG's tests
  have them; Color ASCII on black, and a pin's background kept; Monochrome ASCII without it; the Brush's hard reach and
  its options; a cell a layer above shows, on a layer and on the base; a cell a vector layer under the picked layer
  reaches); `tests/browser/mirror.test.js › R17: …` (on a layer and on the base); `tests/browser/social-sharing.test.js › R17: …`.

### R18. An art layer under a clip shows by whole cells, by each cell's middle.

A cell of an art layer under a clip shows, its character and both halves' colors, when its middle (half a column across, one grid pixel down from its top) is inside every clip over it, each under its own fill rule. A middle exactly on a clip's edge is inside it. Otherwise the whole cell is see-through, as a cell the art layer never drew is. So the edge steps by whole cells, and a character is never cut. A two-column character counts as one cell twice as wide, judged by the middle of the two together.

The art layer keeps every cell, so moving the clip or the art shows them again. Merge down, Bake, Flatten and exports take only the cells that show.

- Lives in: `insideClips`, `cellShows` (the middle test, which hits on VECTOR use too) and `keptCells` in
  `src/document/clips.js` (`shownBounds`, the box of the cells that show, drawn on or not); `ShapeLayer`
  reads `keptCells` wherever it draws or presses an art layer (`src/document/ShapeLayer.js`).
- Checked by: `tests/browser/vector-clips.test.js › R18: …` (2.4 and 2.6, a middle on the edge, an evenodd hole and nested
  clips, two-column characters, Make art layer's 日, a moved clip against everything drawn again, Merge down onto the base
  and onto a cells layer, Bake, Flatten, stepped into the art layer and out, the box of the cells that show, drawn on or
  not, a box against the plain loop over the cells, a box over a two-column character's second column with its middle on
  the clip's right edge, a middle on a straight line clip's end).

## Where the rules are walked and what else they reach

Maya's QA script walks R2–R11 as a person would, in ANSI and in Color ASCII ([How my layers blend](qa/personas/maya.md#how-my-layers-blend));
Dex's step 26 walks typing, Blur and Colors only on one layer in ANSI, his step 25 the base's characters in the
Preview (R11), and his step 6 Shade (R16) and Ink only (R17), as Sam's step 23 does with the Brush and the Pencil;
Maya's step 35 walks Ink only on the base in Color ASCII. [layers.md](layers.md#how-layers-blend) says the
same in plain words. The rules reach past the stack view: animation frames are built by the same walk with the same
scales (FrameBuilder: a built frame equals the still, `tests/browser/animation-build.test.js`); a room's artists and
watchers compose with the same code; exports, Flatten and the thumbnail read the composed cells; copy and paste carry
entries and paint with their kinds, frozen cells included; a layer moved up or down converts the same (R7,
`tests/browser/layer-stack.test.js`).

## Known departures

- Under Best match, the base's own strokes are its pixels (R2), matched with the picture before the palette, so a
  half-opacity stroke on the base can come out a shade of two colors where the same stroke on a cells layer, in the
  lower group or above it, is one palette color (R7). The base keeps no mark of which of its pixels were painted.
  Checked by `tests/browser/layer-chars.test.js › known departure: under Best match half paint on Base …`.
- Under Best match, the Preview shows the lower group's paint over the base's cell as Best match picked it from the
  picture (`#showResolved`), while the ANSI view converts the paint with the picture (`#shown`), so a painted cell's
  half can show a little otherwise in the two (fewer, and nearer, than when the paint only tinted the cell). Drawing the
  converted cell there made the Preview change with the layers' order.

- An art layer's `▄` (what `artCellOf` makes of paint, paint blocks and solid glyphs) is kept as a character in every
  style (`Renderer.pinAt` applies the "▄ is pixels outside ANSI" rule to base pins only; `#upperCell`'s vector branch,
  `storedLookAt` and `shapesOnCells` don't). In Color ASCII, Make art layer over a Colors only stroke shows ▄ glyphs.
  The fix is one `shownChar(char, renderStyle)` beside `shownEntry`, used at those sites.
- A frozen cell merged onto the base goes in as its pin's colors (R3), which an upper layer converting over the cell (a
  vector layer's soft shape edge) then converts over instead of the paint it saw there: that cell can show otherwise.
  The base holds a pin's colors as its pixels, so it can't keep both.
- `lookUnder` (`completeAt`'s look under a layer) lays only the cells layers under it, not an upper vector layer between
  them, as `underlyingAt` does; a BG None cell typed over such a shape merges down with the wrong background.
- `drawnIn` (`src/store/project/vector.js`, Make art layer) takes a frozen cell's paint halves over its pinned colors.
- Minor: `asCells` pastes a paint block from the base as an own `▄` in every style; `flatBlock` gives a paint block over a
  lower part's character that character; the Flip tool takes a frozen cell down the paint route.

- `storedLookAt` and `layerOver` (`src/store/project/reading.js`) re-walk the stack by hand for stored colors; they follow
  the Renderer's exactness (R1) but count a paint block's ▄ in a completed look in every style.
