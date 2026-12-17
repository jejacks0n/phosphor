# Vector Shapes

The **VECTOR** workspace lets you draw scalable shapes, curves, and paths directly over your artwork. Vector shapes remain fully editable: you can move, scale, rotate, and reshape them at any time. As you work, Phosphor automatically converts your vector shapes into text characters and colors.

The **VECTOR** tab (at `/vector`) shows while a vector layer is picked in [LAYERS](layers.md#the-layers-list); **Add vector layer** adds one. It shows the art exactly as ANSI does, with the editing marks for the shapes on top. Zoom and pan work as they do on ANSI: zoomed in as far as 800%, a cell is many screen pixels wide, for placing points between cells.

---

## How Vector Shapes Work

Shapes are drawn into the artwork before it's converted, so the color adjustments, the palette, and dither apply to them as they do to the picture. The image filters (such as Blur) don't. A vector layer with character settings of its own (Dither included) converts its shapes with them ([Layers](layers.md#the-left-column)).

### Drawing Order

Shapes are drawn where their vector layer sits in the stack, and a new shape goes on the vector layer picked. The vector layer your first shape brings sits directly on the base layer, under the drawing layer, so a new drawing stacks like this:

`Picture → Base layer's own pixels → Vector shapes → Drawing layer cells → Paint`

A vector layer higher in the stack converts against everything below it: where a shape reaches a cell, the converter picks that cell's character from the shape's pixels over what the layers under it show there. The layers above then cover it as they cover anything.

### High-Detail Shapes

Vector shapes render at the picture's own detail, finer than the grid. With **By shape** choosing the characters ([Characters](characters.md#how-the-converter-picks-characters)), a shape's edge inside a cell can come out as a quadrant, `▌`, `▐`, or another partial block from your character set. Paint can't do that, because it covers whole half cells: shapes are the way to draw finer than half a cell.

### Shapes and the Rest of the Drawing

- **Pinned characters**: Where a shape covers a pinned character (one an opened `.ans` file set), the shape's conversion shows instead. Move the shape away and the character comes back.
- **Limit**: A drawing holds up to 1,000 shapes and groups on a frame.
- **Undo**: Undo and redo take every change to shapes back one step at a time.
- **Clear layer**: Clearing a drawing layer leaves shapes alone.
- **Canvas size**: A drawing with shapes counts as drawn on when you resize the canvas: it grows or trims on the right and bottom, and shapes keep their place.
- **Hidden layers**: Shapes on a hidden vector layer can still be selected and edited on VECTOR, with that layer selected.
- **Several vector layers**: The tools reach the shapes on the vector layer selected in LAYERS, and those alone, as the drawing tools do on drawing layers. A click, a box, the Node tool, the right-click menu, and **Select all** pass over the shapes on other vector layers, even ones lying on top. To edit another layer's shapes, select it in LAYERS first. Selecting another vector layer deselects. Undo that brings back a selection on another layer selects that layer too. A trip to ANSI comes back to the vector layer you were on.

### Groups

A group holds shapes, art layers, and other groups, so you can treat them as one: a character's arm, and inside it the hand. A group can also have a [clip](#clips), a shape that shows the rest only inside it. Select what goes in it and press **Cmd+G** (**Ctrl+G**), the **Group** button in the options row, or **Group** in [the right-click menu](#the-right-click-menu). Everything in a group is on one vector layer, and what you group has to be at one level: beside each other at the top, or in the same group. One shape alone can be grouped; one group alone can't, being a group already.

- **One thing**: A click on any shape in a group selects the whole group, with one box round it. Move, scale, and rotate it as you would a shape. A group with an art layer anywhere in it only moves, by whole cells.
- **Step in**: Double-click (or double-tap) a group, or choose **Step into group**. A click then picks what's in it, and a double-click on a group inside goes a level further. What you draw or paste goes into the group. A dashed frame marks the group you're in, and nothing else dims.
- **Step out**: **Esc** with nothing selected goes up one level. A click outside the group's frame goes to the top, as **Done** in the options row does.
- **Names**: Groups are named **Group 1**, **Group 2**, and so on. Inside a group, its name is on a tag on the frame: double-click it (tap it on a touch screen) and type to rename it. Where there's no room for the tag above the frame (a group at the top of a short window, or scrolled past), it moves down inside it.
- **Ungroup**: **Shift+Cmd+G** (**Shift+Ctrl+G**) or **Ungroup** puts what's in the selected groups back a level up, looking as it did and selected (a [clip](#clips) among them is an ordinary shape again, so what it hid shows). In an animation, a group's keys go on to what was in it: the key frames look the same, and frames between them can differ where the group turned, scaled, or eased differently from what's in it.
- **Everything in it**: Delete, Copy, Cut, Paste, and Duplicate take a group with everything in it. A fill or outline color set with a group selected sets every shape in it. A group whose last shape is deleted goes too.
- **Stacking**: Forward, Back, To front, and To back move a group past the shapes beside it, and inside a group they never take anything out of it.

### Clips

A clip is a shape in a group that shows the rest of the group only inside it: a scene inside a circle, or stripes inside a star.

- **Making one**: Put the shape to clip with on top, select it with what it should clip, and choose **Make clip**: the button after **Ungroup** in the options row (or under **⋯** where the row is tight), [the right-click menu](#the-right-click-menu), or the command list (**Clip the selected shapes to the top one**). The selection becomes a group, named **Clip 1**, **Clip 2**, and so on, and the shape on top becomes its clip. It has no keyboard shortcut, and plain **Group** never makes one.
- **What it takes**: The top one has to be a shape with outlines (not a group, an art layer, or a guide), with something under it that isn't a guide, and all of them on one layer and at one level, as for Group. Otherwise Make clip is off and says why.
- **What shows**: The clip draws nothing. Everything else in the group, groups inside it too, shows only inside it, on the canvas and in the cells, Bake, Flatten, and exports. An open outline counts as closed, and where clipped groups nest, only what's inside every clip shows. The clip keeps its fill and outline, hidden while it's a clip.
- **From outside**: A click, a box, the right-click menu, and the Node tool reach what's in the group only where it shows, and never the clip or what it hides. The selected group's box goes round what shows. Its outlines are cut to the clip, and the clip's own outline shows whole. With the group selected, though, the [Node tool](#node-a) takes the clip on its outline, and steps in to edit its points. When nothing of the group shows (a straight line made the clip, or the clip is moved off everything in it), the clip has its dotted outline from outside too, and a click, a box, or the right-click menu on that outline takes the group. A guide in the group shows, so then it's found by the guide instead. Such a group inside a clipped group that shows is reached as the rest of that group is: its clip's dotted outline shows once you've stepped into the group around it. Once anything of the group shows again, the clip goes back to being out of reach from outside.
- **Stepped in**: Double-click the group, as any group. The clip has a black-and-white dotted outline, selected or not (it reads as selected by its box and handles), and thin, faint gray lines trace what it cuts away (an art layer's box). In a group further in, the clips of all the groups you've stepped into stay dotted, and the traces show whatever any of them cuts away of the group you're in. Hidden parts can be clicked, selected, and changed there like the rest, and the clip is clicked on its outline (a click inside it takes what's there). Select it to move, scale, rotate, or reshape it. What you draw or paste in the group is clipped too.
- **Art layers**: An art layer under a clip shows by whole cells, so a character is never cut: a cell shows, character and colors, when its middle is inside the clip or on its edge. A two-column character shows or goes as one, by the middle of the two. Its box, in the group's box and for a click or a box, is the cells that show, drawn on or not, as an art layer's box takes in its blank cells. The art layer keeps every cell, so moving the clip or the art brings them back, and while you [draw in it](#editing-an-art-layer) they all show and nothing dims for the clip.
- **Guides**: A clip doesn't limit a [guide](#guides): its outline shows whole, stays clickable, and counts whole in the group's box. A group with nothing in it but clips and guides shows them as ordinary shapes.
- **Staying with its group**: Group, Make clip, Join, Add, and Subtract don't take a clip, Separate is off for one, and it can't be made a guide. Copied, pasted, or duplicated on its own it's an ordinary shape; copy the whole group and the copy keeps its clip. A fill or outline color set with the group selected leaves the clip's own alone.
- **Releasing**: **Release clip** makes the clip an ordinary shape again, its fill and outline showing; the group stays, with its name. A clip with no fill and no outline (an imported SVG's) takes the style a new shape would, so you can see it, whenever it becomes an ordinary shape: released, ungrouped, or copied, pasted, or duplicated on its own. The options row's button reads Release clip when everything selected is a clip or a clipped group; with anything else selected too, it reads Make clip. Inside a clipped group with no clip selected, the right-click menu and the command list (**Release the selected clip**) still release the group you're in.
- **Animation and rooms**: As for any group. Make clip takes the shape on top on the frame you're on as the clip on every frame, and Release clip releases it on every frame, each one undo step. The clip keys and tweens as any shape does, so it can move while the rest stays still. In a room, while someone else is inside the group, its clip can't be released.

---

## Art Layers

An **art layer** is a block of hand-drawn cells stored on a vector layer as a shape is. You can select, move, copy, delete, and animate an art layer, and it stacks with the shapes, but it keeps your exact hand-drawn characters and colors instead of being converted.

### Creating an Art Layer

1. Use the **Select** tool (**M**) to select an area, or the **Magic Wand** (**W**) to select cells.
2. Click **Make art layer** in the options row.
3. What's drawn in the selection (typed cells, drawn cells, and paint on the drawing layer in use) moves to a new art layer on the vector layer directly above that layer, on top of its shapes, trimmed to the cells that have something in them. If the layer above isn't a vector layer, one is added there (unless the drawing already has the most layers it can hold, which Phosphor tells you).
4. The view switches to **VECTOR** with the new art layer selected.

Making an art layer is one undo step, and the canvas looks the same afterward:
- With the Magic Wand, only the cells it selected are taken, and the rest of the drawing stays.
- The base layer and shapes aren't taken along.
- With nothing drawn in the selection, nothing happens (with the Magic Wand, Phosphor says so).
- An art layer holds a limited amount. If the selection has more, Phosphor asks for a smaller area and leaves the drawing as it was.
- You can't make an art layer from a hidden drawing layer, or onto a hidden vector layer.

### How Art Layers Behave

- **Moving**: Drag an art layer anywhere in its box, or use the arrow keys. It moves by whole cells (an arrow moves one column across or one line down, and **Shift** moves ten times as far), whatever **Snap to** says. It has no size or rotation handles, and shapes selected with it move with it by whole cells.
- **See-through cells**: A cell you never drew on is see-through, and so is a half of a cell with no color of its own (text typed with only a foreground color has no background, so what's under it shows). A black background you drew is a color like any other: it covers what's under it.
- **Blending**: Each half of a cell shows its own color solid. Partly transparent paint comes into the layer solid when it's about half opaque or more, and is left out when it's less.
- **Characters**: A cell's character shows exactly as drawn wherever the art layer is the topmost thing at that cell. Where a shape sits above the layer, the converter picks the character there, as it does for shapes. Where two art layers overlap, the upper one's character shows; a cell of it with no character leaves the lower one's. A two-column character takes the next cell too, as it does on ANSI. A cell you painted without typing a character keeps the character it showed when you made the layer, so it no longer changes with what's under it.
- **Animation**: In an animation, an art layer starts on the frame you made it on, and a Blank frame carries it on, as it carries shapes. Its position and stacking key and tween as a shape's do, a whole cell at a time ([The Keys Panel](animation.md#the-keys-panel)).
- **Copies**: Copy and paste (**Cmd/Ctrl+C** and **Cmd/Ctrl+V** on VECTOR) make an independent art layer: changing one leaves the other as it was.
- **Boolean operations**: Join, Add, and Subtract don't take an art layer, since it has no outline.
- **Clips**: An art layer can't be a [clip](#clips). Under one, it shows by whole cells.

### Editing an Art Layer

To draw inside an art layer, you step into it (like editing a symbol in Flash):

1. In the **VECTOR** view, double-click the art layer (or select it with Vector select and click **Edit art** in the options row).
2. The view switches to the ANSI editor. The bar under the tools says **Editing art layer**, with a **Done** button.
3. Use the usual drawing tools (Pencil, Brush, Edit Mode, Eraser, and the rest). They draw into the art layer only; the rest of the drawing shows dimmed and can't be changed from here.
4. When finished, click **Done** or press **Esc** to return to the VECTOR view with the layer selected. If the Text cursor is showing, the first **Esc** puts it away.

While you're inside an art layer:
- **Every frame**: An art layer is one drawing wherever it shows, so each edit changes it on every frame it's on.
- **Growing and shrinking**: Draw past the layer's edge and it grows to hold what you drew. Erase the cells at its edge and it shrinks to the cells that are left; the cells that stay don't move on the canvas. If an edit would make the layer too big on any frame it's on, nothing changes and Phosphor says so.
- **Fills**: A **Paint Bucket** fill or a **Gradient** started on the art layer's own drawing stays in it, whatever the **Tolerance**: the dimmed drawing around it is a wall. Started on the dimmed drawing, it reads that drawing's colors as usual, and the layer grows to hold what it fills.
- **Undo**: Each edit is one undo step, and undo goes back no further than where you stepped in. After you step out, the steps are in the history with the rest.
- **What's off**: The settings panel, picking the base layer, and the frame controls (the animation bar, and the keys that play, step, and add frames) are off. **Clear layer**, **Merge down** (and **Blend into source image**), **Bake**, and **Flatten** are off too, since they change the whole drawing: their tooltips say to exit the art layer first.
- **Stepping out**: Changing tabs, picking another drawing layer, opening or starting a document, resizing the canvas, turning **Animate** off, exporting, and **Make art layer** all step you out too.
- **In a room**: One person at a time draws in an art layer ([Rooms](#rooms)).

---

## Vector Tools

The tools' outlines, boxes, and handles are drawn in color over a dark rim, so they read over any art, light or dark.

### Vector Select (`V`)

Use Vector select to select, move, scale, and rotate shapes:
- **Select**: Click a shape to select it, or the [group](#groups) it's in; where shapes on the selected vector layer overlap, the top one there, inside the selection's box too. **Shift**-click adds a shape to the selection, or removes it. Drag a box over empty canvas to select every shape it touches (with **Shift**, they're added). Click empty canvas or press **Esc** to deselect.
- **Select all**: **Cmd+A** (**Ctrl+A**) selects every shape and group on the selected vector layer, on the frame showing (inside a group, everything in it), from any VECTOR tool (it switches to Vector select and finishes a Pen shape first).
- **Move**: Drag inside the selection box. Hold **Shift** once you're moving to keep it straight across, straight up and down, or at 45°. The arrow keys nudge the selection one pixel (with **Shift**, 10; with **Alt**, **Option** on a Mac, a tenth of a pixel, for placing a shape finely). An [art layer](#art-layers) in the selection still moves by whole cells, with **Alt** too, and the shapes with it.
- **Scale**: Drag any of the 8 box handles to scale from the opposite side. Hold **Shift** to keep proportions locked, or **Alt** (**Option** on a Mac) to scale from the middle.
- **Rotate**: Drag the knob above the selection box. Hold **Shift** to snap one shape to angles in 15° steps (so a rotated one can be squared up again); several shapes turn in 15° steps from where they were. One shape's box turns with it; several shapes share one box, square to the grid.
- **Edit points**: Double-click (or double-tap) a shape to edit its points with the Node tool, or press **A**. Double-clicking an art layer or a [group](#groups) steps into it.
- **Right-click**: Opens [the right-click menu](#the-right-click-menu).
- **Overlapping shapes**: Click again in the same place for the shape under the one selected there, and again for the next one down; after the bottom one it goes back to the top. A drag then moves the one picked. Leave a moment between the clicks, since two quick clicks edit the points of the shape the first one picked (or step into an art layer). A double-click there later clicks down first, so to edit the points of the shape you reached, press **A**. A click anywhere else starts over from the top shape there, and **Shift**-click still adds or takes away the top one. Each shape picked this way is an undo step, as any click that changes the selection is.
- **Delete**: Press **Delete** or **Backspace**, or click the trash can in the options row.
- **Clipboard**: **Cmd+C** / **Ctrl+C** copies the selected shapes, **Cmd+X** / **Ctrl+X** cuts them, and **Cmd+V** / **Ctrl+V** pastes them on top, selected, ready to drag into place. The options row has the same Copy, Cut, and Paste buttons.

Pasted shapes land where they were copied from, so a paste onto another frame keeps their place. Where the frame already has copies of them there, they land a little right of and below those, so you see them land. **Cmd/Ctrl+V** also pastes shapes copied on VECTOR in another Phosphor tab; the options row's **Paste** button pastes only what this tab copied.

On ANSI, where a drawing layer is selected, **Cmd/Ctrl+V** with shapes on the clipboard makes a new vector layer directly above that layer and pastes them there. The new layer is selected, so you're on VECTOR with the shapes selected, and one undo takes back the shapes and their layer together. A drawing that already has the most layers says so and pastes nothing. In a room, which keeps its layers, they go on the vector layer VECTOR selects instead, and inside an art layer shapes aren't pasted.

With one shape selected whose fill or outline is a [gradient](#gradients), its gradient's ends and stops show too: drag an end to stretch and turn it, drag a stop to slide or remove it, click a stop to select it, or double-click a stop or an end to open its color. The gradient's line isn't a handle here (a drag inside the box still moves the shape), so stops are added with the Node tool. Where a gradient's end sits on a box handle, the gradient's end comes first; click again in the same place (after a moment) for the box's handle.

Each drag, nudge, or delete is one undo step, and so is each change of what's selected (a click, a box, **Esc**, Select all), so undo brings back a selection lost to a stray click. Undoing an edit brings back the shapes that were selected when it began.

### Node (`A`)

The Node tool edits the points, curve handles, and gradient of a shape. It shares a toolbar slot with Vector select.

- **Choose a shape**: Click a shape to show its points and curve handles, those of every outline in a compound shape (a letter's counters, a ring's hole). A press on one of its points takes it at once. Choosing the tool with shapes selected edits the first one's points.
- **Move points**: Drag any point; its handles move with it. Hold **Shift** to constrain movement horizontally, vertically, or at 45°.
- **Select several points**: **Shift**-click a point to add it to the selection (or remove it), or drag a box from empty canvas (or from inside the shape) over points to select those in it (with **Shift**, they're added). Drag any selected point and they all move. With no shape being edited, a box edits the top shape with points in it.
- **Adjust curves**: Drag a curve handle to bend the curves beside its point; on a smooth point the other handle turns with it. Hold **Alt** (**Option** on a Mac) while dragging to break the handle from its partner, so each moves on its own from then on. The status bar says so while you hold **Alt**.
- **Add points**: Click the outline to add a point there. The curve keeps its shape, and the new point is selected.
- **Delete points**: Select points and press **Delete** or **Backspace**, or click the trash can in the options row. An outline left with fewer than two points goes, and so does the shape with its last one.
- **Point styles**: In the options row's **Point** group, choose **Smooth** (handles stay aligned), **Free** (handles move independently), or **Sharp** (a corner with no handles). The choice changes every selected point; a point with no handles gets some for Smooth or Free.
- **Overlapping handles**: Handles on top of each other separate as you zoom in. Or click again in the same place for the next one there; a drag then moves the one picked. Leave a moment between the clicks, since two quick clicks on a gradient's handle open its color.
- **Finish**: Click empty canvas or press **Esc** to stop editing points; the shape stays selected. Choosing another tool stops too.

A shape whose fill or outline is a [gradient](#gradients) also shows the gradient's handles: for a linear one, a line from start to end with a square at each end; for a radial one, a square at its middle and one at its edge, joined by a line. Each color stop is a dot on the line, in its color.
- **Move the gradient**: Drag the line (or a radial gradient's middle).
- **Stretch and turn**: Drag an end (or the edge) to stretch it and turn it about the other end (or the middle). **Shift** keeps it across, up and down, or at 45°.
- **Add a stop**: Click the line to add a stop there, in the color the gradient has there (up to 16 stops). Double-clicking the line adds a stop and opens its color.
- **Select a stop**: Click a stop to select it. The color box of its chip (Fill or Stroke) then sets that stop's color. **Esc** lets it go.
- **Slide or remove a stop**: Drag a stop along the line to slide it, or well off the line to remove it (a gradient keeps at least two). **Delete** or **Backspace** removes the selected stop.
- **Change a stop's color**: Double-click a stop to select it and open its color. Double-clicking an end opens the stop on it, or where there's none, the nearest stop whose color shows there.
- **Which gradient**: With both a gradient fill and outline, **Fill** and **Stroke** in the options row choose which one's handles show, as does the side open in the color box. A gradient you've just made is the one shown.

Each drag, added point or stop, and change is one undo step. Editing works on rotated and scaled shapes too: a point or a gradient handle goes where the pointer is.

### Pen (`P`)

Draw custom paths and curves point by point:
- **Corner point**: Click to place a sharp corner point.
- **Smooth curve**: Click and drag to create a smooth point; its handles follow the pointer, one on each side.
- **Straight lines**: Hold **Shift** to keep the next point straight across, straight up and down, or at 45° from the last one (and a smooth point's handles at those angles too).
- **Preview**: The shape fills (or strokes) on the canvas as you draw, with a thin line along the path and a dashed line from the last point to the pointer.
- **Close path**: Click the starting point (with three or more points) to close the shape.
- **Open curve**: Press **Enter** or **Esc** to finish without closing the shape. An open curve has no fill and is stroked in its Stroke color, or the foreground color if it has none.
- **Undo last point**: Press **Backspace** (or undo) to remove the previous point while drawing. Removing the last one leaves nothing, not even an undo step: if it was the drawing's first shape, the vector layer it brought goes with it, and you stay on VECTOR.

Choosing another tool or tab, moving to another frame, or saving also finishes the shape as an open curve; holding a tool for a moment (the Hand on **Space**) doesn't. A finished shape is selected, so a color change goes to it, and the whole shape is one undo step. Its box shows, and until you start the next shape its handles work without changing tools, as with [Vector select](#vector-select-v): drag a handle to scale, or the knob above the box to rotate. A click anywhere else, inside the box too, starts a new shape.

### Shape (`U`)

Drag from corner to corner to create a standard geometric shape. Choose the kind in the options row:
- **Rectangle**: Hold **Shift** for a square (square on screen, in every font).
- **Ellipse**: Hold **Shift** for a circle (round on screen, in every font).
- **Polygon**: Set the number of **Sides** (3 to 12) in the options row, or with **[** and **]**; the polygon fits the box you drag, its first corner at the top. Hold **Shift** for a regular polygon.
- **A plugin's shapes**: After Polygon, each with its options after the row while it's chosen; it fits the box you drag, and **Shift** makes the box square ([Writing a shape](plugins.md#writing-a-shape)).

The shape is drawn as you drag, selected from the start, so its outline and box show even in the background's color. It becomes a path when you let go (so its points can be edited like any other). A click without a drag makes nothing. Each shape is one undo step.

A polygon, or a plugin's shape, remembers its options. Selecting one with Vector select (or any tool but this one) chooses its kind in the row, so it's the kind chosen when you pick the Shape tool, and while it's selected with the Shape tool and its kind is the one chosen, the options row shows its values, and changing one draws it again in the box it was drawn in. You can still click another kind with it selected: the row then shows that kind's options, for the next shape, until the selection changes. It keeps where it was moved, scaled or turned to, and its colors. With several selected, every one of that kind changes. A change is the next shape's too, and a slider's drag, a quick run of arrow-key nudges on one slider, or a color picked, is one undo step. On a shape with [keys](animation.md), the change goes to the frame's key. Once you edit its points by hand it's a plain path, and its options are the tool's again. A plugin's shape whose plugin is off or not installed is a plain path until the plugin is back.

The selected shape's box shows, and its handles work without changing tools, as they do with [Vector select](#vector-select-v): drag a handle to scale (**Shift** keeps the proportions, **Alt** scales from the middle) or the knob above the box to rotate (**Shift**: steps of 15°). A drag anywhere else, inside the box too, draws a new shape, so shapes can go inside one another; to move a shape, use Vector select.

In a bitmap font whose cells aren't 1:2 (an 8×8 font's are square), a new Shift circle or square, the knob, Shift's 15° and the **Turn** field are true on screen. Stroke widths (drawn and imported), a new gradient and a turn of its end, a tween's turn, **Rotate to face path**'s facing and an imported SVG's own rotation are true on screen too: a stroke is as wide down as across, and a click or a box hits it where it's drawn. A gradient made before keeps its look. Shapes are kept, and Snap works, in grid pixels.

With one shape selected whose fill or outline is a [gradient](#gradients) (choose Linear or Radial in the color box right after drawing it, say), its gradient's ends and stops show and work as they do with [Vector select](#vector-select-v): drag them, click a stop to select it (**Delete** removes it, **Esc** lets it go), or double-click one to open its color. A drag anywhere else draws a new shape.

### Eyedropper (`I`)

Sample the color the art shows under the pointer and make it the selected shapes' **Fill** or **Stroke**, as one undo step. **Fill** or **Stroke** in the options row chooses which (Fill to start with). Hold **Shift** while sampling to set the other one; while you hold it, that one is lit and the status bar says so. With nothing selected, it sets the next shape's color.

### Snap To

**Snap to** in VECTOR's tool row (a magnet on a phone, lit while it snaps) puts the points you place or drag on the cell grid, so a shape's edges fall on cell edges and turn into clean characters:
- **None** (the default): Points stay where the pointer is.
- **Cells**: Points land on cell corners.
- **Half cells**: Points land on cell halves both ways (corners, the middles of edges, and centers), where half-blocks (`▀`, `▄`, `▌`, `▐`) split a cell.

What snaps: the Pen's points (curve handles stay where you drag them), the Shape tool's two corners, a point dragged with the Node tool (curve handles and gradient handles stay free), and with Vector select the corner of the box nearest where you grabbed it as you move, or the handle you drag as you scale. Rotating doesn't snap. With **Shift** held, the straight line comes first, and the point snaps along it where it can. Hold **Cmd** (**Ctrl** on Windows and Linux) while you drag to place or move without snapping. The choice lasts until you reload.

---

## Fill and Stroke

In the VECTOR view, the color pair at the start of the tool row holds the shapes' **Fill** (front chip) and **Stroke** (back chip):

- Click a chip (or press **Alt+F** or **Alt+B**) to open the color box and choose a color from the palette, the recent colors, or a color of your own. In Chrome, Edge and the desktop app, the eyedropper beside **Swap** takes a color from anywhere on your screen.
- Click **None** to make the fill or stroke transparent.
- Click **Swap** (or press **X**, or **Shift+Cmd+X** / **Shift+Ctrl+X**) to swap each selected shape's fill and stroke, gradients included.

With shapes selected, the chips show the first one's colors, and a color picked goes to every selected shape as one undo step. A shape the Pen or Shape tool just drew is selected, so a change goes to it, and with those tools the next shape gets it too. While the Pen is drawing, or with nothing selected, the chips set what the next shape gets. Until you change them, the next shape is filled with the foreground color and has no outline. ANSI's colors are left as they were.

### Outline Options (Stroke)

The **Stroke** side of the color box also sets how the outline is drawn, for the selected shapes or the next shape:
- **Stroke width**: Outline thickness in pixels. The slider goes from 0.5 to 16 in tenths, and the box beside it takes any width from 0.5 to 64.
- **Align**: Where the width goes.
  - **Inside**: The outline sits entirely inside the shape path. A rectangle snapped to cells and stroked 1 wide fills exactly the column of cells just within each side (top and bottom, the half cells).
  - **Center**: The outline straddles the path, so that same rectangle covers half of two cells at each side.
  - **Outside**: The outline sits entirely outside the path.
  - An open path has no inside, so its choices are **Left**, **Center**, and **Right** of the way it was drawn (a mirrored path keeps its side). A closed shape set to Left or Right keeps those choices too.
- **Cap**: The ends of an open outline: **Butt** (cut off at the end point), **Round**, or **Square** (squared off half the width past it).
- **Join**: The corners: **Miter** (a sharp point), **Round**, or **Bevel** (cut across).
- **Miter**: The limit for miter joins (1 to 100): how far a sharp corner's point may reach, in stroke widths, before it's cut off as a bevel. At 1 every corner is beveled; a square corner turns sharp above about 1.4, and a star's points only well above 3. With the stroke inside or outside, a point reaches twice as far as it would centered.

New shapes start with round caps, round joins, centered strokes, and a miter limit of 4. Each change is one undo step; a Stroke width drag is one step when you let go.

**Start** and **End** set how much of the outline is drawn: the stretch between them, measured along the outline from its first point, 0 to 100%. A trimmed closed shape's fill is cut with it, closed straight across from where the outline ends back to where it starts, and VECTOR still shows the whole outline, with the part not drawn dashed. They're animation properties: with **Animate** on, set them in the [Keys panel](animation.md#the-keys-panel) or drag their handles along the outline with Vector select.

### Gradients

A fill or an outline can be a gradient. It moves, scales, and turns with its shape, and goes through the palette and dithering as any color does. With shapes selected, choose one on either side of the color box:
- **Linear**: Bands of color across the shape's box, left to right, from its color to the background color.
- **Radial**: Rings of color from the box's middle out to its farthest corner.
- **Solid**: A single color again: the gradient's first color. Picking any color in the box does the same, with that color.

Switching between Linear and Radial keeps the colors. Each change is one undo step. With nothing selected the choices are off: a new shape's fill and outline always start as single colors. The chip shows the gradient's colors. An outline's gradient runs across the shape as a fill's does, so the outline takes the colors of the bands it crosses.

Use the [Node tool](#node-a) (or Vector select or the Shape tool, for one selected shape) to drag gradient start points, endpoints, and color stops. Double-click any color stop to change its color. With one shape selected, its gradient's line shows with any tool, as its box does.

---

## Shape Actions and Boolean Operations

With Vector select, the options row has **Copy**, **Cut**, and **Paste**, and with shapes selected:

- **Forward / Back**: Move the shapes just above the nearest shape they overlap on their own vector layer, or just beneath it. Every other shape keeps its place. Between two vector layers, the layers' order in LAYERS decides which shape is over which.
  The command list (Cmd+K) also has **Selected shapes: To front** and **To back**, which move them to the top or bottom of their own vector layer in one step, and **Duplicate**, copies on top as a paste puts them, leaving the clipboard as it was.
- **Group / Ungroup**: Puts the selected shapes into a [group](#groups), or takes the selected groups apart.
- **Make clip / Release clip**: Groups the selected shapes with the top one as their [clip](#clips). With only clips, or groups with one, selected, the button is Release clip, which makes it an ordinary shape again.
- **Join**: Combines two or more shapes into one compound shape: the bottom one as they show, with its colors, place, and layer, and every outline of the rest. An outline inside another becomes a cutout hole, so a circle and a smaller circle inside it make a ring.
- **Separate**: Splits a compound shape back into independent outlines, each a shape of its own in the same colors.
- **Add**: Merges two or more closed shapes into a single outline covering their combined area.
- **Subtract**: Cuts the upper closed shapes out of the bottom one (a shape cut out of the middle of another leaves a hole). A Subtract that leaves nothing deletes them all.
- **Delete**: Deletes the shapes (or, with a gradient stop selected, the stop).
- **Edit art**: With one art layer selected, steps into it ([Editing an Art Layer](#editing-an-art-layer)).

Add and Subtract keep the bottom shape's colors, outline, and place; the others are gone, and curves stay curves. Edges that meet exactly, as Snap to leaves them, join with no seam and no extra points. The first one you use takes a moment to load. A joined or combined shape can't have more than 500 points.

**Join**, **Add**, and **Subtract** combine shapes, so they're off with a group or an art layer selected: step into the group to combine its shapes. They're off with a [clip](#clips) selected too, as **Separate** is.

The buttons are icons, each named when you hover over it, and each change is one undo step. Group, Ungroup, Make clip, Join, Add, and Subtract, when off, say why on hover (on a phone, tap one). Where the row is tight, its hint goes first (a phone's row never has it), and the buttons that still don't fit are under **⋯** at its end. An off one under **⋯** is grayed and says why only to a tap, not on hover; with a mouse, [the right-click menu](#the-right-click-menu) says why.

### The Right-Click Menu

Right-click on VECTOR for the selected shapes' commands: **Group**, **Ungroup**, **Make clip**, **Release clip**, **Step into group**, **Step out**, **Duplicate**, **To front**, **To back**, **Delete**, **Join**, **Add**, and **Subtract**, with their keys. The menu always has them all; the ones that can't run now are grayed, and say why on hover. A right-click on something that isn't selected selects it first, as a click would; on a point where anything selected is, even under another shape, or on empty canvas, the selection stays. **↑** and **↓** walk the items, **Enter** picks one, and **Esc** or **Tab** closes the menu. While it's open, no other key reaches the shapes, **Cmd** (**Ctrl**) shortcuts included. While you're drawing a Pen shape or dragging, a right-click does nothing. On a Mac, **Ctrl**-click opens it too. There's no long press for it on a touch screen.

---

## Merge Down, Bake, and Flatten

- **Merge down** on VECTOR merges the picked vector layer into the layer under it. Onto the base, with shapes selected, it presses those into the base layer's pixels, where they stop being shapes, with nothing on the canvas changing. Any shape beneath one of them that overlaps it is pressed too. With none selected the whole layer merges and goes, and it asks how first, as a drawing layer's merge into the base does: **Keep crisp cells** presses every shape the same way, and **Blend into source image** makes them part of the image, where the sliders and image filters apply to them ([Merge Down](layers.md#merge-down)). Onto a drawing layer, the whole layer goes, its shapes becoming paint there (or, where paint would show differently by more than a step or two of rounding, cells frozen as they showed, which the converter leaves alone and the paint tools treat as paint), with nothing on the canvas changing. Onto another vector layer, the shapes move to that layer and stay shapes, above the ones already there, so they can still be edited: the selected shapes (the layer stays with the rest), or with none selected all of them, and the layer goes. That needs both vector layers to have the same character settings, since the shapes would look different under other ones. One undo brings the shapes back. A vector layer with its own character settings merges into the base only whole, by way of a drawing layer: Keep crisp cells keeps its characters as they show where its shapes cover cells whole, and Blend into source image redraws it in the base's. Merge down is off in an animation.
- **Bake**, on a still, presses the shapes on vector layers directly on the base into it (not a layer with its own character settings); shapes higher in the stack stay shapes. In an animation, shapes stay shapes, with the sliders burned into their colors ([Baking](layers.md#baking)).
- **Flatten** turns every shape and art layer, with the rest of the drawing, into plain cells as they show, and the vector layers go ([Flattening](layers.md#flattening)).
- **Groups** are never split by Merge down or Bake: either one, on a shape in a group, takes the whole outermost group. Merge down onto another vector layer moves it there as a group. Pressed into the base or a drawing layer, the group goes along with its shapes; a guide in it stays, out of the group. A [clipped](#clips) group is pressed as it shows, and its clip goes with it (a shape under only a hidden part of it stays a shape); onto another vector layer, it keeps its clip.

---

## Animation

Each frame has its own shapes. A Blank frame carries the shapes before it, as it carries cells, and changing one there makes it that frame's own. With **Animate** on, the outlines of the shapes a Blank frame carries show dimmed on VECTOR, cut to their clips as any outline is. Playing and exports show each frame's shapes. A [group](#groups) lives on the frames its members do, and can be keyed and tweened as a whole.

A shape can tween between its keys, moving, turning, reshaping, and changing color on the frames between. The **Keys** panel over the animation bar shows the selected shape's keys, part by part, to select, ease, add, and delete, and shows each part's value to type over ([Tweens](animation.md#tweens)).

---

## Following a Path

You can attach any shape or art layer to a line or another shape (its path) so it moves along that path during animation ([Following a Path in the Keys Panel](animation.md#following-a-path)):
1. Turn on **Animate**.
2. Select the one shape or art layer you want to animate, with Vector select.
3. In the **Keys** panel, open **+ Add key** and choose **Follow a path…** at the bottom.
4. Click the line or shape you want to follow, on any vector layer. A shape that can be the path is drawn thick in the accent color under the pointer. The follower's middle goes onto the path at the point nearest where it was. **Esc**, a click on empty canvas, choosing another tool or tab, or turning Animate off cancels.
5. In the follower's **Along** menu, choose how it follows the path.
6. Mark the path as a **Guide** if you want it to remain invisible in the final artwork.

An art layer can't be a path, nor can a [group](#groups) (though a shape in one can be), nor a shape that follows a path itself. A shape that others follow can't follow a path (a message says so), and a group isn't offered **Follow a path…**. A path can have any number of followers.

### How Followers Behave

- **Every frame**: The link lasts the follower's whole life: it's on its path on every frame it's on, whatever is done to the path there (moved, reshaped, tweened). Where the path isn't on a frame, the follower sits where its own Transform has it.
- **On VECTOR**: A selected follower's path is outlined dashed in the accent color. Its own rotation and size still apply about its middle, and the box's handles rotate and scale it as for any shape.
- **Moving**: Dragging a follower with Vector select slides it along its path, to the point nearest where you drag it. The arrow keys step it along by 1%, with **Shift** by 10%, with **Alt** (**Option**) by 0.1%. Its X and Y in the Keys panel show where it is, and can't be typed while it follows.
- **Editing**: The Node tool edits a follower's points where it shows; moving them moves its middle, and it re-centers on its path. Stepping into a following art layer draws in it where it shows; drawing outside its box grows the layer, and it re-centers on its path.
- **Copy and paste**: A follower copied with its path follows the pasted path. Pasted alone in the same document, it follows the original; in another document, or where the link can't be made, it follows nothing.
- **Join and Separate**: Join keeps the bottom shape's link; Separate gives it to the piece that keeps the shape.

### The Along Menu

- **Moves**: **Move along path using its own keys** (the Along row's keys say how far along it is), **Stay with line start**, or **Stay with line end** (it sits on the path's Start or End as the path is trimmed on each frame, with no keys of its own).
- **Rotate to face path**: The follower turns the way the path runs, its own rotation on top, so a shape drawn pointing right points along the path (shapes only).
- **Motion**: **Smoothly**, **By half cells**, or **By whole cells**, as a Transform tween's motion, for its place on the path (an art layer always lands on whole cells).
- **Stop following path**: The follower lets go of its path on every frame and goes back to where its own Transform has it. Undo brings the link back.

Each choice is one undo step, and the same on every frame of the follower's life.

### Guides

A guide is a path you don't want drawn. With a shape selected that others follow (or that's a guide already), **Guide** in the Keys panel's top line turns it into one. A guide draws nothing in the cells, the exports, Merge down, or Bake, and shows on VECTOR as a thin dashed outline, even with Animate off; click it on the outline, not inside. Merge down and Bake leave a guide a shape, and merging a path presses its followers with it.

---

## Rooms

In a room, everyone drawing can draw and change shapes, and everyone sees them as they're drawn. A shape is one piece of the drawing, like a cell: when two people change the same shape at once, the change heard last is the one that stays, and undo takes back only your own changes. **Merge down** and **Bake** are the host's. Watchers see the art the shapes make. A room's drawing can have as many vector layers as any drawing, up to its 64 layers in all.

Art layers travel the same way: each one is a single shape, and every edit made inside it reaches everyone as a change to that shape.
- **One at a time**: One person at a time draws in an art layer. While someone is inside one, everyone else sees its box on VECTOR, labeled with who it is (for example, **Ann is currently editing this layer**).
- **Locked for others**: Others can still select it, but they can't step in (**Edit art** is off, and its tooltip says who is drawing), move, restack, or delete it, or undo or redo a change to it. Phosphor says who's drawing there instead.
- **At the same moment**: If two people step into the same layer at once, the one the host hears first keeps it, and the other is stepped out and told who has it.
- **Host actions**: While anyone else is inside an art layer, the host can't **Clear layer**, **Merge down**, **Blend into source image**, **Bake**, **Flatten**, or change the canvas size, since those send everyone the whole document again.
- **Freeing a layer**: The layer is free again once that person steps out, leaves the room, or stops drawing. A host can free a layer held by someone who has gone idle inside it with **Back to watching** in that person's **⋯** menu in **N here** ([Drawing Together](social.md#drawing-together)); they can be made an artist again afterward.

---

## Saving

Shapes are saved as shapes: a `.pho` file, autosave, and Versions keep them editable, and an animation's frames each keep their own. Exports (`.ans`, PNG, GIF, and the rest) have the shapes' converted cells, as they show.

---

## Importing SVG

An `.svg` file comes in as shapes, never as a picture, so its curves stay editable: move and scale them, drag their points into line with the cells, recolor them, or change them from frame to frame.

- **From the start screen**: Drop an `.svg` file (or pick one with **Choose a file**) to open it as a new drawing on VECTOR, at the default size, named for the file.
- **Over a drawing**: Dropping one asks what to do. **Add to this drawing** puts its shapes on VECTOR, on the current frame; **Open as new project** replaces the current artwork. In a room, Add is the only choice.
- **Where it lands**: Art bigger than the canvas is scaled down to fit inside it (less a margin of 2 grid pixels), its proportions kept; art that fits keeps its size, one SVG unit to a grid pixel. Either way it's centered. Its size is the file's viewBox (or its width and height when there's no viewBox).
- **Selected**: The file's group is selected with Vector select (or the shape, for a file of one), ready to scale. The whole import is one undo step.
- **Stroke widths**: They scale with the art when it comes in, once. After that they stay as they are when you scale the shapes, as every shape's do (between 0.5 and 64).
- **Colors are the file's**: Black art lands black, so paint the background first, or recolor the shapes with the Fill and Stroke chips.
- **Groups**: Everything lands in one group named after the file (its extension off), with the file's own groups inside it, so the whole import moves, scales and recolors as one and steps apart with a double-click. A file that is one group lands as that group, named after the file; a file of one shape lands as that shape, in no group. A group that holds nothing is left out, and one that holds one thing isn't made (the thing comes in on its own). Groups that wouldn't fit (past the limit on the frame, or nested past the depth a group can go, counted from the group you've stepped into) are folded into the one above them, innermost first, before anything is refused. A clipped group folds only past the depth, past the limit once no other group is left to fold, or when its clip has more points or outlines than a shape may have; its clips are left out then, and the message says so.
- **What comes in**: Paths (every command, arcs included), rectangles (rounded too), circles, ellipses, lines, polylines, and polygons, inside groups, nested SVGs, and `use`, which come in as **groups** (an `<a>` too; a group's name is its Inkscape label, its `data-name`, or its id, and one with none is "Group n"); every transform; fills and strokes from attributes, `style` attributes, and style sheets, inherited as SVG has them; fill rules, caps, joins, and miter limits; linear and radial gradients on fills and outlines (with their focal points, either units, their transforms, and gradients that take from others; reflect and repeat come in as plain). Each element is one shape, and a path of several parts is one shape of several outlines, its holes kept. SVG strokes are always centered, so imported ones are too.
- **Clip paths**: A shape, group, or `use` with a clip path comes in as a [clipped group](#clips): the clip path's shapes are its clips (outlines with no fill or outline of their own, under the clip rule, on top as Make clip puts one, so a click on an outline takes it), and what it clips is inside with them, so the art looks as it did, outlines that cross the clip's edge cut there too. A clipped group with no name from the file is "Clip n", as Make clip names one. Step into the group to move or reshape a clip, or release it. A clip path in either of its units (`userSpaceOnUse` or `objectBoundingBox`) comes in, with its transform; a clip path inside a clipped group is a group inside that one. A clip path with a clip path of its own, or a shape in it with one, comes in as one clip of the region they leave. A clip path that hides everything (one in a box's units on something flat, or only groups in it) brings nothing in. A clip given as a CSS shape instead of a clip path (`clip-path: circle(…)`, `ellipse()`, `inset()`, `polygon()` or `path()`) comes in as one clip, sized as browsers size it: against what it's on with its stroke unless the value names a box (`fill-box`, `stroke-box`, `view-box`, or a CSS box such as `border-box`), under the shape's own fill rule.
- **Masks**: A mask that only shows or hides comes in as clips too, the same way: under luminance (the default) its white shapes show what's under them and its black ones hide it, in the order they're drawn, and under `mask-type: alpha` every painted shape shows it, whatever its color, within the mask's rectangle (10% round what it's on, unless the file gives one), in either units (`maskUnits` and `maskContentUnits`). White or painted shapes wholly inside that rectangle are the clips themselves, under their fill rule; a mask with black in it, a shape across its rectangle, or a shape in it with its own clip path or mask comes in as one clip of the region it leaves. So Figma's alpha masks, and a window cut out of a panel by a black shape, land as they look. An element with both a clip path and a mask is a clipped group with a group of the mask's clips inside it. A clip path or mask on the outermost `svg` clips the file's group (kept then even round one shape), in the `svg`'s own size before its viewBox, as browsers draw it.
- **What doesn't**: Text, images, filters, patterns, markers, and dashes (a dashed line comes in solid). A clip path with text in it (or a `use` of it), one that isn't displayed (it clips nothing, as Chromium has it), one that loops, or one that names nothing, isn't applied: what it's on comes in whole. Nor is a CSS shape the file gets wrong, one of another kind (`xywh()`, `rect()`), or one in units with no size here (`em`). Nor is a mask that fades, since a shape can't be partly see-through: anything gray in it, a gradient (even an all-white one), an outline, an opacity or fill opacity under 1, a see-through color, a pattern, markers, a filter, text, or an image, or a mask that isn't displayed, loops, or names nothing. When something is left out, a message says what. An image in a clip path is passed over, as Chromium has it: the rest still clips, and a clip path of only an image hides what it's on. Convert text to paths in your vector software before exporting to SVG.
- **Limits**: A file that would go past 1,000 shapes on the frame (its groups count, folded away first as above), or 500 points in one shape, brings nothing in; the message says how many it has, so you can simplify it first. A file that isn't SVG says so and changes nothing.
- **Safety**: Nothing in the file runs or loads: it's read as data, never shown as a page.
