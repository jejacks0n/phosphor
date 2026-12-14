# Settings

Settings holds your own preferences: how Phosphor works for you, never part of a drawing. They're kept in your browser
(in the desktop app, on your computer), so a saved project (`.pho`), autosave and a room never carry them.

Open it with **Settings…** at the foot of the settings panel. The command list (Cmd+K, Ctrl+K on Windows and Linux) has
it as **Settings**, and in the desktop app it's **Preferences…** (in the Phosphor menu on a Mac, with Cmd+,; at the end of the
Edit menu elsewhere). It has three tabs: **General**, **Plugins** and **Keyboard**. A link opens it on one: `?dialog=settings`,
`?dialog=settings-plugins` or `?dialog=settings-keyboard` after the address ([Navigation and URLs](README.md#navigation-and-urls)).

## General

- **Language** and **Theme**: Dark, Light or System, each with its moon, sun or computer display, and with a plugin's
  theme installed, **Installed themes…** beside them. They're here alone: the settings panel's foot has neither.
- **Toast messages**: how long a message at the bottom of the screen stays, 5, 10 (to begin with) or 20 seconds, or
  **Until clicked**. A message with a button stays until it's used or closed, whatever this says.
- **Chat tone**: a tone for someone else's chat message while you aren't in the chat ([Social](social.md)).
- **Touch screens**: whether a touch screen shows its round button over the art and the start screen: **Commands**, and in Edit Mode the
  typing pad ([Characters](characters.md)). On to begin with.
- **Import/export**, last: **Export settings…** and **Import settings…** ([Import/export](#importexport)).

Your colors, the tool on each tab and the tools' options are kept too, as you leave them in the toolbar
([Your Tools and Colors](README.md#your-tools-and-colors)).

### Import/export

**Export settings…** saves everything Settings keeps, and your keys, to `phosphor-settings.json`: the language, theme,
toast time and the rest of General, your colors, the tools and their options, the rulers, the ghost's strength and
frames, the font the art is drawn in and its sizes, the blocks, line styles and sets you gave a TrueType or built-in
font, your character palettes and color favorites, the fonts you loaded
or kept from the library (each with its own setup: its width, blocks, line styles and character sets), and the names of
the plugins installed. It leaves out your drawings, a drawing's own settings, your SOCIAL account and the plugins
themselves.

**Import settings…** reads one back, in another browser or on another computer:

- each setting the file holds that this Phosphor can use replaces yours; one it doesn't hold stays as it is;
- a setting this Phosphor doesn't have, or a value it can't use, is left out and listed;
- a plugin's theme or brush that isn't installed is kept and listed as waiting for the plugin; it applies once the
  plugin is installed;
- the file's keys replace your changed keys, on a Mac and elsewhere: a command you changed that the file doesn't name
  has its own keys again. A key the file can't use (a command that isn't here, a refused key) is left out and listed,
  and a key the file gives one command that a command it doesn't name has by default is taken from that one, as Swap
  would;
- the file's fonts are added to yours (none of yours is taken away), each checked as a font loaded from your computer
  is; a bitmap font you already have takes the file's setup. One that can't be used is listed;
- a plugin the file names that isn't installed here is listed, never installed: one from the Marketplace with **Find in
  the Marketplace**, which opens the Plugins tab's Marketplace, searched for it; one loaded from a file, to load again
  ([Plugins](plugins.md)).

A file from a newer Phosphor is read the same way, and says so. A file that isn't a settings file changes nothing.

## Plugins

The Marketplace and the plugins you have installed ([Plugins](plugins.md#settings--plugins)).

## Keyboard

Every command's keys, in the command list's groups, and the keys that can't change. Each key is a chip:

- **Click a key** to change it: the chip says **Press keys…**, and the next key you press (with any of Cmd, Ctrl, Alt and
  Shift) takes its place. Letters, digits and punctuation are read by where they are on the keyboard, so Option's
  characters on a Mac don't matter. **Esc** stops listening and changes nothing, as does a click anywhere else; Cmd,
  Ctrl, Alt or Shift alone waits for the rest.
- **+ Add** gives the command another key the same way, and **×** takes one away.
- **Reset** on a changed command gives it its own keys back (asking first, as below, when one is another command's
  now); **Reset all** does that for every command.
- **Search** finds a command by its words or by a key.

A key other commands have says whose it is, with **Swap** (they lose it, and take the key you replaced, unless they
couldn't have it: Save is never given a bare letter) and **Cancel**. The command list (**Cmd+K**) changes a command's
first key the same way, without opening Settings ([The Command List](layers.md#the-command-list)). Some keys are refused, and the row says why (a command can always have its own default back, though: What's this? keeps F1 that way):

- keys that do their own work: the arrows (alone, with Shift or with Alt), Escape, Enter, Tab, Space, Backspace,
  Delete, Insert, Home, End, Page Up and Page Down, the F-keys and Ctrl+Shift with them, Cmd+A, Cmd+C, Cmd+X and Cmd+V
  (Ctrl elsewhere), and on a Mac Cmd+↑ and Cmd+↓;
- the browser's own, such as Cmd+W, Cmd+T, Cmd+N, Cmd+L and Cmd+R, or in the desktop app its menu's own (New Window,
  Close, Quit, Hide, Minimize, Reload, full screen);
- a key without Cmd, Ctrl or Alt for a command that always has one (Save, Undo, Export): those work while you type;
- Ctrl+Alt with a key, except on a Mac: it's AltGr, which types characters such as @ or € on many keyboards.

Preferences' own key (Cmd+, in the desktop app on a Mac) can change only where it has one.

Keys shown with a lock (the arrows that nudge, the held keys, a tool's amount on 0–9) stay where they are.

Your keys are used everywhere a key is: the command list, the tooltips, the desktop app's menu, and
Edit Mode's typing, which gives up a key you gave a command that works while typing, and types one you took off it. A
Mac's keys and the other platforms' are kept apart, as the shortcuts are. A key you gave a plugin's brush is kept while
the plugin is off or not installed, and works again once it's back.
