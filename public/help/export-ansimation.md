---
title: Animated ANS
group: files
summary: Export a movie as a self-drawing .ans or .utf8ans file.
keywords: ansimation, animated ans, animated utf8ans, ansi animation, bbs, terminal, export
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#exporting
related: export, export-ansi, export-cast, sauce, animation
order: 9
---
**Animated ANS** (`.ans`) and **Animated UTF-8 ANS** (`.utf8ans`) in [Export](help:export) save your [movie](help:animation) as one file. It draws itself frame by frame in a viewer or terminal.

## Which format to pick

**Animated ANS** (`.ans`) uses DOS CP437 for BBSes and older viewers. The dialog lists any glyphs across frames that get swapped. **Animated UTF-8 ANS** (`.utf8ans`) works in modern [terminals](help:terminal-looks-wrong) and keeps every glyph intact.

## Playback and limits

These files have no clock, so speed depends on the viewer. For exact [timing](help:timing), export a [Cast](help:export-cast). Because the file moves the cursor without scrolling, rows past the screen bottom won't show. The dialog warns if your grid is larger than 80 by 25.

Running `cat` prints UTF-8 art faster than you can watch. Pipe it through a tool like `pv -qL 20000 art.utf8ans` to slow it down. Both formats include [SAUCE](help:sauce) unless **Include SAUCE** is unchecked. With [iCE colors](help:ice-colors) off, a CGA `.ans` leaves bright backgrounds blinking.

## When it doesn't seem to work

Both formats turn off when Animate is off or with one frame.
