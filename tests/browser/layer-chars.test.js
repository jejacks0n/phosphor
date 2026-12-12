// Each layer's own character settings (charsOf, setLayerChars, layerParams): an old document gives every layer the
// document's, a new layer copies the picked one's, and the left column (ControlPanel.vue) shows the picked layer's under
// its name, with the picture's settings only while the picture's layer is picked.
import { legacySlots } from '@/document/layerInfo.js';
import { test, expect, afterEach, vi, onTestFinished } from 'vitest';
import { userEvent } from 'vitest/browser';
import { createApp, nextTick } from 'vue';
import { i18n, locale } from '@/i18n';
import { createTestApp, loadImage, settle, cellsKey, openSections } from '../support/app.js';
import { drawnDocument } from '../support/scenes.js';
import { rectShape, ellipseShape, makeShape } from '@/document/shapes.js';
import { readScript } from '@/plugins/script';
import { unregisterScript } from '@/plugins/solvers';
import { usePluginStore } from '@/store/PluginStore';
import { onPlugin, onSolver } from '../support/pluginSolvers.js';
import { readProject, writeProject } from '@/document/projectIO.js';
import { CHAR_KEYS } from '@/store/settings.js';
import ControlPanel from '@/components/ControlPanel.vue';
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts';
import { halfColors } from '@/lib/Cells.js';
import { PALETTES } from '@/lib/ColorUtils.js';

let app = null, host = null;
afterEach(() => {
  unregisterScript('phosphor.outlines');
  app?.unmount();
  host?.remove();
  app = host = null;
});

const topLevel = (project) => Object.fromEntries(CHAR_KEYS.map((key) => [key, project[key]]));

async function blank() {
  const app = await createTestApp();
  await app.project.setBlankCanvas({ withLayer: true, cols: 20, rows: 10 });
  await settle(app.project);
  return app;
}

// A picture opened, as a new drawing: Layer 1 picked over it.
async function picture() {
  const app = await createTestApp();
  await loadImage(app.project, '/tests/fixtures/images/gradient.png', { cols: 20, rows: 10 });
  app.workspace.pickLayer('edit');
  return app;
}

test('an old document gives every layer today\'s settings and shows the same', async () => {
  const { project, workspace } = await createTestApp();
  Object.assign(project, { chars: '.:#', charChoice: 'best' }); // the document's, as a phase-1 file has them
  await drawnDocument(project, workspace);
  project.addShape(rectShape(2, 2, 12, 10, { fill: '#ff0000' }));
  project.commitEdit();
  await settle(project);
  const shown = cellsKey(project);
  const blob = await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() });
  expect(new TextDecoder().decode((await blob.arrayBuffer()).slice(0, 8))).toBe('PHOSPHOR'); // it fits the old form
  await project.openParts(await readProject(blob), { filename: 'old' });
  await settle(project);
  expect(project.layers.map((l) => l.id)).toEqual(['base', 'vector', 'edit']);
  expect(project.charsOf('edit')).toEqual(topLevel(project));
  expect(project.charsOf('vector')).toEqual(topLevel(project));
  expect(project.charsOf('base')).toEqual(topLevel(project));
  expect(project.lowerGroup.upper).toEqual([]);
  expect(cellsKey(project)).toEqual(shown);
});

test('changing Layer 1\'s characters leaves the picture alone', async () => {
  const { project } = await blank();
  project.paintStroke([{ x: 3, y: 4, alpha: 1 }, { x: 3, y: 5, alpha: 1 }], '#ff0000');
  project.commitEdit();
  await settle(project);
  const before = cellsKey(project), at = 2 * 20 + 3;
  project.markSaved();
  expect(project.isDirty).toBe(false);
  project.setLayerChars('edit', { chars: '#' });
  expect(project.isDirty).toBe(true); // a layer's own settings are saved with it
  await settle(project);
  expect(project.cells[at].char).toBe('#');
  const after = cellsKey(project);
  expect(after.filter((cell, i) => i !== at)).toEqual(before.filter((cell, i) => i !== at));
  expect(project.chars).not.toBe('#');
  expect(project.charsOf('edit').chars).toBe('#');
});

test('Layer 1\'s own settings are saved, in the stack form, and come back on open', async () => {
  const { project } = await blank();
  project.setLayerChars('edit', { chars: '#', charChoice: 'best' });
  const own = project.charsOf('edit');
  const blob = await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() });
  expect(new TextDecoder().decode((await blob.arrayBuffer()).slice(0, 8))).toBe('PHOSPHR2');
  await project.openParts(await readProject(blob), { filename: 'own' });
  await settle(project);
  expect(project.charsOf('edit')).toEqual(own);
  expect(project.charsOf('base')).toEqual(topLevel(project));
});

test('setLayerChars says whether anything changed', async () => {
  const { project } = await blank();
  expect(project.setLayerChars('base', { chars: project.chars })).toBe(false);
  expect(project.setLayerChars('base', { chars: '#' })).toBe(true);
  expect(project.chars).toBe('#');
  expect(project.setLayerChars('edit', { chars: project.charsOf('edit').chars })).toBe(false);
  expect(project.setLayerChars('edit', { chars: '@' })).toBe(true);
});

test('a new layer copies the picked layer\'s settings', async () => {
  const { project, workspace } = await blank();
  project.setLayerChars('edit', { chars: '#', charChoice: 'best', solids: 60 });
  workspace.pickLayer('edit');
  const id = project.addLayer('cells', workspace.pickedLayer);
  expect(project.charsOf(id)).toEqual(project.charsOf('edit'));
  workspace.pickLayer('base');
  const vector = project.addLayer('vector', 'base');
  expect(project.charsOf(vector)).toEqual(topLevel(project));
});

async function mountPanel(pinia, { sections = undefined } = {}) {
  if (sections !== null) openSections(sections); // null: as a new browser has them, each folded
  host = document.createElement('div');
  document.body.append(host);
  app = createApp(ControlPanel).use(pinia).use(i18n);
  app.mount(host);
  await nextTick();
}
const fieldsets = () => [...host.querySelectorAll('aside > fieldset')];
const sectionOf = (words) => fieldsets().find((set) => set.querySelector('legend')?.textContent.includes(words)); // Drawing's has none
const smoothing = () => host.querySelector('#smoothing'); // the picture's, in the Layer section with Base picked

test('a long layer name in the Layer legend is cut short on one line, with the whole name on hover', async () => {
  const { project, workspace, pinia } = await blank();
  project.renameLayer('edit', 'W'.repeat(100)); // as long as a name can be, in wide letters
  const name = project.layerById('edit').name;
  workspace.pickLayer('edit');
  await mountPanel(pinia);
  host.style.width = '280px'; // the panel at its narrowest
  await nextTick();
  const legend = sectionOf(name).querySelector('legend'), fold = legend.querySelector('button.fold'), title = fold.querySelector('.title');
  expect(title.textContent.trim()).toBe(`Layer ${name}`);
  expect(title.title).toBe(`Layer ${name}`);
  expect(title.scrollWidth).toBeGreaterThan(title.clientWidth); // cut short
  expect(getComputedStyle(title).textOverflow).toBe('ellipsis');
  expect(fold.getBoundingClientRect().height).toBeLessThan(20); // one line
  expect(fold.getBoundingClientRect().right).toBeLessThanOrEqual(legend.getBoundingClientRect().right + 0.5);
});

test('the Layer legend names the picked layer, and Smoothing and Image filters show only with Base picked', async () => {
  const { project, workspace, pinia } = await picture();
  workspace.pickLayer('edit');
  await mountPanel(pinia);
  expect(sectionOf('Layer Layer 1')).toBeTruthy();
  expect(sectionOf('Layer Layer 1').textContent).toContain('Controls how Layer 1 displays characters.');
  expect(smoothing()).toBeNull();
  expect(sectionOf('Image filters')).toBeUndefined();
  expect(host.querySelector('#smoothing')).toBeNull();
  expect(sectionOf('Adjustments')).toBeTruthy(); // the drawing's groups stay
  workspace.pickLayer('base');
  await nextTick();
  expect(sectionOf('Layer Base')).toBeTruthy();
  expect(sectionOf('Layer Base').textContent).not.toContain('Used where');
  expect(sectionOf('Layer Base').querySelector('#smoothing')).toBeTruthy(); // Smoothing, the picture's, with its layer
  expect(sectionOf('Image filters').disabled).toBe(false);
  expect(fieldsets().map((set) => (set.querySelector('legend .title') ?? set.querySelector('legend'))?.textContent.trim().split(/\s+/)[0] ?? set.ariaLabel))
    .toEqual(['Drawing', 'Layer', 'Transforms', 'Adjustments', 'Image']);
  const vector = project.addLayer('vector', 'edit');
  workspace.pickLayer(vector);
  await nextTick();
  expect(sectionOf('Layer Vector 1')).toBeTruthy(); // every layer converts something
  expect(smoothing()).toBeNull();
});

// The start screen has no drawing, so no Layer 1: the left column shows the base's character settings, the ones the next
// drawing starts with, whether the app just opened or New project left a drawing with Layer 1 picked.
test('with no drawing open, Characters shows the base\'s, not Layer 1\'s', async () => {
  const { project, workspace, pinia } = await picture();
  await mountPanel(pinia);
  expect(sectionOf('Layer Layer 1')).toBeTruthy();
  project.clearImage(); // Close project, Close without saving
  workspace.pickLayer('edit');
  await nextTick();
  expect(sectionOf('Layer Layer 1')).toBeUndefined();
  expect(sectionOf('Layer Base')).toBeTruthy();
  expect(host.textContent).not.toContain('Layer 1');
});

// A blank canvas has no picture of its own (its black is a stand-in, markUniform), so there's nothing for Smoothing to do.
test('a blank canvas, new or reopened, shows no Smoothing with Base picked', async () => {
  const { project, workspace, pinia } = await blank();
  workspace.pickLayer('base');
  await mountPanel(pinia);
  expect(sectionOf('Layer Base')).toBeTruthy();
  expect(smoothing()).toBeNull();
  expect(host.querySelector('#smoothing')).toBeNull();
  await project.openParts(await readProject(await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() })), { filename: 'blank' });
  await settle(project);
  workspace.pickLayer('base');
  await nextTick();
  expect(smoothing()).toBeNull();
});

// #200: Bake swaps in a new picture of its own making, which was never looked at for one color: a blank canvas baked was
// still all one color, but Smoothing and Image filters showed until a reload looked again and hid them.
test('#200: a blank canvas baked is still a blank canvas: no Smoothing and no Image filters, before a reload as after', async () => {
  const { project, workspace, pinia } = await blank();
  workspace.pickLayer('base');
  await mountPanel(pinia);
  project.invert = 100; // a slider moved, so there's something to bake: black comes out white, all over
  await settle(project);
  expect(project.canBake).toBe(true);
  await project.bake();
  await settle(project);
  await nextTick();
  expect(project.invert).toBe(0);
  expect(sectionOf('Layer Base')).toBeTruthy();
  expect([smoothing(), sectionOf('Image filters')]).toEqual([null, undefined]);
  expect(host.querySelector('#smoothing')).toBeNull();
  project.undo(); // the picture before the bake is the blank canvas's own, as marked
  await settle(project);
  await nextTick();
  expect(smoothing()).toBeNull();
});

// #200: Smoothing shows when it changes the drawing, and Image filters when there's a picture for them to work on.
// Into the image on a blank canvas puts the merged cells into the picture, a flat block for every grid pixel: the filters
// work on that, but Smoothing has nothing finer than a grid pixel to scale. Before a reload as after.
test('#200: Into the image on a blank canvas shows Image filters and no Smoothing, before a reload as after', async () => {
  const { project, workspace, pinia } = await blank();
  workspace.pickLayer('edit');
  project.paintStroke(Array.from({ length: 6 }, (_, k) => ({ x: 4 + k, y: 6, alpha: 1 })), '#ff5555');
  project.commitEdit();
  await project.mergeIntoPicture();
  await settle(project);
  workspace.pickLayer('base');
  await mountPanel(pinia);
  expect(sectionOf('Image filters')).toBeTruthy();
  expect(smoothing()).toBeNull();
  await project.openParts(await readProject(await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() })), { filename: 'into' });
  await settle(project);
  workspace.pickLayer('base');
  await nextTick();
  expect(sectionOf('Image filters')).toBeTruthy();
  expect(smoothing()).toBeNull();
});

// #200: Smoothing scales the base's own pixels to the grid as well as the picture. A picture merged down onto a blank
// canvas's base lives in those pixels, finer than a grid pixel, so Smoothing changes it and shows; paint laid a grid pixel
// at a time doesn't. Undo takes it away again, redo brings it back, and a reload keeps it.
test('#200: a picture merged down onto the base shows Smoothing; paint on the base alone does not', async () => {
  const { project, workspace, pinia } = await blank();
  workspace.pickLayer('base');
  project.paintStroke(Array.from({ length: 6 }, (_, k) => ({ x: 4 + k, y: 6, alpha: 1 })), '#ff5555');
  project.commitEdit();
  await settle(project);
  await mountPanel(pinia);
  expect(smoothing()).toBeNull();
  const canvas = Object.assign(document.createElement('canvas'), { width: 200, height: 100 }), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#55ff55';
  ctx.arc(100, 50, 40, 0, 2 * Math.PI);
  ctx.fill(); // a circle: its edges cross grid pixels
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
  const id = await project.addPictureToLayer(new File([blob], 'circle.png', { type: 'image/png' }));
  await settle(project);
  workspace.pickLayer('base');
  await nextTick();
  expect(smoothing()).toBeNull(); // on a layer of its own, Smoothing doesn't reach it
  project.mergeDown(id);
  await settle(project);
  workspace.pickLayer('base');
  await nextTick();
  expect(smoothing()).toBeTruthy();
  expect(sectionOf('Image filters')).toBeUndefined(); // still no picture of its own for the filters
  project.undo();
  await settle(project);
  workspace.pickLayer('base');
  await nextTick();
  expect(smoothing()).toBeNull();
  project.redo();
  await settle(project);
  workspace.pickLayer('base');
  await nextTick();
  expect(smoothing()).toBeTruthy();
  await project.openParts(await readProject(await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() })), { filename: 'merged' });
  await settle(project);
  workspace.pickLayer('base');
  await nextTick();
  expect(smoothing()).toBeTruthy();
});

test('Layer starts folded like the slider groups, opens on its title with Smoothing in it, and stays open when the panel comes back', async () => {
  const { workspace, pinia } = await picture();
  workspace.pickLayer('base');
  await mountPanel(pinia, { sections: null });
  const fold = (words) => sectionOf(words).querySelector('legend button.fold');
  // each starts folded
  for (const words of ['Layer', 'Transforms', 'Adjustments', 'Image filters']) expect(fold(words).getAttribute('aria-expanded'), words).toBe('false');
  expect(sectionOf('Layer').classList).toContain('folded');
  expect(host.querySelector('#charChoice').checkVisibility()).toBe(false);
  expect(host.querySelector('#smoothing').checkVisibility()).toBe(false);
  fold('Layer').click();
  await nextTick();
  expect(fold('Layer').getAttribute('aria-expanded')).toBe('true');
  expect(host.querySelector('#charChoice').checkVisibility()).toBe(true);
  expect(host.querySelector('#smoothing').checkVisibility()).toBe(true);
  expect(host.querySelector('#group-adjust').checkVisibility()).toBe(false); // the others stay folded
  expect(JSON.parse(localStorage.getItem('phosphor.panel.open'))).toEqual(['characters']);
  app.unmount();
  host.remove();
  await mountPanel(pinia, { sections: null });
  expect(fold('Layer').getAttribute('aria-expanded')).toBe('true');
  fold('Layer').click();
  await nextTick();
  expect(host.querySelector('#charChoice').checkVisibility()).toBe(false);
});

test('the Layer note says what a vector layer converts', async () => {
  const { project, workspace, pinia } = await blank();
  const id = project.addLayer('vector', 'edit');
  workspace.pickLayer(id);
  await mountPanel(pinia);
  expect(sectionOf('Layer Vector 1').textContent).toContain('Controls how Vector 1 displays characters.');
});

test('Choose characters edits the picked layer', async () => {
  const { project, workspace, pinia } = await blank();
  const id = project.addLayer('cells', 'edit');
  workspace.pickLayer(id);
  await mountPanel(pinia);
  const select = host.querySelector('#charChoice');
  select.value = 'best';
  select.dispatchEvent(new Event('change'));
  await nextTick();
  expect(project.charsOf(id).charChoice).toBe('best');
  expect(project.charsOf('edit').charChoice).toBe('random');
  expect(project.charChoice).toBe('random');
  expect(select.value).toBe('best');
  workspace.pickLayer('edit');
  await nextTick();
  expect(host.querySelector('#charChoice').value).toBe('random');
});

// #207: under Best match with Full color ▄ shows both halves exactly, whatever Pattern light says, so its slider hides
// there; By shape and a palette (Threshold or not) keep it, Solids stays, and a value set under a palette waits unseen.
test('Pattern light shows with Best match on a palette or By shape, not Best match on Full color; Solids stays', async () => {
  const { project, workspace, pinia } = await blank(); // Full color
  const light = () => host.querySelector('#patternLight'), solids = () => host.querySelector('#solids');
  project.setLayerChars('base', { charChoice: 'best' });
  workspace.pickLayer('base');
  await mountPanel(pinia);
  expect(light()).toBeNull();
  expect(solids()).toBeTruthy();

  project.quantize = 'cga';
  await nextTick();
  expect(light().value).toBe('100');
  project.setLayerChars('base', { patternLight: 30 });
  project.threshold = 50; // whether it does anything here depends on the sliders: it stays
  await nextTick();
  expect(light().value).toBe('30');
  project.quantize = 'none';
  await nextTick();
  expect(light()).toBeNull();
  expect(project.charsOf('base').patternLight).toBe(30);
  project.quantize = 'cga';
  await nextTick();
  expect(light().value).toBe('30');

  // Each layer's own way of choosing: Layer 1 by shape over a base of Best match, on Full color.
  project.quantize = 'none';
  project.setLayerChars('edit', { charChoice: 'shape' });
  await nextTick();
  expect(light()).toBeNull();
  workspace.pickLayer('edit');
  await nextTick();
  expect(light().value).toBe('100');
  expect(solids()).toBeTruthy();
  // And the other way round: Layer 1 on Best match, the base by shape.
  project.setLayerChars('edit', { charChoice: 'best' });
  project.setLayerChars('base', { charChoice: 'shape' });
  await nextTick();
  expect(light()).toBeNull();
  expect(solids()).toBeTruthy();
  workspace.pickLayer('base');
  await nextTick();
  expect(light().value).toBe('30');
});

test('a layer\'s own settings keep the room off', async () => {
  const { project } = await blank();
  expect(!!legacySlots(project.layers, project.baseChars)).toBe(true);
  project.setLayerChars('edit', { seed: 'another' });
  expect(!!legacySlots(project.layers, project.baseChars)).toBe(false);
  project.setLayerChars('edit', { seed: project.seed });
  expect(!!legacySlots(project.layers, project.baseChars)).toBe(true);
});

test('Flatten gives every layer the base\'s settings as they come out, and undo gives each its own back', async () => {
  const { project } = await blank();
  project.setLayerChars('edit', { chars: '#', charChoice: 'best' });
  const own = project.charsOf('edit');
  expect(await project.flattenDrawing({ layer: 'edit' })).toBe(true);
  await settle(project);
  expect(project.charsOf('edit')).toEqual(topLevel(project));
  expect(project.lowerGroup.cells).toBe('edit');
  project.undo();
  await settle(project);
  expect(project.charsOf('edit')).toEqual(own);
});

test('in a room the host sets one layer\'s settings, and the others keep theirs, with no undo step', async () => {
  const { project } = await blank();
  const other = project.addLayer('cells', 'edit');
  project.startSharing({ send: () => {}, role: 'host', me: 'mine' });
  try {
    const sent = vi.spyOn(project, 'sendLayers');
    expect(project.setLayerChars('edit', { chars: '#' })).toBe(true);
    project.commitLayerChars();
    expect(project.charsOf('edit').chars).toBe('#');
    expect(project.charsOf(other).chars).toBe(project.chars);
    expect(project.chars).not.toBe('#');
    expect(sent).toHaveBeenCalledWith({ by: 'mine' });
    expect(project.history.canUndo).toBe(false);
    project.setLayerChars('base', { seed: 'the base' });
    project.commitLayerChars();
    expect(project.charsOf('edit').seed).not.toBe('the base'); // the base's own change leaves the layers' alone
    project.applySettings({ seed: 'heard' }); // as an artist hears the host's
    expect(project.charsOf('edit').chars).toBe('#');
    expect(project.seed).toBe('heard');
  } finally {
    project.stopSharing();
  }
});

test('in a room the Characters section follows the pick, as alone, and the host edits the picked layer', async () => {
  const { project, workspace, pinia } = await blank();
  workspace.pickLayer('edit');
  project.startSharing({ send: () => {}, role: 'host', me: 'mine' });
  try {
    await mountPanel(pinia);
    expect(sectionOf('Layer Layer 1')).toBeTruthy();
    const select = host.querySelector('#charChoice');
    select.value = 'best';
    select.dispatchEvent(new Event('change'));
    await nextTick();
    expect(project.charsOf('edit').charChoice).toBe('best');
    expect(project.charChoice).toBe('random');
    expect(select.value).toBe('best');
  } finally {
    project.stopSharing();
  }
});

test('in a room an artist sees the picked layer\'s settings, off, with the reason', async () => {
  const { project, workspace, pinia } = await blank();
  project.setLayerChars('edit', { charChoice: 'best' });
  project.commitLayerChars();
  workspace.pickLayer('edit');
  project.startSharing({ send: () => {}, role: 'artist', me: 'ann' });
  try {
    await mountPanel(pinia);
    const section = sectionOf('Layer Layer 1');
    expect(section.disabled).toBe(true);
    expect(section.title).toBe('Only the host changes character settings in a room.');
    expect(host.querySelector('#charChoice').value).toBe('best');
  } finally {
    project.stopSharing();
  }
});

// A circle drawn on a vector layer, in the lower group (right on Base, converted with Base's settings) or as an upper
// layer (above Layer 1, its own settings differing only in a seed they don't use), every layer set to settings: the
// cells it shows.
// moved: the circle drawn first a few cells over and composed, then moved, so what an upper layer kept of it catches up.
// under: Base's and Layer 1's settings, when not settings (an upper layer only).
// looks: what Copy takes of each cell instead (storedLookAt), as it shows (with brightness at 120 to show it's stored).
async function circleOn(where, settings, { moved = false, under = settings, looks = false } = {}) {
  const { project, workspace } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 24, rows: 24, quantize: 'cga', ...(looks && { brightness: 120 }) });
  await settle(project);
  const vector = project.addLayer('vector', where);
  for (const id of ['base', 'edit']) project.setLayerChars(id, under);
  project.setLayerChars(vector, where === 'base' ? settings : { ...settings, seed: 'its own' }); // an upper layer by its settings
  workspace.pickLayer(vector);
  const key = project.addShape(ellipseShape(2.3 - 3 * moved, 3.1 + 5 * moved, 21.6 - 3 * moved, 22.4 + 5 * moved, { fill: '#ff5555' }));
  project.commitEdit();
  await settle(project);
  if (moved) {
    project.updateShapes([[key, { ...project.shapes.get(key), points: ellipseShape(2.3, 3.1, 21.6, 22.4).points }]]);
    project.commitEdit();
    await settle(project);
  }
  expect(project.lowerGroup.upper.length).toBe(where === 'base' ? 0 : 1);
  if (!looks) return cellsKey(project);
  const shows = (hex) => project.renderer.effective(hex, project.processParams).hex;
  return project.cells.map((cell, i) => {
    const look = project.storedLookAt(i % 24, Math.floor(i / 24));
    return [cellsKey(project)[i], `${look.char}${shows(look.fg)}${shows(look.bg)}`];
  });
}
const halfBlocks = new Set([' ', '█', '▀', '▄']);

for (const [name, settings] of [['By shape', { charChoice: 'shape', solids: 0 }], ['Best match', { charChoice: 'best', chars: '▄░▒▓█', solids: 0 }]]) {
  test(`under ${name} a circle on an upper vector layer picks the characters it does in the lower group`, async () => {
    const lower = await circleOn('base', settings), upper = await circleOn('edit', settings);
    expect(lower.some((cell) => !halfBlocks.has(cell[0]))).toBe(true); // its edges cross cells
    expect(upper).toEqual(lower);
    expect(await circleOn('edit', settings, { moved: true })).toEqual(lower);
  });
}

test('By shape on an upper vector layer over a picture of Random picks the characters it does in the lower group', async () => {
  const settings = { charChoice: 'shape', solids: 0 };
  const lower = await circleOn('base', settings), upper = await circleOn('edit', settings, { under: { charChoice: 'random' } });
  const reached = lower.map((cell, i) => i).filter((i) => !lower[i].endsWith('#000000#000000'));
  expect(reached.length).toBeGreaterThan(50);
  expect(reached.map((i) => upper[i])).toEqual(reached.map((i) => lower[i]));
});

// White paint at half opacity over black, on Base, on a cells layer in Base's group (converted with Base's settings) or on
// an upper cells layer (its own, differing only in a seed they don't use), every layer set to settings: the cell it's in.
async function paintedOn(where, settings) {
  const { project, workspace } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 8, rows: 8, quantize: 'cga' });
  await settle(project);
  for (const id of ['base', 'edit']) project.setLayerChars(id, settings);
  const layer = where === 'base' ? 'base' : where === 'group' ? 'edit' : project.addLayer('cells', 'edit');
  if (where === 'upper') project.setLayerChars(layer, { ...settings, seed: 'its own' });
  workspace.pickLayer(layer);
  project.paintStroke([{ x: 3, y: 4, alpha: 1 }, { x: 3, y: 5, alpha: 1 }], '#ffffff', { opacity: 50 });
  project.commitEdit();
  await settle(project);
  expect(project.lowerGroup.upper.length).toBe(where === 'upper' ? 1 : 0);
  return project.cells[2 * 8 + 3];
}

test('R7: under Best match paint on an upper cells layer makes the cell the same paint makes in Base\'s group', async () => {
  const settings = { charChoice: 'best', chars: '▄░▒▓█', solids: 0 };
  const group = await paintedOn('group', settings), upper = await paintedOn('upper', settings);
  // Paint isn't dithered: the half-white snaps to one CGA gray, solid, not a shade of two
  const [top, bottom] = halfColors(group);
  expect(top).toEqual(bottom);
  expect(PALETTES.cga.some((c) => c.r === top.r && c.g === top.g && c.b === top.b)).toBe(true);
  expect([upper.char, upper.fg.hex, upper.bg.hex]).toEqual([group.char, group.fg.hex, group.bg.hex]);
});

// docs/model.md, Known departures: Base's own strokes are its pixels, matched with the picture before the palette, so the
// same half-white on Base is a shade of two grays, where a layer's paint is one.
test('known departure: under Best match half paint on Base is a shade, where a layer\'s is one palette gray', async () => {
  const base = await paintedOn('base', { charChoice: 'best', chars: '▄░▒▓█', solids: 0 });
  expect([base.char, base.fg.hex, base.bg.hex]).toEqual(['▒', '#555555', '#aaaaaa']);
});

// The report: a picture added to a drawing as a layer, then By shape picked for that layer, showed half blocks alone.
// A picture on a layer's paint holds more than a grid pixel's detail, as shapes do. Added with Base picked (the paint
// finer than the grid), every layer set to settings: in the lower group (its settings Base's) or an upper
// layer (its own, differing only in a seed they don't use), the cells shown.
async function pictureOn(where, settings) {
  const { project, workspace } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 24, rows: 24, quantize: 'cga' });
  await settle(project);
  for (const id of ['base', 'edit']) project.setLayerChars(id, settings);
  workspace.pickLayer('base');
  const canvas = Object.assign(document.createElement('canvas'), { width: 240, height: 240 }), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ff5555';
  ctx.arc(120, 120, 100, 0, 2 * Math.PI);
  ctx.fill(); // a circle on nothing: its edges cross cells
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
  const id = await project.addPictureToLayer(new File([blob], 'circle.png', { type: 'image/png' }));
  if (where !== 'base') project.setLayerChars(id, { ...settings, seed: 'its own' });
  await settle(project);
  expect(project.paintOf(id).scale).toBeGreaterThan(1);
  expect(project.lowerGroup.upper.length).toBe(where === 'base' ? 1 : 2);
  return cellsKey(project);
}

test('R7: By shape on a picture added as a layer picks the characters it does in the lower group', async () => {
  const settings = { charChoice: 'shape', chars: '▄▀▌▐█', solids: 0 };
  const lower = await pictureOn('base', settings), upper = await pictureOn('own', settings);
  expect(lower.some((cell) => !halfBlocks.has(cell[0]))).toBe(true); // ▌ at the circle's sides: finer than a grid pixel
  expect(upper).toEqual(lower);
});

// A small rect inside a big ellipse on an upper vector layer of its own settings, on a 40 x 64 canvas: moved times
// (each an edit of its own) 0.7 grid pixels down and right, or drawn there to begin with (none), then
// rendered whole at another brightness.
async function movedInside(settings, moves) {
  const { project, workspace } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 40, rows: 64, quantize: 'cga' });
  await settle(project);
  const vector = project.addLayer('vector', 'edit');
  project.setLayerChars(vector, { ...settings, seed: 'its own' });
  workspace.pickLayer(vector);
  project.addShape(ellipseShape(2.3, 3.1, 37.6, 60.4, { fill: '#ff5555' }));
  const rect = (d) => rectShape(10.4 + d, 20.2 + d, 14.7 + d, 26.6 + d, { fill: '#55ff55' }).points;
  const key = project.addShape(makeShape({ points: rect(moves ? 0 : 0.7 * 6), closed: true, fill: '#55ff55' }));
  project.commitEdit();
  await settle(project);
  for (let i = 1; i <= moves; i++) {
    project.updateShapes([[key, { ...project.shapes.get(key), points: rect(0.7 * i) }]]);
    project.commitEdit();
    await settle(project);
  }
  project.brightness = 120; // a whole render that reads the layer again
  project.render();
  await settle(project);
  return cellsKey(project);
}

for (const [name, settings] of [['By shape', { charChoice: 'shape', solids: 0 }], ['Random', { charChoice: 'random' }]]) {
  test(`under ${name} an upper vector layer moved in small steps, then rendered whole, shows what a fresh drawing does`, async () => {
    expect(await movedInside(settings, 6)).toEqual(await movedInside(settings, 0));
  });
}

for (const [name, settings] of [['By shape', { charChoice: 'shape', solids: 0 }], ['Best match', { charChoice: 'best', chars: '▄░▒▓█', solids: 0 }]]) {
  test(`under ${name} Copy takes the colors an upper vector layer's cells show`, async () => {
    const looks = await circleOn('edit', settings, { looks: true });
    expect(looks.filter(([shown]) => !halfBlocks.has(shown[0])).length).toBeGreaterThan(4);
    expect(looks.map(([, look]) => look)).toEqual(looks.map(([shown]) => shown));
  });
}

for (const [name, settings] of [['By shape', { charChoice: 'shape', solids: 0 }], ['Best match', { charChoice: 'best', chars: '▄░▒▓█', solids: 0 }]]) {
  test(`under ${name} Copy takes the colors an upper vector layer's cells show under a layer above, composing it once`, async () => {
    const { project, workspace } = await createTestApp();
    await project.setBlankCanvas({ withLayer: true, cols: 24, rows: 24, quantize: 'cga', brightness: 120 });
    await settle(project);
    const vector = project.addLayer('vector', 'edit');
    project.setLayerChars(vector, { ...settings, seed: 'its own' });
    workspace.pickLayer(vector);
    project.addShape(ellipseShape(2.3, 3.1, 21.6, 22.4, { fill: '#ff5555' }));
    project.commitEdit();
    const above = project.addLayer('cells', vector); // its characters over every cell, the colors the ones under
    workspace.pickLayer(above);
    const all = Array.from({ length: 24 * 12 }, (_, i) => ({ col: i % 24, row: Math.floor(i / 24) }));
    project.writeEditCells(all.map((cell) => ({ ...cell, attrs: { char: '#' } })));
    project.commitEdit();
    await settle(project);
    expect(project.lowerGroup.upper.slice(-2)).toEqual([vector, above]);
    const composes = vi.spyOn(project.renderer, 'composeUpper');
    const { shown } = project.copySelection(project.gridRect(), [above]);
    expect(composes.mock.calls.length).toBeLessThanOrEqual(2); // the level once for the whole copy, not once a cell
    composes.mockRestore();
    const shows = (hex) => project.renderer.effective(hex, project.processParams).hex;
    const reached = all.map((cell, i) => i).filter((i) => shown[i]); // where a shape is
    expect(reached.length).toBeGreaterThan(100);
    expect(reached.map((i) => `${shown[i].char}${shows(shown[i].fg)}${shows(shown[i].bg)}`)).toEqual(reached.map((i) => cellsKey(project)[i]));
    expect(reached.map((i) => shown[i])).toEqual(reached.map((i) => project.storedLookAt(all[i].col, all[i].row))); // as a cell at a time
  });
}

// An upper vector layer under By shape keeps its samples (Renderer.sampleBytes) only while it's an upper By shape layer,
// and every layer's together within the renderer's budget, the oldest given up first.
async function sampled() {
  const { project, workspace } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 40, rows: 64, quantize: 'cga' });
  await settle(project);
  const vector = project.addLayer('vector', 'edit');
  project.setLayerChars(vector, { charChoice: 'shape', seed: 'its own' });
  workspace.pickLayer(vector);
  project.addShape(ellipseShape(2.3, 3.1, 37.6, 60.4, { fill: '#ff5555' }));
  project.commitEdit();
  await settle(project);
  expect(project.renderer.sampleBytes).toBeGreaterThan(0);
  return { project, vector };
}

test('an upper vector layer gives its By shape samples back once it\'s Random', async () => {
  const { project, vector } = await sampled();
  project.setLayerChars(vector, { charChoice: 'random' });
  project.render(); // as the app does on a layer's settings changing
  await settle(project);
  expect(project.renderer.sampleBytes).toBe(0);
});

test('an upper vector layer gives its By shape samples back once it joins the lower group', async () => {
  const { project, vector } = await sampled();
  for (const id of ['base', 'edit']) project.setLayerChars(id, project.charsOf(vector));
  project.moveLayer(vector, 1); // right on Base, with its settings
  await settle(project);
  expect(project.lowerGroup.upper).toEqual([]);
  expect(project.renderer.sampleBytes).toBe(0);
});

test('the By shape samples of upper layers stay within the renderer\'s budget, and what shows doesn\'t change', async () => {
  const { project } = await sampled();
  const shown = cellsKey(project), all = project.renderer.sampleBytes;
  project.renderer.sampleBudget = Math.floor(all / 3);
  project.render();
  await settle(project);
  expect(project.renderer.sampleBytes).toBeLessThanOrEqual(project.renderer.sampleBudget);
  expect(project.renderer.sampleBytes).toBeGreaterThan(0);
  expect(cellsKey(project)).toEqual(shown);
});

// Every character setting is an undo step on every layer: a pick, a set typed or picked, a slider's drag (and a run of
// key nudges), the seed typed or rolled. Each undone puts the layer's settings back and leaves the others alone.
async function undoable(pick) {
  const { project, workspace, pinia } = await blank();
  workspace.pickLayer(pick);
  await mountPanel(pinia);
  const version = project.history.version;
  const steps = () => project.history.version - version;
  return { project, workspace, steps, field: (id) => host.querySelector(`#${id}`) };
}
const change = async (el, value, type = 'change') => {
  el.value = value;
  el.dispatchEvent(new Event(type));
  await nextTick();
};

test('Choose characters picked is one undo step, on a layer and on Base', async () => {
  for (const pick of ['edit', 'base']) {
    const { project, steps, field } = await undoable(pick);
    await change(field('charChoice'), 'best');
    expect(project.charsOf(pick).charChoice, pick).toBe('best');
    expect(steps()).toBe(1);
    project.undo();
    expect(project.charsOf(pick).charChoice).toBe('random');
    project.redo();
    expect(project.charsOf(pick).charChoice).toBe('best');
  }
});

test('the Characters set typed is one undo step, a set picked from ▾ another, and its field keeps Cmd+Z for its own typing', async () => {
  const { project, workspace, steps, field } = await undoable('edit');
  const was = project.charsOf('edit').chars;
  const input = field('chars');
  await change(input, '#@');
  expect(project.charsOf('edit').chars).toBe('#@');
  await change(host.querySelector('.charset-field select'), '1');
  expect(project.charsOf('edit').chars).not.toBe('#@');
  expect(steps()).toBe(2);
  const keys = createApp({ setup() { useKeyboardShortcuts(project, workspace); return () => null; } });
  keys.mount(document.createElement('div'));
  try {
    input.focus();
    const set = input.value;
    input.value = '#@x'; // typed, not committed yet
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true }));
    expect(steps()).toBe(2); // the field's own, not the app's
    input.value = set; // what the field's own undo does, which a dispatched key doesn't; the field commits on blur
    input.blur();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, cancelable: true }));
    expect(project.charsOf('edit').chars).toBe('#@');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, cancelable: true }));
    expect(project.charsOf('edit').chars).toBe(was);
  } finally {
    keys.unmount();
  }
});

test('a Solids drag is one undo step, and key nudges a moment apart are one more', async () => {
  const { project, steps, field } = await undoable('edit');
  project.setLayerChars('edit', { charChoice: 'best' });
  project.commitLayerChars();
  await nextTick();
  const start = steps(), slider = field('solids');
  for (const value of [30, 40, 50]) await change(slider, String(value), 'input');
  slider.dispatchEvent(new Event('pointerdown'));
  await change(slider, '55');
  expect(project.charsOf('edit').solids).toBe(55);
  expect(steps() - start).toBe(1);
  for (const value of [56, 57, 58]) await change(slider, String(value)); // arrow keys: each a change, a nudge
  expect(steps() - start).toBe(2);
  project.undo();
  expect(project.charsOf('edit').solids).toBe(55);
  project.undo();
  expect(project.charsOf('edit').solids).toBe(25);
  expect(project.charsOf('base').solids).toBe(25);
});

test('the seed typed is one undo step, and the dice roll another', async () => {
  const { project, steps, field } = await undoable('edit');
  const was = project.charsOf('edit').seed;
  await change(field('seed'), 'typed');
  expect(project.charsOf('edit').seed).toBe('typed');
  host.querySelector('#seed + button').click();
  await nextTick();
  const rolled = project.charsOf('edit').seed;
  expect(rolled).not.toBe('typed');
  expect(steps()).toBe(2);
  project.undo();
  expect(project.charsOf('edit').seed).toBe('typed');
  project.undo();
  expect(project.charsOf('edit').seed).toBe(was);
  expect(project.seed).toBe(was);
});

test('with real keys: a seed typed and entered, then Cmd+Z, undoes the step and the field shows it; typing not yet entered keeps Cmd+Z its own', async () => {
  const { project, workspace } = await undoable('edit');
  const keys = createApp({ setup() { useKeyboardShortcuts(project, workspace); return () => null; } });
  keys.mount(document.createElement('div'));
  try {
    const was = project.charsOf('edit').seed, seed = host.querySelector('#seed');
    await userEvent.click(seed);
    await userEvent.keyboard('{Control>}a{/Control}{Meta>}a{/Meta}typed{Enter}');
    expect(project.charsOf('edit').seed).toBe('typed');
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}');
    expect(project.charsOf('edit').seed).toBe(was); // the app's undo: the step
    await nextTick();
    expect(seed.value).toBe(was);
    expect(project.canRedo).toBe(true);
    seed.blur();
    await nextTick();
    expect(project.charsOf('edit').seed).toBe(was); // no step on the way out
    expect(project.canRedo).toBe(true);

    await userEvent.click(seed);
    await userEvent.keyboard('more');
    const version = project.history.version;
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}');
    expect(project.history.version).toBe(version); // the field's own typing, not entered yet
    expect(project.canRedo).toBe(true);
  } finally {
    keys.unmount();
  }
});

// A plugin solver of the kind By shape is: Outlines, with a slider, a checkbox and a choice.
const OUTLINES = readScript({ default: { solvers: [{
  id: 'outlines', name: 'Outlines', styles: ['ansi', 'ascii'], reach: 1, chars: '/\\-|', solve: () => ({ char: '|', fg: 0, bg: 0 }),
  options: [
    { id: 'threshold', kind: 'slider', name: 'Threshold', min: 0, max: 100, step: 1, default: 40 },
    { id: 'thin', kind: 'checkbox', name: 'Thin', default: false },
    { id: 'look', kind: 'choice', name: 'Look', choices: ['a', 'b', 'c'], default: 0 },
  ],
}] } }).solvers[0];

test('a layer on a plugin solver: params carry it while it is registered and on; a stand-in reason otherwise', async () => {
  const { project, pinia } = await blank();
  const plugins = usePluginStore(pinia);
  const ref = await onSolver(OUTLINES, { pinia });
  project.setLayerChars('edit', { charChoice: ref });
  project.commitLayerChars();
  expect(project.layerParams.get('edit')).toMatchObject({ charMode: 'shape', solver: ref, wantedSolver: ref, standIn: null, solverOptions: { threshold: 40, thin: false, look: 0 } });
  project.setLayerChars('base', { charChoice: ref });
  expect(project.processParams).toMatchObject({ charMode: 'shape', solver: ref, standIn: null });
  plugins.dropScript('phosphor.outlines');
  expect(project.layerParams.get('edit')).toMatchObject({ charMode: 'shape', solver: null, wantedSolver: ref, standIn: 'missing', solverOptions: {} });
  expect(project.processParams).toMatchObject({ solver: null, standIn: 'missing' });
  plugins.useScript('phosphor.outlines', 'h', { solvers: [OUTLINES] });
  expect(project.layerParams.get('edit').solver).toBe(ref);
  await plugins.setEnabled?.('phosphor.outlines', false);
  if (plugins.setEnabled) expect(project.layerParams.get('edit')).toMatchObject({ solver: null, standIn: 'off' });
  project.setLayerChars('edit', { charChoice: 'shape' });
  expect(project.layerParams.get('edit')).toMatchObject({ solver: null, wantedSolver: null, standIn: null, solverOptions: {} });
});

test('a layer choosing a plugin solver keeps its name and its plugin\'s with the drawing, the latest last, at most 32', async () => {
  const { project, pinia } = await blank();
  const ref = await onSolver(OUTLINES, { pinia });
  expect(project.solverNames).toEqual({});
  project.setLayerChars('edit', { charChoice: ref });
  project.commitLayerChars();
  expect(project.solverNames).toEqual({ [ref]: { name: 'Outlines', plugin: 'Midnight' } }); // the helper's plugin is Midnight's manifest
  project.setLayerChars('base', { charChoiceAscii: ref.replace('/outlines', '/gone') }); // not registered: nothing to name
  expect(Object.keys(project.solverNames)).toEqual([ref]);
  const many = [];
  for (let p = 0; p < 5; p++) {
    many.push(...(await onPlugin({ solvers: Array.from({ length: 8 }, (_, i) => ({ ...OUTLINES, id: `s${i}` })) }, { pinia, pluginId: `jane.many${p}` })).solvers);
  }
  for (const each of many) project.setLayerChars('edit', { charChoice: each });
  expect(Object.keys(project.solverNames)).toEqual(many.slice(-32)); // Outlines and the first 7 gone
  project.setLayerChars('edit', { charChoice: many[20] });
  expect(Object.keys(project.solverNames).at(-1)).toBe(many[20]); // chosen again: the latest
  expect(Object.keys(project.solverNames)).toHaveLength(32);
});

// Words by language: the names a drawing keeps are those shown when the layer chose the solver, plain strings.
test('a solver named in several languages is kept by the name shown when it was chosen', async () => {
  onTestFinished(() => { locale.value = 'en'; });
  const { project, pinia } = await blank();
  locale.value = 'fr';
  const ref = await onSolver({ ...OUTLINES, name: { en: 'Outlines', fr: 'Contours' } }, { pinia });
  project.setLayerChars('edit', { charChoice: ref });
  expect(project.solverNames).toEqual({ [ref]: { name: 'Contours', plugin: 'Midnight' } });
});

test('a plugin solver chosen for the other style does not count', async () => {
  const { project, pinia } = await blank();
  const ref = await onSolver(OUTLINES, { pinia });
  project.setLayerChars('edit', { charChoiceAscii: ref });
  expect(project.layerParams.get('edit')).toMatchObject({ solver: null, wantedSolver: null, standIn: null });
  project.renderStyle = 'ascii';
  expect(project.layerParams.get('edit')).toMatchObject({ solver: ref, charMode: 'shape' });
});

test('options are one undo step each, kept per solver ref, and survive a save and an open', async () => {
  const { project, pinia } = await blank();
  const ref = await onSolver(OUTLINES, { pinia });
  project.setLayerChars('edit', { charChoice: ref });
  project.commitLayerChars();
  const steps = project.history.version;
  project.setLayerChars('edit', { solverOptions: { [ref]: { threshold: 70, thin: true } } });
  project.commitLayerChars();
  expect(project.history.version).toBe(steps + 1);
  expect(project.layerParams.get('edit').solverOptions).toEqual({ threshold: 70, thin: true, look: 0 });
  expect(project.setLayerChars('edit', { solverOptions: { [ref]: { threshold: 70, thin: true } } })).toBe(false); // the same by value
  project.setLayerChars('edit', { solverOptions: { [ref]: { threshold: 70, thin: true }, 'plugin:jane.other/x': { a: 1 } } });
  project.commitLayerChars();
  project.undo();
  expect(project.charsOf('edit').solverOptions).toEqual({ [ref]: { threshold: 70, thin: true } });
  project.redo();
  const own = project.charsOf('edit');
  const blob = await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() });
  await project.openParts(await readProject(blob), { filename: 'options' });
  await settle(project);
  expect(project.charsOf('edit')).toEqual(own);
  expect(project.charsOf('edit').solverOptions['plugin:jane.other/x']).toEqual({ a: 1 });
});

test('nudges to two options a moment apart are two undo steps; nudges to one are one', async () => {
  const { project, pinia } = await blank();
  const ref = await onSolver(OUTLINES, { pinia });
  project.setLayerChars('edit', { charChoice: ref });
  project.commitLayerChars();
  const steps = project.history.version;
  const nudge = (values) => {
    project.setLayerChars('edit', { solverOptions: { [ref]: { ...project.layerParams.get('edit').solverOptions, ...values } } });
    project.commitLayerChars({ nudge: true });
  };
  nudge({ look: 1 }); // the first change to options none were kept for: keyed by the one changed, not the first declared
  nudge({ threshold: 41 });
  expect(project.history.version).toBe(steps + 2);
  nudge({ threshold: 42 });
  nudge({ threshold: 43 });
  expect(project.history.version).toBe(steps + 2); // the same slider's nudges extend its step
  nudge({ look: 2 });
  expect(project.history.version).toBe(steps + 3);
  project.undo();
  expect(project.layerParams.get('edit').solverOptions).toEqual({ threshold: 43, thin: false, look: 1 });
  project.undo();
  expect(project.layerParams.get('edit').solverOptions).toEqual({ threshold: 40, thin: false, look: 1 });
});

test('options of an older or newer version fall back to their defaults', async () => {
  const { project, pinia } = await blank();
  const ref = await onSolver(OUTLINES, { pinia });
  project.setLayerChars('edit', { charChoice: ref, solverOptions: { [ref]: { threshold: 900, thin: 'yes', look: 7, gone: 1 } } });
  expect(project.layerParams.get('edit').solverOptions).toEqual({ threshold: 40, thin: false, look: 0 });
  project.setLayerChars('edit', { solverOptions: { [ref]: { threshold: 10, look: 2 } } });
  expect(project.layerParams.get('edit').solverOptions).toEqual({ threshold: 10, thin: false, look: 2 });
});

test('pluginSolverLayers names the layers on a plugin solver, stand-ins included', async () => {
  const { project, pinia } = await blank();
  const plugins = usePluginStore(pinia);
  const ref = await onSolver(OUTLINES, { pinia });
  expect(project.pluginSolverLayers).toEqual([]);
  project.setLayerChars('edit', { charChoice: ref });
  project.setLayerChars('base', { charChoice: ref });
  expect(project.pluginSolverLayers).toEqual([{ id: 'base', name: 'Base' }, { id: 'edit', name: 'Layer 1' }]);
  plugins.dropScript('phosphor.outlines');
  expect(project.pluginSolverLayers.map(({ id }) => id)).toEqual(['base', 'edit']);
});

test('in a room a plugin choice stands in as room', async () => {
  const { project, pinia } = await blank();
  const ref = await onSolver(OUTLINES, { pinia });
  project.setLayerChars('edit', { charChoice: ref });
  expect(project.layerParams.get('edit').solver).toBe(ref);
  project.startSharing({ send: () => {}, role: 'host', me: 'mine' });
  expect(project.layerParams.get('edit')).toMatchObject({ solver: null, wantedSolver: ref, standIn: 'room', charMode: 'shape' });
  project.stopSharing?.();
});

test('options kept per solver are cut to what a file holds, the layer\'s own solver first, and the file still opens', async () => {
  const { project, pinia } = await blank();
  const ref = await onSolver(OUTLINES, { pinia });
  const many = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`plugin:p.p/s${i}`, { a: i }]));
  project.setLayerChars('edit', { charChoice: ref, solverOptions: { ...many, [ref]: { threshold: 70 } } });
  project.commitLayerChars();
  const kept = project.charsOf('edit').solverOptions;
  expect(kept[ref]).toEqual({ threshold: 70 });
  expect(JSON.stringify(kept).length).toBeLessThanOrEqual(4096);
  const blob = await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() });
  await project.openParts(await readProject(blob), { filename: 'many' });
  await settle(project);
  expect(project.charsOf('edit').solverOptions).toEqual(kept);
});

test('as host, a setting changed can be kept for a reload: the ledger clones', async () => {
  const { project } = await blank();
  project.startSharing({ send: () => {}, role: 'host', me: 'mine' });
  project.setLayerChars('base', { solverOptions: { 'plugin:p.p/q': { a: 1 } } });
  project.sendSettings();
  expect(() => structuredClone(project._ledger.kept())).not.toThrow();
  project.stopSharing();
});

test('the base\'s options are replaced by a write, not merged: a dropped ref is gone and the total stays under the cap', async () => {
  const { project, pinia } = await blank();
  const ref = await onSolver(OUTLINES, { pinia });
  project.setLayerChars('base', { charChoice: ref, solverOptions: { 'plugin:p.p/old': { a: 1 }, [ref]: { threshold: 5 } } });
  project.setLayerChars('base', { solverOptions: { [ref]: { threshold: 6 } } });
  expect(project.solverOptions).toEqual({ [ref]: { threshold: 6 } });
  const many = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`plugin:p.p/s${i}`, { a: i }]));
  project.setLayerChars('base', { solverOptions: many });
  project.setLayerChars('base', { solverOptions: { [ref]: { threshold: 7 }, ...many } });
  expect(JSON.stringify(project.solverOptions).length).toBeLessThanOrEqual(4096);
  expect(project.solverOptions[ref]).toEqual({ threshold: 7 });
});

test('a file saved at the defaults opens at the defaults; a new picture and a blank canvas keep the plugin solver\'s options with the choice', async () => {
  const { project, pinia } = await blank();
  const ref = await onSolver(OUTLINES, { pinia });
  project.setLayerChars('base', { charChoice: ref });
  const plain = await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() });
  const changed = () => project.setLayerChars('base', { solverOptions: { [ref]: { threshold: 10 } } });
  changed();
  await project.openParts(await readProject(plain), { filename: 'plain' });
  expect(project.solverOptions).toEqual({}); // the file's own, not the last drawing's
  expect(project.processParams.solverOptions).toEqual({ threshold: 40, thin: false, look: 0 });
  for (const layer of project.layers) expect(project.charsOf(layer.id).solverOptions ?? {}, layer.id).toEqual({});
  // A new drawing keeps the choice, and now what was set for it: the base's, and a layer added takes them as it takes the choice.
  const kept = () => {
    expect(project.charChoice).toBe(ref);
    expect(project.solverOptions).toEqual({ [ref]: { threshold: 10 } });
    expect(project.processParams.solverOptions).toEqual({ threshold: 10, thin: false, look: 0 });
    for (const layer of project.layers) expect(project.charsOf(layer.id).solverOptions, layer.id).toEqual({ [ref]: { threshold: 10 } });
  };
  changed();
  await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 10 });
  kept();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 16, rows: 24 });
  kept();
});

test('a heard settings message is cleaned before it is applied: bad entries gone, an over-cap value trimmed, the old refs replaced', async () => {
  const { project } = await blank();
  project.setLayerChars('base', { solverOptions: { 'plugin:p.p/old': { a: 1 } } });
  const many = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`plugin:p.p/s${i}`, { a: i }]));
  project.applySettings({ solverOptions: { ...many, 'plugin:p.p/bad': { a: 'x' }, nope: { a: 1 } } });
  expect(project.solverOptions['plugin:p.p/old']).toBeUndefined();
  expect(project.solverOptions.nope).toBeUndefined();
  expect(JSON.stringify(project.solverOptions).length).toBeLessThanOrEqual(4096);
  expect(project.solverOptions['plugin:p.p/bad']).toEqual({});
});
