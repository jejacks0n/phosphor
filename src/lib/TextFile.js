// The plain-text export (.txt, .asc, .nfo, .diz): the characters as they show, a line per row. With no color list, each
// row is the grid's width (selectionText's, as a copy puts on the clipboard). With a drawing's pipe colors (colors: the
// color list's map, colorMap's), each row is its cells up to its tail with the list caught up to the art written in
// (pipeRows), and the end of the screen's chip after the last line end.
import { AnsiFile } from './AnsiFile.js';
import { selectionText } from './Cells.js';
import { caughtUp, pipeRows } from './colorCodes.js';

// encoding 'utf8': a line feed after each row. 'cp437': a byte for each cell, its character as the .ans export writes it
// (a stand-in where CP437 has none, a wide character's trail a space, so a row keeps its width), CR LF after each row.
export function textFile(cells, cols, lines, { colors = null, encoding = 'utf8' } = {}) {
  const cp437 = encoding === 'cp437';
  // In CP437 each cell's character is its byte, as a one-unit string, so the rows below are byte strings.
  const chars = cp437
    ? cells.map((cell) => cell && { ...cell, wide: undefined, char: cell.wide === 'trail' ? ' ' : String.fromCharCode(AnsiFile.unicodeToCP437(cell.char)) })
    : cells;
  const { rows, end } = colors
    ? pipeRows(chars, cols, lines, caughtUp(colors, cells, cols, lines))
    : { rows: selectionText(chars, cols, { c0: 0, r0: 0, c1: cols - 1, r1: lines - 1 }).split('\n'), end: '' };
  const lineEnd = cp437 ? '\r\n' : '\n';
  const text = rows.map((row) => row + lineEnd).join('') + end;
  return cp437 ? Uint8Array.from(text, (c) => c.charCodeAt(0)) : new TextEncoder().encode(text);
}
