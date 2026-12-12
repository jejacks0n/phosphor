// An outline font's setup (src/lib/charSetup.js): its blocks, line styles and sets as characters, kept in this browser,
// read back cleaned whatever was stored.
import { describe, it, expect } from 'vitest';
import { readCharSetup, oneCellChar, outlineFontOf, blockCharsOf } from '@/lib/charSetup.js';

const ROUNDED = [...'─│╭╮╰╯├┤┬┴┼'];

describe('readCharSetup', () => {
  it('keeps eight blocks of one character each', () => {
    const blocks = ['⣿', '⣤', '⠛', '⡇', '⢸', '⠡', '⠪', '⡷'];
    expect(readCharSetup({ blocks })).toEqual({ blocks });
  });

  it('makes a block that is not one single-column character its own again, and pads to eight', () => {
    expect(readCharSetup({ blocks: ['ab', '中', '\u0007', null, '⢸'] }).blocks).toEqual([null, null, null, null, '⢸', null, null, null]);
  });

  it('keeps the line styles with eleven pieces, ids once and never Single or Double, and only those hides', () => {
    const lines = readCharSetup({ lines: { hide: ['double', 'nope'], styles: [
      { id: 'line1', name: 'Rounded', chars: ROUNDED },
      { id: 'line2', name: 'Short', chars: ['─'] },
      { id: 'single', name: 'X', chars: ROUNDED },
      { id: 'line1', name: 'Again', chars: ROUNDED },
    ] } }).lines;
    expect(lines).toEqual({ hide: ['double'], styles: [{ id: 'line1', name: 'Rounded', chars: ROUNDED }] });
  });

  it('keeps a set\'s single-column characters, repeats too, and drops the rest', () => {
    const { sets } = readCharSetup({ sets: { hideStock: true, sets: [{ id: 'set1', name: 'Braille', chars: [...'⠁⠂⠂⠄中'] }] } });
    expect(sets).toEqual({ hideStock: true, sets: [{ id: 'set1', name: 'Braille', chars: [...'⠁⠂⠂⠄'] }] });
  });

  it('cuts a name to 40 characters', () => {
    const { sets } = readCharSetup({ sets: { sets: [{ id: 'set1', name: 'x'.repeat(50), chars: [] }] } });
    expect(sets.sets[0].name).toHaveLength(40);
  });

  it('reads nothing from what is not a setup', () => {
    for (const v of ['junk', null, undefined, 3, [], { blocks: 'x', lines: 'y', sets: [] }]) expect(readCharSetup(v)).toEqual({});
  });
});

it('oneCellChar takes one single-column character', () => {
  expect(['⣤', 'a', '╭', '#'].every(oneCellChar)).toBe(true);
  expect(['', 'ab', '中', '😀', '\u0007', null, 3].some(oneCellChar)).toBe(false);
});

describe('outlineFontOf and blockCharsOf', () => {
  it('builds the font with its blocks (null: the block\'s own), and its lines and sets or null', () => {
    expect(outlineFontOf('vga')).toEqual({ outline: true, id: 'vga', name: 'vga', blocks: Array(8).fill(null), lines: null, sets: null });
  });

  it('gives the characters drawn in place of the stock blocks', () => {
    expect(blockCharsOf(outlineFontOf('vga', { blocks: [null, '⣤', null, null, null, null, null, '#'] }))).toEqual({ '▄': '⣤', '▓': '#' });
    expect(blockCharsOf(outlineFontOf('vga', { blocks: ['█', null, null, null, null, null, null, null] }))).toEqual({});
    expect(blockCharsOf(null)).toEqual({});
  });
});
