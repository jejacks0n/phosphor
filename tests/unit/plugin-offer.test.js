// Which plugin would open a file Phosphor can't read (docs/plugins.md): an installed one that's off, else the
// Marketplace's official ones that open its extension, else its third-party ones; never over a copy from a file.
import { describe, expect, test } from 'vitest';
import { pickOffer } from '@/plugins/offer';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';
const manifest = (id, name, version, opens) => ({ id, name: { en: name }, version, ...(opens ? { opens } : {}) });
const entry = (id, name, { official = id.startsWith('phosphor.'), version = '1.0.0', opens = ['msg'], repo } = {}) =>
  ({ official, repo: repo ?? (official ? 'jejacks0n/phosphor' : `${id.split('.')[0]}/plugin`), path: official ? `plugins/${id}` : '', commit: COMMIT, manifest: manifest(id, name, version, opens) });
const record = (id, name, { enabled = true, version = '1.0.0', opens, listing } = {}) =>
  ({ id, enabled, manifest: manifest(id, name, version, opens), ...(listing ? { listing } : {}) });
const listingOf = ({ repo, path, commit }) => ({ repo, path, commit });
const ask = (ext, given = {}) => pickOffer(ext, { records: [], hungOff: null, entries: [], marketStatus: 'ready', ...given });

const synchronet = entry('phosphor.synchronet', 'Synchronet', { version: '1.1.0', opens: ['msg', 'asc'] });
const kimMsg = entry('kim.msg', 'Kim\'s msg', { official: false });
const annMsg = entry('ann.msg', 'Ann\'s msg', { official: false });

describe('pickOffer', () => {
  test('an installed plugin that is off and opens the extension is turned on, before any entry is looked at', () => {
    const off = record('kim.msg', 'Kim\'s msg', { enabled: false, opens: ['msg'] });
    expect(ask('msg', { records: [off], entries: [synchronet] })).toEqual({ kind: 'enable', record: off });
    expect(ask('msg', { records: [off], marketStatus: 'failed' })).toEqual({ kind: 'enable', record: off });
  });

  test('one Phosphor turned off this visit for hanging is no offer, with why and the record', () => {
    const off = record('kim.msg', 'Kim\'s msg', { enabled: false, opens: ['msg'] });
    expect(ask('msg', { records: [off], hungOff: 'kim.msg', entries: [synchronet] })).toEqual({ kind: 'none', why: 'hung', record: off });
  });

  test('another off plugin that opens it is turned on over the hung one', () => {
    const hung = record('ann.msg', 'Ann\'s msg', { enabled: false, opens: ['msg'] });
    const other = record('kim.msg', 'Kim\'s msg', { enabled: false, opens: ['msg'] });
    expect(ask('msg', { records: [hung, other], hungOff: 'ann.msg' })).toEqual({ kind: 'enable', record: other });
  });

  test('the hung plugin is not offered Update and open either, over installs of others', () => {
    const older = record('phosphor.synchronet', 'Synchronet', { enabled: false, version: '1.0.0', listing: listingOf(synchronet) });
    const another = entry('phosphor.another', 'Another');
    expect(ask('msg', { records: [older], hungOff: 'phosphor.synchronet', entries: [synchronet, another] }))
      .toEqual({ kind: 'none', why: 'hung', record: older });
  });

  test('an off plugin that opens other extensions, or an on one, is not offered', () => {
    const records = [record('kim.asc', 'Kim\'s asc', { enabled: false, opens: ['asc'] }), record('ann.txt', 'Ann', { enabled: false })];
    expect(ask('msg', { records })).toEqual({ kind: 'none', why: null });
  });

  test('official entries alone when any official one opens the extension', () => {
    expect(ask('msg', { entries: [kimMsg, synchronet, annMsg] })).toEqual({ kind: 'install', entries: [synchronet] });
    expect(ask('asc', { entries: [kimMsg, synchronet] })).toEqual({ kind: 'install', entries: [synchronet] });
  });

  test('third-party entries, by shown name, when no official one opens it', () => {
    expect(ask('msg', { entries: [kimMsg, entry('phosphor.other', 'Other', { opens: ['asc'] }), annMsg] }))
      .toEqual({ kind: 'install', entries: [annMsg, kimMsg] });
  });

  test('a plugin installed from the Marketplace in an older version that lacks the extension is updated', () => {
    const older = record('phosphor.synchronet', 'Synchronet', { version: '1.0.0', listing: listingOf(synchronet) });
    expect(ask('msg', { records: [older], entries: [synchronet] })).toEqual({ kind: 'update', entry: synchronet, record: older });
    const olderOff = { ...older, enabled: false };
    expect(ask('msg', { records: [olderOff], entries: [synchronet] })).toEqual({ kind: 'update', entry: synchronet, record: olderOff });
  });

  test('an entry whose plugin was installed from a file or folder is left out', () => {
    const own = record('phosphor.synchronet', 'Synchronet', { version: '1.0.0' });
    expect(ask('msg', { records: [own], entries: [synchronet] })).toEqual({ kind: 'none', why: null });
    // and it doesn't let a third-party listing take the extension over
    expect(ask('msg', { records: [own], entries: [synchronet, kimMsg] })).toEqual({ kind: 'none', why: null });
  });

  test('no candidates is no offer; a list that could not be had says so', () => {
    expect(ask('msg', { entries: [entry('phosphor.other', 'Other', { opens: ['asc'] }), entry('kim.none', 'None', { official: false, opens: null })] }))
      .toEqual({ kind: 'none', why: null });
    expect(ask('msg', { marketStatus: 'failed' })).toEqual({ kind: 'none', why: 'unreachable' });
  });
});
