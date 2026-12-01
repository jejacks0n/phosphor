import { test, expect } from 'vitest';
import { createTestApp, settle } from '../support/app.js';
import { readArtFile } from '@/lib/ArtFile';

// Synchronet Ctrl-A (.msg, or .asc) in Export: the 16 CGA colors alone, named with the extension asked for.
async function cgaDrawing() {
  const { project } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 6, rows: 4 }); // 4 grid rows are 2 character rows
  project.quantize = 'cga';
  project.typeAt(1, 0, 'A', { fg: '#ff5555', bg: '#0000aa' }); // bright red on blue
  project.commitEdit();
  await settle(project);
  return project;
}

test('a CGA drawing exports as Synchronet Ctrl-A, named with the extension asked for, and reads back', async () => {
  const project = await cgaDrawing();
  const sent = [];
  await project.exportFile('ctrla', { filename: 'menu', extension: 'asc', deliver: (blob, name) => sent.push([blob, name]) });
  await project.exportFile('ctrla', { filename: 'menu', deliver: (blob, name) => sent.push([blob, name]) });
  expect(sent.map(([, name]) => name)).toEqual(['menu.asc', 'menu.msg']);
  const art = readArtFile(new Uint8Array(await sent[0][0].arrayBuffer()), 'menu.asc');
  expect([art.ctrlA, art.cols, art.rows, art.cells[1].char]).toEqual([true, 6, 2, 'A']);
});

test('any palette but CGA is refused', async () => {
  const project = await cgaDrawing();
  project.quantize = 'vga';
  await expect(project.exportFile('ctrla', { filename: 'menu', deliver: () => {} })).rejects.toMatchObject({
    userMessage: 'Synchronet Ctrl-A holds the 16 CGA colors alone: pick CGA as the Color palette.',
  });
});
