// What's this? (composables/useWhatsThis.js, help/WhatsThisBar.vue): while it's on, a pointer on a control marked
// data-help opens its article and the control never acts; one marked data-help-opens opens as usual; anything else does
// nothing. Real pointer events (userEvent), so a gesture's mousedown and click are seen to be swallowed too.
import { test, expect, vi, afterEach } from 'vitest';
import { userEvent } from 'vitest/browser';
import { createApp, h, nextTick, ref } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp } from '../support/app.js';
import { forgetHelp } from '@/help/load.js';
import WhatsThisBar from '@/components/help/WhatsThisBar.vue';

let app = null, host = null;
afterEach(() => {
  app?.unmount();
  host?.remove();
  app = host = null;
  forgetHelp();
});

// The bar and three controls, each counting what reaches it.
async function mount() {
  const { pinia, workspace } = await createTestApp();
  const heard = { brush: [], other: [], opens: [] }, opened = ref(false);
  const listens = (name) => Object.fromEntries(['onPointerdown', 'onMousedown', 'onClick'].map((on) => [on, (e) => heard[name].push(e.type)]));
  host = document.createElement('div');
  host.style.paddingTop = '80px';   // clear of the bar
  document.body.append(host);
  app = createApp({ render: () => [
    h(WhatsThisBar),
    h('button', { 'data-help': 'brush', ...listens('brush') }, 'Brush'),
    h('button', listens('other'), 'Reset'),
    h('button', { 'data-help-opens': '', ...listens('opens'), onClick: () => { heard.opens.push('click'); opened.value = !opened.value; } }, opened.value ? 'Open' : 'Shut'),
  ] }).use(pinia).use(i18n);
  app.mount(host);
  await nextTick();
  workspace.whatsThis = true;
  await nextTick();
  return { workspace, heard, opened };
}
const button = (name) => [...host.querySelectorAll('button')].find((b) => b.textContent === name);
const bar = () => document.querySelector('.whats-this-bar');

test('an opener passes and the mode stays', async () => {
  const { workspace, heard, opened } = await mount();
  await userEvent.click(button('Shut'));
  expect(opened.value).toBe(true);
  expect(heard.opens).toContain('click');
  expect(workspace.whatsThis).toBe(true);
});

test('a helped control opens its article and doesn\'t act', async () => {
  const { workspace, heard } = await mount();
  expect(bar()).not.toBe(null);
  await userEvent.click(button('Brush'));
  await vi.waitFor(() => expect(workspace.helpArticle).toBe('brush'));
  expect(heard.brush).toEqual([]);
  expect(workspace.whatsThis).toBe(false);
  expect(workspace.sidePanelTab).toBe('help');
  expect(workspace.sidePanelOpen).toBe(true);   // a narrow screen's drawer, opened on the article
  // The next click is the control's again.
  await userEvent.click(button('Brush'));
  expect(heard.brush).toEqual(['pointerdown', 'mousedown', 'click']);
});

test('anything else is swallowed', async () => {
  const { workspace, heard } = await mount();
  await userEvent.click(button('Reset'));
  await vi.waitFor(() => expect(bar().textContent).toContain('No article for this yet'));
  expect(heard.other).toEqual([]);
  expect(workspace.whatsThis).toBe(true);
  expect(workspace.helpArticle).toBe(null);
});

test('Escape ends it, and a press it lands in still never reaches the control', async () => {
  const { workspace, heard } = await mount();
  const { x, y } = button('Brush').getBoundingClientRect();
  const at = { clientX: x + 4, clientY: y + 4, bubbles: true, cancelable: true };
  button('Brush').dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerType: 'mouse' }));
  await userEvent.keyboard('{Escape}');
  expect(workspace.whatsThis).toBe(false);
  button('Brush').dispatchEvent(new PointerEvent('pointerup', { ...at, pointerType: 'mouse' }));
  button('Brush').dispatchEvent(new MouseEvent('click', at));
  expect(heard.brush).toEqual([]);
  await nextTick();
  expect(bar()).toBe(null);
});
