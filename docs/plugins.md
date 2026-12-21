# Plugins

A plugin adds something to Phosphor: color themes, a script, or both. A script can add ways to choose characters
(solvers), brushes, shapes for the Shape tool and filters for the picture. A plugin is a folder (or a .zip of one)
holding its manifest, `phosphor-plugin.json`, and the script the manifest names.
A plugin with only themes is just the manifest and runs no code. A plugin with a script runs code in Phosphor, so it asks
you before it's installed ([Installing](#installing-a-plugin)). A plugin is kept in the browser you installed it in (or
in the desktop app), and nowhere else: another browser or computer doesn't have it until you install it there too.

## Settings > Plugins

Plugins are a tab of [Settings](settings.md): **Settings…** at the bottom of the settings panel, then **Plugins**. The
command list's **Plugins** opens Settings there, and so does **Plugins…** in the desktop app (in the Phosphor menu on
macOS, in Help elsewhere). It has two buttons along its top, **Marketplace** and **Installed**. It opens on Marketplace;
the one you used last stays for the rest of the visit. Installing or removing a plugin asks first, over Settings, and Settings is there again after the answer.

**Installed** lists each plugin you have: its name and version, who made it, what it adds ("1 theme", and once its
script is loaded "1 solver", "1 brush", "1 shape", "1 filter" or "1 format"), its homepage, its description, and a line saying where
it came from ("From a folder", "From the marketplace"). An Official badge marks Phosphor's own. The plugins are in the
order of their names, a name in several languages ([Words by language](#words-by-language)) by its first: that order
is the order in Settings > Plugins, which formats are asked in and brushes take their places in, and it doesn't change with
the language.

- **Install from a file…** asks for a `.zip` or a `phosphor-plugin.json`.
- **Install from a folder…** asks for a folder.
- You can also drop a folder, a `.zip` or a manifest on the dialog.

- **Replacing**: installing a plugin you already have asks "Replace Midnight 1.2.0 with 1.3.0?". The new version keeps
  the old one's On or Off.
- **On and Off**: each plugin has a switch. A plugin that's off keeps its place in the list, but nothing of it is
  offered: its themes, solvers, brushes, shapes, filters and formats.
- **The trash can** (Remove) asks first ("Remove Midnight?"), then forgets the plugin.
- **Read more**, on a plugin with an [`about`](#writing-a-plugin), opens its detail view in the list's place, as the
  Marketplace's does but with nothing to install. Back or Escape goes back to the list.

If the theme you're using belongs to a plugin you switch off or remove, or to a new version that no longer has it,
Phosphor goes to that theme's base: Dark or Light.

## The Marketplace

**Marketplace** is a grid of cards, one for each plugin on the list. A card has a band of art at the top (the plugin's
`preview`, or its theme's colors, or nothing), then its name, version, author (or Official), a description cut to two
lines, what it adds, and a button. Official plugins come first, then the rest, each by the name shown. A plugin that
gives its words in several languages ([Words by language](#words-by-language)) shows them in yours. Type in **Search
plugins** to narrow the cards (it finds a plugin by its words in any of its languages), and use the **Show** menu to see
All, Official, Themes or Scripts. Scripts is every plugin with a script: a card is made from the manifest alone, which names
the script but not what's in it, so it can't tell a solver from a brush.

A theme's card has its button. A card for a plugin with a script says **Read more** instead, and the Marketplace
installs that plugin from its detail view, so you read what it does first (an Update on Installed, and the offer to
install a plugin that opens a file, still ask straight away). The detail view takes the cards' place in the tab: the plugin's
art with **Back** on it, then what the card says with nothing cut short, the license and the homepage, and under them
the plugin's [`about`](#writing-a-plugin), which says what it does, where to find it and how to use it. Only the about
scrolls. The foot says it runs its author's code and has the button below. After the install question you're back on
the detail view, which now says Installed. Back, or Escape, goes back to the cards where you left them; Escape doesn't
close Settings from there. Closing Settings closes the detail view, so Settings opens again on the cards.

The list is loaded once a visit, the first time you open the dialog. If it can't be loaded, the tab says so and offers
**Try again**. A list made for a newer Phosphor than yours says "This marketplace needs a newer Phosphor. Update Phosphor
to see it."

The button (a theme's card's, or a detail view's) depends on what you have:

- **Install** asks the same question as any install ([Installing](#installing-a-plugin)). Its question says who made the plugin and where it comes
  from. Official plugins that run code still warn that they run code. While Phosphor reads the plugin's files to ask, the
  button says **Reading…** and can't be pressed again; the other cards can.
- **Installed** (dimmed) means you have this plugin at this version or a newer one.
- **Update** shows when the list has a higher version than yours. Raising `version` is the only thing that makes an Update;
  a changed file at the same version isn't one. The Installed tab marks the row "Update to 1.1.0".
- **Replace** shows when you have a plugin with the same id that came from somewhere else (a file, a folder or another
  repository). The question names where the new one comes from ("by Kim, from the marketplace, kim/phosphor-fog"), so
  you can tell it isn't the plugin you have.

A plugin that leaves the list stays installed and keeps working. Its row on Installed says **No longer listed**.
Nothing says that, or offers an Update, until the list has loaded.

Phosphor installs from the list only the files the list was built from. Each entry is pinned to the commit seen when the list
was built, with a hash of each file. If a file has changed since, is gone (its repository deleted or made private) or
has grown past its size limit, the install is refused: "This plugin changed after it was listed." Phosphor says "The
marketplace couldn't be reached." only when the connection fails. Updates an author pushes show after the next refresh
of the list, which happens when the wiki is edited, once a day, and with each release. The pin covers what's
installed, not what runs later: nothing stops a script, once it runs, from fetching more code, and nothing checks what
it fetches. A listing isn't a review: nobody reads a plugin's code before it's listed
([What a plugin can reach](https://github.com/jejacks0n/phosphor/wiki/What-a-Plugin-Can-Reach)).

A browser that won't keep anything (some private windows) says "This browser isn't keeping plugins, so none can be
installed."

## Installing a plugin

Before anything is installed it asks, for example "Install Midnight 1.2.0?", by whom, and what it adds. A plugin with
only themes says "Adds 1 theme. Runs no code." A plugin with a script says "Adds 1 theme and a script." (or "Adds a
script.") and, under it, "⚠ This plugin runs code in Phosphor. Install it only if you trust where it came from." Nothing
of the plugin runs before you press Install: Phosphor reads the manifest and the script's text to ask, and nothing more.
Cancel leaves nothing behind. A script that fails its checks when it's loaded keeps nothing, and an older version of the
plugin stays as it was. Once installed, a script runs in the page as Phosphor does, with what the page can reach: your
drawings, what the browser keeps for Phosphor, SOCIAL as you, and on the desktop app the project files it has opened or
saved. The desktop app's
command-line rendering runs the plugins named with `--plugins` the same way
([Rendering from the command line](desktop.md#rendering-from-the-command-line)). The
wiki says it plainly: [What a plugin can reach](https://github.com/jejacks0n/phosphor/wiki/What-a-Plugin-Can-Reach).

- **A folder**: `phosphor-plugin.json` at its top, and the script it names, relative to the folder. Nothing else in the
  folder is read.
- **A .zip**: the manifest at its top, or one folder down, which is how GitHub's Download ZIP makes it (`phosphor-outlines-main/`).
  Only the manifest and the script it names are read.
- **A file**: a `phosphor-plugin.json` alone installs a theme-only plugin. One that names a script needs the script
  beside it, so install it as a folder or a .zip.
- **Replacing** works as above, for a folder or a .zip too.

What's refused, and what the dialog says:

- A .zip that isn't one ("That file isn't a readable .zip."), is password protected, or uses the large-archive (zip64)
  format.
- A folder or .zip with no manifest ("There is no phosphor-plugin.json at the top of that, or one folder down.").
- A manifest over 64 KB or a script over 1 MB ("That file is too big for a plugin.").
- A script the manifest names that isn't there ("The plugin names a script, outlines.js, that isn't in it.").
- A script that doesn't load ("The plugin's script couldn't be loaded: …"), or whose export isn't the shape
  ("The plugin's script has a problem at “…”.", naming the field), or that has two solvers with one id ("The plugin's
  script has two solvers with the id “…”."). Two brushes, two shapes or two filters with one id are a problem at the
  second one's `id`, and a script that adds none of the four kinds is a problem at “default”.
- Any plugin with a script while Phosphor is started with `plugins=off`: "Plugins are off for this visit, so a plugin
  that runs code can't be installed now."

Where the browser can link a page to a folder (Chrome and Edge), a plugin installed with **Install from a folder…** keeps
the link: its row says "From a folder", with **Reload** and **Follow file** as for a file ([Trying it as you write](#trying-it-as-you-write)).
A Reload, or a followed save, that turns a plugin with no script into one with a script asks first: "Jane's plugin now
runs code. Allow?", with **Allow** and **Not now**. Follow pauses until you answer, then goes on. A changed script of a
plugin that already runs code is taken as it comes.

A plugin you remove, switch off or replace has its code gone from use at once: nothing calls it. The browser keeps it in
memory until the page reloads, which does no harm.

### When a script stops Phosphor

Before a plugin's script is loaded, the first time in a visit a solver works out a drawing, the cells under paint or
the cells of a layer above the others, and the first time in a visit a brush is pressed, moves or is released, a
shape gives its outline or a filter runs, Phosphor marks that plugin as running (in your browser's local storage, tied to
the page that runs it) and takes the mark off when that's done. If a page froze there, the mark stays, and the next visit that finds the mark of a page that's gone starts that
plugin off and says "Outlines stopped Phosphor responding last time, so it's off." You can switch it on again from the
Settings > Plugins, or remove it. A format's calls are marked every time, not only the first: each file read, each export
written and each `notes` call, and each `claims`. `plugins=off` ([Starting with plugins off](#starting-with-plugins-off)) stays the last
resort.

## Picking a plugin's theme

A plugin's row in **Settings > Plugins > Installed** has **Preview** for each of its themes. Preview shows the theme at
once, Settings and the app behind it, and puts **Keep** and **Revert** in its place: Keep makes it your theme, and
Revert puts back the one you had. A theme you don't keep goes when you close Settings, turn the plugin off or remove
it, or reload. The theme you use says "in use" there.

Once a plugin with a theme is on, a select appears beside the Dark, Light and System buttons in **Settings…** >
**General**. It reads **Installed themes…** until you pick one of the plugins' themes from it; while one is in use, none
of the buttons is lit. Pick one to go back to Phosphor's own themes. Your choice is saved in your browser, and a reload
shows the theme from the first moment, before the app has started.

## Starting with plugins off

If a theme makes Phosphor hard to read, load it with `plugins=off` in its address. Phosphor then starts with its own
colors (the theme's base, Dark or Light), keeps your choice of theme, and Settings > Plugins says "Plugins are off for
this visit." There you can switch the plugin off or remove it; then load Phosphor again without `plugins=off`.

- On the web: `https://phosphor.work/?plugins=off` or, on a tab, `https://phosphor.work/ansi?plugins=off`.
- On the desktop app: **Help > Troubleshooting > Reload with Plugins Off**. With unsaved work it asks first, as any
  reload does. That window stays without plugins; once you've switched the plugin off or removed it, open a new window
  (**File > New Window**), which starts with them.

## Writing a plugin

A plugin is a file named `phosphor-plugin.json`. This one is Midnight, a deep blue theme (one of the official plugins in Phosphor's
`plugins/` folder, `plugins/midnight/phosphor-plugin.json`), shortened: the real file sets every color slot. Your own plugin's id is yours, `author.name`, like `jane.rain`;
ids starting `phosphor.` are kept for the official plugins:

```json
{
  "phosphor": 1,
  "id": "phosphor.midnight",
  "name": "Midnight",
  "version": "1.2.0",
  "author": "Phosphor",
  "description": "A deep blue theme for late nights.",
  "homepage": "https://github.com/jejacks0n/phosphor/tree/main/plugins/midnight",
  "license": "MIT",
  "themes": [
    {
      "id": "midnight",
      "name": "Midnight",
      "base": "dark",
      "colors": { "background": "#0b1020", "accent": "#7aa2f7", "surface-0": "#10162b" }
    }
  ]
}
```

The fields:

| Field | What it is | Rules |
|---|---|---|
| `phosphor` | The plugin API level the plugin needs ([Levels](#levels)). | `1`, `2` for a theme with `fonts`, `3` for words by language, a script's `formats` or `opens`, `4` for `about`, `5` for a script's `cellData` and `save`, `6` for a format's `write.file`, `7` for `drawing.layers`, `write.layout`, `layerSettings` or a cell data kind's `accepts`, or `8` for a layer setting field's `when`, a number's `off` or the `position` field. A level higher than this Phosphor's is refused: "This plugin was made for a newer Phosphor." |
| `id` | Who made it and what it is: `author.name`. The same id installed again replaces the plugin. | Lowercase letters, digits and hyphens on each side of one dot, each side beginning and ending with a letter or a digit; 64 characters at most. |
| `name` | The plugin's name, as the dialog shows it. | Required; 60 characters at most. May be [words by language](#words-by-language). |
| `version` | Its version, in [semver](https://semver.org) (`1.0.0`, `1.1.0-beta`). | Required, without a `v` and without build metadata (`1.0.0+5` is refused). |
| `author` | Who made it. | Required; 60 characters at most. |
| `description` | A line about it. | Optional; 300 characters at most. May be [words by language](#words-by-language). |
| `about` | The long text of its detail view: what it does, where to find it and how to use it. | Level 4; optional. 4,000 characters at most. A blank line starts a paragraph, a line starting `- ` is an item in a list, and a line starting `## ` is a small heading; nothing else is markup. Line breaks are the only control characters allowed. Shown as text, never as markup. May be [words by language](#words-by-language). The Marketplace shows it for a plugin with a script, and Installed has **Read more** for any plugin that has it. |
| `homepage` | Where to read about it, linked from the dialog. | Optional; `https://` only; 200 characters at most. |
| `license` | Its license, for example `MIT`. | Optional; 40 characters at most. |
| `preview` | Up to three short lines shown as text on the art band of its Marketplace card. | Optional; 3 lines at most (split on a new line), 24 characters each, each line plain text (below). Shown as text, never as markup. May be [words by language](#words-by-language), each language's within these rules. |
| `themes` | The themes it adds. | At most 20. A plugin has themes, a script, or both; with neither it's refused ("This plugin adds nothing this Phosphor can use."). |
| `script` | The script that adds solvers, brushes, shapes and filters ([Writing a script](#writing-a-script)). | Optional; a relative path to a `.js` or `.mjs` file inside the plugin's folder (or .zip), going up (`..`), `.` and empty folders (`a//b.js`) not allowed; 1 MB at most. |
| `opens` | The extensions its script's formats open, `["msg", "asc"]`, so Phosphor knows what the plugin opens before its script runs ([Writing a format](#writing-a-format)). | Level 3; only with a `script`. 1 to 16, each as a format's `extensions` are, none twice. Required when a format reads: at install it has to be exactly the extensions of the script's formats that have a `read`, or the plugin isn't installed, and the extension missing or extra is named. Left out when no format reads. |

Each theme:

| Field | What it is | Rules |
|---|---|---|
| `id` | The theme's own name in the plugin. | Lowercase letters, digits and hyphens, beginning and ending with a letter or a digit; 40 characters at most; one of its kind in the plugin. |
| `name` | The theme's name, as the select shows it. | Required; 40 characters at most. May be [words by language](#words-by-language). |
| `base` | `dark` or `light`: Phosphor's own theme under it, which gives every color it doesn't set, and the theme Phosphor goes to when this one isn't there. | `dark` or `light`. |
| `colors` | The colors it sets. | Each key is one of the color slots below; each value a hex color: `#rgb`, `#rrggbb` or `#rrggbbaa`. |
| `fonts` | The interface's faces and the size of its words ([A theme's fonts](#a-themes-fonts)). | Optional; level 2. |

The color slots, and what each colors (a theme that sets them all changes the whole interface, as the official Midnight, OLED and BBS, dark ones, and Rain, a light one, do; the
art's own colors aren't a theme's):

| Slot | What it colors |
|---|---|
| `background`, `background-highlight` | The area around the art, and the glow over its top left corner. |
| `accent` | Headings, the tab shown, a hovered button's border, focus, links. |
| `accent-hot`, `accent-hover` | A primary button (Install, Export) and its border; the chosen tool or option. |
| `accent-faint` | The drop box under a file being dragged in. |
| `danger`, `danger-hover` | Remove and other danger buttons, and the words that say something failed. |
| `warning`, `success` | Notes that warn, and ones that say something worked. |
| `surface-0` … `surface-4` | The page behind everything (`surface-0`), then panels, buttons, fields and menus, each a step up. |
| `surface-dark`, `surface-light` | The checkerboard's dark squares, behind see-through art and around it; a primary button on hover. |
| `checkerboard` | The checkerboard's light squares. Left out, it's `surface-0`. Level 2. |
| `border`, `border-subtle`, `border-light` | Borders, from a button's to a list's lines to the dialogs' edges. |
| `text`, `text-dim`, `text-muted`, `text-faint` | Words, from the brightest to hints and placeholders; a dialog's close button (`text-muted`, and `text` on hover). |
| `text-inverted` | Words on a primary button (Install, Export), whose ground is `accent-hot`. |
| `text-on-accent` | Words and icons on the `accent`: a chosen button, tab or toggle, an unread count. Also a tooltip's words, a checkbox's mark, a radio's dot, a focused slider's thumb, and the light ring on a chosen swatch. It has to read on `accent` and on `tooltip`. |
| `tooltip` | A tooltip's ground, and the dark ring around a color swatch. |
| `accent-glow` | The glow around a focused field and behind a chosen tab's words. Left out, it's worked out from `accent`. |
| `shadow` | Every drop shadow: under buttons, menus, panels, dialogs and the toast. Each keeps its own strength, so give the color whole (`#rrggbb`). |
| `guide` | The guides, their ticks on the rulers, and the label while one is dragged. |
| `toast`, `toast-text` | The toast's ground and its words. |
| `wand-fill` | The Magic Wand's tint over what it selected. Its see-through is its own, so give it as `#rrggbbaa`. |

Every slot here is level 1 but `checkerboard`, level 2 ([Levels](#levels)). A slot added later comes with a higher
level, and a theme that sets it names that level; a theme of a lower level that sets it is refused, naming it.

Not slots: the backdrops behind dialogs, what's drawn over the art to show on any art (the Brush's circle, a selection's
dashes, the dark rings around a guide and another person's cursor), the black behind a Marketplace preview and a room's
picture, and the logo. The fonts are a theme's `fonts`, below.

#### A theme's fonts

A theme can set the faces the interface's words are drawn in and how big they are, with `fonts` (level 2, so a plugin
with it says `"phosphor": 2`). These are the official BBS theme's, which set the whole interface in IBM's VGA font:

```json
"fonts": { "ui": ["IBM VGA 8x16", "monospace"], "mono": ["IBM VGA 8x16", "monospace"], "scale": 1.3333, "snap": 8 }
```

| Field | What it is | Rules |
|---|---|---|
| `ui` | The face of the interface's words: labels, buttons, menus, dialogs. | Optional; a list of 1 to 8 families, the first one the computer has is used. |
| `mono` | The face of the interface's numbers, names and codes: number fields, a value's tooltip, a slider's value, a person's name in a room. | Optional; a list as for `ui`. |
| `scale` | How much bigger (or smaller) every word of the interface is: `1.25` makes 12-pixel words 15. | Optional; a number from 0.75 to 2. |
| `snap` | Rounds every size to a multiple of this many pixels, after `scale`, and never under one: a pixel font is sharp at its own size (16 for IBM VGA 8x16) and its multiples, and on a screen of two device pixels to one (most Macs', many phones') at half its size too. BBS's `8`, with a `scale` of 1.3333, makes most words 16 and the smallest 8. | Optional; a whole number from 1 to 16. |

A family is a generic family (`serif`, `sans-serif`, `monospace`, `cursive`, `fantasy`, `system-ui`, `ui-serif`,
`ui-sans-serif`, `ui-monospace`, `ui-rounded`, `math`, `emoji`, `fangsong`) or a font's name: letters, digits, spaces,
dots, hyphens and underscores, beginning and ending with a letter or a digit, 60 characters at most. Anything else (a
quote, a semicolon, a bracket) refuses the plugin, naming the field (`themes[0].fonts.ui`). Nothing is downloaded: a
name is a font on the computer, or one of the two that come with Phosphor, `IBM VGA 8x16` and `JetBrains Mono`. End the
list with a generic family, for a computer that has none of the others.

A theme's fonts are the interface's only. The art is drawn in the font the drawing chooses, and so are the characters
the interface shows as the art has them (the character palette, a font's tiles, the line styles, the character under
the cursor), whatever the theme. Bigger words need room: Phosphor's panels are laid out for its own sizes, so try a
`scale` over 1.3 on a narrow window before you share it. Plugins off (`plugins=off`) leaves the fonts out with the
colors.

A plugin's words (`name`, `author`, `description`, `license`, a theme's `name`, and in a script every `name` and
choice, each language's for [words by language](#words-by-language)) are plain text on one line, in any language: no line breaks, no control characters, and none of the marks that
turn text's direction around (U+200E, U+200F, U+061C, U+202A to U+202E, U+2066 to U+2069). A word that has one refuses
the plugin, naming the field.

A key that isn't a slot, or a value that isn't hex, refuses the whole manifest, and the dialog names it. A field
Phosphor doesn't know refuses it too ("The manifest has a field this Phosphor doesn't know: “font”."), in the manifest
and in a theme: nothing of a plugin is quietly left out ([Levels](#levels)). The file can be 64 KB at most. Every word in it is shown as you wrote it, as text: never as
markup, and never translated by Phosphor. To have it shown in more than one language, give it in each
([Words by language](#words-by-language)).

### Words by language

Every word a plugin shows may be a plain string, or an object of languages, each to its words, the first the fallback:

```json
"name": { "en": "Smear", "fr": "Étaler", "pt-BR": "Borrar" }
```

- **Where:** the manifest's `name`, `description` and `preview`, a theme's `name`, and in a script every `name` (a
  solver's, brush's, shape's, filter's or format's), every option's `name` and each of a choice's `choices`. Not `author`
  or `license`, and not an `id`.
- **The languages:** 1 to 20, each a language tag in its usual form: two or three lowercase letters, then any number of
  parts of 2 to 8 letters or digits, each after a hyphen (`en`, `fr`, `fr-CA`, `zh-Hant`). Any other key refuses the
  plugin at the field.
- **Each language's words** keep the field's own rules: plain text (below), the field's length, a preview's three lines.
- **What's shown:** the words of the language Phosphor is shown in, else those of a language that shares its first part
  (`fr` for `fr-CA`, `fr-CA` for `fr`), else the first given. Phosphor shows them again in the new language when it
  changes. The Marketplace's cards are sorted again by the names shown; the order in Settings > Plugins stays that of the
  first language's names, so which format is asked first, and a brush's place, don't change with the language.
- **What a drawing keeps:** a name kept with a drawing (a solver's and its plugin's, a filter's, for a drawing opened
  where the plugin isn't) is the one shown when it was kept, one string. The file holds no languages.
- **Level 3:** a plugin that gives any words this way names `"phosphor": 3`. Below it, an object is refused at its
  field ("The manifest's “name” is missing or isn't right.", or in a script "The plugin's script has a problem at
  “brushes[0].name”."), as a Phosphor from before level 3 would refuse it.

Words a script builds while it runs are its own: a format's refusal from `claims`, `end`'s `note` and `notes`. It's handed
the language Phosphor is shown in (`file.language`, `info.language`, the argument's `language`) and builds them in it;
JavaScript's `Intl.PluralRules` and `Intl.ListFormat` do plurals and lists.

### Levels

`phosphor` is the level of the plugin API a plugin needs. Everything on this page is level 1 but a theme's `fonts` and the
`checkerboard` slot, which came in at level 2, a script's `formats`, the manifest's `opens` and [words by
language](#words-by-language), which came in at level 3, the manifest's `about`, which came in at level 4, a script's `cellData` and `save` and the `text` and `number` fields, which came in at level 5, a format's `write.file` ([Writing the whole file](#writing-the-whole-file)), which came in at level 6, and `layers` in the `drawing` that [`save`](#save) and `write.file` are handed, a format's `write.layout` ([Growing each layer](#growing-each-layer-layout)), a script's `layerSettings` ([Keeping settings on layers](#keeping-settings-on-layers)) and a cell data kind's `accepts` ([Which layers take a kind](#which-layers-take-a-kind)), which came in at level 7, and in a layer setting's fields a field's `when`, a number's `off` and the `position` field ([Fields only a layer setting has](#fields-only-a-layer-setting-has)), which came in at level 8. When a later Phosphor adds
something a plugin can use (a field in the manifest, a color slot, a new kind of option, a call a script is handed), the
level goes up by one, and this page says which level each thing came in at. Name the lowest level that has everything
your plugin uses:

- A Phosphor takes every level from 1 up to its own, so a plugin written for level 1 keeps working.
- A Phosphor from before your level refuses the plugin ("This plugin was made for a newer Phosphor.") and leaves it out
  of its Marketplace. It never installs part of a plugin.
- A script that has `formats` and names a level below 3 is refused at `formats`, as any field Phosphor doesn't know is.
  A manifest with `opens` below level 3 is refused at `opens`, and one with `about` below level 4 at `about`.
  Words by language below level 3 are refused at their field. A script's `cellData` or `save` below level 5 is refused at
  that name, a format's `write.file` below level 6 at `file`, its `write.layout` below level 7 at `layout`, a script's
  `layerSettings` below level 7 at that name, a cell data kind's `accepts` below level 7 at `accepts`, and a layer setting
  field's `when` or a number's `off` below level 8 at that name, a `position` field below it at the field.
- A field Phosphor doesn't know refuses the plugin at any level, in the manifest and in the script, naming it. So a
  misspelled field is told, not ignored, and something from a newer level can't be used under an older number.

## Writing a script

A script is a JavaScript module that imports nothing: everything it needs comes in its calls. It's one file, the one
the manifest names; a plugin written in several files is bundled into one first. Its default export lists
what it adds, in seven lists. Each is optional, and at least one has something in it:

```js
export default {
  solvers: [ /* … */ ],
  brushes: [ /* … */ ],
  shapes: [ /* … */ ],
  filters: [ /* … */ ],
  formats: [ /* … */ ],   // level 3
  cellData: [ /* … */ ],  // level 5
  layerSettings: [ /* … */ ], // level 7
  save(drawing) { /* … */ }, // level 5, with cellData or layerSettings
};
```

| List | Each one is | Where it shows | Written in |
|---|---|---|---|
| `solvers` | A way to choose each cell's character. | **Choose characters**, after the built-ins. | JavaScript, and GLSL if you like ([Writing a solver](#writing-a-solver)). |
| `brushes` | A tool that lays paint. | The toolbar in ANSI, after the built-in tools. | JavaScript ([Writing a brush](#writing-a-brush)). |
| `shapes` | A shape for the Shape tool, drawn from its outline. | The Shape tool's row on VECTOR, after Polygon. | JavaScript ([Writing a shape](#writing-a-shape)). |
| `filters` | An effect on the picture. | A group of its own in the settings column, after Image filters. | GLSL only ([Writing a filter](#writing-a-filter)). |
| `formats` | A kind of file to open, to export, or both. | **File > Open** and the open box's list of files, and the Export dialog, after Phosphor's own. | JavaScript ([Writing a format](#writing-a-format)). Level 3. |
| `cellData` | A kind of record kept on grid cells. | Nowhere by itself: the records are drawn by your `draw` ([Keeping data on cells](#keeping-data-on-cells)). | JavaScript. Level 5. |
| `layerSettings` | A kind of record kept on a layer. | A section of its own in the settings column, after Layer, for the layer picked; a layer row's **⋯** menu in LAYERS opens it ([Keeping settings on layers](#keeping-settings-on-layers)). | JavaScript. Level 7. |

A script holds 8 of each kind at most. (`save` is not a list: it's one function, and only with `cellData` or `layerSettings`.) Each has an `id` (lowercase letters, digits and hyphens, beginning and ending
with a letter or a digit, 40 characters at most, one of its kind in the script: a brush and a shape may share one) and a
`name` (plain text, 40 characters at most). Everything is
read once, when the script is loaded, and anything that isn't the shape refuses the plugin, naming the field ("The
plugin's script has a problem at “brushes[0].icon”."). A field Phosphor doesn't know is refused the same way, wherever
it is: a list beside the seven (“tools”), a field of a solver, brush, shape, filter or format (“brushes[0].cursor”), of an option
(“solvers[0].options[0].help”, or a slider's `choices`) or of a shader (“solvers[0].shader.common”). A plugin's words are shown as you wrote them, as text, and never
translated by Phosphor; a `name`, an option's `name` and a choice may be given in several languages ([Words by
language](#words-by-language)).

While a plugin is off, or Phosphor is started with `plugins=off`, nothing of its script is offered. In a room only formats are:
rooms don't use plugin solvers, brushes, shapes or filters ([In a room](#in-a-room)).

What a script may rely on is the JavaScript language and what its calls hand it: `cell` and `look`, `paint`, a shape's
values, a filter's prelude. The page around it (`window`, `document`, storage, timers and the network) isn't part of the
plugin API: a script can reach it today, since it runs in the page, but a later Phosphor may run scripts where none of
it is there, and a plugin that uses it would stop working.

### Options

Each of the five kinds can have up to 12 options: what the person can set, drawn with Phosphor's own controls in your
words. Each has an `id` (a lowercase letter first, then up to 31 lowercase letters, digits and underscores, never two
underscores together: it's the end of a shader's uniform name, `opt_<id>`, which is why it takes underscores where every
other id takes hyphens; one of its kind among the item's options), a
`name` and a `kind`:

- `slider`: `min`, `max`, `step` and `default`.
- `checkbox`: `default`, true or false.
- `choice`: `choices` (up to 20, each 40 characters at most) and `default`, the number of the choice (the first is 0).
  Two or three choices are drawn as a row of buttons, more as a menu (a brush's, a shape's or a cell data kind's, in
  the options row, are always a menu).
- `color`: `default`, a color as `'#rrggbb'` (kept in lowercase). JavaScript gets it as `{ r, g, b }`, each 0 to 255,
  and a shader as a `vec3` in the scale of that shader's other colors: 0 to 255 a channel in a solver's, 0 to 1 in a
  filter's. It shows as a swatch; in the settings column the colors that come right
  after a slider, one after another, sit beside it, as Edges has its color (both of Aberration's sit by Distance).

A format's options are under `write.options`, and only `checkbox` and `choice` (a slider or a color is refused). A cell data kind's are under `fields`, and may be two more kinds, `text` and `number`, which no other has ([Keeping data on cells](#keeping-data-on-cells)). Where the values are kept depends on the kind: a solver's for each layer, saved with the drawing; a filter's with the
drawing; a brush's and a shape's in this browser, for each brush and each shape, and not in the drawing. A value kept
that no longer fits (a new version changed a range or the choices) is the option's default; what a new version can
change without changing people's drawings is in [A new version of a plugin](#a-new-version-of-a-plugin).

### Icons

A brush and a shape each have an `icon`, an SVG as a string, 8 KB (8,192 characters) at most. Phosphor never puts your
markup on the page: it reads the SVG, keeps only what's listed here, checks each value, and writes the icon again from
what it read. Anything else refuses the plugin ("The plugin's script has a problem at “brushes[0].icon”.").

- The root is an `svg` with a `viewBox` at least 16 by 16. Its `width` and `height` are dropped (the toolbar sizes
  icons), and so is `xmlns`.
- Inside it: `g`, `path`, `circle`, `ellipse`, `rect`, `line`, `polyline` and `polygon`.
- Their attributes: the geometry (`d`, `points`, `cx`, `cy`, `r`, `rx`, `ry`, `x`, `y`, `width`, `height`, `x1`,
  `y1`, `x2`, `y2`), `stroke-width` and `opacity` as plain numbers (no units), `fill` and `stroke` as `currentColor` or
  `none`, `fill-rule` and `clip-rule` (`nonzero`, `evenodd`), `stroke-linecap` and `stroke-linejoin`.
- Comments are fine, and so is an `<?xml …?>` line at the very start. Text, styles, classes, `transform`, links (`use`,
  `xlink:href`), entities, scripts and colors of their own aren't. Nor is anything else a drawing program adds on
  export: a `<title>`, `fill-opacity`, `stroke-opacity`, `stroke-miterlimit`.

Draw it in `currentColor`, so it takes the toolbar's colors in every theme.

## Keeping data on cells

Level 5. A plugin can keep a record on any grid cell: a kind of record, declared in the script's `cellData`, up to 8
of them. Each has an `id` and a `name` like any other part, the `fields` a record holds and a `draw` that paints it,
and from level 7 optionally `accepts`, which says which layers take its records ([Which layers take a
kind](#which-layers-take-a-kind)):

```js
export default {
  cellData: [
    {
      id: 'mark',
      name: 'Mark',
      fields: [
        { id: 'strength', kind: 'slider', name: 'Strength', min: 0, max: 100, step: 1, default: 50 },
        { id: 'note', kind: 'text', name: 'Note', default: '', most: 40 },
      ],
      draw(ctx, values, box, look) { /* paint the record in its cell's box */ },
      accepts(layer) { /* which layers take it: level 7 */ },
    },
  ],
  save(drawing) { /* bytes for the plugin's chunk in a saved file */ },
};
```

`fields` are [options](#options): up to 12, ids unique in the kind, of the four kinds there plus `text` and `number`. They're what
the Cell data tool's row and a record's box always show. A record holds a number, a true or false, a color or a
choice's number for the other four, as an option does, a number for `number`, and for `text` a single line of plain text. A value that no
longer fits its field (a new version changed a range, or a text got shorter at `most`) is read as the field's default:
the row, the box, `draw` and `save` see the default. The record keeps the value as it's stored until that field is
changed, so moving the record, or adding or removing its other values, doesn't change it.

A record is open: besides its fields it may hold other values, under any names, and every change to it keeps them
(painting over a record sets the row's fields and leaves the rest). A value is a number (not `NaN` or `Infinity`), a
true or false, a string, or a list or plain object of these, as deep and as long as you like: what comes back the same
from JSON. A record holding anything else (a function, a date, `null`, `undefined`, a list with a hole in it, or a list
inside itself) isn't kept.

### The text field

`text` is `{ id, kind: 'text', name, default, most }`: `most` is optional, a whole number from 1 up, the most
characters the field takes, and `default` is a string of plain text, no longer than `most` when there is one. It may
be empty. Plain text is one line:
no line break, tab or other control character, and none of the marks that turn text's direction around. What's typed
or pasted into the field, in the row or a record's box, is taken as plain text: each of those becomes a space. `text` is
only a cell data field; in a solver's, brush's, shape's or filter's options, or a format's `write.options`, it's
refused as a kind of option Phosphor doesn't know.

### The number field

`number` is a slider's numbers in a box to type in: `{ id, kind: 'number', name, min, max, step, default }`, each read
as a slider's is. What's typed is held to the field: below `min` is `min`, above `max` is `max`, and anything between
goes to the nearest step from `min`; what isn't a number leaves the value as it was. A change is written when it's
made (Enter, or leaving the box), one undo step. Like `text`, it's only a cell data field.

### The Cell data tool

While a plugin that's on declares a kind, the ANSI view's toolbar has the **Cell data** tool, after the Eyedropper. Its
row has a mode, the kind (when there's more than one) and the kind's fields: the values a new record gets.

- **Paint** puts the row's values on every cell a drag crosses. Over a record, it sets the row's fields and keeps the
  record's other values. A click on a record opens its box instead. On a layer the kind doesn't take (its
  [`accepts`](#which-layers-take-a-kind)), it puts nothing, and a toast gives the plugin's words.
- **Erase** takes the records away from every cell a drag crosses.
- **Select** drags a region over the cells. A drag inside it moves its records by whole cells (those moved off the grid
  are dropped), **Delete** or **Backspace** clears them, **Escape** drops the region, and a field changed in the row is
  set on every record in it.

Either half of a two-column character is both columns: a record set, erased or edited on one is on the other too.
Each drag that sets, erases or moves records is one undo step, as is each change in the row or a box. The records are
the drawing's, not the art: typing and moving a selection never move them, and a crop moves them with the art. A new
drawing starts with none.

A record is on a layer: the one it was put on, the base included. The tool shows and writes the records of the layer
selected in LAYERS (inside an art layer, its vector layer), the one selected when a drag began; every other shown
layer's records show faint, and a click on one doesn't open its box. Another hidden layer's don't show. A drawing saved
before records were on layers has them on the grid alone; opened, each goes to the topmost cells layer with something
of its own at its cell (a character, or paint at either half; a hidden layer too), so it stays with the art it marks,
and to the base where no layer has anything.

Records go with their layer. **Duplicate** copies them onto the copy, and **Delete** takes them away with the layer
(Undo brings them back). **Merge down** joins them into the layer under it, a merged layer's record winning a cell
both have; **Blend into source image** and **Flatten** put them on the base, a higher layer's winning, hidden or not.
Each is in the same undo step as the layer's change.

A record's box opens beside its cell. It has the kind's fields, then the record's other values, one row each with its
name, its value as JSON and **Remove**. **Add** puts a value under a name that isn't empty or one of the fields': what
you type is read as JSON when it's a value a record may hold (`[1, 2]`, `12`, `true`, `"12"` for the text), and as
the text you typed otherwise. **Delete** takes the record away, and **Escape** or **Close** closes the box. The box
closes too when its record goes (an undo, an erase), or with another tool, tab, kind or layer selected.

### Which layers take a kind

Level 7. `accepts(layer)` says whether a layer takes the kind's records. It's handed the layer as a [layer setting's
`accepts`](#keeping-settings-on-layers) is, frozen, `{ id, kind, name, settings }`, `settings` being this plugin's
layer settings on it, and answers the same way: `true` to take it, or the words of a refusal (plain text, one line, up
to 300 characters). A kind without `accepts` takes every layer.

- The Cell data tool's **Paint** puts nothing on a layer the kind refuses, and a toast gives the words. **Erase** and
  **Select** still work there, so records put there before can be cleared.
- When one of the plugin's settings changes on a layer (set, changed or removed), each of its kinds with records on that
  layer is asked again, with the layer as the change leaves it. A kind that refuses it loses its records there, in the
  same undo step as the setting: undo brings both back. A toast counts them, with the plugin's words: "3 Mark records
  removed: No marks on a right side".

It's called under the hang mark. A throw or any other answer is the plugin's failure, said in a toast and on its row
in Settings > Plugins: **Paint** puts nothing for the kind until the plugin's script changes, and a setting's change
removes nothing, so a plugin's mistake never takes records away.

### `draw`

`draw` is required, and is a function. While the Cell data tool is the tool, `draw(ctx, values, box, look)` is called
for each record of the kind chosen in its row on a cell in view, and again when the records, the art or the view
change. It isn't called for other kinds, or with another tool: the records aren't part of the art, so they show only
while you work on them, and never in an export.

- `ctx` is a canvas's 2D context, over the cells in view. Its units are CSS pixels; it's scaled for the screen.
- `values` is the record, frozen: its fields as [options](#options) give them (a color as `{ r, g, b }`, 0 to 255; a
  value that no longer fits as the field's default), and its other values as they're stored.
- `box` is the record's cell, `{ x, y, width, height }` in `ctx`'s units. What's drawn outside it is cut off.
- `look` is the cell as the view shows it, frozen: `{ char, fg, bg }`, its character as text and its two colors, each
  `{ r, g, b }`. A wide character's second column has `''` for its character: the first column carries it.

`draw` paints with `ctx` alone: it isn't handed `window` or `document`. The context is saved before each call and
restored after it, so a call can change its state freely. The first call of a visit runs as a brush's first call does,
so one that hangs the page turns the plugin off next time. A `draw` that throws stops the kind from drawing until the
plugin's script changes (a Reload or an update): a toast says "Mark couldn't draw its cell data: …" with why, and the
plugin's row in Settings > Plugins says so too. Its records are kept.

### `save`

`save` is the script's one function for what the plugin writes into a saved drawing. It is handed a frozen `drawing`,
and it relies on that alone. A script with `save` and neither `cellData` nor `layerSettings` (or only empty ones) is
refused at `save`: there's nothing for it to save.

**Save** calls `save(drawing)` when the plugin is on and the drawing holds records of its kinds, or any of its
settings on a layer ([Keeping settings on layers](#keeping-settings-on-layers)). `drawing` holds:

- `cols` and `rows`: the grid's size, in columns and lines.
- `frames`: how many frames it has, 1 for a still.
- `cells(i)`: a promise of frame `i`'s cells (from 0), frozen, row by row: `{ char, fg, bg }` each, its character as
  text and its two colors `{ r, g, b }`, as `draw`'s `look` gives them, so a wide character's second column has `''`
  for its character. A frame past the last has none (`[]`).
- `data`: the records, `{ [kind id]: { 'col,row': record } }`, for the kinds the script declares now, every layer's
  together: where two layers have a record on one cell, the higher layer's is there, as its art shows over the lower's.
  Each record is frozen, as `draw`'s `values` give it: its fields held to the declaration (a value that no longer fits
  is the field's default; a color is `{ r, g, b }`, 0 to 255), and its other values as stored. Every record is there,
  those past the grid's edge too (a grid made smaller keeps them), so compare with `cols` and `rows`.
- `layers` (level 7): the drawing's layers, bottom first, each `{ id, kind, name, settings, area, box, data }`. `kind`
  is `'base'` for the bottom, else `'cells'` or `'vector'`; `name` is the layer's name as LAYERS shows it; `settings`
  is this plugin's layer settings on it, as `accepts` is handed them ([Keeping settings on
  layers](#keeping-settings-on-layers)), `{}` for a plugin with none. `area` is `{ col, row, cols, rows }`, in cells,
  the bounds of what a cells layer has of its own (a character, paint at either half, a wide character's second
  column), and `null` when it has nothing; the base's is the whole grid, and a vector layer's is `null`. `box` is the
  layer's picture as drawn, `{ col, row, cols, rows }` in cells, its rows in lines, half lines allowed (a line is two
  pixel rows): for the base, where its picture is fitted (the whole grid for a blank canvas, past it after a crop); for
  a cells layer, the bounds of its paint, whole columns and half lines; for a vector layer, the bounds of what its
  shapes draw (strokes included, guides not), out to whole columns and half lines; `null` for a layer with none of
  these. Characters aren't in a `box`. `data` is that layer's records, as `data` has them, `{}` when it has
  none. Every layer is there, with records or not. A record in `data` is the same object as in its layer's.

The records, and a still's cells, are the drawing as the file holds it, as of the moment Save began: an edit made
while `save` runs is in neither, and the next Save has it. A movie's frames are built for `cells(i)` while `save` runs,
so an edit made meanwhile can show in a frame's cells though the file and `data` don't have it.

What it answers, or a promise of it, is the plugin's chunk in the file ([The .pho file](pho.md#plugins-chunks)): a
string is written as UTF-8, a `Uint8Array` as it is, and `null` or `undefined` writes nothing. It has 10 seconds to
answer. Anything else, a `save` that throws, or one that takes longer, writes no chunk: the file is saved without it, a
toast names the plugin ("Cell marks couldn't save its data: …") with why, and the plugin's row in Settings > Plugins
says so too. The first call of a visit runs as a brush's first call does, so one that hangs the page turns the plugin
off next time.

`save` is called only by Save. Autosave, Versions and exports don't call it, nor does a Save in a room (a toast says
so: [Not in a room](#not-in-a-room)), or with plugins off.

### How much a drawing keeps

Records have no limit of their own: a drawing keeps as many as you put on its cells, as large as they are. They're
kept with the drawing in the browser's autosave and in a saved file, not in the browser's smaller local storage. A
saved file opens only up to 256 MB unzipped, so a drawing past that saves but won't open from its file.

### Not in a room

Records never go into a room. While you host, your drawing keeps its records, and autosave and Save keep them, but
the room doesn't get them: no artist has them, and if you hand the room over, your drawing loses them. Going live with
records, or settings on layers, you're told so, and to save the drawing to a file to keep them. No plugin's script runs in a room, so the
Cell data tool isn't there either, and a Save while you host writes the records into the file but no plugin's own part:
a toast says "Saved without plugins' parts: plugins don't run in a room."

## Keeping settings on layers

Level 7. A plugin can keep a record on a layer, the base included: a kind of setting, declared in the script's
`layerSettings`, up to 8 of them. Each has an `id` and a `name` like any other part, the `fields` a record holds, and
optionally `accepts`:

```js
export default {
  layerSettings: [
    {
      id: 'resize',
      name: 'Resize',
      fields: [{ id: 'mode', kind: 'choice', name: 'Mode', choices: ['Grow', 'Scale'], default: 0 }],
      accepts(layer) { /* which layers take it */ },
    },
  ],
};
```

`fields` are read as a cell data kind's are ([Keeping data on cells](#keeping-data-on-cells)), with the same kinds,
limits and refusals, and from level 8 a few of their own ([Fields only a layer setting has](#fields-only-a-layer-setting-has)); a record is open in the same way: its fields and any other values that come back the same
from JSON. `accepts`, if it's there, is a function; anything else is refused at `accepts`. A script whose only list is
`layerSettings` is a good script, and it may have `save`.

Each kind the picked layer takes is a section of its own in the settings column, after Layer, titled with the kind's
name and the layer's, with the plugin's name beside them: its fields, showing their defaults while the layer has no
record (only those shown, with `when`). It starts folded and, folded, counts its shown fields off their defaults.
Each change there writes the whole record, the values a plugin added and those its fields don't name kept, and is one
undo step. A layer row's **⋯** menu in LAYERS, the base's included, names each kind that layer takes ("Resize…"):
chosen, it picks the layer and opens its section, its first field focused (on a phone, in the settings drawer).
Inside an art layer, where the settings column shows the art layer's vector layer, only that layer's row has them.
With no plugin's script running (in a room, or with plugins off) none is offered.

`accepts(layer)` says whether a layer takes the kind. It's handed the layer, frozen:

- `id`, the layer's id, and `kind`, `'base'`, `'cells'` or `'vector'`;
- `name`, as LAYERS shows it;
- `settings`, this plugin's settings on that layer by kind id, each as a cell data record is handed: its fields held to
  the kind (a field's default where the layer has no record), a color as `{ r, g, b }`, any other value as stored.

It answers `true` to take the layer, or the words of a refusal (plain text, one line, up to 300 characters), and a
layer it refuses has no section or menu item for the kind. A cell data kind's `accepts` is handed the same layer ([Which layers
take a kind](#which-layers-take-a-kind)), so a setting can decide which layers take a kind's records: a change that
makes a layer refuse them removes them, in the setting's undo step. A kind without `accepts` takes every layer. It's called under the hang
mark; a throw or any other answer is the plugin's failure, said in a toast and on its row in Settings > Plugins, and
the kind isn't offered anywhere until the plugin's script changes.

A layer holds one record of each kind at most. Each change to one is an undo step. They're kept as records on cells
are: with the drawing in the browser's autosave and in a saved file, not in local storage, read without the plugin, so
a drawing opened with the plugin off or missing keeps them, and never in a room. A layer's settings go with it:

- **Duplicate** copies them onto the copy; **Delete** takes them, and its undo brings them back. A layer added later
  in a deleted one's place starts with none.
- **Merge down** keeps the lower layer's and drops the merged layer's, in its undo step. A selection's merge that
  leaves the layer leaves them on it.
- **Blend into source image** and **Flatten** keep the base's alone.
- A crop or a change of the grid's size leaves them as they are.

### Fields only a layer setting has

Level 8. A layer setting's fields can say when they show, a number can have a value meaning none, and a field can be a
position. All three are a layer setting's alone: below level 8, and in any other list (a solver's options, a cell data
kind's fields) at any level, they're refused as a field or a kind Phosphor doesn't know is.

```js
fields: [
  { id: 'mode', kind: 'choice', name: 'Mode', choices: ['Grow', 'Scale'], default: 0 },
  { id: 'anchor', kind: 'position', name: 'Anchor', default: '0% 0%', when: { mode: 0 } },
  { id: 'max_width', kind: 'number', name: 'Max width', min: 1, max: 300, step: 1, default: 0, off: 0, when: { mode: 0 } },
],
```

- **`when`**, on any field: `{ <field id>: value }` or `{ <field id>: [value, …] }`. The field shows while every field
  it names holds the value given, or one of the list (1 to 8 values). Each name has to be another field of the same
  list, one with no `when` of its own, and each value one that field can hold: a choice's index, a checkbox's `true`
  or `false`, a number in its range or its `off`, a string for a text or a position, a color's `#rrggbb`. An empty
  object, an empty list or anything else is refused at the field. A field that's hidden keeps its value in the record,
  and `accepts`, `save`, `draw` and `layout` are handed every field, shown or not. A `when` compares values exactly, and a
  position field always writes both parts, so one naming a position field gives both (`'10 50%'`, not `'10'`).
- **`off`**, on a `number`: the value that means none, outside `min`..`max`. `default` may be `off` or in the range. A
  stored value is good when it's in the range or is `off`. It's drawn as a checkbox with the field's name, ticked while
  the value isn't `off`, with the number's box beside it while ticked: unticking it writes `off`, and ticking it writes
  `default` (or `min`, when `default` is `off`).
- **`position`**: `{ id, kind: 'position', name, default }`, a place in a box as a string: an x and a y apart by
  spaces, each a percentage or a plain number (`50%`, `-2.5`, `10`), as CSS's `object-position` has them but with no
  words like `left`. One part alone is the x, with the y `50%`. `default` has to read so; a stored value that doesn't is
  the default. It's drawn as a 3×3 grid of dots, each a corner, an edge's middle or the center, with an X and a Y box
  for any other place.

## Writing a solver

A solver is a way to choose each cell's character, added to the **Choose characters** list. It's a kind of **By shape**
([Characters](characters.md#how-the-converter-picks-characters)): Phosphor hands it each cell the way By shape sees it
(32 samples of the picture, 4 across and 8 down, with the palette, the style and the layer's set), and it gives back a
character and two colors. The example is Outlines, which draws `- | / \` along a picture's outlines and leaves the rest
to By shape. It's one of the official plugins in Phosphor's `plugins/` folder, as `plugins/outlines/` (and `tests/fixtures/plugins/outlines.zip`,
as GitHub's Download ZIP makes it). Install it from either to try it, and copy the folder to start your own.

Its manifest names the script:

```json
{
  "phosphor": 1,
  "id": "phosphor.outlines",
  "name": "Outlines",
  "version": "1.0.2",
  "author": "Phosphor",
  "script": "outlines.js"
}
```

### The solver

A solver is one entry of the script's `solvers`:

```js
export default {
  solvers: [{
    id: 'outlines',
    name: 'Outlines',
    styles: ['ansi', 'colorAscii', 'ascii'],
    reach: 1,
    chars: '-|/\\─│╱╲',
    options: [
      { id: 'threshold', kind: 'slider', name: 'Threshold', min: 0, max: 100, step: 1, default: 40 },
      { id: 'lines', kind: 'choice', name: 'Lines', choices: ['ASCII', 'Box drawing'], default: 0 },
      { id: 'elsewhere', kind: 'choice', name: 'Elsewhere', choices: ['By shape', 'Blank'], default: 0 },
      { id: 'clean_up', kind: 'checkbox', name: 'Clean up', default: true },
    ],
    solve,    // pass 1: one cell
    // refine, pass 2, optional: one cell again, after pass 1 (Outlines has none)
    shader: { helpers: '…', solve: '…' },   // optional: the same passes for the graphics card
  }],
};
```

| Field | What it is | Rules |
|---|---|---|
| `id` | The solver's own name in the plugin. | Required; one of its kind in the script. |
| `name` | What the **Choose characters** list shows. | Required; 40 characters at most. |
| `styles` | The art styles it works in. | Required; one or more of `ansi`, `colorAscii`, `ascii`. In another style the layer shows By shape instead. |
| `reach` | How many cells away it reads (see below). | Required; a whole number, 0 to 4 (0 for a solver that reads only its own cell). |
| `chars` | Characters of its own, added to the layer's set for it, so it can draw one the set doesn't hold. | Optional; 32 at most; no control characters, combining marks or two-column characters. |
| `options` | What the person can set, up to 12. | Optional; below. |
| `solve`, `refine` | The passes. | `solve` is required. |
| `shader` | The passes for the graphics card, and `helpers` for both ([The shader](#the-shader)). | Optional; each string 64 KB at most. |

**Options** ([Options](#options)) show under the Layer section when the solver is chosen, and are kept for each
layer and saved with the drawing. A new drawing (a picture or a blank canvas) keeps them as it keeps the choice of
solver; a project opened brings its own.

### The two passes

Both are called as plain functions, so `this` is undefined: keep what they share in module-level helpers, as Outlines
does. `solve(cell, look)` is pass 1, for each cell of the drawing. `refine(cell, look)` is pass 2, run after pass 1 has
chosen for every cell, and it can read what pass 1 chose around it.

`cell` is the cell being worked on:

- `cell.col` and `cell.line`: where it is.
- `cell.sample(dx, dy, i)`: sample `i` (0 to 31) of the cell `dx` across and `dy` down from it, as `[r, g, b]`, 0 to 255.
  The array is one that every call overwrites, so copy what you keep. A cell past the border gives the edge cell's
  samples, and an offset past `reach` throws. With Floyd–Steinberg dither, only the cell's own samples carry its
  error; its neighbors' have Ordered (Bayer)'s nudge or none.
- In pass 2, `cell.char(dx, dy)`: the character pass 1 chose for the cell `dx`, `dy` away, or `null` past the border.

`look` is what the layer is set to:

- `look.glyphs`: the characters it may use, each `{ char, mask, own }`: its 32 numbers of ink (0 to 1), and `own`
  true for the solver's own `chars`. The layer's set comes first, then the solver's own.
- `look.palette` (`null` when any color will do), `look.style` (`'ansi'`, `'colorAscii'` or `'ascii'`), `look.options`
  (by id), `look.light` and `look.solids` (Pattern light and Solids, each 0 to 1).
- `look.mix(bg, fg, ink)` blends one color channel as By shape does: the background first, since it goes from the
  background (no ink) to the foreground (all ink), as GLSL's `mix` goes from its first to its second. `look.nearest(color)`
  gives the palette's nearest color, and `look.gray(color)` a color's brightness, 0 to 255.
- `look.byShape()` gives the cell as By shape would pick it from the layer's set alone, so a solver can do its own
  thing in some cells and leave the rest to By shape. It answers in one object that its next call overwrites, as
  `cell.sample` does: return it as it is, or copy what you keep.

`cell` and `look` are Phosphor's own objects, handed to every call of a pass: `cell` is the same object for each cell
in turn, its `col` and `line` changed, so keep the numbers, not the object.

A pass returns `{ char, fg, bg }`. A color is a palette index, or `{ r, g, b }` or `[r, g, b]` as the helpers take, 0
to 255, and gets the palette's nearest color when there is one. A channel under 0 or over 255 is held to the range, as
a brush's is. Anything else is black, so a mistake shows: a channel that isn't a finite number (`NaN`, `Infinity`, a
string) or an index the palette doesn't have. The result is held to the layer's set and the style: a character the layer's set and your
`chars` don't hold is the first character of the set (a fault: where your JavaScript draws, the plugin's row in
Settings > Plugins says the solver returned a character it doesn't draw with), Color ASCII's background is black and
Monochrome ASCII is white on black. `refine` may return `null` to keep pass 1's cell. A pass that throws stands the layer in with By shape, and the row says why.

Here is the heart of Outlines, which has a pass 1 alone: the samples of a cell and its eight neighbors give each sample's
gradient, the strongest across each edge are its edge samples, and a cell holding enough of them takes the line that
runs as the edge does (read from the picture blurred to a cell's size, so a staircase of pixels reads as its slope),
where it's the strongest of it and the cells either side:

```js
function solve(cell, look) {
  readWindow(cell, look);        // 9 cells x 32 samples by cell.sample, and each sample's gradient
  const k = lineOf(look);        // which line (0 -, 1 |, 2 /, 3 \), or -1 for none, by look.options.threshold
  return k < 0 ? elsewhere(look) : lineCell(look, k);
}
```

### Reach and what it costs

`reach` is how far a solver reads, and both passes use it. A solver that reads only its own cell has reach 0. When part of
the drawing changes (a brush stroke, say), Phosphor works out again the changed area grown by `reach` cells for pass 1, and by
twice that for pass 2, so a larger reach costs more every time anything changes under it. Choose the smallest that does the job.

Reach covers the picture and the layers drawn with it as one block: the base, the vector layers directly above it and the
next cells layer, while they share the base's character settings (the lower group, in [Cells and paint](model.md)). A
vector layer above that block is read the same way: its shapes over what's under them, the cells around each within
reach, and pass 2, so a change to one of its shapes works out again the cells within reach of it too. Paint is read the
same way, over the picture or on a layer above, so a stroke works out again the cells within reach of it (rule R12 there).

While a stroke is open on Floyd–Steinberg dither, the cells within reach of it lose their dither until the stroke ends,
as By shape's edited cells do, over a wider area.

### The shader

A solver may also give each pass as a shader, so the graphics card does a large drawing's cells. Each string is the body
of a GLSL ES 3.00 function (`void solve()`, `void refine()`) that Phosphor puts after a prelude of its own:

- `cell`: this cell's column and line, an `ivec2` (`cell.x` is `cell.col`, `cell.y` is `cell.line`).
- `sampleAt(ivec2 d, int i)`: the sample, as `cell.sample` gives it, as a `vec3` of 0 to 255.
- `glyphCount`, `glyphMask(int g, int i)` (a character's ink at sample `i`), `paletteCount` and `paletteColor(int i)`: the
  set and the palette, as `look` has them.
- `ownGlyph[k]`: the index of the solver's k-th own character in the set (only where the solver has `chars`). A glyph is
  named by its index, so use this where the JavaScript uses a character.
- `uLight` and `uSolids` (Pattern light and Solids, the numbers `look.light` and `look.solids` give), `uStyle` (the
  style: 0 for `ansi`, 1 for `colorAscii`, 2 for `ascii`), and `opt_<id>` for each option: a `float` for a slider, a
  `bool` for a checkbox, an `int` for a choice and a `vec3` for a color, 0 to 255 a channel as every color in a solver's
  shader is.
- `snap(vec3 v, out vec3 c)` (rounds `v` to bytes into `c` and returns the palette's nearest index, or -1 with no
  palette), `mixed(bg, fg, lb, lf, ink)` (By shape's blend, the background first as `look.mix` has it, `lb` and `lf` the
  linear light of the colors), `gray(vec3 c)` (a color's brightness, 0 to 255, as `look.gray`), and `toLinear` and
  `toSrgb`: the helpers By shape uses.
- `byShape()`: By shape's pick for the cell, put as the result.
- `charAt(ivec2 d)` (pass 2): pass 1's glyph index for the cell `d` away, or -1 past the border.
- `put(vec3 fg, vec3 bg, int glyph)`: the result, the foreground first, as a pass's `{ char, fg, bg }` names them
  (`mixed` is the one that takes the background first). Glyph 255 means a solid cell. Each color is held as the
  JavaScript's is: a channel to 0 to 255, and a color with a channel that isn't finite to black.

A pass is one function's body, so it can't declare a function or a constant outside itself. `helpers` is where those go:
GLSL that Phosphor puts after the prelude and before the pass's function, in both passes' shaders, so it can use what's
listed above and both passes can call it. Outlines keeps its functions there, each named for the JavaScript
function it mirrors. A helper both passes reach can't call `charAt`, which only pass 2 has. In the
compiler's log a line of the helpers is counted from their first line as source 1 (`1:3` is their third line), and a
line of a pass from its own first line as source 0 (`0:3`). Write each pass as a body, never closing its function early
to declare things after it: `helpers` is the place for them, and a pass that leaves its function may stop building in a
later Phosphor.

Those names are the whole of what a shader may use from Phosphor, and they keep their meaning. Your pass sits in one
shader with Phosphor's own code, so it can see more than is listed: everything else there is Phosphor's own, begins
`ph_`, and changes without notice. Don't use a name that begins `ph_`, and don't declare one. A name of your own can
be anything else, a listed name included (a variable called `gray` hides the helper in your pass, no more).

The JavaScript is the reference, and the shader has to agree with it. The first time a shader would be used for a set of
characters in a visit, Phosphor runs both on a test picture of 8 x 8 cells and compares them, with the layer's
characters, palette and options. A quarter of the picture holds stripes with hard edges at each of 0°, 90°, 45° and 135°
(in that order, left to right and top to bottom), light over a colored gradient, so the cells a solver draws its own way
are checked even when the drawing's are plain. If more than 1 in 16 differ (a few near-ties in 32-bit floats are
expected), the shader is off for the visit and the plugin's row says why. A shader that doesn't compile shows the
compiler's log, and one that stops the graphics card is switched off. The check runs again when the set changes, not
when an option, the palette or the style does. A shader is used only where By shape's is: no Floyd–Steinberg, at most
255 characters and 256 colors. Everywhere else, and on upper layers, the JavaScript runs, so write both to agree.
Outlines writes its tables once and builds the shader from them for that reason.

### Limits, and a drawing without the plugin

A solver is chosen from the **Choose characters** list, under the built-ins and only where it does the drawing's
style. It isn't used in rooms. A drawing that uses a solver whose plugin isn't there keeps the choice and its options,
and shows By shape until the plugin is back; see [Characters](characters.md#plugin-solvers). It also keeps the
solver's name and the plugin's, as they were when a layer chose the solver, so its note can say which plugin to install
("Outlines isn't installed."): a new name in a later version shows once a layer chooses the solver again.

## Writing a brush

A brush is a tool that lays paint, in ANSI. Brushes show in the toolbar after the built-in tools, past a
divider, one button each, in the order in Settings > Plugins and then each script's (on a narrow screen, what doesn't fit
goes into ⋯, as the built-in tools do). A brush's tooltip is its name and its plugin's, "Smear (Smear)", with its key.
Chosen, its options show in the options row: a slider, a checkbox, a choice as a menu and a color as a swatch. The
example is Smear (`plugins/smear/`), which smudges the colors under it along the way it moves:

```js
export default {
  brushes: [{
    id: 'smear',
    name: 'Smear',
    icon: '<svg viewBox="0 0 16 16">…</svg>',
    key: 'J',
    size: 'size',
    options: [
      { id: 'size', kind: 'slider', name: 'Size', min: 1, max: 20, step: 1, default: 6 },
      { id: 'strength', kind: 'slider', name: 'Strength', min: 0, max: 100, step: 1, default: 60 },
      { id: 'reads', kind: 'choice', name: 'Reads', choices: ['All layers', 'This layer'], default: 0 },
    ],
    begin,   // optional: the press, before its first move
    move,    // the pointer from one place to the next
    // end,  // optional: the release (Smear has none)
  }],
};
```

| Field | What it is | Rules |
|---|---|---|
| `id`, `name` | Its own name in the plugin, and the name its tooltip and the Shortcuts dialog show. | Required ([Writing a script](#writing-a-script)). |
| `icon` | Its button's icon. | Required ([Icons](#icons)). |
| `key` | The key that picks it ([Keys](#keys)). | Optional; a letter, or Shift and a letter: `'J'`, `'shift+j'`. |
| `size` | The `id` of the slider that is its size: it gets the Brush's circle under the pointer, and `]` and `[` step it. | Optional; one of its own sliders. |
| `options` | What the person can set. | Up to 12 ([Options](#options)). |
| `begin`, `move`, `end` | The calls a stroke makes. | `move` is required. |

Around the brush's own work, Phosphor does what it does for the Brush: Shift-click draws a straight line from where the
last stroke ended, Alt picks a color, a selection limits where it paints, a hidden layer refuses it, the base in an
animation says once that it's on every frame, and a stroke is one undo step.

### A stroke

A position is `{ x, y }` in grid pixels, fractional as the pointer gives it. A press calls `begin(at, paint)`, then
`move(from, to, paint)` for the press itself (`from` and `to` the same place, or with Shift, `from` where the last
stroke ended), then `move` for each move of the pointer, and `end(paint)` at the release. They're called as plain
functions, so `this` is undefined. `paint` is made once a stroke, and is the same object in each call:

- `paint.cols`, `paint.rows`: the grid's size in grid pixels.
- `paint.options`: the brush's values, by id.
- `paint.fg`, `paint.bg`: the foreground and background colors, as `{ r, g, b }`.
- `paint.shown(x, y)`: the color of a grid pixel as it shows, up to and including the picked layer, as `{ r, g, b }`, or
  `null` off the grid. That's paint and cells both: a block of colored spaces typed on the layer, or on one under it, is
  its color, and a letter is its ink over its background as its shape covers that half of the cell.
- `paint.own(x, y)`: the picked layer's own paint there, as `{ r, g, b, a }` (`a` from 0 to 1), or `null` where it has
  none. With the base picked it's what `shown` gives, at `a` 1, since every pixel of the base is opaque.
- `paint.put(x, y, color, alpha)`: paints a grid pixel with `color` (`{ r, g, b }` or `[r, g, b]`, 0 to 255) at `alpha`
  (0 to 1) over what the picked layer had there when the stroke began. A channel under 0 or over 255 is held to the
  range, as a solver's is; a write with a channel that isn't a finite number is ignored.
- `paint.set(x, y, color, alpha)`: makes the picked layer's paint at a grid pixel exactly `color` at `alpha`, whatever
  was there; at 0 it clears the pixel, and needs no color. It's how a brush thins or removes paint, which a put can't.
  On the base, where every pixel is opaque, it's a put.
- `paint.dab(from, to, size, hardness)`: the grid pixels a round brush of that size and hardness (0 to 1) covers moving
  from `from` to `to`, as `[{ x, y, alpha }]`, laid as the Brush lays them, so a brush needn't work out its own
  footprint. The size is held to the Brush's largest, 20, and a hardness that isn't given is 1. A pixel can come more
  than once along a long move.

What a stroke reads is the drawing as it was when the stroke began: `shown` and `own` never give back the stroke's own
paint. They take a fractional position to the pixel it's in, and give a copy each time, so changing it changes nothing.
A put or a set needs whole numbers on the grid, inside the selection when there is one; any other is ignored, as is one
whose color or alpha isn't a number. Colors are rounded and held to 0 to 255, and alpha to 0 to 1. A later write to a
pixel in the same stroke replaces the earlier one, whichever of the two it is: puts don't build up, so a brush that
wants them to keeps its own account, as Smear keeps what each pixel it has changed is now, to drag a color further than
one pixel. A write that leaves a pixel as it was changes nothing. The writes of one call are laid together when it
returns.

A brush reads and lays paint, never characters. On a drawing layer it's the layer's paint; on the base, the base's own
pixels, opaque (the color at its alpha over what shows there). In ANSI, the cells show it as the Brush's paint shows with
**Draw with: Colors only** (rule R5 in [Cells and paint](model.md)). A letter typed on the layer isn't paint: `own`
reads the paint over it (`null` when there's none), a write lays paint over it, and the letter stays, tinted by that
paint as the Brush's tints it: its background from the paint on the cell's top pixel, its ink from the bottom one, so a
brush that paints whole cells (as `dab` covers them) gets what it would over paint. A blank cell of the layer's own in
a color is paint: `own` reads its color, and a write makes paint of it.

A brush that throws stops its stroke: what the stroke laid is taken back, a toast says "Smear failed: …" with its
error's message, and the plugin's row in Settings > Plugins says so until you Reload the plugin or the page.

### Mirror mode

With [mirror mode](rulers.md#mirror-mode) on, what a brush lays is copied to the other side of each axis, its result as drawn, as
Blur's is (the copy isn't worked out again from what's there). There's nothing for its author to do, and a brush
needn't know the mode is on.

### Keys

A brush may ask for one key: a letter, or Shift and a letter (`'J'` or `'shift+j'`, in either case). If a built-in tool
has that key, or a brush earlier in the order in Settings > Plugins asked for it, they keep it and this brush has no key:
it's picked from the toolbar. The editor's own keys are never given: X (which swaps the colors; Shift+X is free), L
and N with or without Shift (which play and add a frame with Animate on), and D with or without Shift (which step
Draw with). A brush installed before the editor took a key it asks for loses that key too. Smear asks for J, as M is Select's. The
Shortcuts dialog lists the brushes that have keys
under **Plugin tools**. Shapes and filters have no keys.

## Writing a shape

A shape is one more kind in the Shape tool's row on VECTOR, after Rectangle, Ellipse and Polygon: its icon, titled with
its name and its plugin's ("Superformula (Superformula)"). Chosen, its options follow the row, as Polygon's Sides does.
A drag draws it live in the next shape's style: Shift makes its box square, and Snap to snaps the box's corners. Let go
and it's a path, one undo step, which Vector select and the Node tool change like any other, and which draws without
the plugin (in a room, or where it isn't installed). It keeps its options' values, so while it's selected and
its kind is the one chosen they show, and a change draws it again, until its points are edited by hand; with nothing
of its kind selected, the options shape the next drag. The example
is Superformula (`plugins/superformula/`), Johan Gielis's superformula, a soft five-pointed star at its defaults:

```js
export default {
  shapes: [{
    id: 'superformula',
    name: 'Superformula',
    icon: '<svg viewBox="0 0 16 16">…</svg>',
    options: [
      { id: 'points', kind: 'slider', name: 'Points', min: 1, max: 20, step: 1, default: 5 },
      { id: 'pinch', kind: 'slider', name: 'Pinch', min: 0.1, max: 1, step: 0.1, default: 0.3 },
      { id: 'round', kind: 'slider', name: 'Round', min: 0.1, max: 4, step: 0.1, default: 1.7 },
    ],
    outline,   // the shape in a box of its own, 0 to 1 across and down
  }],
};
```

`id`, `name`, `icon` and `options` are as a brush's; `outline` is required.

`outline(options)` is called once for each drag, at its first move, with the shape's values by id, and again whenever
an option changes on a drawn shape that's selected (a slider's drag calls it at every step), so it should give the same
outlines for the same values. The shape keeps its values and the box it was drawn in, so it's drawn again in that box
until its points are edited by hand ([Shape](vector.md#shape-u)). It gives back the shape in a box of its own, 0 to 1
across and 0 to 1 down, which Phosphor stretches over the box you drag (so a shape that fills its box fills the drag, as
the built-in shapes do). A shape that should stay where it is as its values change is best placed about the box's
middle, as Superformula is, not fitted to its own bounds, which move with the values. That's a list of 1 to 200
outlines, each
`{ closed, points }`: `closed` true or false (a boolean, not just truthy), with at least 2 points, and 500 points in
all:

```js
function outline({ points, pinch, round }) {
  return [{ closed: true, points: [[1, 0.5], [0.62, 0.38], /* … */] }];
}
```

A point is `[x, y]`, a corner, or `[x, y, inX, inY, outX, outY]`, a point with handles. As in Phosphor's own paths, the
handles are relative to their point: `inX, inY` is the way from the point to the handle before it, `outX, outY` to the
one after, and they're stretched with the box. Two or more outlines are one path. Numbers that aren't finite, too many
outlines or points, a `closed` that isn't a boolean, or anything that isn't this shape draw nothing for that drag: a
toast says "Superformula couldn't draw: …" with why, and the plugin's row says so. An `outline` that throws does the
same. When an option changes on a drawn shape, a failure leaves the shape as it was, and a slider's drag says so once.

## Writing a filter

A filter is an effect on the picture, written for the graphics card. Filters show in the settings column after **Image
filters**, and only where Image filters show, with the base picked and a picture
([The Left Column](layers.md#the-left-column)): a group each, with its name, a PLUGIN chip, its own fold and Reset, and
its options, drawn as the Image filters' are. Folded, a group says how many of its options are on. The example is Aberration
(`plugins/aberration/`), which splits the picture's colors sideways, as a cheap lens does:

```js
const PASS = `
  vec3 C = pixel(vec2(0.0));
  vec3 L = pixel(vec2(-opt_distance, 0.0));
  vec3 R = pixel(vec2(opt_distance, 0.0));
  vec3 scale = 1.0 / max(vec3(1.0), opt_left_color + opt_right_color);
  return C + opt_left_color * scale * (L - C) + opt_right_color * scale * (R - C);`;

export default {
  filters: [{
    id: 'aberration',
    name: 'Aberration',
    options: [
      { id: 'distance', kind: 'slider', name: 'Distance', min: 0, max: 10, step: 1, default: 0 },
      { id: 'left_color', kind: 'color', name: 'Left color', default: '#ff0000' },
      { id: 'right_color', kind: 'color', name: 'Right color', default: '#00ffff' },
    ],
    passes: [PASS],
  }],
};
```

`id`, `name` and `options` are as a brush's, but a filter needs at least one option: it runs only while one is off its
default ([When a filter runs](#when-a-filter-runs)), so with none it never would, and it's refused ("The plugin's script
has a problem at “filters[0].options”."). `passes` is required: 1 to 4 strings, each 64 KB at most. `helpers` is
optional: one string of 64 KB at most, GLSL put before each pass's function ([The passes](#the-passes)).

### When a filter runs

A filter runs only while one of its options is off its default, so installing one changes no drawing, and its Reset
puts it back. Make each option's default the setting that changes nothing, as Aberration's Distance 0 is. Its values are
part of the drawing: each change is an undo step, as a slider's is, and they go wherever the drawing's settings go
(autosave, Versions and the file). Image filters' Reset leaves them; Reset all sliders (the command list) clears them.

Filters work on the picture after Blur, Simplify and Edges, one after another in the order their groups show, and then come the color sliders, Sharpen and the palette. That order
is by id: the plugin's `id`, then the filter's, as plain text (`ann.fx`'s filters before `zed.fx`'s, and `blur` before
`zoom`). It isn't the plugins' names or the order a script lists its filters in, so a drawing with two filters on
looks the same after a plugin is renamed. Sharpen works on
the filtered picture, each pixel against its filtered neighbors. With Simplify or Edges on as well, that can look a
little different from Sharpen with no plugin filter running, which compares a pixel after those effects with its
neighbors from before them. A filter runs wherever the picture's effects do: the canvas, exports, Bake. It changes the
picture only: not paint, typed cells or a layer's characters. A pass that changes nothing (`return pixel(vec2(0.0));`)
leaves the picture as it was, up to rounding; with no filter running, the picture is made exactly as it is without
plugins.

### The passes

Each pass is the body of a GLSL ES 3.00 function that returns the pixel's new color as a `vec3` (0 to 1 a channel,
clamped after). It's the language a solver's shader is written in ([The shader](#the-shader)), so there are whole
numbers to work with and a loop may run as far as an option says, as a blur's does to its radius. GLSL ES 3.00 keeps
some everyday words for itself: a variable named `sample`, `filter`, `input`, `output`, `common` or `active` doesn't
build, in a filter's pass or a solver's. Phosphor puts it after a prelude of its own:

- `pixel(vec2 d)`: the color of the pixel `d` pixels away from this one (the edge's past the border), as the pass before
  left it, as a `vec3` of 0 to 1. `d` counts the pixels the effects work in, `uResolution`'s, which needn't be the
  picture file's own. The first pass reads the picture after Blur, Simplify and Edges.
- `uv`: this pixel's place in the picture, 0 to 1 each way, and `uResolution`: the picture's size in pixels, as the
  effects work on it.
- `luma(vec3 c)`: a color's brightness, with the weights Edges uses.
- `opt_<id>` for each option: a `float` for a slider, a `bool` for a checkbox, an `int` for a choice, and a `vec3` (0 to
  1) for a color.

`helpers` holds the functions and constants your passes share, which a pass, being one function's body, can't declare:
Phosphor puts it after the prelude and before the function, in each of the filter's passes, as a solver's shader's
`helpers` are ([The shader](#the-shader)).

Passes run in order, each reading what the one before left. There's no JavaScript twin: the picture is made only on the
graphics card. As in a solver's shader, the names above are the whole of what a pass may use from Phosphor; anything
else it can see begins `ph_` and isn't for it ([The shader](#the-shader)).

A pass that doesn't build is skipped, with the rest of its filter, and the group and the plugin's row show the
compiler's log ("Aberration's filter didn't build: …"), its line numbers counted from your pass's first line as source 0
(`0:3`), and the helpers' from theirs as source 1 (`1:3`). A browser
with no WebGL 2 builds no filter, and says so the same way; the picture's own effects work there as before. A filter that loses the graphics card is off until you reload
("Aberration's filter lost the graphics card, and is off until you reload.").

### A drawing without the filter

A drawing whose filter isn't there keeps its values, shows the picture without it, and shows its group dimmed, saying
why. The name is the one saved with the values:

- "Aberration isn't installed. The picture shows without it." The plugin was removed, or this browser never had it.
- "Aberration is off. The picture shows without it." The plugin is switched off, or Phosphor was started with
  `plugins=off`.

Reset clears the values. The Export dialog names each filter that's set but left out (not there, off or failed):
"Left out: the plugin filter Aberration." **Bake** bakes in, and clears, only the filters that are running, and keeps
the values of one that isn't there, is off or failed; with nothing else to bake, a drawing whose only set filter isn't
running has nothing to bake. **Flatten** clears every filter's values, and undo brings them back.

## Writing a format

A format is a kind of file Phosphor opens, exports, or both. The file is text with codes in it, as an `.ans` is: the
bytes of the art, and here and there a byte that starts a code. Phosphor does the reading and the writing. It decodes the
text, follows the escape codes, wraps the lines, keeps the size limits and writes the cells; your format says which bytes
start a code and what each does, and how colors and line ends are written. Reading a file that is a grid of cells with
its own font or palette is for a later level; a format can write any file, from level 6, by [writing the whole
file](#writing-the-whole-file) itself. A format's files open to ordinary cells, so nothing of a format is kept in a
drawing.

In the desktop app a format's extensions open with File > Open, Open Recent and a drop, but a double-click in the
file manager stays Phosphor's own.

The example is Synchronet Ctrl-A, the official Synchronet plugin's (`plugins/synchronet/`): Phosphor doesn't open Ctrl-A
files itself, and this plugin is how it does, written with nothing but what this page describes. Install it from the
Marketplace to try it, and copy the folder to start your own. In a Ctrl-A file byte 1 starts a code, and the character
after it says what it does: `^AH` is bright, `^AR` is red, `^A/` is a new line:

```js
export default {
  formats: [{
    id: 'ctrl-a',
    name: { en: 'Synchronet Ctrl-A', fr: 'Synchronet Ctrl-A' },
    extensions: ['msg', 'asc'],
    claims,                          // (file) => true, false or words
    read: {
      text: 'cp437',
      width: 80,
      starts: [1],                   // byte 1 starts a code
      begin,                         // optional: before the first byte
      code,                          // a code, and the last character it took
      end,                           // optional: where reading stopped
    },
    write: {
      colors: 'cga',                 // the 16 colors
      text: 'cp437',
      blink: true,
      sauce: 'ascii',
      chars: { '☺': [1, 0x41] },     // a ☺ is written as ^AA, since a byte 1 starts a code
      cannot: '♀',                   // a board clears the screen on 12
      start: (out) => out.bytes(1, 0x4e),
      color: (out, codes, info) => { /* … */ },
      lineEnd: (out, info) => { /* … */ },
      end: (out, info) => { /* … */ },
    },
  }],
};
```

| Field | What it is | Rules |
|---|---|---|
| `id`, `name` | Its own name in the plugin, and the name the Export dialog shows. | Required ([Writing a script](#writing-a-script)). |
| `extensions` | The files it's for: `msg`, `asc`. | 1 to 8, each 1 to 10 lowercase letters and digits, none twice. The first is the one an export uses unless the person picks another. A format that [writes the whole file](#writing-the-whole-file) and doesn't read may have none. |
| `claims` | Says whether a file is its own. | A function. Required when an extension is one Phosphor already opens as text art: `ans`, `utf8ans`, `asc`, `txt`, `nfo` and `diz`. |
| `read` | How its files open. | Optional, but a format has a `read`, a `write` or both. |
| `write` | How it exports. | Optional. |

`pho`, `phosphor`, `png`, `jpg`, `jpeg`, `gif`, `webp`, `bmp`, `avif`, `svg`, `xb` and `bin` are Phosphor's own, and a
format that names one is refused at `extensions`.

A plugin whose formats read lists what they open in its manifest's `opens`: every extension of every format with a
`read`, and nothing else. Synchronet's says `"opens": ["msg", "asc"]`. A format that only writes adds nothing to it.
Installing checks it against the script, and a plugin whose `opens` doesn't match isn't installed: "Synchronet opens .msg
files but doesn't list it in its manifest's opens."

### When someone opens your file first

`opens` is how Phosphor knows, without running anything, that your plugin reads a kind of file. When someone opens a file
Phosphor can't read, Phosphor looks for a plugin that opens its extension, in this order, and asks before anything of
a script runs (with `plugins=off` it asks nothing and fetches nothing, and the file can't be opened):

1. A plugin you have installed that is off: **Turn on and open**. One Phosphor turned off this visit because it stopped
   the page responding is never offered; the message says so, and that Plugins can turn it back on.
2. The Marketplace's plugins whose `opens` names the extension, Phosphor's own (Official) when any of them does, else
   the others, the question saying a plugin that isn't Phosphor's own isn't. One you have an older copy of from the
   Marketplace is **Update and open**, which also turns it on; when an update and a new install both fit, the update
   is the one offered. A plugin installed from a file or a folder is never replaced.
3. Otherwise the file can't be opened, adding that the Marketplace couldn't be reached when that's why.

The question shows the plugin's description, where it's from, what it adds and the script warning, the same words as the
install question of Settings > Plugins. **Install and open**, **Update and open** and **Turn on and open** do it, then open
the file as if the plugin had been there; **Not now** and Escape do nothing more. If you choose another file while an
install is running, the newer file is the one handled and the first is not opened. The extensions the official plugins
open (read from their manifests when Phosphor is built) are also offered by File > Open, the desktop app's Open With and
the installed web app's file handlers before the plugin is installed.

### Claiming a file

When someone opens a file, the formats that list its extension are asked, in the order in Settings > Plugins and then each
script's. For an extension Phosphor opens itself, a format has to have `claims`, and the first whose `claims` says yes
reads the file; if none does, Phosphor reads it as it always did. For any other extension, the first format without
`claims`, or whose `claims` says yes, reads it. While its plugin is on, a format that reads adds its extensions to the
files Phosphor opens, and the open picker offers them; off, removed or with `plugins=off`, they're gone again. A file
opened as Phosphor starts waits for the plugins to load, 3 seconds at most, so their formats can be asked; a script
still loading after that misses it. A picture, a project, an SVG, an XBin and a BinaryText never wait.

`claims(file)` gets `{ bytes, name, extension, language }`: `bytes` is a copy of the file's, `extension` is in lower case, and
`language` is the language Phosphor is shown in. It answers:

- `true`: this format reads the file.
- `false`: it isn't this format's, and the next is asked.
- words (a string): the file is this format's, and it can't be opened. The words are shown in a toast, as Phosphor's
  own are for a file it can't open, and aren't a failure: nothing goes on the plugin's row. Ctrl-A's `claims` does
  this for a `.msg` that's an Outlook message ("mail.msg is a mail message, not a Synchronet file.").

A `claims` that throws, or answers with something else, is a failure ([When a format fails](#when-a-format-fails)).

### Reading

`read` has:

| Field | What it is | Rules |
|---|---|---|
| `text` | How the bytes are text. | `'cp437'`, `'utf8'` or `'either'` (Phosphor's own rule, as for a plain `.asc`: UTF-8 when the file has a UTF-8 sequence in it, else CP437). Required. |
| `width` | The width of a line when the file's SAUCE record doesn't say. | 1 to 300, or 0 for the widest line. Required. |
| `starts` | The bytes that start a code. | 1 to 16 whole numbers, 0 to 255, and 0 to 127 unless `text` is `'cp437'`. Required. |
| `begin(file)` | Called once, before the first byte. | Optional. |
| `code(file, at)` | Called at each byte in `starts`. | Required. |
| `end(file, at)` | Called once, where reading stopped. | Optional. |

Each call is a plain function, so `this` is undefined. `begin`, `code` and `end` get the same `file` for one file:

- `file.bytes`: a copy of the file's bytes, up to any SAUCE record.
- `file.chars`: its characters, one string each. In a CP437 file they're glyphs one for one with the bytes, so
  `file.bytes[at]` is the byte of `file.chars[at]`. In a UTF-8 file they're its characters. `at` is an index into this.
- `file.name`, and `file.sauce`: the record's fields, or `null`.
- `file.language`: the language Phosphor is shown in.
- `file.own`: an empty object that is yours, to keep what this file needs (Ctrl-A keeps its color stack and its counts).
- `file.terminal`: the terminal, below.

`starts` are compared with bytes whenever the file was read as CP437: always under `'cp437'`, and under `'either'` when
the file has no UTF-8 sequence in it, plain ASCII included. A file read as UTF-8 compares them with characters, each one
a character on its own: a CR in a CR LF is one with the LF, so `starts: [13]` never matches it there.

Phosphor reads everything else as it reads any art file: escape codes, tabs, backspace, carriage returns and line feeds,
and Ctrl-Z, which still ends the art. A byte of `starts` goes to `code` instead, and what it says it took isn't put on the grid unless
`code` puts it with `put`.

`code(file, at)` is called with `at`, the index of the byte that started the code. It does what the code means, through
`file.terminal`, and answers the index of the last character the code took: `at` itself for a code of one character,
more for a code that takes the character after it. Answer -1 where the art ends here (Ctrl-A's `^AZ`). Anything else
is a failure.

`end(file, at)` gets `at`, where reading stopped, and answers an object or nothing:

- `iceColors`: `true` or `false`, which overrides Phosphor's own rule for iCE colors (the SAUCE record's flag, else
  whether blink was seen). Left out, the rule stands. Ctrl-A answers `true` when it saw `E`.
- `note`: words shown once when the file opens, built by you in `file.language`: plain text, 300 characters at most.
  Ctrl-A's says what it left out, "Left out 16 delays…". `Intl.PluralRules` and `Intl.ListFormat` do plurals and lists.

### The terminal

`file.terminal` is the one Phosphor reads its own `.ans` files with, so a format's cursor, wrapping, colors and limits
are exactly as a built-in one's. It is only for a reader's calls, and a call made after `code` has returned does nothing
useful.

- Where it is: `col`, `row`, `width` (0 where lines don't wrap) and `wrapping`: the last column was just written, and the
  next character goes on a new line. Ctrl-A's `^A/` needs that to know whether it starts one.
- `put(char)`: one character at the cursor, wrapping as the width says. It takes exactly one character and no control
  code. In a file read as CP437, where every character is one column, a wider one (中, an emoji) is refused too.
- `sgr(...numbers)`: colors and attributes as the numbers of an ANSI escape code, read exactly as `ESC[…m` is: 0, 1, 5,
  7, 22, 25, 27, 30 to 37, 39, 40 to 47, 49, 90 to 97 and 100 to 107, and 38 or 48 with `5;n` or `2;r;g;b`.
- `colors()` gives the current colors as a frozen snapshot, `{ bold, blink, inverse, fg, bg }`: `bold`, `blink` and
  `inverse` true or false, and `fg` and `bg` the basic color's number, 0 to 7, when it was set by 30 to 37 or 40 to 47,
  39 or 49, or 0 (the number that bold and blink brighten), else `null` (set by 90 to 97 or 100 to 107, 38 or 48).
  `setColors(snapshot)` puts back exactly the colors `colors()` saw, whatever they were, and takes only a snapshot it
  gave. That's Ctrl-A's `+` and `-`, with the stack in `file.own`; its `-` and `_` turn colors off only when blink or a
  background other than 0 is on (or, for `-`, bold).
- The cursor: `right(n)` (as `ESC[nC` is, which takes a pending wrap first), `left(n)`, `up(n)`, `down(n)`, `to(col, row)`,
  `home()`, `newline()` and `carriageReturn()`.
- Clears: `clearScreen()` (as `ESC[2J`), `clearLine(mode)` (as `ESC[K`, `1K` and `2K`) and `clearBelow()`.

The size limits are checked at every `put` and every clear, as always, and the reading stops at the first one a file
passes.

### Writing

`write` has:

| Field | What it is | Rules |
|---|---|---|
| `colors` | The palette it can write. | `'cga'` (the 16), `'vga'` (256) or `'any'`. Required. |
| `text` | How characters become bytes. | `'cp437'` or `'utf8'`. Required. |
| `blink` | Whether a bright background is written as blink. | True or false; the default is false. When it is true the Export dialog doesn't warn about steady cells. |
| `sauce` | Offers **Include SAUCE**: a record of SAUCE's `'ascii'` or `'ansi'` file type. | Optional. |
| `chars` | Characters written as bytes of their own. | Optional; up to 32 characters, each one character, one column wide and not a control character or a mark, each 1 to 8 bytes, 0 to 255. |
| `cannot` | Characters it can't write. | Optional; up to 32 characters. A control character, a mark or a wide character is refused, naming the character, as in a solver's `chars`, and so is `?`, which a character falls back to. |
| `start`, `color`, `lineEnd`, `end` | What it writes between the cells. | `color` and `lineEnd` are required. |
| `notes(drawing)` | Notes the Export dialog shows when the format is picked. | Optional. |
| `options` | What the person can set in the Export dialog. | Up to 12, `checkbox` or `choice` only ([Options](#options)), under `write.options`. Not kept. |

Phosphor writes the cells. For each, in order:

1. `start(out, info)`, before the cells.
2. Each row's cells. When the colors change, `color(out, codes, info)` is called with `codes`, the ANSI numbers an `.ans`
   in this palette would write (for `'cga'`: 0, 1, 5, 30 to 37 and 40 to 47). Ctrl-A turns them into letters, `E` or
   `I` for 5 by `info.iceColors`.
3. `lineEnd(out, info)` between rows. After it, the next row states its colors in full. `info.row` is the row just
   finished.
4. `end(out, info)`, after the last row. Its `info.row` is the last row, and a format that ends every row with a
   `lineEnd` (Ctrl-A does) calls its own. Then, when the format has `sauce` and **Include SAUCE** is on, Phosphor's SAUCE
   record: DataType 1, the file type `sauce` names, the width, height, iCE flag and font as an `.ans`'s. Ctrl-A's `end`
   writes `^AZ` when `info.sauce` is true, so a board that doesn't know SAUCE stops before the record.

Each call is a plain function, so `this` is undefined, as for a reader's: keep what they share in module-level
helpers (Ctrl-A's `end` calls its `lineEnd` that way). `out` takes bytes: `out.bytes(...numbers)`, each 0 to 255, and
`out.text(string)`, ASCII. `info` is `{ cols, rows, row, iceColors, sauce, options, language }`, frozen: the drawing's
size, the row (0 for `start`, the row being written for `color`), whether iCE colors are on, whether SAUCE is being
written, the person's values for `options` by id, and the language.

Each character is written by `text`:

- `'cp437'`: the bytes of `chars` first. Then CP437, without its control bytes, as an `.ans` writes them. A character
  in `cannot`, and any CP437 hasn't, get their lookalike (when the format can write it) or `?`, and the Export dialog
  lists what was replaced, as the file has it.
- `'utf8'`: `chars` first, then the character's UTF-8 bytes. `cannot` doesn't apply: every character can be written.

`colors: 'cga'` refuses a drawing on any palette but CGA, and `'vga'` one on any but CGA or VGA, in Phosphor's words
naming the format ("Synchronet Ctrl-A holds the 16 CGA colors alone: pick CGA as the Color palette."). `'any'` takes
every palette.

`notes(drawing)` gets `{ cols, rows, cells, iceColors, language }`, frozen, each row, cell and color in it too. `cells`
is rows of `{ char, fg, bg }`, the cells as the export writes them, a color being a palette index for `'cga'` and
`'vga'` and `{ r, g, b }` for `'any'`. A wide character's second column is a copy of its first, its character too
(where `draw`'s `look` and `save`'s cells have `''`), so a row's characters joined would have it twice. It's called when
the format is picked, and again when the language, the palette, iCE colors or the cells change while it is, unless the
palette is refused, and answers a list of at most 4 notes, each plain text, 300 characters at most (`[]` for none). Each
shows as a note of its own.

A plugin's formats show in the Export dialog after Phosphor's own still formats, each with a PLUGIN chip, and "From the
plugin" and the plugin's name under it. Picked, it brings what its `write` says:

- a select for its extensions when it has more than one, and a typed extension picks itself;
- **Include SAUCE** when it has `sauce`;
- no note about blinking cells coming out steady when `blink` is true;
- the list of characters it replaces, for `'cp437'`;
- the palette refusal, with Export off;
- its notes, and its options under them, each at its default whenever the format is picked. They aren't remembered,
  and `write` gets them as `info.options`, a choice as the number of the choice.

Each one is also in the command list, as "Export as" and its name, opening the dialog on it.

### Writing the whole file

From level 6 a format can write the whole file itself, for a file that isn't text with codes in it: a grid of cells in
a layout of its own, say. Its `write` has `file` in place of the fields Phosphor writes the cells with:

```js
write: {
  colors: 'any',
  file: (drawing, info) => new TextEncoder().encode(JSON.stringify({ size: info.size, cells: drawing.cells })),
},
```

| Field | What it is | Rules |
|---|---|---|
| `colors` | The palette it can write, as [Writing](#writing) says. | `'cga'`, `'vga'` or `'any'`. Required. |
| `file(drawing, info)` | The file's bytes. | A function. Required. |
| `notes(drawing)` | Notes the Export dialog shows when the format is picked, as [Writing](#writing) says. | Optional. |
| `options` | What the person can set in the Export dialog. | Up to 12, `checkbox` or `choice` only ([Options](#options)). Not kept. |

Those are all it takes: a `write` with `file` and `text`, `blink`, `sauce`, `chars`, `cannot`, `start`, `color`,
`lineEnd` or `end` is refused at that field.

`file(drawing, info)` is called once for each export, with both frozen, each row, cell, record and color in them too:

- `drawing` is `{ cols, rows, cells, data, layers, iceColors, language }`. `cols` and `rows` are the grid's size in columns and
  lines. `cells` is rows of `{ char, fg, bg }` as `notes` gets them: a color is a palette index for `'cga'` and `'vga'`
  and `{ r, g, b }` for `'any'`, but a wide character's second column has `''` for its character, as in `save` and
  `draw`: the first column carries it. `data` is the plugin's own records on cells, `{ [kind id]: { 'col,row': record } }`,
  and `layers` the same layer by layer (level 7), as [`save`](#save) gets them (`data` is `{}` when it has none). `iceColors` says whether iCE colors are on.
- `info` is `{ size, options, language }`, with `layout` too when the format laid the drawing out ([Growing each
  layer](#growing-each-layer-layout)). `size` is `{ cols, rows }`, in columns and lines: the size the file is asked for.
  In the Export dialog it is the drawing's own; when the desktop app [renders from the command
  line](desktop.md#rendering-from-the-command-line) it is the size asked, and the grid is left as drawn unless the
  format lays it out, so a format that grows a drawing to fit reads it here. `options` is the person's values by id, as
  a cell writer's `info.options`.

It answers the file's bytes, a `Uint8Array` or an `ArrayBuffer`, 16 MB at most, and Phosphor writes them as they are:
no SAUCE record, nothing before or after. `file` is synchronous: a promise (an `async` function's answer), text,
anything else, or more than 16 MB is a failure at `file` ([When a format fails](#when-a-format-fails)).

#### Growing each layer: `layout`

From level 7 a `write` with `file` may also have `layout(drawing, info)`, to say how each layer is moved before `file`
is called. It is asked only of the format being written, and only when the [desktop app renders from the command
line](desktop.md#rendering-from-the-command-line). `drawing` and `info` are what `file` would be handed at the drawn
size. It answers `null` for no layout, or:

```js
{ cols, rows, layers: { [layer id]: map or { scale: box, smooth } } }
```

`cols` and `rows` are the grid to lay out, in columns and lines (cells, not pixel rows), smaller than drawn or larger.
A `map` is an array or `Int32Array` with `cols × rows` entries: for each cell of the new grid, the drawn cell it copies
(`row × drawn cols + col`), or -1 for none. `layers` names layers by the ids in `drawing.layers`; a layer it leaves
out stays as drawn from the top left, cut at the right and bottom when the grid is smaller (its records with it). A
vector layer takes a box, not a map: its shapes have no cells to move.

A layer's answer can be `{ scale: box }` instead of a map, to refit its picture rather than move its cells. `box` is
`{ col, row, cols, rows }`, where the picture goes in the new grid, in columns and lines as a layer's own `box` is
(`drawing.layers[i].box`, where it is as drawn): it may start left of or above the grid and run past it, as a picture
that fills a grid of another shape does. Phosphor rounds it to the grid's pixels, `col` and `cols` to whole columns,
`row` and `rows` to half lines, and a size that rounds to nothing is a column wide or half a line tall. Then:

- **The base:** its picture is converted again from the original into the box, so it stays sharp at any size; the
  base's own painted pixels scale with it, hard-edged, and the `▄`s a merge or Colors only left there, which are pixels
  too, move with them as a resize moves them, each to the cell over its middle; its pinned characters stay in their
  cells.
- **A cells layer:** its paint, as its `box` has it, is resampled into the box, smoothly, what's paint in a cell going
  with it (a Half-block's `▄`, and a merged cell's character, which goes); the characters typed or drawn stay in their
  cells.
- **A vector layer:** its shapes are moved from its `box` into the box, scaled on each axis, and drawn again there, so
  they stay sharp; stroke widths stay as they are, as when you scale shapes. A group's shapes go with the group, and a
  shape following a path is scaled too and stays on its path. A layer with an [art layer](vector.md) in it only moves, by whole cells, to
  the box's corner, as the Select tool moves one: the box's size isn't taken. `smooth` does nothing here.
- A layer with no picture (its `box` `null`) stays as drawn.

`smooth` is optional, `true` or `false`: how paint is resampled into the box, a cells layer's and the base's own painted
pixels. Without it, a cells layer's paint is smooth and the base's own pixels hard-edged, as above.

The records on a scaled layer stay where they were drawn, as its characters do, and go with them past a smaller
grid's edge. A layer's records under a map stay as drawn, where the map points.

Phosphor checks the answer before anything moves, under the same hang mark as `file`. It is a failure at `layout`
([When a format fails](#when-a-format-fails)) when:

- the answer is not `null` or an object with `layers`;
- `cols` or `rows` is not a whole number from 1 up, or the grid is bigger than Phosphor draws (300 columns, 5,000
  lines, 500,000 cells);
- a map is not an array or `Int32Array` of exactly `cols × rows` entries, or an entry is not a whole number from -1 to
  the drawn cell count minus 1;
- a layer's answer is an object other than `{ scale: box }` with or without `smooth`, `smooth` is not `true` or
  `false`, or a box's `col`, `row`, `cols` or `rows` is not a
  finite number, `cols` or `rows` is not above 0, or one is past 500,000 either way (a hundred times the tallest grid);
- a vector layer's answer is a map, or an id is not a layer the drawing has.

`layout` is refused at `write.layout` below level 7, and in a `write` without `file`.

When `layout` answers, Phosphor moves each layer it names by its map or scales it to its box, sets the grid to `cols × rows` and draws the
drawing again (the lower layers converted afresh, so a picture's or soft paint's cells can come out a little different
from the drawn ones; typed characters and an upper layer's paint copy exactly). The render service's answer then gives
that size. `file` gets the drawing laid out at `cols × rows`, and `info.layout` is `{ cols, rows, layers }`: `cols`
and `rows` there are the drawn size the maps point into, and `layers` holds the maps as answered, each an `Int32Array`
copy, so `file` can move what it keeps itself (its records, say) the same way, and each box as `{ scale: box }`
(with `smooth` when it was answered), rounded as Phosphor laid it out. `file` is called as it is without
`layout`, with the drawing as drawn and no `info.layout`, when the format has no `layout`, when `layout` answers
`null`, when the drawing has frames, and when the size isn't the render service's, as in the Export dialog.

Picked in the Export dialog, it shows its extensions, palette refusal, notes and options as any format does, and no
**Include SAUCE**, no list of replaced characters, and no note about blinking cells coming out steady: what the file
holds is the format's to say.

A format with `file` and no `read` may leave out `extensions`. It's then for rendering from the command line alone,
asked for by its ref, `plugin:<plugin id>/<format id>`: it isn't in the Export dialog or the command list, and the file
it writes has no extension.

### When a format fails

A call whose answer Phosphor checks is one of these: `code`'s index, `end`'s object (`iceColors` true or false, and a
`note` of plain text, 300 characters at most), `claims`' true, false or words, `notes`' list, and `file`'s bytes. Every call of a
format runs under the same hang mark as a plugin's first call ([When a script stops Phosphor](#when-a-script-stops-phosphor)),
so a file that freezes a reader switches the plugin off next time.

A call that throws, or answers with something that isn't one of those, is a failure: a toast in Phosphor's words ("Synchronet Ctrl-A couldn't open
main.msg: …", with the error's message), and the plugin's row in Settings > Plugins says so until you Reload the plugin or the
page. A file is never half opened: nothing of it appears. An export that fails says so in the Export dialog instead of a
toast ("Synchronet Ctrl-A couldn't export: …"), and no file is saved; `notes` that fail show no note, and say so on the
row alone. Words from `claims` are a refusal, not a failure: a toast of the words alone, and nothing on the row. A
format refuses a file from `claims`, never by throwing.

## In a room

Rooms don't use plugins' scripts, except formats. In a room, as the host or an artist, plugin solvers aren't offered, plugin brushes
aren't in the toolbar (one in use is swapped for the Brush), plugin shapes aren't in the Shape tool's row (one chosen
draws a Rectangle), and the plugin filter groups don't show, so no filter can be set and none runs.

Hosting is refused while the drawing holds a plugin filter's values, running or not: **Go live**, and on the desktop app
**Start a room**, are off and say so, naming it ("This drawing holds settings for the plugin filter Aberration, which rooms don't
use. Reset it first."). Reset (or Reset all sliders, in the command list) lifts it: a filter whose plugin is off or missing still holds its values. A
layer on a plugin solver is refused the same way ([Characters](characters.md#plugin-solvers)). Joining a room isn't
affected.

A format works in a room, as the host or an artist: opening a file happens in your own browser and gives ordinary cells,
and an export changes nothing in the drawing. A format that [writes the whole file](#writing-the-whole-file) gets the
records your own drawing holds: the host's, and none for an artist, since records never go into a room.

## Trying it as you write

You don't need to build Phosphor to try a plugin: install your file in the app as it is.

- **Chrome and Edge** keep a link to the file you install with **Install from a file…**: its row says "From a file",
  with **Reload** and **Follow file**. Reload reads the file again. Follow file looks at it every second and takes each
  save as you make it, with the dialog open or shut. A save that isn't a good manifest is left: the last good version
  stays, and the row says why until a good save comes. A file that's moved or deleted stops being followed, and the row
  says "That file can't be read anymore." After a reload of the page, Follow file is off, and the browser may ask
  again before Phosphor can read the file. A file you drop on the dialog has no link.
- **Safari and Firefox** don't link a page to a file: install the file again after each change. It asks to replace the
  version you have.
- **A folder** installed with **Install from a folder…** in Chrome or Edge is followed the same way: **Reload** and
  **Follow file** read the manifest and the script again, so a save to the script shows at once. Its row says "From a
  folder". A script you save that fails its checks is left, and the last good one stays.
- **The desktop app** doesn't link to files: write your plugin in Chrome or Edge.

## A new version of a plugin

A drawing doesn't hold a copy of your plugin. It holds short references into it, and the plugin that's installed fills
in the rest. So a new version is read by every drawing made with an older one, and by the settings people already
have. Phosphor keeps no record of which version made a drawing, so it can't tell when the two no longer fit.

What's kept, and where:

| What | Kept as | Where |
|---|---|---|
| A layer's solver | `plugin:<plugin id>/<solver id>`, and its options' values by option id once any has been changed. | The drawing. |
| A filter's values | `plugin:<plugin id>/<filter id>`, with only the values that are off their defaults, by option id. | The drawing. |
| A drawn shape | `plugin:<plugin id>/<shape id>`, the box it was drawn in and every value it was drawn with, by option id. | The drawing. |
| A brush's and a shape's own settings | Their values by option id. | The browser. |
| The theme in use | `plugin:<plugin id>/<theme id>`. | The browser. |

A slider's value is its number, a checkbox's true or false, a color's `'#rrggbb'`, and a choice's **the number of the
choice**, not its words.

So once a version is out, these stay as they are:

- **The plugin's `id`, and the `id` of each theme, solver, brush, shape, filter and format.** Change one and the drawings that
  name the old one say it isn't installed (a solver's layer shows By shape, a filter's picture shows without it), and
  the person's theme goes back to its base. Filters also run in the order of these ids
  ([When a filter runs](#when-a-filter-runs)).
- **A format's `extensions`.** People's files and the Export dialog's file names are named by them, and a plugin that
  drops one stops opening those files. Add extensions; don't take one away.
- **Each option's `id` and `kind`.** A value kept under an id that's gone is forgotten, and the option is at its
  default.
- **Each option's `default`.** A solver's option nobody has touched, and every option of a filter that sits at its
  default, isn't in the drawing: it's read from your plugin. Move a default and those drawings change. A filter runs
  only while an option is off its default, so a kept value that becomes the new default can also turn the filter off.
- **The order of `choices`.** New choices go at the end. Put one in the middle and every drawing set to a later choice
  shows the one before it.
- **What a part draws for the same values.** A solver or filter that draws differently redraws every drawing that uses
  it the next time it's opened. For a different look, add an option whose default is the old look, or add a new part
  with an id of its own beside the old one.

What can change freely: every `name` and choice's words (they're shown, not kept, except a filter's name, which a
drawing shows when the filter isn't there), an icon, a brush's `key`, a slider's `min`, `max` and `step` (a kept value
that no longer fits is the option's default, so widen a range rather than narrow it), new options (their defaults being
what the part did before), new parts, and a theme's colors.

Raise `version` with every change you publish: it's the only thing that makes an Update
([The Marketplace](#the-marketplace)).

## Listing a plugin

Official plugins live in Phosphor's repository, one folder each directly under `plugins/` (Midnight, OLED, BBS, Rain,
Outlines, Smear, Superformula, Aberration and Synchronet are there), each with a `phosphor-plugin.json`. They aren't part of Phosphor's build: people
install them from the Marketplace. The ids starting `phosphor.` are kept for them, and a community listing that uses one
is left out.

Community plugins are listed by a line on the wiki page [Plugins](https://github.com/jejacks0n/phosphor/wiki/Plugins). How to add one, what's checked and
when the list changes: [Listing a plugin](https://github.com/jejacks0n/phosphor/wiki/Listing-a-Plugin).
