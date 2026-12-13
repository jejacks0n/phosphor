---
title: Animated ANS
group: files
summary: Export the animation as an ANSI file that draws itself, as .ans or .utf8ans.
keywords: ansimation, animated ans, animated utf8ans, ansi animation, bbs, terminal, export
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#exporting
related: export, export-ansi, export-cast, sauce, animation
order: 9
---
**Animated ANS** and **Animated UTF-8 ANS** in the [Export](help:export) dialog write the frames as one ANSI file that draws itself in a viewer or terminal, frame by frame.

- **Animated ANS** (`.ans`) is classic CP437, for BBS systems and retro viewers. The dialog lists the characters on any frame that it has to replace.
- **Animated UTF-8 ANS** (`.utf8ans`) is for a modern terminal and keeps every character.

## What to know

- The file has no clock, so frame timing is lost and the speed depends on the viewer. For exact timing, export a [Cast](help:export-cast).
- It moves the cursor instead of scrolling, so rows past the bottom of the terminal can't be reached. The dialog warns when the drawing is wider or taller than 80 by 25.
- `cat` writes a UTF-8 file faster than the eye can follow. Something that slows it down plays it, like `pv -qL 20000 art.utf8ans`.
- It ends with a [SAUCE](help:sauce) record unless **Include SAUCE** is unchecked.
- With [iCE colors](help:ice-colors) off, a CGA Animated ANS leaves its bright backgrounds blinking.

## When it doesn't seem to work

- It's grayed with Animate off or only one frame.
