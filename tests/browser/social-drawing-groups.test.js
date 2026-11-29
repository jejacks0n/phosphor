// Groups in a room: someone inside a group has it, and everything in it, as an art layer is had, and what's done to
// groups travels as any change does. The room is social-drawing.test.js's: project stores, each in its own pinia, joined
// by a real Host and real Watches.
import { test, expect, afterEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createTestApp, loadImage, settle } from '../support/app.js';
import { Host } from '@/social/hosting';
import { Watch } from '@/social/watching';
import { toBase64url } from '@/social/base64url';
import { useDrawingStore } from '@/store/DrawingStore';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { followParams } from '@/store/project/rendering';
import { makeShape, rectShape, transformed, translation } from '@/document/shapes.js';
import { makeArt } from '@/document/artLayers.js';
import { makeGroup } from '@/document/groups.js';
import { placedShapes } from '@/document/followers.js';
import { toastMessage } from '@/composables/useToast';
import vnode from '@/tools/vnode.js';

const config = { iceServers: [] };
const later = () => new Promise((resolve) => setTimeout(resolve, 0));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const PATIENT = { timeout: 8000 };
const LOCKED = (name) => `${name} is currently editing this layer`;

const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
const keyB64 = toBase64url(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey)));
const passKey = async () => keyB64;
async function passFor(sub) {
  const claims = { sub, name: sub, guest: false, verified: true, key: 'k', exp: Date.now() / 1000 + 3600 };
  const body = toBase64url(new TextEncoder().encode(JSON.stringify(claims)));
  const signature = new Uint8Array(await crypto.subtle.sign('Ed25519', keys.privateKey, new TextEncoder().encode(body)));
  return `${body}.${toBase64url(signature)}`;
}

let toStop = [];
afterEach(() => {
  for (const stop of toStop) stop();
  toStop = [];
  sessionStorage.clear();
  toastMessage.value = null;
});

async function hosting() {
  const { project, pinia } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  setActivePinia(pinia); // a late action of the test before can have made its own pinia the active one
  project.ensureLayer();
  const drawing = useDrawingStore(pinia), room = { project, drawing, people: new Map(), pinia };
  room.host = new Host({
    config, passKey, roomId: 'room',
    send: async (msg) => {
      if (msg.type !== 'signal-to') return;
      await later();
      room.people.get(msg.to)?.watch.signalFrom('host', msg.data);
    },
    ...drawing.hostCallbacks(),
  });
  drawing.hosted(room.host, { me: () => 'host', name: () => 'Hal' }); // a cursor with no name isn't heard
  room.host.setRoom({ name: 'Night shift', welcome: '' });
  toStop.push(() => { drawing.close(); room.host.close(); });
  return room;
}

// Joined, invited, accepted, and with the project opened and drawn.
async function artist(room, sub) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const project = useProjectStore(), drawing = useDrawingStore();
  project.seed = 'phosphor-tests';
  toStop.push(followParams(project));
  const person = { sub, pinia, project, drawing };
  person.watch = new Watch({
    config, roomId: 'room', passKey,
    send: async (msg) => { await later(); room.host.signalFrom(sub, msg.data); },
    onRoom: () => {}, onArt: () => {}, onView: () => {},
    onState: (state) => drawing.connection(state),
    ...drawing.watchCallbacks(),
  });
  drawing.watching(person.watch, { me: () => sub, roomId: 'room', roomName: () => 'Night shift' });
  room.people.set(sub, person);
  toStop.push(() => { drawing.close(); person.watch.close(); });
  await room.host.peer(sub, await passFor(sub));
  await expect.poll(() => room.host.open().some((w) => w.peer === sub) && person.watch.ready, PATIENT).toBe(true);
  expect(room.drawing.invite(sub)).toBe(true);
  await expect.poll(() => drawing.invitation, PATIENT).toBe(true);
  drawing.accept();
  await expect.poll(() => drawing.mayDraw, PATIENT).toBe(true);
  await settle(project);
  return person;
}

const shapesOf = (project) => JSON.stringify([...project.shapes].sort(([a], [b]) => (a < b ? -1 : 1)));
async function sameShapes(room, ...people) {
  await expect.poll(() => people.every((person) => person.project._sharing.pending.size === 0), PATIENT).toBe(true);
  room.project.flushHeard();
  for (const person of people) await expect.poll(() => shapesOf(person.project), PATIENT).toBe(shapesOf(room.project));
}

const rect = (x, y) => makeShape({ ...rectShape(x, y, x + 8, y + 8), fill: '#ff0000' });
const moved = (project, key, dx = 2) => transformed(project.shapes.get(key), translation(dx, 0));

// Two shapes in a group, one beside it, and two artists who have them.
async function grouped() {
  const room = await hosting();
  const ann = await artist(room, 'ann'), bob = await artist(room, 'bob');
  const [a, b, c] = [rect(2, 2), rect(14, 2), rect(2, 30)].map((shape) => room.project.addShape(shape));
  const g = room.project.groupShapes([a, b]);
  await sameShapes(room, ann, bob);
  return { room, ann, bob, a, b, c, g };
}

// fn changes nothing of project's shapes, and says who has them.
function refused(project, fn, who = 'ann') {
  const before = project.shapes;
  toastMessage.value = null;
  fn();
  expect(project.shapes).toBe(before);
  expect(toastMessage.value).toBe(LOCKED(who));
}

test('a group someone is inside is locked for others, and everything in it', async () => {
  const { room, ann, bob, a, b, c, g } = await grouped();
  expect(ann.project.stepIntoGroup(g)).toBe(true);
  for (const { drawing } of [room, bob]) {
    await expect.poll(() => drawing.lockedBy(g), PATIENT).toBe('ann');
    expect([drawing.lockedBy(a), drawing.lockedWords(a), drawing.lockedBy(c)]).toEqual(['ann', LOCKED('ann'), null]);
  }
  expect([ann.drawing.lockedBy(a), ann.drawing.lockedWords(a)]).toEqual(['ann', null]); // mine

  for (const project of [bob.project, room.project]) {
    project.selectShapes([g]);
    expect(useWorkspaceStore(project === bob.project ? bob.pinia : room.pinia).vectorSelected).toEqual([g]);
    refused(project, () => expect(project.stepIntoGroup(g)).toBe(false));
    refused(project, () => project.updateShapes([[g, moved(project, g)]]));
    refused(project, () => project.updateShapes([[a, moved(project, a)]])); // a member: a move, or a style
    refused(project, () => project.restackShapes([g], 'toBack'));
    refused(project, () => project.restackShapes([a], 'toFront'));
    refused(project, () => project.deleteShapes([g]));
    refused(project, () => project.deleteShapes([a]));
    refused(project, () => project.ungroupShapes([g]));
    refused(project, () => project.groupShapes([g, c]));
    refused(project, () => project.groupShapes([a, b])); // records inside it
    refused(project, () => project.renameGroup(g, 'Mine'));
    // A record put in the group from outside, as a paste or a draw would put it.
    refused(project, () => project.setShapes(new Map(project.shapes).set('v:new', makeShape({ ...rect(20, 20), z: 9, in: g }))));
  }
  const before = room.project.shapes;
  // Bob as though he hadn't heard: what he draws into it is the host's to refuse, and is taken back.
  bob.drawing.cursors = {};
  setActivePinia(bob.pinia);
  expect(bob.project.stepIntoGroup(g)).toBe(true);
  const added = bob.project.addShape(rect(20, 20));
  expect(bob.project.shapes.get(added).in).toBe(g);
  await expect.poll(() => bob.project.shapes.has(added), PATIENT).toBe(false);
  await expect.poll(() => useWorkspaceStore(bob.pinia).groupPath, PATIENT).toEqual([]); // turned away
  expect(room.project.shapes).toBe(before);
  expect(useWorkspaceStore(ann.pinia).groupPath).toEqual([g]);

  // Hers to change, and the lock goes when she steps out.
  ann.project.updateShapes([[a, moved(ann.project, a)]]);
  await sameShapes(room, ann, bob);
  expect(room.project.shapes.get(a).m[4]).toBe(2);
  ann.project.stepOutOfGroup();
  await expect.poll(() => bob.drawing.lockedBy(a), PATIENT).toBe(null);
  expect(bob.project.renameGroup(g, 'Mine')).toBe(true);
  expect(bob.project.stepIntoGroup(g)).toBe(true);
  await expect.poll(() => [room.drawing.lockedBy(b), ann.drawing.lockedBy(b)], PATIENT).toEqual(['bob', 'bob']);
  refused(ann.project, () => expect(ann.project.stepIntoGroup(g)).toBe(false), 'bob');
});

test('stepping into an art layer or a group inside a group still has the whole of the outer one', async () => {
  const { room, ann, bob, a, c } = await grouped();
  const art = room.project.addShape(makeArt({ m: [1, 0, 0, 1, 20, 30], art: { cols: 2, rows: 1, cells: [[0, 'A', '#ff0000', null]] } }));
  const inner = room.project.groupShapes([c]), outer = room.project.groupShapes([inner, art]);
  await sameShapes(room, ann, bob);
  expect(ann.project.stepIntoGroup(outer)).toBe(true);
  expect(ann.project.stepIntoGroup(inner)).toBe(true); // her own lock isn't in her way
  await expect.poll(() => [bob.drawing.lockedBy(art), bob.drawing.lockedBy(c)], PATIENT).toEqual(['ann', 'ann']);
  expect(bob.drawing.lockedBy(a)).toBe(null);
  refused(bob.project, () => expect(bob.project.stepIntoGroup(outer)).toBe(false));
  ann.project.stepOutOfGroup();
  expect(ann.project.enterArt(art)).toBe(true);
  await wait(200);
  expect([bob.drawing.lockedBy(art), bob.drawing.lockedBy(inner)]).toEqual(['ann', 'ann']);
  expect(bob.project.enterArt(art)).toBe(false);
  ann.project.leaveArt();
  ann.project.stepOutOfGroup();
  await expect.poll(() => [bob.drawing.lockedBy(art), bob.drawing.lockedBy(c)], PATIENT).toEqual([null, null]);
});

test('the host inside a group refuses an artist\'s change to it, and what only one person may do says a group is being edited', async () => {
  const { room, ann, bob, a, g } = await grouped();
  expect(room.project.stepIntoGroup(g)).toBe(true);
  await expect.poll(() => ann.drawing.lockedBy(a), PATIENT).toBe('host');
  expect(ann.drawing.lockedWords(a)).toBe(LOCKED('Hal'));
  const before = room.project.shapes.get(a);
  ann.drawing.cursors = {};
  ann.project.updateShapes([[a, moved(ann.project, a)]]);
  await expect.poll(() => shapesOf(ann.project), PATIENT).toBe(shapesOf(room.project));
  expect(room.project.shapes.get(a)).toBe(before);
  await sameShapes(room, ann, bob);
  room.project.stepOutOfGroup();
  expect(ann.project.stepIntoGroup(g)).toBe(true);
  await expect.poll(() => room.drawing.someoneInside, PATIENT).toBe('ann is currently editing a group');
});

test('someone already inside a group when an artist joins has it, as they hear it', async () => {
  const room = await hosting();
  const g = room.project.groupShapes([room.project.addShape(rect(2, 2))]);
  expect(room.project.stepIntoGroup(g)).toBe(true);
  const ann = await artist(room, 'ann');
  await expect.poll(() => ann.drawing.lockedBy(g), PATIENT).toBe('host');
});

test('a step from before someone went into a group can\'t be undone into it', async () => {
  const { room, ann, bob, a, b, g } = await grouped();
  bob.project.deleteShapes([b]);
  await sameShapes(room, ann, bob);
  room.project.updateShapes([[a, moved(room.project, a)]]);
  await sameShapes(room, ann, bob);
  expect(ann.project.stepIntoGroup(g)).toBe(true);
  await expect.poll(() => [room.drawing.lockedBy(g), bob.drawing.lockedBy(g)], PATIENT).toEqual(['ann', 'ann']);
  const before = room.project.shapes;
  refused(room.project, () => room.project.undo()); // the host's own move of a member
  toastMessage.value = null;
  bob.project.undo(); // his delete: undoing it would put a member back in
  await expect.poll(() => toastMessage.value, PATIENT).toBeTruthy();
  await wait(200);
  expect(room.project.shapes).toBe(before);
  expect(bob.project.shapes.has(b)).toBe(false);
});

test('two artists who step into one group before hearing each other: the first the host hears has it, the other\'s stepped out and told who', async () => {
  const { room, ann, bob, g } = await grouped();
  expect(ann.project.stepIntoGroup(g)).toBe(true);
  expect(bob.project.stepIntoGroup(g)).toBe(true); // neither has heard
  await expect.poll(() => [ann, bob].filter((p) => useWorkspaceStore(p.pinia).groupPath.length).length, PATIENT).toBe(1);
  const [first, second] = useWorkspaceStore(ann.pinia).groupPath.length ? [ann, bob] : [bob, ann];
  expect(room.drawing.lockedBy(g)).toBe(first.sub);
  await expect.poll(() => toastMessage.value, PATIENT).toBe(LOCKED(first.sub));
  expect(second.drawing.lockedBy(g)).toBe(first.sub);
});

test('the Node tool doesn\'t step into a group someone else is in', async () => {
  const { ann, bob, g } = await grouped();
  expect(ann.project.stepIntoGroup(g)).toBe(true);
  await expect.poll(() => bob.drawing.lockedBy(g), PATIENT).toBe('ann');
  setActivePinia(bob.pinia);
  const workspace = useWorkspaceStore(bob.pinia), ctx = { project: bob.project, workspace, view: 'vector', unit: { x: 8, y: 8 } };
  workspace.editorTab = 'vector';
  workspace.setActiveTool('vnode');
  const nothing = () => {
    expect([workspace.vectorInside, workspace.vectorPoints, workspace.vectorSelected]).toEqual([[], null, []]);
    expect(toastMessage.value).toBe(LOCKED('ann'));
    toastMessage.value = null;
  };
  vnode.begin(ctx, { x: 6, y: 6 }, {}); // on a member
  vnode.end(ctx);
  nothing();
  vnode.begin(ctx, { x: 12, y: 0 }, {}); // a box over one's points
  vnode.move(ctx, { x: 12, y: 0 }, { x: 23, y: 11 });
  vnode.end(ctx);
  nothing();
});

test('group, ungroup and rename travel as one change each', async () => {
  const { room, ann, bob, c, g } = await grouped();
  const once = async (fn) => {
    const { n } = room.project._ledger, done = fn();
    await sameShapes(room, ann, bob);
    await wait(100);
    expect(room.project._ledger.n).toBe(n + 1);
    return done;
  };
  const outer = await once(() => ann.project.groupShapes([g, c]));
  expect(bob.project.shapes.get(g).in).toBe(outer);
  await once(() => ann.project.renameGroup(outer, 'Both'));
  expect(bob.project.shapes.get(outer).name).toBe('Both');
  await once(() => ann.project.ungroupShapes([outer]));
  expect([bob.project.shapes.has(outer), bob.project.shapes.get(g).in]).toEqual([false, undefined]);
});

test('an artist\'s Make clip arrives at the host clipped, and Release clip of a group someone else is in is refused', async () => {
  const { room, ann, bob, c } = await grouped();
  setActivePinia(ann.pinia);
  const over = ann.project.addShape(rect(4, 30));
  await sameShapes(room, ann, bob);
  const { n } = room.project._ledger, clip = ann.project.groupShapes([c, over], { clip: true });
  await sameShapes(room, ann, bob);
  await wait(100);
  expect(room.project._ledger.n).toBe(n + 1);
  expect(room.project.shapes.get(over)).toMatchObject({ clip: true, in: clip });
  expect(ann.project.stepIntoGroup(clip)).toBe(true);
  await expect.poll(() => [room.drawing.lockedBy(clip), bob.drawing.lockedBy(clip)], PATIENT).toEqual(['ann', 'ann']);
  for (const project of [room.project, bob.project]) refused(project, () => expect(project.releaseClip([clip])).toBe(false));
  ann.project.stepOutOfGroup();
  await expect.poll(() => bob.drawing.lockedBy(clip), PATIENT).toBe(null);
  expect(bob.project.releaseClip([clip])).toBe(true);
  await sameShapes(room, ann, bob);
  expect(room.project.shapes.get(over)).not.toHaveProperty('clip');
});

// Changes arrive in slices, so a member can be here before its group is.
test('a member arriving before its group isn\'t drawn until the group comes', async () => {
  const room = await hosting();
  const ann = await artist(room, 'ann');
  const put = (key, record) => {
    setActivePinia(room.pinia);
    room.project.setShapes(new Map(room.project.shapes).set(key, record));
    room.project.commitEdit();
  };
  put('v:member', makeShape({ ...rect(2, 2), z: 1, in: 'v:later' }));
  await sameShapes(room, ann);
  expect(ann.project.shapes.has('v:member')).toBe(true);
  expect(placedShapes(ann.project).has('v:member')).toBe(false);
  put('v:later', makeGroup({ z: 2, m: [1, 0, 0, 1, 10, 4] }));
  await sameShapes(room, ann);
  expect(placedShapes(ann.project).get('v:member').m).toEqual([1, 0, 0, 1, 10, 4]);
});
