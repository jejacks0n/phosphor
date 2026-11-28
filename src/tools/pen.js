// The Pen (the VECTOR tab): a click adds a corner point, a press and drag a smooth one whose handles follow the
// pointer (Shift: a point on a line from the last, a handle from its point, across, up and down or at 45°; Snap to
// puts a point on the grid, its handles left free). The
// shape converts live as it's drawn, all one undo step (penPoint, finishPen). Clicking the first point (with 3
// or more) closes it; Enter or Esc leaves it an open curve; Backspace or undo takes the last point away. A tool or
// tab change, a frame or a save finishes it as an open curve (commitEdit). With no shape being drawn, the selection's
// box shows (the shape just finished is selected) and its handles work as with Vector select (vselect.pressHandles): the
// size handles, the turn knob and one shape's gradient ends and stops; a press anywhere else starts a new shape.
import { t } from '@/i18n/index.js';
import { withShape, worldPoints } from '@/document/shapes.js';
import vselect, { handleRadius } from '@/tools/vselect.js';
import { snappedEnd } from '@/tools/shapes.js';
import { stopKeys } from '@/tools/gradientHandles.js';
import { snapAlong, snapMode, snapPoint } from '@/lib/vectorSnap.js';
import { placedShapes } from '@/document/followers.js';

const SMOOTH_PX = 3; // a drag past this many CSS px makes the point smooth

let press = null; // { key, at, unit }: the point this press made
let onHandle = false; // the press took one of the selection's handles: Vector select's drag carries it

const near = (a, b, unit, radius) => Math.hypot((a.x - b.x) * unit.x, (a.y - b.y) * unit.y) <= radius;

export default {
  id: 'pen',
  get title() { return t('tools.pen.title'); },
  keys: ['P'],
  icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"><path d="M320 64L448 320L368 448H272L192 320ZM320 160L256 320L304 400H336L384 320ZM304 304A16 16 0 1 0 336 304A16 16 0 1 0 304 304ZM256 480H384V576H256Z"/></svg>',
  views: ['vector'],
  kind: 'paint',
  section: 'vector',

  begin(ctx, pos) {
    const { project, workspace, unit } = ctx;
    if (!project._stroke?.pen && vselect.pressHandles(ctx, pos)) return (onHandle = true); // while one's drawn, every press is a point
    const key = project._stroke?.pen, shape = key && placedShapes(project).get(key), world = shape ? worldPoints(shape) : []; // where it shows: in a group, its record isn't
    if (world.length >= 3 && near(pos, world[0], unit, handleRadius())) {
      project.finishPen({ closed: true });
      return false;
    }
    // Snap to: the point on the grid (with Shift, along its line).
    const snap = snapMode(workspace);
    if (world.length && workspace.isShiftPressed) pos = snapAlong(world.at(-1), snappedEnd(world.at(-1), pos, project.pixelAspect), snap);
    else pos = snapPoint(pos, snap);
    const added = project.penPoint(pos.x, pos.y);
    press = added && { key: added, at: pos, unit };
    return !!press;
  },

  move(ctx, from, to) {
    if (onHandle) return vselect.move(ctx, from, to);
    const { project, workspace } = ctx;
    const shape = press && project.shapes.get(press.key);
    if (!shape) return;
    if (workspace.isShiftPressed) to = snappedEnd(press.at, to, project.pixelAspect);
    const out = { x: to.x - press.at.x, y: to.y - press.at.y };
    const smooth = Math.hypot(out.x * press.unit.x, out.y * press.unit.y) > SMOOTH_PX;
    const { x, y } = press.at;
    const point = smooth ? [x, y, -out.x, -out.y, out.x, out.y, 1] : [x, y, 0, 0, 0, 0, 0];
    project.updateShapes([[press.key, withShape(shape, { points: [...shape.points.slice(0, -1), point] })]]);
  },

  end(ctx) {
    if (onHandle) {
      onHandle = false;
      return vselect.end(ctx);
    }
    press = null; // the shape's edit stays open for the next point
  },

  // A pinch: the point this press made goes (cancelEdit leaves the Pen's edit open).
  cancel(ctx) {
    if (onHandle) {
      onHandle = false;
      return vselect.cancel(ctx);
    }
    if (press) ctx.project.penBack();
    press = null;
  },

  keydown({ project, workspace }, event) {
    if (!project._stroke?.pen && stopKeys(project, workspace, event)) return true; // a selected gradient stop's keys
    if (!project._stroke?.pen || event.metaKey || event.ctrlKey || event.altKey) return false;
    if (event.key === 'Enter' || event.key === 'Escape') project.finishPen({ closed: false });
    else if (event.key === 'Backspace' || event.key === 'Delete') project.penBack();
    else return false;
    return true;
  },
};
