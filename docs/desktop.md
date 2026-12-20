# The desktop app

Phosphor also comes as an app for macOS, Windows and Linux. Drawing in it works as it does in the browser. What's
different is **SOCIAL**: there's no lobby, account or sign-in. You host a room on your own computer and give people its
address, or you join someone's room by the address they give you. Nothing of a room goes through a Phosphor server.

Rooms otherwise work as they do on the web: watching, chat, drawing together, cursors, following, **Remove**, **Make
host** and the host's reload (see [Social](social.md)). This page covers what's different.

## Downloading

The app is on Phosphor's [GitHub Releases](https://github.com/jejacks0n/phosphor/releases) page. Releases marked
**Pre-release** are betas (a version like `v1.2.0-beta`) and alphas (`v1.2.0-alpha`), to try before the release they
lead to.

- **macOS**: the `.dmg` (or the `.zip`), for Apple silicon (`arm64`) or Intel (`x64`). It's signed and notarized, so
  macOS opens it without a warning.
- **Windows**: the installer (`.exe`), one for both x64 and Arm. It isn't signed (a Windows certificate costs every
  year, and Phosphor is free), so Windows may say "Windows protected your PC" the first time: choose **More info**,
  then **Run anyway**.
- **Linux**: the `.AppImage` or the `.deb`. These aren't signed. On Ubuntu 24.04 and later the AppImage may not start,
  because Ubuntu restricts the unprivileged user namespaces the app's sandbox needs. Use the `.deb` there: it sets the
  sandbox up when it installs.

An alpha may be the exception: one made before its signing was set up isn't signed on macOS either, and macOS warns
before opening it.

The app doesn't update itself. **Check for Updates…** (in the Phosphor menu on macOS, in Help elsewhere) asks GitHub
for the releases and offers the newest one's download page, or says yours is the newest. Someone on a beta or an alpha (a version
like `1.2.0-beta`) is offered those too; everyone else only releases. It asks only when you choose it. In a room,
someone on a different version is told so: "They're on a newer Phosphor. Update to join." (with **Check for updates**
beside it) or "They're on an older Phosphor. They need to update before you can join."

## The menu bar

The app's own menus, in the language Phosphor shows:

- **File**: New Window (Cmd/Ctrl+Shift+N), New from Clipboard, Open… (Cmd/Ctrl+O), Open Recent, Save (Cmd/Ctrl+S), Save As… (Cmd/Ctrl+Shift+S), Export…
  (Cmd/Ctrl+E) and Versions… (the project menu's All versions…), then Close Project (the × beside the project's name, back to the
  start screen, with no key) and Close Window. **New from Clipboard** makes a drawing the size of
  what you last copied, in this window, in any app or in another Phosphor window: a selection, shapes, text or a picture
  ([Saving and Exporting](characters.md#saving-and-exporting)). It's on with nothing open too, and asks about unsaved
  work first. The app reads the clipboard only when you choose it; the command list's **New from clipboard** opens what
  this window copied, and points at the menu for the rest.
- **Edit**: Undo and Redo (the drawing's, or a text field's while you type in one), Cut, Copy, Paste and Select All.
- **Room**: Start a Room… and Join a Room… open the Social tab; Copy Room Address copies the first address others can
  join at, while you host; Leave Room (End Room… for a host, which asks first).
- **View**: Actual Size, Zoom In and Zoom Out (the whole window, as a browser's zoom) and Full Screen.
- **Help**: Command List… (Cmd/Ctrl+K, [The Command List](layers.md#the-command-list)), Keyboard Shortcuts, Phosphor on GitHub, the Release Notes for your version, and Report an Issue…, which opens
  the issue report in every version, releases included, and needs no GitHub account (the same form as **Report an issue**
  under the logo of a beta or an alpha; see [What the app connects to](#what-the-app-connects-to)). Troubleshooting has the developer tools,
  for when someone helping you asks what they say, and Reload with Plugins Off, for a plugin's theme that makes the
  window hard to read ([Plugins](plugins.md#starting-with-plugins-off)).
- **Plugins…** (in the Phosphor menu on macOS, in Help elsewhere, after Check for Updates…) opens Settings on Plugins
  ([Plugins](plugins.md)).

## Windows

**File > New Window** (Cmd/Ctrl+Shift+N) opens another window on the start screen, a little down and to the right of
the one you're in. Each window is its own drawing, so you can keep a reference open beside the one you're working on.
A window's title is its drawing's name ("Phosphor" on the start screen), and the menu bar is the front window's: Save,
for one, is on only when that window has a drawing.

Opening a file never replaces your drawing. Open…, Open Recent, a double-click and a file dropped on the Dock open it
in the window you're in when that window is on the start screen, and in a new window when it has a drawing. Several
files at once get a window each. A project that's already open in a window brings that window to the front instead of
opening a second copy. On the start screen, a recent drawing that's open in another window is dimmed and says **In another
window**, and can't be opened again until that window closes it.

The extensions a window's plugins' formats add open with Open…, Open Recent and a file dropped on the window, but a
double-click is still only Phosphor's own files: the system doesn't know a plugin's extensions.

A file dropped on a window with a drawing asks what to do with it: **Add to this drawing**, or **Open in a new
window**, which leaves your drawing as it was. Open in a new window is offered in a room too, even while you're
drawing in someone else's. A project dropped on a drawing goes to a new window without asking, and so does a picture
dropped where adding one isn't offered (on an animation, or a drawing shared with a room).

Closing a window closes that window alone. When it has unsaved changes it asks **Close this window?** first, and
**Stay** keeps it open as it was. A window hosting a room hands the room on before it closes, as quitting does (see
**Quitting the app while hosting**). On macOS, closing the last one leaves Phosphor running with its menu bar: New
Window, Open… or a click on its Dock icon opens a window again. On Windows and Linux, closing the last window quits.

Quitting asks every window with unsaved changes **Leave Phosphor?**, one window at a time, before anything closes or
any room is handed on. **Stay** in any of them calls off the whole quit: every window stays open, and every room
carries on.

### A room per window

Each window can be in a room of its own: one can host while another watches or draws in someone else's room, and two
can host a room each. Every window has its own room service, which stops when the window closes. A second window
hosting takes the next free port, so with the first on 31337 the second's room is at 31338. A window drawing in
someone's room keeps its service ready to be made host on a port 20 above the one you last hosted on (31357 to begin
with, or 40 below it when you last hosted within 40 of the last port, 65535), so it never takes the port your own room is reached at when someone leaves the port off. Made host, it keeps
the room on that port.

You can join your own room from another window, by its address (`127.0.0.1:31337`, say). You're asked in like anyone
else, and since both windows go by your name, the one joining shows with its fingerprint: "ann #3f9a wants to join".
Only one window at a time holds this computer's key, the one rooms know you by: the first window to open the Social tab
or a room takes it. Each other window makes a key of its own when it first does, kept while that window is open,
through its reloads. If Phosphor can't read this computer's saved key back, it makes a new one in its place, and rooms
then know this computer as someone new, with a new fingerprint.

## Opening and saving

Open… is your system's own file chooser, and Save writes a project straight back to its file: the first Save of a
drawing asks where (as Save As… always does), and after that Save writes over that `.pho` file without asking. A
`.pho` opened with Open…, Open Recent, a double-click or dropped on a drawing (it opens in a new window) saves back
to where it came from; a project renamed to `.png` asks where, beside it, and saves a `.pho`; one dropped on the start screen asks where the first time. A save is written whole: if it
fails, the file it would have replaced is left as it was. Exports still ask where each time.

Double-clicking a `.pho` file opens it in Phosphor. With Phosphor already open, the file opens there: in the
window you're in when it's on the start screen, and in a new window when it shows a drawing. The rest
of what Phosphor opens is offered under **Open With**, and you can make Phosphor the default for any of them:

- **`.ans`, `.utf8ans`, `.xb` and `.diz`**: on every system. On Windows, installing Phosphor makes it their default.
- **`.asc`, `.nfo`, `.txt` and pictures** (PNG, JPEG, GIF, WebP, BMP, AVIF and SVG): on macOS, and on Linux except
  `.asc`. On Windows, open them with Open… or by dropping them on the window: other apps own them there (`.nfo` is
  Windows' System Information file), so installing Phosphor doesn't claim them.
- **`.msg`** (Synchronet Ctrl-A): on macOS, with `.asc` and `.nfo`. It's read by the official Synchronet plugin, not by
  Phosphor itself, so File > Open, Open Recent, Open With and a drop take it, and without the plugin ask to install
  it and open the file.
- **`.bin`** (BinaryText): on macOS only, since every kind of binary file is a `.bin`. Open… and a drop open it
  everywhere.

A `.pho` is a PNG picture of the drawing with the project inside, so once the app is installed your system previews it
the way it previews any PNG:

- **macOS**: Finder's icons and Quick Look show the picture. The icons come from Phosphor itself, so they need the app
  installed.
- **Windows**: the installer asks Explorer to show the picture as the thumbnail, and uninstalling takes that away. This
  is still to be checked on a real Windows machine.
- **Linux**: the `.deb` tells the system a `.pho` is a kind of PNG, and installs a thumbnailer that previews it with the
  system's PNG thumbnailer, so file managers show the picture. The AppImage installs nothing, so with it a `.pho` shows
  a plain icon.

The font library comes with the app. Its links to VileR's `FONTS.TXT` (from a font's **License** line and from
About) open the copy on GitHub in your browser, since the app's own files don't open outside it.

What the app keeps for you (your drawings' autosaves and Versions, Open Recent, your fonts, plugins and settings) is in
a folder named `work.phosphor.app` in your system's folder for apps' data: `~/Library/Application Support` on macOS,
`%APPDATA%` on Windows and `~/.config` on Linux. It isn't named Phosphor, since other apps go by that name too.

## Your name

Out of a room, the **Social** tab in the side panel starts with **Your name**: the name others see in a room you host
or join. It's kept on this computer, and you can change it there any time. Until there's one, **Join** and **Start a
room** are off and say "Pick a name others will see first."

Names aren't unique, since there are no accounts. When two people in a room go by the same name, each is followed
by the start of their key's fingerprint, such as `ann #3f9a`, in the chat, the list of who's here and a join asking
to be let in.

## Hosting

Under **Host a room**, **Start a room** opens **Set up your room**, with:

- **Room name** and **Welcome message**, as on the web.
- **Password (optional)**: "Everyone joining types it in, and you still let each one in."
- **Max watchers**: "Rooms stream directly from this computer. Up to 12 watchers suits most home connections."
- **Port**: where others connect, **31337** to begin with. "Others join at this port. If it's taken, the next free
  one is used." (the port you chose or one of the 19 above it). The port you last hosted on is kept for next time.

There's no public or link-only choice and no guests: a room is reached only by its address, and everyone in it chose a
name. **Go live** opens the room on this computer. If it can't, you see "The room couldn't start on this computer.
Try another port."

### The addresses

While you host, **Settings and stats** (the gear in the chat panel's header) lists the addresses others can join at,
each with a copy button right after it: this computer's network addresses with the port, such as `192.168.1.20:31337`. Home and office
network addresses come first, and Tailscale's last, marked **Tailscale**. With no network, it shows `127.0.0.1` and the port, and says "Only this computer can join.
Connect to a network to share an address." Under them:

- "Anyone who can reach this address can ask to join."
- "Over the internet, forward port 31337 on your router." (with your room's port)
- "The connection isn't encrypted."

Which address to give:

- **On the same network** (home, office, the same Wi-Fi): the first address listed.
- **On Tailscale**: the address marked **Tailscale**, for anyone on your tailnet, wherever they are.
- **Over the internet**: your router's public address and the port, after forwarding that port on your router to this
  computer. Phosphor can't do this for you, and some networks don't allow it.

### What your computer asks

- **macOS** asks the first time Phosphor connects to another computer on your local network whether it may find and
  connect to devices there, with Phosphor's reason: "Phosphor connects to rooms on your local network." Choose
  **Allow**. If you didn't, turn Phosphor on in System Settings, Privacy & Security, Local Network.
- **macOS's firewall**, when it's on, asks the first time you host whether Phosphor may accept incoming network
  connections. Choose **Allow**, or no one else can reach your room.
- **Windows** may ask the same in a Windows Security window the first time you host. Allow it on private networks.

## Joining

Under **Join a room**, type the **Address** the host gave you and press **Join**. It's the host's address with
the port, such as `192.168.1.20:31337`, `my-mac.local` or a Tailscale address. Leave the port off when it's 31337.
Before connecting, a typo is caught:

- "Type the host's address."
- "The port must be a number from 1 to 65535."
- "An address looks like 192.168.1.20 or my-mac.local, with :port after it if the host chose one."

And once it has tried:

- "No Phosphor room answered at that address. Check it, and that the host's room is open."
- "That isn't a Phosphor room." (something else answered there)
- "Phosphor is there, but no room is open right now."

A room with a password says "This room needs a password" and adds a **Password** field. Type it and press **Join**
again. A wrong one is asked for again.

### The host lets you in

Every join is asked of the host. While they decide, you see "Waiting for the host to let you in." Once you're let in,
it says "Waiting for the host…" until their art arrives. The host sees "ann wants to join" with **Turn away** and
**Let in**, in the chat panel under who's here, and in **Settings and stats**. It counts as unread while the chat
isn't showing, so a host on **LAYERS** or with the panel folded sees it too.

- **Let in**: you're in. You stay let in for as long as the room lasts, so a reload or a dropped connection doesn't
  ask the host again.
- **Turn away**: "The host didn't let you in."
- At most five people wait at once. Past that: "The host has too many people waiting. Try again in a moment."
- **Max watchers** still applies.

## The connection isn't encrypted

Everything in a room (the art, the chat, the password) goes between the computers as it is, not encrypted. Someone who
can watch the network between you could read it. On a home network you trust that matters little. On a shared one
(a café, an office, the internet), it does. Tailscale encrypts what goes over it, so a Tailscale address is the
safer one to share.

The people you connect with see your IP address, and you see theirs. Host and Join both say so.

## Changing hosts

**Make host** works as on the web (see **When the host changes** in [Social](social.md)), with one more condition:
when someone starts drawing, their app opens its own room service and the host's app checks it can reach it. Only an
artist it reached can be made host, so **Make host** shows for them alone. Everyone then moves to the new host's
address on their own. Anyone still waiting to be let in sees "The room moved to a new host before you were let in."
Someone who can't reach the new host's address is told "The room moved to ann, and their
address couldn't be reached." The host's app only checked that *it* could reach the new host: on one network or on
Tailscale that holds for everyone; over the internet it may not.

**Quitting the app while hosting**, or closing the window that hosts, hands the room to the first connected artist
who can be host, as **Make host** does, and waits for them to take it, up to about 16 seconds. With no one to hand it
to, or no answer in time, the room ends. **End room** always ends it for everyone.

## When the host goes away

A room needs its host's app. If the host's computer sleeps, loses its network or the app stops, everyone waits about
a minute for the host's address to answer again. If it does, the room carries on. If not, the room is over: "The host
went away. You can try joining again later." No one takes over, since there's no server to decide who should.

A reload of the host's window picks up where it was, as on the web. Quitting and opening the app again isn't a reload:
the room is over, and people join the new one when the host starts it.

## No Block and no reports

There's no **Block** in the desktop app. Anyone can make a new name and key in a moment, so blocking one would stop
no one. Letting people in is the gate instead: **Remove** takes someone out and forgets that you let them in, so
coming back means asking you again, and you can **Turn away**.

There's nothing to report to either: no one at Phosphor sees a desktop room.

## What the app connects to

The app has no account and no sign-in, and sends nothing to Phosphor on its own: no lobby, no room list, no reports of
people or rooms, no usage. It connects only to these, and only then:

- the rooms you host or join, at the addresses you give it;
- GitHub, for Phosphor's releases, when you choose Check for Updates;
- phosphor.work (next.phosphor.work for an alpha, see below), for the Marketplace's plugin list, when you open
  Plugins, and raw GitHub files (`raw.githubusercontent.com`), for a plugin's files, when you install one from the
  Marketplace;
- lospec.com, for one palette, when you search Lospec from the color layer's **Palettes** page;
- Phosphor's server (`api.phosphor.work`), for an issue report, when you press **Send** in **Report an issue**. It's in
  **Help > Report an Issue…** in every version, and under the logo of a beta or an alpha too. It sends what you wrote, your version of Phosphor and your system, and,
  if you leave its box ticked, your drawing and the session's steps. What you wrote becomes a public issue on GitHub;
  the drawing and steps are seen only by Phosphor's developer and kept for 90 days
  ([Betas and reporting an issue](README.md#betas-and-reporting-an-issue)).

Its Privacy page names each of them and says who sees your IP address. Your drawings, name and settings stay on your
computer.

## The Marketplace's list

The Marketplace (Settings > Plugins) reads `https://phosphor.work/plugins.json`, and so does a beta (`1.2.3-beta`,
`1.2.3-beta.2`), whose tag publishes phosphor.work with the list built for its commit. An alpha version of the app
(`1.2.3-alpha`, `1.2.3-alpha.2`) reads `https://next.phosphor.work/plugins.json` instead, as its web side is next, and so
does any version started with `PHOSPHOR_SITE=next` in its environment. The app reads exactly one of the two, never both.

## A palette from Lospec

In the color layer's **Palettes** page (the **Manage** link beside Color palette), **Search Lospec** asks `https://lospec.com/palette-list/<name>.json` for the one palette typed,
only when it's pressed. The page can't reach lospec.com, so the app asks for it and hands the page the answer, which the
page checks as the web app does. The app builds that address itself from the palette's name, and asks for nothing else
there.

## Rendering from the command line

The app can draw a `.pho` with no window, for a program that wants a drawing made at a size it picks: a BBS sending
each caller a screen made to their terminal, say. `--render` draws one and exits; `--serve` keeps running and draws
one after another as it's asked. No window shows. The program to run:

- **macOS**: `/Applications/Phosphor.app/Contents/MacOS/Phosphor`.
- **Windows**: `Phosphor.exe`, where the installer put it (`%LOCALAPPDATA%\Programs\phosphor\Phosphor.exe` by
  default). Reading its output from another program hasn't been tried on Windows yet.
- **Linux**: `phosphor` from the `.deb` (`/opt/Phosphor/phosphor`), or the `.AppImage` file itself. The app needs a
  display even with no window, so on a server without one, run it under `xvfb-run -a` (`xvfb-run -a phosphor --serve`).

```bash
Phosphor --render night.pho --cols 132 --rows 50 --format utf8ans --out night.utf8ans
Phosphor --serve
Phosphor --serve --plugins phosphor.outlines,./my-plugins
```

A drawing is made the way Export makes it: the project opened, the grid set to the size asked, and the file written
exactly as **Export** would write it at that size. `--cols` is the columns; `--rows`, the lines, is optional, and
without it the lines follow as **Lock aspect ratio** has them in the project. The size changes as **Dimensions** changes
it ([When the Grid Changes](layers.md#when-the-grid-changes)): with nothing drawn the picture is converted again at the
new size, and with anything drawn the grid is resized as a canvas, at the right and bottom. The grid can be up to 300
columns and 5,000 lines, and 500,000 cells in all.

The formats are the still exports Phosphor writes itself: `ans`, `utf8ans`, `txt`, `xb`, `bin` and `png`. Export's
own refusals hold: an XBin needs a drawing in 16 colors or fewer, and a BinaryText file needs CGA's 16. A plugin's
format is asked for by its ref, `plugin:<plugin id>/<format id>`, when `--plugins` loads that plugin.

A plugin format that writes the whole file ([Writing the whole file](plugins.md#writing-the-whole-file)) is handed
`--cols` and `--rows` as the size asked (`--rows` left out, the drawing's own lines) and makes the drawing at that size
itself: Phosphor's own resize isn't used, the grid is left as drawn (unless the format lays it out, below), and the answer's `cols` and `rows` are the
drawing's own.

A whole-file format with a layout ([Growing each layer](plugins.md#growing-each-layer-layout)) is asked first how
each layer moves for that size. When it answers, each layer it names is moved by its own map or scaled to its own box
(the base's picture converted again there, a cells layer's paint resampled, characters left in their cells), the grid
is set to the size it answers, which may be smaller than drawn, the drawing is drawn again, and then the file is
written; the answer's `cols` and `rows` are the size laid out. The layers it doesn't name stay as drawn from the top
left, cut at the right and bottom when the grid is smaller. When it answers `null`, or the drawing has frames, the file is made as above, the same bytes as a format
without a layout.

### Plugins

`--plugins <list>` loads plugins before the first drawing, on `--serve` and `--render`. The list is comma-separated, and
the flag can be given again to add more. An entry is one of:

- **A path**, if it has a `/` or `\` in it or ends in `.zip` or `.json`: a `.zip`, a lone `phosphor-plugin.json`, a
  plugin's folder, or a folder of plugins (each `.zip` in it, and each folder in it with a `phosphor-plugin.json`, sorted by name; anything else in it is left alone), from the folder the
  program runs in.
- **A Marketplace id** such as `phosphor.outlines`, anything else: the plugin as the Marketplace lists it, checked
  against its hash as Settings > Plugins checks it.

They load as **Install** loads them, so a drawing's Outlines, filters, shapes and formats are drawn as they are in the
app. A plugin a drawing needs and the command line didn't name isn't loaded, and the drawing is drawn as it is with
that plugin off.

The Marketplace's list is fetched once a run, at its start (a `--serve` whose page restarts keeps using it), and each
plugin's files once: both are kept in `render/plugins` in the user data folder, which a run's cleanup leaves alone;
deleting that folder clears what's kept. So a start that names plugins by id works offline after the first
one; if the list can't be reached then, the kept one is used, and the error output says so. A path is read each time.

Every plugin named has to load, or the app ends the start before it is ready: `--serve` and `--render` both exit with 1,
and the error output names the entry as typed with the reason (no plugin at that path, not a plugin, an id the
Marketplace doesn't list, a file that doesn't match its hash, a Marketplace that can't be reached with nothing kept, a
script that fails). Nothing is written to the output first. A plugin the page turned off after it hung is not turned off
here: the ones the command line names stay on.

For a program that starts the app itself, such as euphio, the plugins go in its list of arguments:

```yaml
phosphor: [/Applications/Phosphor.app/Contents/MacOS/Phosphor, --plugins, "phosphor.outlines,./plugins"]
```

`--render` writes the file to `--out`, or with no `--out` to its output, the file's bytes and nothing else, with a
SAUCE record where Export writes one by default. It exits 0 when the file is written, 1 when it couldn't be made (a
file that's missing or isn't a project, say: what went wrong is on its error output), and 2 for a command line it can't
read, with how to use it. It waits at most 30 seconds for the drawing, as `--serve` does.

### The requests

With `--serve` the app reads requests on its input, one JSON object a line, and writes one answer a line on its output.
Its output carries only these lines; its error output is for logs. First, once it can take requests, it says so, with
its version:

```json
{"ready":true,"version":"0.9.1-beta.2","plugins":[],"formats":[]}
```

`plugins` lists what `--plugins` loaded (`{"id","version","from"}`, `from` being `marketplace` or `file`), and `formats`
the refs of the formats those plugins add that write, to use as a request's `format`.

A request names the project by its full path, and the size and format to make it in:

```json
{"id":7,"file":"/home/bbs/art/welcome.pho","cols":80,"rows":25,"format":"utf8ans","sauce":false}
```

- `id`: a string or a number of your own, given back with the answer.
- `cols`, `rows` and `format`: as on the command line; `rows` can be left out.
- `sauce`: whether the file ends with its SAUCE record, as Export's choice; left out, it does. A `bin` file always
  has it, since a BinaryText file's width is kept there.

The answer gives back the `id`, the size the drawing was made at (`rows` in lines) and the file's bytes in base64:

```json
{"id":7,"ok":true,"cols":80,"rows":25,"data":"G1swbRtbMzc7NDBt..."}
```

When the drawing uses plugins that aren't loaded, the answer also has `"missing":["phosphor.outlines"]`: each id once,
sorted. The drawing was made with them off. `--render` says the same on its error output (`Not loaded, drawn as with it
off: phosphor.outlines`) and still exits with 0.

A request that can't be made is answered with what went wrong, and the next one goes ahead: a file that's missing or
isn't a project, a size past the limits, a format it doesn't write, a field it doesn't know, or one of Export's
refusals. A line that isn't JSON is answered with `"id":null`; a blank line is skipped, with no answer.

```json
{"id":8,"ok":false,"error":"Not a Phosphor project: open it in Phosphor and use Save project"}
```

Requests are made one at a time, in the order they came, and answered in that order. Each opens its file again, so
nothing of one carries into the next, and a project saved since is drawn as it is now. One that takes more than 30
seconds is answered with an error, and the next starts afresh; so is one whose page stopped (a crash), at once. A page
that doesn't start within 30 seconds ends the service, with exit code 1. When its input closes, the app answers what it
was asked and exits with 0.

Each run keeps a folder of its own under `render` in the app's user data folder, so it runs beside an open Phosphor,
or another run, without touching it: none of your autosaves, Versions, Open Recent, fonts, settings or plugins. A run
removes its folder as it exits, though what the app writes in its last moment can leave a small one behind (on Linux it
does), as can a run that was killed: the next run removes every folder whose run is gone. Without `--plugins`, a
drawing that uses a plugin's solver, filter or format is drawn as it is with that plugin off, and the answer says which
([Plugins](#plugins)).

## Releasing

A version tag has one of three forms, and any other (`v1.2.3-rc.1`, say) is refused before anything builds:

| Tag | GitHub release | phosphor.work |
|---|---|---|
| `v1.2.3` | a release (a draft, published by hand) | published |
| `v1.2.3-beta`, `v1.2.3-beta.2` | a pre-release | published |
| `v1.2.3-alpha`, `v1.2.3-alpha.2` | a pre-release | not published |

All three build the app for the three platforms. An alpha's web side is next.phosphor.work, which every push to main
publishes. The tag is package.json's version, and higher than every version tag before it (an alpha comes before a
beta, a beta before its release, and `beta.2` before `beta.10`).

A version tag first checks the font library. The workflow's library job mirrors Phosphor's two upstream font
collections (`npm run fonts`). If nothing is new, the tag builds. If there are new fonts, the tag is main's latest
commit and the `FONTS_DEPLOY_KEY` secret is set, it commits them to main ("The font library takes N new fonts"), moves
the tag onto that commit and cancels its own run: the moved tag starts a fresh run, which finds nothing new and builds,
so the release and the web app carry the same fonts. That run first waits for main's tests on the font commit, as any
release waits for main's run on its commit, up to 40 minutes. If it can't (the tag isn't main's latest commit, or there's no key), it warns and
builds the tag as it is, without the new fonts.

`FONTS_DEPLOY_KEY` is the private half of a deploy key added to the repository with write access. A push with the
workflow's own token wouldn't start the fresh run; one with a deploy key does. If main is protected, protect it with a
repository ruleset that lists **Deploy keys** as a bypass actor: classic branch protection can't exempt a deploy key.
If version tags have a ruleset too, it needs the same bypass, or the tag can't be moved.

### Signing

The macOS packages are signed and notarized with five repository secrets, and a tag is checked against them in the
run's first step, before anything is built or published. The Windows and Linux packages aren't signed.

- A release or a beta needs all five. With any missing, the run stops there and names them.
- An alpha may have none of them: its app is then signed ad hoc (by no one) and not notarized, and the run warns of it.
- Some of them and not the rest is refused, whatever the tag.

So an alpha tries the workflow before a beta: package.json's version set to the alpha's (`0.9.0-alpha` comes before
`0.9.0-beta`), merged, and tagged. One without the secrets shows only that the packages build and publish. One with
them is the try that counts, as it signs and notarizes as a beta will. After each macOS build the run checks the apps
it made: that their signatures hold and, when the secrets are set, that each carries its notarization. If that fails,
phosphor.work isn't published, and the packages already on the release are deleted by hand.

**macOS** takes an Apple Developer Program membership and five secrets.

1. Make a **Developer ID Application** certificate whose private key is on your Mac. No other kind will do: Apple
   notarizes only an app signed with this one, and a **Managed** one (cloud-managed, as Xcode makes when it
   distributes an app) keeps its key with Apple, so it can't be exported for the workflow.
   1. In Keychain Access, choose **Keychain Access** > **Certificate Assistant** > **Request a Certificate From a
      Certificate Authority…**, give your email and name, leave the CA's email empty, and save it to disk.
   2. At [developer.apple.com](https://developer.apple.com/account/resources/certificates/list), under
      **Certificates**, press **+**, choose **Developer ID Application** and the **G2 Sub-CA** profile, and upload
      the request. Only the team's Account Holder can.
   3. Download the certificate and open it. Keychain Access puts it in the login keychain, with the private key the
      request made.
2. In Keychain Access, under **My Certificates**, select that certificate (with its private key under it), choose
   **File** > **Export Items…** and save it as a `.p12`. It asks for a new password to protect the file: make one up.
   That's `CSC_KEY_PASSWORD`. (It may then ask for your Mac's login password, to let the key out of the keychain; that
   one goes nowhere.)
3. Make an app-specific password at [account.apple.com](https://account.apple.com), under **Sign-In and Security** >
   **App-Specific Passwords**. Notarization signs in with it in place of the account's own password.
4. Find the Team ID (ten letters and numbers) at
   [developer.apple.com/account](https://developer.apple.com/account), under **Membership details**.
5. Set the secrets, in the repository's folder. Each command without a file asks for its value, so none is left in
   the shell's history:

   ```bash
   base64 -i DeveloperID.p12 | gh secret set CSC_LINK
   gh secret set CSC_KEY_PASSWORD               # the password you gave the .p12
   gh secret set APPLE_ID                       # the Apple Account's email
   gh secret set APPLE_APP_SPECIFIC_PASSWORD
   gh secret set APPLE_TEAM_ID
   ```

Then delete the `.p12`.

Windows isn't signed. Signing it would take a certificate from a certificate authority, or Microsoft's Azure Artifact
Signing, and either is paid every year
([electron-builder's page](https://www.electron.build/code-signing-win) says how it would be set up).

## Not in this version

- Joining a desktop room from a browser, or a web room from the app.
- Rooms without an address someone can reach: there's no relay, so behind a network that won't let connections in,
  use Tailscale or forward the port.
- Updating itself: Check for Updates finds the next release, and you download it.
