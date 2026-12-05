// What the codes' browser test files share: an app or a blank drawing with the official Synchronet plugin on, typing in
// it, an export through the plugin read back, a file of hand-written bytes, the cells' characters and a picture's red.
import { createTestApp } from './app.js';
import { SYNCHRONET, onSynchronet } from './pluginSolvers.js';
import { ownDatabase } from './socialDatabase.js';
import { ownHangMark } from './ownHangMark.js';
import { usePluginStore } from '@/store/PluginStore';
import { solverRef } from '@/plugins/solvers';

let pinia = null; // the last app's, with Synchronet on: dropped after the test, as the registry outlives a Pinia

// An app with the Synchronet plugin on, which opens a .msg and keeps a Ctrl-A code typed; the test's last one's script
// dropped first. Before any store is made, the file gives itself its own plugin database and hang mark (ownDatabase,
// ownHangMark), and after each test calls dropSynchronet.
export async function synchronetApp() {
  dropSynchronet();
  const made = await createTestApp();
  ({ pinia } = made);
  await onSynchronet({ pinia });
  return made;
}
export function dropSynchronet() {
  if (pinia) usePluginStore(pinia).dropScript(SYNCHRONET);
  pinia = null;
}

// A blank drawing with the Synchronet plugin on, which a code typed is asked of (or off: synchronet false), its own
// plugin database and hang mark named name made first.
export async function synchronetDrawing(name, { synchronet = true, cols = 12, rows = 6 } = {}) {
  await ownDatabase('phosphor-plugins', name)(); // before any store is made
  ownHangMark(name);
  const made = await (synchronet ? synchronetApp() : createTestApp());
  await made.project.setBlankCanvas({ withLayer: true, cols, rows }); // 6 grid rows are 3 lines
  return made;
}

// Text typed from col on row, in gray, as one edit.
export const type = (project, col, row, text) => { [...text].forEach((char, i) => project.typeAt(col + i, row, char, { fg: '#aaaaaa' })); project.commitEdit(); };

// The drawing exported through the Synchronet plugin, as text up to its SAUCE, each Ctrl-A byte written ^A.
export const ctrlA = async (project) => {
  const sent = [];
  await project.exportFile(solverRef(SYNCHRONET, 'ctrl-a'), { filename: 'menu', deliver: (blob) => sent.push(blob) });
  return String.fromCharCode(...new Uint8Array(await sent[0].arrayBuffer())).split('\x1a')[0].replaceAll('\x01', '^A');
};

// A file of text, each character a byte.
export const textFile = (text, name) => new File([Uint8Array.from(text, (c) => c.charCodeAt(0))], name);

// An 80-cell rule with a pipe color at each cell: 320 characters as text.
export const RULE = Array.from({ length: 80 }, (_, k) => `|${k % 2 ? '07' : '08'}-`).join('');

// The first n cells' characters.
export const chars = (project, n) => project.cells.slice(0, n).map((cell) => cell.char).join('');

// How many of the picture's pixels are red (CGA's #aa0000, or a mix of it with black at a glyph's edge).
export function redPixels(image) {
  const { naturalWidth: w, naturalHeight: h } = image;
  const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d');
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, w, h).data;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > 100 && data[i + 1] < 30 && data[i + 2] < 30) n++;
  return n;
}
