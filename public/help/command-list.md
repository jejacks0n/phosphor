---
title: The command list
group: start
summary: Find any command by typing a few letters of its name, and run it.
keywords: commands, command list, command palette, search, run, cmd+k, ctrl+k, find, shortcuts
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/layers.md#the-command-list
related: keys, start-screen, new-from-clipboard, chat
order: 3
---
Press [[Cmd+K]] (**Ctrl+K** on Windows and Linux) to open the **Commands** box. It lists every command that can run here, along with its key shortcut. On a touch screen, tap **Commands** over the art ([Phosphor on a phone](help:phone)). On the [start screen](help:start-screen), click **Run any command** in the **Keyboard** box. In the [desktop app](help:desktop-app), it's also in the **Help** menu.

## Finding and running

Type the start of each of the command's words in order, like **exp ans** for **Export .ans**. Whole words appear first, then word starts. With nothing typed, **Recent** lists your last commands, followed by all commands by group.

Use **Up** and **Down** to pick a row while typing, then press [[Enter]] to run it. Press [[Escape]] to close the box, or click any row to run it. The box closes before running the command, so dialogs open on their own.

## Changing a key

Click a command's key, or press [[Cmd+Enter]] ([[Ctrl+Enter]] on Windows and Linux) on the picked row, then press the new key. It takes the place of the command's first key. [[Esc]] stops listening. If another command has that key, Phosphor asks under the row: [[Enter]] swaps, [[Esc]] cancels. Only keys you can change in [Settings](help:key-remapping) change here.

## What's in it

The list holds commands with [keys](help:keys) and button-only actions. You can run [Export](help:export) for each format, [Versions](help:versions), [Close project](help:start-screen), [Bake](help:bake), [Flatten](help:flatten-layers), [Merge down](help:merge-down), [Dimensions](help:cols), tool options, [vector groups](help:vector-groups), and [rooms](help:rooms). Commands that don't apply where you are stay hidden.

## When it doesn't seem to work

- A grayed row can't run right now. It gives the same reason as its button, like **No drawing open** or **Not on the base layer**. Typing puts runnable commands first.
- It won't open over another dialog, the [color picker](help:color-picker), or a [character palette](help:char-palette).
- On a Mac, use [[Cmd+K]] only, because **Ctrl+K** in a text box deletes to the end of the line.
