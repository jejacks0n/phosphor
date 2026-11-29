// Why a button is off, and the command list's row for it with it: an i18n key, or [key, values] for words that take
// values, or null when it's on. The button shows reasonWords(reason) in its title; the row, grayed, says the same.
import { t } from '@/i18n/index.js';
import { MOST_LAYERS } from '@/document/layerInfo.js';
import { isArt } from '@/document/artLayers.js';
import { isClip } from '@/document/clips.js';
import { isGroup } from '@/document/groups.js';
import { allClosed, stacked } from '@/document/shapes.js';
import { anyoneInsideWhy, everyRecord, layerName } from '@/store/project/shared.js';

export const reasonWords = (reason) => (reason ? t(...[reason].flat()) : null);

// While a room's drawing is paused nothing changes the layers' stack (the project refuses it too).
export const pausedOff = (drawing) => (drawing.paused ? 'social.people.notWhilePaused' : null);
// A layer added, or one copied: not while paused, nor at the most layers.
export const addOff = (project, drawing) => pausedOff(drawing) ?? (project.layers.length >= MOST_LAYERS ? ['layers.full', { n: MOST_LAYERS }] : null);

// Inside an art layer what changes the whole drawing is off: it would step out and change the drawing kept aside, not
// the layer. In a room it's the host's alone.
const wholeOff = (project, drawing) => (project.artInside ? 'art.wholeLayerOff' : drawing.mayDraw ? 'social.drawing.onlyHost' : null);
export const bakeOff = (project, drawing) => wholeOff(project, drawing) ?? (project.canBake ? null : 'toolbar.bakeNothing');
export const flattenOff = (project, drawing) => wholeOff(project, drawing) ?? (project.hasFrames ? 'toolbar.flattenOneFrame' : null);

// Make art layer, in a room: it goes on the vector layer above the one in use, and with none it's off, as adding one is
// a stack change. The layer in use may not be in the stack yet (an artist's in a room with only the base): its default
// name then.
// Make art layer with nothing drawn where it would be made from: the selection, a mask's (its cells checked when it's
// made) or a rectangle's.
export const artLayerEmpty = (project, workspace) => ((workspace.selection?.mask ? project.hasEdits : !!workspace.selection && project.hasEditsIn(workspace.selection))
  ? null : 'art.nothingDrawn');
// Dimensions: the host's alone in a room, not inside an art layer, nor while someone's inside one (the field says who).
export const dimensionsOff = (project, drawing) => (drawing.mayDraw ? 'social.drawing.onlyHost' : project.artInside ? 'art.settingsOff' : anyoneInsideWhy(project));

export function artLayerOff(project) {
  const at = project.layers.findIndex((layer) => layer.id === project.editId), above = project.layers[at + 1];
  if (!project._sharing || above?.kind === 'vector') return null;
  return ['vector.artLayerNeedsVectorAbove', { name: at < 0 ? t('layers.editDefault', { n: 1 }) : layerName(project.layers[at]) }];
}

// VECTOR's, for the selected records (keys, all on the frame): the options row's buttons, the right-click menu's items
// and the command list's rows. Someone else being inside one is said by the store as it's tried.
export const shapesOff = (keys) => (keys.length ? null : 'shortcuts.reasons.noShapes');
// Records on different layers, or at different levels: not to be grouped.
const apart = (project, keys) => {
  const first = project.shapes.get(keys[0]);
  return keys.some((key) => project.shapes.get(key).layer !== first.layer || project.shapes.get(key).in !== first.in);
};
const hasClip = (project, keys) => keys.some((key) => isClip(project.shapes.get(key)));
export function groupOff(project, keys) {
  if (!keys.length) return 'vector.groupNothing';
  if (hasClip(project, keys)) return 'vector.groupClip';
  if (keys.length === 1 && isGroup(project.shapes.get(keys[0]))) return 'vector.groupAlready';
  return apart(project, keys) ? 'vector.groupApart' : null;
}
// [key, record] of the one of keys on top (records beside each other): the one Make clip marks.
export const topmost = (project, keys) => stacked(keys.map((key) => [key, project.shapes.get(key)])).at(-1);
export function makeClipOff(project, keys) {
  if (keys.length < 2) return 'vector.clipNothing';
  if (hasClip(project, keys)) return 'vector.groupClip';
  if (apart(project, keys)) return 'vector.groupApart';
  const [topKey, top] = topmost(project, keys);
  if (isGroup(top) || isArt(top) || top.guide) return 'vector.clipTop';
  // Nothing but guides under it: nothing to clip, and the mark would be ignored (clippingKeys).
  return keys.every((key) => key === topKey || project.shapes.get(key).guide) ? 'vector.clipNothing' : null;
}
// The groups Release clip works on: those among keys that have a clip, and those of the clips among keys; with none, the
// innermost group of path (the ones stepped into) that has one. A group with a clip on any frame has one, as Release
// clip reads them.
export function clipGroupsAt(project, keys, path = []) {
  const clipped = new Set(everyRecord(project).filter(([, record]) => isClip(record)).map(([, record]) => record.in));
  const groups = keys.flatMap((key) => {
    const record = project.shapes.get(key);
    return isClip(record) ? [record.in] : clipped.has(key) ? [key] : [];
  });
  if (groups.length) return [...new Set(groups)];
  const inner = path.findLast((key) => clipped.has(key));
  return inner ? [inner] : [];
}
export const releaseClipOff = (project, keys, path) => (clipGroupsAt(project, keys, path).length ? null : 'shortcuts.reasons.noClip');
export const ungroupOff = (project, keys) => (keys.some((key) => isGroup(project.shapes.get(key))) ? null : 'shortcuts.reasons.noGroup');
export const stepInOff = (project, keys) => (keys.length === 1 && isGroup(project.shapes.get(keys[0])) ? null : 'shortcuts.reasons.oneGroup');
// Join, Add and Subtract (op): two or more shapes, none a group, an art layer (it has no outline) or a clip, and for
// Add and Subtract every outline closed.
export function combineOff(project, keys, op) {
  if (keys.length < 2) return 'shortcuts.reasons.twoShapes';
  const shapes = keys.map((key) => project.shapes.get(key)), action = t(`vector.${op}`);
  if (shapes.some(isGroup)) return ['vector.combineGroups', { action }];
  if (shapes.some(isArt)) return ['vector.combineArt', { action }];
  if (shapes.some(isClip)) return ['vector.combineClip', { action }];
  return op === 'join' || shapes.every(allClosed) ? null : ['vector.combineOpen', { action }];
}
