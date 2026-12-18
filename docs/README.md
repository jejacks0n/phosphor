# Phosphor Documentation

Learn how to create art, edit layers, and animate in Phosphor.

## User Guides

- [Layers](layers.md) — Manage layers (selecting, hiding, and renaming), understand the base layer (your image, converted to cells) and the drawing layers, merge layers up and down, erase, and use the selection tools.
- [Characters](characters.md) — Learn what a cell can hold, work with single-column and two-column characters (CJK and emoji), see how the converter picks characters, choose a display font, type any script, paste text, and save as `.utf8ans`, `.ans`, `.xb`, or `.png`, with bitmap fonts of your own.
- [Vector Shapes](vector.md) — Use the VECTOR tab to draw, move, scale, rotate, and style vector paths and shapes that stay editable over the art and convert with it into text art.
- [Animation](animation.md) — Create frame-by-frame animations, see what carries from one frame to the next, use the ghost (onion skinning), set frame timing, and export to animated `.ans`, `.cast`, `.gif`, or video (`.mp4`).
- [Rulers and Guides](rulers.md) — Measure character columns and rows, drag guide lines from rulers, set origin points, and see what's kept with each drawing.
- [Social Rooms](social.md) — Use SOCIAL in the side panel: the lobby, accounts and guests, hosting a room or watching someone draw, drawing together, chat, and blocking and reporting.
- [Plugins](plugins.md) — Install a plugin from a folder, a .zip or its manifest file, switch it on or off, remove it, pick the themes it adds, start with plugins off, and write a plugin of your own, a theme or a solver that chooses characters, and try it as you go.
- [The .pho File](pho.md) — What a saved project is for anyone reading one: a PNG of the drawing with the project inside, where the project sits, and what the picture shows.
- [Phosphor in Orca](orca.md) — Open a `.pho` in Phosphor inside the Orca editor, laid out as on a phone, with LAYERS pinned beside the art if you like; Orca saves what you draw.
- [The Desktop App](desktop.md) — Download Phosphor for macOS, Windows, or Linux, host a room on your computer and share its address, join a room by address, let people in, and change hosts. No account needed, and nothing is sent to Phosphor on its own.

## Interface Basics

### Settings
**Settings…**, at the foot of the settings panel, holds your own preferences: your keyboard shortcuts, the language and
theme, how long messages stay, and a file to back them up and bring them to another browser ([Settings](settings.md)).

### Your Tools and Colors
Your foreground and background colors, what the Color Picker picks, the tool on each tab (ANSI and VECTOR) and each tool's options (sizes, matching, the shape, the vector style, and the rest) are kept in your browser as you change them. A reload or a crash brings them back as you left them, and **Close project** or opening a file leaves them as they are. They're yours, not the drawing's, so a saved project (`.pho`) and autosave don't keep them. With Phosphor open in two tabs, the one you changed last is what the next reload brings back. A plugin brush whose plugin is off or gone is the Brush until it's back.

### Color Theme
You can choose a color theme in **Settings…** > **General**, under the language (each with its moon, sun or computer display):
- **Dark** (default): Uses dark backgrounds.
- **Light**: Uses light backgrounds.
- **System**: Matches your computer's theme setting, and changes when it does.

Your theme choice is saved in your browser. Plugins can add themes of their own, picked in **Installed themes…** beside them ([Plugins](plugins.md#picking-a-plugins-theme)).

### Help
The **Help** tab, beside **LAYERS** and **SOCIAL** in the side panel, explains the tools, sliders and settings. Press **?**
to open it (**Alt+?** while typing in Edit Mode; not from a text field or over a dialog). Its contents
group every topic, a search finds an article by its title, summary, headings or keywords, and the articles link to each other. They're
fetched from Phosphor itself, so they match the version you're running, and they're in English only. An article with a
tutorial video has a card under its summary that opens the video on Vimeo, in a new tab or your browser.

While Help shows, it follows what you're using: pick a tool or press a slider and its article opens. The pin keeps the article you're reading
whatever you touch next.

**What's this?** is for pointing. Press **F1**, the **?** beside Help's search, or choose it in the command list, then click or
tap any control: its article opens in Help and the control doesn't act. A button that only opens something (the ☰, a section's
title, a menu) still opens, so you can reach what's inside it. On a phone the drawer shuts while you pick and comes back on the
article. **Escape** or **Cancel** ends it. Enter or Space on a focused button picks it like a click; keys that move a control (arrows on a slider, typing in a field) still act.

Hovering a setting's or slider's ⓘ shows a line about it; clicking or tapping it opens its article in Help. When you've moved a slider and the art looks the same, **No visible change · Why?**
under it says what held it back.

### Betas and Reporting an Issue
A beta or an alpha version of Phosphor says so on a small screen under the logo at the top of the settings panel: **BETA** (or **ALPHA**) lit between shade blocks, with **Report an issue** under it. The screen's scanlines are still; its flicker and the bar rolling down it stop if your system asks for reduced motion. A version is one when its number ends in `-beta` or `-alpha` (About, opened from the logo, shows the number), and next.phosphor.work, where each change lands before it's released, is always a beta. A released version shows nothing there.

**Report an issue** opens a short form for telling Phosphor's developer about a bug. You don't need a GitHub account.
- **What were you doing?** and **What went wrong?**: The second is required. Each counts what you've written and stops at its most, 2,000 and 4,000 characters.
- **Send my drawing and this session's steps**: Ticked to begin with. The line under it says exactly what goes: your drawing's file name and size and how many steps, as in "sky.pho, 1.2 MB · 340 steps". The steps are the tools and commands you've used since the page loaded, with the names of your files and layers. Nothing you typed into SOCIAL is in them: no password, email address, code, room password or chat. With no drawing open, only the steps go. A drawing too big for a report (a report holds 25 MB) isn't sent, and the line says so. In a room you host or draw in, the drawing open is the room's, and the line says "This room's drawing". While you only watch a room, your own drawing isn't sent: only the steps go, and the line says so. Unticked, only what you wrote goes.
- **Send**: Nothing of the report is sent before it. (On the web, opening the form loads Cloudflare's Turnstile, the check that a person is sending it, which shows only if it needs you.) **Cancel** while it's sending stops waiting, and keeps what you wrote.

What you write becomes a public issue on Phosphor's GitHub, with your version of Phosphor and your browser and system (the line above Send shows them), so leave out anything private. Your drawing and steps are never published: only Phosphor's developer sees them, and they're kept for 90 days. Sent, the form thanks you and says which issue it became, with a link; when the issue takes longer to open, it only thanks you. A report that can't be sent says why and keeps what you wrote, and so does closing the form, until the page is reloaded.

The desktop app's beta and alpha versions have the same line and form, and in every version of the desktop app, releases included, **Help > Report an Issue…** opens the form ([The Desktop App](desktop.md#what-the-app-connects-to)). This isn't how you report a person or a room in SOCIAL: that's [Social](social.md)'s own **Report**.

### Navigation and URLs
The browser address bar updates to reflect your current workspace tab and, on SOCIAL, its page, so Back and Forward move between them and a reload comes back to the same place:
- **Start screen**: With nothing open, you are on the start screen, not a tab. The art tabs wait for something to show, none is selected, and the address is plain (`/`). A dashed line runs around the canvas: drop a file anywhere inside it, or use **Choose a file** or **Start with a blank canvas** in its middle. On a phone there is no line, only the two buttons.
- **Opening**: Opening an image, project file, ANSI or text file, or blank canvas opens the **ANSI** view. An SVG opened from the start screen opens on **VECTOR**.
- **Back from what you opened**: A file, a blank canvas or a drawing resumed from **Pick up where you left off**, opened from the start screen, is a step: Back past its first tab closes it and shows the start screen again, as **Close project** does, asking first when it has unsaved changes. It stays under **Pick up where you left off**.
- **Tabs**: The top tabs follow the layer picked in LAYERS: a drawing layer or the base shows **ANSI** (labeled **ASCII** in the ASCII styles), a vector layer shows **VECTOR**, and **SAUCE** is always there ([Layers](layers.md#the-layers-list)).
- **Back to the start screen**: While you watch a room on the **ROOM** tab with nothing of your own open, any art tab takes you back to the start screen.
- **Narrow windows**: The side panel (LAYERS, SOCIAL and Help) comes in over the art from the right, opened by the unfold button at the right end of the tab bar.
- **Dialogs**: A dialog over the page is a step: Back, or a phone's swipe back, closes it, and the page stays. One
  closed with × or Escape leaves no step behind, so the next Back goes to where you were before it opened.
- **Links to a dialog**: Settings, About and the legal pages are in the address as `?dialog=`
  over the tab they're open on, so a reload keeps them open and a link opens one: `?dialog=settings`
  (`settings-plugins`, `settings-keyboard` for its other tabs), `?dialog=about`, and
  `?dialog=terms`, `privacy` or `guidelines`. On phosphor.work, `https://phosphor.work/?dialog=settings` opens Settings.
- For details on room URLs, see [Social](social.md).

---

## Developer Guides

- [Testing](testing.md) — Learn about the three test layers (unit, browser, and end-to-end), which one a new test belongs in, reference files, and turning a bug report into a test.
