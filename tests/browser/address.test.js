// The address and the stores keeping each other in step (followAddress), with real stores and a
// router on a memory history.
import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import { createMemoryHistory } from 'vue-router';
import { getActivePinia, setActivePinia } from 'pinia';
import { createTestApp, loadImage } from '../support/app.js';
import { useSocialStore } from '@/store/SocialStore';
import { useRoomStore, hasLeftRoom } from '@/store/RoomStore';
import { forgetKey } from '@/social/keys';
import { ownSocialDatabase } from '../support/socialDatabase.js';
import { fakeServer, member, sockets, useFakeSockets } from '../support/socialServer.js';
import { createAddressRouter, followAddress, hashAddresses } from '@/router';
import { cancelOnBack } from '@/lib/focus';

const GRADIENT = '/tests/fixtures/images/gradient.png';
const ID = 'abcdefghij', OTHER = 'bcdefghijk';
let pinia, project, workspace, social, room, router, stop, push, replace;

// The router's work is promises, so a macrotask sees it through.
const settled = async () => {
  for (let i = 0; i < 3; i++) await new Promise((resolve) => setTimeout(resolve));
};
const path = () => router.currentRoute.value.path;
const address = () => router.currentRoute.value.fullPath;
const roomSockets = () => sockets.filter((s) => s.url.includes('/api/rooms/'));
const desktop = (matches) => vi.stubGlobal('matchMedia', () => ({ matches }));

// A page load at an address, up to where autosave has yet to answer.
async function landing(address) {
  setActivePinia(pinia);   // the last test's async work, finishing late, makes its own stores the active ones
  router = createAddressRouter(createMemoryHistory());
  stop = followAddress(router);
  await router.replace(address);
  await settled();
}

// And past it, counting the navigations from here on.
async function landed(address = '/') {
  await landing(address);
  workspace.documentSettled = true;
  await settled();
  push = vi.spyOn(router, 'push');
  replace = vi.spyOn(router, 'replace');
}

// The server, with you signed in as `session` (or no one): SOCIAL pages wait for who you are.
const serverFor = (session = null) => Object.assign(fakeServer(), { session });

beforeEach(async () => {
  ({ project, workspace } = await createTestApp());
  pinia = getActivePinia();
  social = useSocialStore();
  room = useRoomStore();
  await loadImage(project, GRADIENT);   // art open: with nothing open the art tabs are the start screen, at /
  sessionStorage.removeItem('phosphor-left-rooms');
  ownSocialDatabase('address');   // its own copy: the files run side by side
  forgetKey();
  desktop(true);
});

afterEach(() => {
  stop?.();
  room.close({ spent: false });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test('a tab change is one step, and Back undoes it', async () => {
  await loadImage(project, GRADIENT);
  await landed();
  workspace.editorTab = 'sauce';
  await settled();
  expect(path()).toBe('/sauce');
  expect(push).toHaveBeenCalledTimes(1);

  router.back();
  await settled();
  expect(workspace.editorTab).toBe('input');
  expect(path()).toBe('/pixel');
  expect(push).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalled();

  router.forward();
  await settled();
  expect(workspace.editorTab).toBe('sauce');
});

// A dialog that asks (Export, say: ModalDialog), canceled as Back or its own button would.
function askDialog() {
  let stopBack;
  const cancel = vi.fn(() => stopBack());
  stopBack = cancelOnBack(cancel);
  return { cancel, close: () => stopBack() };
}

test('a dialog that asks is an entry of its own: Back closes it and the page stays; the next Back goes back', async () => {
  await landed();
  workspace.editorTab = 'sauce';
  await settled();
  const { cancel } = askDialog();
  await settled();
  expect(push).toHaveBeenCalledTimes(2);
  expect(path()).toBe('/sauce');

  router.back();
  await settled();
  expect(cancel).toHaveBeenCalledTimes(1);
  expect([workspace.editorTab, path()]).toEqual(['sauce', '/sauce']);

  router.back();
  await settled();
  expect([workspace.editorTab, path()]).toEqual(['input', '/pixel']);
  expect(cancel).toHaveBeenCalledTimes(1);
});

test('a dialog that asks, closed by itself, takes its entry with it', async () => {
  await landed();
  workspace.editorTab = 'sauce';
  await settled();
  const { cancel, close } = askDialog();
  await settled();
  close();
  await settled();
  expect(path()).toBe('/sauce');

  router.back();   // past nothing left over
  await settled();
  expect([workspace.editorTab, path()]).toEqual(['input', '/pixel']);
  expect(cancel).not.toHaveBeenCalled();
});

test('a dialog whose answer moves the address gives its entry to the new place, leaving nothing under it', async () => {
  await landed('/pixel');
  const { cancel, close } = askDialog();   // the room link's question, say: Join
  await settled();
  workspace.editorTab = 'sauce';   // the address moves before the dialog has gone
  await settled();
  close();
  await settled();
  expect(path()).toBe('/sauce');

  router.back();
  await settled();
  expect([workspace.editorTab, path()]).toEqual(['input', '/pixel']);
  expect(cancel).not.toHaveBeenCalled();
});

test('a legal page read over a dialog that asks is closed by Back first, then the dialog under it', async () => {
  await landed('/sauce');
  const { cancel } = askDialog();   // Report, whose Guidelines link opens the legal page over it
  await settled();
  workspace.legalPage = 'guidelines';
  await settled();
  expect(address()).toBe('/sauce?dialog=guidelines');

  router.back();
  await settled();
  expect([workspace.legalPage, address()]).toEqual([null, '/sauce']);
  expect(cancel).not.toHaveBeenCalled();
  router.back();
  await settled();
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(address()).toBe('/sauce');
});

test('Settings is in the address: opening it is a step, Back closes it, Forward opens it again', async () => {
  await landed('/ansi');
  workspace.settingsDialog = 'general';
  await settled();
  expect(address()).toBe('/ansi?dialog=settings');
  expect(push).toHaveBeenCalledTimes(1);

  workspace.settingsDialog = 'plugins';   // a tab of it takes its entry
  await settled();
  expect(address()).toBe('/ansi?dialog=settings-plugins');
  expect(push).toHaveBeenCalledTimes(1);

  router.back();
  await settled();
  expect([workspace.settingsDialog, address()]).toEqual([false, '/ansi']);
  router.forward();
  await settled();
  expect(workspace.settingsDialog).toBe('plugins');
});

test('a dialog closed by its × goes back to where it opened, leaving nothing for Back to open again', async () => {
  await landed('/pixel');
  workspace.editorTab = 'sauce';
  await settled();
  workspace.showAboutModal = true;
  await settled();
  expect(address()).toBe('/sauce?dialog=about');
  workspace.legalPage = 'privacy';   // read over About: its entry
  await settled();
  expect(address()).toBe('/sauce?dialog=privacy');
  workspace.legalPage = null;
  await settled();
  expect(address()).toBe('/sauce?dialog=about');
  workspace.showAboutModal = false;
  await settled();
  expect(address()).toBe('/sauce');
  expect(push).toHaveBeenCalledTimes(2);

  router.back();
  await settled();
  expect([workspace.showAboutModal, address()]).toEqual([false, '/pixel']);
});

test('a link to a dialog lands on it, over the tab it names or the start screen, and closing it replaces', async () => {
  await landed('/ansi?dialog=settings-keyboard');
  expect([workspace.editorTab, workspace.settingsDialog]).toEqual(['output', 'keys']);
  workspace.settingsDialog = false;
  await settled();
  expect(address()).toBe('/ansi');
  expect(push).not.toHaveBeenCalled();

  stop();
  await landed('/sauce?dialog=nothing');   // one it doesn't know goes
  expect(address()).toBe('/sauce');

  stop();
  project.clearImage();
  await landed('/?dialog=about');
  expect([workspace.showAboutModal, address()]).toEqual([true, '/?dialog=about']);
});

test('a dialog over the start screen is a step, and Back leaves the start screen', async () => {
  project.clearImage();
  await landed();
  workspace.shortcutsOpen = true;
  await settled();
  expect(address()).toBe('/?dialog=shortcuts');
  expect(push).toHaveBeenCalledTimes(1);
  router.back();
  await settled();
  expect([workspace.shortcutsOpen, address()]).toEqual([false, '/']);
});

test('a legal page read over a SOCIAL page is named over it, and Back closes the legal page alone', async () => {
  await landed();
  social.page = 'create';
  await settled();
  workspace.legalPage = 'terms';
  await settled();
  expect(address()).toBe('/social/create?dialog=terms');
  router.back();
  await settled();
  expect([social.page, workspace.legalPage, address()]).toEqual(['create', null, '/social/create']);
});

test('a page opening over a tab is one step, and Back closes it', async () => {
  await landed();
  social.page = 'sign-in';   // the chat's Sign in to chat, say
  await settled();
  expect(path()).toBe('/social/sign-in');
  expect(push).toHaveBeenCalledTimes(1);

  router.back();
  await settled();
  expect([workspace.editorTab, social.page, path()]).toEqual(['input', 'lobby', '/pixel']);
});

test('two changes in one tick are one step', async () => {
  await landed();
  workspace.editorTab = 'sauce'; social.page = 'sign-in';
  await settled();
  expect(path()).toBe('/social/sign-in');
  expect(push).toHaveBeenCalledTimes(1);

  router.back();
  await settled();
  expect([workspace.editorTab, social.page]).toEqual(['input', 'lobby']);
});

test('an address that is already true navigates nowhere', async () => {
  await loadImage(project, GRADIENT);
  await landed('/ansi');
  expect(workspace.editorTab).toBe('output');
  workspace.editorTab = 'sauce';
  workspace.editorTab = 'output';   // and back, in one tick
  await settled();
  expect(push).not.toHaveBeenCalled();
  await router.push('/sauce');   // the address got there first
  await settled();
  expect(workspace.editorTab).toBe('sauce');
  expect(push).toHaveBeenCalledTimes(1);   // the one above
  expect(replace).not.toHaveBeenCalled();
});

test('a SOCIAL page is in the address both ways, over the tab underneath', async () => {
  serverFor(member());
  await landed('/social/account');
  await expect.poll(() => social.signedIn).toBe(true);
  expect([workspace.editorTab, social.page]).toEqual(['input', 'account']);

  social.page = 'lobby';   // closed
  await settled();
  expect(path()).toBe('/pixel');
  router.back();
  await settled();
  expect(social.page).toBe('account');
  router.forward();
  await settled();
  expect(social.page).toBe('lobby');

  workspace.editorTab = 'sauce';   // a tab changing under a page leaves the page's address
  social.page = 'forgot';
  await settled();
  push.mockClear();
  workspace.editorTab = 'output';
  await settled();
  expect(path()).toBe('/social/forgot');
  expect(push).not.toHaveBeenCalled();
});

test('Back onto /ansi with no image is the start screen at /, replacing', async () => {
  await loadImage(project, GRADIENT);
  await landed();
  workspace.editorTab = 'output';
  await settled();
  workspace.editorTab = 'sauce';
  await settled();
  expect(push).toHaveBeenCalledTimes(2);
  project.image = null;
  await settled();
  expect(path()).toBe('/');

  router.back();
  await settled();
  expect(workspace.editorTab).toBe('output');   // chosen underneath, for when something opens
  expect(path()).toBe('/');
  expect(push).toHaveBeenCalledTimes(2);
  expect(replace).toHaveBeenCalledTimes(2);
});

test('a page over the start screen is a step either way', async () => {
  project.clearImage();
  await landed();
  social.page = 'sign-in';
  await settled();
  expect(path()).toBe('/social/sign-in');
  expect(push).toHaveBeenCalledTimes(1);
  router.back();
  await settled();
  expect([path(), social.page]).toEqual(['/', 'lobby']);
  router.forward();
  await settled();
  expect(social.page).toBe('sign-in');
  social.page = 'lobby';   // closed
  await settled();
  expect(path()).toBe('/');
  expect(push).toHaveBeenCalledTimes(2);
});

test('a Back the moment the address moves cancels one of them, not each other without end', async () => {
  await loadImage(project, GRADIENT);
  await landed();
  workspace.editorTab = 'sauce';
  await settled();
  project.image = null;
  router.back();
  await settled();
  expect(path()).toBe('/');
  expect(replace.mock.calls.length).toBeLessThan(3);
});

test('art that comes before autosave has answered (a late restore) goes from / to the tab underneath, and closing goes back, neither a step', async () => {
  project.clearImage();
  await landed();
  expect(path()).toBe('/');
  workspace.editorTab = 'output';   // a blank canvas, say: the tab before the art
  await settled();
  expect(path()).toBe('/');
  await loadImage(project, GRADIENT);
  await settled();
  expect(path()).toBe('/ansi');

  project.image = null;   // New project
  await settled();
  expect(path()).toBe('/');
  expect(push).not.toHaveBeenCalled();
});

// Art you open yourself, from the start screen, once autosave has answered.
async function openedFromStart() {
  project.clearImage();
  await landed();
  workspace.documentAnswered = true;
  workspace.editorTab = 'output';   // a file, say: the tab chosen first
  await loadImage(project, GRADIENT);
  await settled();
}

test('art opened from the start screen is a step, and Back to the start screen closes it', async () => {
  await openedFromStart();
  expect(path()).toBe('/ansi');
  expect(push).toHaveBeenCalledTimes(1);
  workspace.editorTab = 'sauce';
  await settled();

  router.back();
  await settled();
  expect(path()).toBe('/ansi');   // a tab back, the art still open
  expect(project.image).not.toBe(null);
  router.back();
  await settled();
  expect(path()).toBe('/');
  expect(project.image).toBe(null);   // the start screen, with Pick up where you left off
  expect(push).toHaveBeenCalledTimes(2);
});

test('art opened from the start screen through a dialog that asks is still a step Back closes', async () => {
  project.clearImage();
  await landed();
  workspace.documentAnswered = true;
  const { close } = askDialog();   // a file's question, say
  await settled();
  workspace.editorTab = 'output';
  await loadImage(project, GRADIENT);   // answered: the art opens before the question has gone
  close();
  await settled();
  expect(path()).toBe('/ansi');

  router.back();
  await settled();
  expect(path()).toBe('/');
  expect(project.image).toBe(null);
});

test('Back to the start screen over unsaved work asks first: staying keeps the art and its address', async () => {
  await openedFromStart();
  project.typeAt(1, 1, 'A', { fg: '#ffee00', bg: '#0044aa' });
  project.commitEdit();
  const image = project.image;

  router.back();
  await settled();
  expect(project.image).toBe(image);
  const ask = workspace.unsavedAsk;
  expect(ask.name).toBe(null);   // New project's question
  workspace.unsavedAsk = null;
  ask.stay();   // Cancel
  await settled();
  expect(path()).toBe('/ansi');
  expect(project.image).toBe(image);

  router.back();
  await settled();
  const again = workspace.unsavedAsk;
  workspace.unsavedAsk = null;
  again.go();   // Close without saving
  await settled();
  expect(path()).toBe('/');
  expect(project.image).toBe(null);
});

test('New project after art opened from the start screen still replaces, and a / pasted in closes nothing', async () => {
  await openedFromStart();
  await router.push('/');   // pasted in: not the start screen's own entry
  await settled();
  expect(path()).toBe('/ansi');
  expect(project.image).not.toBe(null);

  replace.mockClear();
  push.mockClear();
  workspace.newProject();
  await settled();
  expect(path()).toBe('/');
  expect(push).not.toHaveBeenCalled();
  expect(replace).toHaveBeenCalledTimes(1);
});

test('/ with the app open is no step: it is replaced, and Back goes past it', async () => {
  await loadImage(project, GRADIENT);
  await landed();
  workspace.editorTab = 'sauce';
  await settled();
  push.mockClear();

  await router.push('/');   // #/ or an unknown path, pasted in
  await settled();
  expect(path()).toBe('/sauce');
  expect(push).toHaveBeenCalledTimes(1);   // the one above
  expect(replace).toHaveBeenCalledTimes(1);

  router.back();   // the /sauce it was before, not a / that pushes again
  await settled();
  router.back();
  await settled();
  expect(path()).toBe('/pixel');
  expect(workspace.editorTab).toBe('input');
  expect(push).toHaveBeenCalledTimes(1);

  router.forward();   // nothing was cut off
  await settled();
  expect(path()).toBe('/sauce');
});

test('an unknown path lands on the default tab', async () => {
  await landed('/no/such/place');
  expect(path()).toBe('/pixel');
  expect(workspace.editorTab).toBe('input');
  expect(workspace.tabAddressed).toBe(false);
});

test('/social on a computer opens the lobby in the side panel, and the tab\'s address takes its place', async () => {
  workspace.sidePanelFolded = true;
  await landed();
  await router.push('/social');
  push.mockClear();
  await settled();
  expect([workspace.sidePanelFolded, workspace.sidePanelTab, social.page]).toEqual([false, 'social', 'lobby']);
  expect(path()).toBe('/pixel');
  expect(push).not.toHaveBeenCalled();
  expect(replace).toHaveBeenCalledTimes(1);
});

test('/social on a phone opens the lobby in the side panel over the art, and the tab\'s address takes its place', async () => {
  desktop(false);
  await landed();
  await router.push('/social');
  push.mockClear();
  await settled();
  expect([workspace.sidePanelOpen, workspace.sidePanelTab, social.page, workspace.editorTab]).toEqual([true, 'social', 'lobby', 'input']);
  expect(path()).toBe('/pixel');
  expect(push).not.toHaveBeenCalled();
  expect(replace).toHaveBeenCalledTimes(1);
});

test('/ names no tab: it stays while autosave answers, and with nothing open', async () => {
  project.clearImage();
  await landing('/');
  expect(path()).toBe('/');
  expect(workspace.tabAddressed).toBe(false);
  workspace.documentSettled = true;
  await settled();
  expect(path()).toBe('/');
});

test('a landing that names a tab waits for the document before it gives up on it', async () => {
  project.clearImage();
  await landing('/sauce');
  expect(workspace.tabAddressed).toBe(true);
  expect(workspace.editorTab).toBe('sauce');   // no image yet: autosave hasn't answered

  workspace.documentSettled = true;
  replace = vi.spyOn(router, 'replace');
  push = vi.spyOn(router, 'push');
  await settled();
  expect(workspace.editorTab).toBe('sauce');   // nothing came: the start screen, with SAUCE underneath
  expect(path()).toBe('/');
  expect(replace).toHaveBeenCalledTimes(1);
  expect(push).not.toHaveBeenCalled();
});

test('a landing whose document comes back stays where it named, and changes while landing add no step', async () => {
  project.clearImage();
  await landing('/sauce');
  await loadImage(project, GRADIENT);
  workspace.documentSettled = true;
  await settled();
  expect(workspace.editorTab).toBe('sauce');
  expect(path()).toBe('/sauce');

  await landing('/');
  push = vi.spyOn(router, 'push');
  workspace.editorTab = 'output';   // autosave's restore
  await settled();
  expect(path()).toBe('/ansi');
  expect(push).not.toHaveBeenCalled();
});

test('navigating keeps the query', async () => {
  await landed('/pixel?theirs=1');
  workspace.editorTab = 'sauce';
  await settled();
  expect(router.currentRoute.value.fullPath).toBe('/sauce?theirs=1');
});

test('a step leaves a return from the server behind, read already, on a phone as on a computer', async () => {
  await landed('/pixel?verified=1&error=X&theirs=1');
  workspace.editorTab = 'sauce';
  await settled();
  expect(router.currentRoute.value.fullPath).toBe('/sauce?theirs=1');

  stop();
  desktop(false);
  await landed('/pixel?verified=1');
  workspace.editorTab = 'sauce';
  await settled();
  expect(router.currentRoute.value.fullPath).toBe('/sauce');
});

test('stop ends the sync', async () => {
  await landed();
  stop();
  workspace.editorTab = 'sauce';
  await settled();
  expect(path()).toBe('/pixel');
});

// [address, the page signed out, the page signed in]
const ARRIVALS = [
  ['account', 'sign-in', 'account'],
  ['blocked', 'sign-in', 'blocked'],
  ['sign-in', 'sign-in', 'lobby'],
  ['create', 'create', 'lobby'],
  ['forgot', 'forgot', 'forgot'],
  ['two-factor', 'lobby', 'lobby'],
  ['reset', 'lobby', 'lobby'],
  ['start', 'lobby', 'start-room'],
  ['name', 'lobby', 'lobby'],
];

for (const [address, out, signedIn] of ARRIVALS) {
  for (const [who, session, shown] of [['signed out', null, out], ['signed in', member(), signedIn]]) {
    test(`/social/${address} ${who} lands on ${shown}, replacing`, async () => {
      serverFor(session);
      await landed();
      await router.push(`/social/${address}`);
      await expect.poll(() => path()).toBe(shown === 'lobby' ? '/pixel' : `/social/${shown === 'start-room' ? 'start' : shown}`);
      expect(social.page).toBe(shown);
      expect(workspace.editorTab).toBe('input');   // under the page, or with none
      expect(push).toHaveBeenCalledTimes(1);   // the one above
      expect(replace).toHaveBeenCalledTimes(shown === address || (address === 'start' && shown === 'start-room') ? 0 : 1);
    });
  }
}

test('Start a room is out of reach with an email not yet confirmed', async () => {
  serverFor(member({ emailVerified: false }));
  await landed();
  await router.push('/social/start');
  await expect.poll(() => path()).toBe('/pixel');
  expect(social.page).toBe('lobby');
});

test('an account page reload while signed in stays on Account, not bounced before /api/me answers', async () => {
  const server = serverFor(member());
  let answer;
  const asked = new Promise((resolve) => { answer = resolve; });
  const me = server.routeOf('GET /api/me');
  server.route('GET /api/me', async () => (await asked, me()));
  await landed('/social/account');
  await settled();
  expect(social.page).toBe('account');
  expect(path()).toBe('/social/account');

  answer();
  await expect.poll(() => social.signedIn).toBe(true);
  await settled();
  expect(social.page).toBe('account');
  expect(path()).toBe('/social/account');
});

test('a stale session\'s Sign in page isn\'t bounced while signed in', async () => {
  serverFor(member());
  await landed('/social/account');
  await expect.poll(() => social.signedIn).toBe(true);

  social.staleSession('SESSION_NOT_FRESH');
  await settled();
  expect(social.page).toBe('sign-in');
  expect(path()).toBe('/social/sign-in');
  expect(social.signedIn).toBe(true);
});

test('a Two-factor page the store showed is not an arrival, and stays', async () => {
  const server = serverFor();
  server.route('POST /api/auth/sign-in/email', () => [200, { twoFactorRedirect: true, twoFactorMethods: ['totp'] }]);
  await landed();
  await social.boot();
  social.page = 'sign-in';
  await settled();
  await social.signIn('fan@example.com', 'right-password');
  await settled();
  expect(social.page).toBe('two-factor');
  expect(path()).toBe('/social/two-factor');

  router.back();   // to the tab (the code took Sign in's place), and forward to the code still being asked for
  await settled();
  router.forward();
  await settled();
  expect(social.page).toBe('two-factor');
  expect(path()).toBe('/social/two-factor');
});

test('a two-factor return from the server is read before the router lands, and stays', async () => {
  serverFor();
  social.readReturn(new URL(`${window.location.origin}/?social=two-factor`));
  await landed('/');
  await settled();
  expect(social.page).toBe('two-factor');
  expect(path()).toBe('/social/two-factor');
});

test('a visitor who never shows SOCIAL costs nothing', async () => {
  const server = serverFor();
  const boot = vi.spyOn(social, 'boot');
  await landed('/pixel');
  workspace.editorTab = 'sauce';
  await settled();
  expect(boot).not.toHaveBeenCalled();
  expect(server.requests).toEqual([]);
});

// In a room, as a lobby card's Join does. Memory history keeps each entry's state, so the marks work here; what
// a page load does with them (a reload, a host's) is in tests/e2e/addresses-rooms.spec.js.
async function inRoomFrom(address = '/pixel', id = ID) {
  useFakeSockets();
  serverFor(member());
  await landed(address);
  await social.boot();
  room.join(id, { show: true });
  await settled();
}

test('joining pushes ?room=, and it rides along on every tab', async () => {
  await inRoomFrom();
  expect(address()).toBe(`/room?room=${ID}`);
  expect(push).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalled();

  workspace.editorTab = 'input';
  await settled();
  expect(address()).toBe(`/pixel?room=${ID}`);
  expect(push).toHaveBeenCalledTimes(2);
});

test('Back through tabs stays in the room', async () => {
  await inRoomFrom();
  workspace.editorTab = 'input';
  await settled();

  router.back();
  await settled();
  expect(workspace.editorTab).toBe('room');
  expect(address()).toBe(`/room?room=${ID}`);
  expect(room.id).toBe(ID);
  expect(roomSockets()).toHaveLength(1);
  expect(push).toHaveBeenCalledTimes(2);
});

test('Back past the join leaves the room; Forward joins it again', async () => {
  await inRoomFrom();
  const socket = roomSockets()[0];

  router.back();
  await settled();
  expect(socket.closed).toBe(true);
  expect(room.role).toBe(null);
  expect(address()).toBe('/pixel');
  expect(hasLeftRoom(ID)).toBe(false);
  expect(replace).not.toHaveBeenCalled();
  expect(push).toHaveBeenCalledTimes(1);

  router.forward();
  await expect.poll(() => roomSockets().length).toBe(2);
  expect(social.roomInvite).toBe(null);
  expect(room.id).toBe(ID);
  expect(address()).toBe(`/room?room=${ID}`);
});

test('Exit replaces, dropping ?room=, and the entries before it are spent', async () => {
  await inRoomFrom();
  workspace.editorTab = 'input';
  await settled();
  room.leave();
  await settled();
  expect(address()).toBe('/pixel');
  expect(push).toHaveBeenCalledTimes(2);
  expect(replace).toHaveBeenCalledTimes(1);
  expect(hasLeftRoom(ID)).toBe(true);

  router.back();
  await settled();
  expect(address()).toBe('/pixel');
  expect(workspace.editorTab).toBe('input');
  expect(replace).toHaveBeenCalledTimes(2);
  expect([room.role, social.roomInvite, social._roomLink]).toEqual([null, null, null]);
  expect(roomSockets()).toHaveLength(1);
});

for (const reason of ['removed', 'ended']) {
  test(`being ${reason} replaces the same way`, async () => {
    await inRoomFrom();
    workspace.editorTab = 'input';
    await settled();
    room.heard({ type: reason });
    await settled();
    expect(address()).toBe('/pixel');
    expect(push).toHaveBeenCalledTimes(2);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(hasLeftRoom(ID)).toBe(true);
  });
}

test('joining another room spends the first', async () => {
  await inRoomFrom();
  room.join(OTHER);
  await settled();
  expect(address()).toBe(`/room?room=${OTHER}`);
  expect(push).toHaveBeenCalledTimes(2);
  expect(hasLeftRoom(ID)).toBe(true);

  router.back();   // onto the first room's entry: no room at all, and the one past it can be undone
  await settled();
  expect(address()).toBe('/pixel');
  expect(room.role).toBe(null);
  expect(social.roomInvite).toBe(null);
  expect(hasLeftRoom(OTHER)).toBe(false);
  expect(roomSockets()).toHaveLength(2);
});

// Back past the join and Forward onto its entry: the rejoin is waiting for the room's answer.
async function rejoinedOnForward() {
  await inRoomFrom();
  router.back();
  await settled();
  router.forward();
  await expect.poll(() => room.status).toBe('joining');
  await settled();
  expect(push).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalled();
}

test('a password form on ROOM already moves nothing: the next tab change is still a step', async () => {
  await rejoinedOnForward();
  room.heard({ type: 'refused', reason: 'wrong-password' });
  await settled();
  expect(room.status).toBe('password');
  expect(address()).toBe(`/room?room=${ID}`);

  workspace.editorTab = 'input';
  await settled();
  expect(address()).toBe(`/pixel?room=${ID}`);
  expect(push).toHaveBeenCalledTimes(2);
  expect(replace).not.toHaveBeenCalled();
});

test('a refusal on ROOM already loses ?room= by replacing, opening the lobby, and the next tab change is still a step', async () => {
  await rejoinedOnForward();
  room.heard({ type: 'refused', reason: 'unavailable' });
  await settled();
  expect(address()).toBe('/pixel');   // the art view, its refusal in the lobby
  expect([workspace.sidePanelFolded, workspace.sidePanelTab]).toEqual([false, 'social']);
  expect(replace).toHaveBeenCalledTimes(1);

  workspace.editorTab = 'sauce';
  await settled();
  expect(address()).toBe('/sauce');
  expect(push).toHaveBeenCalledTimes(2);
  expect(replace).toHaveBeenCalledTimes(1);
});

test('a password form for an entry on another tab moves to ROOM by replacing it', async () => {
  await inRoomFrom();
  workspace.editorTab = 'input';
  await settled();
  router.go(-2);
  await settled();
  expect(room.role).toBe(null);
  router.go(2);
  await expect.poll(() => room.status).toBe('joining');
  room.heard({ type: 'refused', reason: 'wrong-password' });
  await settled();
  expect(workspace.editorTab).toBe('room');
  expect(address()).toBe(`/room?room=${ID}`);
  expect(push).toHaveBeenCalledTimes(2);
  expect(replace).toHaveBeenCalledTimes(1);
});

test('joining a spent room again un-spends it', async () => {
  await inRoomFrom();
  room.leave();
  await settled();
  expect(hasLeftRoom(ID)).toBe(true);
  room.join(ID, { show: true });
  await settled();
  expect(hasLeftRoom(ID)).toBe(false);
  expect(address()).toBe(`/room?room=${ID}`);
});

test('signing in while watching goes back into the room, which is not spent', async () => {
  await inRoomFrom();
  await social.signIn('fan@example.com', 'right-password');
  await settled();
  expect(room.id).toBe(ID);
  expect(hasLeftRoom(ID)).toBe(false);
  expect(address()).toBe(`/room?room=${ID}`);
});

test('a Join before autosave has answered is still a step, so Back stays in Phosphor', async () => {
  useFakeSockets();
  serverFor(member());
  await landing('/pixel');
  await social.boot();
  push = vi.spyOn(router, 'push');

  room.join(ID, { show: true });
  await settled();
  expect(address()).toBe(`/room?room=${ID}`);
  expect(push).toHaveBeenCalledTimes(1);

  router.back();
  await settled();
  expect(address()).toBe('/pixel');
  expect(room.role).toBe(null);
});

test('a Join from the start screen is a step, and so is leaving ROOM for it; Back comes back to it in Phosphor', async () => {
  project.clearImage();
  await inRoomFrom('/');
  expect(address()).toBe(`/room?room=${ID}`);
  expect(push).toHaveBeenCalledTimes(1);

  workspace.editorTab = 'input';   // PIXEL, with nothing open
  await settled();
  expect(address()).toBe(`/?room=${ID}`);
  expect(push).toHaveBeenCalledTimes(2);
  router.back();
  await settled();
  expect(address()).toBe(`/room?room=${ID}`);

  router.back();
  await settled();
  expect(address()).toBe('/');
  expect(room.role).toBe(null);
});

// [the page, how you stop being able to come back to it, the page you're on then]
const NO_RETURN = [
  ['sign-in', () => social.signIn('fan@example.com', 'right-password'), 'lobby'],
  ['create', () => social.signUp({ username: 'pixel_wren', email: 'wren@example.com', password: 'a long new password', termsAccepted: true }), 'lobby'],
  ['reset', () => Object.assign(social, { resetToken: null, page: 'sign-in' }), 'sign-in'],
  ['onboarding', () => social.finishOnboarding('wren'), 'lobby'],
];

for (const [page, leave, next] of NO_RETURN) {
  test(`leaving ${page} for good replaces it`, async () => {
    useFakeSockets();
    const server = serverFor(page === 'onboarding' ? member({ needsOnboarding: true }) : null);
    server.route('POST /api/auth/sign-up/email', () => ((server.session = member()), [200, { token: 't' }]));
    server.route('POST /api/me/onboarding', () => ((server.session = member()), [200, server.session]));
    await landed('/pixel');
    await social.boot();
    if (page === 'reset') social.resetToken = 'tok';
    social.page = page;
    await settled();
    expect(social.page).toBe(page);
    push.mockClear();
    replace.mockClear();

    await leave();
    await settled();
    expect(social.page).toBe(next);
    expect(push).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledTimes(1);
  });
}

test('the Sign in a stale session sends you to still shows, and is a step; leaving it replaces', async () => {
  serverFor(member());
  await landed('/social/account');
  await expect.poll(() => social.signedIn).toBe(true);
  await settled();

  social.staleSession('SESSION_NOT_FRESH');
  await settled();
  expect(path()).toBe('/social/sign-in');
  expect(push).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalled();

  social.page = 'lobby';   // closed: signed in, it's no place to come back to
  await settled();
  expect(path()).toBe('/pixel');
  expect(push).toHaveBeenCalledTimes(1);
  expect(replace).toHaveBeenCalledTimes(1);
});

// A /api/me that answers when told to.
function slowServer() {
  useFakeSockets();
  const server = serverFor(member()), me = server.routeOf('GET /api/me');
  let answer;
  const asked = new Promise((resolve) => { answer = resolve; });
  server.route('GET /api/me', async () => (await asked, me()));
  return answer;
}

test('a rejoin waiting to know who you are keeps its ?room=, and joins', async () => {
  const answer = slowServer();
  await landed('/pixel');
  const rejoining = social.rejoin(ID);
  await settled();
  expect(address()).toBe(`/pixel?room=${ID}`);
  expect(social.roomGoingTo).toBe(ID);

  answer();
  await rejoining;
  await settled();
  expect(room.id).toBe(ID);
  expect(address()).toBe(`/pixel?room=${ID}`);
  expect(social.roomGoingTo).toBe(null);
  expect(roomSockets()).toHaveLength(1);
});

test('going elsewhere before a rejoin gets there means no join', async () => {
  const answer = slowServer();
  await landed('/pixel');
  const rejoining = social.rejoin(ID);
  await settled();
  expect(address()).toBe(`/pixel?room=${ID}`);

  router.back();
  await settled();
  expect(address()).toBe('/pixel');
  answer();
  await rejoining;
  await settled();
  expect(room.role).toBe(null);
  expect(address()).toBe('/pixel');
  expect(roomSockets()).toEqual([]);
});

test('an unmarked ?room= asks with the lobby open, and the address it came in on goes', async () => {
  useFakeSockets();
  serverFor(member());
  await landed();
  await router.push(`/pixel?room=${ID}`);
  await expect.poll(() => social.roomInvite).toBe(ID);
  await settled();
  expect([workspace.editorTab, workspace.sidePanelTab, workspace.sidePanelFolded]).toEqual(['input', 'social', false]);
  expect(address()).toBe('/pixel');
  expect(push).toHaveBeenCalledTimes(1);   // the one above: this is no step of its own
  expect(roomSockets()).toEqual([]);

  social.answerRoomInvite(false);
  router.back();
  await settled();
  expect(address()).toBe('/pixel');
  expect(social.roomInvite).toBe(null);
});

// Held before in the end-to-end layer with a pasted #/ address, which the path build has no way to make.
test('Back with SOCIAL\'s question up forgets the link\'s room, and the lobby it opened stays', async () => {
  useFakeSockets();
  serverFor(member());
  await landed();
  social.consentVersion = 0;   // SOCIAL's question not answered yet
  await router.push(`/pixel?room=${ID}`);
  await settled();
  expect(social._roomLink).toBe(ID);
  expect(workspace.sidePanelTab).toBe('social');

  router.back();
  await settled();
  expect(address()).toBe('/pixel');
  expect(social._roomLink).toBe(null);
  expect(workspace.sidePanelTab).toBe('social');
  social.acceptConsent();
  await settled();
  expect([social.roomInvite, room.role, roomSockets()]).toEqual([null, null, []]);
});

test('on a phone an unmarked ?room= asks too, with the lobby open over the art, and the address it came in on goes', async () => {
  desktop(false);
  useFakeSockets();
  serverFor(member());
  await landed();
  await router.push(`/pixel?room=${ID}`);
  await expect.poll(() => social.roomInvite).toBe(ID);
  await settled();
  expect([workspace.editorTab, workspace.sidePanelTab, workspace.sidePanelOpen]).toEqual(['input', 'social', true]);
  expect(address()).toBe('/pixel');
});

test('other query params stay as the room comes and goes', async () => {
  useFakeSockets();
  serverFor(member());
  await landed('/social?keep=1');
  await social.boot();
  room.join(ID);
  await settled();
  expect(router.currentRoute.value.query).toEqual({ keep: '1', room: ID });
  room.leave();
  await settled();
  expect(router.currentRoute.value.query).toEqual({ keep: '1' });
});

test('close with no room notes nothing, and unreadable storage counts every room as left', async () => {
  room.close();
  expect(sessionStorage.getItem('phosphor-left-rooms')).toBe(null);
  expect(hasLeftRoom(ID)).toBe(false);
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('no storage'); });
  expect(hasLeftRoom(ID)).toBe(true);
});

// Live in a room you started on Setup room, the step before it.
async function hostingFrom(address = '/social/start') {
  useFakeSockets();
  serverFor(member()).route('POST /api/rooms', () => [200, { id: ID, link: `http://localhost/?room=${ID}` }]);
  await landed(address);
  await social.boot();
  await room.startRoom({ name: 'Night shift', welcome: '', isPublic: true, allowGuests: true, max: 12 });
  await settled();
}

test('Back past going live asks, and Cancel keeps the room and the address', async () => {
  await hostingFrom();
  expect(address()).toBe(`/pixel?room=${ID}`);
  expect(push).toHaveBeenCalledTimes(1);

  router.back();
  await settled();
  expect(room.askingEnd).toBe(true);
  expect(address()).toBe(`/pixel?room=${ID}`);

  room.answerEnd(false);
  await settled();
  expect(room.askingEnd).toBe(false);
  expect(room.role).toBe('host');
  expect(address()).toBe(`/pixel?room=${ID}`);
  expect(router.options.history.location).toBe(`/pixel?room=${ID}`);
  expect(push).toHaveBeenCalledTimes(1);

  router.back();
  await settled();
  expect(room.askingEnd).toBe(true);
});

test('End ends the room and lands on Setup room', async () => {
  await hostingFrom();
  const socket = roomSockets()[0];
  router.back();
  await settled();

  room.answerEnd(true);
  await settled();
  expect(room.askingEnd).toBe(false);
  expect(room.role).toBe(null);
  expect(socket.closed).toBe(true);
  expect(hasLeftRoom(ID)).toBe(true);
  expect(address()).toBe('/social/start');
  expect(social.page).toBe('start-room');
  expect(workspace.editorTab).toBe('input');   // under it
  expect(push).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalled();
});

test('Back between tabs while hosting doesn\'t ask', async () => {
  await hostingFrom();
  workspace.editorTab = 'sauce';
  await settled();
  expect(address()).toBe(`/sauce?room=${ID}`);

  router.back();
  await settled();
  expect(room.askingEnd).toBe(false);
  expect(room.role).toBe('host');
  expect(address()).toBe(`/pixel?room=${ID}`);
  expect(workspace.editorTab).toBe('input');
});

test('the room ending while it asks: the question goes and Back finishes', async () => {
  await hostingFrom();
  router.back();
  await settled();

  room.heard({ type: 'ended' });
  await settled();
  expect(room.askingEnd).toBe(false);
  expect(room.role).toBe(null);
  expect(address()).toBe('/social/start');
  expect(social.page).toBe('start-room');
  expect(replace).not.toHaveBeenCalled();
});

test('a store changing while it asks moves the address only after the answer', async () => {
  await hostingFrom();
  router.back();
  await settled();

  workspace.editorTab = 'sauce';
  await settled();
  expect(room.askingEnd).toBe(true);
  expect(address()).toBe(`/pixel?room=${ID}`);
  expect(push).toHaveBeenCalledTimes(1);

  room.answerEnd(false);
  await settled();
  expect(address()).toBe(`/sauce?room=${ID}`);
  expect(room.role).toBe('host');
});

test('the web build has path addresses; the desktop app and VITE_ADDRESSES=hash have hash ones', () => {
  vi.stubEnv('VITE_DESKTOP', '');
  vi.stubEnv('VITE_ADDRESSES', '');
  expect(hashAddresses()).toBe(false);
  vi.stubEnv('VITE_ADDRESSES', 'hash');
  expect(hashAddresses()).toBe(true);
  vi.stubEnv('VITE_ADDRESSES', '');
  vi.stubEnv('VITE_DESKTOP', '1');
  expect(hashAddresses()).toBe(true);
});
