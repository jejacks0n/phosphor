// Orca's editor (docs/orca.md), the build with VITE_ORCA=1 (vitest.config.js's browser-orca project): always laid out as
// a phone, its side panel over the art until it's pinned beside it; no SOCIAL tab, no command for another file or a room,
// no Save, and no start screen while the file opens; and the drawing is the .pho Orca hands over, opened again when the file changes outside, each change sent
// back into Orca's buffer.
import { test, expect, afterEach, vi } from 'vitest';
import { page } from 'vitest/browser';
import { createApp, h, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp, settle, PATIENT } from '../support/app.js';
import SidePanel, { SIDE_PANEL } from '@/components/SidePanel.vue';
import EditTabs from '@/components/EditTabs.vue';
import EditWorkspace from '@/components/EditWorkspace.vue';
import { COMMANDS } from '@/lib/commands';
import { followOrcaDocument, goBack, ASK_MS } from '@/lib/orcaDocument';
import { isMac } from '@/lib/keyLabels.js';
import { pluginChunkIds } from '@/document/phoTerminal.js';
import { cellsAs } from '@/lib/BitmapFont.js';
import { unregisterScript } from '@/plugins/solvers';
import { toastMessage } from '@/composables/useToast';
import { t } from '@/i18n';
import { onPlugin } from '../support/pluginSolvers.js';

let app = null, host = null;
afterEach(() => {
  app?.unmount();
  host?.remove();
  app = host = null;
});

async function mount() {
  await page.viewport(1200, 800);   // a wide window: Orca's editor is a phone's layout whatever its width
  const { pinia, workspace } = await createTestApp();
  host = document.body.appendChild(document.createElement('div'));
  host.style.cssText = 'display:flex;height:600px';
  app = createApp({ render: () => [h(EditTabs, { modelValue: 'output' }), h(SidePanel)] }).use(pinia).use(i18n);
  app.mount(host);
  await nextTick();
  return { workspace };
}
const panel = () => host.querySelector('.side-panel');
const arrow = () => host.querySelector('button.panel');   // « in the nav while it's put away, » in its tabs while it's over the art
const pin = () => host.querySelector('button.pin');
const click = async (button) => {
  button.click();
  await nextTick();
  await nextTick();
};

test('the side panel is a phone\'s at any width, with no SOCIAL tab; pinned it\'s beside the art with no fold, and unpinned it\'s shut again, focus on «', async () => {
  const { workspace } = await mount();
  expect(panel().getBoundingClientRect().width).toBe(0);   // shut
  await click(arrow());   // «
  expect(getComputedStyle(panel()).position).toBe('fixed');   // over the art
  expect(host.querySelector('.scrim')).not.toBe(null);
  expect([...host.querySelectorAll('.side-panel [role=tab]')].map((b) => b.textContent.trim()).filter((w) => w !== '')).toEqual(['Layers', 'Help']);
  expect(pin().getAttribute('aria-pressed')).toBe('false');
  expect(pin().getAttribute('aria-label')).toBe('Pin panel beside the art');

  await click(pin());
  expect(workspace.sidePanelPinned).toBe(true);
  expect(localStorage.getItem('phosphor.sidePanelPinned')).toBe('true');   // kept for the next file
  expect(panel().classList.contains('overlay')).toBe(false);   // beside the art, not over it
  await expect.poll(() => panel().getBoundingClientRect().right, PATIENT).toBe(innerWidth);   // at the screen's right edge, as the overlay is (once its slide in is done)
  expect(document.documentElement.style.getPropertyValue('--pinned-panel')).toBe(`${SIDE_PANEL.width}px`);   // the workspace stops short of it
  expect(host.querySelector('.scrim')).toBe(null);
  expect(host.querySelector('[role=separator]')).not.toBe(null);   // its edge resizes it, as a wide screen's does
  expect(panel().getBoundingClientRect().width).toBe(SIDE_PANEL.width);
  expect(arrow()).toBe(null);   // no » to fold it, and no « while it shows
  expect([pin().getAttribute('aria-pressed'), pin().getAttribute('aria-label')]).toEqual(['true', 'Unpin panel']);

  workspace.toggleSettings();   // the settings drawer leaves a pinned panel be
  await nextTick();
  expect(panel().getBoundingClientRect().width).toBe(SIDE_PANEL.width);
  workspace.settingsOpen = false;

  await click(pin());
  expect([workspace.sidePanelPinned, workspace.sidePanelOpen]).toEqual([false, false]);
  await expect.poll(() => panel().getBoundingClientRect().width, PATIENT).toBe(0);
  expect(document.documentElement.style.getPropertyValue('--pinned-panel')).toBe('');   // the workspace is the whole width again
  expect(document.activeElement).toBe(arrow());   // «
});

test('no command opens, makes, saves or exports another file (Versions stays), none is a room\'s, and Save saves nothing', async () => {
  const ids = COMMANDS.map(({ id }) => id);
  expect(ids.filter((id) => id.startsWith('file.'))).toEqual(['file.versions']);
  expect(ids.filter((id) => id.startsWith('rooms.'))).toEqual([]);
  expect(ids).toContain('general.undo');
  const { project } = await createTestApp();
  await project.setBlankCanvas({ cols: 4, rows: 2 });
  const download = vi.spyOn(URL, 'createObjectURL');
  expect(await project.saveProject()).toBe(false);
  expect(download).not.toHaveBeenCalled();
  download.mockRestore();
});

// Orca's side of a custom editor's document, as orca.document.session and editor.flush behave for one: the first
// document, the edits sent (copied, as Orca keeps them), an outside change, and a save, which waits for every answer.
function orcaHost(first, { refuse = null } = {}) {
  const edits = [], flushes = new Set();
  let replaced = null, value = null;
  const orca = {
    document: {
      session: async ({ decode, encode }) => ({
        get value() { return value ?? decode({ kind: 'bytes', bytes: first }); },
        readOnly: false,
        change: (next) => { value = next; edits.push(new Uint8Array(encode(next).bytes).slice()); },
        flush: async () => { if (refuse) throw Object.assign(new Error(refuse), { code: refuse }); },
        onReplace: (handler) => { replaced = (bytes) => handler(decode({ kind: 'bytes', bytes })); return { dispose() {} }; },
        dispose() {},
      }),
    },
    on: (event, handler) => {
      if (event === 'editor.flush') flushes.add(handler);
      return { dispose: () => flushes.delete(handler) };
    },
  };
  return { orca, edits, replace: (bytes) => replaced(bytes), save: () => Promise.all([...flushes].map((handler) => handler())) };
}

const pho = async (project, cols, rows) => {
  await project.setBlankCanvas({ cols, rows });
  return (await project.projectFile()).arrayBuffer();
};
const firstChar = (project) => cellsAs(project.artDrawingCells({ steady: true }), project.charFont, 'text')[0]?.char;
const PLUGIN = 'jane.marks', MARK = `plugin:${PLUGIN}/mark`, KIND = { id: 'mark', name: 'Mark', draw() {}, fields: [{ id: 'h', kind: 'slider', name: 'H', min: 0, max: 9, step: 1, default: 1 }] };
afterEach(() => {
  unregisterScript(PLUGIN);
  toastMessage.value = null;
});

test('the drawing is the .pho Orca hands over, nothing goes back until it changes, and it\'s opened again when the file changes outside', async () => {
  const { project } = await createTestApp();
  const [first, second] = [await pho(project, 12, 3), await pho(project, 7, 5)];
  project.clearImage();
  const host = orcaHost(first);
  await followOrcaDocument(project, { orca: host.orca, list: [] });
  expect([project.cols, project.rows, project.isDirty]).toEqual([12, 3, false]);
  await host.save();
  host.replace(second);
  await expect.poll(() => [project.cols, project.rows], PATIENT).toEqual([7, 5]);
  await host.save();
  expect(host.edits).toEqual([]);
});

test('a change goes to Orca as the file Save writes, and the drawing is saved as of it; Orca\'s save sends one at once', async () => {
  const { project } = await createTestApp();
  const host = orcaHost(await pho(project, 12, 3));
  project.clearImage();
  await followOrcaDocument(project, { orca: host.orca, list: [] });
  project.typeAt(0, 0, 'Q', { fg: '#ff0000', bg: '#0000ff' });
  project.commitPending();
  await expect.poll(() => host.edits.length, PATIENT).toBe(1);
  expect(project.isDirty).toBe(false);
  const other = await createTestApp();
  await other.project.loadProject(new File([host.edits[0]], 'sent.pho'));
  await settle(other.project);
  expect(firstChar(other.project)).toBe('Q');

  project.typeAt(1, 0, 'R', { fg: '#ff0000', bg: '#0000ff' });   // a typing run still open
  await host.save();
  expect([host.edits.length, project.isDirty]).toEqual([2, false]);
});

// Orca saves a binary file's draft, and with none (nothing new since its last save) takes a text file's way, which has
// no text to compare and says the file changed on disk. So a save asked for in the frame always gives Orca the file.
test('a save asked for with Orca\'s Save key gives Orca the file, the same again when nothing is new; any other flush sends nothing', async () => {
  const { project } = await createTestApp();
  const first = await pho(project, 12, 3);
  project.clearImage();
  const host = orcaHost(first);
  const done = await followOrcaDocument(project, { orca: host.orca, list: [] });
  const mod = isMac ? { metaKey: true } : { ctrlKey: true }, other = isMac ? { ctrlKey: true } : { metaKey: true };
  const press = (keys) => window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ...keys }));
  press(mod);
  await host.save();
  expect(host.edits).toEqual([new Uint8Array(first)]);
  await host.save();   // a reload's or a shown tab's flush, not a save
  expect(host.edits.length).toBe(1);

  project.typeAt(0, 0, 'Q', { fg: '#ff0000', bg: '#0000ff' });
  project.commitPending();
  await expect.poll(() => host.edits.length, PATIENT).toBe(2);
  press({ ...mod, key: 'S' });   // Caps Lock on
  await host.save();
  expect(host.edits.length).toBe(3);
  expect(host.edits[2]).toEqual(host.edits[1]);

  // Not Orca's Save: held down (Orca saves once), another letter, the other platform's key, with Shift or Alt.
  for (const keys of [{ ...mod, repeat: true }, { ...mod, key: 'a' }, other, { ...mod, shiftKey: true }, { ...mod, altKey: true }]) press(keys);
  await host.save();
  expect(host.edits.length).toBe(3);

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  press(mod);   // Save rebound in Orca: this key started no save, and the next flush isn't one
  vi.advanceTimersByTime(ASK_MS);
  vi.useRealTimers();
  await host.save();
  expect(host.edits.length).toBe(3);

  done.dispose();
  press(mod);
  await host.save();
  expect(host.edits.length).toBe(3);
});

test('a plugin\'s part of the file is never lost: with no plugin to write it, nothing goes to Orca and the person is told', async () => {
  const { project, pinia } = await createTestApp();
  await project.setBlankCanvas({ cols: 12, rows: 3 });
  await onPlugin({ cellData: [KIND], save: () => 'marks' }, { pluginId: PLUGIN, pinia, manifest: { phosphor: 5, name: 'Marks', version: '1.0.0' } });
  project.putCellData(MARK, 'base', { '1,1': { h: 5 } });
  const { bytes } = await project.orcaFile();
  expect(pluginChunkIds(bytes)).toEqual([PLUGIN]);
  unregisterScript(PLUGIN);   // the build doesn't ship it
  const host = orcaHost(bytes.buffer);
  await followOrcaDocument(project, { orca: host.orca, list: [] });
  project.typeAt(0, 0, 'Q', { fg: '#ff0000', bg: '#0000ff' });
  await host.save();
  expect([host.edits.length, project.isDirty, toastMessage.value]).toEqual([0, true, t('orca.chunkLost', { plugins: PLUGIN })]);
  toastMessage.value = null;
  await host.save();   // said again at each save
  expect(toastMessage.value).toBe(t('orca.chunkLost', { plugins: PLUGIN }));

  await onPlugin({ cellData: [KIND], save: () => 'marks' }, { pluginId: PLUGIN, pinia, manifest: { phosphor: 5, name: 'Marks', version: '1.0.0' } });
  await host.save();
  expect([host.edits.length, project.isDirty]).toEqual([1, false]);
  expect(pluginChunkIds(host.edits[0])).toEqual([PLUGIN]);
});

test('an edit Orca refuses on its save is said, and leaves the drawing unsaved', async () => {
  const { project } = await createTestApp();
  const host = orcaHost(await pho(project, 12, 3), { refuse: 'too_large' });
  project.clearImage();
  await followOrcaDocument(project, { orca: host.orca, list: [] });
  project.typeAt(0, 0, 'Q', { fg: '#ff0000', bg: '#0000ff' });
  await expect(host.save()).rejects.toThrow('too_large');
  expect([host.edits.length, project.isDirty, toastMessage.value]).toEqual([1, true, t('orca.refused', { code: 'too_large' })]);
});

test('no start screen while Orca\'s file opens: the work area waits, empty', async () => {
  const { pinia, project } = await createTestApp();
  host = document.body.appendChild(document.createElement('div'));
  app = createApp({ render: () => h(EditWorkspace, { ready: true }) }).use(pinia).use(i18n);
  app.mount(host);
  await nextTick();
  expect([project.image, host.querySelector('.edit-workspace') !== null, host.querySelector('.zero-state')]).toEqual([null, true, null]);
});

test('with the settings drawer open, the work area\'s foot is square: Orca\'s window has no round screen corners', async () => {
  await page.viewport(1200, 800);
  const { pinia, workspace } = await createTestApp();
  host = document.body.appendChild(document.createElement('div'));
  app = createApp({ render: () => h(EditWorkspace, { ready: true }) }).use(pinia).use(i18n);
  app.mount(host);
  workspace.toggleSettings();
  await nextTick();
  const section = host.querySelector('section.edit-workspace');
  expect(section.classList.contains('settings-open')).toBe(true);
  await Promise.all(section.getAnimations().map((animation) => animation.finished));
  expect(getComputedStyle(section).transform).not.toBe('none');   // the drawer's shift, as on a phone
  expect(getComputedStyle(section).borderBottomLeftRadius).toBe('0px');
});

test('a drawing opened again (Orca closes a hidden tab\'s page) is where it was: its tab, zoom, view and Text cursor', async () => {
  localStorage.removeItem('phosphor.orcaPlaces');
  const first = await createTestApp();
  const bytes = await pho(first.project, 120, 60);
  first.project.clearImage();
  await followOrcaDocument(first.project, { orca: orcaHost(bytes).orca, list: [], workspace: first.workspace });
  first.workspace.setAnsiZoom(2);
  first.workspace.setActiveTool('text');
  first.workspace.textCursor = { col: 7, row: 3 };
  first.workspace.ansiViewOrigin = { col: 40, row: 20 };   // as the ANSI view publishes it on a scroll
  first.workspace.editorTab = 'sauce';
  await expect.poll(() => JSON.parse(localStorage.getItem('phosphor.orcaPlaces'))?.[first.project.fileId]?.tab, PATIENT).toBe('sauce');

  const kept = localStorage.getItem('phosphor.orcaPlaces');
  const again = await createTestApp();   // which empties localStorage: the browser keeps it, so it's put back
  localStorage.setItem('phosphor.orcaPlaces', kept);
  again.workspace.setActiveTool('text');   // the tools are kept in the browser for every drawing already
  await followOrcaDocument(again.project, { orca: orcaHost(bytes).orca, list: [], workspace: again.workspace });
  expect(again.project.fileId).toBe(first.project.fileId);
  expect([again.workspace.editorTab, again.workspace.ansiZoom, again.workspace.viewToRestore]).toEqual(['sauce', 2, { tab: 'output', col: 40, row: 20 }]);
  again.workspace.editorTab = 'output';
  localStorage.removeItem('phosphor.orcaPlaces');
});

test('where you were comes back only as far as the drawing still has it', async () => {
  const { project, workspace } = await createTestApp();
  await project.setBlankCanvas({ cols: 10, rows: 4 });
  workspace.setActiveTool('text');
  expect(goBack(project, workspace, { tab: 'nope', layer: 'gone', zoom: 3, view: { col: 50, row: 1 }, cursor: { col: 2, row: 1 } })).toBe(true);
  expect([workspace.editorTab, workspace.ansiZoom, workspace.viewToRestore, workspace.textCursor]).toEqual(['output', 3, null, { col: 2, row: 1 }]);
  expect(goBack(project, workspace, undefined)).toBe(false);
});
