/**
 * A group's record: a transform and a stacking order that the records inside it share (the records with its key in
 * their `in`; nothing in a group's record lists them).
 *
 * Group = { z, m, group: true, name?, in?, layer? }, frozen:
 *   m      [a, b, c, d, e, f]: as a shape's, carrying what's in the group into the group's own space
 *   z      stacking order among its siblings, as a shape's
 *   group  exactly true
 *   name   what the person called it, as a layer's name is (goodLayerName); absent when empty
 *   in     the key of the group it's in; absent at the top level
 *   layer  the vector layer it's on, as a shape's
 * Optional fields are written only when present. Nothing here touches a canvas, and shapes.js imports this.
 */

import { MOST_M, MOST_SHIFT, MOST_Z, goodShapeLayer, isGoodShapeKey, rounded } from './artLayers.js';
import { goodLayerName } from './layerInfo.js';

export const MOST_GROUP_DEPTH = 32;
export const isGroup = (record) => !!record && record.group === true;

export function makeGroup({ z = 0, m = [1, 0, 0, 1, 0, 0], name, in: inKey, layer }) {
  const group = { z, m: Object.freeze(m.map((v) => rounded(v))), group: true };
  const named = goodLayerName(name);
  if (named) group.name = named;
  if (inKey) group.in = inKey;
  if (layer && layer !== 'vector') group.layer = layer;
  return Object.freeze(group);
}

const finite = (v, most) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= most;

// A record from a file, a project or another browser: exactly what makeGroup makes, or null.
export function groupFromStranger(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.group !== true) return null;
  if (!['z', 'm'].every((k) => k in value) || !Object.keys(value).every((k) => ['z', 'm', 'group', 'name', 'in', 'layer'].includes(k))) return null;
  const { z, m } = value;
  if (!Number.isInteger(z) || Math.abs(z) > MOST_Z) return null;
  if (!Array.isArray(m) || m.length !== 6 || !m.every((v, i) => finite(v, i < 4 ? MOST_M : MOST_SHIFT)) || Math.abs(m[0] * m[3] - m[1] * m[2]) < 1e-6) return null;
  if ('name' in value && (typeof value.name !== 'string' || goodLayerName(value.name) !== value.name)) return null;
  if (('in' in value && !isGoodShapeKey(value.in)) || ('layer' in value && !goodShapeLayer(value.layer))) return null;
  return makeGroup(value);
}
