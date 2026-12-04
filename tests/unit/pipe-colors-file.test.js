// Reading pipe colors (|07, |16) in a text-art file: found and counted always, read as colors only when asked; and a file
// a format claimed on one of Phosphor's own extensions, read plain when asked (readArt).
import { afterEach, expect, test } from 'vitest';
import { t } from '@/i18n';
import { readArtFile } from '../../src/lib/ArtFile.js';
import { PALETTES } from '../../src/lib/ColorUtils.js';
import { scanKinds } from '../../src/lib/codes.js';
import { countColorCodes } from '../../src/lib/colorCodes.js';
import { readArt } from '../../src/plugins/formats.js';
import { readScript } from '../../src/plugins/script.js';
import { allOf, registerScript, unregisterScript } from '../../src/plugins/solvers.js';

const read = (text, name = 'a.asc', opts) => readArtFile(new TextEncoder().encode(text), name, undefined, null, opts);
const CGA = PALETTES.cga.map((c) => c.hex.toLowerCase());
const chars = (art) => art.cells.map((c) => c.char).join('');
const A = '\x01';
const cp = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const synchronet = readScript({ default: (await import('../../plugins/synchronet/synchronet.js')).default }, 4);

// The Synchronet plugin on, as readArt finds it: registered, and a plugin store with it enabled and loaded.
afterEach(() => unregisterScript('phosphor.synchronet'));
const withSynchronet = () => {
  registerScript('phosphor.synchronet', 'hash', synchronet);
  return {
    off: false, problems: {}, ready: () => Promise.resolve(),
    plugins: [{ id: 'phosphor.synchronet', enabled: true }],
    formats: Object.fromEntries(allOf('formats').map(([ref, pluginId, { name }, index]) => [ref, { pluginId, name, index }])),
  };
};
const opened = (text, name, plugins, options) => readArt(new File([cp(text)], name), undefined, plugins, options);

test('a file opens the same with pipe colors in it, and says how many it found', () => {
  const art = read('|01A|04B|17C');
  expect([art.cols, art.cells.map((c) => c.char).join(''), art.colorCodes]).toEqual([12, '|01A|04B|17C', '']);
  expect(art.found.pipeColors).toEqual({ count: 3, samples: ['|01', '|04', '|17'] });
  expect(art.reads).toEqual({ pipeColors: false, plain: false, atCodes: false });
});

test('read as pipe colors they color the art in DOS order and take no room', () => {
  const art = read('|01A|04B|17C|09D|25E', 'a.asc', { pipeColors: true });
  expect(art.cols).toBe(5);
  expect(art.cells.map((c) => [c.char, c.fg, c.bg])).toEqual([
    ['A', CGA[4], CGA[0]], ['B', CGA[1], CGA[0]], ['C', CGA[1], CGA[4]], ['D', CGA[12], CGA[4]], ['E', CGA[12], CGA[12]],
  ]);
  expect(art.colorCodes).toBe('0,0|01 1,0|04 2,0|17 3,0|09 4,0|25');
  expect([art.found.pipeColors.count, art.colorsOver, art.iceColors]).toEqual([5, 0, false]); // a bright background is kept as blink
});

test('a lone bar, a bar and one digit, and a bar and a letter are characters', () => {
  const art = read('| |1x |a1', 'a.asc', { pipeColors: true });
  expect([chars(art), art.colorCodes]).toEqual(['| |1x |a1', '']);
});

test('32 to 99 are taken and change nothing', () => {
  const art = read('|32A', 'a.asc', { pipeColors: true });
  expect(art.cells.map((c) => [c.char, c.fg, c.bg])).toEqual([['A', CGA[7], CGA[0]]]);
  expect(art.colorCodes).toBe('0,0|32');
});

test('codes at one place join in the file\'s order', () => {
  expect(read('|16|07A', 'a.asc', { pipeColors: true }).colorCodes).toBe('0,0|16|07');
});

test('colors carry across a line end', () => {
  const art = read('|04A\nB', 'a.asc', { pipeColors: true });
  expect([art.cells[art.cols].char, art.cells[art.cols].fg]).toEqual(['B', CGA[1]]);
});

test('a code after a short row\'s text is in its tail; after the widest row\'s it\'s the next row\'s start; after the last it\'s the end', () => {
  expect(read('AB|07\nCDE', 'a.asc', { pipeColors: true }).colorCodes).toBe('2,0|07');
  expect(read('AB|07\nC', 'a.asc', { pipeColors: true }).colorCodes).toBe('0,1|07');
  const last = read('A|07', 'a.asc', { pipeColors: true });
  expect([last.colorCodes, last.rows]).toEqual(['0,1|07', 1]);
});

test('a pipe color the wrap would split is still counted', () => {
  const art = read('x'.repeat(79) + '|07y', 'a.ans');
  expect(art.found.pipeColors.count).toBe(1);
  expect(scanKinds(art.cells, art.cols).pipeColors.count).toBe(0);
});

test('the text kinds are found in the rows as read', () => {
  const { found } = read('%UN |PA {userName} @A@');
  expect([found.percent.count, found.mystic.count, found.enigma.count, found.at.count]).toEqual([1, 1, 1, 1]);
});

test('past 2,000 the rest aren\'t remembered', () => {
  const row = '|07A'.repeat(40);
  const text = Array.from({ length: 50 }, () => row).join('\n') + '\n' + '|07A'.repeat(39) + '|02A';
  const art = read(text, 'a.asc', { pipeColors: true });
  expect([countColorCodes(art.colorCodes), art.colorsOver]).toEqual([2000, 40]);
  expect(art.cells.at(-1)).toMatchObject({ char: 'A', fg: CGA[2] });
});

test('a cleared screen forgets the colors before it', () => {
  expect(read('|04A\x1b[2J|02B', 'a.asc', { pipeColors: true }).colorCodes).toBe('0,0|02');
});

test('an XBin or BinaryText finds and reads none', () => {
  const art = readArtFile(Uint8Array.from({ length: 320 }, (_, i) => (i % 2 ? 7 : '|07'.charCodeAt((i / 2) % 3))), 'a.bin', undefined, null, { pipeColors: true });
  expect([art.colorCodes, art.colorsOver, art.found, art.reads]).toEqual(['', 0, {}, { pipeColors: false, plain: false, atCodes: false }]);
});

test('an .asc a format took by its bytes reads plain when asked, and a .msg never does', async () => {
  const plugins = withSynchronet(), bytes = `${A}RA${A}GB`;
  const guessed = await opened(bytes, 'a.asc', plugins);
  expect([guessed.keptBy, guessed.guessed, guessed.cells[0].char]).toEqual([{ pluginId: 'phosphor.synchronet', formatId: 'ctrl-a' }, true, 'A']);
  const plain = await opened(bytes, 'a.asc', plugins, { plain: true });
  expect([plain.keptBy, plain.guessed, plain.cells[0].char, plain.reads]).toEqual([null, true, '☺', { pipeColors: false, plain: true, atCodes: false }]);
  const msg = await opened(bytes, 'a.msg', plugins, { plain: true });
  expect([msg.keptBy?.pluginId, msg.guessed]).toEqual(['phosphor.synchronet', false]);
  expect((await opened(bytes, 'a.asc', { ...plugins, plugins: [] })).guessed).toBe(false); // no format took it
});

test('a .msg read through the Synchronet plugin with pipe colors asked keeps its codes and its color list', async () => {
  const art = await opened(`${A}RA|01B${A}pC`, 'a.msg', withSynchronet(), { pipeColors: true });
  expect([art.cells[1].char, art.cells[1].fg, art.cells[2].char]).toEqual(['B', CGA[4], 'C']);
  expect([art.codes, art.colorCodes, art.reads]).toEqual([{ '2,0': { text: '^Ap' } }, '1,0|01', { pipeColors: true, plain: false, atCodes: true }]);
});

test('text that only looks like codes opens as it did', () => {
  const text = '|__| |12|34| 50%OFF {o}';
  const art = read(text);
  expect([chars(art), art.colorCodes]).toEqual([text, '']);
  expect(art.cells.every((c) => c.fg === CGA[7] && c.bg === CGA[0])).toBe(true);
});

// A file too big as it is, only for the room its pipe colors take as text: its refusal carries the art as it reads with
// them, for the size note to offer.
const refusal = (run) => {
  try { run(); } catch (error) { return error; }
  throw new Error('it opened');
};
const RULE = Array.from({ length: 80 }, (_, k) => `|${k % 2 ? '07' : '08'}-`).join(''); // 80 cells in 320 characters
const tooBig = (cols, rows) => t('document.artTooBig', { cols, rows, maxCols: 300, maxLines: '5,000', maxCells: '500,000' });

test('a file too wide only for its pipe colors is refused, with the art as it reads with them', () => {
  const error = refusal(() => read(`${RULE}\r\n|04Hi`));
  expect(error.userMessage).toBe(tooBig(301, 1));
  const art = error.pipeColored;
  expect([art.cols, art.rows, art.reads, art.found.pipeColors.count]).toEqual([80, 2, { pipeColors: true, plain: false, atCodes: false }, 81]);
  expect(chars(art).slice(0, 82)).toBe(`${'-'.repeat(80)}Hi`);
  expect(art.colorCodes.startsWith('0,0|08 1,0|07 2,0|08')).toBe(true);
  expect(art.cells[80].fg).toBe(CGA[1]); // |04, red in DOS order
});

test('a file with a width, too tall as its pipe colors wrap, is refused the same way', () => {
  const line = `${'|07'.repeat(27)}x`; // 82 characters: two rows of an .ans as text, one cell read as colors
  const error = refusal(() => read(`${line}\r\n`.repeat(2600), 'a.ans'));
  expect(error.userMessage).toBe(tooBig(80, 5200));
  expect([error.pipeColored.cols, error.pipeColored.rows]).toEqual([80, 2600]);
});

test('a refusal carries nothing when pipe colors wouldn\'t make it fit, or were read already', () => {
  expect(refusal(() => read('x'.repeat(301))).pipeColored).toBe(undefined); // none in it
  // read a second time only when a pipe color was met: the refusal counts them (pipes), none here, some in the rule
  expect([refusal(() => read('x'.repeat(301))).pipes, refusal(() => read(RULE)).pipes > 0]).toEqual([0, true]);
  expect(refusal(() => read(`|07${'x'.repeat(301)}`)).pipeColored).toBe(undefined); // too wide either way
  expect(refusal(() => read(RULE.repeat(4), 'a.asc', { pipeColors: true })).pipeColored).toBe(undefined); // 320 cells, read as colors already
  expect(refusal(() => read('', 'a.asc')).pipeColored).toBe(undefined); // refused for something else
});
