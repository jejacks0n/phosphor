import { describe, expect, it } from 'vitest';
import { AT_TOKEN, parseAtCode, printed, printsNothing, valueOf, wordStart } from '../../src/lib/atCodes.js';

const tokens = (s) => Array.from(s.matchAll(AT_TOKEN), (m) => m[0]);

describe('AT_TOKEN', () => {
  it('reads codes, hot spots and lightbars, not @!x@ or a digit first', () => {
    expect(tokens('a @NAME@ b @~Quit~Q@ c @`Help`?@ d @[Main_Menu]M@')).toEqual(['@NAME@', '@~Quit~Q@', '@`Help`?@', '@[Main_Menu]M@']);
    expect(tokens('@!H@ @1A@ @ NAME@ a@b')).toEqual([]);
  });
});

describe('parseAtCode', () => {
  it('reads each format as atcodes.cpp does', () => {
    expect(parseAtCode('@PROTNAME-L15@')).toMatchObject({ name: 'PROTNAME', align: 'left', width: 15 });
    expect(parseAtCode('@LASTNEW-L@')).toMatchObject({ name: 'LASTNEW', align: 'left', width: 11, typed: 11 });
    expect(parseAtCode('@FILEFLAG|L3@')).toMatchObject({ name: 'FILEFLAG', align: 'left', width: 3 });
    expect(parseAtCode('@NAME|10@')).toMatchObject({ name: 'NAME', align: null, width: 10, atMost: true });
    expect(parseAtCode('@NAME|T10@')).toMatchObject({ atMost: true, width: 10 });
    expect(parseAtCode('@NAME-U@')).toMatchObject({ own: true, upper: true });
    expect(parseAtCode('@NAME-U8@')).toMatchObject({ align: 'left', width: 8, upper: true });
    expect(parseAtCode('@NUM-Z5@')).toMatchObject({ zero: true, width: 5 });
    expect(parseAtCode('@NAME-W@')).toMatchObject({ doubled: true });
    expect(parseAtCode('@NAME->@')).toMatchObject({ never: true, own: true });
    expect(parseAtCode('@POS:39@')).toMatchObject({ name: 'POS:39', align: null, own: true });
    expect(parseAtCode('@FileNoun@')).toMatchObject({ name: 'FileNoun', own: true, typed: 10 });
    expect(parseAtCode('@[Main_Menu]M@')).toMatchObject({ shows: 'Main Menu' });
    expect(parseAtCode('@~Quit~Q@')).toMatchObject({ shows: 'Quit' });
  });
});

describe('words and values', () => {
  it('starts a word code from its name', () => {
    expect(['FileNoun', 'Quit', 'MessagesNoun', 'New', 'ReadVerb', 'PROTNAME', 'Alias2', 'aLIAS'].map(wordStart))
      .toEqual(['File', 'Quit', 'Messages', 'New', 'Read', null, null, null]);
  });
  it('takes a placeholder, then a word, then a fixed width code its name', () => {
    expect(valueOf(parseAtCode('@FileNoun@'), {})).toBe('File');
    expect(valueOf(parseAtCode('@FileNoun@'), { FileNoun: 'Files' })).toBe('Files');
    expect(valueOf(parseAtCode('@PROTNAME-L15@'), {})).toBe('PROTNAME');
    expect(valueOf(parseAtCode('@ALIAS@'), {})).toBe(null);
  });
});

describe('printed', () => {
  const at = (text, value, col = 0) => printed(parseAtCode(text), value, col);
  it('pads, cuts and aligns', () => {
    expect(at('@PROTNAME-L15@', 'Zmodem', 23)).toBe('Zmodem         ');
    expect(at('@PROTNAME-R8@', 'Zmodem')).toBe('  Zmodem');
    expect(at('@PROTNAME-C10@', 'Zmodem')).toBe('  Zmodem  ');
    expect(at('@FILEFLAG|L3@', 'FILEFLAG')).toBe('FIL');
    expect(at('@NAME|10@', 'Christopher Columbus')).toBe('Christophe');
    expect(at('@NAME|10@', 'Al')).toBe('Al');
    expect(at('@NUM-Z5@', '42')).toBe('00042');
    expect(at('@NAME-W@', 'Al')).toBe('A l ');
    expect(at('@NAME-U@', 'Al')).toBe('AL');
  });
  it('cuts at the edge but for > and W', () => {
    expect(at('@PROTNAME-L15@', 'Zmodem', 70)).toBe('Zmodem   ');
    expect(at('@PROTNAME-L15@', 'Zmodem', 79)).toBe('');
    expect(at('@NAME->@', 'Christopher', 75)).toBe('Christopher');
  });
  it('prints the typed text, whole, with no value', () => {
    expect(at('@ALIAS@', null, 75)).toBe('@ALIAS@');
  });
  it('prints nothing for the design\'s list', () => {
    expect(['CLEAR', 'TRUNCATE', 'HOT', 'IFSEC:A', 'IFSEC=10', 'LINEDELAY:5', 'CENTER', 'CRLF'].every(printsNothing)).toBe(true);
    expect(['NAME', 'clear', 'POS:10', 'FILL:-'].some(printsNothing)).toBe(false);
    expect(at('@HOT@', null)).toBe('');
  });
});
