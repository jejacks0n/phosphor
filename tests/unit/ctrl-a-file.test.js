// Reading a Synchronet Ctrl-A file (.msg, and an .asc that holds its codes) into cells, through the official Synchronet
// plugin's format (plugins/synchronet), read as an install reads it: claims asked first, then the file read through it.
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { extensionOf, readArtFile } from '../../src/lib/ArtFile.js';
import { readScript } from '../../src/plugins/script.js';
import { Sauce } from '../../src/lib/Sauce.js';
import { PALETTES } from '../../src/lib/ColorUtils.js';
import { locale } from '../../src/i18n/index.js';

const format = readScript({ default: (await import('../../plugins/synchronet/synchronet.js')).default }, 3).formats[0];
afterEach(() => { locale.value = 'en'; });
const A = '\x01';
const cp = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
// What its claims says of a file: true, false or words, in the language Phosphor is shown in.
const claims = (bytes, name) => format.claims({ bytes, name, extension: extensionOf(name), language: locale.value });
// A file opened as Phosphor opens it with the plugin on: through the format when it claims it, else Phosphor's own way.
const open = (bytes, name) => {
  const answer = claims(bytes, name);
  if (typeof answer === 'string') throw Object.assign(new Error(answer), { userMessage: answer });
  return readArtFile(bytes, name, undefined, answer ? format : null);
};
const isCtrlA = (bytes, name) => claims(bytes, name) === true;
const read = (text, name = 'a.msg') => open(cp(text), name);
const at = (art, col, row = 0) => art.cells[row * art.cols + col];
const text = (art, row = 0) => art.cells.slice(row * art.cols, (row + 1) * art.cols).map((c) => c.char).join('');
const cga = (i) => PALETTES.cga[i].hex.toLowerCase();
const error = (fn) => { try { fn(); } catch (e) { return e; } assert.fail('did not throw'); };
const withSauce = (body, cols, opts = {}) => new Sauce({ cols, rows: 1 }, opts).appendTo(cp(body));

test('a .msg is always Ctrl-A; an .asc is when its codes say so, wherever they are', () => {
  assert.deepEqual(format.extensions, ['msg', 'asc']);
  assert.equal(isCtrlA(cp('plain'), 'WELCOME.MSG'), true);
  assert.equal(isCtrlA(cp('plain'), 'a.msg'), true);
  assert.equal(isCtrlA(cp(`${A}rred`), 'a.asc'), true);                    // a color code
  assert.equal(isCtrlA(cp(`@TRUNCATE@${A}l${A}chi`), 'a.asc'), true);      // not at the start
  assert.equal(isCtrlA(cp(`x${A}(y${A})z`), 'a.asc'), true);               // gates alone: every byte 1 before a named code
  assert.equal(isCtrlA(cp(`${A}(x${A} y`), 'a.asc'), false); // a named code and one that isn't: not every byte 1 is before a named code
  assert.equal(isCtrlA(cp('plain text'), 'a.asc'), false);
  assert.equal(isCtrlA(cp(`${A} smile ${A}`), 'a.asc'), false);            // a ☺ before a space, and one at the end
  assert.equal(isCtrlA(withSauce('plain', 0x5201), 'a.asc'), false);       // the record's width is byte 1 then 'R': not a code
  for (const name of ['a.ans', 'a.txt', 'a.nfo']) assert.equal(isCtrlA(cp(`${A}rred`), name), false);
  // Plain art's ☺ before a line end, another ☺ or a block isn't a code, nor is one printable code alone.
  for (const plain of [`a${A}\r\nb`, `a${A}\nb`, `a${A}${A}b`, `a${A}\xdbb`, `ok ${A})`]) assert.equal(isCtrlA(cp(plain), 'a.asc'), false, JSON.stringify(plain));
  assert.equal(text(read(`a${A}\xdbb`, 'a.asc')), 'a☺█b');
});

test('an .asc with no Ctrl-A code reads as it always did, a ☺ staying a ☺', () => {
  const art = read(`hi ${A} there\r\nbye`, 'a.asc');
  assert.equal(art.note, '');
  assert.equal(art.cols, 10); // its widest line, not 80
  assert.equal(text(art), 'hi ☺ there');
});

test('a mail program\'s .msg is refused, not opened as art', () => {
  const ole = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
  assert.equal(error(() => open(ole, 'mail.msg')).userMessage, 'mail.msg is a mail message, not a Synchronet file.');
  locale.value = 'fr';
  assert.equal(claims(ole, 'mail.msg'), 'mail.msg est un message e-mail, pas un fichier Synchronet.');
});

test('a Ctrl-A file wraps at 80, or at its SAUCE width', () => {
  assert.deepEqual([read('x'.repeat(81)).cols, read('x'.repeat(81)).rows], [80, 2]);
  assert.equal(read(`${A}r${'x'.repeat(81)}`, 'a.asc').cols, 80);
  const wide = open(withSauce('x'.repeat(100), 100), 'a.msg');
  assert.deepEqual([wide.cols, wide.rows], [100, 1]);
});

test('a letter sets the foreground, a digit the background, H bright, N everything off', () => {
  const art = read(`${A}r${A}4a${A}hb${A}gc${A}nd`);
  assert.deepEqual([at(art, 0).fg, at(art, 0).bg], [cga(1), cga(4)]);  // red on blue
  assert.deepEqual([at(art, 1).fg, at(art, 1).bg], [cga(9), cga(4)]);  // bright red
  assert.deepEqual([at(art, 2).fg, at(art, 2).bg], [cga(10), cga(4)]); // a letter keeps bright and the background
  assert.deepEqual([at(art, 3).fg, at(art, 3).bg], [cga(7), cga(0)]);  // gray on black
  assert.equal(text(art).trimEnd(), 'abcd');
  assert.equal(art.palette, 'cga');
});

test('every color letter and digit, either case, in ANSI\'s order', () => {
  [...'KRGYBMCW'].forEach((letter, i) => {
    for (const code of [letter, letter.toLowerCase()]) assert.equal(at(read(`${A}${code}x`), 0).fg, cga(i), code);
    assert.equal(at(read(`${A}${i}x`), 0).bg, cga(i), String(i));
  });
});

test('I and E both give a bright background; E turns iCE colors on whatever SAUCE says, I alone leaves them off', () => {
  const blink = read(`${A}4${A}ix`), bright = read(`${A}4${A}ex`);
  assert.deepEqual([at(blink, 0).bg, at(bright, 0).bg], [cga(12), cga(12)]);
  assert.deepEqual([blink.iceColors, bright.iceColors, read('plain').iceColors], [false, true, true]);
  const off = (body) => open(withSauce(body, 80, { flags: 2 }), 'a.msg'); // a record with iCE colors off
  assert.equal(off(`${A}4${A}ex`).iceColors, true);
  assert.equal(off('plain').iceColors, false);
});

test('+ and - keep and bring back the colors; - and _ are N only with something to turn off; F is bright, f nothing', () => {
  const art = read(`${A}r${A}+${A}g${A}4a${A}-b${A}-c${A}h${A}_d${A}1${A}_e${A}n${A}Ff${A}n${A}fg${A}h${A}-h`);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((c) => at(art, c).fg), [2, 1, 1, 9, 7, 15, 7, 7].map(cga));
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((c) => at(art, c).bg), [4, 0, 0, 0, 0, 0, 0, 0].map(cga));
});

test('a high byte moves the cursor right by the byte less 127', () => {
  const art = open(Uint8Array.from([0x61, 1, 0x80, 0x62, 1, 0x83, 0x63]), 'a.msg'); // a, right 1, b, right 4, c
  assert.equal(text(art).trimEnd(), 'a b    c');
});

test('/ is a newline mid-line, takes the wrap at the last column, and does nothing at a line\'s start', () => {
  const art = read(`ab${A}/cd${A}/${A}/${'x'.repeat(80)}${A}/ef`);
  assert.equal(art.rows, 4);
  assert.deepEqual([0, 1, 3].map((r) => text(art, r).trimEnd()), ['ab', 'cd', 'ef']);
  assert.equal(text(art, 2), 'x'.repeat(80));
});

test('? is / and one more newline; \\ is nothing', () => {
  const art = read(`ab${A}?c${A}\\d`);
  assert.equal(art.rows, 3);
  assert.equal(text(art, 2).trimEnd(), 'cd');
});

test('< steps back, [ returns, ] goes down a line in place, \' goes home', () => {
  const art = read(`abc${A}<X${A}[Y${A}]Z${A}'H`);
  assert.deepEqual([text(art, 0).trimEnd(), text(art, 1).trimEnd()], ['HbX', ' Z']);
});

test('L clears the screen, > the rest of the line, J the rest of the screen', () => {
  assert.equal(text(read(`junk${A}Lab`)).trimEnd(), 'ab');
  assert.equal(text(read(`abcd${A}[ab${A}>`)).trimEnd(), 'ab');
  const art = read(`abcd\r\nefgh\r\nijkl${A}'${A}]e${A}J`);
  assert.deepEqual([0, 1, 2].map((r) => text(art, r).trimEnd()), ['abcd', 'e', '']); // the height stays
});

test('A is a ☺, uppercase Z ends the file, lowercase z doesn\'t', () => {
  assert.equal(text(read(`a${A}Ab${A}zc${A}Zd`)).trimEnd(), 'a☺bc');
});

test('Ctrl-A Z, then a SAUCE record: the record is read and none of it shows', () => {
  const art = open(withSauce(`ab${A}Z`, 40, { title: 'Menu' }), 'a.msg');
  assert.deepEqual([art.cols, art.rows, art.sauce.title], [40, 1, 'Menu']);
  assert.equal(text(art).trimEnd(), 'ab');
  // With no Ctrl-A Z before it, the record still isn't read: its DataType and FileType are two byte 1s, an access code if it were.
  assert.equal(open(withSauce('ab', 40), 'a.msg').note, '');
});

test('codes a drawing can\'t keep are left out and counted by kind, the text after them reading on', () => {
  const art = read(`a${A}pb${A}q${A},${A};${A}.c${A}d${A}td${A}\x02e${A}!${A})f${A}~g${A}\`h${A}"menu.asc\r\ni${A}u${A}V${A}xj${A}s${A}=k`);
  assert.deepEqual([text(art, 0).trimEnd(), text(art, 1).trimEnd()], ['abcdefgh', 'ijk']);
  assert.equal(art.note, 'Left out 2 pauses, 3 delays, 2 dates or times, 3 access codes, 2 hot spots, 1 included file, 3 colors of the board\'s own, and 2 other codes, which a drawing can\'t keep. An export won\'t have them.');
});

test('@-codes stay as typed text and are counted, in a Ctrl-A file alone', () => {
  const art = read(`@TRUNCATE@${A}cRead @MessagesNoun@ @POS:29@ a@b and @ alone @BBS-L....@`);
  assert.equal(art.note, '4 @-codes are shown as text.');
  assert.ok(text(art).startsWith('@TRUNCATE@Read @MessagesNoun@ @POS:29@'));
  const plain = read('@USER@', 'a.asc');
  assert.equal(plain.note, '');
  // A board's own rule: a letter, then anything but white space up to the closing @.
  for (const code of ['@INCLUDE:%zmenu/head.asc@', '@IFSEC=ars@']) assert.equal(read(`x${code}`).note, '1 @-code is shown as text.', code);
  for (const notCode of ['@ alone @', 'a @5@ b']) assert.equal(read(notCode).note, '', notCode);
});

test('a file cut short mid-code opens with what came before', () => {
  assert.equal(text(read(`ab${A}`)).trimEnd(), 'ab');
  assert.equal(text(read(`ab${A}"menu`)).trimEnd(), 'ab');
});

test('a file of codes alone has no art', () => {
  assert.equal(error(() => read(`${A}l${A}n${A}p`)).userMessage, 'There\'s no art in this file.');
});

test('codes that do nothing aren\'t left out, and a BinaryText says nothing was', () => {
  assert.equal(read(`a${A}z${A}\\${A}f${A}-${A}_${A}+b`).note, '');
  assert.equal(read(`${A}s${A}pa${A}~`).note, 'Left out 1 pause, 1 hot spot, and 1 other code, which a drawing can\'t keep. An export won\'t have them.'); // in the kinds' order
  const bin = readArtFile(Uint8Array.from({ length: 320 }, (_, i) => (i % 2 ? 7 : 65)), 'a.bin'); // one row of 160, no record
  assert.equal(bin.note, '');
});

test('a code\'s own characters are never counted as an @-code', () => {
  assert.ok(!read(`x${A}@AB@ y`).note.includes('@-code'));            // an access code, then plain text
  assert.equal(read(`x${A}"@NOT@\r\ny @USER@`).note.endsWith('1 @-code is shown as text.'), true); // an included file's name isn't shown
});

test('the note names what was left out by kind, and counts the @-codes', () => {
  assert.equal(read('plain').note, '');
  assert.equal(read(`a${A},`.repeat(16) + `${A}!`).note,
    'Left out 16 delays and 1 access code, which a drawing can\'t keep. An export won\'t have them.');
  assert.equal(read('@A@ '.repeat(14)).note, '14 @-codes are shown as text.');
  assert.equal(read(`a${A}p @USER@`).note,
    'Left out 1 pause, which a drawing can\'t keep. An export won\'t have it. 1 @-code is shown as text.');
});

test('in French, the note and its counts are French, the list joined as French joins one', () => {
  locale.value = 'fr';
  assert.equal(read(`a${A},`.repeat(16) + `${A}!`).note,
    'Le dessin ne garde pas : 16 délais et 1 code d\'accès. Un export ne les aura pas.');
  assert.equal(read(`a${A}p @USER@`).note,
    'Le dessin ne garde pas : 1 pause. Un export ne l\'aura pas. 1 code @ est affiché comme du texte.');
  assert.equal(read(`a${A}pb${A}q${A},${A}d${A}!${A}~g${A}"x\r\nh${A}u${A}s @A@ @B@`).note,
    'Le dessin ne garde pas : 2 pauses, 1 délai, 1 date ou heure, 1 code d\'accès, 1 zone cliquable, 1 fichier inclus, 1 couleur propre au BBS et 1 autre code. Un export ne les aura pas. 2 codes @ sont affichés comme du texte.');
});

// - and _ turn colors off only with something to turn off: blink, a background other than the basic black (one set by
// 100 to 107, 38 or 48 is), or for -, bold. Ctrl-A's own codes and a file's escape codes alike.
test('- and _ reset after an escape code\'s bright or true-color background, and keep a foreground alone', () => {
  const ESC = '\x1b';
  const colors = (art) => [0, 1].map((c) => [at(art, c).fg, at(art, c).bg]);
  const black = cga(0), gray = cga(7);
  assert.deepEqual(colors(read(`${ESC}[31ma${A}_b`)), [[cga(1), black], [cga(1), black]]);              // nothing to turn off
  assert.deepEqual(colors(read(`${ESC}[31;101ma${A}_b`)), [[cga(1), cga(9)], [gray, black]]);           // a bright background
  assert.deepEqual(colors(read(`${ESC}[31;48;2;1;2;3ma${A}-b`)), [[cga(1), '#010203'], [gray, black]]); // a true color one
  assert.deepEqual(colors(read(`${ESC}[1;31ma${A}_b`)), [[cga(9), black], [cga(9), black]]);            // _ keeps bold
  assert.deepEqual(colors(read(`${ESC}[1;31ma${A}-b`)), [[cga(9), black], [gray, black]]);              // - doesn't
});
