// The render service's page side (desktop/render.js asks, the hidden window answers): a .pho's bytes opened, sized,
// rendered and exported, with nothing of the app around it.
import { test, expect } from 'vitest';
import { createTestApp, loadImage } from '../support/app.js';
import { renderRequest } from '@/document/renderRequest.js';
import { drawnCells } from '@/lib/GifFile.js';

const NOT_A_PROJECT = 'Not a Phosphor project: open it in Phosphor and use Save project';
const fetched = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer());
const lines = (bytes) => new TextDecoder().decode(bytes).split('\n').slice(0, -1); // the last line ends with one

// A project holding only a picture, as Save writes it: its own size 80 columns.
async function pictureProject() {
  const { project } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png');
  expect(project.cols).toBe(80);
  return { project, bytes: new Uint8Array(await (await project.projectFile()).arrayBuffer()) };
}

test('a picture-only project is rendered at the columns asked: every text line that wide', async () => {
  const { project, bytes } = await pictureProject();
  const narrow = await renderRequest(project, { name: 'gradient.pho', bytes, cols: 40, rows: null, format: 'txt', sauce: false });
  expect(narrow.cols).toBe(40);
  expect(narrow.rows).toBeGreaterThan(0);
  const text = lines(narrow.bytes);
  expect(text).toHaveLength(narrow.rows);
  for (const line of text) expect([...line]).toHaveLength(40);
  const wide = await renderRequest(project, { name: 'gradient.pho', bytes, cols: 80, rows: null, format: 'txt', sauce: false });
  expect(wide.bytes).not.toEqual(narrow.bytes);
});

test('what isn\'t a project is refused, never answered with the drawing the last request opened', async () => {
  const { project, bytes } = await pictureProject();
  await renderRequest(project, { name: 'gradient.pho', bytes, cols: 40, rows: null, format: 'txt', sauce: false });
  const ans = await fetched('/tests/fixtures/ansi/fixed-black-white.ans');
  await expect(renderRequest(project, { name: 'art.ans', bytes: ans, cols: 40, rows: null, format: 'txt', sauce: false }))
    .rejects.toMatchObject({ userMessage: NOT_A_PROJECT });
  await expect(renderRequest(project, { name: 'art.pho', bytes: ans, cols: 40, rows: null, format: 'txt', sauce: false })) // named as one
    .rejects.toMatchObject({ userMessage: NOT_A_PROJECT });
});

test('a project cut short says it couldn\'t be read, and why', async () => {
  const { project } = await createTestApp();
  const bytes = await fetched('/tests/fixtures/projects/euphio.pho');
  await expect(renderRequest(project, { name: 'euphio.pho', bytes: bytes.slice(0, bytes.length >> 1), cols: 40, rows: null, format: 'txt', sauce: false }))
    .rejects.toMatchObject({ userMessage: 'This project couldn\'t be read: the file is damaged or cut short' });
});

test('with rows the grid is that size whatever the aspect lock: a PNG that many cells of the font', async () => {
  const { project, bytes } = await pictureProject();
  const cell = await drawnCells(1, 1, {}, ({ width, height }) => ({ width, height }));
  const answer = await renderRequest(project, { name: 'gradient.pho', bytes, cols: 100, rows: 30, format: 'png', sauce: false });
  expect([answer.cols, answer.rows]).toEqual([100, 30]);
  const view = new DataView(answer.bytes.buffer, answer.bytes.byteOffset);
  expect([view.getUint32(16), view.getUint32(20)]).toEqual([100 * cell.width, 30 * cell.height]); // IHDR
});

test('a drawn project (a canvas resize) answers at the columns asked', async () => {
  const { project } = await createTestApp();
  const bytes = await fetched('/tests/fixtures/projects/euphio.pho');
  const answer = await renderRequest(project, { name: 'euphio.pho', bytes, cols: 100, rows: null, format: 'txt', sauce: false });
  expect(answer.cols).toBe(100);
  for (const line of lines(answer.bytes)) expect([...line]).toHaveLength(100);
});
