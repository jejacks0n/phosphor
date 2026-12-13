// The Preview's two views: a preview draws every cell; Pixels draws the grid pixels with only the cells layers' own over
// them (docs/model.md R6). Which cells are the layers' is worked out only in Pixels (a file opened has 500k), and again
// when it's switched on.
import { test, expect, vi } from 'vitest';
import { settle } from '../support/app.js';
import { mountPreview } from '../support/preview.js';
import { ctx2d } from '@/lib/Canvas.js';
import { ownIndexes } from '@/document/editCells';

vi.mock('@/document/editCells', { spy: true });

const COLS = 20, RED = { fg: '#ff0000', bg: '#ff0000' };
// A grid pixel as the drawing holds it, with nothing drawn over it.
const stored = (project, x, y) => [...ctx2d(project.renderer.shownCanvas()).getImageData(x, y, 1, 1).data].slice(0, 3);

test('a preview finds no layer\'s cells; the Pixels box switched on shows the layers\' cells typed before, and no others', async () => {
  const { project, host, seen, done } = await mountPreview();
  vi.mocked(ownIndexes).mockClear();
  project.typeAt(5, 3, 'A', RED);
  project.commitEdit();
  await settle(project);
  expect(vi.mocked(ownIndexes)).not.toHaveBeenCalled(); // a preview: the layers' cells aren't looked for

  host.querySelector('label.pixels input').click();
  await settle(project);
  expect(vi.mocked(ownIndexes)).toHaveBeenCalled(); // switched on: looked for
  expect(seen(5, 6)).toEqual([255, 0, 0]); // the typed cell, both its grid pixels
  expect(seen(5, 7)).toEqual([255, 0, 0]);
  expect(seen(5, 4)).toEqual(stored(project, 5, 4)); // no cell over a generated cell

  // An edit in Pixels: the layers' cells looked for once, over every layer cell.
  vi.mocked(ownIndexes).mockClear();
  project.typeAt(6, 3, 'B', RED);
  project.commitEdit();
  await settle(project);
  expect(vi.mocked(ownIndexes)).toHaveBeenCalledTimes(1);
  expect(vi.mocked(ownIndexes).mock.calls[0][0]).toContain(project.editCells);
  expect(seen(6, 6)).toEqual([255, 0, 0]);
  expect(project.cells[3 * COLS + 6].fg.hex).toBe('#ff0000');
  done();
});

// The report (projects/layer-blending-ascii.phosphor): in Color ASCII the paint in the grid pixels' picture didn't blend.
// Colors only had made each blank cell it painted a ▄ with no colors (a paint block), which only ANSI shows, but it was
// drawn as the layer's own cell: the ASCII character the paint converts to, on black, over the paint's own pixels.
test('R6: in Pixels, a paint block in Color ASCII and a frozen cell show their paint; a typed cell shows as its cell', async () => {
  const { project, workspace, seen, done } = await mountPreview(null, { pixels: true });
  workspace.pickLayer(project.addLayer('cells', 'base'));
  project.renderStyle = 'colorAscii';
  project.writeEditCells([{ col: 8, row: 4, attrs: { char: '▄' } }]); // as Colors only leaves a blank cell it paints
  project.paintEditPixels([{ x: 8, y: 8, r: 255, g: 255, b: 255, alpha: 0.5 }, { x: 10, y: 8, r: 255, g: 255, b: 255, alpha: 1 }, { x: 10, y: 9, r: 255, g: 0, b: 0, alpha: 1 }]);
  project.commitEdit();
  project.setEditCells(new Map([...project.editCells, ['10,4', Object.freeze({ char: '%', fg: '#ff0000', bg: '#ffffff', frozen: true })]]), ['10,4']);
  project.commitEdit();
  project.typeAt(12, 4, 'A', RED);
  project.commitEdit();
  await settle(project);
  expect(project.editCellAt(8, 4)).toEqual({ char: '▄' });
  for (const [x, y] of [[8, 8], [8, 9], [10, 8], [10, 9]]) expect(seen(x, y), `${x},${y}`).toEqual(stored(project, x, y));
  expect([seen(12, 8), seen(12, 9)]).toEqual([[255, 0, 0], [255, 0, 0]]);
  expect(stored(project, 12, 8)).not.toEqual([255, 0, 0]); // the typed cell is drawn over the pixels
  done();
});

test('the report: in Pixels the strokes under and over the shape show as their pixels', async () => {
  const { project, seen, done } = await mountPreview('/tests/fixtures/projects/layer-blending-ascii.phosphor', { pixels: true });
  for (const [x, y] of [[40, 22], [40, 23], [50, 14], [60, 12]]) expect(seen(x, y), `${x},${y}`).toEqual(stored(project, x, y)); // the stroke under the shape's edge, and beside it
  done();
});
