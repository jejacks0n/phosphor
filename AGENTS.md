# Working on Phosphor

Phosphor is a Vue 3 + Pinia app that turns images into ANSI art and lets you draw on it. People
extend it for their own use; these notes are for anyone (person or coding agent) changing it.

## Commands

```bash
npm install
npx playwright install --with-deps chromium   # once, for the browser and end-to-end tests
npm run dev                       # http://localhost:5173
npm test                          # lint, unit, browser and end-to-end tests: run before you call a change done
npm run test:unit                 # or one layer: test:unit, test:browser, test:e2e
npm run test:update               # rewrite reference files (see below)
npm run build
npm run desktop                   # the desktop app (Electron), built first
npm run build:desktop             # the desktop build alone, in dist-desktop/ (packages: npx electron-builder)
npm run test:e2e:desktop          # the desktop app's end-to-end tests, not part of npm test
npm run test:performance          # the benchmarks in tests/performance: minutes, print tables, assert nothing, not part of npm test
```

Addresses are path addresses (`/social`) on the web, so the host serves `index.html` for every path (Cloudflare
does). An old hash address (`/#/social`) is rewritten to its path on load. `VITE_ADDRESSES=hash npm run build` builds
hash addresses instead, and the desktop app always has them. The end-to-end tests run on the path build.

## Where things live

- `src/store/ProjectStore.js`: the document's state and getters. Its actions are in
  `src/store/project/`, one file per area, joined in `ProjectStore.js` by `combineActions` (which
  refuses a name defined twice):
  - `document.js`: new image or canvas, open, save, export, the filename, opening a project's parts
    (`openParts`), restoring what autosave kept (`restoreDocument`), an art file held and read again (`readArtAgain`),
    and the cells as a caller sees them, for the exports that are pictures (`callersView`)
  - `rendering.js`: the grid's size, renders and recomposites, the cells the views show
  - `reading.js`: colors and cells under a point, without changing anything
  - `editLayer.js`: paint, typing, flipping, clearing the edit layer
  - `baseLayer.js`: the base layer's own pixels and pins
  - `selection.js`: copy, cut, paste and floating moves
  - `merging.js`: Merge down, Into the image, Bake, Flatten
  - `vector.js`: the vector layer's shapes: added, changed, restacked, deleted, and the cells they cover drawn again;
    groups made, unmade, renamed and stepped into (`groupShapes`, `ungroupShapes`, `renameGroup`, `stepIntoGroup`,
    `stepOutOfGroup`)
  - `layers.js`: the layers' names, eyes and own character settings (`setLayerChars`), layers added, moved, deleted and duplicated, and the cells layer in use (`useLayer`)
  - `sliders.js`: slider moves as undo steps, and iCE colors as one (`setIceColors`)
  - `font.js`: the drawing's bitmap font (`setDrawingFont`), the width it's drawn at (`setDrawingFontWidth`) and its character set (`setDrawingFontCharset`)
  - `codes.js`: the drawing's codes: which kinds are on (`setCodeKinds`, and `keepKindOn`, one turned on inside an
    open edit), a record set, changed or removed with its placeholders (`setCodeAndValues`, a code typed asked of its
    format first, and `setCode`, with none), and moved onto another place (`moveCode`), a row laid out moving with it
  - `history.js`: recording edits, undo and redo
  - `animation.js`: frames: moving between them, adding, deleting, reordering, timing, a whole movie's palette
  - `sharing.js`: the document shared with a room: slices of an edit going out, changes heard, undo asking the host
  - `sharingHost.js`: a host's side of that: the ledger kept, an artist's change numbered, the project, base and settings sent
  - `sharingArtist.js`: an artist's: slices held and sent, what's asked of the host, a check, the project opened
  - `handover.js`: the numbering moving between people: a host's reload, a handover, a new host, an artist who's ahead asked
  - `shared.js`: constants the groups share, and the settings an edit carries in its undo step (`CARRIED`, `carry`)

  Actions call each other through `this` (they're all one store), so the files don't import each
  other. A new action goes in its area's file; `tests/browser/store-actions.test.js` lists every
  action, so update it with the new name.
- `src/store/WorkspaceStore.js`: the editor around the document: the tool, colors, selection, views. Of those, the
  person's own choices (the colors, what the picker picks, the tool on each tab, the tools' options) are listed in
  `src/store/kept.js`, each kept in localStorage under its key, with what it may hold; a new one goes there.
- `src/composables/useAutosave.js`: writes the document to the browser as you work and brings it back,
  with `src/document/autosaveRules.js` (when, and what goes) and `src/document/autosaveStore.js` (the
  IndexedDB storage).
- `src/router.js` and `src/lib/addresses.js`: the address (which tab, SOCIAL page and room) and Back,
  Forward and reload. The stores are the truth; the router follows them, and `reconcile` is the one
  place that navigates. `addresses.js` is the table of paths, where an address may land, and the path an old hash
  address (`/#/social`) means.
- `src/document/frames.js` (a frame as data, what it resolves to) and `src/document/FrameBuilder.js` (a frame's cells, made the way a still's are), with `src/composables/usePlayback.js` (playing) and `src/lib/CastFile.js` and `src/lib/GifFile.js` (exports; a GIF's palette and file are made off the page in `src/lib/gifWorker.js`, with `src/lib/GifEncoder.js`): animation.
- Vector groups ([docs/vector.md](docs/vector.md), Groups): `src/document/groups.js` (a group's record, the tree its
  records' `in` makes, and `resolveGroups`, which gives what draws and hits shapes their places in grid pixels), the
  group actions in `src/store/project/vector.js` and `src/components/VectorContextMenu.vue` (VECTOR's right-click menu).
  Its tests are `tests/unit/groups.test.js`, and `vector-groups.test.js`, `vector-context-menu.test.js` and
  `social-drawing-groups.test.js` in `tests/browser`.
- Codes ([docs/layers.md](docs/layers.md), Codes): the kinds of a board's codes a drawing may have, each known by its
  shapes alone (Synchronet Ctrl-A, pipe colors, @-codes, percent codes, Mystic's and ENiGMA½'s), the ids of those on
  kept in one setting (`codeKinds`, chosen in Codes in); the Synchronet codes a drawing can't hold as cells, kept in one
  map on the drawing (`codes`, a place `'col,row'` to its record `{ text }`), its Ctrl-A codes and its @-codes, which
  are laid out as a board prints them, each taking the cells its value takes, with the placeholders a drawing gives them
  (`codeValues`, a code's name to its value) and the store's `laidCodes`; the pipe colors a file had, kept in a list
  beside it (`colorCodes`, a place and its codes, `0,0|07 5,0|16|15`) and caught up to the art each time they're shown
  or written; and those typed in the art, like `%UN`. What a kept Ctrl-A code means is its format's (the official
  Synchronet plugin's, through plugin API level 4: `keep`, `read.measure` and `write.code`), and an @-code's room is
  Phosphor's own; Phosphor keeps the records, their places, joins and limits, and counts them. `src/lib/atCodes.js` (one
  @-code as a board reads it: its shape, its format, the names that print nothing, a word code's starting value and the
  cells it takes), `src/lib/codeLayout.js` (a row of records laid out, the one place a width is decided: `layRow`,
  `laidOut`, the cells a caller sees, `callerCells`, the cells a writer leaves out, `leftOut`, the row laid again after
  a change, `rowAfter`, and where a shift stops, `stopOf`; `cleanCodeValues`), `src/lib/codes.js` (the kinds' table,
  `KINDS`, and its finder, `typedCodes`, `kindOfCode` and `scanKinds`; `cleanKinds`; `rereads`, whether Codes in reads
  the held file again; caret notation, a map's places and size, typed codes found and hidden, and the map after a shift:
  `rowShifted`,
  `linesMoved`, `cropped`), `src/lib/colorCodes.js` (the color list read, written and cleaned, `cleanColorCodes`, and
  caught up to the art, `caughtUp` and `pipeRows`), `src/lib/codeCheck.js` (the one check on a record's text, its shape
  alone with no plugin, and `cleanCodes`, a map from outside as a drawing may hold it), `typedCodeOk` and `codeFormat`
  in `src/plugins/formats.js` (a code a person types, asked of the format whose `measure` reads it), the reader
  (`readArtFile` in `src/lib/ArtFile.js`, which reads pipe colors when asked and says what a file holds of each kind,
  the records kept by `src/lib/Terminal.js`; a plugin's format first, through `readArt` in `src/plugins/formats.js`,
  with `keptBy` and `keepsCodes`) and the writers (`src/lib/AnsiFile.js`, with `unwrittenCodes`, the Export dialog's
  count, asked through `codesLeftOut`, and `src/lib/TextFile.js`, plain text in UTF-8 or CP437 with the pipe colors
  written back), the actions in `src/store/project/codes.js` (`setCodeKinds`, `keepKindOn`), the held file
  (`project._artFile`) read again by `readArtAgain` (`src/store/project/document.js`), a shift followed by `followCodes`
  (`src/store/project/shared.js`, both lists) inside its undo step (`src/store/project/history.js`), a row laid out
  moved when a code's room changes (`relaid` and `relay`, `shared.js`) and a code's room kept from typing
  ([docs/model.md](docs/model.md) R19), with the keys an edit carries (`CARRIED`, `carry`, in `shared.js`),
  `src/components/CodesDialog.vue` (Codes in, mounted by `App.vue`), and `src/components/CodeChips.vue` (the chips over
  the ANSI view, mounted by `AnsiEditor.vue`: a kept chip's box, its drag and a new one placed, a laid code's chip over
  its cells and its box's Placeholder, the plugin offered for a typed code no format on offer keeps, `findCodeOffer` in
  `src/plugins/offer.js`, and a color beside a kept chip), with `src/components/ColorChips.vue` (the small color chips),
  `src/composables/useTouchHold.js` (a touch begun on a chip held until it ends) and the Codes button in
  `AnsiStatusBar.vue`. Its tests are `codes.test.js`, `code-check.test.js`, `at-codes.test.js`, `code-layout.test.js`,
  `at-code-file.test.js`, `color-codes.test.js`, `pipe-colors-file.test.js`, `text-file.test.js`, `ctrl-a-file.test.js`,
  `ctrl-a-export.test.js` and `art-file-round-trip.test.js` in `tests/unit`, `codes.test.js`, `codes-dialog.test.js`,
  `codes-open.test.js`, `codes-shift.test.js`, `codes-layout.test.js`, `codes-selection.test.js`, `code-chips.test.js`,
  `pipe-colors-export.test.js` and `ctrl-a-export.test.js` in `tests/browser` (and the placeholder in a picture's
  export, with `tests/support/callersMenu.js`, in `png-export.test.js`, `gif-export.test.js`, `art-files.test.js`,
  `pho-picture.test.js` and `pho-terminal.test.js`), and `codes.spec.js` in `tests/e2e`.
- `src/document/`: the document's data (layers, cells, history, files); `projectIO.js` holds the project's file forms and the `.pho` wrapper, a PNG with the project in a chunk of its own, and `phoTerminal.js` the form of it a terminal shows when it's printed, its picture compressed by `src/lib/Deflate.js` when the browser's compression won't do ([docs/pho.md](docs/pho.md); the picture is `cellsPng` in `src/lib/PngFile.js`); `src/lib/`: the libraries
  (cells, colors, the image pipeline, exports); `src/tools/`: one file per tool.
- What a cells layer holds (paint, paint blocks, characters of someone's own) and what paint, Merge down, Retouch,
  Colors only and the PIXEL view's Overlay do with each: [docs/model.md](docs/model.md), numbered rules that say where
  each lives and which tests hold it. Read it before changing any of those paths; a change to a rule changes it there,
  in the same commit, and its tests name the rule.
- The color layer ([docs/layers.md](docs/layers.md), The Color Layer): `src/components/ColorLayer.vue` (the box under the
  color pair, tabs Colors | Palettes), framed by `src/components/FloatingPanel.vue` (the character palette layer uses it
  too: small, floating, dialog and whole-window sizes); `ColorsPage.vue` (the picker) and `ColorPalettesPage.vue` (This
  drawing, Favorites, Library, Search Lospec, Use and Put back), with `ColorList.vue` (the Custom color list's editor in
  This drawing: swatches, the picked color, Import and Export) and `src/lib/colorList.js` (a list read, written and
  changed); `src/components/ArrowIcon.vue` draws every arrow (no arrow glyphs in templates or strings); favorites and the
  shipped set, `src/store/ColorLibraryStore.js` and `src/lib/colorPalettes.json`, written by `scripts/color-library.mjs`
  (`npm run colors`, run by hand, never in CI); Lospec, `src/lib/lospec.js` (a palette's slug, its address, its answer
  read), and `desktop/lospec.js` for the desktop app. Its tests are `color-list.test.js`, `lospec.test.js` and
  `desktop-lospec.test.js` in `tests/unit`, `color-layer.test.js`, `colors-page.test.js`, `color-palettes-page.test.js`,
  `color-list.test.js`, `color-library-store.test.js` and `desktop-color-palettes-page.test.js` in `tests/browser`, and
  `color-list.spec.js` (Search Lospec and the phone's color layer too) and `color-keys.spec.js` in `tests/e2e`.
- The SOCIAL tab: `src/social/` (the network and crypto modules: API calls, the lobby socket, keys
  and passes, Turnstile, names, the server's error words; for rooms `wire.js` (messages between
  browsers), `peer.js` (WebRTC), `hosting.js`, `watching.js`, `pending.js` (an artist's changes with no number yet), `thumbnail.js`
  (the lobby picture) and `chat.js` (the text rule, the kept log and its pages, the allowance); and in `src/document/`,
  `ledger.js` (who drew what, for undo and the numbers) and `changes.js` (a change as data, its hash, the tail)),
  `src/store/SocialStore.js` (who you are, your pass, the lobby), `src/store/RoomStore.js` (the room
  you host or watch), `src/store/DrawingStore.js` (who's an artist, invitations, cursors; a host's side in `src/store/drawing/host.js`, an artist's in `src/store/drawing/artist.js`) and `src/components/social/` (one component per page; the chat is `ChatPanel.vue`, `ChatFoot.vue` and `ReportDialog.vue`; the question asked before anything of SOCIAL runs is `ConsentDialog.vue`, with the wait in `SocialStore.boot` and its version in `src/social/consent.js`). Its tests are the
  `social-*` files in `tests/unit`, `tests/browser` and `tests/e2e`; the end-to-end fake server is
  `tests/e2e/social-support.js` ([docs/testing.md](docs/testing.md)).
- The desktop app ([docs/desktop.md](docs/desktop.md)): the web app in Electron, with rooms by address and no server.
  The build is `VITE_DESKTOP=1`, and its branches sit behind `import.meta.env.VITE_DESKTOP === '1'`, so the web build
  leaves them out. `desktop/` is the Electron side: `main.js` (the windows, the `app://phosphor/` origin it serves
  `dist-desktop/` from, quitting), `preload.cjs` (`window.phosphorDesktop`, the page's one way in), `roomService.js`
  (the room API on this computer: greetings, asks, channels, hand-overs), `addresses.js` (where others can join),
  `selfPass.js` (passes checked in Node), `lospec.js` (the Palettes page's Search Lospec: one palette asked of
  lospec.com by its slug), `issueReport.js` (an issue report's one post, checked first), `clipboard.js` (the clipboard read at the click of File > New from Clipboard, handed to the page, which has no leave to read it), `menu.js` (the menu bar, in the page's words), `files.js` (files opened,
  saved and kept in Open Recent, and the user data folder, `work.phosphor.app`) and `windows.js` (where a file opens, where a new window sits, the two-phase leave of
  a close or quit). The page's side: `src/social/desktop.js` (the door to the preload),
  `socketPeer.js` (a WebSocket in a data channel's shape), `address.js` (what someone types to join),
  `selfPass.js` (passes signed by their own key) and `windowKey.js` (a window's identity: the computer's key for one
  window at a time, its own for the others), with `src/components/social/DesktopStartPage.vue` in the lobby's
  place and `src/composables/useDesktopMenu.js` running the menu's commands and Check for Updates. Packaging is `electron-builder.yml` (the icon, `build/icon.png`, drawn by `node build/make-icon.mjs`; `build/installer.nsh`, `build/phosphor-mime.xml` and `build/phosphor.thumbnailer`, a `.pho` previewed as the PNG it is on Windows and Linux; on macOS, Finder's thumbnail is the app's own extension, `build/thumbnail/`, built and signed by `build/thumbnail.mjs`), released by `.github/workflows/desktop.yml` only on a version tag (`v1.2.3`, or a
  pre-release's, `v1.2.3-beta` or `v1.2.3-alpha`, either with a number after it, `v1.2.3-beta.2`, and no other form:
  package.json's version, higher by semver than every version tag before it, checked by `scripts/release-tag.mjs`, on a
  commit main's tests passed, with every signing secret set unless it's an alpha: the same script's `signing`, and
  [docs/desktop.md](docs/desktop.md)'s Signing), which also publishes phosphor.work for a release or a beta (not an alpha, whose web side
  is next); every push to main publishes next.phosphor.work (`.github/workflows/deploy.yml`). Its
  tests are the `desktop-*` files in `tests/unit`, `tests/browser` (the `browser-desktop` project) and `tests/e2e`.
- Plugins ([docs/plugins.md](docs/plugins.md)): `src/plugins/` (`manifest.js`, a stranger's `phosphor-plugin.json` read
  into a clean manifest, and the color slots; `zip.js` and `package.js`, a folder, a `.zip` or a lone manifest read into
  the manifest and the script it names; `script.js`, a script's export read into clean solvers, brushes, shapes, filters
  and formats; `extensions.js`, the extensions a format and a manifest's `opens` may name, and `opensMismatch`, whether
  `opens` is what the script's formats read, checked at install; `official.js`, the official plugins' `opens` read from
  their manifests at build (`virtual:official-opens`) for the open pickers; `offer.js`, which plugin would open a file
  Phosphor can't read (turn on, update or install), `installWords.js`, the install question's words, shared with the
  Plugins dialog, and `src/components/PluginOffer.vue`, the question; `icon.js`, a brush's or shape's SVG icon read and
  rebuilt, so none of a stranger's markup reaches the page; `solvers.js`, the registry of a script's parts (its solvers,
  brushes, shapes, filters and formats by ref), the layer's options and the stand-ins; `filters.js`, a filter's values
  as a drawing keeps them (`filterOptions`) and the settings column's groups; `formats.js`, the formats on offer and the
  extensions they add, the wait for the plugins' first load before a file is asked about (`formatsReady`), which format
  claims a file, the file read and the drawing written through it, and the Export dialog's palette refusal and notes;
  `hangMark.js`, the mark a script leaves while it runs, so a plugin that froze the page starts off next time;
  `words.js`, a plugin's words by language shown in the app's language (`shownWords`; `readWords`, which reads them, is
  in `manifest.js` beside `plainText`); `themes.js`, a theme value naming a plugin's theme, what it resolves to, the
  copy kept for `index.html`'s first paint, `?plugins=off`; `storage.js`, the IndexedDB records),
  `src/lib/PluginSolve.js` (a plugin solver's passes in JavaScript, the reference its shader must agree with; its
  shader's side is in `src/lib/ShapeMatcher.js`, and the agreement check in `src/document/Renderer.js`),
  `src/lib/Terminal.js` (the terminal Phosphor's art reader and a format's `code` share, and the frozen face a format is
  handed), `src/lib/FormatError.js` (a format's bad call or answer, at its field), a format read in `src/lib/ArtFile.js`
  and written by `CellWriter` in `src/lib/AnsiFile.js`, `src/tools/pluginBrush.js` (a plugin brush as a tool, and a
  stroke's `paint`), `src/tools/pluginTool.js` (what a plugin's brushes and shapes share: their options in the toolbar,
  the hang mark on a first call, a failure said), the Shape tool's plugin shapes in `src/tools/vshape.js`, the plugin
  brushes beside the built-in tools in `src/tools/index.js` (`pluginTools`), a filter's passes in
  `src/lib/WebGLProcessor.js` (after the effects, before the color sliders), `src/store/PluginStore.js` (installed
  plugins, the themes on offer, Reload, Follow file and Allow, and the Marketplace's list and installs from it); the
  Marketplace: `listing.js` (a listing's rules: the wiki's links, reading `plugins.json`, raw URLs, what a card's button
  is), `hash.js` (sha256) and `market.js` (the page's fetches, hash-checked), `desktop/pluginList.js` (the desktop main
  process's two fetches: phosphor.work's list and raw GitHub only), `scripts/plugin-list.mjs` (builds `plugins.json` in
  CI, in `.github/workflows/deploy.yml` for next and `.github/workflows/desktop.yml` for a release, and refreshed by
  `.github/workflows/plugin-list.yml`), `src/components/PluginMarket.vue` (the Marketplace tab) and the fixture list
  `tests/fixtures/plugin-list.json` (the dev server answers `/plugins.json` with it, and its plugins' files at
  `/dev-raw/`, in raw GitHub's place, from `vite.config.js`'s `devRawFile`), `src/components/PluginsDialog.vue`,
  `src/components/SolverOptions.vue` (a solver's options in the Characters section, and a filter's in its group, which
  `src/components/ControlPanel.vue` draws after Image filters) and `src/composables/useTheme.js` (the theme on `<html>`;
  `index.html`'s inline script paints it before the app starts by the same rules). A plugin's script runs only after the
  person says Install; it is the one code a plugin brings. A plugin solver is a kind of By shape, with the rule R12 in
  [docs/model.md](docs/model.md); a plugin brush's paint follows R5 there. Its tests are the `plugin-*` files and
  `solver-options.test.js` in `tests/unit` and `tests/browser` (a brush's in `plugin-brush.test.js`, a shape's in
  `plugin-shape.test.js`, a filter's in `plugin-filters.test.js` and `plugin-filter-gpu.test.js`, a format's in
  `plugin-formats.test.js` and `plugin-format-export.test.js`, the offer's in `plugin-offer.test.js` (`tests/unit`,
  `tests/browser`) with `plugin-extensions.test.js` and `plugin-official.test.js` and `tests/e2e/plugin-offer.spec.js`,
  an icon's in `tests/unit/plugin-icon.test.js`, the examples' in `tests/browser/plugin-examples.test.js`; the reading
  and writing through a format in `format-reader.test.js` and `format-writer.test.js`, the terminal's face in
  `terminal-face.test.js` and a window's extensions in `desktop-openable.test.js`, in `tests/unit`; Synchronet's format
  in `ctrl-a-file.test.js`, `ctrl-a-export.test.js` and `art-file-round-trip.test.js` in `tests/unit` and
  `ctrl-a-export.test.js` in `tests/browser`), `tests/browser/plugins-dialog.test.js` and `tests/e2e/plugins.spec.js`,
  with the official plugins in `plugins/` (Midnight, OLED and BBS, dark themes, OLED's background pure black, BBS's
  colors the 16 CGA ones and its fonts IBM's VGA; Rain, a light one; Outlines, a solver; Smear, a brush; Superformula, a
  shape; Aberration, a filter; and Synchronet, a format, `plugins/synchronet/`, which opens and exports Synchronet
  Ctrl-A `.msg` and `.asc` files, Phosphor itself having none; they aren't in the app's build, and people install them
  from the Marketplace) and, in `tests/fixtures/plugins/`, `outlines.zip`, as GitHub makes one.
- Issue reports: a bug report to the developer from a pre-release build, never to be confused with SOCIAL's reports of
  a person or a room (`ReportDialog.vue`). `src/lib/buildStage.js` (which builds are an alpha or a beta: package.json's
  version, or running on next), `src/components/BetaBanner.vue` (the small screen under the settings panel's logo),
  `src/components/IssueReportDialog.vue`, and `src/lib/issueReport.js` (what's sent and what the server answers: the
  whole contract, `POST /issue-reports`), with its error words in `src/social/messages.js`, the drawing made without
  saving by `projectFile` (`src/store/project/document.js`), and for the desktop app `desktop/issueReport.js` behind the
  preload's `sendIssueReport` (the desktop app's Help > Report an Issue… opens it too, in every version, releases
  included: `desktop/menu.js`). The session's steps it can carry are the next item's log. Its tests are
  `build-info.test.js`, `issue-report.test.js` and `desktop-issue-report.test.js` in `tests/unit`, `beta-banner.test.js`,
  `issue-report-dialog.test.js`, `desktop-issue-report-dialog.test.js` and `project-file.test.js` in `tests/browser`, and
  `issue-report.spec.js` in `tests/e2e`, with `fakeIssueReports` in `tests/e2e/social-support.js`.
- `src/dev/actionLog.js` (and `skipped.js`: the actions it leaves out, and `NAMES_ONLY`, the stores logged by name with
  nothing they were given, SOCIAL's), `src/dev/historyTab.js` and `src/components/dev/HistoryPanel.vue`: every step
  taken this session as a log, kept in every build, and the HISTORY tab that shows it, in development or once
  `phosphor.history(true)` is run in the console ([docs/testing.md](docs/testing.md)).
- The review matrix ([tests/matrix/README.md](tests/matrix/README.md)): foundations (what a drawing starts from: its
  style, Choose characters, palette, a slider) and one two-layer setup drawn on each, for walking merging, blending,
  flattening and baking. `tests/matrix/` holds its scripts (the axes and pairwise runs, the setup's layout and builder,
  probes), `tests/fixtures/matrix/` its inputs and built setups, and `tests/browser/matrix.test.js` takes each built
  setup through each scenario, comparing the picture after every step with `tests/fixtures/reference/matrix/`
  (`matchImage` in `tests/support/references.js`). A new scenario or foundation goes there.
- `server/`: a symlink to the SOCIAL server's own repo (`/server` is gitignored), so both can be
  worked on side by side. Commit and push inside `server/`; its commits go to its repo, never this
  one. A fresh checkout makes the link with `ln -s <the server's checkout> server`.

## Rules

- **Never describe how the server is built, anywhere in this repo.** Not in code, comments, tests,
  docs or commit messages: no names of its files, modules, classes, libraries, hosting, storage or
  layout. This repo talks about the server only as its API: paths, messages, fields and error codes.
  Whatever the server's internals are, they're documented in `server/` and nowhere else. The one
  exception is the Privacy Policy (in `src/components/LegalDialog.vue`), which names the services
  that handle people's data, Cloudflare among them, because the law asks it to.
- **A test is kept for a path that matters**: what a person's work goes through (the document, the
  store, files, history, rooms) or what other code builds on (a shared component, a library, what a
  build makes). The product's picture (cells, renders, exports, the matrix) always matters. Copy, a
  dead end (About and its credits) and a look (a gap, an alignment, a hover's color) keep no test: a
  test written first to drive such a change goes once it passes. Before writing a test, find the
  tests nearest it and extend one. A kept test goes in the right layer: pure logic in `tests/unit`,
  the store, canvas, WebGL and a component mounted on its own in `tests/browser`, and in `tests/e2e`
  only what the whole page can get wrong (focus, real pointer events, downloads, reloads). A bug fix
  starts with a test that fails, in the lowest layer that sees it.
  [docs/testing.md](docs/testing.md) says which layer and how.
- **Moderation can be described, never how it decides.** Docs and UI may say that reports exist,
  what a report sends, that people can be silenced or suspended and what they see then. Nothing in UI
  copy, `docs/`, comments, tests or commit messages says how reports lead to silencing (how many, how
  fast, whose count, how long), since people would game it. Nor that anything happens on its own
  because of reports or silencing (a room leaving the lobby, say), nor what the admin can do. A
  reporter sees only "Reported. Thank you."; a silenced person only until when. The rules are the
  server's, documented in `server/`.
- **Reference files are claims.** Never run `npm run test:update` to make a failing test pass
  without reading `git diff tests/fixtures/reference` and knowing why every change is right.
- **The review matrix's pictures are locked in.** `tests/fixtures/reference/matrix/` is how layers, merging and blending
  should look, agreed on. Never rewrite one, or rebuild a setup in `tests/fixtures/matrix/`, without the owner's
  explicit go-ahead for that change. When a change breaks one of these tests, stop and show the owner every picture
  that differs, region by region, three pictures side by side at one scale: before (what the cells were made from),
  after as stored, after as new, with each differing cell outlined and listed, and what changed and why
  ([tests/matrix/README.md](tests/matrix/README.md), Showing a change). They decide whether it's better or worse;
  worse means the change is wrong, not the picture.
- **QA scripts are claims too:** a change to a feature changes the persona scripts in `docs/qa/personas/`
  that walk it, in the same work ([docs/qa/README.md](docs/qa/README.md)).
- **Every new feature and significant change goes in [CHANGELOG.md](CHANGELOG.md)**, in the same commit as the
  change, under Unreleased (Added, Changed or Fixed). That covers anything someone using Phosphor would notice: a feature, a
  change to how something works, a fix to a bug they could have hit. Refactors, tests and tooling stay out. An entry says
  what changed for the person, in the docs' words, and the rules above on the server and moderation hold there too. A
  release moves Unreleased under its version and date.
- **A failing test blocks the deploy.** Don't skip or loosen a test to get past it; fix the cause,
  or say plainly that the test was wrong and why.
- Bug reports with a file: the file goes in `tests/fixtures/`, a case goes in its test (the routine is
  in [docs/testing.md](docs/testing.md)).
- User-facing behavior is described in `docs/` ([layers](docs/layers.md),
  [characters](docs/characters.md)); update it when behavior changes.
