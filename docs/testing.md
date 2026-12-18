# Testing Phosphor

A change to a path that matters comes with a test; copy, dead ends and looks don't (AGENTS.md's rule). Before writing
a test, find the nearest one and extend it. The tests run on every pull request and before every deploy: if one fails,
the site isn't deployed.

```bash
npm test               # everything: lint, unit, browser, end-to-end
npm run test:unit      # pure logic, in Node (a second or two)
npm run test:browser   # the store, canvas and WebGL, in Chromium (a few minutes; CI splits it into 6 shards, under three minutes each)
npm run test:e2e       # real clicks and keys against a production build (CI splits it into 6 shards, two to three minutes each)
npm run test:e2e:desktop  # the desktop app in Electron (not part of npm test; CI runs it as its own job)
npm run test:update    # rewrite the reference files (read the diff before committing)
```

The first time, install the browser: `npx playwright install --with-deps chromium`.

## Which layer a test belongs in

| What you're testing | Layer | Where |
| --- | --- | --- |
| A function that takes values and returns values (cells, colors, bytes, widths, parsing) | unit | `tests/unit/*.test.js` |
| The store, anything that needs a real canvas, WebGL, fonts or image decoding, and a component or composable mounted on its own (what a key does, what a panel shows) | browser | `tests/browser/*.test.js` |
| The desktop build's branches (`import.meta.env.VITE_DESKTOP === '1'`): the same, built as the desktop app is (the `browser-desktop` project, which `npm run test:browser` runs too) | browser | `tests/browser/desktop-*.test.js` |
| What only the whole page shows: focus and keys passing through fields and dialogs, real pointer events, downloads, loads, reloads and Back, layout | end-to-end | `tests/e2e/*.spec.js` |

Pick the lowest layer that can see the bug. A unit test is fastest and says exactly what broke. Most
features are started by a click or a key, but that alone doesn't make their test an end-to-end one: an
end-to-end test takes a few seconds just to open the app, so it's for what only the real page can get
wrong. When a feature has one:

- One end-to-end test per flow checks that the UI reaches the feature and what comes out. Its variants
  and edge cases (each palette, each kind of frame, each refusal) go a layer down, where they cost
  milliseconds.
- A new end-to-end check goes into an existing test with the same setup before it becomes a test of its
  own: the setup is most of the time (a room's host and artist take about 6 s before anything is checked).
- An end-to-end test doesn't check what the fake server decides (`tests/e2e/social-support.js` answers as
  the server would): the client's side of each answer is a browser test against a fake socket.
- No fixed waits. "Nothing happens for N seconds" is a browser test with a fake clock (`vi.useFakeTimers`);
  in an end-to-end test, poll for what you're waiting for.
- A bug fix starts with a failing test in the lowest layer that sees the bug. The test stays when the bug was on a
  path that matters.

### Unit

Plain Vitest in Node, as in `tests/unit/wide-chars.test.js`:

```js
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { overwrites } from '../../src/document/wideChars.js';

test('typing over a wide character\'s trail turns its lead into a space', () => {
  const cells = [{ char: '漢', wide: 'lead' }, { char: '漢', wide: 'trail' }, { char: 'a' }];
  assert.deepEqual(overwrites(cells, 3, 1, 0, 1), [0]);
});
```

### Browser

Vitest in Chromium, driving the stores directly. `createTestApp()` gives fresh
stores with the display font loaded; `loadImage` and `settle` load a fixture and wait for the render.
Read results from `project.cells` (char, fg, bg), not from the screen. From
`tests/browser/wide-chars.test.js` (shortened):

```js
import { createTestApp, loadImage } from '../support/app.js';

test('a wide character takes two columns; the last column refuses it', async () => {
  const { project } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 20, rows: 20 });
  expect(project.typeAt(19, 1, '漢', { fg: '#ffffff', bg: '#000000' })).toBe(false);
});
```

`tests/support/scenes.js` has a ready-made document with a bit of everything drawn on it.

A component or composable can be mounted on its own, with the stores behind it, to check what it shows
or what a key does without opening the whole app: `tests/browser/social-chat-panel.test.js` mounts
`ChatPanel` with `createApp(...).use(pinia).use(i18n)`, and the selection tests mount the keyboard
shortcuts and dispatch `keydown`.

A test waits for the thing itself (`expect.poll`, `vi.waitFor`, `vi.waitUntil`), not for a length of time. What has
made tests fail now and then, on a machine running a dozen test files at once (it draws few frames, five in a second
and a half, measured, and the files share one software WebGL):

- A wait on a frame (a slide, a hover's transition, a smooth scroll, a media query's change), on a render or on an
  export gives up after the default second: it takes `PATIENT`, the longer deadline in `tests/support/app.js`. So
  does a wait on IndexedDB (the project menu's versions, read after autosave's flush), one on a timer (a long press's half second)
  and one on a room's messages: a deadline of a second or two is one a loaded machine runs past. So does any wait
  for something to happen (`vi.waitUntil`, `vi.waitFor`, `expect.poll`), an event's own task included: the longer
  deadline costs nothing when it happens. In the browser projects it's every wait's default (`expect.poll`'s in
  `vitest.config.js`, `vi.waitFor`'s and `vi.waitUntil`'s in `tests/support/patience.js`), so a wait needs no
  `PATIENT` of its own; one that should give up sooner says its own timeout.
- A fixed time "past the transition" can pass with no frame drawn: wait for the transitions themselves (`hover` in
  `tests/browser/hover-looks.test.js`).
- A box that's still sliding reads a hair off its size (279.99997 for 280): wait for the slide before measuring it.
- A key's scroll is a jump in the browser and end-to-end tests (`--disable-smooth-scrolling`, in `vitest.config.js`
  and `playwright.config.js`): an animated one sometimes ended without having moved the view, why isn't known, so no
  test sees a key's scroll animated. Its `scrollend` still comes with a frame: wait for it before the next key
  (`scrolls` in `tests/browser/view-keys.test.js`).
- In a room, an artist hears of a change a message after the host has it: before the artist's next change, wait for
  the artist's store, not the host's.
- A selector both the view before a change and the one after it have (the Fonts page's `.info`, under a library font's
  slots and under the same font in Favorites) can be met by the old view: wait for what only the new one has, in the
  same check as the thing read (the lit star `&& .info` in `tests/browser/fonts-page.test.js`).
- A unit test of a limit at its full size (a ledger at 64 MB, a file at the most lines) runs several times slower on a
  CI runner than here, past the default 5 s once the runner is loaded: when nothing smaller can stand in for it, it
  gets its own deadline with a comment giving its times (`AT_THE_LIMIT` in `tests/unit/ledger.test.js`).
- A click dispatched in the millisecond a menu mounted reaches the item's own handler but no Vue handler around it (Vue
  takes an event begun before a listener was added as not its own, by `Date.now`), so the menu doesn't close on the
  choice, and the next click on its trigger shuts it. Let a moment pass after a menu opens, before an item is clicked
  (`open` in `tests/browser/guide-rulers.test.js`).
- A store asked for after an `await` can be another test's: a test that finishes late makes its own Pinia the active
  one again (every Pinia action and getter does). Take `getActivePinia()` right after `createTestApp()`, before the
  next `await`, and ask for later stores by it (`useRoomStore(pinia)`).

CI runs the browser tests in six shards, each file dealt to one by how long it took in main's last runs, the longest
first to the shard with the least so far (`tests/support/sequencer.js`). The times are `tests/support/browser-times.json`,
and a file it doesn't have counts as the median: after a file is added, split or grows and has been through main,
`node scripts/shard-times.mjs browser` reads main's last five runs with `gh` and writes it again, to commit. Each time is a
median, so until three of the five runs are after a change, the times before it win: pass fewer runs then
(`node scripts/shard-times.mjs browser 1`). No deal makes a
shard shorter than its longest file, so a file that runs for minutes is split, its harness shared from `tests/support/`
(`social-drawing.test.js` and `social-drawing-handover.test.js` share their room, `drawingRoom.js`; `undo.test.js` and
`undo-layers.test.js` their fuzz, `undoFuzz.js`).

The end-to-end tests' six shards are dealt the same way (`tests/support/shard.mjs`), by test location (a file's line,
which runs every test a loop makes there). A location's time is its tests' in `tests/support/e2e-times.json`, each
test's median over main's last five runs, kept by its file and titles so it holds while the lines around it move; a
test it doesn't have counts as the median. `node scripts/shard-times.mjs e2e` writes it again from main's runs with `gh`,
when the shards drift apart.

### End-to-end

Playwright against `npm run build` served by `vite preview`. Act through the UI only (roles, labels,
the mouse and keyboard); read the stores with `store(page, 'project', (p) => ...)` to check the result.
Take `test` and `expect` from `./support.js` (lint insists): its `test` cuts the page off from the
SOCIAL server, so no spec reaches the network; a SOCIAL spec fakes it with `fakeServer` from
`./social-support.js`. It also answers the question SOCIAL asks first, as `createTestApp` does in the browser
layer; `test.use({ consented: false })` leaves it unanswered (`tests/e2e/social-consent.spec.js`), and a
second browser made in a spec comes from `otherBrowser(browser)`.

Neither layer's page has File System Access (`noFilePickers` in `./support.js`, and `tests/support/noFilePickers.js`
for the browser layer): Playwright can't answer Chromium's own open and save pickers, so Save is the save dialog and
a download, as in Safari and Firefox. Saving over a file is tested with stand-in pickers giving files in the origin's
private file system (`tests/browser/save-in-place.test.js`, `tests/e2e/save-in-place.spec.js`).

The end-to-end tests run on the web build, with path addresses (`/social`); `tests/e2e/addresses-path.spec.js` holds
what's particular to them, and old hash addresses (`/#/social`) loading as their paths.

From `tests/e2e/edit-mode.spec.js` (shortened), one step of a test that walks Edit Mode's keyboard on one opened page:

```js
import { test, expect, openApp, store, cellPoint, drag } from './support.js';

test('Edit Mode keeps the keyboard: selections hand it back, and so do the color box, the dialogs, Tab and the settings', async ({ page }) => {
  await openApp(page);
  await test.step('a drag in Edit Mode becomes a Select selection; Escape sets it down and goes back to typing', async () => {
    await page.getByRole('button', { name: 'Edit Mode' }).click();
    await drag(page, await cellPoint(page, 3, 10), await cellPoint(page, 8, 13));
    expect(await store(page, 'workspace', (w) => w.selection)).toEqual({ c0: 3, r0: 10, c1: 8, r1: 13 });
  });
});
```

## Testing SOCIAL without its server

SOCIAL talks to a server that these tests never reach. Each layer stands in for it differently:

- **Unit** (`tests/unit/social-*.test.js`): the pure modules in `src/social/` (the API helper,
  lobby state, names, messages). No network.
- **Browser** (`tests/browser/social-*.test.js`): `SocialStore` and the key and Turnstile modules in
  Chromium, with `fetch` stubbed by `vi.stubGlobal` (a small fake API that records each request) and a
  fake `WebSocket` class the test answers for the server. WebCrypto and IndexedDB are the real ones.
- **End-to-end** (`tests/e2e/social-*.spec.js`): `fakeServer(page, { me, rooms, ... })` from
  `tests/e2e/social-support.js` answers the API through `page.route` and the lobby socket through
  `page.routeWebSocket`, records every request and message, and lets a spec push lobby messages or
  drop the connection. Without it, the default `test` in `tests/e2e/support.js` aborts every request
  to `localhost:8787` and closes every socket, so a spec that forgot to fake the server fails
  instead of reaching a real one. An issue report's route is its own (`POST /issue-reports`, a multipart form):
  `fakeIssueReports(page, { origin, answer })`, in the same file, records each report's fields and files.
  `tests/e2e/issue-report.spec.js` serves the preview build as next.phosphor.work, which is how a page is a beta without
  a beta's version, and answers the hosted server's address itself.

### The desktop app end to end

`tests/e2e/desktop-*.spec.js` run with their own config (`playwright.desktop.config.js`): it builds the
desktop app once (`npm run build:desktop`) and launches it in Electron, with no preview server, and the web
shards never list them. `launchApp({ name, port, env })` from `tests/e2e/desktop-support.js` starts one
app with its own user data folder, its port as the one it last hosted on, and `127.0.0.1` as its only
address, so two or three apps join each other's rooms by `127.0.0.1:<port>` (31401, 31402, 31403), one
test at a time. There's no server to fake: the rooms are the apps' own room services. The native
Leave/Stay question before a reload or quit is answered Leave. `PHOSPHOR_RETURN_WITHIN_MS` in `env`
shortens how long a guest waits for a host that's gone; only the tests set it. On Linux the apps need a
display: `xvfb-run -a npm run test:e2e:desktop`. `runRender({ args, env })` starts the app as the render service
(`--serve` or `--render`) the way another program would, with its own user data folder, and reads its output.

### Rooms end to end

A room spec runs two pages (a host and a watcher, in one browser context) that share one
`fakeRoom({ password, allowGuests, max, full })` from `tests/e2e/social-support.js`. Each page's
`fakeServer` gets it as `room`; the fake answers the room sockets as the server does, relaying the
signals between host and watchers, so the specs click through starting, joining, tracking and ending
without a real server. Everything else (the art, the view, the welcome message) goes over a real WebRTC
data channel between the two pages:

- The e2e build is made with `VITE_SOCIAL_STUN=none` (in `playwright.config.js`), so no STUN server
  is asked for and nothing leaves the machine.
- Chromium hides local addresses behind mDNS names, which two pages on one machine can't resolve to
  each other, so the browsers launch with `WebRtcHideLocalIpsWithMdns` off (both `vitest.config.js` and
  `playwright.config.js`).
- Chromium keeps only the last `--disable-features` it's given, and Playwright passes its own. So
  `launchWithout` in `tests/support/chromiumArgs.js` reads Playwright's list from a browser it
  launches while the config loads (once a run: Playwright's workers read the answer from the
  environment), and passes Playwright's features and ours as one list.

The browser-layer room tests (`tests/browser/social-peer.test.js` and the other `social-*` ones that
connect peers) use `iceServers: []` and the same launch options, from `vitest.config.js`.

### Room connections on macOS

The room tests (`tests/browser/social-peer.test.js`) connect two WebRTC peers inside Chromium, which
needs the machine to let that Chromium receive UDP. With the macOS firewall on (stealth mode
especially), Playwright's ad-hoc-signed browser has its incoming packets dropped: the first
connection may work and the next ones time out. Allow it once, for the headless shell the tests
launch (`~/Library/Caches/ms-playwright/chromium_headless_shell-<version>/...`, the
`chrome-headless-shell` binary inside):

```bash
sudo /usr/libexec/ApplicationFirewall/socketfilterfw --add <path to chrome-headless-shell>
sudo /usr/libexec/ApplicationFirewall/socketfilterfw --unblockapp <path to chrome-headless-shell>
```

Redo it after a Playwright browser update, which installs a new binary at a new path. Linux and CI
need nothing.

## Running one test

```bash
npm run test:unit -- cells             # files matching "cells"
npm run test:browser -- bake
npx playwright test merge-dialog
npx playwright test --headed export    # watch it run
npm run test:browser -- -t "last column"   # by test name
```

Failed browser tests leave a screenshot under `.vitest/attachments/`; failed end-to-end tests leave a
trace under `test-results/`, or `test-results-desktop/` for the desktop app's (`npx playwright show-trace <path>`).

## Coverage

Which lines of `src/` the tests run, by layer, and what a change to the tests stops running. The steps are at the top
of `scripts/coverage.mjs`: Vitest's coverage of the unit and browser tests, then the end-to-end tests with `COVERAGE=1`
against a build with source maps (`tests/e2e/coverage.js` collects each page's), then the report. Named an earlier
run's or main's end-to-end coverage, the report lists the lines it ran that this run's tests don't, file by file: what
a cut or a fold lost. Each one should be a dead end, copy or a look; anything else is a check to put back.

It counts lines run, not claims checked: a test that stops asserting something still runs its lines. It doesn't see the
GIF worker, or what ran before a navigation the page made itself (a link, the app's own reload).

## Software WebGL

The image pipeline runs on WebGL, and GPUs round differently. Both browser layers launch Chromium
with SwiftShader (software WebGL), locally and in CI, so a conversion gives the same cells on every
machine and can be compared exactly. If a Chromium update shifts its rendering, the reference tests
fail everywhere at once: regenerate the references (below) and check the diff is a level here and
there, not a changed picture.

Only WebGL goes through SwiftShader: the page itself is rastered and composited by plain software
(`--disable-gpu-rasterization`, `--disable-gpu-compositing`, in `SOFTWARE_GL` in
`tests/support/chromiumArgs.js`). Emulating GL for every repaint of every page kept a 4-core CI runner
at full load, and the tests' waits ran out in the queue for it.

The end-to-end tests turn off the dialogs' backdrop blur (`noBlur` in `tests/e2e/support.js`): with
software compositing it's redrawn every frame, and every action under a dialog was several times
slower in CI for it. No test looks at the blur.

## Reference files

`tests/fixtures/reference/` holds outputs the tests must reproduce exactly: export bytes, converted
cells, loaded projects' cells. A reference is a claim that today's output is right. They're written
only by `npm run test:update`; a missing or different reference fails the test.

When you change output on purpose, run `npm run test:update`, then read `git diff
tests/fixtures/reference` and commit only what you meant to change.

A picture is a reference too: `matchImage` (`tests/support/references.js`) compares a PNG with the reference PNG pixel
for pixel, not byte for byte, so a change in how a PNG is written isn't a change in the picture.
`tests/browser/matrix.test.js` takes one after each step of each scenario of the review matrix
([tests/matrix/README.md](../tests/matrix/README.md)), the ANSI view's cells as Export › PNG draws them. On a failure it names the cells that
differ, as col,row, carries on to the scenario's next picture (so one run names every picture a change moved), and
writes two files under `.vitest/attachments/references/` (in CI, the browser job's artifact):
the picture made (`*.actual.png`) and a diff (`*.diff.png`, the reference dimmed, what differs in red). `git diff`
doesn't show a picture, so open each changed reference before you commit it. The pictures are drawn in a bitmap font
(CP437 8×16, from the font library), whose glyphs are its bits on every machine: a font of outlines is rasterized by
the system, which edges a glyph otherwise on macOS than on Linux, and a picture made on one would fail on the other.

## Reporting a bug with the History tab

Every build keeps a list of the steps taken since the page loaded: tool picks, edits, layers, frames, files, room
events, and any error the page threw, with the seconds since load. A run of one action is one line with a count: a
stroke's moves, or a zoom's notches shown as its first and last amount. Steps undo can't reach are there too. What a
step was given is summarized, never kept whole: a number, a tool's name, how many cells, the first 40 characters of a
file's or a layer's name. A SOCIAL step is its name alone: nothing typed into sign-in, sign-up, a password or a code
field, a room's password or the chat is ever in the list. It's kept in memory, the newest 2,000 lines, and goes when
the page does.

The side panel's third tab, a clock with a back arrow (History), shows the list. In `npm run dev` it's always there. A
built app (web, desktop, the end-to-end preview) hides it until you run `phosphor.history(true)` in the browser's
console (in the desktop app, Help > Troubleshooting has the developer tools). That browser then shows the tab through
reloads, and `phosphor.history(false)` hides it again. Copy puts the whole list on the clipboard, headed by the build,
browser and viewport, to paste into a bug report; Clear starts it over. A beta's **Report an issue** sends the same
text, if the person leaves its box ticked ([Betas and reporting an issue](README.md#betas-and-reporting-an-issue)).

It's `src/dev/actionLog.js` (with `skipped.js`: the actions left out, which are queries, renders, and what autosave and
watchers call on their own, and the stores logged by name alone), `src/dev/historyTab.js` (whether the tab shows) and
`src/components/dev/HistoryPanel.vue`. A new store whose actions take anything a person wouldn't want read goes in
`skipped.js`'s `NAMES_ONLY`; `tests/browser/social-history.test.js` holds the rule for SOCIAL's.

## Turning a bug report into a test

1. Put the reporter's file under `tests/fixtures/`: an image in `images/`, a project in `projects/`,
   named for the issue (`projects/issue-42.phosphor`).
2. Add it to the test for its kind: `IMAGES` in `tests/browser/images.test.js`, `FIXTURES` in
   `tests/browser/projects.test.js`, or a grid in `tests/unit/export.test.js` for an export problem.
3. Make the test say what should happen (a cell, a byte, a round trip), watch it fail, then fix the
   app until it passes.

`tests/fixtures/README.md` lists every fixture and how it was made (`npm run fixtures` rebuilds the
generated ones).

## QA runs

QA runs are something else: an agent walks a persona's script (a named person doing their real job) through the
app in a real browser, probing around each step for bugs, visual problems, slow steps and friction, scores the
keyboard, and a second agent reviews what it found. They aren't tests and aren't part of CI; they run on demand,
and a confirmed bug still gets its failing test here when it's fixed. How a run works: [docs/qa/README.md](qa/README.md).
