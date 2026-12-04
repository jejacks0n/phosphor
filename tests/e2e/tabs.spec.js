import { test, expect } from './support.js';
import { fakeRoom, goLive, watcherPage, joinFromCard } from './social-support.js';
import { tab } from './support.js';

// A watcher of a room with no art of their own: ROOM is the only tab with something to show.
test('a tab chosen from ROOM with nothing open keeps focus in the tab list, though it dims', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room);
  const page = await watcherPage(context, room);
  await page.goto('/');
  await joinFromCard(page);
  await tab(page, 'ROOM').click();
  await expect(tab(page, 'PIXEL')).toBeEnabled(); // the way back to the start screen
  await tab(page, 'ROOM').focus();
  await page.keyboard.press('ArrowRight'); // wraps to PIXEL: the start screen, where PIXEL is dimmed
  await expect(page.getByRole('button', { name: 'Start with a blank canvas' })).toBeVisible();
  await expect(tab(page, 'PIXEL')).toBeDisabled();
  await expect(tab(page, 'ROOM')).toBeFocused(); // the tab list's one stop, not the page

  await tab(page, 'ROOM').click();
  await tab(page, 'ANSI').click();
  await expect(tab(page, 'ROOM')).toBeFocused();
});
