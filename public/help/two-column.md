---
title: Two-column characters
group: characters
summary: Wide glyphs like CJK text and emoji, and how they act.
keywords: two-column, wide characters, cjk, emoji, full-width, double width
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#two-column-characters
related: chars, text, terminal-looks-wrong
order: 5
---
Each cell holds one glyph, taking one or two columns in a [terminal](help:terminal-looks-wrong). Letters, digits, box lines, blocks, and most marks take one column. Chinese, Japanese, and Korean glyphs, full-width letters, and emoji take two.

A wide glyph starts in its cell and covers the cell to its right. Emoji draw in their own colors. Your foreground color leaves them alone, while your background color shows behind them.

## Typing and editing

In the last column, there's no room for a wide glyph. It shows and exports as a space, and typing one there does nothing and says why.

In [Edit Mode](help:text), the cursor jumps two columns. In Insert and Partial [typing modes](help:typing-modes), the row shifts right by two. Typing over either half turns the other half into a space. [[Backspace]], [[Delete]], and the [Eraser](help:eraser) in [ANSI](help:renderStyle) clear the whole glyph from either half. The cursor never lands on the covered half.

## Selections and tools

[Selections](help:selections) act on whole cells, so picking the first cell copies the whole wide glyph. [Shapes](help:shapes), the [Paint Bucket](help:bucket), and [character palettes](help:char-palette) can draw with wide glyphs too. They place them in each cell and cover the cells beside them.

## When it doesn't seem to work

Converting a picture uses one-column glyphs only, so wide glyphs in your [Characters](help:chars) set are skipped. In a [`.ans` export](help:export-ansi), a wide glyph becomes its stand-in plus a space.
