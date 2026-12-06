// A part loaded the first time it's wanted (src/lib/loadPart.js): what loads is passed on, and a failure carries words
// saying to reload.
import { expect, test } from 'vitest';
import { loadPart } from '@/lib/loadPart.js';
import { t } from '@/i18n';

test('a part that loads is handed over, and one that won\'t says to reload', async () => {
  await expect(loadPart(async () => ({ default: 1 }))).resolves.toEqual({ default: 1 });
  const failed = loadPart(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')));
  await expect(failed).rejects.toMatchObject({ name: 'TypeError', userMessage: t('app.partFailed') });
});
