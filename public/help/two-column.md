---
title: Two-column characters
group: characters
summary: Characters that take two cells, such as Chinese, Japanese, Korean and emoji, and how they behave.
keywords: two-column, wide characters, cjk, emoji, full-width, double width
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/characters.md#two-column-characters
related: chars, text, terminal-looks-wrong
order: 5
---
Each cell holds one character, which is one or two columns wide, as a terminal measures it. Letters, digits, box drawing, blocks and most symbols are one column. Chinese, Japanese and Korean characters, full-width letters and emoji are two.

A two-column character starts in its own cell and covers the cell to its right, whatever that cell holds. Emoji draw in their own colors: the foreground color doesn't change them, and the background shows around them.

## How they behave

- **Last column.** There's no room for one there: it shows and exports as a space, and typing one does nothing and says why.
- **Typing.** The cursor moves two columns. In Insert and Partial mode the rest of the row shifts right by two.
- **Overwriting** either half turns the other half into a space.
- **Backspace** and **Delete** remove the whole character, and the cursor never stops on the covered half.
- **Erasing** in the ANSI view clears the whole character from either half.
- **Selections** act on cells: a selection that includes the starting cell copies the whole character.
- **Shapes, the Paint Bucket and the F-key characters** can draw with one: each cell gets it and the cells between are covered.

## When it doesn't seem to work

- Converting an image uses only one-column characters, so two-column ones in your **Characters** set are skipped ([Characters](help:chars)).
- In a `.ans` export a two-column character becomes its stand-in plus a space.
