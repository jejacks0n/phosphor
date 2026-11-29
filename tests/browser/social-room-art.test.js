// A room's art (RoomArt.vue): the host's view held to the grid however big its numbers, scrolled to
// the center while tracking, and a wheel, a key or a press (never its own scroll) is looking around.
// The host's box and its tag (the Track button) are in the host's name color, and the tag stays in
// sight, pointing to the box, when the box is scrolled out of view.
import { test, expect, afterEach, vi } from 'vitest';
import { createApp, h, reactive, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp } from '../support/app.js';
import RoomArt from '@/components/social/RoomArt.vue';
import CellCanvas from '@/lib/CellCanvas';
import { nameColor, nameGlyph } from '@/social/names';
import { encodeFont, encodeBlocks, CP437_BLOCKS } from '@/lib/BitmapFont';

const COLS = 100, LINES = 50;
const black = { hex: '#000000', r: 0, g: 0, b: 0 }, white = { hex: '#ffffff', r: 255, g: 255, b: 255 };
const art = { cols: COLS, lines: LINES, font: { id: 'vga', size: 16 }, cells: Array.from({ length: COLS * LINES }, () => ({ char: 'A', fg: white, bg: black })) };

let app = null, host = null;
afterEach(() => {
  vi.restoreAllMocks();
  app?.unmount();
  host?.remove();
});

// RoomArt in a 200 x 100 px box; its look-arounds counted.
function mount(props) {
  const state = reactive({ art, hostView: null, tracking: true, host: 'ansi-fan', zoom: 1, ...props }), seen = { lookArounds: 0, tracks: 0, lookingAt: null };
  host = document.createElement('div');
  host.style.cssText = 'width: 200px; height: 100px';
  document.body.append(host);
  app = createApp({ render: () => h(RoomArt, { ...state, onLookAround: () => seen.lookArounds++, onTrack: () => seen.tracks++, onZoom: (zoom) => { seen.zoom = zoom; }, onLookingAt: (middle) => { seen.lookingAt = middle; } }) }).use(i18n);
  app.mount(host);
  return { state, seen, scroll: host.querySelector('.room-art'), box: host.querySelector('.host-view'), tag: () => host.querySelector('.host-tag') };
}

const frames = async (n = 3) => {
  for (let i = 0; i < n; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
};
// The art is drawn, and its box sized, in an animation frame, and a machine busy with other test files draws few:
// Chromium has drawn none for over a second there (ansi-blink.test.js), past a wait's default deadline.
const PATIENT = { timeout: 10_000 };

test('a host\'s view past the grid is held to its last cell, and tracking scrolls there without looking around', async () => {
  await createTestApp();
  const { scroll, box, seen } = mount({ hostView: { col: 1e300, row: Number.MAX_SAFE_INTEGER, cols: 1e300, rows: 1e300 } });
  // The VGA font at 16 px, once it has loaded (measured in a fallback until then): 8 x 16 cells. The
  // box is the last cell, and the view is scrolled to the end.
  await expect.poll(() => box.style.width, { timeout: 10_000 }).toBe('8px'); // the file's first test: the font's first load, slow on a busy machine
  await frames();
  expect([box.style.left, box.style.top, box.style.width, box.style.height]).toEqual(['792px', '784px', '8px', '16px']);
  expect(scroll.scrollLeft).toBe(scroll.scrollWidth - scroll.clientWidth);
  expect(scroll.scrollTop).toBe(scroll.scrollHeight - scroll.clientHeight);
  expect(seen.lookArounds).toBe(0);
});

test('each new view of the host\'s is centered while tracking, and not once looking around', async () => {
  await createTestApp();
  const { state, scroll, box, seen } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 } });
  await expect.poll(() => box.style.width, PATIENT).toBe('80px'); // in the VGA font, loaded
  await frames();
  expect([scroll.scrollLeft + scroll.clientWidth / 2, scroll.scrollTop + scroll.clientHeight / 2]).toEqual([45 * 8, 22 * 16]);
  state.hostView = { col: 10, row: 10, cols: 10, rows: 4 };
  await nextTick();
  expect([scroll.scrollLeft + scroll.clientWidth / 2, scroll.scrollTop + scroll.clientHeight / 2]).toEqual([15 * 8, 12 * 16]);
  expect(seen.lookArounds).toBe(0);

  for (const event of [new WheelEvent('wheel', { deltaY: 40 }), new KeyboardEvent('keydown', { key: 'ArrowDown' }), new PointerEvent('pointerdown')]) scroll.dispatchEvent(event);
  expect(seen.lookArounds).toBe(3);
  state.tracking = false;
  state.hostView = { col: 80, row: 40, cols: 10, rows: 4 };
  await nextTick();
  expect(scroll.scrollLeft + scroll.clientWidth / 2).toBe(15 * 8);
});

test('the middle of what\'s in view, in cells, is told as it changes (a room report\'s picture is centered there)', async () => {
  await createTestApp();
  const { scroll, box, seen } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 } });
  await expect.poll(() => box.style.width, PATIENT).toBe('80px');
  await frames();
  expect(seen.lookingAt).toEqual({ middleCol: 45, middleRow: 22 });   // centered on the host's view
  scroll.scrollLeft = 0;
  scroll.scrollTop = 0;
  await expect.poll(() => seen.lookingAt, PATIENT).toEqual({ middleCol: 100 / 8, middleRow: 50 / 16 });   // the 200 x 100 px box's middle
});

test('the zoom that fits all of the host\'s view in the window is told while tracking, and not once looking around', async () => {
  await createTestApp();
  const fits = [], last = () => fits.at(-1);
  // A view of 240 x 192 px at 100%, in a 200 x 100 window: its height is what has to fit.
  const { state, scroll, box } = mount({ hostView: { col: 10, row: 10, cols: 30, rows: 12 }, onFit: (fit) => fits.push(fit) });
  await expect.poll(() => box.style.width, PATIENT).toBe('240px');
  await frames();
  await expect.poll(last, PATIENT).toBeLessThan(0.75);
  state.zoom = last();
  await expect.poll(() => box.getBoundingClientRect().height, PATIENT).toBeLessThanOrEqual(scroll.clientHeight);
  await frames();
  expect(box.getBoundingClientRect().height).toBeGreaterThan(scroll.clientHeight * 0.75);   // no smaller than it needs
  expect(box.getBoundingClientRect().width).toBeLessThanOrEqual(scroll.clientWidth);

  state.hostView = { col: 40, row: 20, cols: 10, rows: 4 };   // fits at 100%
  await expect.poll(last, PATIENT).toBe(1);

  fits.length = 0;
  state.tracking = false;
  state.hostView = { col: 10, row: 10, cols: 60, rows: 30 };
  await frames();
  expect(fits).toEqual([]);
});

test('the fit doesn\'t change as the host\'s scroll brings a whole line in and out of view', async () => {
  await createTestApp();
  const fits = [];
  const { state, box } = mount({ hostView: { col: 10, row: 10, cols: 60, rows: 31 }, onFit: (fit) => fits.push(fit) });
  await expect.poll(() => box.style.width, PATIENT).toBe('480px');
  await frames();
  const fit = fits.at(-1);
  state.hostView = { col: 10, row: 11, cols: 60, rows: 30 };
  await frames();
  state.hostView = { col: 10, row: 11, cols: 60, rows: 31 };
  await frames();
  expect(new Set(fits.slice(fits.indexOf(fit)))).toEqual(new Set([fit]));
});

test('no fit for a window with no size (its tab hidden), so the art isn\'t shrunk to nothing', async () => {
  await createTestApp();
  const fits = [];
  const { box } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 }, onFit: (fit) => fits.push(fit) });
  await expect.poll(() => box.style.width, PATIENT).toBe('80px');
  await frames();
  expect(fits.at(-1)).toBe(1);
  fits.length = 0;
  host.style.display = 'none';
  await frames();
  expect(fits).toEqual([]);
});

test('at a zoom of 0.5 the cells and the box are half size, and the box is centered', async () => {
  await createTestApp();
  const { state, scroll, box } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 } });
  await expect.poll(() => box.style.width, PATIENT).toBe('80px');   // 8 px cells until the zoom is
  state.zoom = 0.5;
  await expect.poll(() => box.style.width, PATIENT).toBe('40px');
  await frames();
  expect([box.style.left, box.style.top, box.style.height]).toEqual(['160px', '160px', '32px']);
  expect(scroll.querySelector('.sizer').style.width).toBe('400px');
  expect([scroll.scrollLeft + scroll.clientWidth / 2, scroll.scrollTop + scroll.clientHeight / 2]).toEqual([45 * 4, 22 * 8]);
});

test('a new zoom sizes its first window by the new zoom\'s cells, not the old one\'s', async () => {
  await createTestApp();
  const { state, box } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 } });
  await expect.poll(() => box.style.width, PATIENT).toBe('80px');
  await frames();
  const resize = vi.spyOn(CellCanvas.prototype, 'resize');
  state.zoom = 0.5;
  await expect.poll(() => box.style.width, PATIENT).toBe('40px');
  await frames();
  const windows = resize.mock.calls.map(([cols, rows]) => `${cols}x${rows}`);
  expect(new Set(windows).size).toBe(1);   // the window at 0.5 from the first pass
});

test('the host\'s bitmap font is the art\'s: its own cells, and a change to its blocks draws it again', async () => {
  await createTestApp();
  const square = { name: 'Square', height: 8, bytes: Uint8Array.from({ length: 256 * 8 }, (_, i) => (i * 13) % 256) };
  const font = { bitmap: true, name: 'Square', height: 8, size: 8, source: encodeFont(square), blocks: '' };   // as the host sends it
  const { state, box } = mount({ art: { ...art, font }, hostView: { col: 40, row: 20, cols: 10, rows: 4 } });
  await expect.poll(() => [box.style.width, box.style.height], PATIENT).toEqual(['80px', '32px']);   // 8 x 8 cells, not VGA's 8 x 16
  const canvas = host.querySelector('canvas');
  state.art = { ...art, font: { ...font, blocks: encodeBlocks(CP437_BLOCKS.map((s, i) => (i === 0 ? 1 : s))) } };
  await expect.poll(() => host.querySelector('canvas'), PATIENT).not.toBe(canvas);   // its own face, drawn afresh
});

test('Ctrl+wheel asks for a zoom instead of looking around, and takes the page\'s zoom from the browser', async () => {
  await createTestApp();
  const { scroll, box, seen } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 }, zoom: 0.5 });
  await expect.poll(() => box.style.width, PATIENT).toBe('40px');
  const wheel = (init) => {
    const event = new WheelEvent('wheel', { cancelable: true, ...init });
    scroll.dispatchEvent(event);
    return event;
  };
  expect(wheel({ ctrlKey: true, deltaY: 50 }).defaultPrevented).toBe(true);
  expect(seen.zoom).toBeCloseTo(0.5 * Math.exp(-0.5));
  expect(seen.lookArounds).toBe(0);

  wheel({ ctrlKey: true, deltaY: -1000 });
  expect(seen.zoom).toBe(1);   // held to the range
  expect(wheel({ deltaY: 100 }).defaultPrevented).toBe(false);
  expect(seen.lookArounds).toBe(1);
});

test('Ctrl+wheel at the end of the range does nothing', async () => {
  await createTestApp();
  const { scroll, box, seen } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 } });
  await expect.poll(() => box.style.width, PATIENT).toBe('80px');
  scroll.dispatchEvent(new WheelEvent('wheel', { cancelable: true, ctrlKey: true, deltaY: -100 }));
  expect(seen.zoom).toBeUndefined();
});

test('a zoom while looking around keeps the cell in the middle of the view; a pointer\'s, the cell under it', async () => {
  await createTestApp();
  const { state, scroll, box } = mount({ hostView: { col: 0, row: 0, cols: 2, rows: 1 }, tracking: false });
  await expect.poll(() => box.style.width, PATIENT).toBe('16px');
  scroll.scrollLeft = 300;
  scroll.scrollTop = 200;
  await frames();
  // 8 x 16 cells in a 200 x 100 view: its middle is at (400, 250), a pointer 20 px in at (320, 210).
  const middle = () => [(scroll.scrollLeft + 100) / (parseFloat(box.style.width) / 2), (scroll.scrollTop + 50) / parseFloat(box.style.height)];
  expect(middle()).toEqual([50, 15.625]);

  state.zoom = 0.5;
  await expect.poll(() => box.style.width, PATIENT).toBe('8px');
  await frames();
  expect(middle()).toEqual([50, 15.625]);

  state.zoom = 1;
  await expect.poll(() => box.style.width, PATIENT).toBe('16px');
  await frames();
  const rect = scroll.getBoundingClientRect();
  scroll.dispatchEvent(new WheelEvent('wheel', { cancelable: true, ctrlKey: true, deltaY: 69.3, clientX: rect.left + 20, clientY: rect.top + 10 }));
  state.zoom = 0.5;
  await expect.poll(() => box.style.width, PATIENT).toBe('8px');
  await frames();
  expect([(scroll.scrollLeft + 20) / 4, (scroll.scrollTop + 10) / 8]).toEqual([40, 13.125]);
});

test('only a key that scrolls is looking around: not Tab, and not a modifier on its own', async () => {
  await createTestApp();
  const { scroll, seen } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 } });
  for (const key of ['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'a']) scroll.dispatchEvent(new KeyboardEvent('keydown', { key }));
  expect(seen.lookArounds).toBe(0);
  const scrolling = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' '];
  for (const key of scrolling) scroll.dispatchEvent(new KeyboardEvent('keydown', { key }));
  expect(seen.lookArounds).toBe(scrolling.length);
});

const smallArt = (cols, lines) => ({ ...art, cols, lines, cells: art.cells.slice(0, cols * lines) });
const middleOf = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

test('art smaller than the view sits in its middle, and the middle in cells is the art\'s', async () => {
  await createTestApp();
  const { scroll, seen } = mount({ art: smallArt(10, 3), hostView: { col: 0, row: 0, cols: 10, rows: 3 } });
  await expect.poll(() => host.querySelector('.sizer').style.width, PATIENT).toBe('80px');
  await frames();
  const [artX, artY] = middleOf(host.querySelector('.sizer')), [viewX, viewY] = middleOf(scroll);
  expect(Math.abs(artX - viewX)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(artY - viewY)).toBeLessThanOrEqual(0.5);
  expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([0, 0]);
  await expect.poll(() => seen.lookingAt, PATIENT).toEqual({ middleCol: 5, middleRow: 1.5 });
});

test('art narrow and tall centers across and scrolls down from its first line; scrolled from the box, the tag stays in view', async () => {
  await createTestApp();
  const { scroll, tag, state } = mount({ art: smallArt(10, 50), hostView: { col: 0, row: 0, cols: 10, rows: 3 } });
  await expect.poll(() => host.querySelector('.sizer').style.width, PATIENT).toBe('80px');
  await frames();
  const sizer = host.querySelector('.sizer');
  expect(sizer.getBoundingClientRect().left - scroll.getBoundingClientRect().left).toBe(60);
  expect(scroll.scrollTop).toBe(0);   // the first line can be seen
  state.tracking = false;
  scroll.scrollTop = 400;
  await expect.poll(() => getComputedStyle(tag().querySelector('svg.arrow-icon')).rotate, PATIENT).toBe('270deg');   // drawn, pointing up
  await frames();
  const [view, placed] = [scroll.getBoundingClientRect(), tag().getBoundingClientRect()];
  expect(placed.left).toBeGreaterThanOrEqual(view.left);   // inside the view, measured from where the art starts
  expect(placed.right).toBeLessThanOrEqual(view.left + scroll.clientWidth);
});

test('art bigger than the view starts at its corner: nothing past it to the left or above', async () => {
  await createTestApp();
  const { scroll, state } = mount({ hostView: { col: 0, row: 0, cols: 10, rows: 3 } });
  await expect.poll(() => host.querySelector('.sizer').style.width, PATIENT).toBe('800px');
  await frames();
  state.tracking = false;
  scroll.scrollLeft = scroll.scrollTop = 0;
  await frames();
  const sizer = host.querySelector('.sizer').getBoundingClientRect(), view = scroll.getBoundingClientRect();
  expect([sizer.left, sizer.top]).toEqual([view.left, view.top]);
  expect(scroll.scrollWidth).toBe(800);
});

test('the art is a region named for screen readers', async () => {
  await createTestApp();
  const { scroll } = mount();
  expect([scroll.getAttribute('role'), scroll.getAttribute('aria-label')]).toEqual(['region', 'The room\'s art']);
});

const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

test('the box and its tag are in the host\'s color, with a shadow so they show on any art', async () => {
  await createTestApp();
  const { box, tag } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 }, host: 'wren' });   // a tag that fits the 200 px
  await expect.poll(() => box.style.width, PATIENT).toBe('80px');
  await frames();
  const color = rgb(nameColor('wren'));
  expect(getComputedStyle(box).outlineColor).toBe(color);
  expect(getComputedStyle(box).boxShadow).not.toBe('none');
  expect(getComputedStyle(tag()).backgroundColor).toBe(color);   // tracking: filled
  expect(getComputedStyle(tag()).boxShadow).not.toBe('none');
  expect(tag().textContent).toContain('wren');
  expect(tag().querySelector('.cell').dataset.glyph).toBe(nameGlyph('wren'));   // the host's cell before the name, as everywhere
  const cell = tag().querySelector('.cell').getBoundingClientRect();
  const range = document.createRange();   // the name's own letters
  range.selectNodeContents([...tag().querySelector('.name').childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim()));
  const text = range.getBoundingClientRect();
  expect(Math.abs((cell.top + cell.bottom) / 2 - (text.top + text.bottom) / 2)).toBeLessThan(1);   // level with the name
  // at the box's upper left
  const [b, t] = [box.getBoundingClientRect(), tag().getBoundingClientRect()];
  expect([t.left, t.top]).toEqual([b.left, b.top]);
});

test('the tag is the Track button: pressed while tracking, and pressing it while looking around tracks (not looking around)', async () => {
  await createTestApp();
  const { state, tag, seen } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 } });
  await expect.poll(() => tag()?.getAttribute('aria-pressed'), PATIENT).toBe('true');
  expect(tag().getAttribute('aria-label')).toBe('Track ansi-fan');
  state.tracking = false;
  await nextTick();
  expect(tag().getAttribute('aria-pressed')).toBe('false');
  expect(tag().textContent).toContain('Track');
  tag().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  tag().click();
  expect([seen.tracks, seen.lookArounds]).toEqual([1, 0]);
});

test('scrolled away from the box, the tag stays in sight at the edge nearest it, with an arrow toward it', async () => {
  await createTestApp();
  const { state, scroll, tag } = mount({ hostView: { col: 80, row: 40, cols: 10, rows: 4 }, tracking: false });
  await expect.poll(() => tag() !== null, PATIENT).toBe(true);
  scroll.scrollLeft = 0;
  scroll.scrollTop = 0;
  await frames();
  const [s, t] = [scroll.getBoundingClientRect(), tag().getBoundingClientRect()];
  expect(t.left).toBeGreaterThanOrEqual(s.left);
  expect(t.top).toBeGreaterThanOrEqual(s.top);
  expect(t.right).toBeLessThanOrEqual(s.left + scroll.clientWidth);
  expect(t.bottom).toBeLessThanOrEqual(s.top + scroll.clientHeight);
  expect(getComputedStyle(tag().querySelector('svg.arrow-icon')).rotate).toBe('45deg');   // down and to the right
  state.hostView = { col: 0, row: 40, cols: 10, rows: 4 };
  await frames();
  expect(getComputedStyle(tag().querySelector('svg.arrow-icon')).rotate).toBe('90deg');   // straight down
});

test('the tag is part of the box: it moves with it in the same frame, and holds to the corner in view when the box is bigger than the view', async () => {
  await createTestApp();
  const { state, box, tag, scroll } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 }, host: 'wren' });
  await expect.poll(() => box.style.width, PATIENT).toBe('80px');
  await frames();
  state.hostView = { col: 10, row: 30, cols: 10, rows: 4 };
  await nextTick();   // no frame between: the box and its tag move together
  let [b, t] = [box.getBoundingClientRect(), tag().getBoundingClientRect()];
  expect([t.left, t.top]).toEqual([b.left, b.top]);

  state.hostView = { col: 10, row: 10, cols: 60, rows: 30 };   // 480 x 480 px, in a 200 x 100 view
  await nextTick();
  const s = scroll.getBoundingClientRect();
  t = tag().getBoundingClientRect();
  expect([t.left, t.top]).toEqual([s.left, s.top]);
  expect(tag().querySelector('svg.arrow-icon')).toBeNull();   // no arrow: the box is right here
});

test('boxed false draws no host\'s box or tag, and still scrolls to the view while tracking', async () => {
  await createTestApp();
  const { scroll, seen } = mount({ hostView: { col: 40, row: 40, cols: 10, rows: 4 }, boxed: false });
  await frames();
  expect(host.querySelector('.host-view')).toBeNull();
  expect(host.querySelector('.host-tag')).toBeNull();
  await expect.poll(() => scroll.scrollTop, PATIENT).toBeGreaterThan(0);
  expect(seen.lookArounds).toBe(0);
});

// Following: the followed person's box is the tracked one (hostView, host); the others', with Show everyone on, are `others`.
const others = (...names) => names.map((name, i) => ({ sub: `u_${i}`, name, view: { col: 10 + 20 * i, row: 30, cols: 10, rows: 4 } }));
const boxes = () => [...host.querySelectorAll('.other-view')];

test('a new watcher follows the host, and only that box shows', async () => {
  await createTestApp();
  const { box, tag, state } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 }, others: [] });
  await expect.poll(() => box.style.width, PATIENT).toBe('80px');
  expect(host.querySelectorAll('.host-view').length).toBe(1);
  expect(boxes()).toEqual([]);
  expect(tag().getAttribute('aria-label')).toBe('Track ansi-fan');
  state.others = others('tin_owl');   // the host sending more than was asked for would not show unless it's handed over
  await nextTick();
  expect(boxes().length).toBe(1);
});

test('choosing an artist in the people list follows them: their box is the tracked one, and the fit is their view', async () => {
  await createTestApp();
  const fits = [];
  const { state, box, tag } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 }, onFit: (fit) => fits.push(fit) });
  await expect.poll(() => box.style.width, PATIENT).toBe('80px');
  await frames();
  expect(fits.at(-1)).toBe(1);
  Object.assign(state, { host: 'tin_owl', hostView: { col: 10, row: 10, cols: 30, rows: 12 } });   // 240 x 192 px at 100%, in 200 x 100
  await expect.poll(() => box.style.width, PATIENT).toBe('240px');
  await frames();
  await expect.poll(() => fits.at(-1), PATIENT).toBeLessThan(0.75);
  expect(tag().getAttribute('aria-label')).toBe('Track tin_owl');
  expect(getComputedStyle(box).outlineColor).toBe(rgb(nameColor('tin_owl')));
});

test('Show everyone adds the others\' boxes and tags in their own colors, and turning it off removes them', async () => {
  await createTestApp();
  const { state, box } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 }, others: others('tin_owl', 'wren') });
  await expect.poll(() => box.style.width, PATIENT).toBe('80px');
  await expect.poll(() => boxes().length, PATIENT).toBe(2);
  await frames();
  const [owl, wren] = boxes();
  expect([owl.style.left, owl.style.top, owl.style.width, owl.style.height]).toEqual(['80px', '480px', '80px', '64px']);
  expect(owl.textContent).toContain('tin_owl');
  expect(wren.textContent).toContain('wren');
  expect(getComputedStyle(owl).outlineColor).toBe(rgb(nameColor('tin_owl')));
  expect(getComputedStyle(wren).outlineColor).toBe(rgb(nameColor('wren')));
  expect(owl.querySelector('button')).toBe(null);   // tags to read: the people list is where to choose
  expect(owl.getAttribute('aria-hidden')).toBe('true');   // and the screen is quiet
  state.others = [];
  await nextTick();
  expect(boxes()).toEqual([]);
});

test('hiding the box keeps following: no box or tag, and the view is still centered and fit', async () => {
  await createTestApp();
  const fits = [];
  const { state, scroll, seen } = mount({ hostView: { col: 40, row: 20, cols: 10, rows: 4 }, showBox: false, onFit: (fit) => fits.push(fit) });
  await expect.poll(() => fits.at(-1), PATIENT).toBe(1);
  await frames();
  expect(host.querySelector('.host-view')).toBe(null);
  expect(host.querySelector('.host-tag')).toBe(null);
  expect([scroll.scrollLeft + scroll.clientWidth / 2, scroll.scrollTop + scroll.clientHeight / 2]).toEqual([45 * 8, 22 * 16]);
  state.hostView = { col: 10, row: 10, cols: 10, rows: 4 };
  await nextTick();
  expect([scroll.scrollLeft + scroll.clientWidth / 2, scroll.scrollTop + scroll.clientHeight / 2]).toEqual([15 * 8, 12 * 16]);
  expect(seen.lookArounds).toBe(0);
  state.showBox = true;
  await nextTick();
  expect(host.querySelector('.host-view')).not.toBe(null);
});
