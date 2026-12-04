// Drawing together, end to end but for the screen: a host's and artists' project stores, each in its own pinia, joined
// by a real Host and real Watches over real WebRTC (no STUN), with a relay for signals and passes signed by a test key.
// The room of social-drawing.test.js and social-drawing-handover.test.js, which draw through the stores and read what
// each ends up with.
import { expect } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createTestApp, loadImage, settle, PATIENT, wait } from './app.js';
import { Host } from '@/social/hosting';
import { Watch } from '@/social/watching';
import { toBase64url } from '@/social/base64url';
import { useDrawingStore } from '@/store/DrawingStore';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { makeArt } from '@/document/artLayers.js';
import { followParams } from '@/store/project/rendering';

export const config = { iceServers: [] };
export const RED = 0xff0000ff, BLUE = 0x0000ffff;

const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
const keyB64 = toBase64url(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey)));
export const passKey = async () => keyB64;
export async function passFor(sub, guest = false) {
  const claims = { sub, name: sub, guest, verified: !guest, key: 'k', exp: Date.now() / 1000 + 3600 };
  const body = toBase64url(new TextEncoder().encode(JSON.stringify(claims)));
  const signature = new Uint8Array(await crypto.subtle.sign('Ed25519', keys.privateKey, new TextEncoder().encode(body)));
  return `${body}.${toBase64url(signature)}`;
}

// What a test leaves running: each file's afterEach calls stopAll().
export const toStop = [];
export function stopAll() {
  for (const stop of toStop.splice(0)) stop();
}

// The host, drawing on a 40 x 40 grid in its own pinia, named name if it's given, having done before(project) alone first.
// Join people with join(room, sub).
export async function hosting({ cols = 40, rows = 40, name = null, before = () => {}, withLayer = true } = {}) {
  const { project, pinia } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols, rows, withLayer });
  // Active again: a late action of the test before, finishing while the image loaded, makes its own pinia the active one,
  // and before's stores and the room's would be that test's.
  setActivePinia(pinia);
  project.ensureLayer();
  before(project);
  const drawing = useDrawingStore(pinia);
  const room = { project, drawing, people: new Map(), pinia };
  room.host = new Host({
    config, passKey, roomId: 'room',
    send: async (msg) => {
      if (msg.type !== 'signal-to') return;
      await wait();
      room.people.get(msg.to)?.watch.signalFrom('host', msg.data);
    },
    ...drawing.hostCallbacks(),
  });
  drawing.hosted(room.host, { me: () => 'host', name: () => name });
  room.host.setRoom({ name: 'Night shift', welcome: '' });
  toStop.push(() => { drawing.close(); room.host.close(); });
  return room;
}

// Someone in the room, watching: their own pinia, with what EditWorkspace does for settings. Art is left out.
export async function join(room, sub, { guest = false } = {}) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const project = useProjectStore(), drawing = useDrawingStore();
  project.seed = 'phosphor-tests';
  toStop.push(followParams(project));
  const person = { sub, pinia, project, drawing }, states = [];
  let liveChannel = null;
  person.watch = new Watch({
    config, roomId: 'room', passKey,
    send: async (msg) => { await wait(); room.host.signalFrom(sub, msg.data); },
    onRoom: () => {}, onArt: () => {}, onView: () => {},
    onState: (state) => { // 'live' with the channel's own state then, and the channel kept to compare with at the end
      if (state === 'live') liveChannel = person.watch.channel;
      states.push(state === 'live' ? `live (its channel ${liveChannel?.readyState ?? 'none'})` : state);
      drawing.connection(state);
    },
    ...drawing.watchCallbacks(),
  });
  drawing.watching(person.watch, { me: () => sub, roomId: 'room', roomName: () => 'Night shift' });
  room.people.set(sub, person);
  toStop.push(() => { drawing.close(); person.watch.close(); });
  await room.host.peer(sub, await passFor(sub, guest));
  // Both ends open. One that isn't in time says how each end stood, so a failure names the side that didn't get there.
  const stood = () => { const w = room.host.watchers.get(sub); return `${sub}'s states: ${states.join(', ') || 'none'}; their channel: ${person.watch.channel?.readyState ?? 'none'}${liveChannel && person.watch.channel !== liveChannel ? ' (not the one that went live)' : ''}, connection: ${person.watch.conn ? 'there' : 'none'}; the host's channel to them: ${w ? w.channel?.readyState ?? 'none' : 'no watcher'}`; };
  const opens = async (check) => { try { await expect.poll(check, PATIENT).toBe(true); } catch (error) { throw new Error(stood(), { cause: error }); } };
  await opens(() => room.host.open().some((w) => w.peer === sub));
  await opens(() => person.watch.ready);
  return person;
}

// Invited, accepted, and with the project opened and drawn. mayDraw comes with the project, before its first render, and
// paint has nowhere to go until that's done (paintEditPixels): a dab made sooner is no change at all.
export async function artist(room, sub) {
  const person = await join(room, sub);
  expect(room.drawing.invite(sub)).toBe(true);
  await expect.poll(() => person.drawing.invitation, PATIENT).toBe(true);
  person.drawing.accept();
  await expect.poll(() => person.drawing.mayDraw, PATIENT).toBe(true);
  await settle(person.project);
  return person;
}

export const char = (project, col, row) => project.editCellAt(col, row)?.char;
export const painted = (project, x, y) => project.paintLayer.pixelAt(x, y);
export const dab = (project, x, y, color = '#ff0000') => project.paintStroke([{ x, y, alpha: 1 }], color);
export const quiet = (person) => person.project._sharing.pending.size === 0;

// Every cells layer above the bottom: its id, its cells, and its paint as the grid shows it (gridPixels).
export const layersOf = (project) => project.layers.slice(1).filter((layer) => layer.kind === 'cells').map(({ id }) => {
  const paint = project.paintOf(id);
  return [id, [...project.cellsOf(id)].sort(([a], [b]) => (a < b ? -1 : 1)), paint?.hasPaint ? Array.from(paint.gridPixels().data).join() : null];
});

// Everyone's layers the same, and the sums that follow them what a scan says.
export async function allMatch(room, ...people) {
  await expect.poll(() => people.every(quiet), PATIENT).toBe(true);
  room.project.flushHeard();
  for (const person of people) {
    await expect.poll(() => JSON.stringify(layersOf(person.project)), PATIENT).toBe(JSON.stringify(layersOf(room.project)));
    await expect.poll(() => person.project.editLayerSum(), PATIENT).toBe(room.project.editLayerSum());
    expect(person.project._sharing.pending.sum).toBe(person.project.editLayerSum());
  }
  expect(room.project._ledger.sum).toBe(room.project.editLayerSum());
}

export const workspaceOf = (page) => useWorkspaceStore(page.pinia);
// The stack as everyone should have it: ids, kinds and names.
export const stackOf = (project) => project.layers.map(({ id, kind, name }) => ({ id, kind, name }));
// The host's open watcher for sub.
export const seat = (room, sub) => room.host.open().find((w) => w.peer === sub);

// Everyone's layers and shapes the same.
export const shapesOf = (project) => JSON.stringify([...project.shapes].sort(([a], [b]) => (a < b ? -1 : 1)));
export async function sameShapes(room, ...people) {
  await allMatch(room, ...people);
  for (const person of people) await expect.poll(() => shapesOf(person.project), PATIENT).toBe(shapesOf(room.project));
}

// An art layer added by the host, with one cell, and everyone having it: its key.
export async function withArtLayer(room, ...people) {
  const key = room.project.addShape(makeArt({ m: [1, 0, 0, 1, 4, 4], art: { cols: 2, rows: 1, cells: [[0, 'A', '#ff0000', null]] } }));
  await sameShapes(room, ...people);
  return key;
}
