// Undo and redo bring back every state exactly, as undo.test.js's fuzz has it (tests/support/undoFuzz.js): the runs whose
// steps make, take and pick layers (shapes pasted onto a layer of their own, a vector layer blended into the image, two
// cells layers and the base, Dimensions, lines and columns).
import { test, expect, beforeAll } from 'vitest';
import { loadBooleans } from '@/lib/shapeBooleans.js';
import { fuzz, seeds } from '../support/undoFuzz.js';

beforeAll(() => loadBooleans());

// The two steps that make or take a layer with shapes: a paste over a cells layer (its vector layer and its shapes one
// step) and a vector layer blended into the image (its shapes as paint on a layer of the step's own, then into the
// picture), among the steps around them. At 30 seeds, with every action drawn from, the first runs with these found a
// lone Pen point taken back leaving the vector layer it brought, and a merged vector layer's undo leaving the base in use.
test('fuzz: shapes pasted onto a layer of their own and a vector layer blended into the image, among shapes, layers and merges', async () => {
  const failures = [];
  const only = ['addShape', 'addShape', 'moveShape', 'recolorShape', 'pasteShapes', 'pasteShapesAbove', 'pasteShapesAbove', 'deleteShape', 'pen', 'mergeShapes',
    'mergeShapesIntoPicture', 'mergeShapesIntoPicture', 'mergeIntoPicture', 'mergeDown', 'addLayer', 'deleteLayer', 'pickLayer', 'type', 'paint', 'eraseBase', 'slider', 'typingRun'];
  for (const seed of seeds([1, 2, 3, 4, 5])) {
    const f = await fuzz(seed, { async: true, steps: 20, only });
    if (f) failures.push(f);
  }
  expect(failures).toEqual([]);
}, 400_000);

test('fuzz: typing, paint and selections across two cells layers and the base, added, deleted, duplicated and picked', async () => {
  const failures = [];
  const only = ['type', 'typingRun', 'paint', 'move', 'del', 'copyPaste', 'clearEdit', 'addLayer', 'addLayer', 'pickLayer', 'pickLayer', 'pickBase', 'deleteLayer', 'duplicateLayer', 'mergeDown', 'makeArtLayer'];
  for (const seed of seeds([1, 2, 3, 4, 19])) {
    const f = await fuzz(seed, { async: false, steps: 20, only });
    if (f) failures.push(f);
  }
  expect(failures).toEqual([]);
}, 300_000);

test('fuzz: Dimensions among typing, paint, shapes, selections, layers and merges', async () => {
  const failures = [];
  const only = ['resize', 'resize', 'resize', 'type', 'typingRun', 'paint', 'erasePaint', 'eraseBase', 'move', 'copyPaste', 'pasteFloat', 'addShape', 'moveShape', 'pen', 'mergeShapes', 'mergeDown', 'clearEdit', 'slider', 'addLayer', 'pickLayer', 'pickBase', 'deleteLayer', 'duplicateLayer', 'makeArtLayer'];
  for (const seed of seeds([1, 2, 3, 4, 12])) {
    const f = await fuzz(seed, { async: false, steps: 20, only });
    if (f) failures.push(f);
  }
  expect(failures).toEqual([]);
}, 300_000);

test('fuzz: lines and columns among typing, paint, selections and layers, the base picked too', async () => {
  const failures = [];
  const only = ['line', 'line', 'line', 'type', 'typingRun', 'paint', 'erasePaint', 'eraseBase', 'flip', 'move', 'del', 'copyPaste', 'pasteFloat', 'clearEdit', 'addLayer', 'pickLayer', 'pickBase', 'pickBase', 'deleteLayer', 'duplicateLayer', 'mergeDown', 'makeArtLayer'];
  for (const seed of seeds([1, 2, 3, 4, 5])) {
    const f = await fuzz(seed, { async: false, steps: 20, only });
    if (f) failures.push(f);
  }
  expect(failures).toEqual([]);
}, 300_000);
