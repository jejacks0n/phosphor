---
title: The three kinds of frame
group: animation
summary: Blank, Duplicate and Wipe: what each starts with and how it plays.
keywords: blank, duplicate, wipe, add frame, new frame, kind, onion skin
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#the-three-kinds-of-frame
related: animation, animation-bar, carrying-cells, ghost
order: 3
---
**Add frame** on the animation bar offers three kinds. [[N]] adds another of the kind showing.

- **Blank**: what the frames before drew shows solid, and plays solid too. A fix made on an earlier frame carries through it.
- **Duplicate**: starts as a copy of everything the frame showing shows, and owns it. A later fix on an earlier frame stops here.
- **Wipe**: a clean slate, with no ghost. Earlier frames are gone from it, and a later fix on an earlier frame stops here.

The first frame acts as a Wipe, since nothing comes before it.

## On the scrubber

A Duplicate shows as a block and a Wipe as a diamond under the scrubber.

## Shapes

A Blank frame carries the shapes before it. A Duplicate starts with its own copy of every shape, and a Wipe starts with none. A [tween](help:tweens) runs only across Blank frames.

## Moving and deleting

A frame keeps its changes, not its look, so a Blank moved earlier or later sits over different frames and can show something else. See [carrying and owning a cell](help:carrying-cells) for deleting one.
