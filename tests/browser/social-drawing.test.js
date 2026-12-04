// Drawing together, end to end but for the screen (the room is tests/support/drawingRoom.js's): a host's and artists'
// project stores, each in its own pinia, joined by a real Host and real Watches over real WebRTC. The tests draw through
// the stores and read what each ends up with. Handing over, reloads and what comes after are in
// social-drawing-handover.test.js.
import { test, expect, afterEach, vi } from 'vitest';
import { getActivePinia, setActivePinia } from 'pinia';
import { createApp, h, nextTick, watch } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp, loadImage, settle, cellsKey, PATIENT, wait } from '../support/app.js';
import { CHECK_EVERY_MS, useDrawingStore } from '@/store/DrawingStore';
import ColorLayer from '@/components/ColorLayer.vue';
import { ASK_AGAIN_MS } from '@/store/project/sharing';
import { useRoomStore } from '@/store/RoomStore';
import { onLayer } from '@/document/layerInfo';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { serializeBase, withPins } from '@/document/baseRecords';
import { CHUNK_BYTES } from '@/social/wire';
import { hashCell } from '@/document/changes';
import { toastMessage } from '@/composables/useToast';
import { getTool } from '@/tools';
import { mirrorAxes, withMirror } from '@/lib/mirror';
import { RED, BLUE, passFor, toStop, stopAll, hosting, join, artist, char, painted, dab, quiet, allMatch, workspaceOf, stackOf, seat, sameShapes, withArtLayer } from '../support/drawingRoom.js';

afterEach(() => {
  stopAll();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('a guest can\'t be invited', async () => {
  const room = await hosting();
  const person = await join(room, 'guest1', { guest: true });
  expect(room.drawing.invite('guest1')).toBe(false);
  expect(room.drawing.invited).toEqual([]);
  await wait(50);
  expect(person.drawing.invitation).toBe(false);
});

test('no invitation for someone not here, or for the host', async () => {
  const room = await hosting();
  expect(room.drawing.invite('nobody')).toBe(false);
  expect(room.drawing.invite('host')).toBe(false);
});

test('an invitation can be withdrawn or declined, and an answer nobody asked for does nothing', async () => {
  const room = await hosting();
  const person = await join(room, 'ann');
  person.watch.post({ t: 'accept' });
  await wait(50);
  expect(room.drawing.artists).toEqual([]);

  room.drawing.invite('ann');
  expect(room.drawing.invited).toEqual(['ann']);
  await expect.poll(() => person.drawing.invitation, PATIENT).toBe(true);
  room.drawing.withdraw('ann');
  await expect.poll(() => person.drawing.invitation, PATIENT).toBe(false);
  expect(room.drawing.invited).toEqual([]);

  room.drawing.invite('ann');
  await expect.poll(() => person.drawing.invitation, PATIENT).toBe(true);
  person.drawing.decline();
  await expect.poll(() => room.drawing.invited, PATIENT).toEqual([]);
  expect(room.drawing.artists).toEqual([]);
  expect(person.drawing.mayDraw).toBe(false);
});

test('an artist opens the room\'s art under a new document, keeping the old one\'s, and may draw only then', async () => {
  const room = await hosting();
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  const person = await join(room, 'ann');
  const hasOwn = await createOwnDocument(person);
  room.drawing.invite('ann');
  await expect.poll(() => person.drawing.invitation, PATIENT).toBe(true);
  expect(person.project.documentId).toBe(hasOwn);
  expect(person.drawing.mayDraw).toBe(false);
  person.drawing.accept();
  await expect.poll(() => person.drawing.mayDraw, PATIENT).toBe(true);
  expect(person.project.documentId).not.toBe(hasOwn);
  expect(person.project.documentId).not.toBe(room.project.documentId);
  expect(char(person.project, 1, 1)).toBe('H');
  expect(person.project.filename).toBe('Night shift');
  expect(person.project.history.canUndo).toBe(false);
  expect(room.drawing.artists).toEqual(['ann']);
  expect(person.drawing.artists).toEqual(['ann']);
});

async function createOwnDocument(person) {
  setActivePinia(person.pinia);
  await loadImage(person.project, '/tests/fixtures/images/gradient.png', { cols: 10, rows: 10 });
  return person.project.documentId;
}

test('host and artist end with equal edit layers after crossing strokes', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  for (let i = 0; i < 12; i++) {
    room.project.editCell(i, 3, { char: 'H' });
    ann.project.editCell(i, 3, { char: 'A' });
    dab(room.project, 2 * i, 20);
    dab(ann.project, 2 * i, 20, '#0000ff');
    room.project.editCell(i, 5, { char: 'H' });
    ann.project.editCell(i + 6, 5, { char: 'A' });
    await wait();
  }
  room.project.commitEdit();
  ann.project.commitEdit();
  await allMatch(room, ann);
  for (let i = 0; i < 12; i++) expect(painted(ann.project, 2 * i, 20)).toEqual(painted(room.project, 2 * i, 20));
});

// Mirror mode needs no message: the mirrored copy is part of the artist's edit, and a change heard is written as data.
test('an artist\'s mirrored stroke reaches the host on both sides, and a change heard meanwhile arrives unmirrored', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const mark = { axes: mirrorAxes({ x: 0, y: 0 }, ann.project.cols), clip: null };
  withMirror(ann.project, mark, () => ann.project.writeEditCells([{ col: 2, row: 3, attrs: { char: '┌' } }]));
  ann.project.commitEdit();
  await allMatch(room, ann);
  expect(char(room.project, 2, 3)).toBe('┌');
  expect(char(room.project, 37, 3)).toBe('┐');
  ann.project._mirror = mark; // the mark up, as if mid-stroke, while the host's change is heard
  try {
    room.project.editCell(5, 6, { char: 'H' });
    dab(room.project, 4, 20);
    room.project.commitEdit();
    await allMatch(room, ann);
  } finally {
    ann.project._mirror = null;
  }
  expect(char(ann.project, 5, 6)).toBe('H');
  expect(char(ann.project, 34, 6)).toBeUndefined();
  expect(painted(ann.project, 4, 20)).toEqual(painted(room.project, 4, 20));
  expect(painted(ann.project, 35, 20)).toBeFalsy();
});

// Lines and columns (editLayer.js: insertLine and the others) are edits like any other in a room.
test('the host puts in a line and takes out a column: every artist\'s layer and base match the host\'s', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  for (let i = 0; i < 4; i++) room.project.editCell(i, i, { char: 'H' });
  dab(room.project, 0, 2);
  room.project.commitEdit();
  room.project.beginEdit();
  room.project.writeBaseCells([{ col: 5, row: 1, char: 'b', fg: '#ff0000', bg: '#000000' }]);
  room.project.commitEdit();
  await allMatch(room, ann);
  setActivePinia(room.pinia);
  expect(room.project.insertLine(1)).toBe(true);
  expect(room.project.deleteColumn(0)).toBe(true);
  await allMatch(room, ann);
  expect(char(ann.project, 0, 2)).toBe('H');
  expect(workspaceOf(room).pickLayer('base')).toBe(true);
  expect(room.project.insertLine(0)).toBe(true);
  await expect.poll(() => JSON.stringify([...ann.project.baseRecords.pins]), PATIENT).toBe(JSON.stringify([...room.project.baseRecords.pins]));
  expect(room.project.baseRecords.pins.get('5,2')).toBe('b'); // only the layer lost a column
});

test('an artist with the base in use is refused a line or column, and nothing moves', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  setActivePinia(ann.pinia);
  ann.project.useLayer('base');
  expect(ann.project.editId).toBe('base');
  const records = ann.project.baseRecords, version = ann.project.history.version;
  expect(ann.project.insertLine(0)).toBe(false);
  expect(ann.project.deleteColumn(0)).toBe(false);
  expect(ann.project.baseRecords).toBe(records);
  expect(ann.project.history.version).toBe(version);
});

// The stack is the host's, made before the room went live (startRoom's go-live check isn't in a store's sharing); each
// artist draws on a layer of their own at the same cells.
test('two artists paint and type on two layers at once, and every page matches', async () => {
  const room = await hosting();
  const above = room.project.addLayer('cells', 'edit');
  const ann = await artist(room, 'ann'), bo = await artist(room, 'bo');
  await expect.poll(() => bo.project.layerById(above)?.kind, PATIENT).toBe('cells');
  ann.project.useLayer('edit');
  bo.project.useLayer(above);
  for (let i = 0; i < 6; i++) {
    dab(ann.project, 2 * i, 4);
    setActivePinia(bo.pinia);
    bo.project.typeAt(2 * i, 2, 'B', { fg: '#00ff00' });
    dab(bo.project, 2 * i, 30, '#0000ff'); // paint on a layer the host has none on yet
    await wait();
  }
  ann.project.commitEdit();
  bo.project.commitEdit();
  await allMatch(room, ann, bo);
  for (let i = 0; i < 6; i++) {
    expect(room.project.cellsOf(above).get(`${2 * i},2`)?.char).toBe('B');
    expect(room.project.cellsOf('edit').has(`${2 * i},2`)).toBe(false);
    expect(room.project.paintOf('edit').pixelAt(2 * i, 4)).toBeTruthy();
    expect(room.project.paintOf(above).pixelAt(2 * i, 4)).toBeNull();
    expect(room.project.paintOf(above).pixelAt(2 * i, 30)).toBeTruthy();
    expect(room.project.paintOf('edit').pixelAt(2 * i, 30)).toBeNull();
  }
});

test('an artist joining a four-layer room gets every layer, with the host\'s ids, names, order and character settings', async () => {
  const room = await hosting();
  const vector = room.project.addLayer('vector', 'edit'), above = room.project.addLayer('cells', vector);
  room.project.renameLayer(above, 'Lettering');
  room.project.setLayerChars(above, { chars: '#' });
  room.project.commitLayerChars();
  room.project.typeAt(3, 3, 'Q', { fg: '#00ff00' });
  room.project.useLayer(above);
  room.project.typeAt(4, 4, 'R', { fg: '#00ff00' });
  dab(room.project, 6, 6);
  room.project.commitEdit();
  const ann = await artist(room, 'ann');
  const shape = ({ id, kind, name, chars }) => ({ id, kind, name, chars });
  await expect.poll(() => ann.project.layers.map(shape), PATIENT).toEqual(room.project.layers.map(shape));
  expect(ann.project.layers.map((l) => l.id)).toEqual(['base', 'edit', vector, above]);
  await allMatch(room, ann);
});

// A layer change in a room is the host's to make, and no one's undo step: the host makes its own and an artist's (asked
// with a layer-op), and says the whole stack, which every artist brings theirs into line with, by id.

test('an artist adds a layer above the one they picked: everyone gets it, it\'s picked for them alone, and it\'s no undo step', async () => {
  const room = await hosting();
  const top = room.project.addLayer('cells', 'edit');
  const ann = await artist(room, 'ann'), bo = await artist(room, 'bo');
  await expect.poll(() => bo.project.layerById(top)?.kind, PATIENT).toBe('cells');
  workspaceOf(room).pickLayer(top);
  workspaceOf(ann).pickLayer('edit');
  const bosPick = workspaceOf(bo).pickedLayer;
  expect(ann.project.addLayer('cells', 'edit')).toBe(null);
  expect(ann.project.layers.length).toBe(3);   // nothing changes until the host says
  await expect.poll(() => room.project.layers.length, PATIENT).toBe(4);
  const made = room.project.layers[2].id;
  for (const page of [ann, bo]) await expect.poll(() => page.project.layers.map((layer) => layer.id), PATIENT).toEqual(['base', 'edit', made, top]);
  await allMatch(room, ann, bo);
  expect(workspaceOf(ann).pickedLayer).toBe(made);
  expect(ann.project.editId).toBe(made);
  expect(workspaceOf(bo).pickedLayer).toBe(bosPick);
  expect(workspaceOf(room).pickedLayer).toBe(top);
  expect(room.project.history.canUndo).toBe(false);
  expect(ann.project.history.canUndo).toBe(false);
});

test('the host sets one layer\'s character settings and every artist has them, the other layers keeping theirs', async () => {
  const room = await hosting();
  const top = room.project.addLayer('cells', 'edit');
  const ann = await artist(room, 'ann'), bo = await artist(room, 'bo');
  await expect.poll(() => bo.project.layerById(top)?.kind, PATIENT).toBe('cells');
  room.project.setLayerChars(top, { chars: '#%' });
  room.project.commitLayerChars();
  await allMatch(room, ann, bo);
  for (const page of [room, ann, bo]) {
    await expect.poll(() => page.project.layerById(top).chars?.chars, PATIENT).toBe('#%');
    expect(page.project.charsOf('edit').chars).toBe(page.project.chars);
    expect(page.project.charsOf('edit').chars).not.toBe('#%');
  }
  expect(ann.project.setLayerChars(top, { chars: 'x' })).toBeFalsy(); // an artist's is refused
  expect(ann.project.layerById(top).chars.chars).toBe('#%');
  expect(room.project.history.canUndo).toBe(false);
});

test('the host\'s change to the bottom\'s character settings is an undo step in a room, as the sliders are, and its undo reaches every artist', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const was = room.project.chars;
  await expect.poll(() => ann.project.chars, PATIENT).toBe(was);
  expect(room.project.setLayerChars('base', { chars: '#%' })).toBe(true);
  room.project.commitLayerChars();
  await expect.poll(() => ann.project.chars, PATIENT).toBe('#%');
  expect(room.project.history.canUndo).toBe(true);
  room.project.undo();
  expect(room.project.chars).toBe(was);
  await expect.poll(() => ann.project.chars, PATIENT).toBe(was);
  await allMatch(room, ann);
});

test('a layer with no settings of its own keeps the bottom\'s as they were when the room started, on the host as on every artist', async () => {
  let layer;
  const room = await hosting({
    before: (project) => {
      layer = project.addLayer('cells', 'edit');
      project.layers = project.layers.map((each) => (each.id === layer ? Object.freeze({ ...each, chars: null }) : each)); // as commitLayerChars' undo leaves a layer that had none
    },
  });
  const ann = await artist(room, 'ann');
  const was = room.project.chars;
  await expect.poll(() => ann.project.charsOf(layer)?.chars, PATIENT).toBe(was);
  room.project.setLayerChars('base', { chars: '@*' });
  room.project.commitLayerChars();
  await expect.poll(() => ann.project.chars, PATIENT).toBe('@*');
  for (const page of [room, ann]) expect(page.project.charsOf(layer).chars).toBe(was);
  await allMatch(room, ann);
});

test('a layer an artist adds above another copies that layer\'s settings, not the host\'s picked layer\'s', async () => {
  const room = await hosting();
  const top = room.project.addLayer('cells', 'edit');
  room.project.setLayerChars(top, { chars: '#%' });
  room.project.commitLayerChars();
  const ann = await artist(room, 'ann'), bo = await artist(room, 'bo');
  await expect.poll(() => ann.project.layerById(top)?.chars?.chars, PATIENT).toBe('#%');
  workspaceOf(room).pickLayer('edit');
  ann.project.addLayer('cells', top);
  await expect.poll(() => room.project.layers.length, PATIENT).toBe(4);
  const made = room.project.layers[room.project.layers.findIndex((l) => l.id === top) + 1].id;
  for (const page of [room, ann, bo]) await expect.poll(() => page.project.layerById(made)?.chars?.chars, PATIENT).toBe('#%');
  await allMatch(room, ann, bo);
});

test('the host and artists reorder, rename and duplicate, and every stack matches', async () => {
  const room = await hosting();
  room.project.addLayer('cells', 'edit');
  room.project.addLayer('cells', 'L1');
  room.project.typeAt(3, 3, 'Q', { fg: '#00ff00' });
  dab(room.project, 6, 6);
  room.project.commitEdit();
  const ann = await artist(room, 'ann'), bo = await artist(room, 'bo');
  await expect.poll(() => bo.project.layerById('L2')?.kind, PATIENT).toBe('cells');
  const hostsLast = room.project.history.last, hostsStrokes = room.project._ledger.strokesBy('host');   // the strokes before the room
  expect(room.project.moveLayer('L2', 1)).toBe(true);
  ann.project.renameLayer('L2', 'Logo');
  expect(bo.project.duplicateLayer('edit')).toBe(null);
  await expect.poll(() => room.project.layers.length, PATIENT).toBe(5);
  await expect.poll(() => room.project.layerById('L2').name, PATIENT).toBe('Logo');
  await allMatch(room, ann, bo);
  const copy = room.project.layers[3].id;
  expect(stackOf(room.project)).toEqual([
    { id: 'base', kind: 'cells', name: null }, { id: 'L2', kind: 'cells', name: 'Logo' }, { id: 'edit', kind: 'cells', name: null },
    { id: copy, kind: 'cells', name: 'Layer 1 copy' }, { id: 'L1', kind: 'cells', name: null },
  ]);
  for (const page of [ann, bo]) expect(stackOf(page.project)).toEqual(stackOf(room.project));
  for (const page of [room, ann, bo]) {
    expect([...page.project.cellsOf(copy)]).toEqual([...page.project.cellsOf('edit')]);
    expect(page.project.cellsOf(copy).get('3,3')?.char).toBe('Q');
    expect(page.project.paintOf(copy).pixelAt(6, 6)).toEqual(page.project.paintOf('edit').pixelAt(6, 6));
  }
  expect(workspaceOf(bo).pickedLayer).toBe(copy);
  expect(workspaceOf(room).pickedLayer).toBe('edit');
  expect(room.project.history.last).toBe(hostsLast);   // the copy's cells too: no one's to undo
  for (const page of [ann, bo]) expect(page.project.history.canUndo).toBe(false);
  expect(room.project._ledger.strokesBy('host')).toEqual(hostsStrokes);
});

// A room hosted from a new drawing has only the base, which is the host's: an artist has nothing to draw on until they
// add a layer, and then their strokes go on it on every page.
test('a room hosted from a base-only drawing: an artist draws nothing until they add a layer, then on it everywhere', async () => {
  const room = await hosting({ withLayer: false });
  expect(room.project.layers.map((layer) => layer.id)).toEqual(['base']);
  const base = JSON.stringify([...room.project.baseRecords.pins]);
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.project.layers.map((layer) => layer.id), PATIENT).toEqual(['base']);
  setActivePinia(ann.pinia);
  expect(workspaceOf(ann).pickLayer('base')).toBe(false);
  ann.project.typeAt(2, 2, 'A', { fg: '#00ff00' });
  ann.project.commitEdit();
  toastMessage.value = null;
  expect(getTool('pencil').begin({ project: ann.project, workspace: workspaceOf(ann), view: 'output' }, { x: 3.5, y: 5 }, {})).toBe(false);
  expect(toastMessage.value).toBe('Add a drawing layer before drawing.');   // a stroke says why, as typing does
  expect(quiet(ann)).toBe(true);   // nothing went out
  expect(JSON.stringify([...room.project.baseRecords.pins])).toBe(base);
  expect(ann.project.addLayer('cells', 'base')).toBe(null);   // asked of the host
  await expect.poll(() => ann.project.layers.map((layer) => layer.id), PATIENT).toEqual(['base', 'edit']);
  expect(workspaceOf(ann).pickedLayer).toBe('edit');
  expect(ann.project.editId).toBe('edit');
  ann.project.typeAt(2, 2, 'A', { fg: '#00ff00' });
  ann.project.commitEdit();
  await expect.poll(() => room.project.cellsOf('edit')?.get('2,2')?.char, PATIENT).toBe('A');
  await allMatch(room, ann);
});

test('a copy of a layer has an artist\'s cells numbered on it a moment before, not yet written', async () => {
  const room = await hosting();
  const layer = room.project.addLayer('cells', 'edit');
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.project.layerById(layer)?.kind, PATIENT).toBe('cells');
  setActivePinia(room.pinia);
  expect(room.project.takeFromArtist('ann', { t: 'change', stroke: 'a1', cells: [[`${layer}:2,2`, { char: 'A' }]], runs: [] })).toBeTruthy();
  room.project.takeLayerOp('ann', { t: 'layer-op', op: { kind: 'duplicate', id: layer } });   // in the same moment
  const copy = room.project.layers.at(-1).id;
  expect(copy).not.toBe(layer);
  for (const page of [room, ann]) await expect.poll(() => page.project.cellsOf(copy)?.get('2,2')?.char, PATIENT).toBe('A');
  await allMatch(room, ann);
});

test('an empty layer an artist deletes goes from every page, and no one can undo it', async () => {
  const room = await hosting();
  const empty = room.project.addLayer('vector', 'edit'), kept = room.project.addLayer('cells', empty);
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.project.layerById(kept)?.kind, PATIENT).toBe('cells');
  const hostsLast = room.project.history.last;
  expect(ann.project.deleteLayer(empty)).toBe(false);   // asked of the host
  await expect.poll(() => room.project.layerById(empty), PATIENT).toBeUndefined();
  await expect.poll(() => ann.project.layerById(empty), PATIENT).toBeUndefined();
  expect(stackOf(ann.project)).toEqual(stackOf(room.project));
  expect(room.project.history.last).toBe(hostsLast);
  await allMatch(room, ann);
});

// Review Focus 1: a stroke on its way to the host when the layer it's on goes. The host leaves out what it has on that
// layer and numbers the rest, so it isn't refused and no one is sent the project; the ledger and Pending drop the layer's
// share (dropLayer), so every check still matches.
test('an artist draws on a layer while another artist deletes it', async () => {
  const warns = vi.spyOn(console, 'warn'), errors = vi.spyOn(console, 'error');
  const room = await hosting();
  const layer = room.project.addLayer('cells', 'edit');
  room.project.useLayer(layer);   // something on it already, the host's
  room.project.typeAt(5, 5, 'H', { fg: '#00ff00' });
  dab(room.project, 8, 8);
  room.project.commitEdit();
  room.project.useLayer('edit');
  const ann = await artist(room, 'ann'), bo = await artist(room, 'bo');
  await expect.poll(() => bo.project.cellsOf(layer).get('5,5')?.char, PATIENT).toBe('H');
  const post = ann.watch.post.bind(ann.watch), held = [];
  const posting = vi.spyOn(ann.watch, 'post').mockImplementation((msg) => (msg.t === 'change' ? held.push(msg) : post(msg)));
  setActivePinia(ann.pinia);
  workspaceOf(ann).pickLayer(layer);
  ann.project.typeAt(2, 2, 'A', { fg: '#00ff00' });
  ann.project.commitEdit();
  dab(ann.project, 3, 3, '#0000ff');
  await expect.poll(() => held.length, PATIENT).toBeGreaterThan(0);
  workspaceOf(ann).pickLayer('edit');
  await expect.poll(() => bo.drawing.cursors.ann?.layer, PATIENT).toBe('edit');
  setActivePinia(bo.pinia);
  expect(bo.project.deleteLayer(layer)).toBe(false);   // asked of the host
  for (const page of [room, ann, bo]) await expect.poll(() => page.project.layerById(layer), PATIENT).toBeUndefined();
  const projects = vi.spyOn(room.host, 'sendProject');
  posting.mockRestore();
  for (const msg of held) ann.watch.post(msg);   // and now Ann's stroke reaches the host
  await allMatch(room, ann, bo);
  setActivePinia(ann.pinia);
  ann.project.typeAt(6, 6, 'N', { fg: '#00ff00' });
  ann.project.commitEdit();
  await expect.poll(() => room.project.cellsOf('edit').get('6,6')?.char, PATIENT).toBe('N');
  await allMatch(room, ann, bo);
  expect(projects).not.toHaveBeenCalled();
  for (const page of [room, ann, bo]) expect(page.project.layerById(layer)).toBeUndefined();
  expect(warns).not.toHaveBeenCalled();
  expect(errors).not.toHaveBeenCalled();
});

// A stroke still open on a layer when it's deleted: the stroke goes in before the layer does, so nothing of it is left
// claiming the gone layer's cells. A layer added after takes the deleted one's id again, and what the host types on it,
// where the stroke was too, shows on every page, the stroke's artist's included.
async function deletedUnderStroke(del) {
  const room = await hosting();
  const layer = room.project.addLayer('cells', 'edit');
  room.project.useLayer(layer);
  room.project.typeAt(5, 5, 'H', { fg: '#00ff00' });
  room.project.commitEdit();
  room.project.useLayer('edit');
  const ann = await artist(room, 'ann'), bo = await artist(room, 'bo');
  await expect.poll(() => bo.project.cellsOf(layer).get('5,5')?.char, PATIENT).toBe('H');
  setActivePinia(ann.pinia);
  workspaceOf(ann).pickLayer(layer);
  ann.project.typeAt(2, 2, 'A', { fg: '#00ff00' });   // left open
  await expect.poll(() => room.project.cellsOf(layer).get('2,2')?.char, PATIENT).toBe('A');
  expect(ann.project._stroke).toBeTruthy();
  const posts = vi.spyOn(ann.watch, 'post');
  await del(room, ann);
  for (const page of [room, ann, bo]) await expect.poll(() => page.project.layerById(layer), PATIENT).toBeUndefined();
  await allMatch(room, ann, bo);
  // Nothing of the artist's still holds a claim or a waiting change on the gone layer, so reusing its id can't bring them back.
  const { pending } = ann.project._sharing, held = [];
  expect(pending.waiting.flatMap(({ cells, runs }) => [...cells.filter(([key, value]) => onLayer(key, layer, [value])), ...runs.filter(([, , , , on = 'edit']) => on === layer)])).toEqual([]);
  const write = pending.write;
  pending.write = (position) => held.push(position);   // lift writes every position still claimed
  pending.lift();
  pending.write = write;
  expect(held.filter((position) => (Array.isArray(position) ? position[2] === layer : onLayer(position, layer, [])))).toEqual([]);
  await wait(250);   // a slice or two more
  setActivePinia(room.pinia);
  const added = room.project.addLayer('cells', 'edit');
  expect(added).toBe(layer);   // the deleted layer's id, again
  for (const page of [ann, bo]) await expect.poll(() => page.project.cellsOf(added), PATIENT).toBeTruthy();
  room.project.useLayer(added);
  room.project.typeAt(2, 2, 'Y', { fg: '#00ff00' });
  room.project.typeAt(5, 5, 'Z', { fg: '#00ff00' });
  room.project.typeAt(9, 9, 'Q', { fg: '#00ff00' });
  room.project.commitEdit();
  for (const page of [ann, bo]) await expect.poll(() => page.project.cellsOf(added)?.get('9,9')?.char, PATIENT).toBe('Q');
  await wait(250);
  const erased = posts.mock.calls.flatMap(([msg]) => (msg.t === 'change' ? msg.cells : [])).filter(([key, entry]) => key.startsWith(`${layer}:`) && entry === null);
  expect(erased).toEqual([]);   // the open stroke never sent its layer's cells' deletion, before the layer came back or after
  posts.mockRestore();
  await allMatch(room, ann, bo);
  for (const page of [room, ann, bo]) expect([...page.project.cellsOf(added)].map(([key, entry]) => `${key}${entry.char}`).sort()).toEqual(['2,2Y', '5,5Z', '9,9Q']);
}

test('an artist deletes the layer their open stroke is on, and a layer added after takes its id and shows the same on every page', () => deletedUnderStroke(async (room, ann) => {
  expect(ann.project.deleteLayer(ann.project.editId)).toBe(false);   // asked of the host
}));

test('the host deletes a layer an artist\'s open stroke is on before hearing their pick, and a layer added after takes its id and shows the same on every page', () => deletedUnderStroke(async (room, ann) => {
  const layer = ann.project.editId;
  setActivePinia(room.pinia);
  room.project._picks = {};   // ann's pick not heard yet
  expect(room.project.deleteLayer(layer)).toBe(true);
  setActivePinia(ann.pinia);
}));

// The host merges a vector layer down in a room: its shapes pressed into the cells layer under it, or into the base, and the
// vector layer gone from every page, with its shapes.
for (const into of ['a cells layer above the bottom', 'the bottom']) {
  test(`the host merges a vector layer down into ${into}, and the layer and its shapes are gone and its cells are where they go on every page`, async () => {
    const { rectShape } = await import('@/document/shapes.js');
    const room = await hosting();
    const cells = into === 'the bottom' ? 'base' : room.project.addLayer('cells', 'edit');
    const vector = room.project.addLayer('vector', cells);
    const ann = await artist(room, 'ann'), bo = await artist(room, 'bo');
    setActivePinia(room.pinia);
    useWorkspaceStore(room.pinia).pickLayer(vector);
    room.project.addShape(rectShape(2, 4, 12, 10, { fill: '#ff0000' }));
    room.project.commitEdit();
    await sameShapes(room, ann, bo);
    for (const page of [ann, bo]) expect(page.project.layerById(vector)?.kind).toBe('vector');
    const stack = room.project.layers.map(({ id }) => id).filter((id) => id !== vector);
    expect(room.project.mergeDown(vector)).toBe(true);
    for (const page of [room, ann, bo]) {
      await expect.poll(() => page.project.layerById(vector), PATIENT).toBeUndefined();
      await expect.poll(() => page.project.shapes.size, PATIENT).toBe(0);
      expect(page.project.layers.map(({ id }) => id)).toEqual(stack);
    }
    await sameShapes(room, ann, bo);
    // Inside the rectangle: the layer's paint (where it converts as the shape did), or the base's pixels.
    const at = (page) => (cells === 'base' ? page.project.baseLayer : page.project.paintOf(cells))?.pixelAt(6, 7);
    expect(at(room)).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    for (const page of [ann, bo]) await expect.poll(() => at(page), PATIENT).toEqual(at(room));
  });
}

// A room's first shape makes its vector layer on each page by itself, with no stack sent: after the room deletes it, the
// next first shape has to make the same id everywhere, or a page with another id hides the shape and every check matches.
test('the room deletes its only vector layer, then the host and an artist each draw a shape: every page has the same stack and shows both', async () => {
  const { rectShape } = await import('@/document/shapes.js');
  const room = await hosting();
  const ann = await artist(room, 'ann'), bo = await artist(room, 'bo');
  room.project.addShape(rectShape(2, 2, 12, 9, { fill: '#0000ff' }));
  for (const page of [ann, bo]) await expect.poll(() => page.project.layerById('vector')?.kind, PATIENT).toBe('vector');
  expect(room.project.deleteLayer('vector')).toBe(true);
  for (const page of [room, ann, bo]) await expect.poll(() => page.project.hasVectorLayer, PATIENT).toBe(false);
  const red = room.project.addShape(rectShape(2, 2, 12, 9, { fill: '#ff0000' }));
  await expect.poll(() => ann.project.shapes.has(red), PATIENT).toBe(true);
  setActivePinia(ann.pinia);
  const green = ann.project.addShape(rectShape(20, 20, 30, 30, { fill: '#00ff00' }));
  setActivePinia(room.pinia);
  for (const page of [room, bo]) await expect.poll(() => page.project.shapes.has(green), PATIENT).toBe(true);
  await sameShapes(room, ann, bo);
  const stack = (page) => page.project.layers.map((layer) => `${layer.id}:${layer.kind}`).join(' ');
  expect(stack(room)).toContain('vector:vector');
  for (const page of [ann, bo]) expect(stack(page)).toBe(stack(room));
  for (const page of [room, ann, bo]) {
    await expect.poll(() => page.project.rawColorAt(6, 5), PATIENT).toBe('#ff0000');
    await expect.poll(() => page.project.rawColorAt(25, 25), PATIENT).toBe('#00ff00');
  }
});

test('an artist paints on L3 while the host merges it down into L2: the stroke is dropped quietly and every page matches', async () => {
  const warns = vi.spyOn(console, 'warn'), errors = vi.spyOn(console, 'error');
  const room = await hosting();
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  const l2 = room.project.addLayer('cells', 'edit'), l3 = room.project.addLayer('cells', l2);
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.project.layerById(l3)?.kind, PATIENT).toBe('cells');
  const post = ann.watch.post.bind(ann.watch), held = [];
  const posting = vi.spyOn(ann.watch, 'post').mockImplementation((msg) => (msg.t === 'change' ? held.push(msg) : post(msg)));
  setActivePinia(ann.pinia);
  ann.project.useLayer(l3);
  ann.project.typeAt(2, 2, 'A', { fg: '#00ff00' });
  ann.project.commitEdit();
  dab(ann.project, 3, 3, '#0000ff');
  await expect.poll(() => held.length, PATIENT).toBeGreaterThan(0);   // not numbered yet
  setActivePinia(room.pinia);
  expect(room.project.mergeDown(l3)).not.toBe(false);
  await expect.poll(() => ann.project.layerById(l3), PATIENT).toBeUndefined();
  posting.mockRestore();
  for (const msg of held) ann.watch.post(msg);   // and now Ann's stroke reaches the host
  setActivePinia(ann.pinia);
  ann.project.useLayer(l2);
  ann.project.typeAt(6, 6, 'N', { fg: '#00ff00' });
  ann.project.commitEdit();
  await expect.poll(() => room.project.cellsOf(l2).get('6,6')?.char, PATIENT).toBe('N');
  await allMatch(room, ann);
  for (const page of [room, ann]) expect(page.project.layerById(l3)).toBeUndefined();
  expect(warns).not.toHaveBeenCalled();
  expect(errors).not.toHaveBeenCalled();
});

test('deleting a layer someone else has picked is refused, on their page and at the host', async () => {
  const room = await hosting();
  const layer = room.project.addLayer('cells', 'edit');
  const ann = await artist(room, 'ann'), bo = await artist(room, 'bo');
  await expect.poll(() => bo.project.layerById(layer)?.kind, PATIENT).toBe('cells');
  setActivePinia(ann.pinia);
  workspaceOf(ann).pickLayer(layer);
  await expect.poll(() => bo.drawing.cursors.ann?.layer, PATIENT).toBe(layer);
  expect(bo.drawing.layersPicked.get('ann')).toBe(layer);
  setActivePinia(bo.pinia);
  toastMessage.value = null;
  const asks = vi.spyOn(bo.watch, 'post');
  expect(bo.project.deleteLayer(layer)).toBe(false);
  expect(toastMessage.value).toBe('ann is working on this layer.');
  expect(asks.mock.calls.some(([msg]) => msg.t === 'layer-op')).toBe(false);
  asks.mockRestore();

  toastMessage.value = null;
  const n = room.project._ledger.n;
  bo.watch.post({ t: 'layer-op', op: { kind: 'delete', id: layer } });   // forged: Bo's page wouldn't ask
  await wait(100);
  for (const page of [room, ann, bo]) expect(page.project.layerById(layer)?.kind).toBe('cells');
  expect(room.project._ledger.n).toBe(n);   // no layers message
  expect(toastMessage.value).toBe(null);   // the host isn't told: it wasn't the host's own
  await allMatch(room, ann, bo);
});

test('the host\'s pick is known from the start, so a layer the host has picked can\'t be deleted before the host moves', async () => {
  let layer;
  const room = await hosting({ name: 'Hana', before: (project) => { useWorkspaceStore().pickLayer(layer = project.addLayer('cells', 'edit')); } });   // picked before the room
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.drawing.cursors.host?.layer, PATIENT).toBe(layer);
  setActivePinia(ann.pinia);
  const asks = vi.spyOn(ann.watch, 'post');
  expect(ann.project.deleteLayer(layer)).toBe(false);
  expect(asks.mock.calls.some(([msg]) => msg.t === 'layer-op')).toBe(false);
  expect(ann.project.layerById(layer)?.kind).toBe('cells');
});

test('a layer whose own character settings were undone back to none still goes in a stack every artist reads', async () => {
  const room = await hosting();
  const id = room.project.addLayer('cells', 'edit');
  room.project.layers = room.project.layers.map((layer) => (layer.id === id ? Object.freeze({ ...layer, chars: null }) : layer)); // as commitLayerChars' undo leaves a layer that had none
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.project.layerById(id)?.kind, PATIENT).toBe('cells');
  const added = room.project.addLayer('cells', id);
  await expect.poll(() => ann.project.layerById(added)?.kind, PATIENT).toBe('cells');
  expect(stackOf(ann.project)).toEqual(stackOf(room.project));
  await allMatch(room, ann);
});

test('an artist\'s change to another layer leaves the host inside its art layer, and its open stroke open', async () => {
  const room = await hosting();
  room.project.addLayer('cells', 'edit');
  const ann = await artist(room, 'ann');
  const key = await withArtLayer(room, ann);
  await expect.poll(() => ann.project.layerById('L1')?.kind, PATIENT).toBe('cells');
  expect(room.project.enterArt(key)).toBe(true);
  ann.project.duplicateLayer('L1');
  await expect.poll(() => room.project.layers.length, PATIENT).toBe(5);
  // Ann hears of her copy a message after the host has it, and a layer she hasn't got isn't hers to delete (nothing's
  // asked, and the host's stack stays at five): she has the stack before each next change.
  await expect.poll(() => stackOf(ann.project), PATIENT).toEqual(stackOf(room.project));
  ann.project.deleteLayer(room.project.layers.at(-1).id);
  await expect.poll(() => room.project.layers.length, PATIENT).toBe(4);
  expect(room.project.artInside).toBe(key);
  room.project.leaveArt();
  room.project.typeAt(1, 1, 'H', { fg: '#00ff00' });
  const stroke = room.project._stroke;
  expect(stroke).toBeTruthy();
  ann.project.addLayer('cells', 'L1');
  await expect.poll(() => room.project.layers.length, PATIENT).toBe(5);
  await expect.poll(() => stackOf(ann.project), PATIENT).toEqual(stackOf(room.project)); // the top of a stack of four isn't a place to move to
  ann.project.moveLayer('L1', 4);
  await expect.poll(() => room.project.layers.at(-1).id, PATIENT).toBe('L1');
  expect(room.project._stroke).toBe(stroke);
  room.project.commitEdit();
  await allMatch(room, ann);
  expect(stackOf(ann.project)).toEqual(stackOf(room.project));
  expect(ann.project.cellsOf('edit').get('1,1')?.char).toBe('H');
});

test('renaming or reordering leaves my hidden layer hidden and my pick where it was', async () => {
  const room = await hosting();
  room.project.addLayer('cells', 'edit');
  room.project.addLayer('cells', 'edit');   // L2, under L1
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.project.layerById('L2')?.kind, PATIENT).toBe('cells');
  ann.project.setLayerHidden('L2', true);
  workspaceOf(ann).pickLayer('edit');
  const edits = ann.project.editVersion;
  room.project.renameLayer('L2', 'Logo');
  room.project.moveLayer('L2', 3);
  await expect.poll(() => ann.project.layers.map((layer) => layer.id).join(), PATIENT).toBe('base,edit,L1,L2');
  expect(ann.project.layerById('L2')).toMatchObject({ name: 'Logo', hidden: true });
  expect(room.project.layerById('L2').hidden).toBe(false);
  expect(workspaceOf(ann).pickedLayer).toBe('edit');
  expect(ann.project.editId).toBe('edit');
  expect(ann.project.editVersion).toBe(edits);
  await allMatch(room, ann);
});

test('someone joining while the stack changes gets the same stack', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const pack = room.host.project;
  room.host.project = () => {
    const made = pack();
    return { ...made, chunks: gate.then(() => made.chunks) };
  };
  const bo = await join(room, 'bo');
  room.drawing.invite('bo');
  await expect.poll(() => bo.drawing.invitation, PATIENT).toBe(true);
  bo.drawing.accept();
  await expect.poll(() => room.host.open().find((w) => w.peer === 'bo').projecting, PATIENT).toBe(true);
  const added = room.project.addLayer('cells', 'edit');
  room.project.renameLayer(added, 'Late');
  room.project.useLayer(added);
  room.project.typeAt(2, 2, 'Z', { fg: '#00ff00' });   // on the layer the message before it adds
  room.project.commitEdit();
  release();
  await expect.poll(() => bo.drawing.mayDraw, PATIENT).toBe(true);
  await expect.poll(() => bo.project.cellsOf(added).get('2,2')?.char, PATIENT).toBe('Z');
  expect(stackOf(bo.project)).toEqual(stackOf(room.project));
  await allMatch(room, ann, bo);
});

test('a hello the tail reaches brings the stack in it, and what\'s drawn on a layer it adds', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const w = room.host.open().find((other) => other.peer === 'ann');
  const has = room.project._ledger.n, epoch = room.project._ledger.epoch;
  w.drawing = false;   // the channel to it went quiet: the changes below don't reach it
  const added = room.project.addLayer('cells', 'edit');
  room.project.useLayer(added);
  room.project.typeAt(1, 1, 'H', { fg: '#00ff00' });
  room.project.commitEdit();
  await wait(30);
  expect(ann.project.layerById(added)).toBeUndefined();
  const projects = vi.spyOn(room.host, 'sendProject');
  ann.watch.post({ t: 'artist-hello', has, epoch });
  await expect.poll(() => ann.project.cellsOf(added).get('1,1')?.char, PATIENT).toBe('H');
  expect(projects).not.toHaveBeenCalled();
  expect(stackOf(ann.project)).toEqual(stackOf(room.project));
  await allMatch(room, ann);
});

test('an artist\'s layer-op waits while the host holds what artists send, and is done on release', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  room.host.hold();
  ann.project.addLayer('vector', 'edit');
  await wait(50);
  expect(room.project.layers.length).toBe(2);
  room.host.release();
  await expect.poll(() => room.project.layers.map((layer) => layer.kind).join(), PATIENT).toBe('cells,cells,vector');
  await expect.poll(() => stackOf(ann.project), PATIENT).toEqual(stackOf(room.project));
  setActivePinia(ann.pinia);
  expect(workspaceOf(ann).pickedLayer).toBe(room.project.layers[2].id);   // a vector layer of mine, picked: VECTOR
  expect(workspaceOf(ann).editorTab).toBe('vector');
});

test('a change from an artist shows on the host\'s cells, so what watchers are sent follows', async () => {
  const room = await hosting();
  room.project.render();
  await settle(room.project);
  const ann = await artist(room, 'ann');
  ann.project.editCell(2, 2, { char: 'Q' });
  ann.project.commitEdit();
  await expect.poll(() => room.project.cells[2 * 40 + 2].char, PATIENT).toBe('Q');
});

test('undo by an artist comes back as a numbered change everyone applies', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  dab(bob.project, 9, 9);
  bob.project.commitEdit();
  await allMatch(room, ann, bob);
  expect(char(bob.project, 1, 1)).toBe('A');

  ann.project.undo();
  expect(char(ann.project, 1, 1)).toBe('A');   // not ahead of the host
  await expect.poll(() => char(bob.project, 1, 1), PATIENT).toBe(undefined);
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe(undefined);
  expect(painted(room.project, 9, 9)).toEqual(painted(bob.project, 9, 9));
  await allMatch(room, ann, bob);

  ann.project.redo();
  await expect.poll(() => char(bob.project, 1, 1), PATIENT).toBe('A');
  await allMatch(room, ann, bob);
});

// A stroke along row 3 from one column to another, in cells and paint (a pixel per column, on row 30), and what each
// column shows: its character and its paint, r or b.
function stripe(project, from, to, char, color) {
  for (let col = from; col <= to; col++) project.editCell(col, 3, { char });
  project.paintStroke(Array.from({ length: to - from + 1 }, (_, i) => ({ x: from + i, y: 30, alpha: 1 })), color);
  project.commitEdit();
}
const stripeShows = (project, from, to) => Array.from({ length: to - from + 1 }, (_, i) => {
  const paint = painted(project, from + i, 30);
  return `${char(project, from + i, 3) ?? '-'}${paint ? (paint.r > paint.b ? 'r' : 'b') : '-'}`;
}).join(' ');
const shows = (...parts) => parts.flatMap(([value, count]) => Array(count).fill(value)).join(' ');

test('a host\'s redo puts their stroke back under an artist\'s later one, on every page', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  stripe(room.project, 2, 14, 'H', '#ff0000');
  await allMatch(room, ann);
  stripe(ann.project, 8, 14, 'A', '#0000ff');
  await allMatch(room, ann);

  room.project.undo();
  await allMatch(room, ann);
  expect(stripeShows(room.project, 2, 14)).toBe(shows(['--', 6], ['Ab', 7]));
  room.project.redo();
  await allMatch(room, ann);
  for (const { project } of [room, ann]) expect(stripeShows(project, 2, 14)).toBe(shows(['Hr', 6], ['Ab', 7]));

  ann.project.undo(); // the later one taken back afterward: the host's is what's beneath
  await expect.poll(() => char(room.project, 8, 3), PATIENT).toBe('H');
  await allMatch(room, ann);
  for (const { project } of [room, ann]) expect(stripeShows(project, 2, 14)).toBe(shows(['Hr', 13]));
});

test('an artist\'s redo puts their stroke back under the host\'s later one', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  stripe(ann.project, 2, 14, 'A', '#0000ff');
  await allMatch(room, ann);
  stripe(room.project, 8, 14, 'H', '#ff0000');
  await allMatch(room, ann);
  ann.project.undo();
  await expect.poll(() => char(room.project, 2, 3), PATIENT).toBe(undefined);
  await allMatch(room, ann);
  expect(stripeShows(ann.project, 2, 14)).toBe(shows(['--', 6], ['Hr', 7]));
  ann.project.redo();
  await expect.poll(() => char(room.project, 2, 3), PATIENT).toBe('A');
  await allMatch(room, ann);
  for (const { project } of [room, ann]) expect(stripeShows(project, 2, 14)).toBe(shows(['Ab', 6], ['Hr', 7]));
});

test('a redo with the later stroke undone too brings the whole stroke back, and the later one\'s redo goes over it', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  stripe(room.project, 2, 14, 'H', '#ff0000');
  await allMatch(room, ann);
  stripe(ann.project, 8, 14, 'A', '#0000ff');
  await allMatch(room, ann);
  room.project.undo();
  ann.project.undo();
  await expect.poll(() => char(room.project, 8, 3), PATIENT).toBe(undefined);
  room.project.redo();
  await allMatch(room, ann);
  expect(stripeShows(ann.project, 2, 14)).toBe(shows(['Hr', 13]));
  ann.project.redo();
  await expect.poll(() => char(room.project, 8, 3), PATIENT).toBe('A');
  await allMatch(room, ann);
  for (const { project } of [room, ann]) expect(stripeShows(project, 2, 14)).toBe(shows(['Hr', 6], ['Ab', 7]));
});

test('an artist\'s undo on a stroke with the host mid-stroke leaves the host\'s screen as its ledger has it', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  room.project.editCell(1, 1, { char: 'H' });
  dab(room.project, 4, 4);
  ann.project.undo();
  await expect.poll(() => room.project._ledger.n > 1, PATIENT).toBe(true);
  await wait(30);
  room.project.commitEdit();
  await allMatch(room, ann);
  expect(char(ann.project, 1, 1)).toBe('H');
});

test('a joining artist gets the project, then the changes made during its transfer, none twice', async () => {
  const room = await hosting();
  room.project.editCell(0, 0, { char: 'B' });
  room.project.commitEdit();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const pack = room.host.project;
  room.host.project = () => {
    const made = pack();
    return { ...made, chunks: gate.then(() => made.chunks) };
  };

  const ann = await join(room, 'ann');
  const applied = vi.spyOn(ann.project, 'hearDrawing');
  room.drawing.invite('ann');
  await expect.poll(() => ann.drawing.invitation, PATIENT).toBe(true);
  ann.drawing.accept();
  await expect.poll(() => room.host.open().find((w) => w.peer === 'ann').projecting, PATIENT).toBe(true);
  const projectN = room.project._ledger.n;

  room.project.editCell(1, 0, { char: 'D' });
  room.project.commitEdit();
  room.project.editCell(2, 0, { char: 'E' });
  room.project.commitEdit();
  const lastN = room.project._ledger.n;
  expect(lastN).toBeGreaterThan(projectN);
  await wait(30);
  expect(ann.drawing.mayDraw).toBe(false);
  expect(char(ann.project, 1, 0)).toBe(undefined);

  release();
  await expect.poll(() => char(ann.project, 2, 0), PATIENT).toBe('E');
  expect(char(ann.project, 0, 0)).toBe('B');
  expect(char(ann.project, 1, 0)).toBe('D');
  expect(ann.project._sharing.pending.n).toBe(lastN);
  const numbers = applied.mock.calls.filter(([m]) => m.t === 'numbered').map(([m]) => m.n); // not a check's n
  expect(new Set(numbers).size).toBe(numbers.length);
  expect(numbers.every((n) => n > projectN)).toBe(true);
  await allMatch(room, ann);
});

test('numbered changes sent inside a project\'s chunks wait for it, and any it already has are skipped', async () => {
  const room = await hosting();
  const person = await join(room, 'ann');
  const applied = vi.spyOn(person.project, 'hearDrawing');
  const open = vi.spyOn(person.project, 'takeProject');
  const { chunks } = room.project.projectNow();
  const packed = await chunks;
  const channel = room.host.open().find((w) => w.peer === 'ann').channel;
  const change = (n, char) => JSON.stringify({ t: 'numbered', n, by: 'host', stroke: `s${n}`, cells: [[`${n},0`, { char }]], runs: [] });
  person.drawing.accept();
  person.drawing.artists = ['ann'];
  channel.send(JSON.stringify({ t: 'project-start', n: 5, epoch: 'e', bytes: 1, chunks: packed.length, took: 0 }));
  channel.send(change(4, 'x'));
  channel.send(change(5, 'y'));
  channel.send(change(6, 'z'));
  for (const chunk of packed) channel.send(chunk);
  channel.send(change(3, 'w'));
  channel.send(change(7, 'v'));
  await expect.poll(() => char(person.project, 7, 0), PATIENT).toBe('v');
  expect(open).toHaveBeenCalledOnce();
  expect(applied.mock.calls.filter(([m]) => m.t === 'numbered').map(([m]) => m.n)).toEqual([6, 7]); // not a check's n
  expect(char(person.project, 6, 0)).toBe('z');
  expect(char(person.project, 4, 0)).toBe(undefined);
  expect(char(person.project, 3, 0)).toBe(undefined);
});

test('a project reaching someone who didn\'t accept opens nothing', async () => {
  const room = await hosting();
  const person = await join(room, 'ann');
  const own = await createOwnDocument(person);
  room.project.startSharing({ send: () => {}, role: 'host', me: 'host' });
  room.host.setArtists(['ann']);   // the host just says so
  const w = room.host.open().find((other) => other.peer === 'ann');
  w.drawing = true;
  await room.host.sendProject(w);
  await wait(100);
  expect(person.project.documentId).toBe(own);
  expect(person.drawing.mayDraw).toBe(false);
});

test('a project that comes again keeps a stroke of mine that isn\'t numbered yet, and its document', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const id = ann.project.documentId;
  room.project.editCell(5, 5, { char: 'H' });
  room.project.commitEdit();
  await expect.poll(() => char(ann.project, 5, 5), PATIENT).toBe('H');

  const w = room.host.open().find((other) => other.peer === 'ann');
  const sharing = ann.project._sharing, send = sharing.send, held = [];
  sharing.send = (msg) => held.push(msg);   // on its way: the host hasn't got to it yet
  ann.project.editCell(6, 6, { char: 'A' });
  ann.project.commitEdit();
  expect(sharing.pending.size).toBe(1);
  await room.host.sendProject(w);
  await expect.poll(() => char(ann.project, 5, 5) === 'H' && ann.project.documentId === id && ann.project._sharing.pending.n === room.project._ledger.n, PATIENT).toBe(true);
  expect(char(ann.project, 6, 6)).toBe('A');
  expect(ann.project._sharing.pending.sum).toBe(room.project.editLayerSum());   // seeded before reapply
  expect(ann.drawing.mayDraw).toBe(true);
  sharing.send = send;
  for (const msg of held) send(msg);
  await allMatch(room, ann);
  expect(char(room.project, 6, 6)).toBe('A');
});

test('a project from a host is a stranger\'s: what doesn\'t fit opens nothing, and only a document\'s settings are taken', async () => {
  const room = await hosting();
  const person = await join(room, 'ann');
  const own = await createOwnDocument(person);
  const parts = await room.project.projectParts();
  const whole = { settings: { ...parts.settings }, imageBuffer: room.project.imageBuffer, paintBuffer: null, baseBuffer: null, editCells: new Map(), baseRecords: parts.baseRecords, erasedCells: [], migrated: false };
  const take = (over) => person.project.takeProject({ ...whole, ...over }, { n: 1, filename: 'x', send: () => {}, me: 'ann' });

  expect(await take({ editCells: new Map([['99999,0', { char: 'x' }]]) })).toBe(false);
  expect(await take({ editCells: new Map([['01,0', { char: 'x' }]]) })).toBe(false);
  expect(await take({ editCells: new Map([['1,0', { char: 'too many' }]]) })).toBe(false);
  expect(await take({ imageBuffer: new ArrayBuffer(4) })).toBe(false);
  expect(person.project.documentId).toBe(own);
  expect(person.project._sharing).toBe(null);

  expect(await take({ settings: { ...whole.settings, baseScale: -1 } })).toBe(false);   // a bad value refuses them all
  expect(person.project._sharing).toBe(null);

  const history = person.project.history;
  expect(await take({ settings: { ...whole.settings, _sharing: 'x', history: 'x', image: 'x', renderer: 'x' }, editCells: new Map([['299,4999', { char: 'p' }]]) })).toBe(true);
  expect(person.project.history).toBe(history);
  expect(typeof person.project.renderer).toBe('object');
  expect(person.project.baseScale).toBeGreaterThan(0);
  expect(person.project._sharing.role).toBe('artist');   // kept past the grid, for when it grows back
  expect(person.project.editCells.get('299,4999')).toEqual({ char: 'p' });
});

test('a project that comes again leaves me on the layer I had picked, and the topmost cells layer if it\'s gone', async () => {
  const room = await hosting();
  const above = room.project.addLayer('cells', 'edit');
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.project.layerById(above)?.kind, PATIENT).toBe('cells');
  setActivePinia(ann.pinia);
  const workspace = useWorkspaceStore();
  ann.project.useLayer('edit');
  workspace.pickLayer('edit');
  const w = room.host.open().find((other) => other.peer === 'ann');
  await room.host.sendProject(w);
  await expect.poll(() => ann.project._sharing.pending.n === room.project._ledger.n, PATIENT).toBe(true);
  expect(ann.project.editId).toBe('edit');
  expect(workspace.pickedLayer).toBe('edit');
  workspace.pickedLayer = 'gone';
  await room.host.sendProject(w);
  await expect.poll(() => ann.project.editId, PATIENT).toBe(above);
  expect(workspace.pickedLayer).toBe(above);
});

test('a project that comes again leaves an artist on VECTOR with the vector layer picked', async () => {
  const room = await hosting();
  const vector = room.project.addLayer('vector', 'edit');
  room.project.addLayer('vector', vector);   // a higher one, which VECTOR opens on when none was picked
  const person = await join(room, 'ann');
  await createOwnDocument(person);
  const { stack, settings, baseRecords } = await room.project.projectParts();
  const layerParts = new Map(stack.filter((layer) => layer.kind === 'cells' && layer.id !== 'base').map((layer) => [layer.id, { editCells: new Map(), paintBuffer: null }]));
  const parts = { settings: { ...settings }, imageBuffer: room.project.imageBuffer, paintBuffer: null, baseBuffer: null, editCells: new Map(), baseRecords, erasedCells: [], migrated: false, stack, layerParts };
  setActivePinia(person.pinia);
  const workspace = useWorkspaceStore();
  expect(await person.project.takeProject(parts, { n: 1, filename: 'x', send: () => {}, me: 'ann' })).toBe(true);
  workspace.editorTab = 'vector';
  workspace.pickedLayer = vector;
  setActivePinia(person.pinia);
  expect(await person.project.takeProject(parts, { n: 1, epoch: null, filename: 'x', send: () => {}, me: 'ann' })).toBe(true);
  expect(workspace.editorTab).toBe('vector');
  expect(workspace.pickedLayer).toBe(vector);
});

test('a stack-form project from a stranger with a layer\'s cells off any grid opens nothing', async () => {
  const room = await hosting();
  room.project.addLayer('cells', 'edit');
  const person = await join(room, 'ann');
  const own = await createOwnDocument(person);
  const { stack, settings, baseRecords } = await room.project.projectParts();
  const layerParts = new Map(stack.slice(1).map((layer) => [layer.id, { editCells: new Map(), paintBuffer: null }]));
  const parts = { settings: { ...settings }, imageBuffer: room.project.imageBuffer, paintBuffer: null, baseBuffer: null, editCells: new Map(), baseRecords, erasedCells: [], migrated: false, stack, layerParts };
  layerParts.get(stack[2].id).editCells = new Map([['99999,0', { char: 'x' }]]);
  expect(await person.project.takeProject(parts, { n: 1, filename: 'x', send: () => {}, me: 'ann' })).toBe(false);
  expect(person.project.documentId).toBe(own);
  expect(person.project._sharing).toBe(null);
});

test('every way of opening a document stays refused for an artist once the project\'s in', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const id = ann.project.documentId;
  await ann.project.openParts({ settings: {}, imageBuffer: room.project.imageBuffer, editCells: new Map(), baseRecords: room.project.baseRecords, erasedCells: [] }, { filename: 'x' });
  expect(ann.project.documentId).toBe(id);
  expect(ann.project._takingProject).toBeFalsy();
});

test('a host\'s slider move reaches the artist and rerenders, with no history entry there', async () => {
  const room = await hosting();
  await settle(room.project);
  const ann = await artist(room, 'ann');
  await settle(ann.project);
  const send = vi.spyOn(room.host, 'sendAll');
  room.project.setSlider('brightness', 140);
  await wait(30);
  expect(send.mock.calls.filter(([m]) => m.t === 'settings')).toHaveLength(0);   // its end goes as one change; cursor pings may have fired
  room.project.setSlider('brightness', 70);
  room.project.commitSliders();
  await expect.poll(() => ann.project.brightness, PATIENT).toBe(70);
  expect(send.mock.calls.filter(([m]) => m.t === 'settings').map(([m]) => m.values.brightness)).toEqual([70]);
  expect(ann.project.history.canUndo).toBe(false);
  expect(room.project.history.canUndo).toBe(true);
  await settle(room.project);
  await settle(ann.project);
  await expect.poll(() => cellsKey(ann.project), PATIENT).toEqual(cellsKey(room.project));
});

test('a color being picked is one change to the room: nothing goes while the picker is open, and the list goes once when it shuts, or when the editor goes away', async () => {
  const room = await hosting({ before: (project) => Object.assign(project, { quantize: 'palette', palette: '#ffffff #000000' }) });
  await settle(room.project);
  const ann = await artist(room, 'ann');
  await settle(ann.project);
  const send = vi.spyOn(room.host, 'sendAll');
  const lists = () => send.mock.calls.filter(([m]) => m.t === 'settings').map(([m]) => m.values.palette);
  room.project._colorPick = true;
  for (const hex of ['#110000', '#220000', '#330000']) {
    room.project.palette = `${hex} #000000`;
    await wait(10);
  }
  expect(lists()).toEqual([]);
  room.project._colorPick = false;
  await expect.poll(() => ann.project.palette, PATIENT).toBe('#330000 #000000');
  expect(lists()).toEqual(['#330000 #000000']);

  // The editor goes while the system picker is open: the pick is over, and what it got to goes.
  const element = document.createElement('div');
  document.body.append(element);
  const workspace = useWorkspaceStore(room.pinia);
  workspace.openColors('fg', 'palettes'); // the layer on Palettes, where This drawing is the Custom color list's editor
  const app = createApp({ render: () => (workspace.colorBox ? h(ColorLayer) : null) }).use(room.pinia).use(i18n);
  app.mount(element);
  toStop.push(() => { if (element.isConnected) { app.unmount(); element.remove(); } });
  await nextTick();
  const chip = element.querySelector('.color-layer input.chip');
  chip.value = '#440000';
  chip.dispatchEvent(new Event('input', { bubbles: true }));
  expect(room.project._colorPick).toBe(true);
  await wait(10);
  expect(lists()).toHaveLength(1);
  app.unmount();
  element.remove();
  expect(room.project._colorPick).toBe(false);
  await expect.poll(() => ann.project.palette, PATIENT).toBe('#440000 #000000');
  expect(lists()).toEqual(['#330000 #000000', '#440000 #000000']);
});

test('the settings number joins the same sequence, so the next change follows it', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const before = room.project._ledger.n;
  room.project.setSlider('brightness', 70);
  room.project.commitSliders();
  await expect.poll(() => ann.project.brightness, PATIENT).toBe(70);
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe('H');
  expect(room.project._ledger.n).toBe(before + 2);
  expect(ann.project._sharing.pending.n).toBe(before + 2);
  expect(room.project._ledger.tail.items.at(-2).t).toBe('settings');
});

test('a base message from the host writes the artist\'s base', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const k = room.project.baseLayer.scale; // grid pixels 1 and 2 of row 1, every row of them
  const runs = Array.from({ length: k }, (_, i) => [k, k + i, 2 * k, RED]);
  room.host.sendAll({ t: 'base', n: room.project._ledger.note(), runs, records: { pins: [['3,3', 'P']] } });
  await expect.poll(() => ann.project.baseRecords.pins.get('3,3'), PATIENT).toBe('P');
  expect(ann.project.baseLayer.pixelAt(2, 1)).toMatchObject({ r: 255, g: 0, b: 0 });
  room.host.sendAll({ t: 'base', n: room.project._ledger.note(), runs: [[1, 1, 1, 99, BLUE]], records: {} });
  await wait(50);
  expect(ann.project.baseRecords.pins.get('3,3')).toBe('P');   // refused as a whole
});

test('the first accepted invitation keeps the host\'s strokes undoable, and drops a merge and what came before it', async () => {
  const room = await hosting();
  const { project } = room;
  project.editCell(1, 1, { char: 'a' });
  project.commitEdit();
  project.mergeDown('edit', project.gridRect()); // the whole grid: the layer stays, to draw on (no room yet to keep it)
  expect(project.canUndo).toBe(true);
  const merged = char(project, 2, 2);
  project.editCell(2, 2, { char: 'b' });
  project.commitEdit();
  dab(project, 7, 7);
  project.commitEdit();

  await artist(room, 'ann');
  project.undo();
  expect(painted(project, 7, 7)).toBe(null);
  project.undo();
  expect(char(project, 2, 2)).toBe(merged);
  expect(project.canUndo).toBe(false);
  project.redo();
  expect(char(project, 2, 2)).toBe('b');
});

test('later acceptances leave a host\'s undo alone', async () => {
  const room = await hosting();
  await artist(room, 'ann');
  room.project.editCell(2, 2, { char: 'b' });
  room.project.commitEdit();
  await artist(room, 'bob');
  room.project.undo();
  expect(char(room.project, 2, 2)).toBe(undefined);
});

test('when the list empties, the host\'s undo carries on, and takes back only the host\'s strokes', async () => {
  const room = await hosting();
  const { project } = room;
  const ann = await artist(room, 'ann');
  project.editCell(1, 1, { char: 'H' });
  project.commitEdit();
  ann.project.editCell(2, 2, { char: 'A' });
  ann.project.commitEdit();
  await expect.poll(() => char(project, 2, 2), PATIENT).toBe('A');
  await allMatch(room, ann);

  room.drawing.backToWatching('ann');
  expect(room.drawing.artists).toEqual([]);
  expect(project._sharing).toBe(null);
  await expect.poll(() => ann.drawing.mayDraw, PATIENT).toBe(false);
  expect(ann.project._sharing).toBe(null);
  expect(ann.project.canUndo).toBe(false);
  expect(char(ann.project, 2, 2)).toBe('A');   // the art stays open

  project.undo();
  expect(char(project, 1, 1)).toBe(undefined);
  expect(char(project, 2, 2)).toBe('A');
  expect(project.canUndo).toBe(false);
  project.redo();
  expect(char(project, 1, 1)).toBe('H');
});

test('invited again after going back to watching, an artist gets the art as it is now', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  room.drawing.backToWatching('ann');
  await expect.poll(() => ann.drawing.mayDraw, PATIENT).toBe(false);
  room.project.editCell(3, 3, { char: 'N' });
  room.project.commitEdit();
  room.drawing.invite('ann');
  await expect.poll(() => ann.drawing.invitation, PATIENT).toBe(true);
  ann.drawing.accept();
  await expect.poll(() => ann.drawing.mayDraw, PATIENT).toBe(true);
  expect(char(ann.project, 3, 3)).toBe('N');
  ann.project.editCell(4, 4, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann);
});

test.each([
  ['a cell off the grid', { t: 'change', stroke: 's', cells: [['40,0', { char: 'x' }]], runs: [] }],
  ['a key the editor would never make', { t: 'change', stroke: 's', cells: [['01,0', { char: 'x' }]], runs: [] }],
  ['a character a cell can\'t hold', { t: 'change', stroke: 's', cells: [['1,0', { char: 'too many' }]], runs: [] }],
  ['a color that isn\'t one', { t: 'change', stroke: 's', cells: [['1,0', { fg: 'red' }]], runs: [] }],
  ['a run off the layer', { t: 'change', stroke: 's', cells: [], runs: [[0, 99999, 1, RED]] }],
  ['a run that isn\'t one', { t: 'change', stroke: 's', cells: [], runs: [[0, 0, 'x']] }],
  ['no stroke', { t: 'change', cells: [], runs: [] }],
  ['no cells', { t: 'change', stroke: 's', runs: [] }],
])('a change from an artist with %s is refused and the room carries on', async (_, bad) => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const sum = room.project.editLayerSum(), n = room.project._ledger.n;
  const projects = vi.spyOn(room.host, 'sendProject');
  ann.watch.post(bad);
  await expect.poll(() => projects.mock.calls.length, PATIENT).toBe(1);   // its screen is put right
  expect(room.project._ledger.n).toBe(n);
  expect(room.project.editLayerSum()).toBe(sum);
  expect(room.host.open().find((w) => w.peer === 'ann').took).toBe(1);
  expect(ann.watch.ready).toBe(true);
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  await expect.poll(() => char(room.project, 1, 1), PATIENT).toBe('A');
});

test('a change whose stroke is someone else\'s is refused the same way', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  bob.watch.sendChange({ stroke: 'shared', cells: [['1,1', { char: 'B' }]], runs: [] });
  await expect.poll(() => char(room.project, 1, 1), PATIENT).toBe('B');
  const projects = vi.spyOn(room.host, 'sendProject');
  ann.watch.sendChange({ stroke: 'shared', cells: [['2,2', { char: 'A' }]], runs: [] });
  await expect.poll(() => projects.mock.calls.length, PATIENT).toBe(1);
  expect(char(room.project, 2, 2)).toBe(undefined);
});

test('an undo the ledger can\'t do takes no number and sends no project', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const n = room.project._ledger.n, projects = vi.spyOn(room.host, 'sendProject');
  ann.watch.sendUndo('nothing-like-it');
  ann.watch.sendRedo(42);
  await wait(60);
  expect(room.project._ledger.n).toBe(n);
  expect(projects).not.toHaveBeenCalled();
  expect(ann.watch.ready).toBe(true);
});

// The batches: messages in one frame are one copy of the map and one refresh.
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
function countingMaps(project) {
  const copies = [];
  toStop.push(watch(() => project.editCells, (map) => copies.push(map), { flush: 'sync' }));
  return copies;
}

test('on the host, N changes in one frame are numbered and sent at once, with one map copy and one refresh', async () => {
  const room = await hosting();
  const { project } = room;
  project.startSharing({ send: (msg) => sent.push(msg), role: 'host', me: 'host' });
  const sent = [];
  const copies = countingMaps(project), refresh = vi.spyOn(project, 'refreshChanged');
  for (let i = 0; i < 20; i++) {
    expect(project.takeFromArtist('ann', { t: 'change', stroke: `s${i}`, cells: [[`${i},0`, { char: 'A' }]], runs: [[i, 2, 1, RED]] })).toBeTruthy();
  }
  expect(sent.map((m) => m.n)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));   // fan-out isn't delayed
  expect(project._ledger.n).toBe(20);
  expect(copies).toEqual([]);
  await nextFrame();
  await nextFrame();
  expect(copies.length).toBe(1);
  expect(refresh).toHaveBeenCalledOnce();
  for (let i = 0; i < 20; i++) expect(char(project, i, 0)).toBe('A');
  expect(project._ledger.sum).toBe(project.editLayerSum());
  project.stopSharing();
});

test('on the host, with no animation frames (a hidden tab), artists\' changes still land', async () => {
  const room = await hosting();
  const { project } = room;
  project.startSharing({ send: () => {}, role: 'host', me: 'host' });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  project.takeFromArtist('ann', { t: 'change', stroke: 's', cells: [['1,0', { char: 'A' }]], runs: [] });
  await expect.poll(() => char(project, 1, 0), PATIENT).toBe('A');
  project.stopSharing();
});

test('on the host, its own write over a change waiting for its frame stays on top, as the ledger has it', async () => {
  const room = await hosting();
  const { project } = room;
  const sent = [];
  project.startSharing({ send: (msg) => sent.push(msg), role: 'host', me: 'host' });
  project.takeFromArtist('ann', { t: 'change', stroke: 's', cells: [['1,0', { char: 'A' }]], runs: [] });
  project.editCell(1, 0, { char: 'H' });
  await nextFrame();
  await nextFrame();
  expect(char(project, 1, 0)).toBe('H');
  project.commitEdit();
  expect(char(project, 1, 0)).toBe('H');
  expect(sent.at(-1).cells).toEqual([['1,0', { char: 'H' }]]);
  expect(project._ledger.sum).toBe(project.editLayerSum());
  project.undo();
  expect(char(project, 1, 0)).toBe('A');
  expect(project._ledger.sum).toBe(project.editLayerSum());
  project.stopSharing();
});

test('on the host, a position taken back and written again in one frame starts from what was truly there', async () => {
  const room = await hosting();
  const { project } = room;
  project.startSharing({ send: () => {}, role: 'host', me: 'host' });
  project.takeFromArtist('ann', { t: 'change', stroke: 'a', cells: [['1,0', { char: 'A' }]], runs: [] });
  project.takeFromArtist('ann', { t: 'undo', stroke: 'a' });
  project.takeFromArtist('bob', { t: 'change', stroke: 'b', cells: [['1,0', { char: 'B' }]], runs: [] });
  project.takeFromArtist('bob', { t: 'undo', stroke: 'b' });
  await nextFrame();
  await nextFrame();
  expect(char(project, 1, 0)).toBe(undefined);
  expect(project._ledger.sum).toBe(project.editLayerSum());
  project.stopSharing();
});

test('on the host, undo right after a change in the same frame sees that change', async () => {
  const room = await hosting();
  const { project } = room;
  project.startSharing({ send: () => {}, role: 'host', me: 'host' });
  project.editCell(1, 0, { char: 'H' });
  project.commitEdit();
  project.takeFromArtist('ann', { t: 'change', stroke: 'a', cells: [['2,0', { char: 'A' }]], runs: [] });
  project.undo();
  expect(char(project, 1, 0)).toBe(undefined);
  expect(char(project, 2, 0)).toBe('A');
  await nextFrame();
  await nextFrame();
  expect(char(project, 2, 0)).toBe('A');
  project.stopSharing();
});

test('on the host, a change waiting for its frame isn\'t written into another document', async () => {
  const room = await hosting();
  const { project } = room;
  project.startSharing({ send: () => {}, role: 'host', me: 'host' });
  project.takeFromArtist('ann', { t: 'change', stroke: 'a', cells: [['2,0', { char: 'A' }]], runs: [[1, 1, 1, RED]] });
  project.newDocument();
  project.editCells = new Map();
  await nextFrame();
  await nextFrame();
  expect(char(project, 2, 0)).toBe(undefined);
  project.stopSharing();
});

test('what a project is sent with, the host\'s open stroke and changes waiting for their frame, is in it', async () => {
  const room = await hosting();
  const { project } = room;
  project.startSharing({ send: () => {}, role: 'host', me: 'host' });
  project.takeFromArtist('ann', { t: 'change', stroke: 'a', cells: [['2,0', { char: 'A' }]], runs: [] });
  project.editCell(3, 0, { char: 'H' });
  const { n } = project.projectNow();
  expect(n).toBe(project._ledger.n);
  expect(char(project, 2, 0)).toBe('A');
  expect(n).toBe(2);   // the open stroke's slice took a number
  project.stopSharing();
});

test('on an artist, N changes heard in one frame are one map copy and one refresh, in order', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const { project } = ann;
  await nextFrame();
  const copies = countingMaps(project), refresh = vi.spyOn(project, 'refreshChanged');
  const start = project._sharing.pending.n;
  for (let i = 1; i <= 20; i++) project.hearDrawing({ t: 'numbered', n: start + i, by: 'host', stroke: `s${i}`, cells: [['1,1', { char: String.fromCharCode(64 + i) }], [`${i},0`, { char: 'x' }]], runs: [[i, 2, 1, RED]] });
  expect(copies).toEqual([]);
  await nextFrame();
  await nextFrame();
  expect(copies.length).toBe(1);
  expect(refresh).toHaveBeenCalledOnce();
  expect(char(project, 1, 1)).toBe('T');
  expect(project._sharing.pending.n).toBe(start + 20);
  expect(project.editVersion).toBeGreaterThan(0);
});

test('on an artist, with no animation frames (a hidden tab), what\'s heard still lands', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  vi.stubGlobal('requestAnimationFrame', () => 1);
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe('H');
});

test('a bad number from a host is ignored and the next one lands', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const channel = room.host.open().find((w) => w.peer === 'ann').channel, n = room.project._ledger.n;
  channel.send(JSON.stringify({ t: 'numbered', n: n + 1, by: 'host', stroke: 's', cells: [['99,99', { char: 'x' }]], runs: [] }));
  channel.send(JSON.stringify({ t: 'numbered', n: 'x', by: 'host', stroke: 's', cells: [], runs: [] }));
  channel.send(JSON.stringify({ t: 'numbered', n: n + 2, by: 'host', stroke: 's2', cells: [['1,1', { char: 'y' }]], runs: [] }));
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe('y');
  expect(ann.project.editCells.has('99,99')).toBe(false);
});

test('when the connection is lost an artist is paused, and when it\'s back it says hello again', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  ann.drawing.connection('lost');
  expect(ann.drawing.paused).toBe(true);
  ann.project.editCell(1, 1, { char: 'A' });
  expect(char(ann.project, 1, 1)).toBe(undefined);
  const hello = vi.spyOn(room.host, 'onHello');
  const n = ann.project._sharing.pending.n;
  ann.drawing.connection('live');
  ann.drawing.heardArtists(['ann']);
  expect(ann.drawing.paused).toBe(false);
  await expect.poll(() => hello.mock.calls.at(-1)?.[1]?.has, PATIENT).toBe(n);
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  await expect.poll(() => char(room.project, 1, 1), PATIENT).toBe('A');
});

test('a hello with a number the tail reaches gets the tail, and one it can\'t gets the project', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const w = room.host.open().find((other) => other.peer === 'ann');
  const has = room.project._ledger.n, epoch = room.project._ledger.epoch;
  room.host.setArtists(['ann']);
  w.drawing = false;   // the channel to it went quiet: the changes below don't reach it
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await wait(30);
  expect(char(ann.project, 1, 1)).toBe(undefined);
  const projects = vi.spyOn(room.host, 'sendProject');
  ann.watch.post({ t: 'artist-hello', has, epoch });
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe('H');
  expect(projects).not.toHaveBeenCalled();
  ann.watch.post({ t: 'artist-hello', has: 0, epoch: 'another' });
  await expect.poll(() => projects.mock.calls.length, PATIENT).toBe(1);
});

test('cursors go to the artists with a name, at most about ten times a second', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  const sent = vi.spyOn(room.host, 'sendAll');
  for (let i = 0; i < 10; i++) ann.watch.sendCursor({ col: i, row: 1 }, { col: 0, row: 0, cols: 9, rows: 9 });
  await expect.poll(() => bob.drawing.cursors.ann?.at?.col, PATIENT).toBe(9);
  expect(bob.drawing.cursors.ann).toEqual({ at: { col: 9, row: 1 }, view: { col: 0, row: 0, cols: 9, rows: 9 }, name: 'ann', inside: null, layer: null });
  expect(sent.mock.calls.filter(([m]) => m.t === 'cursors').length).toBeLessThan(4);
  expect(bob.drawing.showCursors).toBe(true);
});

test('the room store hands a Host and a Watch to the drawing store, and closing the room stops sharing', async () => {
  const { project } = await createTestApp();
  // A test before this one, finishing late while the image loads, makes its own Pinia the active one again (every Pinia
  // action does): the room's stores are asked of this test's by name, or closing the room stops another project's sharing.
  const pinia = getActivePinia();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 20, rows: 20 });
  const room = useRoomStore(pinia), drawing = useDrawingStore(pinia);
  room.hostRoom({ id: 'abcdefghij', room: { name: 'R' } });
  expect(room._host.onAnswer).toBeInstanceOf(Function);
  project.startSharing({ send: () => {}, role: 'host', me: 'host' });
  room.close();
  expect(project._sharing).toBe(null);
  expect(drawing.artists).toEqual([]);
});

test('a host\'s base edit reaches the artist, its undo too, as the same numbered sequence', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const pixel = () => ann.project.baseLayer.pixelAt(4, 4);
  const was = pixel();
  const n = room.project._ledger.n;
  room.project.writeBase([{ x: 4, y: 4, hex: '#00ff00' }]);
  room.project.commitEdit();
  await expect.poll(() => JSON.stringify(pixel()), PATIENT).not.toBe(JSON.stringify(was));
  expect(pixel()).toEqual(room.project.baseLayer.pixelAt(4, 4));
  expect(room.project._ledger.n).toBeGreaterThan(n);
  await expect.poll(() => ann.project._sharing.pending.n, PATIENT).toBe(room.project._ledger.n);
  room.project.undo();
  await expect.poll(() => JSON.stringify(pixel()), PATIENT).toBe(JSON.stringify(was));
  await expect.poll(() => ann.project._sharing.pending.n, PATIENT).toBe(room.project._ledger.n);
  expect(ann.project.history.canUndo).toBe(false);
});

test('the host merges L3 down into L2 in a four-layer room: every page gets the merged stack in a new epoch', async () => {
  const room = await hosting();
  const l2 = room.project.addLayer('cells', 'edit'), l3 = room.project.addLayer('cells', l2);
  room.project.editId = l3;
  room.project.editCell(2, 2, { char: 'Z' });
  room.project.commitEdit();
  const ann = await artist(room, 'ann');
  await allMatch(room, ann);
  const epoch = room.project._ledger.epoch;
  expect(room.project.mergeDown(l3)).not.toBe(false);
  expect(room.project._ledger.epoch).not.toBe(epoch);
  for (const page of [room, ann]) {
    await expect.poll(() => page.project.layers.map((layer) => layer.id), PATIENT).toEqual(['base', 'edit', l2]);
    expect(page.project.cellsOf(l2).get('2,2')?.char).toBe('Z');
  }
  await allMatch(room, ann);
});

test('Make art layer in a room uses the vector layer above the picked one, and is off with the reason when there isn\'t one', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  ann.project.typeAt(2, 2, 'Q', { fg: '#00ff00' });
  ann.project.commitEdit();
  useWorkspaceStore(ann.pinia).selection = { c0: 2, r0: 2, c1: 3, r1: 2 };
  toastMessage.value = null;
  expect(ann.project.makeArtLayer()).toBe(null);
  expect(toastMessage.value).toBe('Add a vector layer above Layer 1 first.');
  const first = room.project.addLayer('vector', 'edit'), cells = room.project.addLayer('cells', first), second = room.project.addLayer('vector', cells);
  expect(room.project.layers.map((layer) => layer.id)).toEqual(['base', 'edit', first, cells, second]);
  await expect.poll(() => ann.project.layerById(second)?.kind, PATIENT).toBe('vector');
  workspaceOf(ann).pickLayer(cells);
  ann.project.typeAt(2, 2, 'Q', { fg: '#00ff00' });
  ann.project.commitEdit();
  workspaceOf(ann).selection = { c0: 2, r0: 2, c1: 3, r1: 2 };
  const key = ann.project.makeArtLayer();
  expect(key).toBeTruthy();
  expect(second).not.toBe('vector'); // not the first vector layer, whose shapes name none
  expect(ann.project.shapes.get(key).layer).toBe(second);
  await expect.poll(() => room.project.shapes.get(key)?.layer, PATIENT).toBe(second);
  await allMatch(room, ann);
});

test('a merge with an artist listed goes to everyone as the project, and is final', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const epoch = room.project._ledger.epoch;
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  room.project.addLayer('cells', 'edit'); // the merged layer goes, and the artist draws on this one
  await allMatch(room, ann);
  for (const { project } of [room, ann]) project.useLayer('L1');
  room.project.mergeDown('edit');
  expect(room.project.canUndo).toBe(false);
  expect(room.project._ledger.epoch).not.toBe(epoch);
  await expect.poll(() => ann.project.baseRecords.pins.get('1,1'), PATIENT).toBe('H');
  expect(char(ann.project, 1, 1)).toBe(undefined);
  await allMatch(room, ann);
  ann.project.editCell(3, 3, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  expect(room.project.cellsOf('L1').get('3,3')?.char).toBe('A');
});

test('a grid resize goes to everyone as the project', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
  room.project.cols = 30;
  await expect.poll(() => ann.project.cols, PATIENT).toBe(30);
  await allMatch(room, ann);
  expect(char(ann.project, 1, 1)).toBe('H');
  expect(room.project.canUndo).toBe(false);
});

test("the host's crop goes to everyone as the project, and isn't a step", async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  room.project.editCell(6, 4, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
  room.project.cropTo({ c0: 5, r0: 3, c1: 14, r1: 9 });
  await expect.poll(() => ann.project.cols, PATIENT).toBe(10);
  await allMatch(room, ann);
  expect([ann.project.rows, char(ann.project, 1, 1)]).toEqual([14, 'H']);
  expect(room.project.canUndo).toBe(false);
});

// Fix round: what strands someone, and what closes a channel.
test('a new connection with no lost before it says hello again, and numbers reach the artist', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const old = room.host.open().find((w) => w.peer === 'ann');
  await room.host.peer('ann', await passFor('ann'));   // the host meets them again: an offer, and Watch connects afresh
  await expect.poll(() => room.host.open().find((w) => w.peer === 'ann' && w !== old)?.drawing, PATIENT).toBe(true);
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe('H');
});

test('an offer that replaces the connection, with no lost before it, has them say hello on the next list', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const post = vi.spyOn(ann.watch, 'post');
  ann.drawing.connection('connecting');   // what Watch.connect says, and all it says, on a new offer
  ann.drawing.heardArtists(['ann']);
  expect(post.mock.calls.filter(([m]) => m.t === 'artist-hello').length).toBe(1);
});

test('a list without me crossing my accept doesn\'t strand me: when I\'m listed I say hello', async () => {
  const room = await hosting();
  const ann = await join(room, 'ann');
  room.drawing.invite('ann');
  await expect.poll(() => ann.drawing.invitation, PATIENT).toBe(true);
  ann.drawing.accept();
  ann.drawing.heardArtists(['bob']);   // on its way before the host heard the accept
  await expect.poll(() => ann.drawing.mayDraw, PATIENT).toBe(true);
  expect(room.drawing.artists).toEqual(['ann']);
});

test('a withdrawal crossing an accept leaves no yes behind: being listed later opens nothing', async () => {
  const room = await hosting();
  const ann = await join(room, 'ann');
  const own = await createOwnDocument(ann);
  room.drawing.invite('ann');
  await expect.poll(() => ann.drawing.invitation, PATIENT).toBe(true);
  room.drawing.withdraw('ann');
  ann.drawing.accept();   // before the withdrawal lands
  await expect.poll(() => sessionStorage.getItem('phosphor-artist:room:ann'), PATIENT).toBe(null);
  room.project.startSharing({ send: () => {}, role: 'host', me: 'host' });
  room.host.setArtists(['ann']);
  await wait(100);
  expect(ann.project.documentId).toBe(own);
  expect(ann.drawing.mayDraw).toBe(false);
});

test('an artist put back to watching while away, leaving the list empty, hears so on reconnecting', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  room.host.drop('ann');
  room.drawing.backToWatching('ann');
  expect(room.drawing.artists).toEqual([]);
  expect(ann.drawing.mayDraw).toBe(true);   // it hasn't heard
  await room.host.peer('ann', await passFor('ann'));
  await expect.poll(() => ann.drawing.mayDraw, PATIENT).toBe(false);
  expect(ann.project._sharing).toBe(null);
});

test('a watcher hearing an empty list has nothing change', async () => {
  const room = await hosting();
  const person = await join(room, 'ann');
  const own = await createOwnDocument(person);
  await expect.poll(() => person.watch.ready, PATIENT).toBe(true);
  const stop = vi.spyOn(person.project, 'stopSharing'), edits = person.project.editVersion;
  person.drawing.heardArtists([]);
  expect(stop).not.toHaveBeenCalled();
  expect(person.project.documentId).toBe(own);
  expect(person.project.editVersion).toBe(edits);
  expect(person.drawing.paused).toBe(false);
  expect(person.drawing.mayDraw).toBe(false);
});

test('a base edit whose pins don\'t fit a message goes as the project, and the host\'s undo stays', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const sent = vi.spyOn(room.host, 'sendAll'), projects = vi.spyOn(room.host, 'sendProjectToAll');
  const pins = [];
  for (let col = 0; col < 40; col++) for (let row = 0; row < 20; row++) pins.push({ col, row, char: 'P' });
  for (let i = 0; i < 6; i++) room.project.setBaseRecords(withPins(room.project.baseRecords, pins.map((pin) => ({ ...pin, col: pin.col + 40 * i, row: pin.row + 20 * i }))));
  expect(JSON.stringify(serializeBase(room.project.baseRecords)).length).toBeGreaterThan(CHUNK_BYTES);
  room.project.writeBase([{ x: 4, y: 4, hex: '#00ff00' }]);
  room.project.commitEdit();
  expect(sent.mock.calls.filter(([m]) => m.t === 'base')).toEqual([]);
  expect(projects).toHaveBeenCalledOnce();
  await expect.poll(() => ann.project.baseRecords.pins.size, PATIENT).toBe(room.project.baseRecords.pins.size);
  expect(ann.project.baseLayer.pixelAt(4, 4)).toEqual(room.project.baseLayer.pixelAt(4, 4));
  expect(room.project.canUndo).toBe(true);
});

test('a big base edit with pins goes in messages that each fit', async () => {
  const room = await hosting();
  await artist(room, 'ann');
  const sent = vi.spyOn(room.host, 'sendAll'), projects = vi.spyOn(room.host, 'sendProjectToAll');
  const pins = [];
  for (let col = 0; col < 40; col++) for (let row = 0; row < 100; row++) pins.push({ col, row, char: 'P' });
  room.project.setBaseRecords(withPins(room.project.baseRecords, pins));
  const pixels = [];
  for (let x = 0; x < 40; x++) for (let y = 0; y < 40; y++) pixels.push({ x, y, hex: (x + y) % 2 ? '#00ff00' : '#ff00ff' });
  room.project.writeBase(pixels);
  room.project.commitEdit();
  const messages = sent.mock.calls.map(([m]) => m).filter((m) => m.t === 'base');
  expect(projects).not.toHaveBeenCalled();
  expect(messages.length).toBeGreaterThan(1);
  for (const message of messages) expect(JSON.stringify(message).length).toBeLessThanOrEqual(CHUNK_BYTES);
});

test('a hello gets the tail only if it reaches the last number; one taken without a message means the project', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const w = room.host.open().find((other) => other.peer === 'ann');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe('H');
  const has = room.project._ledger.n - 1, epoch = room.project._ledger.epoch;
  room.project._ledger.note();
  const projects = vi.spyOn(room.host, 'sendProject');
  room.host.onHello(w, { has, epoch });
  expect(projects).toHaveBeenCalledOnce();
});

// The check, and the backlog. Tests send a check when they want one; one looks at the timer.
const checkNow = (room) => room.host.sendCheck(room.project._ledger.n, room.project._ledger.sum);
const reach = (room, person) => expect.poll(() => person.project._sharing.pending.n, PATIENT).toBe(room.project._ledger.n);
const asks = (person) => {
  const post = vi.spyOn(person.watch, 'post');
  return () => post.mock.calls.filter(([m]) => m.t === 'artist-hello' && m.has === -1);
};

// Holds every project the host packs until released.
function gatePacking(room) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; }), pack = room.host.project;
  room.host.project = () => {
    const made = pack();
    return { ...made, chunks: gate.then(() => made.chunks) };
  };
  return () => {
    room.host.project = pack;
    release();
  };
}

test('an edit layer changed behind a client\'s back, at a position a number then touches, re-fetches and matches', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), asked = asks(ann);
  const { epoch } = room.project._ledger;
  ann.project.editCells = new Map([['3,3', { char: 'Z' }], ['4,4', { char: 'X' }]]);
  room.project.editCell(3, 3, { char: 'H' });   // what the sum reads there isn't what it was told
  room.project.commitEdit();
  await reach(room, ann);
  expect(asked()).toEqual([]);
  checkNow(room);
  await expect.poll(() => asked().length, PATIENT).toBe(1);
  expect(asked()[0][0]).toEqual({ t: 'artist-hello', has: -1, epoch });
  await expect.poll(() => char(ann.project, 4, 4), PATIENT).toBe(undefined);
  expect(char(ann.project, 3, 3)).toBe('H');
  await allMatch(room, ann);
  checkNow(room);
  room.project.editCell(5, 5, { char: 'H' });
  room.project.commitEdit();
  await reach(room, ann);
  checkNow(room);
  await wait(50);
  expect(asked().length).toBe(1);
});

test('a number that never landed comes back with the re-fetch, paint too', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), asked = asks(ann);
  // The first numbered change goes unheard, and the test waits on it alone: the host's check every CHECK_EVERY_MS comes
  // through hearDrawing too, at the change's number, and on a slow run it had landed by the time the calls were counted.
  const hearDrawing = ann.project.hearDrawing;
  let dropped = false;
  vi.spyOn(ann.project, 'hearDrawing').mockImplementation((message) => {
    if (message.t === 'numbered' && !dropped) dropped = true;
    else hearDrawing.call(ann.project, message);
  });
  room.project.editCell(5, 5, { char: 'L' });
  dab(room.project, 8, 8);
  room.project.commitEdit();
  await expect.poll(() => dropped, PATIENT).toBe(true);
  room.project.editCell(6, 6, { char: 'M' });
  room.project.commitEdit();
  await reach(room, ann);
  expect(char(ann.project, 5, 5)).toBe(undefined);
  checkNow(room);
  await expect.poll(() => char(ann.project, 5, 5), PATIENT).toBe('L');
  expect(painted(ann.project, 8, 8)).toEqual(painted(room.project, 8, 8));
  expect(asked().length).toBe(1);
  await allMatch(room, ann);
});

test('a re-fetch keeps a stroke of mine that isn\'t numbered yet', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  room.project.editCell(5, 5, { char: 'H' });
  room.project.commitEdit();
  await reach(room, ann);
  const w = seat(room, 'ann');
  ann.project.editCell(6, 6, { char: 'A' });   // still open, not even sliced
  ann.project.paintStroke([{ x: 2, y: 2, alpha: 0.5 }], '#ff0000');
  const release = gatePacking(room);
  const going = room.host.sendProject(w);
  room.project.editCell(6, 7, { char: 'H' });
  room.project.commitEdit();
  release();
  await going;
  await expect.poll(() => char(ann.project, 6, 7), PATIENT).toBe('H');
  expect(char(ann.project, 6, 6)).toBe('A');
  expect(painted(ann.project, 2, 2)).not.toBe(null);
  ann.project.commitEdit();
  await allMatch(room, ann);
  expect(char(room.project, 6, 6)).toBe('A');
  expect(painted(room.project, 2, 2)).toEqual(painted(ann.project, 2, 2));
});

test('a re-fetch doesn\'t lose changes numbered while it travels, and asks once', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), asked = asks(ann);
  const projects = vi.spyOn(room.host, 'sendProject');
  room.project.editCell(0, 0, { char: 'C' });   // a check at the number of the project it has just opened says nothing
  room.project.commitEdit();
  await reach(room, ann);
  ann.project._sharing.pending.seedSum(12345);
  const release = gatePacking(room);
  checkNow(room);
  await expect.poll(() => seat(room, 'ann').projecting, PATIENT).toBe(true);
  const { n } = room.project._ledger;
  room.project.editCell(1, 0, { char: 'D' });
  room.project.commitEdit();
  checkNow(room);
  // A check that gets through anyway, at what this artist has heard: it has asked already.
  seat(room, 'ann').channel.send(JSON.stringify({ t: 'check', n, sum: 1 }));
  await wait(50);
  expect(asked().length).toBe(1);
  expect(projects).toHaveBeenCalledOnce();
  room.project.editCell(2, 0, { char: 'E' });
  room.project.commitEdit();
  release();
  await expect.poll(() => char(ann.project, 2, 0), PATIENT).toBe('E');
  expect(char(ann.project, 1, 0)).toBe('D');
  await reach(room, ann);
  await allMatch(room, ann);
  room.project.editCell(3, 0, { char: 'F' });
  room.project.commitEdit();
  await reach(room, ann);
  checkNow(room);
  await wait(50);
  expect(asked().length).toBe(1);   // the project landed: it's quiet, and could ask again
  ann.project._sharing.pending.seedSum(12345);
  room.project.editCell(4, 0, { char: 'G' });
  room.project.commitEdit();
  await reach(room, ann);
  checkNow(room);
  await expect.poll(() => asked().length, PATIENT).toBe(2);
  await expect.poll(() => ann.project._sharing.asked, PATIENT).toBe(false); // the project's landed: asking isn't having it
  await allMatch(room, ann);
});

test('a project crossing my changes drops those it holds, and what\'s numbered after it echoes', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const w = seat(room, 'ann'), { pending } = ann.project._sharing;
  // Numbered with its echo gone, as a queue discarded would: only the project can say so.
  w.drawing = false;
  ann.project.editCell(1, 1, { char: 'a' });
  ann.project.commitEdit();
  await expect.poll(() => char(room.project, 1, 1), PATIENT).toBe('a');
  w.drawing = true;
  expect(pending.size).toBe(1);

  const release = gatePacking(room);
  const going = room.host.sendProject(w);
  ann.project.editCell(2, 2, { char: 'b' });
  ann.project.commitEdit();
  await expect.poll(() => w.took, PATIENT).toBe(2);
  expect(pending.size).toBe(2);
  release();
  await going;
  await allMatch(room, ann);
  expect(pending.size).toBe(0);
  expect(char(ann.project, 1, 1)).toBe('a');
  expect(char(ann.project, 2, 2)).toBe('b');
  ann.project.editCell(3, 3, { char: 'c' });
  ann.project.commitEdit();
  await allMatch(room, ann);
});

test('an echo waiting for its frame when a project lands is counted once', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  ann.project.editCell(1, 1, { char: 'a' });
  ann.project.commitEdit();
  ann.project.editCell(2, 2, { char: 'b' });
  ann.project.commitEdit();
  const w = seat(room, 'ann');
  await expect.poll(() => w.took, PATIENT).toBe(2);
  await room.host.sendProject(w);
  await expect.poll(() => ann.project._sharing.pending.n, PATIENT).toBe(room.project._ledger.n);
  await allMatch(room, ann);
  expect(ann.project._sharing.pending.size).toBe(0);
});

test('a change the host refuses is taken back by the project that answers it, and later strokes echo', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  vi.spyOn(room.host, 'onChange').mockImplementationOnce(() => null);
  ann.project.editCell(1, 1, { char: 'R' });
  ann.project.commitEdit();
  expect(ann.project._sharing.pending.size).toBe(1);
  await expect.poll(() => ann.project._sharing.pending.size, PATIENT).toBe(0);
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe(undefined);
  expect(room.project.editCellAt(1, 1)).toBeFalsy();
  ann.project.editCell(2, 2, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  expect(char(room.project, 2, 2)).toBe('A');
});

test('the check stays quiet through a fill across 80 x 2000 with another artist drawing', async () => {
  const room = await hosting({ cols: 80, rows: 4000 });
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  const asksAnn = asks(ann), asksBob = asks(bob), projects = vi.spyOn(room.host, 'sendProject');
  const heard = vi.spyOn(ann.project, 'hearDrawing'), heardBob = vi.spyOn(bob.project, 'hearDrawing');
  const sends = vi.spyOn(room.host, 'sendAll');
  const before = room.project._ledger.n, list = [];
  for (let row = 0; row < 2000; row++) for (let col = 0; col < 80; col++) list.push({ col, row, attrs: { char: 'F', fg: '#ff0000' } });
  expect(list.length).toBe(160000);

  const started = performance.now();
  let stop = false;
  const drawing = (async () => {
    for (let i = 0; !stop; i++) {
      bob.project.editCell(i % 80, 3, { char: 'b' });
      bob.project.commitEdit();
      checkNow(room);
      await wait(20);
    }
  })();
  await wait(50);
  room.project.writeEditCells(list);
  room.project.commitEdit();
  const fills = sends.mock.calls.filter(([m]) => m.t === 'numbered' && m.by === 'host');
  expect(fills.length).toBeGreaterThan(10);   // it really did go as many numbered changes
  checkNow(room);
  const filled = room.project._ledger.n;
  await expect.poll(() => ann.project._sharing.pending.n >= filled, { timeout: 60_000 }).toBe(true);
  await expect.poll(() => bob.project._sharing.pending.n >= filled, { timeout: 60_000 }).toBe(true);
  await wait(100);
  stop = true;
  await drawing;
  bob.project.commitEdit();
  await allMatch(room, ann, bob);
  await reach(room, ann);
  await reach(room, bob);
  checkNow(room);
  for (const spy of [heard, heardBob]) await expect.poll(() => spy.mock.calls.filter(([m]) => m.t === 'check' && m.n === room.project._ledger.n).length, PATIENT).toBe(1);
  await wait(50);
  expect(ann.project._sharing.pending.sum).toBe(room.project._ledger.sum);
  expect(bob.project._sharing.pending.sum).toBe(room.project._ledger.sum);
  console.info(`fill across 160k cells, ${fills.length} numbered, to matching: ${Math.round(performance.now() - started)} ms`);
  expect(room.project._ledger.n).toBeGreaterThan(before + fills.length);
  expect(asksAnn()).toEqual([]);
  expect(asksBob()).toEqual([]);
  expect(projects).not.toHaveBeenCalled();
  expect([...room.project.editCells].length).toBe(160000);
}, 120_000);

test('an artist past the queue limit is sent the project once and catches up, and no one else waits', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  const w = seat(room, 'ann');
  let slow = true;
  Object.defineProperty(w.channel, 'bufferedAmount', { configurable: true, get: () => (slow ? 9 * 1024 * 1024 : 0) });
  const projects = vi.spyOn(room.host, 'sendProject');
  const packing = vi.spyOn(room.host, 'project');

  room.project.editCell(1, 0, { char: 'q' });   // queued, then discarded
  room.project.commitEdit();
  ann.project.editCell(2, 0, { char: 'a' });    // its echo too
  ann.project.commitEdit();
  await expect.poll(() => w.took, PATIENT).toBe(1);
  await expect.poll(() => char(bob.project, 2, 0), PATIENT).toBe('a');   // bob keeps up
  expect(w.queue.length).toBeGreaterThan(0);
  for (let i = 0; i < 64 && !w.again; i++) room.host.deliver(w, JSON.stringify({ t: 'cursors', pad: 'x'.repeat(1024 * 1024) }));
  expect(w.queue).toEqual([]);

  room.project.editCell(3, 0, { char: 'd' });   // after the discard
  room.project.commitEdit();
  await expect.poll(() => char(bob.project, 3, 0), PATIENT).toBe('d');
  ann.project.editCell(4, 0, { char: 'e' });
  ann.project.commitEdit();
  await expect.poll(() => w.took, PATIENT).toBe(2);
  await wait(30);
  expect(packing).not.toHaveBeenCalled();
  expect(ann.project._sharing.pending.size).toBe(2);
  expect(char(ann.project, 3, 0)).toBe(undefined);

  slow = false;
  w.channel.dispatchEvent(new Event('bufferedamountlow'));
  await expect.poll(() => char(ann.project, 3, 0), PATIENT).toBe('d');
  await allMatch(room, ann, bob);
  expect(packing).toHaveBeenCalledOnce();
  expect(projects).toHaveBeenCalledOnce();
  expect(w.projecting).toBe(false);
  expect(char(ann.project, 1, 0)).toBe('q');
  ann.project.editCell(5, 0, { char: 'f' });
  ann.project.commitEdit();
  await allMatch(room, ann, bob);
  checkNow(room);
  await wait(50);
  expect(projects).toHaveBeenCalledOnce();
});

test('more numbers than a watcher may have waiting, arriving while a project opens, don\'t cut an artist off', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const take = ann.project.takeProject.bind(ann.project);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  vi.spyOn(ann.project, 'takeProject').mockImplementation(async (...args) => {
    await gate;
    return take(...args);
  });
  const w = seat(room, 'ann');
  await room.host.sendProject(w);
  for (let i = 0; i < 1500; i++) {
    room.project.editCell(i % 40, 7, { char: String.fromCharCode(65 + (i % 26)) });
    room.project.commitEdit();
  }
  await wait(300);
  release();
  await reach(room, ann);
  expect(ann.watch.ready).toBe(true);
  await allMatch(room, ann);
});

test('a different base layer doesn\'t count as a mismatch', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), asked = asks(ann);
  ann.project.baseLayer.writeRuns([[1, 1, 3, RED]]);
  room.project.writeBase([{ x: 9, y: 9, hex: '#00ff00' }]);
  room.project.commitEdit();
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await reach(room, ann);
  checkNow(room);
  await wait(60);
  expect(asked()).toEqual([]);
});

test('a check is compared at its own number: changes waiting for the frame land first, and one ahead or behind says nothing', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), asked = asks(ann);
  const { project } = ann, n = project._sharing.pending.n, sum = project._sharing.pending.sum;
  await nextFrame();
  const entry = { char: 'x' };
  project.hearDrawing({ t: 'numbered', n: n + 1, by: 'host', stroke: 's', cells: [['1,1', entry]], runs: [] });
  project.hearDrawing({ t: 'check', n: n + 1, sum: sum ^ hashCell('1,1', entry) });
  project.hearDrawing({ t: 'check', n: n + 2, sum: 99 });
  project.hearDrawing({ t: 'check', n: n, sum: 99 });
  project.flushHeard();
  expect(project._sharing.pending.n).toBe(n + 1);
  expect(asked()).toEqual([]);
  project.hearDrawing({ t: 'check', n: n + 1, sum: 99 });
  project.flushHeard();
  expect(asked().length).toBe(1);
});

test('paused, a check isn\'t compared, and a new connection may ask again', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), asked = asks(ann);
  const { project } = ann, n = project._sharing.pending.n;
  ann.drawing.connection('lost');
  project.hearDrawing({ t: 'check', n, sum: 99 });
  project.flushHeard();
  expect(asked()).toEqual([]);
  ann.drawing.connection('live');
  project.hearDrawing({ t: 'check', n, sum: 99 });
  project.flushHeard();
  expect(asked().length).toBe(1);
  project.hearDrawing({ t: 'check', n, sum: 98 });
  project.flushHeard();
  expect(asked().length).toBe(1);
  ann.drawing.connection('connecting');
  project.hearDrawing({ t: 'check', n, sum: 98 });
  project.flushHeard();
  expect(asked().length).toBe(2);
});

test('the check goes on a timer, to artists only, says nothing when nothing changed, and stops with the sharing', async () => {
  expect(CHECK_EVERY_MS).toBe(2000);
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const watcher = await join(room, 'wes');
  const checks = vi.spyOn(ann.watch, 'onCheck'), theirs = vi.spyOn(watcher.watch, 'onCheck');
  const sent = vi.spyOn(room.host, 'sendCheck');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await expect.poll(() => checks.mock.calls.length, { timeout: CHECK_EVERY_MS + 1000 }).toBe(1);
  expect(checks.mock.calls[0][0]).toMatchObject({ t: 'check', n: room.project._ledger.n, sum: room.project._ledger.sum });
  await wait(CHECK_EVERY_MS + 100);
  expect(checks.mock.calls.length).toBe(1);   // the same number
  expect(theirs).not.toHaveBeenCalled();
  room.drawing.backToWatching('ann');
  const calls = sent.mock.calls.length;
  await wait(CHECK_EVERY_MS + 100);
  expect(sent.mock.calls.length).toBe(calls);
}, 20_000);

test('a host\'s open stroke isn\'t in the sum until it\'s numbered, so the check stays quiet either side of its slice', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), asked = asks(ann);
  const { sum, n } = room.project._ledger;
  room.project.editCell(4, 4, { char: 'H' });
  dab(room.project, 6, 6);
  expect(room.project._ledger.sum).toBe(sum);
  expect(room.project._ledger.n).toBe(n);
  checkNow(room);
  await wait(30);
  room.project.commitEdit();
  await reach(room, ann);
  checkNow(room);
  await wait(30);
  expect(asked()).toEqual([]);
  await allMatch(room, ann);
});

test('a project sent while the host has a stroke open holds it, and the sum follows', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), asked = asks(ann);
  room.project.editCell(4, 4, { char: 'H' });
  await room.host.sendProject(seat(room, 'ann'));
  await expect.poll(() => char(ann.project, 4, 4), PATIENT).toBe('H');
  room.project.editCell(4, 5, { char: 'H' });
  room.project.commitEdit();
  await reach(room, ann);
  checkNow(room);
  await wait(30);
  expect(asked()).toEqual([]);
  await allMatch(room, ann);
});

test('a grid resize with the host\'s stroke open counts that stroke once in the sum', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), asked = asks(ann);
  room.project.editCell(4, 4, { char: 'H' });
  room.project.shareWholeDocument();
  room.project.commitEdit();
  expect(room.project._ledger.sum).toBe(room.project.editLayerSum());
  await expect.poll(() => char(ann.project, 4, 4), PATIENT).toBe('H');
  await reach(room, ann);
  checkNow(room);
  await wait(30);
  expect(asked()).toEqual([]);
  await allMatch(room, ann);
});

test('soft paint through a project stays what the sum says, so a check after it is quiet', async () => {
  const room = await hosting();
  for (let i = 0; i < 20; i++) room.project.paintStroke([{ x: i, y: 4, alpha: (i + 1) / 21 }], '#3377cc');
  room.project.commitEdit();
  const ann = await artist(room, 'ann'), asked = asks(ann);
  for (let i = 0; i < 20; i++) ann.project.paintStroke([{ x: i, y: 6, alpha: (i + 1) / 21 }], '#cc7733');
  ann.project.commitEdit();
  for (let i = 0; i < 20; i++) room.project.paintStroke([{ x: i, y: 8, alpha: (i + 1) / 21 }], '#77cc33');
  room.project.commitEdit();
  await allMatch(room, ann);
  await reach(room, ann);
  checkNow(room);
  await wait(30);
  expect(asked()).toEqual([]);
  expect(ann.project._sharing.pending.sum).toBe(room.project._ledger.sum);
});

test('an accept that didn\'t get an answer before the connection went doesn\'t leave the next list ignored', async () => {
  for (const state of ['connecting', 'lost', 'failed']) {
    const room = await hosting();
    const ann = await join(room, 'ann');
    room.drawing.invite('ann');
    await expect.poll(() => ann.drawing.invitation, PATIENT).toBe(true);
    ann.drawing.accept();
    expect(sessionStorage.getItem('phosphor-artist:room:ann')).toBe('1');
    ann.drawing.connection(state);
    ann.drawing.heardArtists([]);   // the new connection's list: the host never heard it
    expect(sessionStorage.getItem('phosphor-artist:room:ann')).toBe(null);
  }
});

// Fix round: undo through a project, an ask that isn't answered, and the bigger cap.
const SELECTED = { col: 1, row: 1, cols: 2, rows: 2 };

test('a re-fetch keeps my undo and selection: undo still takes back my earlier stroke, and one left open ends', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const workspace = useWorkspaceStore(ann.pinia);   // ann's: whichever app acted last is the active pinia
  ann.project.editCell(1, 1, { char: 'a' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  workspace.selection = SELECTED;
  const epoch = room.project._ledger.epoch;
  ann.project.editCell(2, 2, { char: 'b' });   // open
  await room.host.sendProject(seat(room, 'ann'));
  await expect.poll(() => ann.project._stroke, PATIENT).toBe(null);
  await allMatch(room, ann);
  expect(room.project._ledger.epoch).toBe(epoch);
  expect(workspace.selection).toEqual(SELECTED);
  expect(ann.project.history.canUndo).toBe(true);
  ann.project.undo();
  await expect.poll(() => char(ann.project, 2, 2), PATIENT).toBe(undefined);
  ann.project.undo();
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe(undefined);
  await expect.poll(() => char(room.project, 1, 1), PATIENT).toBe(undefined);
  await allMatch(room, ann);
  ann.project.redo();
  await expect.poll(() => char(room.project, 1, 1), PATIENT).toBe('a');
});

test('a merge resets it: undo has nothing for me, and the selection goes', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const workspace = useWorkspaceStore(ann.pinia);
  ann.project.editCell(1, 1, { char: 'a' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  workspace.selection = SELECTED;
  expect(ann.project.history.canUndo).toBe(true);
  room.project.mergeDown('edit');
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe(undefined);
  await allMatch(room, ann);
  expect(ann.project.history.canUndo).toBe(false);
  expect(workspace.selection).toBe(null);
});

function askTimers() {
  const set = vi.spyOn(globalThis, 'setTimeout');
  const made = () => set.mock.calls.flatMap(([fn, ms], i) => (ms === ASK_AGAIN_MS ? [{ fn, id: set.mock.results[i].value }] : []));
  return Object.assign(() => made().map(({ fn }) => fn), { lastId: () => made().at(-1).id });
}

async function drifted(room, ann) {
  room.project.editCell(0, 0, { char: 'C' });
  room.project.commitEdit();
  await reach(room, ann);
  ann.project._sharing.pending.seedSum(12345);
  ann.project.hearDrawing({ t: 'check', n: ann.project._sharing.pending.n, sum: room.project._ledger.sum });
  ann.project.flushHeard();
}

test('an ask no project answers goes again after a long wait, and stops when one lands', async () => {
  expect(ASK_AGAIN_MS).toBe(30_000);
  const room = await hosting();
  const ann = await artist(room, 'ann'), asked = asks(ann);
  const timers = askTimers(), stop = vi.spyOn(globalThis, 'clearTimeout');
  const hello = vi.spyOn(room.host, 'onHello').mockImplementation(() => {});   // no answer
  await drifted(room, ann);
  expect(asked().length).toBe(1);
  await expect.poll(() => hello.mock.calls.length, PATIENT).toBe(1);
  expect(timers().length).toBe(1);
  ann.project.hearDrawing({ t: 'check', n: ann.project._sharing.pending.n, sum: 1 });
  ann.project.flushHeard();
  expect(asked().length).toBe(1);   // not a moment sooner
  timers()[0]();
  expect(asked().length).toBe(2);
  await expect.poll(() => hello.mock.calls.length, PATIENT).toBe(2);
  hello.mockRestore();
  timers().at(-1)();
  expect(asked().length).toBe(3);
  await expect.poll(() => ann.project._sharing.asked, PATIENT).toBe(false);
  await allMatch(room, ann);
  expect(stop.mock.calls.some(([id]) => id === timers.lastId())).toBe(true);
});

test('a project that fails to open shows its notice, and it\'s asked for no sooner than the long wait', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), asked = asks(ann);
  const timers = askTimers(), sends = vi.spyOn(room.host, 'sendProject');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const open = vi.spyOn(ann.project, 'openFromHost').mockRejectedValueOnce(new Error('no'));
  await drifted(room, ann);
  await expect.poll(() => ann.drawing.notice, PATIENT).toBeTruthy();
  ann.project.hearDrawing({ t: 'check', n: ann.project._sharing.pending.n, sum: 1 });
  ann.project.flushHeard();
  await wait(60);
  expect(asked().length).toBe(1);
  expect(sends).toHaveBeenCalledOnce();
  timers().at(-1)();
  await expect.poll(() => open.mock.calls.length, PATIENT).toBe(2);
  await expect.poll(() => ann.project._sharing.asked, PATIENT).toBe(false);
  await allMatch(room, ann);
});

test('a project that failed unasked doesn\'t stop a later check from asking', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), asked = asks(ann);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(ann.project, 'openFromHost').mockRejectedValueOnce(new Error('no'));
  await room.host.sendProject(seat(room, 'ann'));
  await expect.poll(() => ann.drawing.notice, PATIENT).toBeTruthy();
  await drifted(room, ann);
  expect(asked().length).toBe(1);
  await expect.poll(() => ann.project._sharing.asked, PATIENT).toBe(false);
  await allMatch(room, ann);
});

const flood = (person) => {
  for (let i = 0; i < 1100; i++) person.watch.hear('not json', person.watch.conn);
};

test('from project-start, before the first project has unpacked, an artist may have more waiting', async () => {
  const room = await hosting();
  const ann = await join(room, 'ann');
  ann.drawing.accept();
  ann.drawing.artists = ['ann'];
  ann.watch.projectStart({ n: 1, epoch: 'e', bytes: 1, chunks: 1, took: 0 });
  flood(ann);
  ann.watch.project = null;
  expect(ann.watch.ready).toBe(true);
});

test('a project sent to someone who hasn\'t said yes doesn\'t let a host fill their memory', async () => {
  const room = await hosting();
  const wes = await join(room, 'wes');
  room.project.startSharing({ send: () => {}, role: 'host', me: 'host' });
  const w = seat(room, 'wes');
  w.drawing = true;
  await room.host.sendProject(w);
  await expect.poll(() => wes.watch.projectN, PATIENT).toBeGreaterThanOrEqual(0);
  flood(wes);
  expect(wes.watch.ready).toBe(false);
});

test('an accept the host no longer holds is answered, and leaves nothing behind on their side', async () => {
  const room = await hosting();
  const ann = await join(room, 'ann');
  room.drawing.invite('ann');
  await expect.poll(() => ann.drawing.invitation, PATIENT).toBe(true);
  room.drawing.invited = [];   // gone from the host's list, as it is when their channel drops
  ann.drawing.accept();
  const key = 'phosphor-artist:room:ann';
  expect(sessionStorage.getItem(key)).toBe('1');
  await expect.poll(() => sessionStorage.getItem(key), PATIENT).toBe(null);
  expect(ann.drawing.invitation).toBe(false);
  expect(room.drawing.artists).toEqual([]);

  // Asked again, it all works, and the art comes up in view as a first accept does.
  room.drawing.invite('ann');
  await expect.poll(() => ann.drawing.invitation, PATIENT).toBe(true);
  ann.drawing.accept();
  await expect.poll(() => ann.drawing.mayDraw, PATIENT).toBe(true);
});

test('an accept from someone already listed isn\'t answered with a withdrawal', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const tell = vi.spyOn(room.host, 'tell');
  room.host.onAnswer('ann', true);
  expect(tell).not.toHaveBeenCalled();
  expect(ann.drawing.mayDraw).toBe(true);
});

test('a host back from a reload keeps invitations until those it\'s waiting for have come or won\'t', async () => {
  const room = await hosting();
  room.host.onWatchers = room.drawing.peopleHere;
  room.host.returnWithinMs = 100;
  const [annPass, bobPass] = [await passFor('ann'), await passFor('bob')];
  room.host.restore({ log: [], only: [], removed: [], muted: [], here: [{ sub: 'ann', pass: annPass }, { sub: 'bob', pass: bobPass }, { sub: 'cat', pass: await passFor('cat') }] });
  room.drawing.resumeHosting({ invited: ['ann', 'bob', 'cat'] });

  // The first of them back, before the server has said who's inside.
  room.drawing.peopleHere([{ peer: 'ann', sub: 'ann', connected: false }]);
  expect(room.drawing.invited).toEqual(['ann', 'bob', 'cat']);

  // Cat isn't inside: gone. Bob is, and may still come.
  room.host.settle([{ peer: 'ann', pass: annPass }, { peer: 'bob', pass: bobPass }]);
  expect(room.drawing.invited).toEqual(['ann', 'bob']);
  room.drawing.peopleHere([{ peer: 'ann', sub: 'ann', connected: false }]);
  expect(room.drawing.invited).toEqual(['ann', 'bob']);

  // Bob never connects.
  await expect.poll(() => room.drawing.invited, PATIENT).toEqual([]);
});

test('someone gone takes their invitation, and an invitee who connects is told again', async () => {
  const room = await hosting();
  room.host.onWatchers = room.drawing.peopleHere;
  const ann = await join(room, 'ann');
  room.drawing.invite('ann');
  await expect.poll(() => ann.drawing.invitation, PATIENT).toBe(true);
  room.drawing.peopleHere([]);
  expect(room.drawing.invited).toEqual([]);

  // Restored from before a reload, this person arrives knowing nothing.
  room.drawing.resumeHosting({ invited: ['bob'] });
  const bob = await join(room, 'bob');
  await expect.poll(() => bob.drawing.invitation, PATIENT).toBe(true);
});

test('a new connection clears the notice: if the host still means it, it says so again', async () => {
  const room = await hosting();
  const ann = await join(room, 'ann');
  room.drawing.invite('ann');
  await expect.poll(() => ann.drawing.invitation, PATIENT).toBe(true);
  ann.drawing.connection('connecting');
  expect(ann.drawing.invitation).toBe(false);
});

test('catching up with no answer asks for the project again after a long wait, and drawing goes on when it lands', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const asked = asks(ann), timers = askTimers();
  const hello = vi.spyOn(room.host, 'onHello').mockImplementation(() => {});   // says nothing
  ann.drawing.connection('connecting');
  ann.drawing.connection('live');
  expect(ann.drawing.paused).toBe(true);
  ann.drawing.heardArtists(['ann']);
  expect(timers().length).toBe(1);
  expect(asked()).toEqual([]);

  timers()[0]();
  expect(asked().length).toBe(1);
  await expect.poll(() => hello.mock.calls.length, PATIENT).toBeGreaterThan(1);
  expect(ann.drawing.paused).toBe(true);

  hello.mockRestore();
  timers().at(-1)();
  await expect.poll(() => ann.drawing.paused, PATIENT).toBe(false);
  expect(ann.project._paused).toBe(false);
  await allMatch(room, ann);
});

test('a project that can\'t be opened while catching up keeps asking, rather than stopping there', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const asked = asks(ann), timers = askTimers();
  const take = vi.spyOn(ann.project, 'takeProject').mockResolvedValueOnce(false);
  vi.spyOn(room.host, 'onHello').mockImplementationOnce((w) => room.host.sendProject(w));
  ann.drawing.connection('connecting');
  ann.drawing.connection('live');
  ann.drawing.heardArtists(['ann']);
  await expect.poll(() => take.mock.calls.length, PATIENT).toBe(1);
  await expect.poll(() => ann.drawing.notice, PATIENT).toBe('The room\'s art couldn\'t be opened.');
  expect(ann.drawing.paused).toBe(true);

  timers().at(-1)();
  expect(asked().length).toBe(1);
  await expect.poll(() => ann.drawing.paused, PATIENT).toBe(false);
});

test('an answer that lands stops the wait', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const timers = askTimers(), stop = vi.spyOn(globalThis, 'clearTimeout');
  ann.drawing.connection('connecting');
  ann.drawing.connection('live');
  ann.drawing.heardArtists(['ann']);
  const id = timers.lastId();
  await expect.poll(() => ann.drawing.paused, PATIENT).toBe(false);
  expect(stop.mock.calls.some(([one]) => one === id)).toBe(true);
});


test('a watcher is told the names of the artists, and follows one: their view reaches it, also when they scroll without moving the pointer', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const wes = await join(room, 'wes');
  await expect.poll(() => wes.drawing.artistNames, PATIENT).toEqual({ ann: 'ann' });
  const heard = [];
  wes.watch.onView = (view, who) => heard.push([view, who]);
  wes.watch.follow('ann');
  ann.watch.sendCursor({ col: 1, row: 1 }, { col: 2, row: 3, cols: 9, rows: 9 });
  await expect.poll(() => heard.at(-1), PATIENT).toEqual([{ col: 2, row: 3, cols: 9, rows: 9, zoom: 1 }, 'ann']);

  setActivePinia(ann.pinia);
  const workspace = useWorkspaceStore();
  Object.assign(workspace, { viewTab: 'output', ansiViewOrigin: { col: 7, row: 8 }, ansiViewSize: { cols: 5, rows: 4 } });
  ann.drawing.viewMoved();   // what the viewport does when the view moves
  await expect.poll(() => heard.at(-1), PATIENT).toEqual([{ col: 7, row: 8, cols: 5, rows: 4, zoom: 1 }, 'ann']);
  ann.drawing.pointAt({ col: 3, row: 3 });
  ann.drawing.viewMoved();
  await expect.poll(() => room.drawing.cursors.ann?.at, PATIENT).toEqual({ col: 3, row: 3 });   // the pointer stays where it was
});

test('the host\'s own view is not an artist\'s: it is never sent as one', async () => {
  const room = await hosting();
  await artist(room, 'ann');
  const wes = await join(room, 'wes');
  const heard = [];
  wes.watch.onView = (view, who) => heard.push([view, who]);
  wes.watch.follow('host');
  room.drawing.pointAt({ col: 1, row: 1 });
  room.host.setView({ col: 4, row: 4, cols: 2, rows: 2 });
  await expect.poll(() => heard.at(-1), PATIENT).toEqual([{ col: 4, row: 4, cols: 2, rows: 2, zoom: 1 }, undefined]);
  expect(heard.filter(([, who]) => who !== undefined)).toEqual([]);
});
