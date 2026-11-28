// Why a button is off, and the command list's row for it with it: an i18n key, or [key, values] for words that take
// values, or null when it's on. The button shows reasonWords(reason) in its title; the row, grayed, says the same.
import { t } from '@/i18n/index.js';
import { MOST_LAYERS } from '@/document/layerInfo.js';
import { isArt } from '@/document/artLayers.js';
import { isGroup } from '@/document/groups.js';
import { allClosed } from '@/document/shapes.js';
import { anyoneInsideWhy, layerName } from '@/store/project/shared.js';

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
export function groupOff(project, keys) {
  if (!keys.length) return 'vector.groupNothing';
  const first = project.shapes.get(keys[0]);
  if (keys.length === 1 && isGroup(first)) return 'vector.groupAlready';
  return keys.some((key) => project.shapes.get(key).layer !== first.layer || project.shapes.get(key).in !== first.in) ? 'vector.groupApart' : null;
}
export const ungroupOff = (project, keys) => (keys.some((key) => isGroup(project.shapes.get(key))) ? null : 'shortcuts.reasons.noGroup');
export const stepInOff = (project, keys) => (keys.length === 1 && isGroup(project.shapes.get(keys[0])) ? null : 'shortcuts.reasons.oneGroup');
// Join, Add and Subtract (op): two or more shapes, none a group or an art layer (it has no outline), and for Add and
// Subtract every outline closed.
export function combineOff(project, keys, op) {
  if (keys.length < 2) return 'shortcuts.reasons.twoShapes';
  const shapes = keys.map((key) => project.shapes.get(key)), action = t(`vector.${op}`);
  if (shapes.some(isGroup)) return ['vector.combineGroups', { action }];
  if (shapes.some(isArt)) return ['vector.combineArt', { action }];
  return op === 'join' || shapes.every(allClosed) ? null : ['vector.combineOpen', { action }];
}
