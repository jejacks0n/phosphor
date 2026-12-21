// A script's default export read into checked, frozen solvers.
import { describe, expect, it } from 'vitest';
import { readScript, readOutlines } from '@/plugins/script';
import { fieldNumber, fieldValues, recordValues } from '@/plugins/solvers';
import { t } from '@/i18n';
import { readFileSync } from 'node:fs';

const OUTLINE_LIKE = {
  id: 'outlines', name: 'Outlines', styles: ['ansi', 'ascii'], reach: 1, chars: '/\\-|',
  options: [{ id: 'threshold', kind: 'slider', name: 'Threshold', min: 0, max: 100, step: 1, default: 40 }],
  solve: () => ({ char: '-', fg: 0, bg: 0 }),
};
const read = (change) => readScript({ default: { solvers: [{ ...OUTLINE_LIKE, ...change }] } }).solvers;
const shape = (field) => expect.objectContaining({ code: 'scriptShape', detail: { field } });

describe('readScript', () => {
  it('checks a solver\'s shape and freezes it', () => {
    const [def] = readScript({ default: { solvers: [OUTLINE_LIKE] } }).solvers;
    expect(Object.isFrozen(def) && Object.isFrozen(def.options)).toBe(true);
    expect(def).toMatchObject({ reach: 1, chars: '/\\-|', refine: null, shader: { helpers: null, solve: null, refine: null } });
  });

  it('takes a shader\'s helpers, for both passes, and a filter\'s, for all of its; each a string within the shader\'s size', () => {
    const helpers = 'float twice(float x) { return 2.0 * x; }';
    expect(read({ shader: { helpers, solve: 'put(vec3(twice(1.0)), vec3(0.0), 0);' } })[0].shader).toEqual({ helpers, solve: 'put(vec3(twice(1.0)), vec3(0.0), 0);', refine: null });
    expect(readOf('filters', { ...FILTER, helpers }).filters[0].helpers).toBe(helpers);
    expect(readOf('filters', FILTER).filters[0].helpers).toBe(null);
    expect(() => read({ shader: { helpers: 3, solve: 'x' } })).toThrow(shape('solvers[0].shader'));
    expect(() => read({ shader: { helpers: 'x'.repeat(64 * 1024 + 1), solve: 'x' } })).toThrow(shape('solvers[0].shader'));
    expect(() => readOf('filters', { ...FILTER, helpers: ['x'] })).toThrow(shape('filters[0].helpers'));
    expect(() => readOf('filters', { ...FILTER, helpers: 'x'.repeat(64 * 1024 + 1) })).toThrow(shape('filters[0].helpers'));
  });

  it.each([
    [{ reach: 5 }, 'solvers[0].reach'], [{ reach: 1.5 }, 'solvers[0].reach'], [{ styles: [] }, 'solvers[0].styles'],
    [{ styles: ['pixel'] }, 'solvers[0].styles'], [{ solve: 'x' }, 'solvers[0].solve'], [{ chars: 'x'.repeat(33) }, 'solvers[0].chars'],
    [{ options: [{ id: 'a', kind: 'slider', name: 'A', min: 5, max: 1, step: 1, default: 3 }] }, 'solvers[0].options[0]'],
    [{ options: [{ id: 'a', kind: 'choice', name: 'A', choices: ['x'], default: 1 }] }, 'solvers[0].options[0]'],
    [{ options: [{ id: 'a', kind: 'dial', name: 'A', default: 1 }] }, 'solvers[0].options[0]'],
    [{ options: [{ id: 'a-b', kind: 'checkbox', name: 'A', default: true }] }, 'solvers[0].options[0]'],
    [{ options: [{ id: 'a__b', kind: 'checkbox', name: 'A', default: true }] }, 'solvers[0].options[0]'], // GLSL reserves __
    [{ options: [{ id: `a${'b'.repeat(32)}`, kind: 'checkbox', name: 'A', default: true }] }, 'solvers[0].options[0]'],
    [{ id: 'Bad Id' }, 'solvers[0].id'], [{ id: '-lines' }, 'solvers[0].id'], [{ name: 'Out\tlines' }, 'solvers[0].name'], [{ shader: { solve: 3 } }, 'solvers[0].shader'],
  ])('refuses %o at %s', (change, field) => expect(() => read(change)).toThrow(shape(field)));

  it('reads a color option, its default lowercased', () => {
    const option = { id: 'tint', kind: 'color', name: 'Tint', default: '#FF8800' };
    expect(read({ options: [option] })[0].options[0]).toEqual({ ...option, default: '#ff8800' });
  });

  it.each(['#ff88', 'ff8800', '#gg0000', 12])('refuses a color option\'s default %o', (value) => {
    const options = [{ id: 'tint', kind: 'color', name: 'Tint', default: value }];
    expect(() => read({ options })).toThrow(shape('solvers[0].options[0]'));
  });

  it('takes an option id with single underscores, 32 characters at most', () => {
    for (const id of ['a_b_c', `a${'_b'.repeat(15)}c`]) {
      expect(read({ options: [{ id, kind: 'checkbox', name: 'A', default: true }] })[0].options[0].id).toBe(id);
    }
  });

  it('refuses no default export, no solvers, two with one id, and a control, combining or wide character in chars', () => {
    expect(() => readScript({})).toThrow(shape('default'));
    expect(() => readScript({ default: { solvers: [] } })).toThrow(shape('default'));
    expect(() => readScript({ default: {} })).toThrow(shape('default'));
    expect(() => readScript({ default: { solvers: [OUTLINE_LIKE, OUTLINE_LIKE] } }))
      .toThrow(expect.objectContaining({ code: 'twoSolvers', detail: { id: 'outlines' } }));
    for (const char of ['\n', '́', '漢']) {
      expect(() => read({ chars: `a${char}` })).toThrow(expect.objectContaining({ code: 'badChar', detail: { char } }));
    }
  });

  it('takes Outlines\' chars: - | / \\ ─ │ ╱ ╲', () => {
    expect(read({ chars: '-|/\\─│╱╲' })[0].chars).toBe('-|/\\─│╱╲');
  });

  it('reads each field once: a getter that changes its answer cannot get a bad value through', () => {
    let reads = 0;
    const tricky = { ...OUTLINE_LIKE, get reach() { return reads++ === 0 ? 1 : 1e9; } };
    const [def] = readScript({ default: { solvers: [tricky] } }).solvers;
    expect(def.reach).toBe(1);
    expect(reads).toBe(1);
  });

  it('copies an array once: a Proxy whose length changes cannot pass the caps', () => {
    let reads = 0;
    const solvers = new Proxy([OUTLINE_LIKE], { get: (target, key) => (key === 'length' && reads++ > 0 ? 1e6 : target[key]) });
    expect(readScript({ default: { solvers } }).solvers).toHaveLength(1);
  });

  it('turns a throwing getter into scriptShape', () => {
    const boom = { ...OUTLINE_LIKE, get name() { throw new Error('no'); } };
    expect(() => readScript({ default: { solvers: [boom] } })).toThrow(shape('solvers[0]'));
    expect(() => readScript({ get default() { throw new Error('no'); } })).toThrow(shape('default'));
  });

  it('refuses an id that is an object with a toString', () => {
    const id = { toString: () => 'ok' };
    expect(() => read({ id })).toThrow(shape('solvers[0].id'));
    expect(() => read({ options: [{ id, kind: 'checkbox', name: 'A', default: true }] })).toThrow(shape('solvers[0].options[0]'));
  });

  // A kind is looked up among the kinds by name, which would take anything that turns into one: only the text itself is a kind.
  it('refuses a kind that is an object or a list that reads as a kind\'s name', () => {
    for (const kind of [{ toString: () => 'choice' }, ['choice'], { toString: () => 'checkbox' }, ['slider']]) {
      expect(() => read({ options: [{ id: 'a', kind, name: 'A', choices: ['x'], default: 0 }] })).toThrow(shape('solvers[0].options[0]'));
    }
  });
});

const ICON = '<svg viewBox="0 0 16 16"><path d="M1 1L15 15"/></svg>';
const BRUSH = { id: 'smear', name: 'Smear', icon: ICON, key: 'j', size: 'width', options: [{ id: 'width', kind: 'slider', name: 'Width', min: 1, max: 9, step: 1, default: 3 }], move: () => {} };
const SHAPE = { id: 'star', name: 'Star', icon: ICON, outline: () => [] };
const FILTER = { id: 'glow', name: 'Glow', options: [{ id: 'on', kind: 'checkbox', name: 'On', default: false }], passes: ['void main() {}'] };
const readOf = (kind, item) => readScript({ default: { [kind]: [item] } });

describe('readScript: brushes, shapes and filters', () => {
  it('reads and freezes one of each, a brush\'s key normalized', () => {
    const { solvers, brushes, shapes, filters } = readScript({ default: { brushes: [BRUSH], shapes: [SHAPE], filters: [FILTER] } });
    expect(solvers).toEqual([]);
    expect(brushes[0]).toMatchObject({ id: 'smear', key: 'J', size: 'width', begin: null, end: null, move: BRUSH.move });
    expect(shapes[0].outline).toBe(SHAPE.outline);
    expect(filters[0].passes).toEqual(FILTER.passes);
    expect([brushes[0], brushes[0].options, shapes[0], shapes[0].options, filters[0], filters[0].passes].every(Object.isFrozen)).toBe(true);
    expect(readOf('brushes', { ...BRUSH, key: 'Shift+j' }).brushes[0].key).toBe('Shift+J');
    expect(readOf('brushes', { ...BRUSH, key: undefined, size: undefined }).brushes[0]).toMatchObject({ key: null, size: null });
  });

  it.each([
    ['brushes', { ...BRUSH, move: undefined }, 'brushes[0].move'], ['brushes', { ...BRUSH, key: 'JJ' }, 'brushes[0].key'],
    ['brushes', { ...BRUSH, key: '1' }, 'brushes[0].key'], ['brushes', { ...BRUSH, size: 'nope' }, 'brushes[0].size'],
    ['brushes', { ...BRUSH, icon: '<script>alert(1)</script>' }, 'brushes[0].icon'], ['brushes', { ...BRUSH, icon: 3 }, 'brushes[0].icon'],
    ['brushes', { ...BRUSH, options: [{ id: 'width', kind: 'choice', name: 'W', choices: ['a'], default: 0 }] }, 'brushes[0].size'],
    ['shapes', { ...SHAPE, outline: undefined }, 'shapes[0].outline'],
    ['filters', { ...FILTER, passes: [] }, 'filters[0].passes'], ['filters', { ...FILTER, passes: ['a', 'b', 'c', 'd', 'e'] }, 'filters[0].passes'],
    ['filters', { ...FILTER, passes: ['x'.repeat(64 * 1024 + 1)] }, 'filters[0].passes[0]'],
    ['filters', { ...FILTER, passes: ['a', 'b', 3] }, 'filters[0].passes[2]'],
    // A filter runs only while an option is off its default: with none it never would.
    ['filters', { ...FILTER, options: [] }, 'filters[0].options'], ['filters', { ...FILTER, options: undefined }, 'filters[0].options'],
    // An id begins and ends with a letter or a digit.
    ['filters', { ...FILTER, id: '---' }, 'filters[0].id'], ['brushes', { ...BRUSH, id: '-smear' }, 'brushes[0].id'], ['shapes', { ...SHAPE, id: 'star-' }, 'shapes[0].id'],
    // A name is plain text: no line break, control character or mark that turns its direction.
    ['brushes', { ...BRUSH, name: 'Smear\nOfficial' }, 'brushes[0].name'], ['shapes', { ...SHAPE, name: 'Star\u202Egnp' }, 'shapes[0].name'],
    ['filters', { ...FILTER, name: 'Glow\u0007' }, 'filters[0].name'],
    ['brushes', { ...BRUSH, options: [{ id: 'width', kind: 'slider', name: 'Wid\u2028th', min: 1, max: 9, step: 1, default: 3 }] }, 'brushes[0].options[0]'],
    ['brushes', { ...BRUSH, size: undefined, options: [{ id: 'mode', kind: 'choice', name: 'Mode', choices: ['Soft', 'Hard\u200E'], default: 0 }] }, 'brushes[0].options[0]'],
  ])('refuses %s %#', (kind, item, field) => expect(() => readOf(kind, item)).toThrow(shape(field)));

  it('takes an id with hyphens inside, 40 characters at most, and a name in any script', () => {
    expect(readOf('brushes', { ...BRUSH, id: 'soft-smear-2' }).brushes[0].id).toBe('soft-smear-2');
    expect(readOf('brushes', { ...BRUSH, id: 'a'.repeat(40) }).brushes[0].id).toHaveLength(40);
    expect(() => readOf('brushes', { ...BRUSH, id: 'a'.repeat(41) })).toThrow(shape('brushes[0].id'));
    expect(readOf('brushes', { ...BRUSH, name: 'Étaler 👩\u200D🎨' }).brushes[0].name).toBe('Étaler 👩\u200D🎨');
  });

  it('refuses nine brushes and a repeated brush id', () => {
    const nine = Array.from({ length: 9 }, (_, i) => ({ ...BRUSH, id: `b${i}` }));
    expect(() => readScript({ default: { brushes: nine } })).toThrow(shape('brushes'));
    expect(() => readScript({ default: { brushes: [BRUSH, BRUSH] } })).toThrow(shape('brushes[1].id'));
  });

  it('reads a brush\'s fields once and does not call its functions', () => {
    let reads = 0, calls = 0;
    const tricky = { ...BRUSH, get key() { return reads++ === 0 ? 'j' : 'JJ'; }, move: () => { calls++; } };
    expect(readOf('brushes', tricky).brushes[0].key).toBe('J');
    expect([reads, calls]).toEqual([1, 0]);
    const boom = { ...BRUSH, get name() { throw new Error('no'); } };
    expect(() => readOf('brushes', boom)).toThrow(shape('brushes[0]'));
  });
});

// A field Phosphor doesn't know isn't left out: it's a slip (refine misspelled would silently never run), or something
// of a newer Phosphor's, which the manifest's level says (plugin-manifest.test.js).
describe('readScript: fields it doesn\'t know', () => {
  const slider = { id: 'a', kind: 'slider', name: 'A', min: 0, max: 1, step: 1, default: 0 };
  it.each([
    [{ refne: () => null }, 'solvers[0].refne'], [{ optons: [] }, 'solvers[0].optons'], [{ icon: 'x' }, 'solvers[0].icon'],
    [{ shader: { solve: 'x', common: 'y' } }, 'solvers[0].shader.common'],
    [{ options: [{ ...slider, choices: ['x'] }] }, 'solvers[0].options[0].choices'],
    [{ options: [{ id: 'a', kind: 'checkbox', name: 'A', default: true, min: 0 }] }, 'solvers[0].options[0].min'],
    [{ options: [{ id: 'a', kind: 'color', name: 'A', default: '#000000', alpha: true }] }, 'solvers[0].options[0].alpha'],
    [{ options: [{ id: 'a', kind: 'choice', name: 'A', choices: ['x'], default: 0, step: 1 }] }, 'solvers[0].options[0].step'],
    [{ options: [{ ...slider, help: 'How much' }] }, 'solvers[0].options[0].help'],
    [{ ['x'.repeat(100)]: 1 }, `solvers[0].${'x'.repeat(40)}`], // shown, so cut short
  ])('refuses a solver with %o at %s', (change, field) => expect(() => read(change)).toThrow(shape(field)));

  it('refuses a list it doesn\'t know beside ones it does, and a brush\'s, shape\'s, filter\'s and outline\'s unknown field', () => {
    expect(() => readScript({ default: { solvers: [OUTLINE_LIKE], tools: [] } })).toThrow(shape('tools'));
    expect(() => readOf('brushes', { ...BRUSH, cursor: 'cross' })).toThrow(shape('brushes[0].cursor'));
    expect(() => readOf('shapes', { ...SHAPE, key: 'S' })).toThrow(shape('shapes[0].key')); // a brush's field, not a shape's
    expect(() => readOf('filters', { ...FILTER, icon: ICON })).toThrow(shape('filters[0].icon'));
    expect(() => readOutlines([{ closed: true, points: [[0, 0], [1, 1]], fill: '#fff' }])).toThrow(shape('outline.fill'));
  });

  it('takes a field it knows that is left undefined, and reads the keys of a Proxy that throws as a refusal', () => {
    expect(read({ refine: undefined, chars: undefined, shader: undefined })[0].refine).toBe(null);
    const boom = new Proxy({ ...OUTLINE_LIKE }, { ownKeys: () => { throw new Error('no'); } });
    expect(() => readScript({ default: { solvers: [boom] } })).toThrow(shape('solvers[0]'));
  });
});

describe('readOutlines', () => {
  it('gives every point six numbers, zero handles for a plain one', () => {
    const [outline] = readOutlines([{ closed: true, points: [[0, 0], [1, 0], [0.5, 1, 1, 2, 3, 4]] }]);
    expect(outline.points).toEqual([[0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0], [0.5, 1, 1, 2, 3, 4]]);
    expect(Object.isFrozen(outline) && Object.isFrozen(outline.points[0])).toBe(true);
  });

  const line = { closed: false, points: [[0, 0], [1, 1]] };
  it.each([
    [[]], [Array.from({ length: 201 }, () => line)], [[{ closed: false, points: Array.from({ length: 501 }, () => [0, 0]) }]],
    [[{ closed: false, points: [[0, NaN], [1, 1]] }]], [[{ closed: false, points: [[0, 0, 1], [1, 1]] }]],
    [[{ closed: 'yes', points: line.points }]], [[{ closed: false, points: [[0, 0]] }]], ['x'],
  ])('refuses %# ', (raw) => expect(() => readOutlines(raw)).toThrow(shape('outline')));
});

// A format (level 3): Synchronet Ctrl-A, the official Synchronet plugin's, as its script gives it.
const CTRL_A = (await import('../../plugins/synchronet/synchronet.js')).default.formats[0];
const FORMAT = { ...CTRL_A };
const formatsOf = (...formats) => readScript({ default: { formats } }, 3).formats;
const withFormat = (change) => formatsOf({ ...FORMAT, ...change });
const withRead = (change) => withFormat({ read: { ...FORMAT.read, ...change } });
const withWrite = (change) => withFormat({ write: { ...FORMAT.write, ...change } });
const CHECKBOX = { id: 'x', kind: 'checkbox', name: 'X', default: false };

describe('readScript: formats', () => {
  it('reads Ctrl-A whole, and freezes what it keeps', () => {
    const [def] = formatsOf(FORMAT);
    expect(def).toMatchObject({
      id: 'ctrl-a', name: { en: 'Synchronet Ctrl-A', fr: 'Synchronet Ctrl-A' }, extensions: ['msg', 'asc'], claims: CTRL_A.claims, options: [],
      read: { text: 'cp437', width: 80, starts: [1], begin: CTRL_A.read.begin, code: CTRL_A.read.code, end: CTRL_A.read.end },
      write: {
        colors: 'cga', text: 'cp437', blink: true, sauce: 'ascii', chars: { '☺': [1, 0x41] }, cannot: '♀',
        start: FORMAT.write.start, color: FORMAT.write.color, lineEnd: FORMAT.write.lineEnd, end: FORMAT.write.end, notes: FORMAT.write.notes,
      },
    });
    expect([def, def.extensions, def.read, def.read.starts, def.write, def.write.chars, def.write.chars['☺'], def.options].every(Object.isFrozen)).toBe(true);
  });

  it('takes a format that only reads or only writes, leaves what is optional as null, and lists only formats', () => {
    expect(withFormat({ write: undefined }).at(0)).toMatchObject({ write: null, options: [] });
    const [writes] = withFormat({ read: undefined, claims: undefined, extensions: ['xyz'] });
    expect(writes).toMatchObject({ read: null, claims: null, extensions: ['xyz'] });
    expect(withFormat({ claims: undefined, extensions: ['msg'] })[0].claims).toBe(null); // .msg is no longer Phosphor's own
    const [reads] = withFormat({ write: undefined, claims: undefined, extensions: ['xyz'], read: { text: 'either', width: 0, starts: [1], code: () => -1 } });
    expect(reads.read).toMatchObject({ begin: null, end: null, text: 'either', width: 0 });
    const { solvers, formats } = readScript({ default: { formats: [FORMAT] } }, 3);
    expect(solvers).toEqual([]);
    expect(formats).toHaveLength(1);
  });

  it('keeps a writer\'s options, checkbox and choice', () => {
    const choice = { id: 'c', kind: 'choice', name: 'C', choices: ['a', 'b'], default: 1 };
    const [def] = withWrite({ options: [CHECKBOX, choice] });
    expect(def.options.map((o) => o.id)).toEqual(['x', 'c']);
    expect(def.write.options).toBe(def.options);
  });

  it('refuses formats below level 3, as a field it does not know', () => {
    expect(() => readScript({ default: { formats: [FORMAT] } }, 2)).toThrow(shape('formats'));
    expect(() => readScript({ default: { solvers: [OUTLINE_LIKE], formats: [] } }, 1)).toThrow(shape('formats'));
  });

  it.each([
    ['neither read nor write', { read: undefined, write: undefined }, 'formats[0]'],
    ['an art extension without claims', { claims: undefined }, 'formats[0].claims'],
    ['a claims that is not a function', { claims: true }, 'formats[0].claims'],
    ['a reserved extension', { extensions: ['png'] }, 'formats[0].extensions'],
    ['a reserved extension that is an art one too', { extensions: ['bin'] }, 'formats[0].extensions'],
    ['a long extension', { extensions: ['abcdefghijk'] }, 'formats[0].extensions'],
    ['an upper case extension', { extensions: ['MSG'] }, 'formats[0].extensions'],
    ['a dotted extension', { extensions: ['.msg'] }, 'formats[0].extensions'],
    ['a repeated extension', { extensions: ['msg', 'msg'] }, 'formats[0].extensions'],
    ['no extensions', { extensions: [] }, 'formats[0].extensions'],
    ['nine extensions', { extensions: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] }, 'formats[0].extensions'],
    ['a bad id', { id: 'Ctrl A' }, 'formats[0].id'],
    ['a name with a line break', { name: 'Ctrl\nA' }, 'formats[0].name'],
    ['a field it does not know', { icon: 'x' }, 'formats[0].icon'],
  ])('refuses %s', (_, change, field) => expect(() => withFormat(change)).toThrow(shape(field)));

  it.each([
    [{ width: 301 }, 'width'], [{ width: undefined }, 'width'], [{ text: undefined }, 'text'], [{ width: -1 }, 'width'], [{ width: 80.5 }, 'width'], [{ text: 'latin1' }, 'text'],
    [{ starts: [] }, 'starts'], [{ starts: Array.from({ length: 17 }, (_, i) => i) }, 'starts'], [{ starts: [256] }, 'starts'],
    [{ starts: [1.5] }, 'starts'], [{ starts: [-1] }, 'starts'], [{ starts: undefined }, 'starts'],
    [{ text: 'utf8', starts: [128] }, 'starts'], [{ text: 'either', starts: [200] }, 'starts'],
    [{ code: undefined }, 'code'], [{ begin: 3 }, 'begin'], [{ end: 'x' }, 'end'], [{ fill: 1 }, 'fill'],
  ])('refuses a reader with %o at read.%s', (change, field) => expect(() => withRead(change)).toThrow(shape(`formats[0].read.${field}`)));

  it('takes a high start byte only for cp437, and 16 starts', () => {
    expect(withRead({ starts: [255] })[0].read.starts).toEqual([255]);
    expect(withRead({ text: 'utf8', starts: [127] })[0].read.starts).toEqual([127]);
    expect(withRead({ starts: Array.from({ length: 16 }, (_, i) => i) })[0].read.starts).toHaveLength(16);
    expect(withRead({ width: 0 })[0].read.width).toBe(0);
    expect(withRead({ width: 300 })[0].read.width).toBe(300);
  });

  const many = Object.fromEntries(Array.from({ length: 33 }, (_, i) => [String.fromCharCode(0x41 + i), [i]]));
  it.each([
    [{ chars: many }, 'chars'], [{ chars: { ab: [1] } }, 'chars'], [{ chars: { '': [1] } }, 'chars'], [{ chars: { 'あ': [1] } }, 'chars'],
    [{ chars: { a: [] } }, 'chars'], [{ chars: { a: [1, 2, 3, 4, 5, 6, 7, 8, 9] } }, 'chars'], [{ chars: { a: [256] } }, 'chars'],
    [{ chars: { a: [1.5] } }, 'chars'], [{ chars: { a: 1 } }, 'chars'], [{ chars: [] }, 'chars'],
    [{ cannot: 'x'.repeat(33) }, 'cannot'], [{ cannot: 3 }, 'cannot'], [{ cannot: 'a?' }, 'cannot'], // ? is what any character falls back to
    [{ colors: 'ega' }, 'colors'], [{ colors: undefined }, 'colors'], [{ text: undefined }, 'text'], [{ text: 'latin1' }, 'text'],
    [{ chars: { '\u0301': [1] } }, 'chars'], [{ chars: { '\n': [1] } }, 'chars'], [{ blink: 'yes' }, 'blink'], [{ sauce: 'nfo' }, 'sauce'],
    [{ color: undefined }, 'color'], [{ lineEnd: undefined }, 'lineEnd'], [{ start: 1 }, 'start'], [{ end: 1 }, 'end'], [{ notes: 1 }, 'notes'],
    [{ options: [{ id: 'n', kind: 'slider', name: 'N', min: 0, max: 1, step: 1, default: 0 }] }, 'options[0]'],
    [{ options: [{ id: 'k', kind: 'color', name: 'K', default: '#000000' }] }, 'options[0]'],
    [{ options: Array.from({ length: 13 }, (_, i) => ({ ...CHECKBOX, id: `o${i}` })) }, 'options'],
    [{ options: [CHECKBOX, CHECKBOX] }, 'options'], [{ margin: 1 }, 'margin'],
  ])('refuses a writer with %o at write.%s', (change, field) => expect(() => withWrite(change)).toThrow(shape(`formats[0].write.${field}`)));

  describe('a whole-file writer (level 6)', () => {
    const file = () => new Uint8Array();
    const whole = (write, extra = {}, level = 6) => readScript({ default: { formats: [{ id: 'screen', name: 'Screen', write, ...extra }] } }, level).formats;
    const FILE_EXT = { extensions: ['xyz'] };

    it('is read, with the cell writer fields null', () => {
      const [def] = whole({ colors: 'any', file }, FILE_EXT);
      expect(def.write).toMatchObject({ colors: 'any', file, text: null, color: null, lineEnd: null, start: null, end: null, blink: false, sauce: null, chars: {}, cannot: [] });
      expect(Object.isFrozen(def.write)).toBe(true);
    });
    it('is refused below level 6, at write.file', () => {
      expect(() => whole({ colors: 'any', file }, FILE_EXT, 5)).toThrow(shape('formats[0].write.file'));
    });
    it('is refused below level 6 at write.file with no extensions too: a manifest left at 5 is the slip, not the extensions', () => {
      expect(() => whole({ colors: 'any', file }, {}, 5)).toThrow(shape('formats[0].write.file'));
    });
    it('is refused beside a cell writer field, at that field', () => {
      expect(() => whole({ colors: 'any', file, color() {} }, FILE_EXT)).toThrow(shape('formats[0].write.color'));
    });
    it('is a function or nothing', () => {
      expect(() => whole({ colors: 'any', file: 1 }, FILE_EXT)).toThrow(shape('formats[0].write.file'));
    });
    it('leaves a writer without file needing text, color and lineEnd', () => {
      expect(() => whole({ colors: 'any' }, FILE_EXT)).toThrow(shape('formats[0].write.text'));
    });
    it('may leave out extensions, which are then an empty frozen list', () => {
      const [def] = whole({ colors: 'any', file });
      expect(def.extensions).toEqual([]);
      expect(Object.isFrozen(def.extensions)).toBe(true);
    });
    describe('layout (level 7)', () => {
      const layout = () => null;
      it('is read beside file, a function, null when absent', () => {
        expect(whole({ colors: 'any', file, layout }, FILE_EXT, 7)[0].write.layout).toBe(layout);
        expect(whole({ colors: 'any', file }, FILE_EXT, 7)[0].write.layout).toBe(null);
      });
      it('is refused below level 7, at write.layout', () => {
        expect(() => whole({ colors: 'any', file, layout }, FILE_EXT, 6)).toThrow(shape('formats[0].write.layout'));
      });
      it('is refused without file, and when not a function', () => {
        expect(() => whole({ colors: 'any', text: 'utf8', color() {}, lineEnd() {}, layout }, FILE_EXT, 7)).toThrow(shape('formats[0].write.layout'));
        expect(() => whole({ colors: 'any', file, layout: 1 }, FILE_EXT, 7)).toThrow(shape('formats[0].write.layout'));
      });
    });
    it('still needs extensions without file, or with read', () => {
      const cell = { colors: 'any', text: 'utf8', color() {}, lineEnd() {} };
      expect(() => whole(cell)).toThrow(shape('formats[0].extensions'));
      expect(() => whole({ colors: 'any', file }, { read: FORMAT.read })).toThrow(shape('formats[0].extensions'));
    });
  });

  it("a format's cannot with a wide character is refused in words that name no solver, in English and French", () => {
    let refused = null;
    try { withWrite({ cannot: 'a中' }); } catch (error) { refused = error; }
    expect(refused).toMatchObject({ code: 'badChar', detail: { char: '中' } });
    expect(t(`plugins.errors.${refused.code}`, refused.detail)).not.toMatch(/solver/i);
    const fr = JSON.parse(readFileSync(new URL('../../src/i18n/locales/fr.json', import.meta.url), 'utf8'));
    expect(fr.plugins.errors.badChar).not.toMatch(/solveur/i);
  });

  it('takes 32 chars, 8 bytes a char and 32 characters that cannot be written', () => {
    const thirtyTwo = Object.fromEntries(Array.from({ length: 32 }, (_, i) => [String.fromCharCode(0x41 + i), [i]]));
    expect(Object.keys(withWrite({ chars: thirtyTwo })[0].write.chars)).toHaveLength(32);
    expect(withWrite({ chars: { a: [1, 2, 3, 4, 5, 6, 7, 8] } })[0].write.chars.a).toHaveLength(8);
    expect(withWrite({ cannot: 'x'.repeat(32) })[0].write.cannot).toHaveLength(32);
  });

  it('refuses nine formats, a repeated id, and a format whose getter throws', () => {
    const nine = Array.from({ length: 9 }, (_, i) => ({ ...FORMAT, id: `f${i}` }));
    expect(() => readScript({ default: { formats: nine } }, 3)).toThrow(shape('formats'));
    expect(() => formatsOf(FORMAT, FORMAT)).toThrow(shape('formats[1].id'));
    expect(() => formatsOf({ ...FORMAT, get name() { throw new Error('no'); } })).toThrow(shape('formats[0]'));
  });

  it('reads a format\'s fields once and never calls its functions', () => {
    let reads = 0, calls = 0;
    const tricky = { ...FORMAT, get extensions() { return reads++ === 0 ? ['msg'] : ['png']; }, claims: () => { calls++; } };
    expect(formatsOf(tricky)[0].extensions).toEqual(['msg']);
    expect([reads, calls]).toEqual([1, 0]);
  });
});

// Words by language (level 3): every name, an option's name and a choice's words may be an object of language tags to
// words, the first the fallback, kept frozen; below level 3 each is refused at its own field, in the script's words
// (scriptShape) as any field of a script is. Each language's words keep the field's own rules.
describe('readScript: words by language', () => {
  const W = { en: 'Smear', fr: 'Étaler' };
  const choice = (words) => ({ id: 'mode', kind: 'choice', name: 'Mode', choices: ['Soft', words], default: 0 });
  const named = (words) => ({ id: 'width', kind: 'slider', name: words, min: 1, max: 9, step: 1, default: 3 });
  const cases = [
    ['solvers', { ...OUTLINE_LIKE, name: W }, (s) => s.solvers[0].name, 'solvers[0].name'],
    ['solvers', { ...OUTLINE_LIKE, options: [named(W)] }, (s) => s.solvers[0].options[0].name, 'solvers[0].options[0].name'],
    ['brushes', { ...BRUSH, name: W }, (s) => s.brushes[0].name, 'brushes[0].name'],
    ['brushes', { ...BRUSH, options: [named(W)] }, (s) => s.brushes[0].options[0].name, 'brushes[0].options[0].name'],
    ['brushes', { ...BRUSH, size: undefined, options: [choice(W)] }, (s) => s.brushes[0].options[0].choices[1], 'brushes[0].options[0].choices[1]'],
    ['shapes', { ...SHAPE, name: W }, (s) => s.shapes[0].name, 'shapes[0].name'],
    ['filters', { ...FILTER, name: W }, (s) => s.filters[0].name, 'filters[0].name'],
    ['filters', { ...FILTER, options: [{ ...FILTER.options[0], name: W }] }, (s) => s.filters[0].options[0].name, 'filters[0].options[0].name'],
    ['formats', { ...FORMAT, name: W }, (s) => s.formats[0].name, 'formats[0].name'],
    ['formats', { ...FORMAT, write: { ...FORMAT.write, options: [choice(W)] } }, (s) => s.formats[0].options[0].choices[1], 'formats[0].write.options[0].choices[1]'],
  ];

  it.each(cases)('takes %s words at level 3 (%#)', (kind, item, kept) => {
    const words = kept(readScript({ default: { [kind]: [item] } }, 3));
    expect(words).toEqual(W);
    expect(Object.isFrozen(words)).toBe(true);
  });

  it.each(cases.filter(([kind]) => kind !== 'formats'))('refuses %s words at level 2 at the field (%#)', (kind, item, _, field) => {
    expect(() => readScript({ default: { [kind]: [item] } }, 2)).toThrow(shape(field));
  });

  it('refuses words by language that break the field\'s rules as any bad name is', () => {
    expect(() => readOf('brushes', { ...BRUSH, name: { en: 'Smear', fr: 'x'.repeat(41) } })).toThrow(shape('brushes[0].name'));
    expect(() => readOf('brushes', { ...BRUSH, name: { en: 'Smear', FR: 'Étaler' } })).toThrow(shape('brushes[0].name'));
    expect(() => readOf('brushes', { ...BRUSH, size: undefined, options: [choice({ en: 'Hard‎' })] })).toThrow(shape('brushes[0].options[0]'));
    expect(readOf('brushes', { ...BRUSH, name: { en: '👩‍🎨'.repeat(8) } }).brushes[0].name.en).toHaveLength(40); // characters, not code units
  });

  it('reads a words object\'s keys and values once, into a copy', () => {
    let reads = 0;
    const words = { en: 'Smear', get fr() { reads++; return 'Étaler'; } };
    const [def] = readOf('brushes', { ...BRUSH, name: words }).brushes;
    expect([def.name, reads]).toEqual([{ en: 'Smear', fr: 'Étaler' }, 1]);
    expect(def.name).not.toBe(words);
  });
});

// Cell data (level 5): kinds of record a plugin keeps on grid cells, and the script-level save.
describe('cell data', () => {
  const SLIDER = { id: 'h', kind: 'slider', name: 'H', min: 0, max: 100, step: 1, default: 1 };
  const TEXT = { id: 'note', kind: 'text', name: 'Note', default: '', most: 40 };
  const KIND = { id: 'mark', name: 'Mark', fields: [SLIDER, TEXT], draw() {} };
  const cell = (change, extra = {}) => ({ default: { cellData: [{ ...KIND, ...change }], ...extra } });

  it('a level-5 script declares cell data', () => {
    const parts = readScript(cell({}, { save() {} }), 5);
    expect(parts.cellData[0].fields[1]).toEqual(TEXT);
    expect(typeof parts.save).toBe('function');
    expect(Object.isFrozen(parts.cellData[0])).toBe(true);
    expect(readScript(cell({}), 5).save).toBe(null);
  });

  it('a level-7 kind may say which layers take it: accepts, read and not called', () => {
    let calls = 0;
    const accepts = () => { calls++; return true; };
    expect(readScript(cell({ accepts }), 7).cellData[0].accepts).toBe(accepts);
    expect(readScript(cell({}), 7).cellData[0].accepts).toBe(null);
    expect(calls).toBe(0);
  });

  it.each([
    ['cellData at level 4', () => readScript(cell({}), 4), 'cellData'],
    ['save at level 4', () => readScript({ default: { solvers: [OUTLINE_LIKE], save() {} } }, 4), 'save'],
    ['save with no cellData', () => readScript({ default: { solvers: [OUTLINE_LIKE], save() {} } }, 5), 'save'],
    ['save with an empty cellData', () => readScript({ default: { solvers: [OUTLINE_LIKE], cellData: [], save() {} } }, 5), 'save'],
    ['a kind without draw', () => readScript(cell({ draw: undefined }), 5), 'cellData[0].draw'],
    ['accepts at level 6', () => readScript(cell({ accepts: () => true }), 6), 'cellData[0].accepts'],
    ['accepts not a function', () => readScript(cell({ accepts: true }), 7), 'cellData[0].accepts'],
    ['a text field in a brush', () => readScript({ default: { brushes: [{ ...BRUSH, options: [TEXT] }] } }, 5), 'brushes[0].options[0]'],
    ['most 0', () => readScript(cell({ fields: [{ ...TEXT, most: 0 }] }), 5), 'cellData[0].fields[0]'],
    ['most 1.5', () => readScript(cell({ fields: [{ ...TEXT, most: 1.5 }] }), 5), 'cellData[0].fields[0]'],
    ['a default longer than most', () => readScript(cell({ fields: [{ ...TEXT, default: 'abcd', most: 3 }] }), 5), 'cellData[0].fields[0]'],
    ['a default with a line break', () => readScript(cell({ fields: [{ ...TEXT, default: 'a\nb' }] }), 5), 'cellData[0].fields[0]'],
    ['13 fields', () => readScript(cell({ fields: Array.from({ length: 13 }, (_, i) => ({ ...SLIDER, id: `f${i}` })) }), 5), 'cellData[0].fields'],
    ['9 kinds', () => readScript({ default: { cellData: Array.from({ length: 9 }, (_, i) => ({ ...KIND, id: `k${i}` })) } }, 5), 'cellData'],
  ])('refuses %s', (_, run, field) => {
    expect(run).toThrow(shape(field));
  });

  it('a text field\'s most is optional, any positive whole number', () => {
    const free = { ...TEXT };
    delete free.most;
    expect(readScript(cell({ fields: [free] }), 5).cellData[0].fields[0]).toEqual(free);
    expect(readScript(cell({ fields: [{ ...TEXT, most: 1000 }] }), 5).cellData[0].fields[0].most).toBe(1000);
    const def = readScript(cell({ fields: [free] }), 5).cellData[0];
    expect(fieldValues(def, { note: 'x'.repeat(5000) }).note).toBe('x'.repeat(5000));
  });

  it('a number field is read as a slider is, and a typed number is held to it', () => {
    const NUMBER = { id: 'w', kind: 'number', name: 'W', min: 0, max: 100, step: 1, default: 1 };
    const def = readScript(cell({ fields: [NUMBER] }), 5).cellData[0];
    expect(def.fields[0]).toEqual(NUMBER);
    expect(fieldValues(def, { w: 500 }).w).toBe(1);
    expect(fieldValues(def, { w: 40 }).w).toBe(40);
    const [field] = def.fields;
    expect(fieldNumber(field, '7')).toBe(7);
    expect(fieldNumber(field, '150')).toBe(100);
    expect(fieldNumber(field, '-3')).toBe(0);
    expect(fieldNumber(field, '2.6')).toBe(3);
    expect(fieldNumber(field, '')).toBe(null);
    expect(fieldNumber(field, 'x')).toBe(null);
    expect(fieldNumber({ ...NUMBER, min: 0.5, max: 2, step: 0.25 }, '1.3')).toBe(1.25);
    for (const bad of [{ ...NUMBER, min: 5, max: 5 }, { ...NUMBER, default: 101 }, { ...NUMBER, step: 0 }]) {
      expect(() => readScript(cell({ fields: [bad] }), 5)).toThrow(shape('cellData[0].fields[0]'));
    }
    expect(() => readScript(cell({ fields: [{ ...NUMBER, most: 3 }] }), 5)).toThrow(shape('cellData[0].fields[0].most'));
    expect(() => readScript({ default: { brushes: [{ ...BRUSH, options: [NUMBER] }] } }, 5)).toThrow(shape('brushes[0].options[0]'));
  });

  it('recordValues holds the declared fields and keeps every other value', () => {
    const def = readScript(cell({ fields: [{ ...SLIDER, max: 10, default: 2 }] }), 5).cellData[0];
    expect(recordValues(def, { h: 50, note: [1, { a: 2 }], 'Any name': true })).toEqual({ h: 2, note: [1, { a: 2 }], 'Any name': true });
    expect(recordValues(def, {})).toEqual({ h: 2 });
  });

  it('fieldValues keeps what fits and defaults the rest', () => {
    const def = readScript(cell({ fields: [{ ...SLIDER, max: 10, default: 2 }, { ...TEXT, most: 3 }] }), 5).cellData[0];
    expect(fieldValues(def, { h: 50, note: 'abcd', gone: 1 })).toEqual({ h: 2, note: '' });
    expect(fieldValues(def, { h: 7, note: 'abc' })).toEqual({ h: 7, note: 'abc' });
  });
});

// Layer settings (level 7): kinds of record a plugin keeps on a layer, with fields as a cell data kind's, and accepts.
describe('layer settings', () => {
  const MODE = { id: 'mode', kind: 'choice', name: 'Mode', choices: ['Grow', 'Scale'], default: 0 };
  const NOTE = { id: 'note', kind: 'text', name: 'Note', default: '' };
  const KIND = { id: 'resize', name: 'Resize', fields: [MODE, NOTE] };
  const setting = (change = {}, extra = {}) => ({ default: { layerSettings: [{ ...KIND, ...change }], ...extra } });

  it('a level-7 script declares them, alone or with save, and accepts is read, not called', () => {
    let calls = 0;
    const accepts = () => { calls++; return true; };
    const parts = readScript(setting({ accepts }, { save() {} }), 7);
    expect(parts.layerSettings[0]).toEqual({ ...KIND, accepts });
    expect(Object.isFrozen(parts.layerSettings[0])).toBe(true);
    expect(typeof parts.save).toBe('function');
    expect(calls).toBe(0);
    expect(readScript(setting()).layerSettings[0].accepts).toBe(null);
    expect(readScript(setting()).cellData).toEqual([]);
  });

  it.each([
    ['layerSettings at level 6', () => readScript(setting(), 6), 'layerSettings'],
    ['a kind that isn\'t an object', () => readScript({ default: { layerSettings: ['x'] } }, 7), 'layerSettings[0]'],
    ['a bad id', () => readScript(setting({ id: 'Bad id' }), 7), 'layerSettings[0].id'],
    ['no name', () => readScript(setting({ name: undefined }), 7), 'layerSettings[0].name'],
    ['a bad field', () => readScript(setting({ fields: [{ ...NOTE, most: 0 }] }), 7), 'layerSettings[0].fields[0]'],
    ['accepts not a function', () => readScript(setting({ accepts: true }), 7), 'layerSettings[0].accepts'],
    ['a field it doesn\'t know', () => readScript(setting({ draw() {} }), 7), 'layerSettings[0].draw'],
    ['two kinds with one id', () => readScript({ default: { layerSettings: [KIND, KIND] } }, 7), 'layerSettings[1].id'],
    ['save with an empty layerSettings', () => readScript({ default: { solvers: [OUTLINE_LIKE], layerSettings: [], save() {} } }, 7), 'save'],
  ])('refuses %s', (_, run, field) => {
    expect(run).toThrow(shape(field));
  });

  // Level 8: a layer setting's fields may say when they show (when), a number may have a value meaning none (off), and
  // a field may be a position.
  const SPOT = { id: 'spot', kind: 'position', name: 'Spot', default: '0% 0%', when: { mode: 0 } };
  const CAP = { id: 'cap', kind: 'number', name: 'Cap', min: 1, max: 300, step: 1, default: 0, off: 0, when: { mode: [0] } };
  const FLAG = { id: 'flag', kind: 'checkbox', name: 'Flag', default: false };
  const fields = (...list) => setting({ fields: list });

  it('a layer setting\'s fields take when, a number\'s off and a position at level 8', () => {
    const [def] = readScript(fields(MODE, SPOT, CAP), 8).layerSettings;
    expect(def.fields).toEqual([MODE, { ...SPOT, when: { mode: [0] } }, CAP]);
    expect(Object.isFrozen(def.fields[1].when) && Object.isFrozen(def.fields[1].when.mode) && Object.isFrozen(def.fields[2].when)).toBe(true);
  });

  it.each([
    ['when at level 7', () => readScript(fields(MODE, { ...FLAG, when: { mode: 0 } }), 7), 'layerSettings[0].fields[1].when'],
    ['a position at level 7', () => readScript(fields(MODE, SPOT), 7), 'layerSettings[0].fields[1]'],
    ['off at level 7', () => readScript(fields(MODE, { ...CAP, when: undefined, default: 1 }), 7), 'layerSettings[0].fields[1].off'],
    ['when in a cell data kind', () => readScript({ default: { cellData: [{ id: 'k', name: 'K', fields: [{ ...FLAG, when: { x: 0 } }, { ...FLAG, id: 'x' }], draw() {} }] } }, 8), 'cellData[0].fields[0].when'],
    ['a position in a solver\'s options', () => readScript({ default: { solvers: [{ ...OUTLINE_LIKE, options: [{ ...SPOT, when: undefined }] }] } }, 8), 'solvers[0].options[0]'],
    ['when naming no field', () => readScript(fields(MODE, { ...FLAG, when: { nope: 0 } }), 8), 'layerSettings[0].fields[1]'],
    ['when naming itself', () => readScript(fields(MODE, { ...FLAG, when: { flag: true } }), 8), 'layerSettings[0].fields[1]'],
    ['when naming a field with a when', () => readScript(fields(MODE, SPOT, { ...FLAG, when: { spot: '0% 0%' } }), 8), 'layerSettings[0].fields[2]'],
    ['an empty when', () => readScript(fields(MODE, { ...FLAG, when: {} }), 8), 'layerSettings[0].fields[1]'],
    ['an empty list', () => readScript(fields(MODE, { ...FLAG, when: { mode: [] } }), 8), 'layerSettings[0].fields[1]'],
    ['a when that isn\'t an object', () => readScript(fields(MODE, { ...FLAG, when: [0] }), 8), 'layerSettings[0].fields[1]'],
    ['a choice out of range', () => readScript(fields(MODE, { ...FLAG, when: { mode: 2 } }), 8), 'layerSettings[0].fields[1]'],
    ['a checkbox\'s value not a boolean', () => readScript(fields(MODE, FLAG, { ...SPOT, when: { flag: 'yes' } }), 8), 'layerSettings[0].fields[2]'],
    ['9 values', () => readScript(fields(MODE, { ...FLAG, when: { mode: [0, 1, 0, 1, 0, 1, 0, 1, 0] } }), 8), 'layerSettings[0].fields[1]'],
    ['off inside min..max', () => readScript(fields(MODE, { ...CAP, off: 5 }), 8), 'layerSettings[0].fields[1]'],
    ['a default neither in range nor off', () => readScript(fields(MODE, { ...CAP, default: 400 }), 8), 'layerSettings[0].fields[1]'],
    ['a position\'s default left', () => readScript(fields(MODE, { ...SPOT, default: 'left' }), 8), 'layerSettings[0].fields[1]'],
    ['a position\'s default of three parts', () => readScript(fields(MODE, { ...SPOT, default: '1 2 3' }), 8), 'layerSettings[0].fields[1]'],
  ])('refuses %s', (_, run, field) => {
    expect(run).toThrow(shape(field));
  });

  it('a when may name a number by its off, a text, a position and a color', () => {
    const NOTE8 = { ...NOTE, id: 'words' };
    const COLOR = { id: 'tint', kind: 'color', name: 'Tint', default: '#000000' };
    const when = { cap: [0, 7], words: 'x', spot: '10 20%', tint: '#ffffff' };
    const [def] = readScript(fields({ ...CAP, when: undefined }, NOTE8, { ...SPOT, when: undefined }, COLOR, { ...FLAG, when }), 8).layerSettings;
    expect(def.fields[4].when).toEqual({ cap: [0, 7], words: ['x'], spot: ['10 20%'], tint: ['#ffffff'] });
  });
});
