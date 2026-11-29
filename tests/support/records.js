// Shapes at the edge of what a file keeps.
import { expect } from 'vitest';
import { artBytes } from '@/document/artLayers.js';
import { readProject, writeProject } from '@/document/projectIO.js';
import { isShapeKey } from '@/document/shapes.js';

// The drawing saved and read back keeps every shape and frame: no record in it is one a file wouldn't keep.
export async function keptByFile(project) {
  const parts = await readProject(new Blob([await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() })]));
  const keysOf = (frames) => (frames ?? []).map(({ changes }) => [...changes.keys()].filter(isShapeKey).sort());
  expect(parts.framesLost).toBe(false);
  expect([...parts.shapes.keys()].sort()).toEqual([...project.shapes.keys()].sort());
  expect(keysOf(parts.animation?.frames)).toEqual(keysOf(project.hasFrames ? project.frames : []));
}
// An art drawing that makes record (its art apart) bytes long as JSON.
export function artFilling(record, bytes) {
  const cells = [], art = () => ({ cols: 100, rows: Math.max(1, Math.ceil(cells.length / 100)), cells }), size = () => artBytes({ ...record, art: art() });
  while (size() <= bytes - 40) cells.push([cells.length, 'x', '#123456', '#654321']);
  for (let i = 0; size() < bytes; i++) cells[i][1] = 'é'; // a byte more than 'x'
  expect(size()).toBe(bytes);
  return art();
}
