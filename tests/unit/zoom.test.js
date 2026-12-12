// The zoom ranges: the ANSI and VECTOR view 25% to 800%, a room's art 25% to 100%.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { clampAnsiZoom, clampViewZoom, dragViewZoom, stepZoom } from '../../src/lib/zoom.js';

test('the ANSI and VECTOR view zooms 25% to 800%; a room\'s art 25% to 100%', () => {
  assert.deepEqual([0.1, 0.25, 0.6, 1, 3, 8, 20].map(clampViewZoom), [0.25, 0.25, 0.6, 1, 3, 8, 8]);
  assert.deepEqual([0.1, 0.25, 0.6, 1, 3].map(clampAnsiZoom), [0.25, 0.25, 0.6, 1, 1]);
});

test('the ANSI view\'s Zoom tool drag goes by ratios: 300 px halves or doubles it, the whole range in 1500 px', () => {
  assert.ok(Math.abs(dragViewZoom(1, -300) - 0.5) < 1e-9);
  assert.ok(Math.abs(dragViewZoom(1, 300) - 2) < 1e-9);
  assert.ok(Math.abs(dragViewZoom(4, 300) - 8) < 1e-9);
  assert.equal(dragViewZoom(0.25, 5000), 8);
  assert.equal(dragViewZoom(1, -5000), 0.25);
});

// dex-13: a click with the Zoom tool did nothing. It steps now, by the powers of two inside the view's range.
test('a Zoom tool click goes to the next power of two up, from between steps too; Alt-click to the one below; the ends stay', () => {
  assert.deepEqual([0.25, 0.5, 1, 1.3, 2, 4, 8].map((z) => stepZoom(z, false, clampViewZoom)), [0.5, 1, 2, 2, 4, 8, 8]);
  assert.deepEqual([0.25, 0.5, 1, 1.3, 2, 4, 8].map((z) => stepZoom(z, true, clampViewZoom)), [0.25, 0.25, 0.5, 1, 1, 2, 4]);
  assert.equal(stepZoom(2 + 1e-9, false, clampViewZoom), 4); // a drag's or a wheel's rounding, a hair off a step, is on it
  assert.equal(stepZoom(2 - 1e-9, true, clampViewZoom), 1);
});
