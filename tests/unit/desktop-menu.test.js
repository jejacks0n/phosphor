// The desktop app's menu bar (desktop/menu.js): its items in the page's words, what's enabled for what the page can do,
// the commands each sends, Open Recent, the links, and what's only on macOS or only unpackaged.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { REPO, menuTemplate } from '../../desktop/menu.js';

const labels = new Proxy({}, { get: (_target, key) => `<${String(key)}>` });   // every label its own key
const IDLE = { hasImage: false, canChange: true, inRoom: false, hosting: false };
const SYSTEM = { version: '1.2.3-beta' };

const ACCELERATORS = {
  new: 'CmdOrCtrl+N', open: 'CmdOrCtrl+O', save: 'CmdOrCtrl+S', saveAs: 'Shift+CmdOrCtrl+S', export: 'CmdOrCtrl+E',
  undo: 'CmdOrCtrl+Z', redo: 'Shift+CmdOrCtrl+Z', commandList: 'CmdOrCtrl+K',
};

function menu({ state = IDLE, recent = [], mac = true, packaged = true, accelerators = ACCELERATORS, system = SYSTEM } = {}) {
  const calls = [];
  const act = {
    command: (name) => calls.push(['command', name]),
    newWindow: () => calls.push(['newWindow']),
    openRecent: (file) => calls.push(['openRecent', file]),
    clearRecent: () => calls.push(['clearRecent']),
    openUrl: (url) => calls.push(['openUrl', url]),
  };
  return { template: menuTemplate({ labels, accelerators, state, recent, act, mac, packaged, ...system }), calls };
}
const top = (template, label) => template.find((m) => m.label === label);
const item = (template, menuLabel, label) => top(template, menuLabel).submenu.find((i) => i.label === label);

test('the menus, in the page’s words: the app menu only on macOS, where About and updates move to Help elsewhere', () => {
  const mac = menu().template;
  assert.deepEqual(mac.map((m) => m.label), ['Phosphor', '<file>', '<edit>', '<room>', '<view>', '<window>', '<help>']);
  assert.ok(item(mac, 'Phosphor', '<about>') && item(mac, 'Phosphor', '<checkUpdates>'));
  assert.deepEqual(top(mac, 'Phosphor').submenu.slice(0, 3).map((i) => i.label), ['<about>', '<checkUpdates>', '<plugins>']);
  assert.equal(item(mac, '<help>', '<about>'), undefined);
  assert.equal(item(mac, '<help>', '<plugins>'), undefined);
  assert.equal(item(mac, '<file>', '<quit>'), undefined);

  const other = menu({ mac: false }).template;
  assert.deepEqual(other.map((m) => m.label), ['<file>', '<edit>', '<room>', '<view>', '<help>']);
  assert.ok(item(other, '<help>', '<about>') && item(other, '<help>', '<checkUpdates>'));
  const help = top(other, '<help>').submenu.map((i) => i.label);
  assert.equal(help.indexOf('<plugins>'), help.indexOf('<checkUpdates>') + 1);
  assert.equal(item(other, '<file>', '<quit>').role, 'quit');
});

test('an item has the accelerator the page sent for its command, and none when the page sent none', () => {
  const some = menu({ accelerators: { save: 'CmdOrCtrl+S' } }).template;
  assert.equal(item(some, '<file>', '<save>').accelerator, 'CmdOrCtrl+S');
  assert.equal(item(some, '<edit>', '<undo>').accelerator, undefined);
  assert.equal(item(menu({ accelerators: {} }).template, '<file>', '<open>').accelerator, undefined);
});

test('each app action sends its command, with the shortcuts the page also answers', () => {
  const { template, calls } = menu({ state: { hasImage: true, canChange: true, inRoom: false, hosting: false } });
  const expected = [
    ['<file>', '<closeProject>', 'new', 'CmdOrCtrl+N'], ['<file>', '<open>', 'open', 'CmdOrCtrl+O'], ['<file>', '<save>', 'save', 'CmdOrCtrl+S'],
    ['<file>', '<saveAs>', 'saveAs', 'Shift+CmdOrCtrl+S'], ['<file>', '<export>', 'export', 'CmdOrCtrl+E'], ['<file>', '<versions>', 'versions', undefined],
    ['<edit>', '<undo>', 'undo', 'CmdOrCtrl+Z'], ['<edit>', '<redo>', 'redo', 'Shift+CmdOrCtrl+Z'],
    ['<room>', '<hostRoom>', 'hostRoom', undefined], ['<room>', '<joinRoom>', 'joinRoom', undefined],
    ['<help>', '<commandList>', 'commandList', 'CmdOrCtrl+K'], ['<help>', '<shortcuts>', 'shortcuts', undefined], ['Phosphor', '<about>', 'about', undefined], ['Phosphor', '<checkUpdates>', 'checkUpdates', undefined],
    ['Phosphor', '<plugins>', 'plugins', undefined],
  ];
  for (const [menuLabel, label, name, accelerator] of expected) {
    const found = item(template, menuLabel, label);
    assert.equal(found.accelerator, accelerator, label);
    found.click();
    assert.deepEqual(calls.pop(), ['command', name]);
  }
  // Cut, copy, paste and select all are the system's, so text fields have them on macOS.
  assert.deepEqual(top(template, '<edit>').submenu.filter((i) => i.role).map((i) => i.role), ['cut', 'copy', 'paste', 'selectAll']);
});

// The panel's Close project (the command new): with the drawing's own items, beside Close Window, not with the ways to
// start one.
test('File starts with New Window and New from Clipboard and ends with Close Project, above Close Window', () => {
  const file = (mac) => top(menu({ mac }).template, '<file>').submenu.map((i) => i.label ?? i.type);
  const items = ['<newWindow>', '<newFromClipboard>', '<open>', '<openRecent>', 'separator', '<save>', '<saveAs>', '<export>', '<versions>', 'separator', '<closeProject>', '<closeWindow>'];
  assert.deepEqual(file(true), items);
  assert.deepEqual(file(false), [...items, '<quit>']);
});

test('File > New Window comes first, with its shortcut, on even with no drawing, and opens a window', () => {
  const { template, calls } = menu();
  const newWindow = top(template, '<file>').submenu[0];
  assert.equal(newWindow.label, '<newWindow>');
  assert.equal(newWindow.accelerator, 'CmdOrCtrl+Shift+N');
  assert.notEqual(newWindow.enabled, false);
  newWindow.click();
  assert.deepEqual(calls, [['newWindow']]);
});

test('File > New from Clipboard comes second, with no shortcut, on with no drawing, off while the document can\'t be replaced, and sends its command', () => {
  const { template, calls } = menu();
  const fromClipboard = top(template, '<file>').submenu[1];
  assert.equal(fromClipboard.label, '<newFromClipboard>');
  assert.equal(fromClipboard.accelerator, undefined);
  assert.notEqual(fromClipboard.enabled, false); // nothing open: it opens one
  fromClipboard.click();
  assert.deepEqual(calls, [['command', 'newFromClipboard']]);
  const drawingWithOthers = menu({ state: { hasImage: true, canChange: false, inRoom: true, hosting: false } }).template;
  assert.equal(item(drawingWithOthers, '<file>', '<newFromClipboard>').enabled, false);
});

test('what needs a drawing, a free document or a room is off without one', () => {
  const off = (template, menuLabel, label) => item(template, menuLabel, label).enabled === false;
  let { template } = menu();
  for (const label of ['<closeProject>', '<save>', '<saveAs>', '<export>', '<versions>']) assert.ok(off(template, '<file>', label), label);
  assert.ok(!off(template, '<file>', '<open>'));
  assert.ok(off(template, '<room>', '<copyAddress>') && off(template, '<room>', '<leaveRoom>'));

  ({ template } = menu({ state: { hasImage: true, canChange: false, inRoom: true, hosting: false } }));   // drawing in someone's room
  assert.ok(off(template, '<file>', '<closeProject>') && off(template, '<file>', '<versions>') && !off(template, '<file>', '<save>'));
  assert.ok(off(template, '<room>', '<hostRoom>') && off(template, '<room>', '<joinRoom>') && off(template, '<room>', '<copyAddress>'));
  assert.ok(!off(template, '<room>', '<leaveRoom>'));

  ({ template } = menu({ state: { hasImage: true, canChange: true, inRoom: true, hosting: true } }));
  assert.ok(!off(template, '<room>', '<copyAddress>'));
  assert.equal(item(template, '<room>', '<leaveRoom>'), undefined);   // a host ends it
  assert.ok(!off(template, '<room>', '<endRoom>'));
});

test('Open Recent lists the files by name, newest first, and clears; empty, it says so', () => {
  const { template, calls } = menu({ recent: ['/art/one.phosphor', 'C:\\art\\two.ans'] });
  const recent = item(template, '<file>', '<openRecent>').submenu;
  assert.deepEqual(recent.map((i) => i.label ?? i.type), ['one.phosphor', 'two.ans', 'separator', '<clearRecent>']);
  recent[1].click();
  recent[3].click();
  assert.deepEqual(calls, [['openRecent', 'C:\\art\\two.ans'], ['clearRecent']]);

  const empty = item(menu().template, '<file>', '<openRecent>').submenu;
  assert.deepEqual(empty, [{ label: '<noRecent>', enabled: false }]);
});

test('Help links GitHub and this version’s release notes, and Report an Issue… opens the page’s issue report in every version', () => {
  for (const version of ['1.2.3', '1.2.3-beta', '1.2.3-beta.2', '1.2.3-alpha', '1.2.3-alpha.10']) {
    const { template, calls } = menu({ system: { ...SYSTEM, version } });
    for (const label of ['<github>', '<releaseNotes>', '<reportIssue>']) item(template, '<help>', label).click();
    assert.deepEqual(calls, [['openUrl', REPO], ['openUrl', `${REPO}/releases/tag/v${version}`], ['command', 'reportIssue']], version);
  }
});

test('the developer tools and a reload with plugins off are under Help > Troubleshooting; reload only unpackaged', () => {
  const { template: packaged, calls } = menu();
  const [devTools, pluginsOff, ...rest] = item(packaged, '<help>', '<troubleshooting>').submenu;
  assert.deepEqual(devTools, { role: 'toggleDevTools', label: '<devTools>' });
  assert.equal(pluginsOff.label, '<startPluginsOff>');
  assert.deepEqual(rest, []);
  pluginsOff.click();
  assert.deepEqual(calls.pop(), ['command', 'pluginsOff']);
  assert.ok(!top(packaged, '<view>').submenu.some((i) => i.role === 'reload'));
  assert.ok(top(menu({ packaged: false }).template, '<view>').submenu.some((i) => i.role === 'reload'));
});

test('Preferences… opens Settings: after Plugins in the Phosphor menu on macOS, with the accelerator sent; at Edit\'s end elsewhere', () => {
  const { template, calls } = menu({ accelerators: { ...ACCELERATORS, settings: 'CmdOrCtrl+,' } });
  assert.deepEqual(top(template, 'Phosphor').submenu.slice(2, 4).map((i) => i.label), ['<plugins>', '<preferences>']);
  const preferences = item(template, 'Phosphor', '<preferences>');
  assert.equal(preferences.accelerator, 'CmdOrCtrl+,');
  preferences.click();
  assert.deepEqual(calls, [['command', 'settings']]);
  const edit = top(menu({ mac: false }).template, '<edit>').submenu;
  assert.equal(edit.at(-1).label, '<preferences>');
  assert.equal(edit.at(-2).type, 'separator');
});
