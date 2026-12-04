// Reading a Synchronet Ctrl-A file (.msg, and an .asc that holds its codes) into cells, through the official Synchronet
// plugin's format (plugins/synchronet), read as an install reads it: claims asked first, then the file read through it.
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { codesNote, extensionOf, readArtFile } from '../../src/lib/ArtFile.js';
import { readScript } from '../../src/plugins/script.js';
import { Sauce } from '../../src/lib/Sauce.js';
import { PALETTES } from '../../src/lib/ColorUtils.js';
import { FormatError, isAppError } from '../../src/lib/Terminal.js';
import { countAll, typedCodesIn } from '../../src/lib/codes.js';
import { goodCodeText } from '../../src/lib/codeCheck.js';
import { locale } from '../../src/i18n/index.js';

const format = readScript({ default: (await import('../../plugins/synchronet/synchronet.js')).default }, 4).formats[0];
// Synchronet 1.0, a level 3 plugin, as it was before level 4: what someone who hasn't updated it still has.
const format10 = readScript({ default: (await import('../fixtures/plugins/synchronet-1.0/synchronet.js')).default }, 3).formats[0];
afterEach(() => { locale.value = 'en'; });
const A = '\x01';
const cp = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
// What its claims says of a file: true, false or words, in the language Phosphor is shown in.
const claims = (bytes, name) => format.claims({ bytes, name, extension: extensionOf(name), language: locale.value });
// A file opened as Phosphor opens it with the plugin on: through the format when it claims it, else Phosphor's own way.
const open = (bytes, name, opts) => {
  const answer = claims(bytes, name);
  if (typeof answer === 'string') throw Object.assign(new Error(answer), { userMessage: answer });
  return readArtFile(bytes, name, undefined, answer ? format : null, opts);
};
const isCtrlA = (bytes, name) => claims(bytes, name) === true;
// Every record the reader gives passes the check a drawing's records pass, so it's written back and read as itself.
const read = (text, name = 'a.msg', opts) => {
  const art = open(cp(text), name, opts);
  for (const [key, record] of Object.entries(art.codes)) assert.ok(goodCodeText(record.text), `${key}: ${record.text}`);
  return art;
};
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
  assert.deepEqual(open(withSauce('ab', 40), 'a.msg').codes, {});
});

test('the text after codes a drawing can\'t hold as cells reads on, and the format says nothing of them', () => {
  const art = read(`a${A}pb${A}q${A},${A};${A}.c${A}d${A}td${A}\x02e${A}!${A})f${A}~g${A}\`h${A}"menu.asc\r\ni${A}u${A}V${A}xj${A}s${A}=k`);
  assert.deepEqual([text(art, 0).trimEnd(), text(art, 1).trimEnd()], ['abcdefgh', 'ijk']);
  assert.equal(art.note, ''); // Phosphor says what was kept
});

// The @-codes in the cells read, as the drawing counts them (typedCodesIn).
const typed = (art) => typedCodesIn(art.cells, art.cols).length;

test('@-codes are records laid out as a board prints them, and typed text when they aren\'t read', () => {
  const line = `@TRUNCATE@${A}cRead @MessagesNoun@ @POS:29@ a@b and @ alone @BBS-L....@`;
  assert.deepEqual(read(line).codes, {
    '0,0': { text: '@TRUNCATE@' }, '5,0': { text: '@MessagesNoun@' }, '14,0': { text: '@POS:29@' }, '45,0': { text: '@BBS-L....@' },
  });
  const asText = read(line, 'a.msg', { atCodes: false });
  assert.equal(typed(asText), 4);
  assert.ok(text(asText).startsWith('@TRUNCATE@Read @MessagesNoun@ @POS:29@'));
  // A board's own rule: a letter, then anything but white space up to the closing @.
  for (const code of ['@INCLUDE:%zmenu/head.asc@', '@IFSEC=ars@']) assert.deepEqual(Object.values(read(`x${code}`).codes), [{ text: code }], code);
  for (const notCode of ['@ alone @', 'a @5@ b']) assert.deepEqual(read(notCode).codes, {}, notCode);
});

test('a file cut short mid-code opens with what came before', () => {
  assert.equal(text(read(`ab${A}`)).trimEnd(), 'ab');
  assert.equal(text(read(`ab${A}"menu`)).trimEnd(), 'ab');
});

test('a file of codes alone has no art', () => {
  assert.equal(error(() => read(`${A}l${A}n${A}p`)).userMessage, 'There\'s no art in this file.');
});

test('codes that do nothing aren\'t kept, and a BinaryText has no codes', () => {
  assert.deepEqual(read(`a${A}z${A}\\${A}f${A}-${A}_${A}+b`).codes, {});
  const bin = readArtFile(Uint8Array.from({ length: 320 }, (_, i) => (i % 2 ? 7 : 65)), 'a.bin'); // one row of 160, no record
  assert.deepEqual([bin.codes, bin.animates], [{}, false]);
});

test('Phosphor\'s note on opening is said when there\'s something to say: codes kept or typed, left out, or a screen that animates', () => {
  const none = { kept: 0, typed: 0, cleared: 0, over: 0, animates: false };
  assert.equal(codesNote(none, 'edit'), '');
  assert.equal(codesNote({ ...none, typed: 5 }, 'picture'), ''); // an image's @-codes stay its text
  for (const [count, choice] of [[{ typed: 1 }, 'base'], [{ cleared: 1 }, 'edit'], [{ over: 1 }, 'edit'], [{ animates: true }, 'edit'], [{ kept: 1 }, 'picture'], [{ cleared: 1 }, 'add']]) {
    assert.notEqual(codesNote({ ...none, ...count }, choice), '', choice);
  }
  // The counts it gives: the kept and typed together, each left out apart, and all of them for an image or a file added.
  const says = (count) => new RegExp(`\\b${count}\\b`);
  assert.match(codesNote({ ...none, kept: 9, typed: 5 }, 'edit'), says(14));
  const left = { ...none, kept: 2, cleared: 4, over: 3 };
  for (const count of [2, 4, 3]) assert.match(codesNote(left, 'edit'), says(count));
  for (const choice of ['picture', 'add']) assert.match(codesNote(left, choice), says(9), choice);
});

test('a code\'s own characters are never counted as an @-code', () => {
  const access = `x${A}@AB@ y`, include = `x${A}"@NOT@\r\ny @USER@`; // an access code, then plain text; an included file's name isn't shown
  assert.deepEqual([access, include].map((line) => typed(read(line, 'a.msg', { atCodes: false }))), [0, 1]);
  // laid out, the same: only @USER@ is met and kept
  assert.deepEqual([access, include].map((line) => read(line).found.at.count), [0, 1]);
  assert.deepEqual(read(include).codes, { '1,0': { text: '^A"@NOT@' }, '2,1': { text: '@USER@' } });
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

test('the codes a drawing can\'t hold as cells are kept, each before the cell the cursor was on', () => {
  assert.deepEqual(read(`ab${A},cd${A}P`).codes, { '2,0': { text: '^A,' }, '4,0': { text: '^AP' } });
  assert.deepEqual(read(`${A},${A},${A},N`).codes, { '0,0': { text: '^A,^A,^A,' } }); // nothing between them: one record, at the run's start
  assert.deepEqual(read(`${A}\x04S${A}"tide.msg\r\nx`).codes, { '0,0': { text: '^A^D' }, '1,0': { text: '^A"tide.msg' } });
  assert.deepEqual(read(`${A}\`M`).codes, { '0,0': { text: '^A`' } });
  assert.deepEqual(read(`a${A}Ub${A}tc`).codes, { '1,0': { text: '^AU' }, '2,0': { text: '^At' } }); // the board's own colors, a time
  assert.deepEqual(read(`${A}Rred${A}N${A}[x`).codes, {}); // colors and cursor codes become the picture
  assert.deepEqual(read('hi', 'a.asc').codes, {});
});

test('a code\'s place at a pending wrap is the start of the next row, and past the art it\'s the end of the screen', () => {
  assert.deepEqual(read(`${'x'.repeat(80)}${A},z`).codes, { '0,1': { text: '^A,' } });
  assert.deepEqual(read(`ab\r\n${A}P`).codes, { '0,1': { text: '^AP' } }); // one row of art: row 1 is after the last
  assert.deepEqual(read(`ab\r\n\r\n\r\n${A}P${A},`).codes, { '0,1': { text: '^AP^A,' } });
});

test('a clear takes the codes before it, and what\'s over the limits is left out, both counted', () => {
  for (const clear of [`${A}L`, '\x1b[2J']) {
    const cleared = read(`a${A},b${clear}c${A}P`);
    assert.deepEqual([cleared.codes, cleared.codesLeft], [{ '1,0': { text: '^AP' } }, { cleared: 1, over: 0 }], clear);
  }
  const many = read(`x${A},`.repeat(5000));
  assert.ok(JSON.stringify(many.codes).length <= 16 * 1024);
  assert.ok(many.codesLeft.over > 0);
  assert.equal(countAll(many.codes) + many.codesLeft.over, 5000);
  assert.deepEqual(many.codes['1,0'], { text: '^A,' }); // the first are the ones kept
  const long = read(`${A}"${'n'.repeat(300)}\r\nx`);
  assert.deepEqual([long.codes, long.codesLeft], [{}, { cleared: 0, over: 1 }]);
});

test('a hot spot at a place another code comes to later stays last, before its character; a second, or one too many, is left out', () => {
  const stepped = read(`top row here\r\nabc${A}\`M${A}<${A},Xdef`); // the cursor steps back onto the hot spot's cell
  assert.deepEqual([stepped.codes, stepped.codesLeft], [{ '3,1': { text: '^A,^A`' } }, { cleared: 0, over: 0 }]);
  assert.deepEqual(read(`${A}"tide.msg${A}\`M`).codes, { '0,0': { text: '^A"tide.msg^A`' } }); // the other code read by what follows it
  const twice = read(`abc${A}\`M${A}<${A}\`X`);
  assert.deepEqual([twice.codes, twice.codesLeft], [{ '3,0': { text: '^A`' } }, { cleared: 0, over: 1 }]);
  const long = read(`${A}"${'n'.repeat(200)}${A}"${'m'.repeat(100)}\r\nx`); // 203 characters, then 103 more at one place
  assert.deepEqual([long.codes, long.codesLeft], [{ '0,0': { text: `^A"${'n'.repeat(200)}` } }, { cleared: 0, over: 1 }]);
  assert.deepEqual(read(`ab${A}\x1acd`).codes, {}); // byte 26 ends the art: no ^A^Z
});

test('a file animates when it waits and writes over what it drew', () => {
  assert.equal(read(`|${A},${A}<\\${A},${A}<-`).animates, true);
  assert.equal(read(`ab${A},cd`).animates, false); // a wait alone
  assert.equal(read(`ab${A}<c`).animates, false); // written over, with no wait
  assert.equal(read(`ab${A}>cd${A},`).animates, false); // an erase's blanks aren't drawn
  assert.equal(read(`${A}4${A}> Main Menu${A}N\r\nline two${A},`).animates, false); // a colored bar, with a wait after it
  assert.equal(read(`junk${A}Lab${A},`).animates, false); // a clear takes what was drawn
});

test('Synchronet 1.0, a level 3 plugin, keeps nothing: its codes are left out, as its note says', () => {
  const old = (text) => readArtFile(cp(text), 'a.msg', undefined, format10);
  const art = old(`a${A}pb${A},c`);
  assert.deepEqual([art.codes, art.codesLeft, art.animates], [{}, { cleared: 0, over: 0 }, false]);
  assert.equal(art.note, 'Left out 1 pause and 1 delay, which a drawing can\'t keep. An export won\'t have them.');
  assert.equal(text(art).trimEnd(), 'abc');
  assert.equal(old(`|${A},${A}<\\`).animates, false); // it can't say it waits
  assert.deepEqual(read(`a${A}pb${A},c`).codes, { '1,0': { text: '^Ap' }, '2,0': { text: '^A,' } }); // 1.1 keeps the same file's
});

// A format of one code, byte 1 and the byte after it, kept as `keep` is called; at `level`.
const keeping = (keep, { level = 4, last = (at) => at + 1, text = 'cp437', begin } = {}) => readScript({ default: { formats: [{
  id: 'k', name: 'K', extensions: ['kk'], read: { text, width: 80, starts: [1], begin, code: (file, at) => { keep(file.terminal, at); return last(at); } },
}] } }, level).formats[0];
const kept = (keep, options, body = `a${A},b`) => readArtFile(new TextEncoder().encode(body), 'a.kk', undefined, keeping(keep, options));

test('a level 3 format\'s terminal has no keep: calling it is the plugin\'s own failure, not Phosphor\'s', () => {
  const failed = error(() => kept((term, at) => term.keep(at, at + 1), { level: 3 }));
  assert.ok(failed instanceof TypeError && !isAppError(failed));
  assert.deepEqual(kept((term, at) => term.keep(at, at + 1)).codes, { '1,0': { text: '^A,' } });
});

test('the counts a read gives are its own: a terminal a plugin kept past the read changes none of them', () => {
  let terminal;
  const art = kept((term, at) => term.keep(at, at + 1), { begin: (file) => { terminal = file.terminal; } });
  terminal.clearScreen();
  assert.deepEqual([art.codes, art.codesLeft], [{ '1,0': { text: '^A,' } }, { cleared: 0, over: 0 }]);
});

test('keep takes the characters of the code being read alone, in order, as whole numbers', () => {
  for (const [why, keep, options] of [
    ['before the code', (term, at) => term.keep(at - 1, at + 1)],
    ['past what the code took', (term, at) => term.keep(at, at + 2)],
    ['past what the code answered it took', (term, at) => term.keep(at, at + 1), { last: (at) => at }],
    ['in a code that answers the art ends there', (term, at) => term.keep(at, at + 1), { last: () => -1 }],
    ['reversed', (term, at) => term.keep(at + 1, at)],
    ['not whole numbers', (term, at) => term.keep(at, at + 0.5)],
    ['a number as text', (term, at) => term.keep(String(at), at + 1)],
    ['no end', (term, at) => term.keep(at)],
    ['outside code', () => {}, { begin: (file) => file.terminal.keep(0, 0) }],
  ]) {
    const failed = error(() => kept(keep, options));
    assert.ok(failed instanceof FormatError && failed.field === 'terminal', why);
  }
  // A code that kept something and answers what isn't an index is a failure at code, as one that kept nothing is.
  assert.equal(error(() => kept((term, at) => term.keep(at, at + 1), { last: (at) => at + 0.5 })).field, 'code');
  // Read as UTF-8, a character is kept by its code point, which has to be one byte's.
  assert.deepEqual(kept((term, at) => term.keep(at, at + 1), { text: 'utf8' }, `é${A},b`).codes, { '1,0': { text: '^A,' } });
  assert.equal(error(() => kept((term, at) => term.keep(at, at + 1), { text: 'utf8' }, `é${A}中b`)).field, 'terminal');
});
