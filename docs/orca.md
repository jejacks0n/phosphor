# Phosphor in Orca

[Orca](https://github.com/stablyai/orca) can open a `.pho` file in Phosphor itself, with the plugin in `orca/`: the whole
editor, in Orca's tab, on the file Orca has.

## Saving

Orca saves the file, as it saves any other: a moment after each change, the drawing goes into Orca's tab as the file
**Save project** would write, and the tab shows it changed. **Cmd+S** (Ctrl+S) in the tab writes it. A save takes what
you're in the middle of too: a line of typing, a stroke, a slider. There's no **Save** or **Export** of Phosphor's own,
and Orca keeps no undo of its own: **Cmd+Z** is Phosphor's undo.

**Cmd+S** with nothing new writes the file again as it is. Orca saves a binary file only when its tab has a change
waiting; with none, it treats the file as text, has no text to compare, and says the file changed on disk. So when you
press **Cmd+S** (Ctrl+S on Windows and Linux) in the drawing, Phosphor hands Orca the file again, the same as it is,
and Orca saves it. Phosphor can't see a save from Orca's menu, **Cmd+S** pressed outside the drawing, or Save on another
key in Orca's settings, so those still say it when nothing is new (nothing is written, and the file is as it was).

When the file changes outside (Phosphor saving it, or a script writing it), the drawing in the tab opens again from it,
and its undo starts afresh. Orca's tab keeps unsaved changes only while it's open.

Orca closes a tab's page while you're in another tab, and loads it again when you come back: the drawing opens again
from Orca's copy, unsaved changes and all, and its undo starts afresh. It comes back where you were: the same tab
(ANSI, VECTOR or SAUCE), layer, frame, zoom and place in the art, and the Text tool's cursor. That's kept in Orca's
storage for Phosphor, for each drawing by its id (a copy of a file is the same drawing), for the last 50 drawings.

A plugin that keeps data on the drawing's cells writes its own part of the file ([The .pho file](pho.md#plugins-chunks)),
and only a plugin that's running can. When the file has such a part and the plugin that wrote it isn't running in the
tab (it isn't one this build ships, it's off, or its save failed), nothing goes to Orca and Phosphor says so: saving
would lose what the plugin keeps there, such as euphio's screens. Your changes stay in the tab, unsaved.

## The layout

Phosphor in Orca is laid out as it is on a phone, whatever the width of the tab: the drawing takes the whole tab, **☰**
opens the settings from the left and **«** opens **LAYERS** over the art from the right. Dialogs are the size they are
on a computer.

**LAYERS** has a pin at the right of its tabs. Pinned, the panel stays beside the art instead of over it, as wide as you
drag its edge, and the settings drawer opens beside it. Pressing the pin again puts it away, shut, and **«** opens it
over the art again. Whether it's pinned is kept for the next file you open.

## What's left out

Orca's tab reaches nothing outside the plugin's own files, so what needs the network isn't there: **SOCIAL** and rooms,
the issue report, and the font library on the Fonts page (its 2,400 fonts are also more files than an Orca plugin may
hold). Nothing opens another file or starts a new drawing: the drawing is the file Orca opened.

## Plugins

Orca's tab has the plugins its build ships, and no others: Orca refuses the way Phosphor loads a plugin's script
anywhere else, and the Marketplace is out of reach. The plugins a build ships are named by `PHOSPHOR_ORCA_PLUGINS`, their
folders separated by `:`, each with its `phosphor-plugin.json`; set it in `.envrc` (`.envrc.example` has euphio's). The
build says which it ships. The tab installs each when it opens, and again when the build has another copy.

## Building and loading it

```sh
npm run build:orca           # builds the editor into orca/editor/, with the plugins PHOSPHOR_ORCA_PLUGINS names
orca plugin dev load orca    # once; after a build, `orca plugin dev reload`
```

Orca asks once for approval. The plugin asks for no access: it runs in Orca's isolated frame and reads only the `.pho`
it opens.

## How it works

`npm run build:orca` is the web app built with `VITE_ORCA=1` (`vite.config.js`'s `phosphor-orca`): relative addresses,
hash routes, no font library, and not minified, since Orca's check of a plugin's scripts can't parse Vite's minified main
chunk (browsers run it). The page drops the guard that hides a framed page (`orcaPage`). The phone layout is the
layout's breakpoint made to always hold: `desktopQuery` and `phoneQuery` in `src/social/config.js` for scripts, and
`phoneMedia` for the CSS, which fails the build on a form of that breakpoint it doesn't know.

`src/lib/orcaDocument.js` follows Orca's document through `orca.document.session`: it opens the bytes Orca hands over
as the project, and again when the session says the file changed outside. A change (the project's `editVersion` or
saved settings) makes the file half a second later with the project store's `orcaFile` (what Save writes, plugins'
chunks included), hands it to the session, and marks the drawing saved as of the moment it was made; one at a time, never
during a stroke. Orca's `editor.flush`, before it saves, makes one at once, with what's open folded in; after Orca's
default Save key in the frame (Cmd+S on a Mac, Ctrl+S elsewhere, seen by a keydown listener: Orca's shell forwards the
key and doesn't stop it; it counts for `ASK_MS`, for the flush the save sends at once), a flush with
nothing new hands the session its value again, so Orca's save of the binary file has a draft (without one it takes the
text save, whose missing disk signature reads as "changed on disk"). Its other flushes (a reload, a tab shown) carry no
reason and send only what's new. A file without a
`phPg` chunk the opened one had, from a plugin that still has records or layer settings on the drawing, isn't sent (`orca.chunkLost`, said
at each save). An edit Orca refuses on its save leaves the drawing unsaved (`orca.refused`).
In this build `saveProject` saves nothing, `src/lib/commands.js` has no command for another file or a room, there's no
start screen (the work area is empty until the file opens), and autosave brings no earlier drawing back at start. Where you were in each drawing is `phosphor.orcaPlaces` in
localStorage (`keepPlace` as it changes, `goBack` once a drawing opens; the scroll comes back through the ANSI view's
`viewToRestore`, as a room's does).

The plugins a build ships are `orcaPlugins` in `vite.config.js`: their manifests and scripts are `virtual:orca-plugins`,
which `installShipped` installs, and each script is also `plugins/<sha256>.js`. In this build `importScript`
(`src/plugins/script.js`) imports that file for a script's text rather than a `blob:` address, so a script runs only as
the build shipped it.
