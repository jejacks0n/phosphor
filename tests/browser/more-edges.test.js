// v-more (lib/vMore.js): a list or panel that scrolls fades at an edge while there's more past it (issue #341), measured
// as it scrolls, as it or what's in it changes size, and as rows come and go, with no scroll at all.
import { afterEach, expect, test } from 'vitest';
import { createApp, h, nextTick, ref, withDirectives } from 'vue';
import { vMore } from '@/lib/vMore';
import '@/assets/global.css';

let app, host;
const sheet = document.head.appendChild(document.createElement('style'));
sheet.textContent = 'div.box { width: 100px; height: 100px; overflow: auto }';
afterEach(() => {
  app?.unmount();
  host?.remove();
  app = host = null;
});

const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

// A 100 x 100 box of `rows` rows 30 px tall, each `width` px wide.
async function list(rows, width = 50, modifiers = {}) {
  const count = ref(rows), extra = ref(null);
  host = document.createElement('div');
  document.body.append(host);
  app = createApp({
    render: () => withDirectives(h('div', { class: 'box', style: extra.value }, [
      h('div', Array.from({ length: count.value }, (_, i) => h('div', { key: i, style: `height: 30px; width: ${width}px` }))),
    ]), [[vMore, undefined, undefined, modifiers]]),
  });
  app.mount(host);
  const box = host.firstElementChild;
  await frame();
  return { box, count, extra };
}
const edges = (box) => ['top', 'bottom', 'left', 'right'].filter((edge) => box.style.getPropertyValue(`--more-${edge}`) !== '0px');

test('nothing past an edge, nothing fades and no mask is on', async () => {
  const { box } = await list(3);
  expect(edges(box)).toEqual([]);
  expect(box.hasAttribute('data-more')).toBe(false);
  expect(getComputedStyle(box).maskImage).toBe('none');
});

test('scrolled from the top to the middle to the end, the edges with more past them fade', async () => {
  const { box } = await list(10);
  expect(edges(box)).toEqual(['bottom']);
  expect(getComputedStyle(box).maskImage).not.toBe('none');
  box.scrollTop = 10;
  await frame();
  expect(box.style.getPropertyValue('--more-top')).toBe('10px'); // it comes in as far as it's scrolled
  box.scrollTop = 100;
  await frame();
  expect(edges(box)).toEqual(['top', 'bottom']);
  expect(box.style.getPropertyValue('--more-top')).toBe('24px');
  box.scrollTop = box.scrollHeight;
  await frame();
  expect(edges(box)).toEqual(['top']);
});

test('v-more.bottom fades only the bottom', async () => {
  const { box } = await list(10, 50, { bottom: true });
  box.scrollTop = 100;
  await frame();
  expect(edges(box)).toEqual(['bottom']);
  box.scrollTop = box.scrollHeight;
  await frame();
  expect(edges(box)).toEqual([]);
  expect(box.hasAttribute('data-more')).toBe(false);
});

test('sideways too', async () => {
  const { box } = await list(2, 300);
  expect(edges(box)).toEqual(['right']);
  box.scrollLeft = 50;
  await frame();
  expect(edges(box)).toEqual(['left', 'right']);
});

test('rows come and go with no scroll: it fades once they overflow, and stops once they fit again', async () => {
  const { box, count } = await list(2);
  expect(edges(box)).toEqual([]);
  count.value = 10;
  await nextTick();
  await frame();
  expect(edges(box)).toEqual(['bottom']);
  count.value = 2;
  await nextTick();
  await frame();
  expect(edges(box)).toEqual([]);
  expect(box.hasAttribute('data-more')).toBe(false);
});

test('a style binding gone empty, which takes the style attribute with it, leaves the fade where it was', async () => {
  const { box, extra } = await list(10);
  extra.value = { color: 'red' };
  await nextTick();
  await frame();
  extra.value = null;
  await nextTick();
  await frame();
  expect(edges(box)).toEqual(['bottom']);
});
