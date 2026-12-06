// Pressing a diamond in the Keys panel while the movie plays: the press pauses it, so a dragged key goes where the
// pointer drops it on the lanes as they were at the press, though playing would have paged them on, and a click selects
// the key and shows its frame.
import { test, expect, afterEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { getActivePinia } from 'pinia';
import { i18n } from '@/i18n';
import { createTestApp, loadImage } from '../support/app.js';
import { rectShape } from '@/document/shapes.js';
import KeysPanel from '@/components/KeysPanel.vue';

let app = null, bar = null;
afterEach(() => {
  app?.unmount();
  app = null;
  bar?.remove();
  bar = null;
});

async function mount(component, props = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  app = createApp({ render: () => h(component, props) }).use(getActivePinia()).use(i18n);
  app.mount(host);
  await nextTick();
  return host;
}

const pointer = (type, el, clientX, extra = {}) => el.dispatchEvent(new PointerEvent(type, {
  bubbles: true, pointerId: 1, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX, clientY: 0, ...extra,
}));

test('pressing a diamond while playing pauses at once: dragged a frame left it lands there on the lanes as they were, and a click shows its frame', async () => {
  const { project, workspace } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 30, rows: 20 });
  project.setAnimate(true);
  const key = project.addShape(rectShape(2, 2, 6, 6, { fill: '#ff0000' }));
  while (project.frames.length < 200) project.addFrame('blank');
  project.showFrame(0); // the lanes at the movie's start
  Object.assign(workspace, { editorTab: 'vector', vectorSelected: [key] });
  workspace.setActiveTool('vselect');
  bar = document.createElement('div'); // the scrubber the lanes line up with
  bar.className = 'animation-bar';
  bar.innerHTML = '<div class="scrubber"><input type="range" style="display: block; width: 300px; margin-left: 40px"></div>';
  document.body.append(bar);
  const host = await mount(KeysPanel);
  await expect.poll(() => workspace.keysView).not.toBeNull(); // the lanes a window onto the movie
  const { last } = workspace.keysView, at = last - 1; // near the end of the page in view
  project.showFrame(at);
  project.addKey(key, 'transform');
  project.showFrame(0);
  Object.assign(workspace, { playing: true, playFrame: at });
  await nextTick();

  const diamond = host.querySelector(`[data-part="transform"] button.key[data-at="${at}"]`);
  const box = diamond.getBoundingClientRect(), from = box.left + box.width / 2;
  const spacing = workspace.keysView.px;
  pointer('pointerdown', diamond, from);
  const paused = { playing: workspace.playing, frame: project.frame };
  if (workspace.playing) workspace.playFrame = last + 3; // playing on would page the lanes under the held key
  await nextTick();
  pointer('pointermove', window, from - spacing);
  pointer('pointerup', window, from - spacing);
  const keyed = project.frames.flatMap((frame, i) => (frame.parts?.get(key)?.has('transform') ? [i] : []));
  expect({ at, keyed }).toEqual({ at, keyed: [at - 1] }); // frame 1's key is the shape's own
  expect(paused).toEqual({ playing: false, frame: at });

  Object.assign(workspace, { playing: true, playFrame: at + 1 }); // a click while playing selects the key and shows its frame
  await nextTick();
  const moved = host.querySelector(`[data-part="transform"] button.key[data-at="${at - 1}"]`), x = from - spacing;
  pointer('pointerdown', moved, x);
  pointer('pointerup', window, x);
  moved.click();
  expect({ playing: workspace.playing, frame: project.frame, keys: workspace.selectedKeys }).toEqual({ playing: false, frame: at - 1, keys: [{ part: 'transform', at: at - 1 }] });
});
