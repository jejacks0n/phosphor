// Synchronet's codes as plain text: caret notation, splitting a run, typed codes and the map of what's where.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { bytesOfCaret, caretOf, countAll, countCodes, hiddenCells, movedCode, splitCodes, typedCodes, typedCodesIn, withCode } from '../../src/lib/codes.js';

const b = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));

test('caret notation writes a control byte as ^ and its letter and a caret twice, and reads back to the same bytes', () => {
  assert.equal(caretOf(b('\x01,')), '^A,');
  assert.equal(caretOf([1, 4]), '^A^D');
  assert.equal(caretOf([1, 0x5e]), '^A^^');
  assert.equal(caretOf(b('\x01"tide.msg')), '^A"tide.msg');
  for (const text of ['^A,', '^A^D', '^A^^', '^A"tide.msg', '^A,^A,^A,', '^A`']) assert.equal(caretOf(bytesOfCaret(text)), text);
  assert.deepEqual([caretOf([27]), caretOf([200]), caretOf([0])], [null, null, null]);
  assert.deepEqual([bytesOfCaret('^'), bytesOfCaret('^a'), bytesOfCaret('^A^'), bytesOfCaret('é')], [null, null, null, null]);
});

test('a run of codes splits into its codes, an included file taking its name', () => {
  assert.deepEqual(splitCodes(b('\x01,\x01"a b.msg\x01\x04\x01~')).map((code) => caretOf(code)), ['^A,', '^A"a b.msg', '^A^D', '^A~']);
  assert.deepEqual([splitCodes(b('hi')), splitCodes(b('\x01')), splitCodes(b('\x01,x')), splitCodes([])], [null, null, null, null]);
  assert.deepEqual([countCodes('^A,^A,^A,'), countCodes('^A"tide.msg'), countCodes('hello'), countCodes('')], [3, 1, 0, 0]);
  assert.equal(countAll({ '0,0': { text: '^A,^A,' }, '4,1': { text: '^A"x' } }), 3);
});

test('a typed code is found by its shape, within one row', () => {
  assert.deepEqual(typedCodes('Hi @ALIAS@, see @POS:28@x'), [{ col: 3, length: 7, text: '@ALIAS@' }, { col: 16, length: 8, text: '@POS:28@' }]);
  assert.deepEqual([typedCodes('a@b.c and d@e.f'), typedCodes('@1x@'), typedCodes('@@@@'), typedCodes('')], [[], [], [], []]);
  const row = (text) => Array.from(text, (char) => ({ char }));
  assert.deepEqual(typedCodesIn([...row('ab@X@   '), ...row('  @AB@ @')], 8), [{ col: 2, row: 0, length: 3, text: '@X@' }, { col: 2, row: 1, length: 4, text: '@AB@' }]);
  assert.deepEqual(typedCodesIn([...row('     @AB'), ...row('C@      ')], 8), []); // never across a row's end
  assert.deepEqual(typedCodesIn([{ char: '@' }, undefined, { char: 'A' }, { char: '@' }], 4), []); // a missing cell is a space
});

test('the map is replaced on a change and is itself when nothing changes', () => {
  const one = withCode({}, 3, 1, '^A,');
  assert.deepEqual(one, { '3,1': { text: '^A,' } });
  assert.ok(Object.isFrozen(one['3,1']));
  assert.equal(withCode(one, 3, 1, '^A,'), one);
  assert.deepEqual(withCode(one, 3, 1, ''), {});
  assert.equal(withCode(one, 9, 9, ''), one);
  const two = withCode(one, 5, 2, '^AP');
  assert.deepEqual(movedCode(two, { col: 3, row: 1 }, { col: 5, row: 2 }), { '5,2': { text: '^AP^A,' } });
  assert.deepEqual(movedCode(two, { col: 3, row: 1 }, { col: 0, row: 0 }), { '0,0': { text: '^A,' }, '5,2': { text: '^AP' } });
  assert.equal(movedCode(two, { col: 7, row: 7 }, { col: 0, row: 0 }), two);
  assert.equal(movedCode(two, { col: 3, row: 1 }, { col: 3, row: 1 }), two);
});

test('hidden, a typed code\'s cells are spaces on their own backgrounds, and nothing else changes', () => {
  const cells = Array.from('a@X@b', (char, i) => ({ char, fg: { hex: '#fff' }, bg: { hex: i === 2 ? '#00a' : '#000' } }));
  const hidden = hiddenCells(cells, [{ col: 1, row: 0, length: 3 }], 5);
  assert.deepEqual(hidden.map((c) => c.char).join(''), 'a   b');
  assert.equal(hidden[2].bg, cells[2].bg);
  assert.equal(hidden[0], cells[0]);
  assert.equal(cells[1].char, '@'); // the cells given are untouched
  assert.equal(hiddenCells(cells, [], 5), cells);
});
