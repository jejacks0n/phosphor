// The Characters field's ▾ (CharsetField.vue): its sets list their characters beside their names, except on iOS,
// whose picker draws the options in its own font, so the characters wouldn't look as they're drawn.
import { test, expect, afterEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { i18n } from '@/i18n';
import CharsetField from '@/components/CharsetField.vue';

const PRESETS = [{ name: 'Shades', chars: ' ░▒▓█' }, { name: 'Halves', chars: ' ▀▄█' }];
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

let app = null, host = null;
afterEach(() => {
  app?.unmount();
  host?.remove();
  vi.restoreAllMocks();
});

async function options() {
  host = document.createElement('div');
  document.body.append(host);
  app = createApp({ render: () => h(CharsetField, { id: 'chars', modelValue: PRESETS[0].chars, presets: PRESETS }) }).use(i18n);
  app.mount(host);
  await nextTick();
  return [...host.querySelectorAll('option')].map((option) => option.textContent);
}

test('elsewhere, each set shows its characters beside its name', async () => {
  expect(await options()).toEqual(['Shades ·  ░▒▓█', 'Halves ·  ▀▄█']);
});

test('on iOS, each set shows only its name', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
  expect(await options()).toEqual(['Shades', 'Halves']);
});

test('an iPad asking for the desktop site is iOS too', async () => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
  vi.spyOn(navigator, 'maxTouchPoints', 'get').mockReturnValue(5);
  expect(await options()).toEqual(['Shades', 'Halves']);
});

let picked = null;
async function mountWith(presets) {
  host = document.createElement('div');
  document.body.append(host);
  app = createApp({ render: () => h(CharsetField, { id: 'chars', modelValue: '', presets, 'onUpdate:modelValue': (v) => { picked = v; } }) }).use(i18n);
  app.mount(host);
  await nextTick();
  return host.querySelector('select');
}

test('presets with groups render as optgroups in order', async () => {
  const select = await mountWith([{ name: 'Pipes', chars: 'ab', group: 'NELL' }, { name: 'Shades', chars: '░▒', group: 'Stock' }]);
  const groups = [...select.querySelectorAll('optgroup')];
  expect(groups.map((g) => g.label)).toEqual(['NELL', 'Stock']);
  expect(groups.map((g) => g.querySelectorAll('option').length)).toEqual([1, 1]);
  select.value = groups[1].querySelector('option').value;
  select.dispatchEvent(new Event('change'));
  expect(picked).toBe('░▒');
});

test('without groups the options are flat', async () => {
  const select = await mountWith(PRESETS);
  expect(select.querySelector('optgroup')).toBeNull();
});

// Its characters are cells' (a Latin-1 font's é is the Θ that is its byte, drawn in the font's face), so text typed or
// pasted in a Latin-1 font goes in at Latin-1's bytes (#204), and commits on leaving the field.
test('in a Latin-1 font, typed and pasted text goes in at its bytes and commits on blur', async () => {
  const font = { name: 'Topaz a500', height: 16, bytes: new Uint8Array(256 * 16) };
  const changes = [];
  host = document.createElement('div');
  document.body.append(host);
  app = createApp({ render: () => h(CharsetField, { id: 'chars', modelValue: 'ab', presets: PRESETS, font, 'onUpdate:modelValue': (v) => changes.push(v) }) }).use(i18n);
  app.mount(host);
  await nextTick();
  const input = host.querySelector('input');
  input.focus();
  input.setSelectionRange(2, 2);
  for (const [data, inputType] of [['é', 'insertText'], ['ß!', 'insertFromPaste']]) {
    const event = new InputEvent('beforeinput', { data, inputType, cancelable: true, bubbles: true });
    input.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  }
  expect(input.value).toBe('abΘ\uE0DF!'); // é at E9 (CP437's Θ), ß at DF (no ▀ in this font: the slot by number)
  // a dead key's é (Option+E, E on a Mac) comes in as a composition, which beforeinput can't stop
  input.setRangeText('é', 5, 5, 'end');
  input.dispatchEvent(new CompositionEvent('compositionend', { data: 'é', bubbles: true }));
  expect(input.value).toBe('abΘ\uE0DF!Θ');
  input.blur();
  expect(changes).toEqual(['abΘ\uE0DF!Θ']);
});

test('in a CP437 font, the browser types as it always has', async () => {
  host = document.createElement('div');
  document.body.append(host);
  app = createApp({ render: () => h(CharsetField, { id: 'chars', modelValue: 'ab', presets: PRESETS, font: null }) }).use(i18n);
  app.mount(host);
  await nextTick();
  const event = new InputEvent('beforeinput', { data: 'é', inputType: 'insertText', cancelable: true, bubbles: true });
  host.querySelector('input').dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
});
