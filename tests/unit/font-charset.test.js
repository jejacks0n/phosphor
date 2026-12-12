// A bitmap font's character set (#204): CP437, or Latin-1 as the Amiga's fonts are. A cell holds a slot as the character
// CP437 names it (its byte), whatever the set; the set only says what text means going in (fromText) and coming out
// (toText), and a Latin-1 font keeps a cell's byte where CP437 has a block (fitFont).
import { readFileSync, readdirSync } from 'node:fs';
import { CP437 } from '@/lib/Cp437.js';
import { describe, expect, it } from 'vitest';
import { SLOT_CHARS, blocksOf, bytesAsCells, cellsAs, charsetOf, fitFont, fromText, guessCharset, parseRawFont, slotChars, slotOf, toText } from '@/lib/BitmapFont.js';
import { cp437Font } from '../support/blockFonts.js';
import { outlineFontOf } from '@/lib/charSetup.js';

const amiga = (file) => parseRawFont(new Uint8Array(readFileSync(`public/fonts/library/moebius/amiga/${file}`)), file.replace(/\.F16$/, '').replace(/_/g, ' '));
const topaz = amiga('Topaz_a500.F16');

describe('which set a font is in', () => {
  it('guesses Latin-1 from an Amiga or ISO 8859-1 font\'s name, CP437 for the rest', () => {
    for (const name of ['Topaz a500', 'Topaz_a1200', 'TopazPlus a500', 'Topaz Kickstart v1.2', 'topaz', 'Topaz 1+', 'Topaz2', 'MicroKnight', 'MicroKnight+', 'MicroKnightPlus', 'P0T-NOoDLE', "mO'sOul", 'mOsOul', 'ISO01', 'ISO01 T', 'ISO-8859-1', 'CP819', 'Topaz a500 (doubled)']) {
      expect(guessCharset(name), name).toBe('latin1');
    }
    // Topaz remapped to CP437, and the Polish Topazes (Latin-2, CP852, CP1250): not Latin-1
    for (const name of ['TOPAZ_437', 'TopazPL', 'Topaz852', 'Topaz1250', 'ISOTopazPL', 'IBM VGA', 'CP437', 'CP850', 'ISO02', 'ISO15', '']) {
      expect(guessCharset(name), name).toBe('cp437');
    }
  });
  it('takes a font\'s own set over the guess, and no font is CP437', () => {
    expect(charsetOf(topaz)).toBe('latin1');
    expect(charsetOf({ ...topaz, charset: 'cp437' })).toBe('cp437');
    expect(charsetOf({ ...cp437Font, name: 'Mine', charset: 'latin1' })).toBe('latin1');
    expect(charsetOf({ ...topaz, charset: 'koi8' })).toBe('latin1'); // a set it doesn't know: the guess
    expect(charsetOf(null)).toBe('cp437');
  });
});

describe('a Latin-1 font\'s blocks', () => {
  it('are never found at CP437\'s homes, where Latin-1 has ° ± ² Û Ü Ý Þ ß', () => {
    expect(blocksOf(topaz)).toEqual([null, null, null, null, null, null, null, null]); // ° and ± passed for shades
    expect(blocksOf({ ...topaz, charset: 'cp437' }).slice(5, 7)).toEqual([176, 177]); // as a CP437 font they still do
    expect(blocksOf(amiga('Topaz_a1200.F16'))[0]).toBe(0xA0); // a solid found elsewhere stays
    expect(blocksOf({ ...topaz, blocks: [null, 0xDC, null, null, null, null, null, null] })[1]).toBe(0xDC); // one set anywhere
  });
});

describe('text going in and out', () => {
  it('a CP437 font takes text as it is', () => {
    for (const c of ['é', 'Θ', '▄', 'A']) {
      expect(fromText(c, cp437Font)).toBe(c);
      expect(toText(c, cp437Font)).toBe(c);
    }
  });
  it('a Latin-1 font holds a Latin-1 character at its byte, never where CP437 puts it', () => {
    expect(slotOf(fromText('é', topaz), topaz)).toBe(0xE9);
    expect(fromText('é', topaz)).toBe('Θ'); // the byte, as a cell names it
    expect(slotOf(fromText('ß', topaz), topaz)).toBe(0xDF); // where CP437 has ▀
    expect(slotOf(fromText('Ü', topaz), topaz)).toBe(0xDC);
    expect(slotOf(fromText('£', topaz), topaz)).toBe(0xA3);
    expect(fromText('A', topaz)).toBe('A');
    expect(slotOf(fromText('é', topaz), topaz)).toBe(0xE9); // é from e and an accent
  });
  it('a Latin-1 font takes what Latin-1 lacks as a stand-in or a space, never another slot', () => {
    expect(fromText('Θ', topaz)).toBe(' ');
    expect(fromText('░', topaz)).toBe(' ');
    expect(fromText('▄', topaz)).toBe(' '); // Topaz draws no blocks
    expect(fromText('→', topaz)).toBe('>');
    expect(fromText('😀', topaz)).toBe(' ');
    expect(fromText('€', topaz)).toBe(' ');
  });
  it('a Latin-1 font gives each slot back as text that comes back to the same slot', () => {
    const chars = slotChars(topaz);
    for (let slot = 0; slot < 256; slot++) {
      const text = toText(chars[slot], topaz);
      expect(slotOf(fromText(text, topaz), topaz), `slot ${slot.toString(16)} as ${text}`).toBe(slot);
    }
    expect(new Set(chars.map((c) => toText(c, topaz))).size).toBe(256); // no character stands for two slots
    expect(toText('Θ', topaz)).toBe('é');
    expect(toText(chars[0xDF], topaz)).toBe('ß');
    expect(toText(chars[0x82], topaz)).toBe('\uE082'); // a slot Latin-1 has no character for, by number
  });
});

describe('a cell keeps its byte from font to font', () => {
  it('a block a Latin-1 font doesn\'t draw shows its CP437 home\'s glyph, and back', () => {
    // an Amiga file's ß, opened as CP437's ▀, is the Latin-1 font's slot DF
    expect(slotOf(fitFont('▀', topaz), topaz)).toBe(0xDF);
    expect(slotOf(fitFont('▄', topaz), topaz)).toBe(0xDC);
    // and that slot, in a CP437 font, is ▀ again
    expect(fitFont(slotChars(topaz)[0xDF], cp437Font)).toBe('▀');
    expect(fitFont(slotChars(topaz)[0xDF])).toBe('▀'); // no font
  });
  it('a CP437 font still gives a block it doesn\'t draw a stand-in', () => {
    const blank = { name: 'Blank', height: 16, bytes: new Uint8Array(256 * 16) };
    expect(slotOf('▄', blank)).toBeNull();
    expect(slotOf(fitFont('▄', blank), blank)).not.toBe(0xDC);
  });
  it('every other slot is the same character in both sets', () => {
    for (let slot = 0; slot < 256; slot++) {
      if (![0xDB, 0xDC, 0xDD, 0xDE, 0xDF, 0xB0, 0xB1, 0xB2].includes(slot)) expect(slotChars(topaz)[slot], slot.toString(16)).toBe(SLOT_CHARS[slot]);
    }
  });
});

describe('a file in a Latin-1 font, byte for byte', () => {
  // Every Amiga font the library has, the ones that draw a solid at A0 (Topaz a1200, P0T-NOoDLE) among them: each byte
  // an .ans reads (as CP437's character) shows from its own slot and is written back as itself.
  for (const file of readdirSync('public/fonts/library/moebius/amiga')) {
    it(file, () => {
      const font = amiga(file);
      expect(charsetOf(font)).toBe('latin1');
      const read = bytesAsCells(Array.from({ length: 224 }, (_, i) => ({ char: CP437[32 + i] })), font);
      const shown = read.map((cell) => slotOf(fitFont(cell.char, font), font));
      expect(shown).toEqual(Array.from({ length: 224 }, (_, i) => 32 + i));
      expect(cellsAs(read, font, 'bytes').map((cell) => SLOT_CHARS.indexOf(cell.char))).toEqual(shown);
    });
  }
  it('a solid a font draws elsewhere is another name for its slot, never a byte moved', () => {
    const font = amiga('Topaz_a1200.F16');
    expect(blocksOf(font)[0]).toBe(0xA0);
    expect(slotOf('█', font)).toBe(0xA0); // painting a solid draws from A0
    expect(slotOf(slotChars(font)[0xDB], font)).toBe(0xDB); // and Û keeps its own slot
    expect(toText(slotChars(font)[0xDB], font)).toBe('Û');
  });
});


// An outline font (any but a bitmap one, src/lib/charSetup.js) is CP437, and its UTF-8 text shows the characters it was
// given for the blocks; the bytes stay as the cells hold them.
describe('an outline font', () => {
  const braille = outlineFontOf('vga', { blocks: [null, '⣤', null, null, null, null, null, null] });

  it('is CP437, with CP437\'s slots', () => {
    expect(charsetOf(braille)).toBe('cp437');
    expect(slotChars(braille)).toBe(SLOT_CHARS);
    expect(slotOf('▄', braille)).toBe(220);
    expect(fitFont('é', braille)).toBe('é');
  });

  it('writes its block characters as text, and the cells as they are as bytes', () => {
    const cells = [{ char: '▄', fg: 1, bg: 0 }, { char: 'A', fg: 7, bg: 0 }];
    expect(cellsAs(cells, braille, 'text').map((c) => c.char)).toEqual(['⣤', 'A']);
    expect(cellsAs(cells, braille, 'bytes').map((c) => c.char)).toEqual(['▄', 'A']);
  });
});
