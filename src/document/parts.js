// A shape's parts: what a key frame can set on its own, leaving the rest to the key frames before it (tweens.js).
import { isArt } from './artLayers.js';
import { isGroup } from './groups.js';
import { withShape } from './shapes.js';

export const PART_FIELDS = Object.freeze({
  transform: ['m'],
  along: ['along'],
  outline: ['points', 'closed', 'more', 'rule', 'made'],
  fill: ['fill'],
  stroke: ['stroke'],
  width: ['width'],
  style: ['cap', 'join', 'miter', 'align'],
  start: ['start'],
  end: ['end'],
  z: ['z'],
});
export const PARTS = Object.freeze(Object.keys(PART_FIELDS));
export const ALL_PARTS = Object.freeze(new Set(PARTS));
const GROUP_PARTS = Object.freeze(['transform', 'z']);
const ART_PARTS = Object.freeze(['transform', 'along', 'z']);

// The parts a shape has: an art layer's record moves and stacks (and follows), a group's moves and stacks.
export const partsOf = (shape) => (isGroup(shape) ? GROUP_PARTS : isArt(shape) ? ART_PARTS : PARTS);

const valueOf = (shape, name) => JSON.stringify(PART_FIELDS[name].map((field) => shape[field]));
export const samePart = (a, b, name) => valueOf(a, name) === valueOf(b, name);

// The parts that differ between two versions of a shape.
export const changedParts = (a, b) => new Set(partsOf(a).filter((name) => !samePart(a, b, name)));

// shape with the named parts' fields taken from `from` (an optional field `from` doesn't have goes too).
export function withParts(shape, from, names) {
  const fields = {};
  for (const name of names) for (const field of PART_FIELDS[name]) fields[field] = from[field];
  return withShape(shape, fields);
}
