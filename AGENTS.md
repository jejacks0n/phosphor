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
    (`openParts`), restoring what autosave kept (`restoreDocument`), and `layOut` (the render service's: a whole-file
    format's `write.layout` asked, and the layers moved by `remapLayers`)
  - `rendering.js`: the grid's size, renders and recomposites, the cells the views show, and `remapLayers` (the render
    service's alone: each base or cells layer moved by its own map, or scaled to its own box (`PaintLayer.refit`; the base's fit set to it), and a vector layer's shapes moved into theirs (`vectorsBoxed`), from a format's `write.layout`, no undo step; pins and wide characters follow their map with `remapPins` and `trailFollows` in `src/document/baseRecords.js`, and a scaled base's `▄` pins that are pixels go with its own pixels by `scaledPins` there)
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
  - `cellData.js`: the records plugins keep on grid cells set, changed and removed (`putCellData`), and on layers
    (`putLayerSetting`, which removes the layer's records a kind's `accepts` now refuses in its step), one undo step each
  - `history.js`: recording edits, undo and redo
  - `animation.js`: frames: moving between them, adding, deleting, reordering, timing, a whole movie's palette
  - `sharing.js`: the document shared with a room: slices of an edit going out, changes heard, undo asking the host
  - `sharingHost.js`: a host's side of that: the ledger kept, an artist's change numbered, the project, base and settings sent
  - `sharingArtist.js`: an artist's: slices held and sent, what's asked of the host, a check, the project opened
  - `handover.js`: the numbering moving between people: a host's reload, a handover, a new host, an artist who's ahead asked
  - `shared.js`: constants the groups share

  Actions call each other through `this` (they're all one store), so the files don't import each
  other. A new action goes in its area's file; `tests/browser/store-actions.test.js` lists every
  action, so update it with the new name.
- `src/store/WorkspaceStore.js`: the editor around the document: the tool, colors, selection, views. Of those, the
  person's own choices (the colors, what the picker picks, the tool on each tab, the tools' options) are listed in
  `src/store/kept.js`, each kept in localStorage under its key, with what it may hold; a new one goes there.
- `src/composables/useAutosave.js`: writes the document to the browser as you work and brings it back,
  with `src/document/autosaveRules.js` (when, and what goes) and `src/document/autosaveStore.js` (the
  IndexedDB storage).
- Settings ([docs/settings.md](docs/settings.md)): a person's own preferences, never a drawing's.
  `src/components/SettingsDialog.vue` (tabs General, Plugins, Keyboard, General ending with Import/export; `workspace.settingsDialog` is the tab showing)
  with `src/components/settings/` (`GeneralSettings.vue`, with `BackupSettings.vue` as its last row, `PluginsSettings.vue`, `KeysSettings.vue`); the keys a person
  changed in `src/lib/keyChanges.js` (`phosphor.keys`, a Mac's apart; `keysOf` is how every key is read: takeKey,
  Settings > Keyboard, the command list, tooltips, the desktop menu, typing's `typingYields` in `src/lib/commands.js`, whose rows that run while typing
  carry `typing`); the rules in `src/lib/remap.js` (what can change, the keys refused, a clash, a swap); a key pressed to change one in
  `src/composables/useKeyListening.js`, with what it came to under the row in `src/components/KeyNote.vue` (Settings >
  Keyboard and the command list both); the file in
  `src/lib/settingsFile.js` and what it holds in `src/store/preferences.js` (a new preference goes there too); the toast
  time in `src/composables/useToast.js`. Its tests are `keymap.test.js`, `settings-file.test.js` and `toast.test.js` in
  `tests/unit`, `remap.test.js`, `settings-dialog.test.js` and `commands.test.js` in `tests/browser`, and
  `tests/e2e/settings.spec.js`.
- `src/router.js` and `src/lib/addresses.js`: the address (which tab, SOCIAL page, room and dialog) and Back,
  Forward and reload. The stores are the truth; the router follows them, and `reconcile` is the one
  place that navigates. `addresses.js` is the table of paths, the dialogs `?dialog=` names (`DIALOGS`: Settings and its
  tabs, About, the legal pages), where an address may land, and the path an old hash address
  (`/#/social`) means. Every other ModalDialog (`back` true) gets an entry of its own at the same address, counted in
  `src/lib/focus.js` (`dialogsOver`), so Back closes it; a new dialog a link should open goes in `DIALOGS`, with
  `:back="false"`.
- `src/document/frames.js` (a frame as data, what it resolves to) and `src/document/FrameBuilder.js` (a frame's cells, made the way a still's are), with `src/composables/usePlayback.js` (playing) and `src/lib/CastFile.js` and `src/lib/GifFile.js` (exports; a GIF's palette and file are made off the page in `src/lib/gifWorker.js`, with `src/lib/GifEncoder.js`): animation.
- Cell data: records a plugin keeps on grid cells, each on a layer, `{ plugin id: { kind id: { layer id: { 'col,row': record } } } }`
  (an older drawing's have a kind's places straight under it, moved onto its layers as it opens: `recordsOnLayers` in
  `src/store/project/document.js`), held in the
  drawing's `cellData` setting (in `src/store/settings.js`, so files and autosave carry it; never a room: `ROOM_KEYS`
  and `roomParts` in `src/store/project/shared.js` leave it out of what a host sends, and `settingsFromStranger` never
  takes it).
  `src/document/cellData.js` is the data alone (cleaned from outside, changed, cropped, a layer's taken out or joined), read without any plugin, so a
  drawing opened with the plugin off or missing keeps them; `putCellData` in `src/store/project/cellData.js` writes it on a layer,
  a crop (`cropTo`) moves it, and a layer's go with it (`takeOut`/`putBack` in `layers.js` for Duplicate and Delete,
  `joinRecords` in `merging.js` for Merge down, Into the image and Flatten); nothing else that edits the art touches it. A script's kinds are read in
  `src/plugins/script.js` (level 5; `accepts` level 7, asked by `acceptsLayer`) and kept in `src/plugins/solvers.js` (`cellKindFor`, `fieldValues`, `recordValues`, `saverFor`);
  `src/plugins/cellData.js` is what a plugin's `save` writes into a saved drawing (`pluginRecords`: each layer's
  `settings`, `area` and `box`, with `layerArea` and `layerBox` in `shared.js`), `src/tools/cellData.js` the Cell data
  tool (on the layer selected: `cellDataLayer`; Paint asks the kind's `accepts` first), and `src/components/CellDataOverlay.vue` the records drawn over the art
  (the selected layer's, every other shown layer's faint) and the edit box. Its tests are
  `tests/unit/cell-data.test.js`, `cell-data.test.js`, `cell-data-tool.test.js`, `cell-data-overlay.test.js` and
  `cell-data-save.test.js` in `tests/browser`, and `tests/e2e/cell-data.spec.js`, with the test plugin in
  `tests/fixtures/plugins/cell-marks/`.
- Layer settings ([docs/plugins.md](docs/plugins.md), Keeping settings on layers): records a plugin keeps on a layer,
  `{ plugin id: { kind id: { layer id: record } } }`, kept as cell data is, minus places and joining: the drawing's
  `layerSettings` setting (`room: false`), `src/document/layerSettings.js` the data alone (cleaned from outside, set, a
  layer's taken out, those on a layer the drawing hasn't dropped as it opens, in `recordsOnLayers`), `putLayerSetting`
  in `src/store/project/cellData.js` writing one, and a layer's going with it (`takeOut`/`putBack` in `layers.js`;
  `joinRecords` in `merging.js` drops a merged layer's, the base's and the lower layer's kept). A script's kinds are its
  `layerSettings` (level 7, with `accepts`), kept in `src/plugins/solvers.js` (`layerSettingFor`) and the plugin store's
  `layerKinds`, and counted by the render service's `missingPlugins`. They're offered where a kind's `accepts` takes the
  layer (`layerSettingsOffered` in `src/tools/pluginTool.js`: `acceptsLayer` there asks it, taken, refused in the
  plugin's words, or failed and said once a script, of the layer as `pluginLayer` hands it), and edited in a section of
  their own in the settings column, after Layer: `src/components/ControlPanel.vue`'s `sections`, each drawn by
  `src/components/LayerSetting.vue` (`SolverOptions` over the record). A row's ⋯ in `src/components/LayersList.vue`
  (`settingsOffered`; the base's ⋯ holds only them; inside an art layer only its vector layer's row) picks the layer and
  asks for the section (`workspace.settingRequest`, which ControlPanel unfolds and focuses, in the drawer on a phone). Its
  tests are `tests/browser/layer-settings.test.js`, `tests/browser/layer-setting-section.test.js`, the ⋯'s in
  `tests/browser/layers-list.test.js` and `tests/e2e/cell-data.spec.js`'s, with the reading in
  `tests/unit/plugin-script.test.js` and the cleaning in `tests/unit/project-io.test.js`.
- Vector groups ([docs/vector.md](docs/vector.md), Groups): `src/document/groups.js` (a group's record, the tree its
  records' `in` makes, and `resolveGroups`, which gives what draws and hits shapes their places in grid pixels), the
  group actions in `src/store/project/vector.js` and `src/components/VectorContextMenu.vue` (VECTOR's right-click menu).
  Its tests are `tests/unit/groups.test.js`, and `vector-groups.test.js`, `vector-context-menu.test.js` and
  `social-drawing-groups.test.js` in `tests/browser`.
- `src/document/`: the document's data (layers, cells, history, files); `projectIO.js` holds the project's file forms and the `.pho` wrapper, a PNG with the project in a chunk of its own, and `phoTerminal.js` the form of it a terminal shows when it's printed, its picture compressed by `src/lib/Deflate.js` when the browser's compression won't do ([docs/pho.md](docs/pho.md); the picture is `cellsPng` in `src/lib/PngFile.js`); `src/lib/`: the libraries
  (cells, colors, the image pipeline, exports); `src/tools/`: one file per tool.
- What a cells layer holds (paint, paint blocks, characters of someone's own) and what paint, Merge down, Retouch,
  Colors only and the Preview do with each: [docs/model.md](docs/model.md), numbered rules that say where
  each lives and which tests hold it. Read it before changing any of those paths; a change to a rule changes it there,
  in the same commit, and its tests name the rule.
- The Preview ([docs/layers.md](docs/layers.md), The Preview): `src/components/PicturePreview.vue` at the foot of LAYERS,
  a small copy of the whole drawing as the ANSI view shows it (or with Pixels, the grid pixels the fills read), with a
  box where the ANSI or VECTOR view is (`ansiViewBox`, `ansiCenterOn`, both AnsiEditor's), drawn by
  `src/composables/usePixelPicture.js` (the cells, and for Pixels the looks, the ghost's veil and the layers' cells).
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
- The Orca plugin ([docs/orca.md](docs/orca.md)): Phosphor as Orca's editor for `.pho`. `orca/` is the plugin folder,
  loaded as it is (`orca plugin dev load orca`): `orca-plugin.json`, and `editor/`, which `npm run build:orca` writes
  (gitignored). The build is `VITE_ORCA=1`, its branches behind `import.meta.env.VITE_ORCA === '1'` (`phosphor-orca`,
  `phoneMedia` and `orcaPage` in `vite.config.js`); its tests are `tests/browser/orca-*.test.js` (the `browser-orca`
  project) and `tests/unit/orca-build.test.js`. It's always a phone's layout (`desktopQuery` and `phoneQuery` in
  `src/social/config.js`), with the side panel pinnable beside the art (`sidePanelPinned`, SidePanel's `PINNABLE`).
  `src/lib/orcaDocument.js` keeps the drawing in step with Orca's document (`orca.document.session`): each change goes
  back as the whole file (the project store's `orcaFile`), held back when it would lose a plugin's `phPg` chunk the file
  had. Plugins with scripts are the ones the build ships (`orcaPlugins`, from `PHOSPHOR_ORCA_PLUGINS`), each script a
  file named for its hash, which `importScript` loads there: Orca's frame refuses a `blob:` script.
- The desktop app ([docs/desktop.md](docs/desktop.md)): the web app in Electron, with rooms by address and no server.
  The build is `VITE_DESKTOP=1`, and its branches sit behind `import.meta.env.VITE_DESKTOP === '1'`, so the web build
  leaves them out. `desktop/` is the Electron side: `main.js` (the windows, the `app://phosphor/` origin it serves
  `dist-desktop/` from, quitting), `preload.cjs` (`window.phosphorDesktop`, the page's one way in), `roomService.js`
  (the room API on this computer: greetings, asks, channels, hand-overs), `addresses.js` (where others can join),
  `selfPass.js` (passes checked in Node), `lospec.js` (the Palettes page's Search Lospec: one palette asked of
  lospec.com by its slug), `issueReport.js` (an issue report's one post, checked first), `clipboard.js` (the clipboard read at the click of File > New from Clipboard, handed to the page, which has no leave to read it), `menu.js` (the menu bar, in the page's words), `files.js` (files opened,
  saved and kept in Open Recent, and the user data folder, `work.phosphor.app`, with the render service's runs' folders inside it), `windows.js` (where a file opens, where a new window sits, the two-phase leave of
  a close or quit) and `render.js` (the render service, `--serve` and `--render`: the command line read, a request
  checked and the loop answering one JSON line at a time), `renderPlugins.js` (the plugins `--plugins` names, read from
  disk; the Marketplace's list and files they ask for are kept in `render/plugins` by `pluginList.js`;
  [docs/desktop.md](docs/desktop.md), Rendering from the command line), whose page side is `src/document/renderRequest.js` (a `.pho`'s bytes opened, sized, rendered and
  exported; laid out first by a whole-file format's `write.layout` through `layOut` in `src/store/project/document.js`, each layer grown by its own map or scaled to its own box by `remapLayers` in `src/store/project/rendering.js`) and `src/document/renderPlugins.js` (those plugins installed, what loaded reported, and the ones a drawing used
  that weren't there named). The page's side: `src/social/desktop.js` (the door to the preload),
  `socketPeer.js` (a WebSocket in a data channel's shape), `address.js` (what someone types to join),
  `selfPass.js` (passes signed by their own key) and `windowKey.js` (a window's identity: the computer's key for one
  window at a time, its own for the others), with `src/components/social/DesktopStartPage.vue` in the lobby's
  place and `src/composables/useDesktopMenu.js` running the menu's commands and Check for Updates. Packaging is `electron-builder.yml` (the icon, `build/icon.png`, drawn by `node build/make-icon.mjs`; `build/installer.nsh`, `build/phosphor-mime.xml` and `build/phosphor.thumbnailer`, a `.pho` previewed as the PNG it is on Windows and Linux; on macOS, Finder's thumbnail is the app's own extension, `build/thumbnail/`, built and signed by `build/thumbnail.mjs`), released by `.github/workflows/desktop.yml` only on a version tag (`v1.2.3`, or a
  pre-release's, `v1.2.3-beta` or `v1.2.3-alpha`, either with a number after it, `v1.2.3-beta.2`, and no other form:
  package.json's version, higher by semver than every version tag before it, checked by `scripts/release-tag.mjs`, on a
  commit main's tests passed, with every signing secret set unless it's an alpha: the same script's `signing`, and
  [docs/desktop.md](docs/desktop.md)'s Signing), which also publishes phosphor.work for a release or a beta (not an alpha, whose web side
  is next); every push to main publishes next.phosphor.work (`.github/workflows/deploy.yml`). Its
  tests are the `desktop-*` files in `tests/unit`, `tests/browser` (the `browser-desktop` project) and `tests/e2e`, the
  render service's `tests/unit/desktop-render.test.js`, `tests/browser/render-request.test.js`, `tests/browser/remap-layers.test.js` and
  `tests/e2e/desktop-render.spec.js`.
- Plugins ([docs/plugins.md](docs/plugins.md)): `src/plugins/` (`manifest.js`, a stranger's `phosphor-plugin.json` read
  into a clean manifest, and the color slots; `zip.js` and `package.js`, a folder, a `.zip` or a lone manifest read into
  the manifest and the script it names; `script.js`, a script's export read into clean solvers, brushes, shapes, filters
  and formats; `extensions.js`, the extensions a format and a manifest's `opens` may name, and `opensMismatch`, whether
  `opens` is what the script's formats read, checked at install; `official.js`, the official plugins' `opens` read from
  their manifests at build (`virtual:official-opens`) for the open pickers; `offer.js`, which plugin would open a file
  Phosphor can't read (turn on, update or install), `installWords.js`, the install question's words, shared with
  Settings > Plugins, and `src/components/PluginOffer.vue`, the question; `icon.js`, a brush's or shape's SVG icon read and
  rebuilt, so none of a stranger's markup reaches the page; `solvers.js`, the registry of a script's parts (its solvers,
  brushes, shapes, filters and formats by ref), the layer's options and the stand-ins; `filters.js`, a filter's values
  as a drawing keeps them (`filterOptions`) and the settings column's groups; `formats.js`, the formats on offer and the
  extensions they add, the wait for the plugins' first load before a file is asked about (`formatsReady`), which format
  claims a file, the file read and the drawing written through it (or the bytes a whole-file writer answers,
  `fileBytes`; a whole-file format's layout answer, checked, `formatLayout`), and the Export dialog's formats (`exportFormats`), palette refusal and notes;
  `hangMark.js`, the mark a script leaves while it runs, so a plugin that froze the page starts off next time;
  `words.js`, a plugin's words by language shown in the app's language (`shownWords`; `readWords`, which reads them, is
  in `manifest.js` beside `plainText`); `about.js`, a manifest's `about` read into headings, lists and paragraphs for a
  plugin's detail view, `src/components/PluginDetail.vue` (in the Marketplace's cards' place, where it installs a plugin with
  a script, and in Installed's list's place); `themes.js`, a theme value naming a plugin's theme, what it resolves to, the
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
  `/dev-raw/`, in raw GitHub's place, from `vite.config.js`'s `devRawFile`), `src/components/settings/PluginsSettings.vue` (Settings > Plugins),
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
- Help ([docs/README.md](docs/README.md), Help): `public/help/*.md`, one article per tool, slider or setting (its id is the
  tool's id, or the setting's `helpId ?? key`), plus the topics on the contents page; front matter `title`, `group` (one of
  `HELP_GROUPS`), `summary`, `keywords`, `related`, `order`, `doc`, `video` (the article's own video's https:// address, or `walkthrough@m:ss`), `poster` (a file in `public/help/posters/`), `chapter`. `src/help/`: `articles.js`
  (`HELP_GROUPS`, `parseArticle`, `buildIndex`), `markdown.js` (the article's few inline forms and `help:<id>` links),
  `load.js` (fetched from the app itself, so they match the running version). The index plugin `helpIndex()` in
  `vite.config.js` serves `help/index.json` in dev and the tests and writes it in a build; a bad article fails the build.
  `src/components/help/` (`HelpPanel.vue`, `HelpArticle.vue`, `WhatsThisBar.vue`), `src/composables/useHelpFollow.js` (Help
  following the tool or slider in use, and the pin), `src/composables/useWhatsThis.js` (What's this?, F1: a control opens
  its article through `data-help`, and a button that only opens something has `data-help-opens`), and `src/document/sliderFinding.js`
  (why a slider moved and nothing changed; the store asks for it after a slider commit). A new control with an article gets
  `data-help`, and a new tool or setting with help needs its article or `help-targets.test.js` fails. Its tests are
  `help-articles.test.js`, `help-markdown.test.js` and `slider-finding.test.js` in `tests/unit`, `help-panel.test.js`,
  `help-info.test.js`, `help-targets.test.js` (every `data-help` names an article), `slider-finding.test.js` and `whats-this.test.js` in
  `tests/browser`, and `tests/e2e/help.spec.js`.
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
- `src/lib/vMore.js`: `v-more`, on everything that scrolls (a list, a panel, a dialog's body), fades an edge while
  there's more past it, with `[data-more]` in `src/assets/global.css`; a new scroller gets it. Not the status bar's
  strip (its own), the toolbar's rows, the art, nor the lobby's, a room's and the Preview's pictures. Its test is
  `tests/browser/more-edges.test.js`.
- The review matrix ([tests/matrix/README.md](tests/matrix/README.md)): foundations (what a drawing starts from: its
  style, Choose characters, palette, a slider) and one two-layer setup drawn on each, for walking merging, blending,
  flattening and baking. `tests/matrix/` holds its scripts (the axes and pairwise runs, the setup's layout and builder,
  probes), `tests/fixtures/matrix/` its inputs and built setups, and `tests/browser/matrix.test.js` takes each built
  setup through each scenario, comparing the picture after every step with `tests/fixtures/reference/matrix/`
  (`matchImage` in `tests/support/references.js`), and reported cases on drawings of their own after them, their pictures
  in `tests/fixtures/reference/matrix/{case}/`. A new scenario, foundation or reported case goes there.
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
