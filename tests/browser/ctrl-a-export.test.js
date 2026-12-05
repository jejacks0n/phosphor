import { test, expect, afterEach, vi } from 'vitest';
import { createTestApp, settle } from '../support/app.js';
import { SYNCHRONET, onSynchronet } from '../support/pluginSolvers.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { usePluginStore } from '@/store/PluginStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { readArtFile } from '@/lib/ArtFile';
import { readScript } from '@/plugins/script';
import synchronet from '../../plugins/synchronet/synchronet.js';

// Synchronet Ctrl-A (.msg, or .asc) in Export, through the official Synchronet plugin's format: the 16 CGA colors
// alone, named with the extension asked for. What's exported is read back through the same format.
const format = readScript({ default: synchronet }, 4).formats[0];
let pinia = null;
afterEach(() => {
  if (pinia) usePluginStore(pinia).dropScript(SYNCHRONET);
  pinia = null;
  vi.restoreAllMocks();
});

async function cgaDrawing() {
  await ownDatabase('phosphor-plugins', 'ctrl-a-export')(); // before any store is made
  ownHangMark('ctrl-a-export');
  const made = await createTestApp();
  ({ pinia } = made);
  const ref = await onSynchronet({ pinia });
  const { project } = made;
  await project.setBlankCanvas({ withLayer: true, cols: 6, rows: 4 }); // 4 grid rows are 2 character rows
  project.quantize = 'cga';
  project.typeAt(1, 0, 'A', { fg: '#ff5555', bg: '#0000aa' }); // bright red on blue
  project.commitEdit();
  await settle(project);
  return { project, ref };
}

test('a CGA drawing exports as Synchronet Ctrl-A, named with the extension asked for, and reads back', async () => {
  const { project, ref } = await cgaDrawing();
  const sent = [];
  await project.exportFile(ref, { filename: 'menu', extension: 'asc', deliver: (blob, name) => sent.push([blob, name]) });
  await project.exportFile(ref, { filename: 'menu', deliver: (blob, name) => sent.push([blob, name]) });
  expect(sent.map(([, name]) => name)).toEqual(['menu.asc', 'menu.msg']);
  const art = readArtFile(new Uint8Array(await sent[0][0].arrayBuffer()), 'menu.asc', undefined, format);
  expect([art.codes, art.cols, art.rows, art.cells[1].char]).toEqual([{}, 6, 2, 'A']);
});

test('any palette but CGA is refused', async () => {
  const { project, ref } = await cgaDrawing();
  project.quantize = 'vga';
  await expect(project.exportFile(ref, { filename: 'menu', deliver: () => {} })).rejects.toMatchObject({
    userMessage: 'Synchronet Ctrl-A holds the 16 CGA colors alone: pick CGA as the Color palette.',
  });
});

// A drawing's kept codes: written back by an export, hidden or shown alike.
const exportedBytes = async (project, ref) => {
  const sent = [];
  await project.exportFile(ref, { filename: 'menu', deliver: (blob) => sent.push(blob) });
  return new Uint8Array(await sent[0].arrayBuffer());
};

test('an export writes the drawing\'s kept codes back, shown or hidden', async () => {
  const { project, ref } = await cgaDrawing();
  const workspace = useWorkspaceStore(pinia);
  project.setCodeKind('synchronet');
  project.setCode(1, 0, '^A,');
  await settle(project);
  workspace.codesShown = true;
  const shown = await exportedBytes(project, ref);
  expect(readArtFile(shown, 'menu.msg', undefined, format).codes).toEqual({ '1,0': { text: '^A,' } });
  workspace.codesShown = false;
  expect(await exportedBytes(project, ref)).toEqual(shown);
});

test('a code typed in the art exports the same bytes before and after codes are shown', async () => {
  const { project, ref } = await cgaDrawing();
  const workspace = useWorkspaceStore(pinia);
  for (const [i, char] of [...'@AB@'].entries()) project.typeAt(i, 1, char, { fg: '#ffffff', bg: '#000000' });
  project.commitEdit();
  await settle(project);
  const before = await exportedBytes(project, ref);
  workspace.codesShown = true;
  expect(await exportedBytes(project, ref)).toEqual(before);
});
