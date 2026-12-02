// Export › ASCII on a drawing with pipe colors: the screen its colors say, written back as pipe codes; with them off,
// or the palette no longer CGA, today's padded text.
import { test, expect } from 'vitest';
import { createTestApp, settle } from '../support/app.js';
import { readArtFile } from '@/lib/ArtFile';

// A board's screen, written by hand, in the writer's form (no row as wide as the grid with a code after it).
const SCREEN = '|09Phosphor BBS|07\n|08--------------------\n|15Name|07: |11%UN|07\n';
// SCREEN's text with no codes read, each row the grid's width.
const PADDED = 'Phosphor BBS        \n--------------------\nName: %UN           \n';

async function opened(text, { pipeColors = true } = {}) {
  const { project } = await createTestApp();
  const file = new File([new TextEncoder().encode(text)], 'screen.asc');
  const art = readArtFile(new Uint8Array(await file.arrayBuffer()), file.name, undefined, undefined, { pipeColors });
  await project.openArtFile(file, { layer: 'edit', art, kinds: pipeColors ? 'pipeColors' : '' });
  await settle(project);
  return project;
}

async function exported(project, opts = {}) {
  let file = null;
  await project.exportFile('txt', { filename: 'screen', deliver: (blob, name) => { file = { blob, name }; }, ...opts });
  return { type: file.blob.type, text: new TextDecoder().decode(await file.blob.arrayBuffer()), bytes: new Uint8Array(await file.blob.arrayBuffer()) };
}

test('a drawing opened with pipe colors exports its screen as it came', async () => {
  const project = await opened(SCREEN);
  expect(project.pipeColorsOn).toBe(true);
  const { type, text } = await exported(project, { extension: 'asc' });
  expect(type).toBe('text/plain;charset=utf-8');
  expect(text).toBe(SCREEN);
});

test('backgrounds, a bright one too, come back as they were', async () => {
  const screen = '|17|14Blue|16|07 plain\n|25|00Bright|16|07\n';
  const project = await opened(screen);
  expect(project.sauceIceColors).toBe(false); // the bright background kept as blink
  expect((await exported(project)).text).toBe(screen);
});

test('in CP437 it\'s a board\'s bytes, each row ending CR LF', async () => {
  const project = await opened(SCREEN.replace('--------------------', '█'.repeat(20)));
  const { type, bytes } = await exported(project, { encoding: 'cp437' });
  expect(type).toBe('application/octet-stream');
  const board = SCREEN.replaceAll('\n', '\r\n').replace('--------------------', '█'.repeat(20));
  expect(bytes).toEqual(Uint8Array.from(board, (c) => (c === '█' ? 0xdb : c.charCodeAt(0))));
});

test('with pipe colors unchecked afterward it writes the padded rows and no codes', async () => {
  const project = await opened(SCREEN);
  project.setCodeKinds('');
  expect((await exported(project)).text).toBe(PADDED);
});

// Byte for byte as before pipe colors: UTF-8 text, no byte-order mark, each row the grid's width and a line feed.
test('with no kinds ever on it\'s today\'s text, the codes as they were typed', async () => {
  const project = await opened(SCREEN, { pipeColors: false });
  expect(project.codeKinds).toBe('');
  const width = project.cols, today = SCREEN.split('\n').slice(0, 3).map((row) => `${row.padEnd(width)}\n`).join('');
  const { type, text, bytes } = await exported(project);
  expect(text).toBe(today);
  expect(type).toBe('text/plain;charset=utf-8');
  expect(bytes).toEqual(Uint8Array.from(today, (c) => c.charCodeAt(0))); // all ASCII, a byte each
});

test('with the palette no longer CGA no chips are written', async () => {
  const project = await opened(SCREEN);
  project.quantize = 'none';
  await settle(project);
  expect(project.pipeColorsOn).toBe(false);
  expect((await exported(project)).text).toBe(PADDED);
});
