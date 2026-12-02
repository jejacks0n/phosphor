// AnsiFile#toBlob asked to write through a format: its start, color codes, line ends and end, its own bytes.
import { describe, expect, it } from 'vitest';
import { AnsiFile, formatByte } from '@/lib/AnsiFile.js';
import { FormatError } from '@/lib/Terminal.js';
import { buildCell } from '@/lib/Cells.js';
import { PALETTES } from '@/lib/ColorUtils.js';
import { readSauce } from '@/lib/Sauce.js';

const cell = (char, fg, bg) => buildCell(PALETTES.cga[bg], PALETTES.cga[fg], char, 'ansi');
const two = (n) => String(n).padStart(2, '0');
const WRITE = (over = {}) => ({
  colors: 'cga', text: 'cp437', sauce: 'ascii',
  start: (out) => out.text('<'),
  color: (out, codes) => out.text(`|${codes.map(two).join('')}`),
  lineEnd: (out) => out.text('/'),
  end: (out) => out.text('>'),
  ...over,
});
const write = async (cols, rows, cells, write = WRITE(), opts = {}) => {
  const bytes = new Uint8Array(await new AnsiFile(cols, rows, cells).toBlob({ format: write, sauce: false, ...opts }).arrayBuffer());
  return Array.from(bytes, (b) => String.fromCharCode(b)).join('');
};

describe('a format writes through the cell writer', () => {
  it('writes start, the colors of a red-on-blue row, its character and end', async () => {
    expect(await write(1, 1, [cell('A', 1, 4)])).toBe('<|3144A>');
  });

  it('calls lineEnd once between two rows, and the second row says its colors again', async () => {
    expect(await write(1, 2, [cell('A', 1, 4), cell('B', 1, 4)])).toBe('<|3144A/|3144B>');
  });

  it.each([[256], [1.5], [-1]])('out.bytes(%j) is a FormatError at out', async (n) => {
    await expect(write(1, 1, [cell('A', 1, 4)], WRITE({ start: (out) => out.bytes(n) }))).rejects.toThrow(expect.objectContaining({ field: 'out', constructor: FormatError }));
  });

  it('out.text of a character past 127 is a FormatError at out', async () => {
    const bad = () => new AnsiFile(1, 1, [cell('A', 1, 4)]).toBlob({ format: WRITE({ start: (out) => out.text('é') }), sauce: false });
    expect(bad).toThrow(expect.objectContaining({ field: 'out', constructor: FormatError }));
  });

  it('uses chars before CP437', async () => {
    expect(await write(1, 1, [cell('☺', 7, 0)], WRITE({ chars: { '☺': [0x41, 0x42] }, color: () => {} }))).toBe('<AB>');
  });

  it('writes a character in cannot as its lookalike, or ?', async () => {
    const w = WRITE({ cannot: '•░', color: () => {} });
    expect(await write(2, 1, [cell('•', 7, 0), cell('░', 7, 0)], w)).toBe('<∙?>'.replace('∙', '\xf9'));
  });

  it("a character whose lookalike is in cannot is written as ?, the byte the dialog's list shows", async () => {
    const w = WRITE({ cannot: '█', color: () => {} });
    const cells = [cell('◘', 7, 0), cell('█', 7, 0)];
    expect(await write(2, 1, cells, w)).toBe('<??>');
    expect([...AnsiFile.unmappable(cells, formatByte(w))]).toEqual([['◘', { count: 1, as: '?' }], ['█', { count: 1, as: '?' }]]);
  });

  it('a cga format with UTF-8 text gets 30-37, not 38;5;n', async () => {
    const seen = [];
    const w = WRITE({ text: 'utf8', color: (out, codes) => seen.push(codes) });
    expect(await write(1, 1, [cell('é', 1, 4)], w)).toBe('<\xc3\xa9>');
    expect(seen).toEqual([[31, 44]]);
  });

  it('hands out frozen info', async () => {
    let info, line;
    await write(1, 2, [cell('A', 1, 4), cell('B', 1, 4)], WRITE({ start: (out, i) => { info = i; }, lineEnd: (out, i) => { line = i; } }), { iceColors: false });
    expect([info.cols, info.rows, info.iceColors, info.sauce, Object.isFrozen(info)]).toEqual([1, 2, false, false, true]);
    expect(line.row).toBe(0);
  });

  it('calls start, color, lineEnd and end as plain functions: this is undefined', async () => {
    const seen = [];
    await write(1, 2, [cell('A', 1, 4), cell('B', 1, 4)], WRITE({
      start() { seen.push(['start', this]); },
      color() { seen.push(['color', this]); },
      lineEnd() { seen.push(['lineEnd', this]); },
      end() { seen.push(['end', this]); },
    }));
    expect(seen).toEqual([['start', undefined], ['color', undefined], ['lineEnd', undefined], ['color', undefined], ['end', undefined]]);
  });

  it("color's info.row is the row being written, end's the last, and every info carries the options", async () => {
    const seen = [];
    const at = (hook) => (out, ...rest) => { const info = rest.at(-1); seen.push([hook, info.row, info.options.tight, Object.isFrozen(info)]); };
    await write(1, 3, [cell('A', 1, 4), cell('B', 1, 4), cell('C', 1, 4)], WRITE({ start: at('start'), color: at('color'), lineEnd: at('lineEnd'), end: at('end') }), { options: { tight: true } });
    expect(seen).toEqual([
      ['start', 0, true, true], ['color', 0, true, true], ['lineEnd', 0, true, true], ['color', 1, true, true],
      ['lineEnd', 1, true, true], ['color', 2, true, true], ['end', 2, true, true],
    ]);
  });

  it('a SAUCE record has file type 0 for ascii and 1 for ansi, data type 1', async () => {
    for (const [sauce, fileType] of [['ascii', 0], ['ansi', 1]]) {
      const blob = new AnsiFile(1, 1, [cell('A', 7, 0)]).toBlob({ format: WRITE({ sauce }), sauce: null });
      const record = readSauce(new Uint8Array(await blob.arrayBuffer()));
      expect([record.dataType, record.fileType]).toEqual([1, fileType]);
    }
  });
});

describe('formatByte', () => {
  it('is the CP437 byte unless the character is in cannot, and the first byte of chars', () => {
    const byteOf = formatByte(WRITE({ cannot: 'x', chars: { '☺': [1, 0x41] } }));
    expect([byteOf('a'), byteOf('x'), byteOf('☺'), byteOf('€')]).toEqual([0x61, null, 1, null]);
  });
});
