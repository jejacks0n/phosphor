---
title: The animation bar
group: animation
summary: Turn Animate on, then play, step and scrub through your frames.
keywords: animate, animation bar, play, pause, step, scrubber, frame, keys, L, comma, period, add frame, turn on
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#the-bar
related: animation, frame-kinds, timing, ghost
order: 2
---
The **Animate** switch sits on the tab bar, right of the tabs. Turn it on and the animation bar appears under the canvas on the ANSI and VECTOR tabs. A document opened with more than one frame has Animate on; a new project, canvas or picture starts with it off. Turn it off and your frames are kept, but the bar, the ghost and the animated exports are hidden.

## The bar

- **Play** and **Pause** ([[L]]): playback loops.
- **Previous frame** ([[,]]) and **Next frame** ([[.]]): step one frame, wrapping around the ends. Alt+, and Alt+. step too, except while typing in Edit Mode.
- **Frame**: the indicator (such as 3 / 12) and the scrubber, which you click or drag to jump to a frame.
- **Add frame**: adds a frame after this one ([[N]] adds another of the kind showing). See [the three kinds of frame](help:frame-kinds).
- **Frame actions**: **Move earlier**, **Move later**, **Delete frame**, and the **New cells** setting ([carrying and owning a cell](help:carrying-cells)).
- **fps** and **Hold**: [timing](help:timing).
- **Ghost**: [the ghost](help:ghost).
- **Keys**: on VECTOR only, opens the Keys panel for [tweens](help:tweens).

## The scrubber's marks

A tall tick is a frame something was drawn on, a short tick one where nothing was. A block is a Duplicate and a diamond is a Wipe.

## While it plays

Any other key pauses it first, and so does starting to draw, so what you do lands on the frame showing. Moving a slider keeps playing with the change, after a moment.

## When it doesn't seem to work

- Play and the steps are off until there are two frames.
- Add frame is off when the canvas can't take another; the bar says why.
- Inside an art layer the frame controls are off. Exit the art layer to change frames.
- **Animate** is unavailable without an image or canvas, in a room, and on a canvas over 40,000 cells; clicking it says why. See [what's off with frames](help:frames-off).
