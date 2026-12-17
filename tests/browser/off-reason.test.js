// A button that is off because of something (a room, a lock) says why in its title and marks itself for a tap: phones
// show no tooltips, so useDisabledReason shows the title as a toast (the real touch is tests/e2e/disabled-reason.spec.js).
import { test, expect, vi, afterEach } from 'vitest';
import { createApp, nextTick } from 'vue';
import { getActivePinia } from 'pinia';
import { createTestApp, PATIENT } from '../support/app.js';
import { i18n } from '@/i18n';
import ProjectMenu from '@/components/ProjectMenu.vue';

let mounted = null, host = null;
afterEach(() => { mounted?.unmount(); host?.remove(); mounted = host = null; });

test('the project menu\'s All versions… and its × (Close project), off in a room, are marked so a tap says why; Save and Export… are not', async () => {
  const { project } = await createTestApp();
  const pinia = getActivePinia();
  await project.setBlankCanvas({ cols: 10, rows: 10 });
  host = document.body.appendChild(document.createElement('div'));
  mounted = createApp(ProjectMenu).use(pinia).use(i18n);
  mounted.mount(host);
  const off = () => [...document.querySelectorAll('button[data-off-reason]')].map((b) => [b.textContent || b.getAttribute('aria-label'), b.title, b.disabled]);
  project._sharing = { role: 'artist' };
  await nextTick();
  host.querySelector('.dropdown-trigger').click();
  await vi.waitUntil(() => document.querySelector('.dropdown-content button'), { ...PATIENT, interval: 5 }); // once the versions are read
  const why = "Only the room's host can change this.";
  expect(off()).toEqual(expect.arrayContaining([['All versions…', why, true], ['Close project', why, true]]));
  expect(off()).toHaveLength(2);
  expect([...host.querySelectorAll('div.actions button')].map((b) => b.disabled)).toEqual([false, false]);
  project._sharing = null;
  await nextTick();
  expect(off()).toEqual([]);
});
