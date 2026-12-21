// A plugin solver chosen in the Characters section (ControlPanel.vue), its options drawn from what it declares
// (SolverOptions.vue), and a layer whose solver can't run saying so: in the section's note and in its row of the layers
// list (LayersList.vue).
import { test, expect, afterEach, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { createApp, h, nextTick, ref } from 'vue';
import { i18n, locale } from '@/i18n';
import { createTestApp, settle } from '../support/app.js';
import { readScript } from '@/plugins/script';
import { unregisterScript, failSolver } from '@/plugins/solvers';
import { usePluginStore } from '@/store/PluginStore';
import { useRoomStore } from '@/store/RoomStore';
import { onSolver as onSolverIn } from '../support/pluginSolvers.js';
import ControlPanel from '@/components/ControlPanel.vue';
import SolverOptions from '@/components/SolverOptions.vue';
import LayersList from '@/components/LayersList.vue';

let apps = [];
// The test's own Pinia (blank()'s): a store asked for after an await may be a test's that finished late.
let pinia = null;
const onSolver = (def, opts) => onSolverIn(def, { pinia, ...opts });
afterEach(() => {
  unregisterScript('phosphor.outlines');
  for (const { app, host } of apps) {
    app.unmount();
    host.remove();
  }
  apps = [];
});

const solver = (fields) => readScript({ default: { solvers: [{
  styles: ['ansi', 'ascii'], reach: 0, chars: '/\\-|', solve: () => ({ char: '|', fg: 0, bg: 0 }), options: [], ...fields,
}] } }).solvers[0];
// Outlines, with a slider, a checkbox and a choice, one of them named in markup that must show as text.
const OUTLINES = solver({
  id: 'outlines', name: 'Outlines',
  options: [
    { id: 'threshold', kind: 'slider', name: 'Threshold', min: 0, max: 100, step: 1, default: 40 },
    { id: 'thin', kind: 'checkbox', name: '<b>Thin</b>', default: false },
    { id: 'look', kind: 'choice', name: 'Look', choices: ['Soft', 'Hard', '<i>Odd</i>'], default: 0 },
  ],
});
const LINES = solver({ id: 'lines', name: 'Lines', styles: ['ascii'] }); // Monochrome ASCII only

async function blank() {
  const stores = await createTestApp();
  ({ pinia } = stores);
  await stores.project.setBlankCanvas({ withLayer: true, cols: 20, rows: 10 });
  await settle(stores.project);
  stores.workspace.pickLayer('edit');
  return stores;
}
async function mount(component) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(component).use(pinia).use(i18n);
  app.mount(host);
  apps.push({ app, host });
  await nextTick();
  return host;
}
// Both solvers, of one plugin.
async function installed() {
  const ref = await onSolver(OUTLINES);
  usePluginStore(pinia).useScript('phosphor.outlines', 'h', { solvers: [OUTLINES, LINES] });
  return { ref, lines: ref.replace('/outlines', '/lines') };
}
const choices = (select) => [...select.options].map((o) => o.text);
const change = async (el, value, type = 'change') => {
  el.value = value;
  el.dispatchEvent(new Event(type));
  await nextTick();
};

test('the choice offers the plugin solvers that do the drawing\'s style, and none in a room', async () => {
  const { project } = await blank();
  const { ref, lines } = await installed();
  const host = await mount(ControlPanel);
  const select = () => host.querySelector('#charChoice, #charChoiceAscii');
  expect(choices(select())).toEqual(['Random', 'Best match', 'By shape', 'Outlines']);
  expect(select().options[3].value).toBe(ref);
  project.renderStyle = 'ascii';
  await nextTick();
  expect(choices(select())).toEqual(['By brightness', 'By shape', 'Outlines', 'Lines']);
  expect(select().options[3].value).toBe(lines);
  project.renderStyle = 'colorAscii';
  await nextTick();
  expect(choices(select())).toEqual(['By intensity', 'By shape']);

  project.renderStyle = 'ansi';
  useRoomStore(pinia).role = 'host';
  await nextTick();
  expect(choices(select())).toEqual(['Random', 'Best match', 'By shape']);
});

test('options are drawn from what the solver declares, in its own words, and each change is one undo step', async () => {
  await page.viewport(1200, 800); // wide, where a slider's drag sets the value as it goes (RangeField)
  onTestFinished(() => page.viewport(414, 896));
  await expect.poll(() => window.innerWidth).toBe(1200);
  const { project } = await blank();
  const { ref } = await installed();
  const host = await mount(ControlPanel);
  const version = project.history.version, steps = () => project.history.version - version;
  expect(host.querySelector('#solver-threshold')).toBe(null); // By shape's has none

  await change(host.querySelector('#charChoice'), ref);
  expect(project.charsOf('edit').charChoice).toBe(ref);
  expect(steps()).toBe(1);
  const options = host.querySelector('.solver-options');
  expect(options.querySelector('b, i')).toBe(null); // plugin words are text
  expect(options.textContent).toContain('Threshold');
  expect(options.textContent).toContain('<b>Thin</b>');
  expect([...host.querySelectorAll('#solver-look button')].map((b) => b.textContent)).toEqual(['Soft', 'Hard', '<i>Odd</i>']);
  expect(host.querySelector('#solver-threshold').value).toBe('40');
  expect(host.querySelector('#solver-thin').checked).toBe(false);

  const slider = host.querySelector('#solver-threshold');
  slider.dispatchEvent(new Event('pointerdown'));
  for (const value of [50, 60, 70]) await change(slider, String(value), 'input');
  expect(project.charsOf('edit').solverOptions[ref].threshold).toBe(70);
  await change(slider, '75');
  expect(steps()).toBe(2); // the drag, once

  const thin = host.querySelector('#solver-thin');
  thin.click();
  await nextTick();
  expect(steps()).toBe(3);
  host.querySelectorAll('#solver-look button')[2].click();
  await nextTick();
  expect(steps()).toBe(4);
  expect(project.charsOf('edit').solverOptions[ref]).toEqual({ threshold: 75, thin: true, look: 2 });
  expect(project.layerParams.get('edit').solverOptions).toEqual({ threshold: 75, thin: true, look: 2 });

  project.undo();
  expect(project.charsOf('edit').solverOptions[ref]).toEqual({ threshold: 75, thin: true, look: 0 });
  project.undo();
  project.undo();
  expect(project.charsOf('edit').solverOptions[ref]).toBeUndefined();
  await nextTick();
  expect(host.querySelector('#solver-threshold').value).toBe('40');
});

test('a color option is a color input that changes as it is picked and commits when it is let go', async () => {
  const { project } = await blank();
  const ref = await onSolver(solver({
    id: 'tinted', name: 'Tinted', options: [
      { id: 'amount', kind: 'slider', name: 'Amount', min: 0, max: 10, step: 1, default: 5 },
      { id: 'tint', kind: 'color', name: 'Tint', default: '#ff8800' },
    ],
  }));
  const host = await mount(ControlPanel);
  await change(host.querySelector('#charChoice'), ref);
  const input = host.querySelector('input[type=color]#solver-tint');
  expect(input.value).toBe('#ff8800');
  expect(input.closest('.field')).not.toBe(null); // beside the slider, in its field
  expect([...host.querySelectorAll('.solver-options select, .solver-options input[type=color]')].map((el) => el.id)).toEqual(['solver-tint']); // only there: no empty choice for it after
  const version = project.history.version;
  await change(input, '#00ff00', 'input');
  expect(project.charsOf('edit').solverOptions[ref].tint).toBe('#00ff00');
  await change(input, '#00ff00');
  expect(project.history.version - version).toBe(1);
});

test('a missing solver keeps its option and the note says By shape stands in', async () => {
  const { project } = await blank();
  const plugins = usePluginStore(pinia);
  const { ref } = await installed();
  project.setLayerChars('edit', { charChoice: ref });
  project.commitLayerChars();
  const host = await mount(ControlPanel);
  const note = () => host.querySelector('fieldset.characters p.note').textContent;
  const select = host.querySelector('#charChoice');
  expect(note()).toBe('Controls how Layer 1 displays characters.');
  expect(host.querySelector('.solver-options')).not.toBe(null);

  plugins.dropScript('phosphor.outlines');
  await nextTick();
  expect(note()).toBe('Midnight isn\'t installed. Showing By shape.'); // the plugin's name: it's the plugin to install
  expect(choices(select)).toEqual(['Random', 'Best match', 'By shape', 'Outlines (not here)']);
  expect(select.value).toBe(ref);
  expect(host.querySelector('.solver-options')).toBe(null); // nothing to set while it isn't there

  plugins.useScript('phosphor.outlines', 'h', { solvers: [OUTLINES, LINES] });
  failSolver(ref, 'Out of lines');
  await nextTick();
  expect(note()).toBe('Outlines failed: Out of lines. Showing By shape.');
  plugins.useScript('phosphor.outlines', 'h', { solvers: [OUTLINES, LINES] });
  await plugins.setEnabled('phosphor.outlines', false);
  await nextTick();
  expect(note()).toBe('Midnight is off. Showing By shape.'); // the plugin's name: it's the plugin that's off
  await plugins.setEnabled('phosphor.outlines', true);
  plugins.useScript('phosphor.outlines', 'h', { solvers: [OUTLINES, LINES] });
  plugins.off = true;
  await nextTick();
  expect(note()).toBe('Plugins are off for this visit. Showing By shape.');
  plugins.off = false;
  project.setLayerChars('edit', { charChoiceAscii: ref.replace('/outlines', '/lines') });
  project.renderStyle = 'colorAscii';
  await nextTick();
  expect(note()).toBe('Lines doesn\'t do Color ASCII. Showing By shape.');
});

test('a solver whose plugin is gone is named by what the drawing kept: the plugin in the note, the solver in the choice; with nothing kept, by its id', async () => {
  const { project } = await blank();
  const { ref } = await installed();
  project.setLayerChars('edit', { charChoice: ref });
  project.commitLayerChars();
  const host = await mount(ControlPanel);
  const note = () => host.querySelector('fieldset.characters p.note').textContent;
  const select = host.querySelector('#charChoice');
  await usePluginStore(pinia).uninstall('phosphor.outlines');
  await nextTick();
  expect(note()).toBe('Midnight isn\'t installed. Showing By shape.');
  expect(choices(select).at(-1)).toBe('Outlines (not here)');
  project.solverNames = {}; // a drawing saved before names were kept
  await nextTick();
  expect(note()).toBe('outlines isn\'t installed. Showing By shape.');
  expect(choices(select).at(-1)).toBe('outlines (not here)');
});

test('the layer\'s row shows the stand-in warning', async () => {
  const { project, workspace } = await blank();
  workspace.editorTab = 'output';
  const { ref } = await installed();
  project.setLayerChars('edit', { charChoice: ref });
  const host = await mount(LayersList);
  const warning = () => host.querySelector('li[data-id="edit"] .stand-in');
  expect(warning()).toBe(null);
  usePluginStore(pinia).dropScript('phosphor.outlines');
  await nextTick();
  expect(warning().textContent).toBe('⚠');
  expect(warning().title).toBe('Midnight isn\'t installed. Showing By shape.');
  await expect.element(page.getByRole('img', { name: 'Midnight isn\'t installed. Showing By shape.' })).toBeVisible();
  expect(host.querySelector('li[data-id="base"] .stand-in')).toBe(null);
  expect(host.querySelector('li[data-id="edit"] button.pick').textContent.trim()).toBe('Layer 1'); // the name stays the name
});

// Words by language: every option's words are shown in the app's language, a color in a slider's slot too (its label
// and title), changing with the language.
test('a slider\'s color in its slot is named in the app\'s language', async () => {
  onTestFinished(() => { locale.value = 'en'; });
  const [def] = readScript({ default: { filters: [{
    id: 'tint', name: 'Tint', passes: ['return pixel(vec2(0.0));'], options: [
      { id: 'amount', kind: 'slider', name: { en: 'Amount', fr: 'Quantité' }, min: 0, max: 1, step: 0.5, default: 0 },
      { id: 'tint', kind: 'color', name: { en: 'Tint', fr: 'Teinte' }, default: '#ffffff' },
    ],
  }] } }, 3).filters;
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(SolverOptions, { options: def.options, values: { amount: 0, tint: '#ffffff' } }).use(i18n);
  app.mount(host);
  apps.push({ app, host });
  await nextTick();
  const color = host.querySelector('input[type=color]');
  expect([color.getAttribute('aria-label'), color.title]).toEqual(['Tint', 'Tint']);
  locale.value = 'fr';
  await nextTick();
  expect([color.getAttribute('aria-label'), color.title]).toEqual(['Teinte', 'Teinte']);
  expect(host.textContent).toContain('Quantité');
});

test('a text field takes up to its most, changes as it is typed and commits when it is left', async () => {
  const options = [{ id: 'note', kind: 'text', name: 'Note', default: '', most: 5 }], changes = [], commits = [];
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(SolverOptions, { options, values: { note: 'ab' }, onChange: (v) => changes.push(v), onCommit: (v) => commits.push(v) }).use(i18n);
  app.mount(host);
  apps.push({ app, host });
  await nextTick();
  const input = host.querySelector('input[type=text]#solver-note');
  expect([input.value, input.maxLength, host.querySelector('label[for=solver-note]').textContent]).toEqual(['ab', 5, 'Note']);
  await change(input, 'abc', 'input');
  expect([changes, commits]).toEqual([[{ note: 'abc' }], []]);
  await change(input, 'abc');
  expect(commits).toHaveLength(1);
});

// Level 8's fields, read as a layer setting's are: a Mode of two, a Spot and a Cap (a number, off at 0) shown while it's
// Grow, and a Fit of four while it's Scale.
const RESIZE = readScript({ default: { layerSettings: [{ id: 'resize', name: 'Resize', fields: [
  { id: 'mode', kind: 'choice', name: 'Mode', choices: ['Grow', 'Scale'], default: 0 },
  { id: 'spot', kind: 'position', name: 'Spot', default: '0% 0%', when: { mode: 0 } },
  { id: 'cap', kind: 'number', name: 'Cap', min: 1, max: 300, step: 1, default: 0, off: 0, when: { mode: 0 } },
  { id: 'fit', kind: 'choice', name: 'Fit', choices: ['Fit', 'Fill', 'Stretch', 'None'], default: 0, when: { mode: 1 } },
] }] } }, 8).layerSettings[0].fields;
const [SPOT, CAP] = RESIZE.slice(1, 3).map((field) => ({ ...field, when: undefined })); // alone, always shown
// SolverOptions as its container holds it: each change kept as its values, so it draws again with them.
async function drawn(options, start) {
  const values = ref(start), changes = [], commits = [];
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(SolverOptions, {
    options, values: values.value, onChange: (v) => { changes.push(v); values.value = v; }, onCommit: (v) => commits.push(v),
  }) }).use(i18n);
  app.mount(host);
  apps.push({ app, host });
  await nextTick();
  return { host, values, changes, commits };
}
const pressed = (group) => [...group.querySelectorAll('button')].map((b) => b.getAttribute('aria-pressed'));

test('a field with when shows only while the field it names has that value, and keeps its value while hidden', async () => {
  const { host, changes, commits } = await drawn(RESIZE, { mode: 0, spot: '100% 0%', cap: 0, fit: 2 });
  const shown = () => ['spot', 'cap', 'fit'].filter((id) => host.querySelector(`[id^=solver-${id}]`));
  expect(shown()).toEqual(['spot', 'cap']);
  host.querySelectorAll('[aria-label=Mode] button')[1].click(); // Scale
  await nextTick();
  expect([changes, commits]).toEqual([[{ mode: 1, spot: '100% 0%', cap: 0, fit: 2 }], [{}]]);
  expect(shown()).toEqual(['fit']);
  expect(host.querySelector('#solver-fit').value).toBe('2');

  // A color after a slider is drawn in its slot while both show, on its own while the slider's hidden, not at all hidden.
  const [, , , , amount, tint] = readScript({ default: { layerSettings: [{ id: 'k', name: 'K', fields: [...RESIZE,
    { id: 'amount', kind: 'slider', name: 'Amount', min: 0, max: 9, step: 1, default: 0, when: { mode: 0 } },
    { id: 'tint', kind: 'color', name: 'Tint', default: '#ffffff', when: { mode: 1 } },
  ] }] } }, 8).layerSettings[0].fields;
  const tinted = await drawn([RESIZE[0], amount, tint], { mode: 0, amount: 0, tint: '#ffffff' });
  expect(tinted.host.querySelector('#solver-tint')).toBe(null);
  tinted.host.querySelectorAll('[aria-label=Mode] button')[1].click();
  await nextTick();
  expect([tinted.host.querySelector('#solver-amount'), tinted.host.querySelector('#solver-tint')?.closest('.field')?.querySelector('label')?.textContent]).toEqual([null, 'Tint']);
});

test('a choice of two or three is a toggle; four or more stay a select', async () => {
  const { host, changes, commits } = await drawn(OUTLINES.options, { threshold: 40, thin: false, look: 1 });
  const look = host.querySelector('[role=group][aria-label=Look]');
  expect([...look.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Soft', 'Hard', '<i>Odd</i>']);
  expect(pressed(look)).toEqual(['false', 'true', 'false']);
  expect(host.querySelector('select')).toBe(null);
  look.querySelectorAll('button')[2].click();
  await nextTick();
  expect([changes, commits]).toEqual([[{ threshold: 40, thin: false, look: 2 }], [{}]]);
  expect(pressed(look)).toEqual(['false', 'false', 'true']);

  const four = await drawn(RESIZE, { mode: 1, spot: '0% 0%', cap: 0, fit: 0 });
  expect(choices(four.host.querySelector('select#solver-fit'))).toEqual(['Fit', 'Fill', 'Stretch', 'None']);
});

test('a number with off is a checkbox, its box shown only while ticked', async () => {
  const { host, changes, commits } = await drawn([CAP], { cap: 80 });
  const tick = () => host.querySelector('input[type=checkbox]#solver-cap'), box = () => host.querySelector('input[type=number]');
  expect([tick().checked, box().value]).toEqual([true, '80']);
  await change(box(), '500');
  expect(changes.at(-1)).toEqual({ cap: 300 }); // held to its max, never off
  tick().click();
  await nextTick();
  expect([changes.at(-1), tick().checked, box()]).toEqual([{ cap: 0 }, false, null]);

  tick().click(); // its default is its off: its min
  await expect.poll(() => box() !== null && document.activeElement === box()).toBe(true);
  expect(changes.at(-1)).toEqual({ cap: 1 });
  await userEvent.keyboard('7'); // the text selected: what's typed replaces it
  await change(box(), box().value);
  expect(changes.at(-1)).toEqual({ cap: 7 });
  expect(commits).toHaveLength(4);

  const other = await drawn([{ ...CAP, default: 120 }], { cap: 0 });
  other.host.querySelector('input[type=checkbox]').click();
  await nextTick();
  expect(other.changes).toEqual([{ cap: 120 }]);
});

test('a position is a grid of nine and two boxes', async () => {
  const { host, values, changes, commits } = await drawn([SPOT], { spot: '0% 0%' });
  const grid = host.querySelector('[role=group][aria-label=Spot]');
  expect(pressed(grid)).toEqual(['true', 'false', 'false', 'false', 'false', 'false', 'false', 'false', 'false']);
  const x = host.querySelector('input#solver-spot-x');
  expect([x.value, host.querySelector('input#solver-spot-y').value]).toEqual(['0%', '0%']);

  await change(x, '10');
  expect([changes, commits]).toEqual([[{ spot: '10 0%' }], [{}]]);
  expect(pressed(grid).includes('true')).toBe(false);
  await change(x, 'left'); // no keywords: the box goes back
  expect([x.value, changes.length]).toEqual(['10', 1]);

  grid.querySelector('button[aria-label=Center]').click();
  await nextTick();
  expect([changes.at(-1), commits.length]).toEqual([{ spot: '50% 50%' }, 2]);
  expect(pressed(grid)[4]).toBe('true');

  values.value = { spot: '10 100%' };
  await nextTick();
  expect(pressed(grid).includes('true')).toBe(false);
});
