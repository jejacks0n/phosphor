// Every wait for something to happen gets PATIENT's deadline unless it gives its own (docs/testing.md): on a machine
// running a dozen test files at once, a font's face, a frame or IndexedDB runs past vi.waitFor's default second.
// expect.poll's default is set in vitest.config.js (browserTests); vi.waitFor and vi.waitUntil have no setting.
import { vi } from 'vitest';

export const PATIENT_MS = 10_000;

for (const name of ['waitFor', 'waitUntil']) {
  const wait = vi[name];
  vi[name] = (callback, options) => wait(callback, typeof options === 'number' ? options : { timeout: PATIENT_MS, ...options });
}
