// The table of addresses: which tab, SOCIAL page or the lobby each path is, and where a page may land.
import { test, expect, vi, afterEach } from 'vitest';
import { PLACES, pathOf, arrivalPage, fromHashAddress } from '../../src/lib/addresses.js';

afterEach(() => vi.unstubAllEnvs());

test('every tab and page round-trips through its path; the lobby has none of its own; the old /pixel is ANSI', () => {
  for (const [path, { tab, page, lobby }] of PLACES) {
    if (lobby) expect(path).toBe('/social');
    else if (path === '/pixel') expect(pathOf({ tab })).toBe('/ansi');
    else expect(pathOf(page ? { tab: 'output', page } : { tab })).toBe(path);
  }
  expect(pathOf({ tab: 'output', page: 'lobby' })).toBe('/ansi');
});
test('/vector is the VECTOR tab, between ANSI and SAUCE', () => {
  expect(pathOf({ tab: 'vector' })).toBe('/vector');
  const paths = PLACES.map(([path]) => path);
  expect(paths.indexOf('/vector')).toBe(paths.indexOf('/ansi') + 1);
  expect(paths.indexOf('/sauce')).toBe(paths.indexOf('/vector') + 1);
});
test('a page open is the address, over whichever tab', () => {
  expect(pathOf({ tab: 'sauce', page: 'account' })).toBe('/social/account');
  expect(pathOf({ tab: 'room', page: 'sign-in' })).toBe('/social/sign-in');
});
test('with nothing open the art tabs are the start screen, at /; ROOM and a page aren\'t', () => {
  for (const tab of ['output', 'vector', 'sauce']) expect(pathOf({ tab, empty: true })).toBe('/');
  expect(pathOf({ tab: 'room', empty: true })).toBe('/room');
  expect(pathOf({ tab: 'output', page: 'account', empty: true })).toBe('/social/account');
});
const known = { signedIn: false, needsOnboarding: false, resetToken: null, codePending: false, canStart: false };
test.each([
  ['account', {}, 'sign-in'], ['account', { signedIn: true }, 'account'],
  ['blocked', {}, 'sign-in'], ['blocked', { signedIn: true }, 'blocked'],
  ['two-factor', {}, 'lobby'], ['two-factor', { codePending: true }, 'two-factor'],
  ['reset', {}, 'lobby'], ['reset', { resetToken: 't' }, 'reset'],
  ['sign-in', { signedIn: true }, 'lobby'], ['create', { signedIn: true }, 'lobby'], ['sign-in', {}, 'sign-in'],
  ['forgot', { signedIn: true }, 'forgot'],   // Account's "Forgot your password?"
  ['onboarding', {}, 'lobby'], ['onboarding', { needsOnboarding: true }, 'onboarding'],
  ['start-room', {}, 'lobby'], ['start-room', { canStart: true }, 'start-room'],
])('%s with %o lands on %s', (page, fields, expected) => expect(arrivalPage(page, { ...known, ...fields })).toBe(expected));
test('desktop arrivalPage sends sign-in and account to lobby; hosting stays', () => {
  vi.stubEnv('VITE_DESKTOP', '1');
  for (const page of ['sign-in', 'create', 'forgot', 'account', 'blocked', 'two-factor', 'reset', 'onboarding']) {
    expect(arrivalPage(page, { ...known, signedIn: true, needsOnboarding: true, resetToken: 't', codePending: true })).toBe('lobby');
  }
  expect(arrivalPage('lobby', known)).toBe('lobby');
  expect(arrivalPage('start-room', known)).toBe('start-room');   // anyone hosts on desktop
});
test.each([
  ['https://phosphor.work/#/social?room=abc123', '/social?room=abc123'],
  ['https://phosphor.work/?plugins=off#/ansi', '/ansi?plugins=off'],
  ['https://phosphor.work/#/', '/'],
  ['https://phosphor.work/?room=a&plugins=off#/pixel?room=b', '/pixel?room=b&plugins=off'],   // the hash's query wins
  ['https://phosphor.work/#//evil.example/x', '/evil.example/x'],   // never another origin
  ['https://phosphor.work/#/.//evil.example/x', '/evil.example/x'],
  ['https://phosphor.work/#/\\evil.example/x', '/evil.example/x'],   // a backslash is a slash to the URL parser
  ['https://phosphor.work/social', null],
  ['https://phosphor.work/#section', null],
])('an old hash address %s is the path address %s', (href, expected) => expect(fromHashAddress(href)).toBe(expected));
test.each(['https://phosphor.work/#/\\[', 'https://phosphor.work/#/\\a:99999', 'https://phosphor.work/#/\\\\'])('an old hash address %s never throws: a path of this origin or null', (href) => {
  const path = fromHashAddress(href);
  if (path !== null) expect(new URL(path, 'https://phosphor.work').origin).toBe('https://phosphor.work');
});
