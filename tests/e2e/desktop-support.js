// The desktop end-to-end flows' helpers: the app as built by `npm run build:desktop`, launched in Electron from
// desktop/main.js. Each instance gets its own user data folder (so several can run at once) and lists only
// 127.0.0.1 as its address.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import electron from 'electron';
import { _electron } from 'playwright';
import { test, expect } from '@playwright/test';
import { fixture, imageInput, tab, settled, store, pickLayer } from './support.js';
import { fromMenu, invitation, live, mayDraw, openLobby } from './social-support.js';
import { SOFTWARE_GL as SOFTWARE_GL_ARGS } from '../support/chromiumArgs.js';
export { test, expect, live };

// A launched app: { app, page, name, port, close }, close also removing its user data folder. Anything the page's
// Content-Security-Policy refuses is kept in `refused`, for the spec to check. `env` adds to the app's environment
// (PHOSPHOR_RETURN_WITHIN_MS, say), and `files` are named on its command line, as a file double-clicked is.
// The Leave/Stay question main.js asks before a reload, a close or a quit the page would ask about is answered Leave (a
// reload's box and the others' both), so a host's reload or an app closed with unsaved art goes ahead; a spec that
// wants the question stands in for it again.
// A Linux runner has no GPU, so WebGL comes from SwiftShader and the page from plain software, as in the web flows (chromiumArgs.js): without it the
// art never renders. On macOS these switches would turn WebGL off, so they're for Linux alone.
const SOFTWARE_GL = process.platform === 'linux' ? SOFTWARE_GL_ARGS : [];

export async function launchApp({ name = 'ann', port = 31401, env = {}, files = [] } = {}) {
  const userData = mkdtempSync(join(tmpdir(), `phosphor-${name}-`));
  const app = await _electron.launch({
    args: [...SOFTWARE_GL, 'desktop/main.js', ...files],
    env: { ...process.env, PHOSPHOR_USER_DATA: userData, PHOSPHOR_ADDRESSES: '127.0.0.1', ...env },
  });
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBoxSync = () => 0;   // a reload's question
    // A close's or a quit's; the page's own alerts come through this box too, and are left to the spec.
    const box = dialog.showMessageBox;
    dialog.showMessageBox = (win, options) => (options?.buttons?.[0] === 'Leave' ? Promise.resolve({ response: 0 }) : box.call(dialog, win, options));
  });
  const page = await app.firstWindow();
  const refused = [];
  page.on('console', (m) => { if (m.text().includes('Content Security Policy')) refused.push(m.text()); });
  await page.waitForLoadState('domcontentloaded');
  // Its port as the one it last hosted on: Start a room offers it, and drawing in someone's room stands by 20 above it.
  await page.evaluate((port) => localStorage.setItem('phosphor-desktop-port', String(port)), port);
  let closed = false;
  const close = async () => {
    if (!closed) await app.close();
    closed = true;
    rmSync(userData, { recursive: true, force: true });
  };
  // The app's process gone, as a crash or a pulled plug would: nothing of it is asked first.
  const kill = () => {
    closed = true;
    const exited = new Promise((resolve) => app.process().once('exit', resolve));
    app.process().kill('SIGKILL');
    return exited;
  };
  return { app, page, name, port, userData, refused, close, kill };
}

// The render service (--serve, --render) run as euphio runs it: Electron spawned with desktop/main.js and `args`, its
// user data folder its own unless `env` names one (an open app's, say). { write (a request as a line on stdin), end
// (stdin closed), stdout (its bytes so far), lines (its lines so far), stderr, exited (resolves to { code, stdout, stderr }
// once it's gone), kill, pid }.
export function runRender({ args, env = {} }) {
  const userData = mkdtempSync(join(tmpdir(), 'phosphor-render-'));
  const child = spawn(electron, [...SOFTWARE_GL, 'desktop/main.js', ...args], { env: { ...process.env, PHOSPHOR_USER_DATA: userData, ...env } });
  const [out, err] = [[], []];
  child.stdout.on('data', (chunk) => out.push(chunk));
  child.stderr.on('data', (chunk) => err.push(chunk));
  const stdout = () => Buffer.concat(out);
  const stderr = () => Buffer.concat(err).toString();
  const exited = new Promise((resolve) => child.on('close', (code) => {
    rmSync(userData, { recursive: true, force: true });
    resolve({ code, stdout: stdout(), stderr: stderr() });
  }));
  return {
    write: (request) => child.stdin.write(`${JSON.stringify(request)}\n`),
    end: () => child.stdin.end(),
    stdout,
    lines: () => stdout().toString().split('\n').filter(Boolean),
    stderr,
    exited,
    kill: () => { child.kill('SIGKILL'); return exited; },
    pid: child.pid,
  };
}

// The app's menu bar: its menus' labels, and an item by its labels down the menus (File, Save), clicked or its enabled
// read (undefined when there's no such item, so a poll asks again).
export const menuLabels = (app) => app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.items.map((item) => item.label) ?? []);
const menuItem = (app, labels, click) => app.evaluate(({ Menu }, { labels, click }) => {
  let items = Menu.getApplicationMenu().items, item;
  for (const label of labels) {
    item = items.find((each) => each.label === label);
    items = item?.submenu?.items ?? [];
  }
  if (!click) return item?.enabled;
  if (!item) throw new Error(`No menu item ${labels.join(' > ')}`);
  item.click();
}, { labels, click });
export const clickMenu = (app, ...labels) => menuItem(app, labels, true);
export const menuEnabled = (app, ...labels) => menuItem(app, labels, false);

// Closes every app given (those that are set), each whatever the others do.
export const closeAll = (apps) => Promise.all(apps.filter(Boolean).map((a) => a.close().catch(() => {})));

// The image open on the ANSI tab.
export async function openImage(page, image = 'images/gradient.png') {
  await imageInput(page).setInputFiles(fixture(image));
  await tab(page, 'ANSI').click();
  await settled(page);
}

// The Social tab out of a room, with your name typed in.
async function startPage({ page, name }) {
  await openLobby(page);
  await page.getByRole('textbox', { name: 'Your name' }).fill(name);
}

// The launched app hosting a room on its own port through Start a room, with an image open and Layer 1 added for the
// room's artists to draw on (a new drawing has only the base); its address.
export async function hostRoom(launched, { roomName = 'night shift' } = {}) {
  const { page, port } = launched;
  await openImage(page);
  await pickLayer(page, 'Layer 1');
  await startPage(launched);
  await page.getByRole('button', { name: 'Start a room' }).click();
  await page.getByRole('textbox', { name: 'Room name' }).fill(roomName);
  await page.getByRole('spinbutton', { name: 'Port' }).fill(String(port));
  await page.getByRole('button', { name: 'Go live' }).click();
  await live(page);
  return { address: `127.0.0.1:${port}` };
}

// The launched app asking to join the room at `address`, by Join on the Social tab.
export async function joinRoom(launched, address) {
  const { page } = launched;
  await startPage(launched);
  await page.getByRole('textbox', { name: 'Address' }).fill(address);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
}

// The host lets `name` in, from the chat panel's asks.
export const letIn = (host, name) => host.getByRole('button', { name: `Let ${name} in` }).first().click();

// Waiting for the host's yes: the room's status, and the page's status line saying so.
export async function asked(page) {
  await expect.poll(() => store(page, 'room', (r) => r.status)).toBe('asked');
  await expect(page.locator('.watch-room p.status:not(.unseen)')).toBeVisible();
}

// `guest` let in to ann's room, watching it.
export async function inRoom(ann, guest, address) {
  await joinRoom(guest, address);
  await asked(guest.page);
  await letIn(ann.page, guest.name);
  await live(guest.page);
  await expect.poll(() => store(guest.page, 'room', (r) => !!r.art), { timeout: 20_000 }).toBe(true);
}

// `guest`, watching, asked to draw by the host and saying yes: the room's art open on ANSI.
export async function drawing(host, guest) {
  await fromMenu(host.page, 'Make artist', guest.name);
  await invitation(guest.page).getByRole('button', { name: 'Accept' }).click();
  await mayDraw(guest.page).toBe(true);
  await settled(guest.page);
}

export const role = (page) => store(page, 'room', (r) => r.role);

// The host hands the room to `name`, by Make host from the people list's menu and the question's yes.
export async function makeHost(page, name) {
  await fromMenu(page, 'Make host', name);
  await page.getByRole('dialog', { name: `Make ${name} the host?` }).getByRole('button', { name: 'Make host' }).click();
}

// The app's windows (pages), and the next one to open, loaded.
export const windowsOf = (app) => app.windows();
export async function nextWindow(app) {
  const page = await app.waitForEvent('window');
  await page.waitForLoadState('domcontentloaded');
  return page;
}

// Files opened from the system while the app runs: on macOS a double-click (open-file, once per file), elsewhere a
// second launch naming them all (second-instance).
export const openFromSystem = (app, files) => app.evaluate(({ app }, { files, cwd }) => {
  if (process.platform === 'darwin') for (const file of files) app.emit('open-file', { preventDefault() {} }, file);
  else app.emit('second-instance', {}, [process.execPath, ...files], cwd);
}, { files, cwd: process.cwd() });

// A page's window in the main process: its webContents id, its title, focusing and closing it.
export const windowId = (app, page) => app.browserWindow(page).then((win) => win.evaluate((w) => w.webContents.id));
export const windowTitle = (app, page) => app.browserWindow(page).then((win) => win.evaluate((w) => w.getTitle()));
// Focus as the app sees it: a window's own focus events drive the menu and where a file opens, and the system sends them
// only to the app in front. On a Mac in use, an app launched in the background never comes to the front, and none of
// its windows gets focus. So a window is focused as the system would, with its focus event sent every time: on CI's
// xvfb (no window manager) a focus event for a window closed or left a step before can land after this window's own,
// while the system already says this window is focused, and the app's menu stays on the other one. The focused window
// is the one the system says, or else the one the app last asked to come forward.
const watchFocus = (app) => app.evaluate(({ BrowserWindow }) => {
  if ('broughtForward' in globalThis) return;
  globalThis.broughtForward = null;
  const focus = BrowserWindow.prototype.focus;
  BrowserWindow.prototype.focus = function (...args) {
    globalThis.broughtForward = this.webContents.id;
    return focus.apply(this, args);
  };
});
export const focusWindow = async (app, page) => {
  await watchFocus(app);
  await (await app.browserWindow(page)).evaluate((w) => {
    w.focus();
    w.emit('focus');
  });
};
export const focusedId = async (app) => {
  await watchFocus(app);
  return app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.webContents.id ?? globalThis.broughtForward);
};
// Closed as its close button closes it (the window's close event, which can ask first).
export const closeWindow = (app, page) => app.browserWindow(page).then((win) => win.evaluate((w) => w.close()));
