// Drawing together, continued (the room is tests/support/drawingRoom.js's, as social-drawing.test.js's is): handing
// over, a host's reload and catching up after it, and then the cap on artists, the art and project someone's sent, the
// font, shapes and art layers.
import { test, expect, afterEach, vi } from 'vitest';
import { getActivePinia, setActivePinia } from 'pinia';
import { createApp, h, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp, loadImage, settle, PATIENT, wait } from '../support/app.js';
import { Host } from '@/social/hosting';
import { Watch } from '@/social/watching';
import { MOST_ARTISTS, useDrawingStore } from '@/store/DrawingStore';
import RoomPeople from '@/components/social/RoomPeople.vue';
import { HELD_FLOAT_MS } from '@/store/project/sharing';
import { useRoomStore } from '@/store/RoomStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { CHUNK_BYTES, MOST_PROJECT_BYTES, fontOnWire, packValue, unpackProject } from '@/social/wire';
import { CP437_BLOCKS, fontKey } from '@/lib/BitmapFont';
import { familyOf } from '@/lib/userFonts';
import { writeProject } from '@/document/projectIO';
import { Ledger, keptForWire, keptFromWire } from '@/document/ledger';
import { forgetRoomLedger, readRoomLedger } from '@/document/autosaveStore';
import { toastMessage } from '@/composables/useToast';
import { registerScript, unregisterScript } from '@/plugins/solvers';
import { config, passKey, passFor, toStop, stopAll, hosting, join, artist, char, painted, dab, quiet, allMatch, workspaceOf, stackOf, seat, shapesOf, sameShapes, withArtLayer } from '../support/drawingRoom.js';

afterEach(() => {
  stopAll();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Handing over. What RoomStore does on the server's new-host, for each side of it: a new Host in the chosen
// one's pinia with its own relay, everyone else's Watch dropped, and each met by the new Host as a new peer.
async function newHostIs(room, chosen, { planned, former = null } = {}) {
  const others = [...room.people.values()].filter((person) => person !== chosen);
  const next = { project: chosen.project, drawing: chosen.drawing, people: new Map(others.map((person) => [person.sub, person])) };
  next.host = new Host({
    config, passKey, roomId: 'room',
    send: async (msg) => {
      if (msg.type !== 'signal-to') return;
      await wait();
      next.people.get(msg.to)?.watch.signalFrom('host', msg.data);
    },
    ...chosen.drawing.hostCallbacks(),
  });
  next.host.onWatchers = (list) => chosen.drawing.peopleHere(list);
  chosen.watch.close();
  chosen.drawing.hosted(next.host, { me: () => chosen.sub });
  chosen.drawing.takeOver(next.host, { planned });
  chosen.drawing.hostingAgain({ tookOver: true });
  next.host.setRoom({ name: 'Night shift', welcome: '' });
  toStop.push(() => { chosen.drawing.close(); next.host.close(); }); // its hosting too: a sharing left running keeps its ledger as 'room' every 10 s, over a later test's
  for (const person of others) {
    person.watch.close();
    person.drawing.connection('lost');
    person.drawing.hostChanged({ planned });
    person.watch.send = async (msg) => { await wait(); next.host.signalFrom(person.sub, msg.data); };
  }
  if (former) {   // the old host, in the room again as an artist on a new Watch of its own
    room.host.close();
    const { project, drawing } = room;
    setActivePinia(room.pinia);
    const person = { sub: former, project, drawing };
    person.watch = new Watch({
      config, roomId: 'room', passKey,
      send: async (msg) => { await wait(); next.host.signalFrom(former, msg.data); },
      onRoom: () => {}, onArt: () => {}, onView: () => {},
      onState: (state) => drawing.connection(state),
      ...drawing.watchCallbacks(),
    });
    drawing.watching(person.watch, { me: () => former, roomId: 'room', roomName: () => 'Night shift' });
    drawing.becomeArtist();
    next.people.set(former, person);
    others.push(person);
    toStop.push(() => person.watch.close());
    next.former = person;
  }
  const listed = others.map((person) => person.sub);
  chosen.drawing.artistsNow(listed);
  for (const person of others) await next.host.peer(person.sub, await passFor(person.sub));
  await expect.poll(() => others.every((person) => person.watch.ready && !person.drawing.paused), PATIENT).toBe(true);
  return next;
}

// A planned handover from the host in `room` to `chosen`: over the channel, and then as the server answers.
async function plannedHandOver(room, chosen) {
  setActivePinia(room.pinia);
  const asked = room.drawing.makeHost(chosen.sub);
  await expect.poll(() => sentHandOver(room), PATIENT).toBe(chosen.sub);
  const next = await newHostIs(room, chosen, { planned: true, former: 'host' });
  await asked;
  return next;
}
const sentHandOver = (room) => room.socket?.find((msg) => msg.type === 'hand-over')?.to;

// A host whose socket's messages are kept.
async function hostingWithSocket(options) {
  const room = await hosting(options);
  room.socket = [];
  const send = room.host.send;
  room.host.send = (msg) => { room.socket.push(msg); return send(msg); };
  room.host.onWatchers = (list) => room.drawing.peopleHere(list);
  return room;
}

test('a planned handover keeps everyone\'s undo: undo after it still takes back only mine', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  bob.project.editCell(1, 1, { char: 'B' });
  bob.project.commitEdit();
  dab(bob.project, 9, 9);
  bob.project.commitEdit();
  await allMatch(room, ann, bob);

  const next = await plannedHandOver(room, ann);
  expect(ann.project.canUndo).toBe(true);
  expect(bob.project.canUndo).toBe(true);
  expect(room.project.canUndo).toBe(true);
  expect(ann.project._sharing.role).toBe('host');
  expect(room.project._sharing.role).toBe('artist');

  bob.project.undo();   // the dab
  await expect.poll(() => painted(ann.project, 9, 9), PATIENT).toEqual(null);
  bob.project.undo();
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe('A');
  ann.project.undo();   // on the new host: the ledger came with it
  await expect.poll(() => char(bob.project, 1, 1), PATIENT).toBe('H');
  room.project.undo();  // on the old host: now it asks the new one
  expect(char(room.project, 1, 1)).toBe('H');
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe(undefined);
  await expect.poll(() => char(room.project, 1, 1), PATIENT).toBe(undefined);
  await allMatch(next, bob, next.former);
});

test('after a planned handover, the old host\'s undo can\'t move the room\'s sliders', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.project.setSlider('brightness', 140);
  room.project.commitSliders();
  await expect.poll(() => ann.project.brightness, PATIENT).toBe(140);
  await plannedHandOver(room, ann);
  room.project.undo();
  expect(room.project.brightness).toBe(140);
});

// Cell data never goes into a room: an artist has none of the host's records, so a new host after a handover has none,
// and the old host keeps its own. Its undo of a record sends nothing while it hosts, and can't take one back after (its
// steps went at the handover).
test('after a planned handover, the new host has no cell data and the old host keeps its own', async () => {
  const kind = { id: 'mark', name: 'Mark', fields: [{ id: 'h', kind: 'slider', name: 'H', min: 0, max: 9, step: 1, default: 0 }], draw() {} };
  registerScript('jane.marks', 'h', { cellData: [kind] });
  try {
    const marked = { 'jane.marks': { mark: { edit: { '2,3': { h: 4 } } } } };
    const room = await hostingWithSocket({ before: (project) => expect(project.putCellData('plugin:jane.marks/mark', 'edit', { '2,3': { h: 4 } })).toBe(true) });
    const ann = await artist(room, 'ann');
    expect(ann.project.cellData).toEqual({});
    const { n } = room.project._ledger;
    room.project.undo(); // the host's own, which sends nothing
    await nextTick();
    expect(room.project.cellData).toEqual({});
    expect(room.project._ledger.n).toBe(n);
    room.project.redo();
    await nextTick();
    expect(room.project._ledger.n).toBe(n);
    await plannedHandOver(room, ann);
    expect(ann.project.cellData).toEqual({});
    room.project.undo();
    expect(room.project.cellData).toEqual(marked);
    // Asked by a host back from a reload, the old host's project leaves its records out.
    const answer = await room.project.catchUpFor({ has: null, epoch: null });
    expect(answer.kind).toBe('project');
    const parts = await unpackProject(answer.chunks, { mostBytes: MOST_PROJECT_BYTES });
    expect('cellData' in parts.settings).toBe(false);
  } finally {
    unregisterScript('jane.marks');
  }
});

// base, edit, L2 and L3: a stack whose ids aren't the first ones, as a drawing that lost a layer has.
function fourLayers(project) {
  const first = project.addLayer('cells', 'edit'), l2 = project.addLayer('cells', first), l3 = project.addLayer('cells', l2);
  project.deleteLayer(first);
  expect(project.layers.map((layer) => layer.id)).toEqual(['base', 'edit', 'L2', 'L3']);
  return [l2, l3];
}

test('a host hands over a four-layer room: the new host\'s stack and ledger match, and an artist\'s earlier stroke on L2 still undoes', async () => {
  const room = await hostingWithSocket();
  const [l2, l3] = fourLayers(room.project);
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  await expect.poll(() => bob.project.layerById(l3)?.kind, PATIENT).toBe('cells');
  bob.project.useLayer(l2);
  bob.project.editCell(1, 1, { char: 'B' });
  dab(bob.project, 9, 9);
  bob.project.commitEdit();
  room.project.useLayer(l3);
  room.project.editCell(1, 1, { char: 'H' });
  dab(room.project, 9, 9, '#0000ff');
  room.project.commitEdit();
  ann.project.editCell(2, 2, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann, bob);
  const ledger = keptForWire(room.project._ledger.kept()), stack = stackOf(room.project);

  const next = await plannedHandOver(room, ann);
  expect(ann.project._sharing.role).toBe('host');
  for (const page of [ann, bob, next.former]) expect(stackOf(page.project)).toEqual(stack);
  expect(ann.project.layers.map((layer) => layer.id)).toEqual(['base', 'edit', l2, l3]);
  expect(keptForWire(ann.project._ledger.kept())).toEqual(ledger);
  expect(bob.project.canUndo).toBe(true);

  bob.project.undo();   // his cell and dab on L2
  await expect.poll(() => ann.project.cellsOf(l2).get('1,1'), PATIENT).toBeUndefined();
  expect(ann.project.paintOf(l2).pixelAt(9, 9)).toBeNull();
  expect(ann.project.cellsOf(l3).get('1,1')?.char).toBe('H');
  room.project.undo();   // the old host's on L3, asked of the new one
  await expect.poll(() => ann.project.cellsOf(l3).get('1,1'), PATIENT).toBeUndefined();
  expect(ann.project.cellsOf('edit').get('2,2')?.char).toBe('A');
  await allMatch(next, bob, next.former);
});

test('a sudden handover keeps all the drawing, empties undo and shows the notice', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  bob.project.editCell(2, 2, { char: 'B' });
  bob.project.commitEdit();
  dab(room.project, 5, 5);
  room.project.commitEdit();
  await allMatch(room, ann, bob);
  const n = ann.project._sharing.pending.n;
  ann.drawing.connection('lost');
  bob.drawing.connection('lost');
  room.host.close();
  room.people.delete('ann');

  const next = await newHostIs(room, ann, { planned: false });
  expect(ann.project._ledger.n).toBe(n);   // the numbering goes on
  expect(ann.project._ledger.sum).toBe(ann.project.editLayerSum());
  expect(ann.project.canUndo).toBe(false);
  expect(bob.project.canUndo).toBe(false);
  expect(bob.drawing.notice).toMatch(/undo history has reset/i);
  expect(ann.drawing.notice).toMatch(/undo history has reset/i);
  expect(char(bob.project, 1, 1)).toBe('A');
  expect(painted(bob.project, 5, 5)).toEqual(painted(ann.project, 5, 5));

  bob.project.editCell(3, 3, { char: 'C' });
  bob.project.commitEdit();
  await expect.poll(() => char(ann.project, 3, 3), PATIENT).toBe('C');
  bob.project.undo();
  await expect.poll(() => char(ann.project, 3, 3), PATIENT).toBe(undefined);
  await allMatch(next, bob);
});

test('an unnumbered stroke is sent again after a handover, and lands', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  await allMatch(room, ann, bob);
  room.host.close();   // the host's gone, and these never reach it
  ann.drawing.connection('lost');
  bob.drawing.connection('lost');
  ann.project._paused = bob.project._paused = false;
  ann.project.editCell(1, 1, { char: 'a' });
  ann.project.commitEdit();
  bob.project.editCell(1, 1, { char: 'b' });
  bob.project.commitEdit();
  dab(ann.project, 9, 9);
  ann.project.commitEdit();
  bob.project.editCell(2, 2, { char: 'c' });
  bob.project.commitEdit();
  expect(bob.project._sharing.pending.size).toBe(2);

  room.people.delete('ann');
  const next = await newHostIs(room, ann, { planned: false });
  next.project.flushHeard();   // bob's strokes can be numbered already, their cells waiting for the next frame
  expect(next.project._ledger.sum).toBe(next.project.editLayerSum());
  await expect.poll(() => bob.project._sharing.pending.size, PATIENT).toBe(0);
  expect(char(bob.project, 2, 2)).toBe('c');
  await expect.poll(() => char(ann.project, 2, 2), PATIENT).toBe('c');
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe('b');   // whichever landed last, the same on both
  await allMatch(next, bob);
});

test('a float an artist still holds goes once after a handover', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  await allMatch(room, ann, bob);
  const sent = [];
  const { send } = bob.project._sharing;
  bob.project._sharing.send = (msg) => { sent.push(msg); return send(msg); };
  bob.project._floating = true;
  bob.project.beginEdit();
  bob.project.editCell(4, 4, { char: 'f' });
  bob.project.commitEdit();
  expect(bob.project._sharing.held).toBeTruthy();
  ann.drawing.connection('lost');
  bob.drawing.connection('lost');
  room.host.close();
  room.people.delete('ann');

  const next = await newHostIs(room, ann, { planned: false });
  expect(sent.filter((msg) => msg.t === 'change')).toEqual([]);
  bob.project._floating = false;
  bob.project.commitPending();   // placed
  await expect.poll(() => char(ann.project, 4, 4), PATIENT).toBe('f');
  await expect.poll(() => bob.project._sharing.pending.size, PATIENT).toBe(0);
  expect(sent.filter((msg) => msg.t === 'change').length).toBe(1);
  await allMatch(next, bob);
});

test('if the room ends, an unnumbered stroke is dropped and the last agreed picture stays', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  room.host.close();
  ann.drawing.connection('lost');
  ann.project._paused = false;
  ann.project.editCell(1, 1, { char: 'x' });
  ann.project.commitEdit();
  ann.project.editCell(2, 2, { char: 'y' });
  ann.project.commitEdit();
  expect(char(ann.project, 1, 1)).toBe('x');

  ann.drawing.close();
  expect(char(ann.project, 1, 1)).toBe('A');
  expect(char(ann.project, 2, 2)).toBe(undefined);
});

test('a handover the new host never acknowledges leaves the old host hosting', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.host.handOverWithinMs = 200;
  ann.watch.onHandOver = () => {};   // never answers
  const asked = room.drawing.makeHost('ann');
  await wait();
  expect(room.drawing.paused).toBe(true);
  ann.project.editCell(1, 1, { char: 'A' });   // waits while the host isn't numbering
  ann.project.commitEdit();
  expect(await asked).toBe(false);
  expect(sentHandOver(room)).toBe(undefined);
  expect(room.drawing.paused).toBe(false);
  expect(room.project._sharing.role).toBe('host');
  await expect.poll(() => char(room.project, 1, 1), PATIENT).toBe('A');
  room.project.editCell(2, 2, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
});

test('a paused host changes nothing in the stack, and numbers nothing', async () => {
  const room = await hosting();
  const layer = room.project.addLayer('cells', 'edit');
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.project.layerById(layer)?.kind, PATIENT).toBe('cells');
  const stack = stackOf(room.project), n = room.project._ledger.n;
  room.project.setPaused(true);
  expect(room.project.renameLayer(layer, 'Ink')).toBeFalsy();
  expect(room.project.addLayer('cells', 'edit')).toBeFalsy();
  expect(room.project.duplicateLayer(layer)).toBeFalsy();
  expect(room.project.moveLayer(layer, 1)).toBeFalsy();
  expect(room.project.deleteLayer(layer)).toBeFalsy();
  expect(stackOf(room.project)).toEqual(stack);
  expect(room.project._ledger.n).toBe(n);
  room.project.setPaused(false);
  await allMatch(room, ann);
  expect(stackOf(ann.project)).toEqual(stack);
});

test('an artist\'s layer-op held through a hand-over that fails is done once the host goes on', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.host.handOverWithinMs = 200;
  ann.watch.onHandOver = () => {};   // never answers
  const asked = room.drawing.makeHost('ann');
  await wait();
  expect(room.drawing.paused).toBe(true);
  setActivePinia(ann.pinia);
  ann.project.renameLayer('edit', 'Ink');   // held while the host isn't numbering
  expect(await asked).toBe(false);
  for (const page of [room, ann]) await expect.poll(() => page.project.layerById('edit').name, PATIENT).toBe('Ink');
  await allMatch(room, ann);
});

test('a hand-over the server never answers leaves the old host hosting too', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.host.serverAnswersWithinMs = 200;
  expect(await room.drawing.makeHost('ann')).toBe(false);
  expect(sentHandOver(room)).toBe('ann');
  expect(room.project._sharing.role).toBe('host');
  expect(room.drawing.paused).toBe(false);
  // Later, the same artist picked with what's on it, stale: it starts from Pending, not what it was handed.
  room.project.editCell(2, 2, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
  const n = ann.project._sharing.pending.n;
  room.host.close();
  ann.drawing.connection('lost');
  room.people.delete('ann');
  await newHostIs(room, ann, { planned: true });
  expect(ann.project._ledger.n).toBe(n);
  expect(ann.project._ledger.sum).toBe(ann.project.editLayerSum());
});

test('the ledger\'s record survives a reload: what it holds comes back, undo works, and the document catches up from its tail', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
  const documentN = room.project._ledger.n;
  const oldCells = room.project.editCells;
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  room.project.editCell(2, 2, { char: 'I' });
  room.project.commitEdit();
  await allMatch(room, ann);
  await room.project.keepLedger();
  const row = await readRoomLedger('room');
  expect(row.documentId).toBe(room.project.documentId);
  expect(row.kept.n).toBe(room.project._ledger.n);
  expect(row.kept.stacks.strokes instanceof Map).toBe(true);

  // What a reload leaves: the document as autosave last had it, nothing else.
  const { project } = room;
  const n = project._ledger.n, sum = project._ledger.sum;
  room.host.close();
  project.stopSharing();
  project.clearHistory();
  project.editCells = oldCells;
  project._documentN = documentN;
  project.restoreLedger(row, 'host');
  expect(project._ledger.n).toBe(n);
  expect(project._ledger.sum).toBe(sum);
  expect(char(project, 1, 1)).toBe('A');
  expect(char(project, 2, 2)).toBe('I');
  expect(project.canUndo).toBe(true);
  project._by = 'host';
  project.undo();
  expect(char(project, 2, 2)).toBe(undefined);
  project.undo();
  expect(char(project, 1, 1)).toBe('A');   // not ann's, whatever's under it
  project.redo();   // back in its place: under ann's, drawn since
  expect(char(project, 1, 1)).toBe('A');
  project.redo();
  expect(char(project, 2, 2)).toBe('I');
  await forgetRoomLedger('room');
  expect(await readRoomLedger('room')).toBe(null);
});

test('a keep asked for while one is writing writes after it, so what autosave waits for is never behind the document', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
  // The timer's keep has read the ledger and is writing it when a change lands and autosave asks for its own.
  const read = new Promise((resolve) => {
    const kept = room.project._ledger.kept;
    room.project._ledger.kept = function () {
      this.kept = kept;
      resolve();
      return kept.call(this);
    };
  });
  const timers = room.project.keepLedger();
  await read;
  const n = room.project._ledger.n;
  room.project.editCell(2, 2, { char: 'I' });
  room.project.commitEdit();
  room.project.flushHeard();
  expect(room.project._ledger.n).toBeGreaterThan(n);
  await room.project.keepLedger();
  expect((await readRoomLedger('room')).kept.n).toBe(room.project._ledger.n);
  await timers;
  expect((await readRoomLedger('room')).kept.n).toBe(room.project._ledger.n);
  await forgetRoomLedger('room');
});

// A stroke to a layer deleted in the room, drawn before its artist heard, is dropped quietly (takeFromArtist: numbered with
// nothing left on it), not refused with the project sent again. The host remembers the deleted layers from the tail's layers
// messages, so a reload and a handover remember them too.
const lateStroke = (layer) => ({ t: 'change', stroke: 'late', cells: [[`${layer}:2,2`, { char: 'A' }]], runs: [] });

test('a stroke to a layer deleted before the host reloaded is dropped quietly, not refused', async () => {
  const room = await hostingWithSocket();
  const layer = room.project.addLayer('cells', 'edit');
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.project.layerById(layer)?.kind, PATIENT).toBe('cells');
  setActivePinia(room.pinia);
  expect(room.project.deleteLayer(layer)).toBe(true);
  await allMatch(room, ann);
  await room.project.keepLedger();
  const row = await readRoomLedger('room');
  const { project } = room;
  room.host.close();
  project.stopSharing();
  project.clearHistory();
  project._documentN = project._ledger.n;
  expect(project.restoreLedger(row, 'host')).toBe(true);
  project.startSharing({ send: () => {}, role: 'host', me: 'host' });
  const numbered = project.takeFromArtist('ann', lateStroke(layer));
  expect(numbered).toBeTruthy();
  expect(numbered.cells).toEqual([]);
  expect(project.takeFromArtist('ann', lateStroke('L9'))).toBe(null); // a layer the room never had is still refused
  await forgetRoomLedger('room');
});

test('a stroke to a layer deleted before a handover is dropped quietly by the new host, not refused', async () => {
  const room = await hostingWithSocket();
  const layer = room.project.addLayer('cells', 'edit');
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  await expect.poll(() => ann.project.layerById(layer)?.kind && bob.project.layerById(layer)?.kind, PATIENT).toBe('cells');
  setActivePinia(room.pinia);
  expect(room.project.deleteLayer(layer)).toBe(true);
  await allMatch(room, ann, bob);
  const next = await plannedHandOver(room, ann);
  setActivePinia(ann.pinia);
  const numbered = ann.project.takeFromArtist('bob', lateStroke(layer));
  expect(numbered).toBeTruthy();
  expect(numbered.cells).toEqual([]);
  await allMatch(next, bob, next.former);
});

test('a kept ledger whose tail can\'t reach the document starts its stacks over, and says the undo is gone', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
  await room.project.keepLedger();
  const row = await readRoomLedger('room');
  const { project } = room;
  room.host.close();
  project.stopSharing();
  project.clearHistory();
  project._documentN = null;
  expect(project.restoreLedger(row, 'host')).toBe(false);
  expect(project.canUndo).toBe(false);
  expect(project._ledger.n).toBe(-1);
  await forgetRoomLedger('room');
});

test('a ledger crosses a channel whole: shared arrays stay shared, and it undoes and redoes the same', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  dab(room.project, 3, 3);
  room.project.commitEdit();
  dab(ann.project, 3, 3, '#0000ff');
  ann.project.commitEdit();
  room.project.editCell(5, 5, { char: 'Z' });
  room.project.commitEdit();
  room.project.undo();
  await allMatch(room, ann);
  const kept = room.project._ledger.kept();
  const back = keptFromWire(JSON.parse(JSON.stringify(keptForWire(kept))));
  expect(back.n).toBe(kept.n);
  expect(back.stacks.bytes).toBe(kept.stacks.bytes);
  const tile = [...back.stacks.tiles.values()][0];
  for (const entry of tile.entries) expect(back.stacks.strokes.get(entry.stroke).paint.get('0,0')).toBe(entry.px);
  const { readCell, readTile } = room.project._ledger;
  const ledger = Ledger.restore(back, { readCell, readTile, mostBytes: CHUNK_BYTES });
  expect(ledger.undo('ann', [...back.stacks.strokes.values()].find((r) => r.by === 'ann').id).runs.length).toBeGreaterThan(0);
  expect(ledger.redo('host', [...back.stacks.strokes.values()].find((r) => r.undone && r.by === 'host').id).cells).toEqual([['5,5', expect.objectContaining({ char: 'Z' })]]);
});

// The ledger is kept on its own timer, so it can be ahead of the autosaved document by a delete: the reload lands it on the
// picture from the tail before sharing starts, and the room resumes.
test('a host reloaded with a delete of a layer with something on it in the kept tail resumes the room', async () => {
  const room = await hostingWithSocket();
  const layer = room.project.addLayer('cells', 'edit');
  room.project.useLayer(layer);
  room.project.typeAt(5, 5, 'H', { fg: '#00ff00' });
  dab(room.project, 8, 8);
  room.project.commitEdit();
  room.project.useLayer('edit');
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.project.cellsOf(layer).get('5,5')?.char, PATIENT).toBe('H');
  await allMatch(room, ann);
  const documentN = room.project._ledger.n, layersBefore = room.project.layers, dataBefore = room.project._layerData.get(layer);
  expect(room.project.deleteLayer(layer)).toBe(true);
  await expect.poll(() => ann.project.layerById(layer), PATIENT).toBeUndefined();
  await room.project.keepLedger();
  const row = await readRoomLedger('room');

  // The host reloads: the document as autosave last had it, with the layer, and the ledger past its delete.
  room.host.close();
  ann.drawing.connection('lost');
  room.drawing.close();
  setActivePinia(room.pinia);
  room.project.layers = layersBefore;
  room.project._layerData.set(layer, dataBefore);
  room.project._documentN = documentN;
  const again = new Host({
    config, passKey, roomId: 'room',
    send: async (msg) => {
      if (msg.type !== 'signal-to') return;
      await wait();
      ann.watch.signalFrom('host', msg.data);
    },
    ...room.drawing.hostCallbacks(),
  });
  room.drawing.hosted(again, { me: () => 'host' });
  again.setRoom({ name: 'Night shift', welcome: '' });
  toStop.push(() => again.close());
  ann.watch.send = async (msg) => { await wait(); again.signalFrom('ann', msg.data); };
  room.drawing.resumeHosting({ artists: ['ann'], invited: [] }, row);
  room.drawing.hostingAgain();
  expect(room.project.layerById(layer)).toBeUndefined();
  expect(room.project._sharing?.role).toBe('host');
  await again.peer('ann', await passFor('ann'));
  await expect.poll(() => room.drawing.paused, PATIENT).toBe(false);
  await expect.poll(() => ann.drawing.paused, PATIENT).toBe(false);
  ann.project.typeAt(6, 6, 'N', { fg: '#00ff00' });
  ann.project.commitEdit();
  await expect.poll(() => char(room.project, 6, 6), PATIENT).toBe('N');
  await allMatch({ project: room.project }, ann);
  await forgetRoomLedger('room');
});

// A reload as autosave and the room's record bring it back (useAutosave, RoomStore.resume): the document written in its stack
// form and opened on a page of its own, and the ledger as it was kept.
test('a host reloads a four-layer room: the stack and ids come back, artists\' stacks don\'t change, and undo of an earlier stroke on L3 still works', async () => {
  const room = await hostingWithSocket();
  const [l2, l3] = fourLayers(room.project);
  room.project.renameLayer(l3, 'Lettering');
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.project.layerById(l3)?.name, PATIENT).toBe('Lettering');
  ann.project.useLayer(l3);
  ann.project.editCell(4, 4, { char: 'A' });
  dab(ann.project, 12, 12);
  ann.project.commitEdit();
  room.project.useLayer(l2);
  room.project.editCell(4, 4, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
  const old = room.project, stack = stackOf(old), annStack = stackOf(ann.project), documentId = old.documentId;
  const ledgerN = old.documentNumber();
  const rest = await (await writeProject({ ...(await old.projectParts()), imageBuffer: new ArrayBuffer(0) })).arrayBuffer();
  const saved = { record: { rest, filename: old.filename, fileExt: old.fileExt, ledgerN }, imageBuffer: old.imageBuffer };
  await old.keepLedger();
  const row = await readRoomLedger('room');

  room.host.close();
  ann.drawing.connection('lost');
  room.drawing.close();
  const { project } = await createTestApp();
  const drawing = useDrawingStore();
  project._documentN = ledgerN;
  await project.restoreDocument(saved, { documentId });
  project._ledger.n = ledgerN;
  expect(stackOf(project)).toEqual(stack);
  const again = new Host({
    config, passKey, roomId: 'room',
    send: async (msg) => {
      if (msg.type !== 'signal-to') return;
      await wait();
      ann.watch.signalFrom('host', msg.data);
    },
    ...drawing.hostCallbacks(),
  });
  drawing.hosted(again, { me: () => 'host' });
  again.setRoom({ name: 'Night shift', welcome: '' });
  toStop.push(() => { drawing.close(); again.close(); });
  ann.watch.send = async (msg) => { await wait(); again.signalFrom('ann', msg.data); };
  drawing.resumeHosting({ artists: ['ann'], invited: [] }, row);
  drawing.hostingAgain();
  await again.peer('ann', await passFor('ann'));
  await expect.poll(() => drawing.paused, PATIENT).toBe(false);
  await expect.poll(() => ann.drawing.paused, PATIENT).toBe(false);
  expect(stackOf(project)).toEqual(stack);
  expect(stackOf(ann.project)).toEqual(annStack);
  expect(project.canUndo).toBe(true);
  expect(ann.project.canUndo).toBe(true);

  ann.project.undo();   // her cell and dab on L3
  await expect.poll(() => project.cellsOf(l3).get('4,4'), PATIENT).toBeUndefined();
  expect(project.paintOf(l3).pixelAt(12, 12)).toBeNull();
  expect(project.cellsOf(l2).get('4,4')?.char).toBe('H');
  await allMatch({ project }, ann);
  await forgetRoomLedger('room');
});

test('a host back with no way to know joins the artists\' ahead of it: it catches up by their tail, and no stroke goes', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
  const behind = room.project._ledger.kept(), behindCells = room.project.editCells;
  const row = { documentId: room.project.documentId, kept: structuredClone(behind) };
  ann.project.editCell(2, 2, { char: 'A' });
  ann.project.commitEdit();
  await expect.poll(() => quiet(ann), PATIENT).toBe(true);
  room.project.flushHeard();

  // The host reloads: the ledger and the document as of before ann's stroke, and ann reconnects.
  room.host.close();
  ann.drawing.connection('lost');
  room.drawing.close();
  setActivePinia(room.pinia);
  room.project.editCells = behindCells;
  room.project._documentN = behind.n;
  const again = new Host({
    config, passKey, roomId: 'room',
    send: async (msg) => {
      if (msg.type !== 'signal-to') return;
      await wait();
      ann.watch.signalFrom('host', msg.data);
    },
    ...room.drawing.hostCallbacks(),
  });
  room.drawing.hosted(again, { me: () => 'host' });
  again.setRoom({ name: 'Night shift', welcome: '' });
  toStop.push(() => again.close());
  ann.watch.send = async (msg) => { await wait(); again.signalFrom('ann', msg.data); };
  room.drawing.resumeHosting({ artists: ['ann'], invited: [] }, row);
  room.drawing.hostingAgain();
  expect(room.drawing.paused).toBe(true);
  expect(char(room.project, 2, 2)).toBe(undefined);
  await again.peer('ann', await passFor('ann'));

  await expect.poll(() => char(room.project, 2, 2), PATIENT).toBe('A');
  await expect.poll(() => room.drawing.paused, PATIENT).toBe(false);
  await expect.poll(() => ann.drawing.paused, PATIENT).toBe(false);
  expect(room.project.canUndo).toBe(true);
  ann.project.undo();
  await expect.poll(() => char(room.project, 2, 2), PATIENT).toBe(undefined);
  await allMatch({ project: room.project }, ann);
});

test('a host catching up by an artist\'s tail with a delete of a layer with something on it ends matching', async () => {
  const room = await hostingWithSocket();
  const layer = room.project.addLayer('cells', 'edit');
  room.project.useLayer(layer);
  room.project.typeAt(5, 5, 'H', { fg: '#00ff00' });
  dab(room.project, 8, 8);
  room.project.commitEdit();
  room.project.useLayer('edit');
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.project.cellsOf(layer).get('5,5')?.char, PATIENT).toBe('H');
  await allMatch(room, ann);
  const behind = room.project._ledger.kept(), behindLayers = room.project.layers, behindData = room.project._layerData.get(layer);
  const row = { documentId: room.project.documentId, kept: structuredClone(behind) };
  setActivePinia(ann.pinia);
  ann.project.deleteLayer(layer);
  await expect.poll(() => ann.project.layerById(layer), PATIENT).toBeUndefined();
  ann.project.typeAt(2, 2, 'A', { fg: '#00ff00' });
  ann.project.commitEdit();
  await expect.poll(() => quiet(ann), PATIENT).toBe(true);
  room.project.flushHeard();

  // The host reloads: the ledger and the document as of before the delete, and ann reconnects.
  room.host.close();
  ann.drawing.connection('lost');
  room.drawing.close();
  setActivePinia(room.pinia);
  room.project.layers = behindLayers;
  room.project._layerData.set(layer, behindData);
  room.project.editCells = new Map();
  room.project._documentN = behind.n;
  const again = new Host({
    config, passKey, roomId: 'room',
    send: async (msg) => {
      if (msg.type !== 'signal-to') return;
      await wait();
      ann.watch.signalFrom('host', msg.data);
    },
    ...room.drawing.hostCallbacks(),
  });
  room.drawing.hosted(again, { me: () => 'host' });
  again.setRoom({ name: 'Night shift', welcome: '' });
  toStop.push(() => again.close());
  ann.watch.send = async (msg) => { await wait(); again.signalFrom('ann', msg.data); };
  const caughtUp = vi.spyOn(room.project, 'takeCatchUp');
  room.drawing.resumeHosting({ artists: ['ann'], invited: [] }, row);
  room.drawing.hostingAgain();
  await again.peer('ann', await passFor('ann'));

  await expect.poll(() => char(room.project, 2, 2), PATIENT).toBe('A');
  await expect.poll(() => room.drawing.paused, PATIENT).toBe(false);
  expect(caughtUp.mock.calls.map(([answer]) => answer.kind)).toEqual(['tail']);
  expect(room.project.layerById(layer)).toBeUndefined();
  await allMatch({ project: room.project }, ann);
});

test('a host catching up by an artist\'s tail that deletes a layer and adds one with its id keeps the later stroke\'s undo', async () => {
  const room = await hostingWithSocket();
  const layer = room.project.addLayer('cells', 'edit');
  room.project.useLayer(layer);
  room.project.typeAt(5, 5, 'H', { fg: '#00ff00' });
  room.project.commitEdit();
  room.project.useLayer('edit');
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.project.cellsOf(layer).get('5,5')?.char, PATIENT).toBe('H');
  await allMatch(room, ann);
  const behind = room.project._ledger.kept(), behindLayers = room.project.layers, behindData = room.project._layerData.get(layer);
  const row = { documentId: room.project.documentId, kept: structuredClone(behind) };
  setActivePinia(ann.pinia);
  ann.project.deleteLayer(layer);
  await expect.poll(() => ann.project.layerById(layer), PATIENT).toBeUndefined();
  workspaceOf(ann).pickLayer('edit');
  ann.project.addLayer('cells', 'edit');
  await expect.poll(() => ann.project.layerById(layer)?.kind, PATIENT).toBe('cells');   // the same id, a new layer
  expect(ann.project.editId).toBe(layer);
  ann.project.typeAt(5, 5, 'A', { fg: '#00ff00' });
  ann.project.commitEdit();
  await expect.poll(() => quiet(ann), PATIENT).toBe(true);
  room.project.flushHeard();

  // The host reloads: the ledger and the document as of before the delete, and ann reconnects.
  room.host.close();
  ann.drawing.connection('lost');
  room.drawing.close();
  setActivePinia(room.pinia);
  room.project.layers = behindLayers;
  room.project._layerData.set(layer, behindData);
  room.project._documentN = behind.n;
  const again = new Host({
    config, passKey, roomId: 'room',
    send: async (msg) => {
      if (msg.type !== 'signal-to') return;
      await wait();
      ann.watch.signalFrom('host', msg.data);
    },
    ...room.drawing.hostCallbacks(),
  });
  room.drawing.hosted(again, { me: () => 'host' });
  again.setRoom({ name: 'Night shift', welcome: '' });
  toStop.push(() => again.close());
  ann.watch.send = async (msg) => { await wait(); again.signalFrom('ann', msg.data); };
  const caughtUp = vi.spyOn(room.project, 'takeCatchUp');
  room.drawing.resumeHosting({ artists: ['ann'], invited: [] }, row);
  room.drawing.hostingAgain();
  await again.peer('ann', await passFor('ann'));

  await expect.poll(() => room.project.cellsOf(layer).get('5,5')?.char, PATIENT).toBe('A');
  await expect.poll(() => room.drawing.paused, PATIENT).toBe(false);
  expect(caughtUp.mock.calls.map(([answer]) => answer.kind)).toEqual(['tail']);
  await allMatch({ project: room.project }, ann);
  ann.project.undo();
  await expect.poll(() => room.project.cellsOf(layer).get('5,5'), PATIENT).toBeUndefined();
  await allMatch({ project: room.project }, ann);
});

test('a host catching up by an artist\'s tail takes the stack in it, and a stroke on the layer it adds', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
  const behind = room.project._ledger.kept(), behindCells = room.project.editCells, behindLayers = room.project.layers;
  const row = { documentId: room.project.documentId, kept: structuredClone(behind) };
  workspaceOf(ann).pickLayer('edit');
  ann.project.addLayer('cells', 'edit');
  await expect.poll(() => ann.project.layers.length, PATIENT).toBe(3);
  const added = ann.project.layers[2].id;
  expect(ann.project.editId).toBe(added);
  ann.project.typeAt(2, 2, 'A', { fg: '#00ff00' });
  ann.project.commitEdit();
  await expect.poll(() => quiet(ann), PATIENT).toBe(true);
  room.project.flushHeard();

  // The host reloads: the ledger and the document as of before ann's layer, and ann reconnects.
  room.host.close();
  ann.drawing.connection('lost');
  room.drawing.close();
  setActivePinia(room.pinia);
  room.project.layers = behindLayers;
  room.project._layerData.delete(added);
  room.project.editCells = behindCells;
  room.project._documentN = behind.n;
  const again = new Host({
    config, passKey, roomId: 'room',
    send: async (msg) => {
      if (msg.type !== 'signal-to') return;
      await wait();
      ann.watch.signalFrom('host', msg.data);
    },
    ...room.drawing.hostCallbacks(),
  });
  room.drawing.hosted(again, { me: () => 'host' });
  again.setRoom({ name: 'Night shift', welcome: '' });
  toStop.push(() => again.close());
  ann.watch.send = async (msg) => { await wait(); again.signalFrom('ann', msg.data); };
  room.drawing.resumeHosting({ artists: ['ann'], invited: [] }, row);
  room.drawing.hostingAgain();
  await again.peer('ann', await passFor('ann'));

  await expect.poll(() => room.project.cellsOf(added).get('2,2')?.char, PATIENT).toBe('A');
  await expect.poll(() => room.drawing.paused, PATIENT).toBe(false);
  expect(stackOf(room.project)).toEqual(stackOf(ann.project));
  expect(room.project._ledger.tail.items.some((item) => item.t === 'layers')).toBe(true);
  await allMatch({ project: room.project }, ann);
});

test('a host whose kept ledger doesn\'t reach takes the artist\'s agreed picture, without what the artist hasn\'t had numbered', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
  ann.project.editCell(2, 2, { char: 'A' });
  ann.project.commitEdit();
  await expect.poll(() => quiet(ann), PATIENT).toBe(true);
  room.project.flushHeard();
  const beforeCells = new Map();

  room.host.close();
  ann.drawing.connection('lost');
  ann.project._paused = false;
  ann.project.editCell(3, 3, { char: 'w' });   // not numbered: it goes out when the host's back
  ann.project.commitEdit();
  ann.project._paused = true;
  room.drawing.close();
  setActivePinia(room.pinia);
  room.project.editCells = beforeCells;
  room.project._documentN = null;
  const again = new Host({
    config, passKey, roomId: 'room',
    send: async (msg) => {
      if (msg.type !== 'signal-to') return;
      await wait();
      ann.watch.signalFrom('host', msg.data);
    },
    ...room.drawing.hostCallbacks(),
  });
  room.drawing.hosted(again, { me: () => 'host' });
  again.setRoom({ name: 'Night shift', welcome: '' });
  toStop.push(() => again.close());
  ann.watch.send = async (msg) => { await wait(); again.signalFrom('ann', msg.data); };
  room.drawing.resumeHosting({ artists: ['ann'], invited: [] }, null);
  room.drawing.hostingAgain();
  await again.peer('ann', await passFor('ann'));

  await expect.poll(() => char(room.project, 1, 1), PATIENT).toBe('H');
  await expect.poll(() => char(room.project, 2, 2), PATIENT).toBe('A');
  await expect.poll(() => char(room.project, 3, 3), PATIENT).toBe('w');
  await expect.poll(() => room.drawing.notice, PATIENT).toMatch(/undo history has reset/i);
  await expect.poll(() => ann.drawing.notice, PATIENT).toMatch(/undo history has reset/i);
  expect(room.drawing.notice).not.toContain('host changed');   // the host only reloaded
  expect(ann.drawing.notice).not.toContain('host changed');
  await allMatch({ project: room.project }, ann);
  expect(char(ann.project, 3, 3)).toBe('w');
});

// The host's channels outlive its socket, so artists can reach new-host at different numbers.
const heardOnly = (person, ...messages) => {
  for (const message of messages) person.project.hearDrawing(message);
  person.project.flushHeard();
};
const cellChange = (n, stroke, cell, char) => ({ t: 'numbered', n, by: 'dan', stroke, cells: [[cell, { char }]], runs: [] });

test('a new host hears who\'s ahead before it numbers anything: artists at different numbers keep every stroke', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob'), cid = await artist(room, 'cid');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann, bob, cid);
  const n = ann.project._sharing.pending.n;
  for (const person of [ann, bob, cid]) person.drawing.connection('lost');
  room.host.close();
  room.people.delete('ann');
  const one = cellChange(n + 1, 'b1', '5,5', 'B'), two = cellChange(n + 2, 'c1', '6,6', 'C');
  heardOnly(bob, one);
  heardOnly(cid, one, two);
  ann.project._paused = false;
  ann.project.editCell(7, 7, { char: 'A' });   // no number yet
  ann.project.commitEdit();
  ann.project._paused = true;

  const next = await newHostIs(room, ann, { planned: false });
  await expect.poll(() => ann.project._ledger.n, PATIENT).toBe(n + 3);
  await allMatch(next, bob, cid);
  for (const person of [ann, bob, cid]) {
    expect(char(person.project, 5, 5)).toBe('B');
    expect(char(person.project, 6, 6)).toBe('C');
    expect(char(person.project, 7, 7)).toBe('A');
  }
});

test('a new host that didn\'t take the old ledger tells artists undo starts over, even on a planned handover', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  bob.project.editCell(2, 2, { char: 'B' });
  bob.project.commitEdit();
  room.project.editCell(3, 3, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann, bob);
  expect(bob.project.canUndo).toBe(true);
  expect(room.project.canUndo).toBe(true);
  room.people.delete('ann');

  const next = await newHostIs(room, ann, { planned: true, former: 'host' });   // the ledger never came
  await expect.poll(() => bob.project.canUndo, PATIENT).toBe(false);
  expect(bob.drawing.notice).toMatch(/undo history has reset/i);
  await expect.poll(() => next.former.project.canUndo, PATIENT).toBe(false);   // the old host's own undo too
});

test('a host back from a reload with no ledger tells artists undo starts over', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  ann.project.editCell(2, 2, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  expect(ann.project.canUndo).toBe(true);
  room.host.close();
  ann.drawing.connection('lost');
  const documentN = room.project._ledger.n;
  room.drawing.close();
  setActivePinia(room.pinia);
  room.project._documentN = documentN;
  const again = new Host({
    config, passKey, roomId: 'room',
    send: async (msg) => {
      if (msg.type !== 'signal-to') return;
      await wait();
      ann.watch.signalFrom('host', msg.data);
    },
    ...room.drawing.hostCallbacks(),
  });
  room.drawing.hosted(again, { me: () => 'host' });
  again.setRoom({ name: 'Night shift', welcome: '' });
  toStop.push(() => again.close());
  ann.watch.send = async (msg) => { await wait(); again.signalFrom('ann', msg.data); };
  room.drawing.resumeHosting({ artists: ['ann'], invited: [] }, null);
  room.drawing.hostingAgain();
  await again.peer('ann', await passFor('ann'));
  await expect.poll(() => ann.project.canUndo, PATIENT).toBe(false);
  expect(ann.drawing.notice).toMatch(/undo history has reset/i);
});

test('a hand-over that isn\'t what a ledger could be is refused, whatever part of it is wrong', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.project.editCell(1, 1, { char: 'H' });
  dab(room.project, 5, 5);
  room.project.commitEdit();
  dab(room.project, 5, 5);
  room.project.commitEdit();
  room.project.undo();
  dab(room.project, 9, 9);
  room.project.commitEdit();
  await allMatch(room, ann);
  const plain = () => keptForWire(room.project._ledger.kept());
  const read = async (wire) => ann.project.readHandOver(await packValue(JSON.parse(JSON.stringify(wire))));

  expect(plain().strokes.length).toBeGreaterThan(1);
  expect(plain().tiles.length).toBeGreaterThan(0);
  expect(await read(plain())).not.toBe(null);
  expect(await read({ ...plain(), tail: [null] })).not.toBe(null);   // the sender's tail isn't used at all

  const live = (wire) => wire.strokes.find((stroke) => !stroke.undone && stroke.paint.length);
  // A cell's key, or a tile's name, said as another everywhere it's said: what a ledger on that layer would hold.
  const onLayer = (to, from = '1,1') => (w) => {
    for (const stroke of w.strokes) for (const list of [stroke.cells, stroke.paint]) for (const each of list) if (each[0] === from) each[0] = to;
    for (const each of [...w.cells, ...w.tiles]) if (each[0] === from) each[0] = to;
  };
  const bad = {
    'a cell on the bottom': onLayer('base:1,1'),
    'a cell on a layer not in the stack': onLayer('L9:1,1'),
    'a cell on the edit layer by another name': onLayer('edit:1,1'),
    'paint on the bottom': onLayer('base:0,0', '0,0'),
    'paint on a layer not in the stack': onLayer('L9:0,0', '0,0'),
    'paint on the edit layer by another name': onLayer('edit:0,0', '0,0'),
    'no number': (w) => { w.n = 'x'; },
    'a negative number': (w) => { w.n = -2; },
    'no epoch': (w) => { w.epoch = null; },
    'a sum that isn\'t': (w) => { w.sum = 'x'; },
    'strokes that aren\'t': (w) => { w.strokes = 'x'; },
    'a stroke that isn\'t': (w) => { w.strokes.push(null); },
    'a stroke with no id': (w) => { w.strokes[0].id = 7; },
    'a stroke with no author': (w) => { w.strokes[0].by = null; },
    'a stroke\'s bytes': (w) => { w.strokes[0].bytes = -1; },
    'a stroke\'s bad cell': (w) => { w.strokes.find((stroke) => stroke.cells.length).cells[0] = ['nope', { char: 'x' }]; },
    'a stroke\'s paint that isn\'t': (w) => { live(w).paint = 'x'; },
    'a stroke\'s paint in the wrong place': (w) => { live(w).paint[0][0] = '1,1'; },
    'a stroke\'s paint past the arrays': (w) => { live(w).paint[0][1] = 9999; },
    'a stroke\'s paint at no array': (w) => { live(w).paint[0][1] = 'length'; },
    'a live stroke missing from its tile': (w) => { w.tiles = []; },
    'a live stroke missing from its stack': (w) => { w.cells = []; },
    'a stack naming no stroke': (w) => { w.cells[0][2] = ['gone']; },
    'a stack\'s stroke without that cell': (w) => { w.cells[0][0] = '30,30'; },
    'a bad base cell': (w) => { w.cells[0][1] = { nope: 1 }; },
    'cells that aren\'t': (w) => { w.cells = 'x'; },
    'a tile that isn\'t': (w) => { w.tiles[0] = null; },
    'a tile named apart from its place': (w) => { w.tiles[0][1] += 64; },
    'a tile past the layer': (w) => { w.tiles[0] = [`${1 << 24},0`, 1 << 24, 0, [], []]; },
    'a tile\'s base index past its end': (w) => { w.tiles[0][3] = [1e9, 1]; },
    'a tile\'s base index that isn\'t': (w) => { w.tiles[0][3] = ['__proto__', 1]; },
    'a tile\'s odd base': (w) => { w.tiles[0][3] = [1]; },
    'a tile\'s pixel that isn\'t': (w) => { w.tiles[0][3] = [0, -1]; },
    'a tile\'s pixel too big': (w) => { w.tiles[0][3] = [0, 2 ** 40]; },
    'an entry naming no stroke': (w) => { w.tiles[0][4][0][0] = 'gone'; },
    'an entry past the arrays': (w) => { w.tiles[0][4][0][1] = 9999; },
    'an array\'s pixel index past its end': (w) => { w.arrays[0] = [1e9, 1]; },
    'an array\'s pixel that isn\'t': (w) => { w.arrays[0] = [0, 'x']; },
    'arrays that aren\'t': (w) => { w.arrays = 'x'; },
    'a million arrays': (w) => { w.arrays = Array.from({ length: 1e6 }, () => []); },
    'a million tiles': (w) => { w.tiles = Array.from({ length: 1e6 }, (_, i) => [`${i * 64},0`, i * 64, 0, [], []]); },
  };
  for (const [what, spoil] of Object.entries(bad)) {
    const wire = plain();
    spoil(wire);
    expect(await read(wire), what).toBe(null);
  }
  expect(await ann.project.readHandOver([new Uint8Array([1, 2, 3])])).toBe(null);
});

test('a ledger that can\'t be restored falls back to the sudden path, and the new host is really hosting', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann, bob);
  setActivePinia(room.pinia);
  const asked = room.drawing.makeHost('ann');
  await expect.poll(() => sentHandOver(room), PATIENT).toBe('ann');
  const restore = vi.spyOn(Ledger, 'restore').mockImplementation(() => { throw new Error('broken'); });
  const next = await newHostIs(room, ann, { planned: true });
  restore.mockRestore();
  room.host.close();
  await asked;
  expect(ann.project._sharing.role).toBe('host');
  expect(ann.drawing.notice).toMatch(/undo history has reset/i);
  ann.project.editCell(3, 3, { char: 'C' });
  ann.project.commitEdit();
  await expect.poll(() => char(bob.project, 3, 3), PATIENT).toBe('C');
  await allMatch(next, bob);
});

test('a new host keeps its own numbers on: the tail is its own, not the one it was sent', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
  const own = ann.project._sharing.pending.tail;
  const kept = keptFromWire(keptForWire(room.project._ledger.kept()));
  const left = ann.project.leavePending();
  expect(ann.project.takeLedger({ ...kept, tail: [null] }, left)).toBe(true);
  expect(ann.project._ledger.tail).toBe(own);
});

test('someone claiming to be ahead in the middle of a room gets the usual answer, with no pause', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
  const n = room.project._ledger.n;
  const asked = vi.spyOn(room.host, 'askCatchUp'), sent = vi.spyOn(room.host, 'sendProject');
  ann.watch.post({ t: 'artist-hello', has: n + 1000, epoch: room.project._ledger.epoch });
  await expect.poll(() => sent.mock.calls.length, PATIENT).toBe(1);
  expect(asked).not.toHaveBeenCalled();
  expect(room.drawing.paused).toBe(false);
  expect(room.host.holding ?? null).toBe(null);
  expect(room.project._ledger.n).toBe(n);
});

test('a catch-up answer is taken only if it\'s what was asked for, with nothing changed otherwise', async () => {
  const room = await hostingWithSocket();
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  const { project } = room, { n, epoch } = project._ledger;
  const item = (at, char = 'x') => ({ n: at, by: 'ann', stroke: `s${at}`, cells: [['2,2', { char }]], runs: [] });
  const tail = (...items) => ({ n: items.at(-1)?.n ?? n, epoch, kind: 'tail', tail: items });
  const parts = (await project.projectParts());
  const bad = {
    'a number below the claim': [{ ...tail(item(n + 1)), n: n + 1 }, n + 2],
    'a claim that isn\'t past mine': [tail(item(n + 1)), n],
    'a gap at the start': [tail(item(n + 2)), n + 2],
    'a gap in the middle': [tail(item(n + 1), item(n + 3)), n + 3],
    'a tail short of its number': [{ ...tail(item(n + 1)), n: n + 2 }, n + 2],
    'another epoch': [{ ...tail(item(n + 1)), epoch: 'other' }, n + 1],
    'a change with no author': [tail({ ...item(n + 1), by: null }), n + 1],
    'a change that isn\'t': [tail({ ...item(n + 1), cells: 'x' }), n + 1],
    'an item that isn\'t': [tail(null), n + 1],
    'settings that aren\'t': [tail({ t: 'settings', n: n + 1, values: null }), n + 1],
    'a base with bad runs': [tail({ t: 'base', n: n + 1, runs: 'x', records: { pins: [] } }), n + 1],
    'a base with no records': [tail({ t: 'base', n: n + 1, runs: [], records: 'x' }), n + 1],
    'a project below the claim': [{ n: n + 1, epoch, kind: 'project', parts }, n + 2],
    'a project at my number': [{ n, epoch, kind: 'project', parts }, n],
    'a project under my number': [{ n: n - 1, epoch, kind: 'project', parts }, n - 1],
  };
  const open = vi.spyOn(project, 'openFromHost');
  for (const [what, [answer, has]] of Object.entries(bad)) {
    expect(await project.takeCatchUp(answer, has), what).toBe(false);
    expect(project._ledger.n, what).toBe(n);
    expect(char(project, 2, 2), what).toBe(undefined);
  }
  expect(open).not.toHaveBeenCalled();
  expect(await project.takeCatchUp(tail(item(n + 1, 'y'), item(n + 2, 'z')), n + 2)).toBe(true);
  expect(project._ledger.n).toBe(n + 2);
  expect(char(project, 2, 2)).toBe('z');
});

test('a returning host taking an artist\'s project keeps its own drawing\'s file id, cell data and layer settings', async () => {
  const room = await hostingWithSocket();
  const { project } = room, { n, epoch } = project._ledger;
  const id = project.fileId, marked = { 'jane.marks': { mark: { edit: { '2,3': { h: 4 } } } } };
  expect(id).toBeTruthy();
  const parts = { ...await project.projectParts(), imageBuffer: project.imageBuffer };
  const set = { 'jane.marks': { resize: { edit: { mode: 1 } } } };
  project.cellData = marked; // its own, which no artist has
  project.layerSettings = set;
  expect(await project.takeCatchUp({ n: n + 1, epoch, kind: 'project', parts }, n + 1)).toBe(true);
  expect(project.fileId).toBe(id);
  expect(project.cellData).toEqual(marked);
  expect(project.layerSettings).toEqual(set);
});

test('the list emptying while a returning host gathers leaves it drawing, and strokes from anyone asked later aren\'t held', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.project._documentN = room.project._ledger.n;
  room.drawing.resumeHosting({ artists: ['ann'], invited: [] }, null);
  expect(room.drawing.paused).toBe(true);
  expect(room.host.holding).not.toBe(null);
  room.drawing.backToWatching('ann');
  expect(room.drawing.paused).toBe(false);
  expect(room.project._paused).toBe(false);
  expect(room.host.holding).toBe(null);
  room.project.editCell(4, 4, { char: 'k' });
  room.project.commitEdit();
  expect(char(room.project, 4, 4)).toBe('k');
  await expect.poll(() => ann.drawing.mayDraw, PATIENT).toBe(false);
});

test('a new host\'s own waiting strokes stay when the list empties before they\'re numbered', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  await allMatch(room, ann, bob);
  bob.watch.send = async () => {};   // bob stays quiet
  bob.watch.close();
  room.host.close();
  room.people.delete('ann');
  ann.drawing.connection('lost');
  ann.project._paused = false;
  ann.project.editCell(7, 7, { char: 'A' });
  ann.project.commitEdit();
  ann.project._paused = true;
  const hosting2 = new Host({ config, passKey, roomId: 'room', send: async () => {}, ...ann.drawing.hostCallbacks() });
  toStop.push(() => { ann.drawing.close(); hosting2.close(); });
  ann.watch.close();
  ann.drawing.hosted(hosting2, { me: () => 'ann' });
  ann.drawing.takeOver(hosting2, { planned: false });
  expect(ann.drawing.paused).toBe(true);
  ann.drawing.artistsNow([]);
  expect(ann.drawing.paused).toBe(false);
  expect(char(ann.project, 7, 7)).toBe('A');
});

test('a hand-over\'s chunks can\'t be cut in on: what\'s numbered waits behind them', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  await allMatch(room, ann);
  const put = room.host.putPaced.bind(room.host);
  let during = null;
  room.host.putPaced = async (w, chunks) => {
    during = w.projecting;
    await put(w, chunks);
  };
  const w = room.host.open().find(({ claims }) => claims.sub === 'ann');
  const answered = room.host.handOver('ann', [new Uint8Array(4)]);
  await expect.poll(() => during, PATIENT).toBe(true);
  w.handedOver?.(false);
  await answered;
  expect(w.projecting).toBe(false);
});

test('during any handover the layer says the host is changing, and a host who is away is reconnecting', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  await allMatch(room, ann, bob);
  bob.drawing.connection('lost');
  expect(bob.drawing.paused).toBe(true);
  expect(bob.drawing.hostChanging).toBe(false);
  bob.drawing.hostChanged({ planned: false });
  expect(bob.drawing.hostChanging).toBe(true);
  setActivePinia(room.pinia);
  room.host.handOverWithinMs = room.host.serverAnswersWithinMs = 50;
  const asked = room.drawing.makeHost('ann');
  expect(room.drawing.hostChanging).toBe(true);
  await asked;
  expect(room.drawing.hostChanging).toBe(false);
  expect(room.drawing.paused).toBe(false);
});

// A host gathering, with its artists still connected, as after a reload.
function gatheringAgain(room, list) {
  setActivePinia(room.pinia);
  room.project._documentN = room.project._ledger.n;
  room.drawing.resumeHosting({ artists: list, invited: [] }, null);
  expect(room.drawing.paused).toBe(true);
}
const stalling = (person) => vi.spyOn(person.project, 'catchUpFor').mockImplementation(() => new Promise(() => {}));
const saysAhead = (room, person, by = 5) => person.watch.post({ t: 'artist-hello', has: room.project._ledger.n + by, epoch: room.project._ledger.epoch });

test('Make host is refused while the host is gathering', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  await allMatch(room, ann);
  gatheringAgain(room, ['ann']);
  expect(await room.drawing.makeHost('ann')).toBe(false);
  expect(room.drawing.paused).toBe(true);
  expect(room.host.holding).not.toBe(null);
  expect(sentHandOver(room)).toBe(undefined);
});

test('settings a catch-up brings aren\'t numbered and sent to those still to be answered', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  await allMatch(room, ann);
  gatheringAgain(room, ['ann']);
  const sent = vi.spyOn(room.project, 'sendSettings');
  room.project.applySettings({ brightness: room.project.brightness + 7 });
  await wait();
  await wait();
  expect(sent).not.toHaveBeenCalled();
});

test('a catch-up answer landing after the gather has stopped isn\'t taken', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  await allMatch(room, ann);
  gatheringAgain(room, ['ann']);
  let answer = null;
  vi.spyOn(room.host, 'askCatchUp').mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
  const taken = vi.spyOn(room.project, 'takeCatchUp');
  saysAhead(room, ann);
  await expect.poll(() => answer, PATIENT).not.toBe(null);
  room.drawing.backToWatching('ann');
  answer({ n: room.project._ledger.n + 5, epoch: 'other', kind: 'project', parts: {} });
  await wait();
  await wait();
  expect(taken).not.toHaveBeenCalled();
});

test('a gather finishes with what it has when its time is up, whoever\'s still sending', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  await allMatch(room, ann);
  room.host.gatherWithinMs = 200;
  stalling(ann);
  gatheringAgain(room, ['ann']);
  saysAhead(room, ann);
  await expect.poll(() => ann.project.catchUpFor.mock.calls.length, PATIENT).toBe(1);
  await expect.poll(() => room.drawing.paused, { timeout: 3000 }).toBe(false);
  expect(room.host.holding).toBe(null);
});

test('a catch-up stops when its artist is put back to watching', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  await allMatch(room, ann, bob);
  stalling(ann);
  gatheringAgain(room, ['ann', 'bob']);
  saysAhead(room, ann);
  bob.watch.post({ t: 'artist-hello', has: room.project._ledger.n, epoch: room.project._ledger.epoch });
  await expect.poll(() => ann.project.catchUpFor.mock.calls.length, PATIENT).toBe(1);
  room.drawing.backToWatching('ann');
  await expect.poll(() => room.drawing.paused, { timeout: 3000 }).toBe(false);
});

test('a claim from someone put back to watching since isn\'t asked about', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  await allMatch(room, ann, bob);
  const asked = vi.spyOn(room.host, 'askCatchUp');
  stalling(bob);
  gatheringAgain(room, ['ann', 'bob']);
  saysAhead(room, ann);
  await wait(100);
  room.drawing.backToWatching('ann');
  saysAhead(room, bob, 0);   // everyone left has said
  await expect.poll(() => room.drawing.paused, PATIENT).toBe(false);
  expect(asked).not.toHaveBeenCalled();
});

// An artist back from a reload, named host before hearing any number: nothing of the room's sharing left.
const reloaded = (person) => person.project.stopSharing();

test('a new host with no number and no one ahead settles on a number a project can carry, and someone invited gets the art', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  ann.project.editCell(4, 4, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  room.host.close();
  room.people.delete('ann');
  reloaded(ann);

  const next = await newHostIs(room, ann, { planned: false });
  await expect.poll(() => ann.drawing.paused, PATIENT).toBe(false);
  expect(ann.project._ledger.n).toBe(0);
  next.pinia = room.pinia;
  const cid = await artist(next, 'cid');
  await expect.poll(() => char(cid.project, 4, 4), PATIENT).toBe('A');
  await allMatch(next, cid);
});

test('a catch-up that comes to nothing with no number yet still settles, and the artist gets the art', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  ann.project.editCell(4, 4, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann, bob);
  room.host.close();
  room.people.delete('ann');
  bob.drawing.connection('lost');
  reloaded(ann);
  const bad = await packValue([null]);
  vi.spyOn(bob.project, 'catchUpFor').mockResolvedValue({ n: bob.project._sharing.pending.n, epoch: 'e', kind: 'tail', chunks: bad });

  const next = await newHostIs(room, ann, { planned: false });
  expect(bob.project.catchUpFor).toHaveBeenCalled();
  expect(ann.project._ledger.n).toBe(0);
  await allMatch(next, bob);
  expect(char(bob.project, 4, 4)).toBe('A');
});

test('a gather stopped with no number yet leaves a number a project can carry', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  await allMatch(room, ann);
  room.project._documentN = null;
  setActivePinia(room.pinia);
  room.drawing.resumeHosting({ artists: ['ann'], invited: [] }, null);
  expect(room.project._ledger.n).toBe(-1);
  room.drawing.backToWatching('ann');
  expect(room.project._ledger.n).toBe(0);
});


// Full but for `left` places, the host counted: the room's own word on who's listed, none of them here.
const listedUpTo = (room, left, also = [], tag = undefined) => {
  const others = Array.from({ length: MOST_ARTISTS - 1 - left - also.length }, (_, i) => `listed-${i}`);
  setActivePinia(room.pinia ?? getActivePinia());
  room.drawing.artistsNow([...others, ...also], tag);
};

// The host's list of who's here, with one watcher, and the button their ⋯ menu has for Make artist (or `label`).
async function makeArtistButton(room, watcher, label = 'Make artist') {
  const rooms = useRoomStore();
  rooms.$patch({ role: 'host', peopleOpen: true, watchers: [{ peer: watcher, sub: watcher, name: watcher, guest: false, tracking: false, connected: true }] });
  const app = createApp({ render: () => h(RoomPeople) });
  app.use(getActivePinia()).use(i18n);
  const element = document.createElement('div');
  document.body.append(element);
  app.mount(element);
  toStop.push(() => { app.unmount(); element.remove(); });
  await nextTick();
  element.querySelector('.dropdown-trigger').click();
  await nextTick();
  return () => [...element.querySelectorAll('button')].find((button) => button.textContent.trim() === label);
}

test('the host can\'t make more artists than the cap', async () => {
  const room = await hosting();
  const { pinia } = room;
  listedUpTo(room, 1);
  const ann = await join(room, 'ann'), bob = await join(room, 'bob');
  setActivePinia(pinia);
  const button = await makeArtistButton(room, 'bob');
  expect(button().disabled).toBe(false);

  expect(room.drawing.invite('ann')).toBe(true);   // asked is a place held, as a yes has to find one
  await expect.poll(() => ann.drawing.invitation, PATIENT).toBe(true);
  expect(room.drawing.artistsFull).toBe('This room already has the maximum number of artists.');
  await nextTick();
  expect(button().disabled).toBe(true);
  expect(button().title).toBe('This room already has the maximum number of artists.');
  expect(room.drawing.invite('bob')).toBe(false);
  expect(room.drawing.invited).toEqual(['ann']);
  await wait(50);
  expect(bob.drawing.invitation).toBe(false);
  expect(room.drawing.invite('ann')).toBe(true);   // who's asked can be asked again

  room.drawing.withdraw('ann');
  expect(room.drawing.artistsFull).toBe(null);
  await nextTick();
  expect(button().disabled).toBe(false);
  expect(button().title).toBe('');
  expect(room.drawing.invite('bob')).toBe(true);
  await expect.poll(() => bob.drawing.invitation, PATIENT).toBe(true);
  bob.drawing.accept();
  await expect.poll(() => bob.drawing.mayDraw, PATIENT).toBe(true);
  expect(room.drawing.artists).toHaveLength(MOST_ARTISTS - 1);   // the host makes up the cap
  expect(room.drawing.artistsFull).toBe('This room already has the maximum number of artists.');
});

test('a yes that finds the room full isn\'t listed, and is told so', async () => {
  const room = await hosting();
  listedUpTo(room, 0);
  const bob = await join(room, 'bob');
  setActivePinia(room.pinia);
  room.drawing.invited = ['bob'];   // as a reload can bring back
  bob.drawing.accept();
  await expect.poll(() => room.drawing.invited, PATIENT).toEqual([]);
  expect(room.drawing.artists).not.toContain('bob');
  expect(room.drawing.artists).toHaveLength(MOST_ARTISTS - 1);
  await wait(50);
  expect(bob.drawing.mayDraw).toBe(false);
  expect(sessionStorage.getItem('phosphor-artist:room:bob')).toBe(null);
});

test('someone listed keeps their place: back on a new connection at the cap, they still draw, and going frees it', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  listedUpTo(room, 0, ['ann'], lastList(room).tag);   // the answer to the list that has ann on it
  await expect.poll(() => ann.drawing.artists.includes('ann'), PATIENT).toBe(true);
  setActivePinia(room.pinia);
  const list = [...room.drawing.artists];
  expect(room.drawing.artistsFull).not.toBe(null);

  room.host.drop('ann');
  room.drawing.peopleHere([]);
  expect(room.drawing.artists).toEqual(list);   // gone, and still counted
  expect(room.drawing.artistsFull).not.toBe(null);
  await room.host.peer('ann', await passFor('ann'));
  await expect.poll(() => room.host.open().find((w) => w.peer === 'ann')?.drawing, PATIENT).toBe(true);
  await expect.poll(() => ann.drawing.paused, PATIENT).toBe(false);
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  await expect.poll(() => char(room.project, 1, 1), PATIENT).toBe('A');
  expect(room.drawing.artists).toEqual(list);

  room.drawing.backToWatching('ann');
  expect(room.drawing.artistsFull).toBe(null);
});

test('Make host is off while drawing is paused, and says why', async () => {
  const room = await hosting();
  await artist(room, 'ann');
  setActivePinia(room.pinia);
  const button = await makeArtistButton(room, 'ann', 'Make host');
  expect(button().disabled).toBe(false);
  room.drawing.paused = true;
  await nextTick();
  expect(button().disabled).toBe(true);
  expect(button().title).toBe('Not while drawing is paused.');
});

// A picture for the Host to show, with what it heard by each person kept: they have what `art` does as of now.
const artOf = (char) => ({
  cols: 2, lines: 1, font: { id: 'vga', size: 20 },
  cells: [char, 'b'].map((c) => ({ char: c, fg: { r: 255, g: 255, b: 255, hex: '#ffffff' }, bg: { r: 0, g: 0, b: 0, hex: '#000000' } })),
});
const hearsArt = (person) => {
  person.art = null;
  person.watch.onArt = (art) => { person.art = art.cells[0].char; };
};
const artSent = (spy, person, room) => {
  const w = room.host.open().find(({ peer }) => peer === person.sub);
  return spy.mock.calls.filter(([to, data]) => to === w && (typeof data !== 'string' || /^\{"t":"(cells|snapshot)"/.test(data))).length;
};

test('an artist is sent no art, and a watcher in the same room still is', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), cid = await join(room, 'cid'), dee = await join(room, 'dee');
  hearsArt(ann);
  hearsArt(cid);
  hearsArt(dee);
  expect(room.drawing.invite('dee')).toBe(true);   // asked, and no answer: a watcher still
  const put = vi.spyOn(room.host, 'put');

  room.host.setArt(artOf('a'));   // a snapshot, as nothing's been sent
  await expect.poll(() => cid.art, PATIENT).toBe('a');
  await expect.poll(() => dee.art, PATIENT).toBe('a');
  room.host.setArt(artOf('c'));   // the changed cells
  await expect.poll(() => cid.art, PATIENT).toBe('c');
  expect(artSent(put, cid, room)).toBeGreaterThan(1);
  expect(artSent(put, ann, room)).toBe(0);
  await wait(50);
  expect(ann.art).toBe(null);
});

test('someone put back to watching gets the art straight away, a snapshot, and then what changes', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  room.host.setArt(artOf('a'));
  hearsArt(ann);
  const put = vi.spyOn(room.host, 'put');

  room.drawing.backToWatching('ann');
  await expect.poll(() => ann.art, PATIENT).toBe('a');   // with nothing new to send
  await expect.poll(() => ann.drawing.mayDraw, PATIENT).toBe(false);
  const w = room.host.open().find(({ peer }) => peer === 'ann');
  const first = put.mock.calls.findIndex(([to, data]) => to === w && typeof data === 'string' && data.startsWith('{"t":"snapshot"'));
  const list = put.mock.calls.findIndex(([to, data]) => to === w && typeof data === 'string' && data.startsWith('{"t":"artists"'));
  expect(list).toBeGreaterThanOrEqual(0);
  expect(first).toBeGreaterThan(list);   // they've heard they're watching, so the art's for them
  room.host.setArt(artOf('z'));
  await expect.poll(() => ann.art, PATIENT).toBe('z');
});

test('art that was held back behind a project isn\'t waited for by an artist, and is sent if they go back to watching first', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  room.host.setArt(artOf('a'));
  const w = room.host.open().find(({ peer }) => peer === 'ann');
  hearsArt(ann);

  await room.host.sendProject(w);
  expect(w.behind).toBeFalsy();
  w.projecting = true;   // one on its way
  room.host.setArt(artOf('b'));
  expect(w.behind).toBeFalsy();
  await room.host.sentWhole(w);
  await wait(50);
  expect(ann.art).toBe(null);

  w.projecting = true;
  room.drawing.backToWatching('ann');
  expect(w.drawing).toBe(false);
  await expect.poll(() => w.behind, PATIENT).toBe(true);   // not over a project
  await room.host.sentWhole(w);
  await expect.poll(() => ann.art, PATIENT).toBe('b');
  expect(w.behind).toBe(false);
});

// Someone saying yes for the first time, whose project doesn't come to anything. fails: what's set up first.
async function firstProjectFails(fails) {
  const room = await hosting();
  room.host.setArt(artOf('a'));
  const person = await join(room, 'ann');
  await expect.poll(() => room.host.open().find((w) => w.peer === 'ann')?.has, PATIENT).toBeTruthy();
  hearsArt(person);
  const undo = fails(room, person);
  expect(room.drawing.invite('ann')).toBe(true);
  await expect.poll(() => person.drawing.invitation, PATIENT).toBe(true);
  person.drawing.accept();

  await expect.poll(() => person.drawing.notice, PATIENT).toBe('The room\'s art couldn\'t be opened.');
  await expect.poll(() => room.drawing.artists, PATIENT).toEqual([]);   // back to watching
  await expect.poll(() => person.art, PATIENT).toBe('a');               // a fresh snapshot
  expect(person.drawing.mayDraw).toBe(false);
  room.host.setArt(artOf('z'));                                         // and the art as it changes
  await expect.poll(() => person.art, PATIENT).toBe('z');

  undo();   // and they can be asked again
  expect(room.drawing.invite('ann')).toBe(true);
  await expect.poll(() => person.drawing.invitation, PATIENT).toBe(true);
  person.drawing.accept();
  await expect.poll(() => person.drawing.mayDraw, PATIENT).toBe(true);
}

test('a first project that won\'t open puts them back to watching, with the notice and the art', async () => {
  await firstProjectFails((room, person) => {
    const take = vi.spyOn(person.project, 'takeProject').mockResolvedValue(false);
    return () => take.mockRestore();
  });
});

test('a first project with a bad chunk puts them back to watching, with the notice and the art', async () => {
  await firstProjectFails((room) => {
    const project = room.host.project;
    room.host.project = () => ({ n: 0, epoch: 'e', chunks: Promise.resolve([new Uint8Array(4)]) });
    return () => { room.host.project = project; };
  });
});

test('a first project the host can\'t pack puts them back to watching, with the notice and the art', async () => {
  await firstProjectFails((room) => {
    const project = room.host.project;
    room.host.project = () => { throw new Error('no'); };
    return () => { room.host.project = project; };
  });
});

test('a project that fails for someone already drawing leaves them drawing on what they have', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const project = room.host.project;
  room.host.project = () => ({ n: 0, epoch: 'e', chunks: Promise.reject(new Error('no')) });
  await room.host.sendProject(room.host.open().find((w) => w.peer === 'ann'));
  await expect.poll(() => ann.drawing.notice, PATIENT).toBe('The room\'s art couldn\'t be opened.');
  room.host.project = project;
  await wait(50);
  expect(room.drawing.artists).toEqual(['ann']);
  expect(ann.drawing.mayDraw).toBe(true);
});

test('a host writes its ledger every 10 seconds at most, by the clock', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  toStop.push(() => vi.useRealTimers());
  const room = await hosting();
  room.drawing.artistsNow(['ann']);
  const keep = vi.spyOn(room.project, 'keepLedger').mockResolvedValue();
  vi.advanceTimersByTime(9999);
  expect(keep).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(keep).toHaveBeenCalledTimes(1);
});

// A canvas's encoding held back until the answer's called: what's merged waits on this, and a room goes on meanwhile.
function holdEncoding() {
  const toBlob = HTMLCanvasElement.prototype.toBlob;
  let go;
  const open = new Promise((resolve) => { go = resolve; });
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (...args) {
    open.then(() => toBlob.apply(this, args));
  });
  return { spy, go };
}

test('what an artist draws while Into the image encodes survives on every screen', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  room.project.addLayer('cells', 'edit'); // the layer merged goes, and the artist draws on this one
  await allMatch(room, ann);
  ann.project.useLayer('L1');

  const { spy, go } = holdEncoding();
  const merging = room.project.mergeIntoPicture(null, 'edit');
  await expect.poll(() => spy.mock.calls.length, PATIENT).toBeGreaterThan(0);
  ann.project.editCell(1, 1, { char: 'A' });   // on a cell the merge's layer had, on the layer that stays
  dab(ann.project, 8, 8);
  ann.project.commitEdit();
  await wait(150);
  go();
  await merging;

  await allMatch(room, ann);
  for (const { project } of [room, ann]) {
    expect(project.cellsOf('L1').get('1,1')?.char).toBe('A');
    expect(project.paintOf('L1')?.pixelAt(8, 8)?.a).toBe(1);
  }
  expect(room.host.holding).toBe(null);
});

test('what an artist draws while Bake encodes survives on every screen', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  room.project.setSlider('brightness', 120);
  room.project.commitSliders('brightness');
  await expect.poll(() => ann.project.brightness, PATIENT).toBe(120);

  const { spy, go } = holdEncoding();
  const baking = room.project.bake();
  await expect.poll(() => spy.mock.calls.length, PATIENT).toBeGreaterThan(0);
  ann.project.editCell(1, 1, { char: 'A' });
  dab(ann.project, 8, 8);
  ann.project.commitEdit();
  await wait(150);
  go();
  await baking;

  for (const { project } of [room, ann]) {
    await expect.poll(() => char(project, 1, 1), PATIENT).toBe('A');
    await expect.poll(() => painted(project, 8, 8)?.a, PATIENT).toBe(1);
  }
  await allMatch(room, ann);
});

test('a project whose settings are bad is refused, with nothing applied', async () => {
  const room = await hosting();
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  const ann = await artist(room, 'ann');
  const { n, epoch } = room.project._ledger;
  const parts = await room.project.projectParts();
  const buffer = await new Blob([room.project.imageBuffer]).arrayBuffer();
  const brightness = ann.project.brightness;
  const taken = await ann.project.takeProject({
    settings: { ...parts.settings, brightness: brightness + 1, baseScale: 1e9 }, imageBuffer: buffer, paintBuffer: null, baseBuffer: null, editCells: new Map(), baseRecords: parts.baseRecords,
  }, { n: n + 1, epoch, took: 0, filename: 'x' });
  expect(taken).toBe(false);
  expect(ann.project.brightness).toBe(brightness);
  expect(char(ann.project, 1, 1)).toBe('H');
});

test('an undo the host can\'t do says so and takes the step away, and the older one is still there', async () => {
  toastMessage.value = null;
  const room = await hosting();
  const ann = await artist(room, 'ann');
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  ann.project.editCell(2, 2, { char: 'B' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  room.project._ledger.forget(room.project._ledger.strokesBy('ann').at(-1));

  ann.project.undo();
  await expect.poll(() => toastMessage.value, PATIENT).toBe('That action can no longer be undone.');
  expect(ann.project.history.canRedo).toBe(false);
  expect(ann.project._sharing.strokesAsked).toEqual([]);
  expect(char(ann.project, 2, 2)).toBe('B');
  ann.project.undo();
  await expect.poll(() => char(room.project, 1, 1), PATIENT).toBe(undefined);
  await allMatch(room, ann);
  expect(char(ann.project, 1, 1)).toBe(undefined);
});

test('a redo the host can\'t do says so and takes the step away', async () => {
  toastMessage.value = null;
  const room = await hosting();
  const ann = await artist(room, 'ann');
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  ann.project.editCell(2, 2, { char: 'B' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  const last = room.project._ledger.strokesBy('ann').at(-1);
  ann.project.undo();
  await expect.poll(() => char(ann.project, 2, 2), PATIENT).toBe(undefined);
  await allMatch(room, ann);
  expect(ann.project._sharing.strokesAsked).toEqual([]);
  room.project._ledger.forget(last);

  ann.project.redo();
  await expect.poll(() => toastMessage.value, PATIENT).toBe('That action can no longer be redone.');
  expect(ann.project.history.canRedo).toBe(false);
  expect(ann.project.history.canUndo).toBe(true);
  ann.project.undo();
  await expect.poll(() => char(room.project, 1, 1), PATIENT).toBe(undefined);
});

test('an undo held across a project that replaced the stacks says so', async () => {
  toastMessage.value = null;
  const room = await hosting();
  const ann = await artist(room, 'ann');
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  room.host.hold();
  ann.project.undo();
  await expect.poll(() => room.host.holding.length, PATIENT).toBe(1);
  room.project.mergeDown('edit');
  room.host.release();
  await expect.poll(() => toastMessage.value, PATIENT).toBe('That action can no longer be undone.');
});

test('an undo lost with its connection says so once the host has said all it numbered', async () => {
  toastMessage.value = null;
  const room = await hosting();
  const ann = await artist(room, 'ann');
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  const { send } = ann.project._sharing;
  ann.project._sharing.send = () => {};
  ann.project.undo();
  ann.project._sharing.send = send;
  expect(toastMessage.value).toBe(null);
  ann.drawing.connection('connecting');
  ann.drawing.heardArtists(['ann'], {});   // a new connection's list, and with it the hello
  await expect.poll(() => toastMessage.value, PATIENT).toBe('That action can no longer be undone.');
  expect(ann.project.history.canRedo).toBe(false);
});

test('an undo the host did says nothing, on a reconnect either', async () => {
  toastMessage.value = null;
  const room = await hosting();
  const ann = await artist(room, 'ann');
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  ann.project.undo();
  await expect.poll(() => char(ann.project, 1, 1), PATIENT).toBe(undefined);
  await allMatch(room, ann);
  ann.drawing.connection('connecting');
  ann.drawing.heardArtists(['ann'], {});
  await wait(200);
  expect(toastMessage.value).toBe(null);
  expect(ann.project.history.canRedo).toBe(true);
});

test('a host\'s own undo the ledger no longer has says so and takes the step away', async () => {
  toastMessage.value = null;
  const room = await hosting();
  await artist(room, 'ann');
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  room.project._ledger.forget(room.project._ledger.strokesBy('host').at(-1));
  room.project.undo();
  expect(toastMessage.value).toBe('That action can no longer be undone.');
  expect(room.project.history.canRedo).toBe(false);
  expect(char(room.project, 1, 1)).toBe('H');
});

test('back from a reload, an artist can\'t draw until the project has come: nothing is silently replaced', async () => {
  const room = await hosting();
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  room.drawing.resumeHosting({ artists: ['ann'], invited: [] }, null);
  room.drawing.hostingAgain();
  sessionStorage.setItem('phosphor-artist:room:ann', 'their-document');
  await expect.poll(() => room.drawing.paused, PATIENT).toBe(true);
  const ann = await join(room, 'ann');
  await expect.poll(() => ann.drawing.mayDraw, PATIENT).toBe(true);
  expect(ann.drawing.paused).toBe(false);
  expect(ann.project._paused).toBe(false);
  ann.project.editCell(2, 2, { char: 'A' });
  expect(char(ann.project, 2, 2)).toBe('A');
});

test('the wait for the project of a reload holds through a live connection, and ends if the list says otherwise', async () => {
  const { project, pinia } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  project.ensureLayer();
  const drawing = useDrawingStore(pinia);
  toStop.push(() => drawing.close());
  sessionStorage.setItem('phosphor-artist:room:ann', project.documentId);
  drawing.watching({ post: () => true }, { me: () => 'ann', roomId: 'room', roomName: () => 'Night shift' });
  expect(drawing.paused).toBe(true);
  project.editCell(2, 2, { char: 'A' });
  expect(char(project, 2, 2)).toBe(undefined);
  drawing.connection('live');
  expect(drawing.paused).toBe(true);
  drawing.heardArtists([], {});
  expect(drawing.paused).toBe(false);
  project.editCell(2, 2, { char: 'A' });
  expect(char(project, 2, 2)).toBe('A');
});

test('the wait for the project of a reload ends when the connection fails, as nothing is coming', async () => {
  const { project, pinia } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  project.ensureLayer();
  const drawing = useDrawingStore(pinia);
  toStop.push(() => drawing.close());
  sessionStorage.setItem('phosphor-artist:room:ann', project.documentId);
  drawing.watching({ post: () => true }, { me: () => 'ann', roomId: 'room', roomName: () => 'Night shift' });
  expect(drawing.paused).toBe(true);
  drawing.connection('failed');
  expect(drawing.paused).toBe(false);
  expect(project._paused).toBe(false);
});

test('a tall project reaches an artist, who draws on it, at both ends of the grid', async () => {
  const room = await hosting({ cols: 40, rows: 6000 });   // 3000 lines
  expect(room.project.baseLayer.scale).toBeGreaterThanOrEqual(1);
  const ann = await artist(room, 'ann');
  expect([ann.project.cols, ann.project.rows]).toEqual([40, 6000]);
  expect(ann.project.baseLayer.scale).toBe(room.project.baseLayer.scale);
  ann.project.editCell(3, 2990, { char: 'A' });
  ann.project.commitEdit();
  dab(ann.project, 5, ann.project.paintLayer.canvas.height - 2);
  ann.project.commitEdit();
  room.project.editCell(4, 2, { char: 'H' });
  room.project.commitEdit();
  await allMatch(room, ann);
  expect(char(room.project, 3, 2990)).toBe('A');
  expect(char(ann.project, 4, 2)).toBe('H');
});

// The last list the host's socket sent: the tag an answer to it says.
const lastList = (room) => room.socket.findLast((msg) => msg.type === 'artists');

test('a list the room says unasked, while the host\'s is on its way, costs someone just accepted nothing', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann');
  room.drawing.artistsNow(['ann'], lastList(room).tag);
  const bob = await join(room, 'bob');
  expect(room.drawing.invite('bob')).toBe(true);
  await expect.poll(() => bob.drawing.invitation, PATIENT).toBe(true);
  bob.drawing.accept();
  await expect.poll(() => bob.drawing.mayDraw, PATIENT).toBe(true);
  const { tag } = lastList(room);
  bob.project.editCell(1, 1, { char: 'B' });
  bob.project.commitEdit();

  room.drawing.artistsNow(['ann']);   // unasked: from before the room took bob
  await wait(100);
  expect(room.drawing.artists).toEqual(['ann', 'bob']);
  expect(lastList(room).tag).toBe(tag);   // nothing was said again
  expect(bob.drawing.mayDraw).toBe(true);
  expect(bob.drawing.invitation).toBe(false);

  room.drawing.artistsNow(['ann', 'bob'], tag);
  await allMatch(room, ann, bob);
  expect(char(room.project, 1, 1)).toBe('B');
  expect(char(bob.project, 1, 1)).toBe('B');
});

test('while a list is on its way only the answer to the latest counts, and it\'s the room\'s word', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  await allMatch(room, ann, bob);
  const first = lastList(room).tag;
  room.drawing.backToWatching('bob');
  const second = lastList(room).tag;
  expect(second).not.toBe(first);
  room.drawing.artistsNow(['ann', 'bob'], first);   // an older answer
  expect(room.drawing.artists).toEqual(['ann']);
  room.drawing.artistsNow([], second);              // the room left ann off
  expect(room.drawing.artists).toEqual([]);
  room.drawing.artistsNow(['ann'], first);          // late, with nothing on its way
  expect(room.drawing.artists).toEqual([]);
});

test('with no list on its way, a list the room says unasked is the list', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  await allMatch(room, ann, bob);
  room.drawing.artistsNow(['ann', 'bob'], lastList(room).tag);
  room.drawing.artistsNow(['ann']);
  expect(room.drawing.artists).toEqual(['ann']);
  await expect.poll(() => bob.drawing.mayDraw, PATIENT).toBe(false);
  expect(ann.drawing.mayDraw).toBe(true);
});

test('the socket coming back forgets the list that was on its way, and the room\'s unasked one is the list', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  await allMatch(room, ann, bob);
  room.drawing.artistsNow(['ann', 'bob'], lastList(room).tag);
  room.drawing.backToWatching('bob');   // its answer goes with the socket
  room.drawing.artistsNow(['ann']);     // the room's word, while that's still on its way
  const sent = room.socket.length;
  room.drawing.hostingAgain();
  expect(room.socket).toHaveLength(sent);   // it's what the room last said
  room.drawing.artistsNow([]);
  expect(room.drawing.artists).toEqual([]);
});

test('a list sent on the way back is the one that waits for its answer, past the room\'s unasked one', async () => {
  const room = await hostingWithSocket();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  await allMatch(room, ann, bob);
  room.drawing.artistsNow(['ann', 'bob'], lastList(room).tag);
  room.host.send = () => false;   // the socket's down: this one goes when it's back
  room.drawing.backToWatching('bob');
  room.host.send = (msg) => { room.socket.push(msg); return true; };
  room.drawing.hostingAgain();
  const { subs, tag } = lastList(room);
  expect(subs).toEqual(['ann']);
  room.drawing.artistsNow(['ann', 'bob']);   // the room's unasked, right after hosting
  expect(room.drawing.artists).toEqual(['ann']);
  room.drawing.artistsNow(['ann'], tag);
  expect(room.drawing.artists).toEqual(['ann']);
});

test('a refusal for what was never asked does nothing: no step goes, and nothing\'s said', async () => {
  toastMessage.value = null;
  const room = await hosting();
  const ann = await artist(room, 'ann');
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  const [stroke] = room.project._ledger.strokesBy('ann');
  ann.project.strokeRefused('undo', stroke);
  expect(toastMessage.value).toBe(null);
  expect(ann.project.canUndo).toBe(true);
});

test('a refusal goes by what was asked: an undo and a redo of one stroke are two questions', async () => {
  toastMessage.value = null;
  const room = await hosting();
  const ann = await artist(room, 'ann');
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  const [stroke] = room.project._ledger.strokesBy('ann');
  room.host.hold();
  ann.project.askForStroke('undo', stroke);
  ann.project.strokeRefused('redo', stroke);   // not what's asked
  expect(toastMessage.value).toBe(null);
  expect(ann.project._sharing.strokesAsked).toEqual([{ kind: 'undo', stroke }]);
  ann.project.askForStroke('redo', stroke);
  ann.project.strokeRefused('redo', stroke);
  expect(toastMessage.value).toBe('That action can no longer be redone.');
  expect(ann.project._sharing.strokesAsked).toEqual([{ kind: 'undo', stroke }]);
});

test('put back to watching before the room\'s art came, a former host asked again isn\'t told they\'re back as one', async () => {
  toastMessage.value = null;
  const room = await hosting();
  const ann = await join(room, 'ann');
  ann.drawing.noteFormerHost();
  ann.drawing.heardArtists([]);
  expect(room.drawing.invite('ann')).toBe(true);
  await expect.poll(() => ann.drawing.invitation, PATIENT).toBe(true);
  ann.drawing.accept();
  await expect.poll(() => ann.drawing.mayDraw, PATIENT).toBe(true);
  expect(ann.drawing.notice).toBe(null);
  expect(toastMessage.value).toBe(null);
});

test('named host before the room\'s art came, a former host isn\'t told later that they\'re back as one', async () => {
  toastMessage.value = null;
  const room = await hosting();
  const ann = await artist(room, 'ann');
  await allMatch(room, ann);
  ann.drawing.noteFormerHost();
  const hosting2 = new Host({ config, passKey, roomId: 'room', send: async () => {}, ...ann.drawing.hostCallbacks() });
  toStop.push(() => { ann.drawing.close(); hosting2.close(); });
  ann.watch.close();
  ann.drawing.hosted(hosting2, { me: () => 'ann' });
  ann.drawing.takeOver(hosting2, { planned: false });
  hosting2.close();

  // The role moves on from them in time, and the room's art comes.
  const answers = ann.drawing.watchCallbacks();
  ann.drawing.watching({ post: () => true }, { me: () => 'ann', roomId: 'room', roomName: () => 'Night shift' });
  ann.drawing.becomeArtist();
  ann.drawing.heardArtists(['ann']);
  vi.spyOn(ann.project, 'takeProject').mockResolvedValue(true);
  ann.drawing.notice = null;
  await answers.onProject({ n: 9, epoch: 'e', took: 0, parts: {} });
  expect(ann.drawing.notice).toBe(null);
  expect(toastMessage.value).toBe(null);
});

test('back as an artist, what\'s said joins what\'s still being said', async () => {
  toastMessage.value = null;
  const room = await hosting();
  room.project.editCell(1, 1, { char: 'H' });
  room.project.commitEdit();
  const ann = await join(room, 'ann');
  ann.drawing.noteFormerHost();
  ann.drawing.notice = 'Undo history has reset. All existing artwork is preserved.';
  ann.drawing.heardArtists(['ann']);
  room.drawing.artistsNow(['ann']);
  await expect.poll(() => ann.project.image, PATIENT).toBeTruthy();
  await expect.poll(() => ann.drawing.notice, PATIENT).toContain('Your previous work is saved');
  expect(ann.drawing.notice).toContain('Undo history has reset.');
  expect(toastMessage.value).toContain('Your previous work is saved');
  expect(toastMessage.value).not.toMatch(/undo history has reset/i);
});

test('a block held when the art is replaced from a new start still goes out on its time, once', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  ann.project.editCell(1, 1, { char: 'A' });
  ann.project.commitEdit();
  await allMatch(room, ann);
  const posted = vi.spyOn(ann.watch, 'post');
  ann.project.floatSelection({ c0: 1, r0: 1, c1: 1, r1: 1 }, ['edit'], 2, 0);
  await wait(150);
  expect(posted.mock.calls.filter(([msg]) => msg.t === 'change')).toEqual([]);
  room.project.shareWholeDocument();
  await expect.poll(() => ann.project._sharing.epoch, PATIENT).toBe(room.project._ledger.epoch);
  await wait(HELD_FLOAT_MS + 200);
  expect(ann.project._sharing.held).toBe(null);
  expect(posted.mock.calls.filter(([msg]) => msg.t === 'change')).toHaveLength(1);
  await allMatch(room, ann);
  expect(char(room.project, 3, 1)).toBe(char(ann.project, 3, 1));
}, 15_000);

test('a project that finishes opening after a new connection began leaves that connection still catching up', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const take = ann.project.takeProject.bind(ann.project);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const taking = vi.spyOn(ann.project, 'takeProject').mockImplementation(async (...args) => {
    await gate;
    return take(...args);
  });
  await room.host.sendProject(seat(room, 'ann'));
  await expect.poll(() => taking.mock.calls.length, PATIENT).toBe(1);
  ann.drawing.connection('lost');
  ann.drawing.connection('connecting');
  release();
  await taking.mock.results[0].value;
  await wait();
  expect(ann.drawing.paused).toBe(true);   // the new connection's host hasn't said what it numbered
  ann.drawing.connection('live');
  expect(ann.drawing.paused).toBe(true);
});

// The art's font is the host's: an artist draws in it, as a watcher sees in it, and their own comes back after.
const fontArt = (font) => ({ cols: 2, lines: 1, font, cells: [{ char: 'a' }, { char: 'b' }] });
const fontOf = (person) => useWorkspaceStore(person.pinia).displayFontSpec;

test('an artist draws in the host\'s font, follows it as it changes, and has their own back when they stop', async () => {
  const room = await hosting();
  room.host.setArt(fontArt({ id: 'vga', size: 20 }));
  const ann = await artist(room, 'ann');
  useWorkspaceStore(ann.pinia).displayFont = 'unscii';
  await expect.poll(() => fontOf(ann).id, PATIENT).toBe('vga');
  expect(fontOf(ann).size).toBe(20);
  expect(fontOf(ann).family).toContain('IBM VGA');

  room.host.setArt(fontArt({ id: 'unifont', size: 32 }));
  await expect.poll(() => [fontOf(ann).id, fontOf(ann).size], PATIENT).toEqual(['unifont', 32]);

  room.drawing.backToWatching('ann');
  await expect.poll(() => ann.drawing.mayDraw, PATIENT).toBe(false);
  expect(fontOf(ann).id).toBe('unscii');   // theirs, which the host's never replaced
  expect(useWorkspaceStore(ann.pinia).roomFont).toBe(null);
});

test('an artist who arrives after the font changed, or whose host\'s font is their own, gets what a watcher gets', async () => {
  const room = await hosting();
  room.host.setArt(fontArt({ id: 'vga', size: 20 }));
  room.host.setArt(fontArt({ id: 'unifont', size: 24 }));
  const ann = await artist(room, 'ann');
  await expect.poll(() => [fontOf(ann).id, fontOf(ann).size], PATIENT).toEqual(['unifont', 24]);

  room.host.setArt(fontArt(null));   // loaded from the host's computer: it can't be sent
  await expect.poll(() => fontOf(ann).id, PATIENT).toBe('vga');
});

test('someone only watching is sent no font message, and leaving forgets the room\'s font', async () => {
  const room = await hosting();
  room.host.setArt(fontArt({ id: 'vga', size: 20 }));
  const watcher = await join(room, 'wes');
  const ann = await artist(room, 'ann');
  await expect.poll(() => fontOf(ann).id, PATIENT).toBe('vga');
  room.host.setArt(fontArt({ id: 'unifont', size: 20 }));
  await expect.poll(() => fontOf(ann).id, PATIENT).toBe('unifont');
  expect(useWorkspaceStore(watcher.pinia).roomFont).toBe(null);

  ann.drawing.close();
  expect(useWorkspaceStore(ann.pinia).roomFont).toBe(null);
});

test('an artist draws in the host\'s bitmap font, its own face as their drawing\'s font, and a change to its blocks reaches them', async () => {
  const slab = { name: 'Slab', height: 16, bytes: Uint8Array.from({ length: 256 * 16 }, (_, i) => (i * 13) % 256) };
  const room = await hosting({ before: (project) => project.setDrawingFont(slab) });
  const black = { hex: '#000000' };
  const hostArt = () => ({ ...fontArt(fontOnWire(useWorkspaceStore(room.pinia).displayFontSpec)), cells: [{ char: 'a', fg: black, bg: black }, { char: 'b', fg: black, bg: black }] });
  room.host.setArt(hostArt());
  const ann = await artist(room, 'ann');
  await expect.poll(() => fontOf(ann).bitmap, PATIENT).toBe(true);
  expect(useWorkspaceStore(ann.pinia).roomFont.bitmap).toBe(true);
  expect(fontOf(ann).family).toBe(useWorkspaceStore(room.pinia).displayFontSpec.family);
  expect(fontOf(ann).family).toBe(familyOf(fontKey(ann.project.drawingFont)));   // the face their drawing's font has

  room.project.setDrawingFont({ ...slab, blocks: CP437_BLOCKS.map((s, i) => (i === 0 ? 1 : s)) });
  room.host.setArt(hostArt());   // the same cells: only the font is new
  await expect.poll(() => fontOf(ann).blocks, PATIENT).toBe(room.project.fontBlocks);
  expect(fontOf(ann).family).toBe(useWorkspaceStore(room.pinia).displayFontSpec.family);
});

// Shapes travel as changes do: a 'v:' key and the shape, numbered, sent, in the check, undone per person.

// A room with no vector layer: an artist's first shape brings one on their own page at once, before the host has numbered the
// shape and brought its own. A layers message from the host in that window has no vector layer in its stack, and it isn't
// one the host deleted (gone), so the artist's stays, with the shape on it, until the echo makes every page the same.
test('an artist\'s first shape and its vector layer stay through a layers message heard before the shape is numbered', async () => {
  const { rectShape } = await import('@/document/shapes.js');
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const post = ann.watch.post.bind(ann.watch), held = [];
  const posting = vi.spyOn(ann.watch, 'post').mockImplementation((msg) => (msg.t === 'change' ? held.push(msg) : post(msg)));
  setActivePinia(ann.pinia);
  const key = ann.project.addShape(rectShape(2, 2, 12, 9, { fill: '#ff0000' }));
  ann.project.commitEdit();
  await expect.poll(() => held.length, PATIENT).toBeGreaterThan(0);   // not numbered yet
  expect(ann.project.hasVectorLayer).toBe(true);
  setActivePinia(room.pinia);
  room.project.renameLayer('edit', 'Ink');   // a layers message with no vector layer in its stack
  await expect.poll(() => ann.project.layerById('edit')?.name, PATIENT).toBe('Ink');
  expect(ann.project.hasVectorLayer).toBe(true);
  expect(ann.project.shapes.has(key)).toBe(true);
  posting.mockRestore();
  for (const msg of held) post(msg);
  await expect.poll(() => room.project.shapes.has(key), PATIENT).toBe(true);
  await sameShapes(room, ann);
  expect(ann.project.layers.map((layer) => layer.id)).toEqual(room.project.layers.map((layer) => layer.id));
  // The host deletes the vector layer: it goes from the artist's page, shape and all.
  expect(room.project.deleteLayer('vector')).toBe(true);
  await expect.poll(() => ann.project.hasVectorLayer, PATIENT).toBe(false);
  expect(ann.project.shapes.size).toBe(0);
});

test('an artist\'s shape reaches the host and back, and the checks agree', async () => {
  const { rectShape } = await import('@/document/shapes.js');
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  const key = ann.project.addShape(rectShape(2, 2, 12, 9, { fill: '#ff0000' }));
  await expect.poll(() => room.project.shapes.has(key), PATIENT).toBe(true);
  await sameShapes(room, ann, bob);
  expect(bob.project.shapes.get(key).fill).toBe('#ff0000');
});

test('two people dragging one shape end as two edits to one cell do', async () => {
  const { rectShape, translation, transformed } = await import('@/document/shapes.js');
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const key = room.project.addShape(rectShape(2, 2, 12, 9, { fill: '#ff0000' }));
  await sameShapes(room, ann);
  room.project.beginEdit();
  ann.project.beginEdit();
  const start = room.project.shapes.get(key);
  for (let i = 1; i <= 5; i++) {
    room.project.updateShapes([[key, transformed(start, translation(i, 0))]]);
    ann.project.updateShapes([[key, transformed(start, translation(0, 2 * i))]]);
    await wait();
  }
  room.project.commitEdit();
  ann.project.commitEdit();
  await sameShapes(room, ann);
});

test('an artist\'s undo takes back only their own shape change', async () => {
  const { rectShape, withShape } = await import('@/document/shapes.js');
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const theirs = room.project.addShape(rectShape(2, 2, 12, 9, { fill: '#ff0000' }));
  await sameShapes(room, ann);
  ann.project.updateShapes([[theirs, withShape(ann.project.shapes.get(theirs), { fill: '#00ff00' })]]);
  const mine = ann.project.addShape(rectShape(20, 20, 30, 30, { fill: '#0000ff' }));
  await sameShapes(room, ann);
  room.project.updateShapes([[theirs, withShape(room.project.shapes.get(theirs), { stroke: '#ffffff' })]]);
  await sameShapes(room, ann);
  ann.project.undo(); // the new shape
  await expect.poll(() => room.project.shapes.has(mine), PATIENT).toBe(false);
  const now = shapesOf(room.project);
  ann.project.undo(); // the recolor, under the host's change: a shape is one cell, and the host's stands
  await sameShapes(room, ann);
  expect(shapesOf(room.project)).toBe(now);
  expect(room.project.shapes.get(theirs)).toMatchObject({ fill: '#00ff00', stroke: '#ffffff' });
});

test('a host refuses an artist\'s shape past MOST_SHAPES', async () => {
  const { MOST_SHAPES, rectShape } = await import('@/document/shapes.js');
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const full = Array.from({ length: MOST_SHAPES }, (_, i) => [`v:host${i}`, rectShape(i % 30, 1, i % 30 + 2, 3, { fill: '#ff0000' })]);
  room.project.applyChange({ cells: full, runs: [] }); // the host's own, not sent: ann doesn't know it's full
  const key = ann.project.addShape(rectShape(2, 2, 12, 9, { fill: '#00ff00' }));
  expect(key).toBeTruthy();
  await expect.poll(() => ann.project.shapes.has(key), PATIENT).toBe(false); // refused, and taken back
  expect(room.project.shapes.size).toBe(MOST_SHAPES);
  expect(room.project.shapes.has(key)).toBe(false);
});

test('an artist\'s Duplicate past MOST_SHAPES is refused with its message on the artist\'s page, and none on the host\'s', async () => {
  const { MOST_SHAPES, rectShape } = await import('@/document/shapes.js');
  const room = await hosting();
  const vector = room.project.addLayer('vector', 'edit');
  const ann = await artist(room, 'ann');
  const full = Array.from({ length: MOST_SHAPES }, (_, i) => [`v:host${i}`, rectShape(i % 30, 1, i % 30 + 2, 3, { fill: '#ff0000', layer: vector })]);
  room.project.applyChange({ cells: full, runs: [] }); // the host's own, not sent: ann doesn't know it's full
  await expect.poll(() => ann.project.layerById(vector)?.kind, PATIENT).toBe('vector');
  toastMessage.value = null;
  setActivePinia(room.pinia);
  expect(room.project.takeLayerOp('ann', { t: 'layer-op', op: { kind: 'duplicate', id: vector } })).toBe('shapes'); // ann's ask, refused: told to ann
  expect(toastMessage.value).toBe(null); // nothing on the host's page
  expect(room.project.layers.length).toBe(3);
  setActivePinia(ann.pinia);
  expect(ann.project.duplicateLayer(vector)).toBe(null); // asked of the host
  await expect.poll(() => toastMessage.value, PATIENT).toBe(`A drawing can hold at most ${MOST_SHAPES} shapes.`); // ann hears why
  expect(ann.project.layers.length).toBe(3);
  setActivePinia(room.pinia);
  expect(room.project.duplicateLayer(vector)).toBe(null); // the host's own: its toast, as alone
  expect(toastMessage.value).toBe(`A drawing can hold at most ${MOST_SHAPES} shapes.`);
});

// Art layers: one record each, a shape like any, and while someone draws in one it's theirs alone.

test('an artist inside an art layer stays in it when another layer is deleted, and is stepped out when its own vector layer is', async () => {
  const room = await hosting();
  const other = room.project.addLayer('cells', 'edit');
  const ann = await artist(room, 'ann');
  const key = await withArtLayer(room, ann);
  await expect.poll(() => ann.project.layerById(other)?.kind, PATIENT).toBe('cells');
  setActivePinia(ann.pinia);
  expect(ann.project.enterArt(key)).toBe(true);
  await expect.poll(() => room.drawing.lockedBy(key), PATIENT).toBe('ann');
  setActivePinia(room.pinia);
  expect(room.project.deleteLayer(other)).toBe(true);
  await expect.poll(() => ann.project.layerById(other), PATIENT).toBeUndefined();
  expect(ann.project.artInside).toBe(key);
  const vector = ann.project.drawsOn;
  room.project._picks = {};   // the host deletes it before hearing who's in it
  expect(room.project.deleteLayer(vector)).toBe(true);
  await expect.poll(() => ann.project.artInside, PATIENT).toBe(null);
  await allMatch(room, ann);
});

test('an artist inside an art layer locks it: the host and other artists can\'t step in, and the host refuses another artist\'s move of it', async () => {
  const { withShape } = await import('@/document/shapes.js');
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  const key = await withArtLayer(room, ann, bob);
  const moved = (project, dx) => withShape(project.shapes.get(key), { m: [1, 0, 0, 1, 4 + dx, 4] });
  bob.project.updateShapes([[key, moved(bob.project, 2)]]); // before anyone's in it: taken
  await sameShapes(room, ann, bob);
  const before = room.project.shapes.get(key);
  expect(before.m[4]).toBe(6);

  expect(ann.project.enterArt(key)).toBe(true);
  await expect.poll(() => room.drawing.lockedBy(key), PATIENT).toBe('ann');
  await expect.poll(() => bob.drawing.lockedBy(key), PATIENT).toBe('ann');
  expect(ann.drawing.lockedBy(key)).toBe('ann');
  expect(room.project.enterArt(key)).toBe(false);
  expect(bob.project.enterArt(key)).toBe(false);
  room.project.updateShapes([[key, moved(room.project, 8)]]); // the host's own tools can't either
  expect(room.project.shapes.get(key)).toBe(before);
  bob.project.undo(); // his move from before ann stepped in: refused
  await expect.poll(() => toastMessage.value, PATIENT).toBeTruthy();
  await wait(200);
  expect(room.project.shapes.get(key)).toBe(before);

  // Bob's move, sent as though he hadn't heard: the host refuses it, and it's taken back.
  bob.drawing.cursors = {};
  expect(bob.drawing.lockedBy(key)).toBe(null);
  bob.project.updateShapes([[key, moved(bob.project, 10)]]);
  expect(bob.project.shapes.get(key).m[4]).toBe(14);
  await expect.poll(() => bob.project.shapes.get(key).m[4], PATIENT).toBe(6);
  expect(room.project.shapes.get(key)).toBe(before);
  ann.project.leaveArt();
  await sameShapes(room, ann, bob);
});

test('the lock goes when its artist steps out or leaves', async () => {
  const room = await hosting({ name: 'Hal' });
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  room.drawing.peopleHere([{ peer: 'ann', sub: 'ann', connected: true }, { peer: 'bob', sub: 'bob', connected: true }]);
  const key = await withArtLayer(room, ann, bob);
  expect(ann.project.enterArt(key)).toBe(true);
  await expect.poll(() => bob.drawing.lockedBy(key), PATIENT).toBe('ann');
  ann.project.leaveArt();
  await expect.poll(() => room.drawing.lockedBy(key), PATIENT).toBe(null);
  await expect.poll(() => bob.drawing.lockedBy(key), PATIENT).toBe(null);
  expect(bob.project.enterArt(key)).toBe(true);
  await expect.poll(() => ann.drawing.lockedBy(key), PATIENT).toBe('bob');
  expect(ann.project.enterArt(key)).toBe(false);
  room.drawing.peopleHere([{ peer: 'ann', sub: 'ann', connected: true }]); // bob's gone
  await expect.poll(() => ann.drawing.lockedBy(key), PATIENT).toBe(null);
  expect(room.drawing.lockedBy(key)).toBe(null);
  room.drawing.pointAt({ col: 1, row: 1 }); // a cursor just sent: stepping in goes at once all the same
  expect(room.project.enterArt(key)).toBe(true);
  expect(room.drawing.cursors.host.inside).toBe(key);
  await expect.poll(() => ann.drawing.lockedBy(key), PATIENT).toBe('host');
  expect(ann.drawing.lockedWords(key)).toBe('Hal is currently editing this layer');
  expect(room.drawing.lockedWords(key)).toBe(null); // mine
  expect(ann.project.enterArt(key)).toBe(false);
  room.project.leaveArt();
  expect(room.drawing.cursors.host.inside).toBe(null);
  await expect.poll(() => ann.drawing.lockedBy(key), PATIENT).toBe(null);
  expect(ann.project.enterArt(key)).toBe(true);
  await expect.poll(() => room.drawing.lockedBy(key), PATIENT).toBe('ann');
  room.drawing.backToWatching('ann'); // not an artist now
  await expect.poll(() => room.drawing.lockedBy(key), PATIENT).toBe(null);
  expect(room.project.enterArt(key)).toBe(true);
});

test('two artists who step into one art layer before hearing each other: the first the host hears has it, the other\'s stepped out and told who', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  room.drawing.peopleHere([{ peer: 'ann', sub: 'ann', connected: true }, { peer: 'bob', sub: 'bob', connected: true }]);
  const key = await withArtLayer(room, ann, bob);
  toastMessage.value = null;
  expect(ann.project.enterArt(key)).toBe(true);
  expect(bob.project.enterArt(key)).toBe(true); // neither has heard
  await expect.poll(() => [ann, bob].filter((person) => person.project.artInside).length, PATIENT).toBe(1);
  const [first, second] = ann.project.artInside ? [ann, bob] : [bob, ann];
  expect(room.drawing.lockedBy(key)).toBe(first.sub);
  await expect.poll(() => second.drawing.lockedBy(key), PATIENT).toBe(first.sub);
  expect(toastMessage.value).toBe(`${first.sub} is currently editing this layer`);
  expect(useWorkspaceStore(second.pinia).editorTab).toBe('vector');
  first.project.typeAt(5, 2, 'Z', { fg: '#ff0000' });
  first.project.commitEdit();
  first.project.leaveArt();
  await sameShapes(room, ann, bob);
  expect(room.project.shapes.get(key).art.cells.map(([, c]) => c)).toEqual(['A', 'Z']);
});

test('turned away from an art layer whose holder steps out in the same broadcast, an artist still inside has it after all', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  room.drawing.peopleHere([{ peer: 'ann', sub: 'ann', connected: true }, { peer: 'bob', sub: 'bob', connected: true }]);
  const key = await withArtLayer(room, ann, bob);
  const sendAll = room.host.sendAll.bind(room.host);
  let holding = true; // the host's cursors broadcast, held back so all of this lands in one
  vi.spyOn(room.host, 'sendAll').mockImplementation((msg) => (holding && msg.t === 'cursors' ? undefined : sendAll(msg)));
  expect(bob.project.enterArt(key)).toBe(true);
  await expect.poll(() => room.drawing.cursors.bob?.inside, PATIENT).toBe(key);
  expect(ann.project.enterArt(key)).toBe(true); // she hasn't heard
  await expect.poll(() => room.drawing.cursors.ann && room.drawing.cursors.ann.inside, PATIENT).toBe(null); // turned away
  bob.project.leaveArt();
  await expect.poll(() => room.drawing.cursors.bob.inside, PATIENT).toBe(null);
  holding = false;
  room.drawing.pointAt({ col: 1, row: 1 }); // the next broadcast: no one inside
  await expect.poll(() => room.drawing.lockedBy(key), PATIENT).toBe('ann');
  expect(ann.project.artInside).toBe(key);
  await expect.poll(() => bob.drawing.lockedBy(key), PATIENT).toBe('ann');
});

test('an artist inside an art layer when they\'re made host steps out, as starting to share does, and leaves it free', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  const key = await withArtLayer(room, ann, bob);
  expect(ann.project.enterArt(key)).toBe(true);
  ann.project.typeAt(5, 2, 'Z', { fg: '#ff0000' });
  await expect.poll(() => bob.drawing.lockedBy(key), PATIENT).toBe('ann');
  await newHostIs(room, ann, { planned: false });
  expect(ann.project.artInside).toBe(null);
  expect(ann.project.shapes.get(key).art.cells.map(([, c]) => c)).toEqual(['A', 'Z']); // what was open went in
  expect(ann.project.lockedBy(key)).toBe(null);
  await expect.poll(() => bob.drawing.lockedBy(key), PATIENT).toBe(null); // the new host's cursors, on his hello
  expect(bob.project.enterArt(key)).toBe(true);
  await expect.poll(() => ann.project.lockedBy(key), PATIENT).toBe('bob');
  bob.project.leaveArt();
  await sameShapes(ann, bob);
});

// Followers: the link travels in the shape's record as any field does, and the host checks it as a file would.
const line = async () => (await import('@/document/shapes.js')).makeShape({ points: [[4, 20, 0, 0, 0, 0, 0], [24, 20, 0, 0, 0, 0, 0]], closed: false, stroke: '#00ff00', width: 1 });

test('an artist\'s Follow path reaches the host and is taken; a link a file wouldn\'t keep is refused and taken back', async () => {
  const { rectShape } = await import('@/document/shapes.js');
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const p = room.project.addShape(await line()), f = room.project.addShape(rectShape(8, 6, 12, 10, { fill: '#ff0000' }));
  await sameShapes(room, ann);
  expect(ann.project.followPath(f, p)).toBe(true);
  await expect.poll(() => room.project.shapes.get(f).follow?.key, PATIENT).toBe(p);
  await sameShapes(room, ann);
  expect(room.project.shapes.get(f).along).toBeCloseTo(0.3, 3);

  const good = ann.project.shapes.get(f);
  ann.project.setShapes(new Map(ann.project.shapes).set(f, Object.freeze({ ...good, along: 2.5 }))); // past what Along can be
  ann.project.commitEdit();
  await expect.poll(() => ann.project.shapes.get(f).along, PATIENT).toBe(good.along);
  expect(room.project.shapes.get(f)).toEqual(good);
});

test('an art layer someone is drawing in keeps following its path, and the host can\'t link it to another', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const key = await withArtLayer(room, ann);
  const p = room.project.addShape(await line()), other = room.project.addShape(await line());
  expect(room.project.followPath(key, p)).toBe(true);
  await sameShapes(room, ann);
  expect(ann.project.enterArt(key)).toBe(true);
  await expect.poll(() => room.drawing.lockedBy(key), PATIENT).toBe('ann');
  const { placedShapes } = await import('@/document/followers.js'), { transformed, translation } = await import('@/document/shapes.js');
  const at = () => placedShapes(room.project).get(key).m[5];
  const was = at();
  room.project.updateShapes([[p, transformed(room.project.shapes.get(p), translation(0, -8))]]); // the path isn't locked
  expect(at()).toBe(was - 8);
  await expect.poll(() => shapesOf(ann.project), PATIENT).toBe(shapesOf(room.project)); // her edit cells are the layer's drawing
  toastMessage.value = null;
  const held = room.project.shapes.get(key);
  expect(room.project.followPath(key, other)).toBe(false);
  expect(toastMessage.value).toBe('ann is currently editing this layer');
  expect(room.project.shapes.get(key)).toBe(held);
  ann.project.leaveArt();
});

test('an artist inside a follower art layer draws where it is now when another artist moves its path, keeping every cell', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  const key = await withArtLayer(room, ann, bob);
  const p = room.project.addShape(await line());
  expect(room.project.followPath(key, p)).toBe(true);
  await sameShapes(room, ann, bob);
  expect(ann.project.enterArt(key)).toBe(true);
  await expect.poll(() => bob.drawing.lockedBy(key), PATIENT).toBe('ann');
  const { placedShapes } = await import('@/document/followers.js'), { transformed, translation } = await import('@/document/shapes.js');
  bob.project.updateShapes([[p, transformed(bob.project.shapes.get(p), translation(0, -8))]]); // the path isn't locked
  await expect.poll(() => shapesOf(ann.project), PATIENT).toBe(shapesOf(bob.project));
  const placed = placedShapes(ann.project).get(key), col = placed.m[4], row = placed.m[5] / 2;
  expect(ann.project.editCells.get(`${col},${row}`)?.char).toBe('A'); // the layer's drawing, where it is now
  ann.project.typeAt(col + 1, row, 'Z', { fg: '#ff0000' });
  ann.project.commitEdit();
  const layer = ann.project.shapes.get(key).art;
  expect([layer.cols, layer.rows, layer.cells.map(([i, c]) => [i, c])]).toEqual([2, 1, [[0, 'A'], [1, 'Z']]]);
  ann.project.leaveArt();
  await sameShapes(room, ann, bob);
});

test('inside a follower art layer, a heard change that leaves its place alone keeps the open stroke: cells only, or the path recolored', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  const key = await withArtLayer(room, ann, bob);
  const p = room.project.addShape(await line());
  expect(room.project.followPath(key, p)).toBe(true);
  await sameShapes(room, ann, bob);
  expect(ann.project.enterArt(key)).toBe(true);
  await expect.poll(() => bob.drawing.lockedBy(key), PATIENT).toBe('ann');
  const { withShape } = await import('@/document/shapes.js');
  const loads = vi.spyOn(ann.project, 'loadArt');
  ann.project.typeAt(5, 2, 'Z', { fg: '#ff0000' }); // open: not committed
  ann.project.applyChange({ cells: [['10,10', { char: 'Q' }]], runs: [] }); // someone's drawing, heard
  expect(ann.project.editCells.get('5,2')?.char).toBe('Z');
  bob.project.updateShapes([[p, withShape(bob.project.shapes.get(p), { stroke: '#0000ff' })]]); // the path recolored: the layer stays put
  await expect.poll(() => ann.project.shapes.get(p).stroke, PATIENT).toBe('#0000ff');
  expect(ann.project.editCells.get('5,2')?.char).toBe('Z');
  expect(loads).not.toHaveBeenCalled();
  loads.mockRestore();
  ann.project.leaveArt();
});

test('who\'s inside an art layer reaches an artist who joins later, and the host again after a reconnect, with no pointer moving', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  room.drawing.peopleHere([{ peer: 'ann', sub: 'ann', connected: true }, { peer: 'bob', sub: 'bob', connected: true }]);
  const key = await withArtLayer(room, ann);
  expect(ann.project.enterArt(key)).toBe(true);
  await expect.poll(() => room.drawing.lockedBy(key), PATIENT).toBe('ann');
  const bob = await artist(room, 'bob');
  await expect.poll(() => bob.drawing.lockedBy(key), PATIENT).toBe('ann');
  room.drawing.cursors = {}; // as the host had none, back from a reload
  ann.drawing.connection('lost');
  ann.drawing.connection('live');
  ann.drawing.heardArtists(['ann', 'bob']);
  await expect.poll(() => room.drawing.lockedBy(key), PATIENT).toBe('ann');
});

test('a host who steps out once the last artist has gone leaves no lock behind for the next', async () => {
  const room = await hosting({ name: 'Hal' });
  const ann = await artist(room, 'ann');
  room.drawing.peopleHere([{ peer: 'ann', sub: 'ann', connected: true }, { peer: 'bob', sub: 'bob', connected: true }]);
  const key = await withArtLayer(room, ann);
  expect(room.project.enterArt(key)).toBe(true);
  expect(room.drawing.cursors.host.inside).toBe(key);
  room.drawing.backToWatching('ann'); // the last artist: the sharing stops
  expect(room.project._sharing).toBe(null);
  room.project.leaveArt();
  expect(room.drawing.cursors.host.inside).toBe(null);
  const bob = await artist(room, 'bob');
  await expect.poll(() => bob.drawing.cursors.host?.name, PATIENT).toBe('Hal');
  expect(bob.drawing.lockedBy(key)).toBe(null);
  expect(bob.project.enterArt(key)).toBe(true);
});

test('an art layer and its edits travel to everyone in the room', async () => {
  const room = await hosting();
  room.project.addLayer('vector', 'edit');
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  ann.project.typeAt(2, 2, 'Q', { fg: '#00ff00' });
  ann.project.commitEdit();
  useWorkspaceStore(ann.pinia).selection = { c0: 2, r0: 2, c1: 3, r1: 2 };
  const key = ann.project.makeArtLayer();
  expect(key).toBeTruthy();
  await sameShapes(room, ann, bob);
  expect(room.project.shapes.get(key).art.cells).toEqual([[0, 'Q', null, '#00ff00']]);
  expect(char(room.project, 2, 2)).toBe(undefined);
  expect(ann.project.enterArt(key)).toBe(true);
  ann.project.typeAt(3, 2, 'R', { fg: '#ff0000' });
  ann.project.commitEdit();
  for (const person of [room, bob]) await expect.poll(() => shapesOf(person.project), PATIENT).toBe(shapesOf(ann.project));
  expect(bob.project.shapes.get(key).art.cells).toEqual([[0, 'Q', null, '#00ff00'], [1, 'R', null, '#ff0000']]);
  ann.project.leaveArt();
  await sameShapes(room, ann, bob);
});

// What's heard while you're inside a layer is the drawing's: it goes in the drawing kept aside, and what the room
// reads of yours (the ledger, a Pending, the check) is that drawing, not the layer.
const alpha = (tile) => tile.some((value, i) => i % 4 === 3 && value > 0);
test('an art layer: a change heard while an artist is inside one lands in the drawing kept aside, and the reads are of it', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  const key = await withArtLayer(room, ann, bob);
  expect(ann.project.enterArt(key)).toBe(true);
  bob.project.typeAt(10, 10, 'B', { fg: '#00ff00' });
  bob.project.commitEdit();
  dab(bob.project, 6, 6);
  bob.project.commitEdit();
  await expect.poll(() => ann.project.readCell('10,10')?.char, PATIENT).toBe('B');
  await expect.poll(() => ann.project._sharing.pending.sum, PATIENT).toBe(room.project._ledger.sum);
  expect(ann.project.editLayerSum()).toBe(ann.project._sharing.pending.sum);
  expect(alpha(ann.project.readTile(0, 0))).toBe(true);
  expect(alpha(ann.project.paintLayer.readTile(0, 0))).toBe(false);
  expect(char(ann.project, 10, 10)).toBe(undefined); // not in the layer you're drawing in
  ann.project.typeAt(5, 2, 'Z', { fg: '#ff0000' });
  ann.project.commitEdit();
  ann.project.leaveArt();
  expect(char(ann.project, 10, 10)).toBe('B');
  expect(painted(ann.project, 6, 6)).toEqual(painted(room.project, 6, 6));
  expect(ann.project.shapes.get(key).art.cells.map(([, c]) => c)).toEqual(['A', 'Z']);
  await sameShapes(room, ann, bob);
});

test('an art layer: a change heard while the host is inside one lands in the drawing kept aside, and the reads are of it', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const key = await withArtLayer(room, ann);
  expect(room.project.enterArt(key)).toBe(true);
  ann.project.typeAt(10, 10, 'B', { fg: '#00ff00' });
  ann.project.commitEdit();
  dab(ann.project, 6, 6);
  ann.project.commitEdit();
  await expect.poll(() => room.project.readCell('10,10')?.char, PATIENT).toBe('B');
  await expect.poll(() => alpha(room.project.readTile(0, 0)), PATIENT).toBe(true);
  room.project.flushHeard();
  expect(room.project.readCell('10,10')?.char).toBe('B');
  expect(room.project.editLayerSum()).toBe(room.project._ledger.sum);
  expect(char(room.project, 10, 10)).toBe(undefined);
  expect(alpha(room.project.paintLayer.readTile(0, 0))).toBe(false);
  room.project.typeAt(5, 2, 'Z', { fg: '#ff0000' });
  room.project.commitEdit();
  room.project.leaveArt();
  expect(char(room.project, 10, 10)).toBe('B');
  expect(painted(room.project, 6, 6)).toEqual(painted(ann.project, 6, 6));
  expect(room.project.shapes.get(key).art.cells.map(([, c]) => c)).toEqual(['A', 'Z']);
  await sameShapes(room, ann);
});

// The Pen's first click makes a shape of one point, and it goes out before the second.
test('an artist draws with the Pen, a click at a time, and the host keeps every point', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const key = ann.project.penPoint(2, 2);
  await expect.poll(() => room.project.shapes.get(key)?.points.length, PATIENT).toBe(1);
  ann.project.penPoint(12, 4);
  await expect.poll(() => room.project.shapes.get(key)?.points.length, PATIENT).toBe(2);
  ann.project.penPoint(8, 12);
  ann.project.finishPen();
  await sameShapes(room, ann);
  expect(ann.project.shapes.get(key).points.length).toBe(3);
});

test('a host\'s switch to a font of another height goes to the room as the project with nothing drawn, and as its settings with something', async () => {
  const { font8, font11 } = await import('../support/blockFonts.js');
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const projects = vi.spyOn(room.host, 'sendProjectToAll');
  await room.project.setDrawingFont(font8); // nothing drawn: a settings step, the grid's change sends it
  await wait();
  expect([room.project.cols, room.project.rows]).toEqual([40, 80]);
  expect(projects).toHaveBeenCalledOnce();
  await expect.poll(() => ann.project.rows, PATIENT).toBe(80);
  dab(room.project, 4, 4);
  await settle(room.project);
  projects.mockClear();
  await room.project.setDrawingFont(font11); // something drawn: nothing moves, so the settings carry it
  await wait();
  expect([room.project.cols, room.project.rows]).toEqual([40, 80]);
  expect(projects).not.toHaveBeenCalled();
  await expect.poll(() => ann.project.drawingFont?.name, PATIENT).toBe('Eleven');
  expect([ann.project.cols, ann.project.rows]).toEqual([40, 80]);
});
