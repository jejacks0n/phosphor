---
title: The three kinds of frame
group: animation
summary: Blank, Duplicate, and Wipe: what each starts with and how it plays.
keywords: blank, duplicate, wipe, add frame, new frame, kind, onion skin
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/animation.md#the-three-kinds-of-frame
related: animation, animation-bar, carrying-cells, ghost
order: 3
---
{{add-frame}} **Add frame** on the [animation bar](help:animation-bar) offers three frame kinds. Press [[N]] to add another frame of the kind showing.

- **Blank** shows and plays whatever earlier frames drew. Fixes on an earlier frame carry right through it.
- **Duplicate** starts with a copy of everything shown on the current frame and owns it. Later fixes on earlier frames stop here.
- **Wipe** starts as a clean slate with no [ghost](help:ghost). Earlier frames vanish here, and later fixes on earlier frames stop here.

Frame 1 acts like a Wipe because nothing sits before it. Under the scrubber, a Duplicate shows as a block and a Wipe shows as a diamond.

## Shapes, moving, and deleting

A Blank frame carries shapes from earlier frames. A Duplicate starts with its own copy of every shape, and a Wipe starts with none. [Tweens](help:tweens) run only across Blank frames.

Each frame stores its changes rather than its final look. Moving a Blank frame earlier or later puts it over different frames, so it may show something else. See [Carrying and owning a cell](help:carrying-cells) for deleting frames.
