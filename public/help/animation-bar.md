---
title: The animation bar
group: animation
summary: Turn Animate on, then play, step, and scrub through frames.
keywords: animate, animation bar, play, pause, step, scrubber, frame, keys, L, comma, period, add frame, turn on
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#the-bar
related: animation, frame-kinds, timing, ghost
order: 2
---
The **Animate** switch sits on the right side of the tab bar. Turn it on to show the animation bar below the [ANSI](help:renderStyle) and [VECTOR](help:vector) views. Files with multiple frames open with Animate on, while new projects start with it off. Turning it off hides the bar, the ghost, and animated exports while keeping your frames.

## Playback and scrubbing

Click {{play}} **Play** or {{pause}} **Pause** ([[L]]) to loop playback. Click {{prev-frame}} **Previous frame** ([[,]]) or {{next-frame}} **Next frame** ([[.]]) to step one frame and wrap around the ends. [[Alt+,]] and [[Alt+.]] step too, except while typing in [Edit Mode](help:text).

The frame readout (like `3 / 12`) sits beside the scrubber. Click or drag the scrubber to jump to any frame. Tall ticks mark frames with edits, and short ticks mark empty ones. A block marks a Duplicate, and a diamond marks a Wipe.

## Frames, ghost, and keys

Click {{add-frame}} **Add frame** to insert a frame after the current one, or press [[N]] to add another of the same kind ([The three kinds of frame](help:frame-kinds)). Open {{more}} **Frame actions** to **Move earlier**, **Move later**, **Delete frame**, or switch **New cells** ([Carrying and owning a cell](help:carrying-cells)).

The bar also holds **fps** and **Hold** ([Frame timing](help:timing)), plus {{ghost}} **Ghost** ([The ghost](help:ghost)). On VECTOR, {{tweens}} **Keys** opens the Keys panel for [tweens](help:tweens).

## While playing

Pressing another key or starting to draw pauses playback so your edit lands on the frame shown. Moving a [slider](help:sliders) keeps playing and applies the change after a moment.

## When it doesn't seem to work

- Play and step buttons stay off until you have at least two frames.
- Add frame turns off if the canvas can't hold another frame; the bar explains why.
- Frame controls stay off inside an [art layer](help:art-layers), so exit first.
- **Animate** turns off with no canvas open, in a [shared room](help:drawing-together), or over 40,000 cells. Click it to see why, or read [What's off with frames](help:frames-off).
