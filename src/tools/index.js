/**
 * Editing tools. A tool is a plain object:
 *   id, title, icon (SVG markup), views ('output' = ANSI, 'vector' = VECTOR), kind ('paint' | 'pick' | 'navigate'),
 *   keys       the letters that choose it, 'Shift+G' with Shift (useKeyboardShortcuts; shown on its button)
 *   altPicks?  holding Alt switches to the picker (Alt+Shift: picking the background)
 *   available? (project) => boolean: offered in the toolbar only when true (e.g. flip needs the ANSI art style)
 *   section?   toolbar group ('select', 'navigate', 'cell', 'vector', 'data': writes cell data, not the art); a divider separates groups
 *   autoScroll? a drag near the view's edge scrolls it (useEditorInteractions)
 *   preview?   { shape: 'circle' | 'square' | 'cell', size?: (workspace, view) => grid pixels (the ANSI view's eraser: cells),
 *                snap?: the outline keeps to the cells or pixels covered, soft?: (workspace, view) => a circle after all }
 *   cursor?    (ctx, pos) => CSS cursor | null: the pointer over the content, at grid pixel pos
 *   options?   toolbar settings: { key (workspace store field), label, title, min, max, step?, decimals?, unit?, type?: 'checkbox',
 *              and the marks a key steps it by (src/lib/commands.js), on the first such option it shows:
 *              size?: true (] and [), kind?: true (a segmented row, the tool's own key again), drawWith?: true (a
 *              dropdown, D and Shift+D), amount?: true (a slider the digits set: opacity, flow, strength, tolerance),
 *              hardness?: true (a slider Shift+[ and Shift+] step by 10, or a segmented row, hardest first, they set) }
 *   begin(ctx, pos, event) -> false when there's no stroke to continue; move(ctx, from, to); end(ctx).
 *              A paint tool's (not VECTOR's, nor Select's and the Wand's, which select what shows) is refused while the
 *              picked layer is hidden (refusesHidden), and with no cells layer to draw on (an artist's, in a room with
 *              only the base: refusedNoCells), each saying why; and while the font has no lower half (PAINT_OFF_TOOLS, project.paintOff). One on the base in a movie says, once, that the base is on
 *              every frame (sayBaseOnEveryFrame).
 *   cancel?(ctx)  end without applying (a second finger landed: a pinch); without it, end(ctx)
 *   keydown?(ctx, event) -> true when the tool took the key (useKeyboardShortcuts asks it first)
 *   nothingToLay?(ctx) -> the words (an i18n key) for why a press would put nothing down, a color it paints in being
 *              None (the foreground, for paint); begin is refused with them in a toast
 *   writesChars?(ctx) -> true when it writes characters, which keep a cell's color for a side that's None: with both
 *              None a toast says the characters keep the colors already there, and the press goes on
 * ctx = { project, workspace, view, unit (CSS px per grid pixel, { x, y }) }; positions are fractional grid pixels.
 */
import pencil from './pencil';
import brush from './brush';
import eraser from './eraser';
import bucket from './bucket';
import gradient from './gradient';
import { blur, dodge, burn } from './retouch';
import picker from './picker';
import hand from './hand';
import zoom from './zoom';
import flip from './flip';
import text from './text';
import select from './select';
import wand from './wand';
import shapes from './shapes';
import vselect from './vselect';
import vnode from './vnode';
import vshape from './vshape';
import pen from './pen';
import cellData from './cellData';
import { toast } from '@/composables/useToast';
import { showFontSetup } from '@/composables/useFontSetup';
import { refusedNoCells, sayBaseOnEveryFrame } from '@/store/project/shared.js';
import { keyLabel as keyName } from '@/lib/keymap';
import { keysOf } from '@/lib/keyChanges';
import { EDITOR_KEYS } from '@/lib/TextKeys';
import { groupOf } from './groups';
import { t } from '@/i18n/index.js';
import { usePluginStore } from '@/store/PluginStore';
import { useRoomStore } from '@/store/RoomStore';
import { brushFor, brushOffered } from '@/plugins/solvers.js';
import { makeBrushTool } from './pluginBrush.js';

// A group's tools (tools/groups.js) are listed in its order.
export const TOOLS = [vselect, vnode, pen, vshape, pencil, brush, eraser, bucket, gradient, blur, dodge, burn, shapes, picker, cellData, select, wand, hand, zoom, text, flip];

// True when the picked layer is hidden, so drawing on it (a paint tool, typing) is refused: a toast says so. VECTOR
// isn't: its handles are the editor, not the art, and its shapes can be edited while they're hidden.
export function refusesHidden({ project, workspace, view }) {
  if (view === 'vector' || !project.layerHidden(workspace.shownPick)) return false;
  toast(t('layers.hiddenToast'));
  return true;
}

// Characters written with both colors None keep the colors already there, which a toast says (typing too).
export function sayColorsKept({ workspace }, writesChars = true) {
  if (writesChars && workspace.editFgNone && workspace.editBgNone) toast(t('tools.colorsKept'));
}

// The paint tools that turn off while the drawing's font has no lower half block (project.paintOff); plugin brushes,
// which paint too, turn off with them.
export const PAINT_OFF_TOOLS = ['pencil', 'brush', 'bucket', 'shapes', 'gradient', 'blur', 'dodge', 'burn'];

// A paint tool's begin, wrapped to refuse where drawing is refused (a hidden layer, no cells layer, a font with no lower
// half) and to say once that the base in a movie is on every frame. Applied to every built-in paint tool and to each
// plugin tool. Not the Cell data tool's (section 'data'): its records aren't the art, and need no layer, font or color.
function guardBegin(tool) {
  if (tool.kind !== 'paint' || tool.views.includes('vector') || tool.section === 'select' || tool.section === 'data') return;
  const begin = tool.begin;
  tool.begin = (ctx, ...rest) => {
    if ((PAINT_OFF_TOOLS.includes(tool.id) || tool.section === 'plugin') && ctx.project.paintOff) {
      showFontSetup(); // the toast that stays, with its button
      return false;
    }
    if (refusesHidden(ctx) || refusedNoCells(ctx.project)) return false;
    const nothing = tool.nothingToLay?.(ctx);
    if (nothing) {
      toast(t(nothing));
      return false;
    }
    sayColorsKept(ctx, tool.writesChars?.(ctx));
    sayBaseOnEveryFrame(ctx.project);
    return begin.call(tool, ctx, ...rest);
  };
}
TOOLS.forEach(guardBegin);

const BY_ID = new Map(TOOLS.map(tool => [tool.id, tool]));
const NONE = { id: 'none', kind: 'none', views: [] };

// The plugin brushes on offer as tools: those of the plugins that are on, in the order in Settings > Plugins and then each
// plugin's own, none in a room or with plugins off. The tool objects are kept until something they're made from changes
// (the scripts' parts, the room, the plugins' order or on/off); the reads of that state below are what make a computed
// calling this run again.
let built = { stamp: null, plugins: null, tools: [] }; // and the plugin store they're of: a new Pinia (a test's) starts its stamp over
export function pluginTools() {
  const plugins = usePluginStore(), inRoom = useRoomStore().inRoom, off = plugins.off;
  const stamp = [plugins.solverStamp, inRoom, off, ...plugins.plugins.map(({ id, enabled }) => `${id}:${enabled}`)].join('|');
  if (stamp === built.stamp && plugins === built.plugins) return built.tools;
  const tools = [], taken = new Set([...EDITOR_KEYS, ...TOOLS.flatMap((tool) => tool.keys ?? [])]); // the editor's own keys come first
  for (const { id, manifest } of plugins.plugins) {
    const mine = Object.entries(plugins.brushes).filter(([ref, brush]) => brush.pluginId === id && brushOffered(ref, plugins, inRoom)).sort(([, a], [, b]) => a.index - b.index);
    for (const [ref] of mine) {
      const found = brushFor(ref);
      const key = found.def.key && !taken.has(found.def.key) ? found.def.key : null;
      if (key) taken.add(key);
      const tool = makeBrushTool({ ref, pluginId: id, pluginName: manifest.name, hash: found.hash, def: found.def, key });
      guardBegin(tool);
      tools.push(tool);
    }
  }
  built = { stamp, plugins, tools };
  return tools;
}

export function getTool(id) {
  return BY_ID.get(id) ?? pluginTools().find((tool) => tool.id === id) ?? NONE;
}

// An option's value and its change: an option with get or set (a plugin brush's or shape's, the Shape tool's kind) uses
// them, any other the workspace's field.
export const optionValue = (workspace, option) => (option.get ? option.get(workspace) : workspace[option.key]);
export function setOptionValue(workspace, option, value) {
  if (option.set) option.set(workspace, value);
  else workspace[option.key] = value;
}

// The tools offered in a view ('output' or 'vector'), as the toolbar shows them: every one, whichever layer is picked.
export function offeredTools(view, project) {
  return [...TOOLS, ...(view === 'output' ? pluginTools() : [])].filter(tool => tool.views.includes(view) && (!tool.available || tool.available(project)));
}

// The toolbar's slots in a view, in order: each offered tool on its own, or a group's offered tools together
// (tools/groups.js) where the first of them is (TOOLS lists a group's tools in its order). { id: the tool's or the
// group's, tools }.
export function toolSlots(view, project) {
  const slots = [], grouped = new Map();
  for (const tool of offeredTools(view, project)) {
    const id = groupOf(tool.id)?.id ?? tool.id;
    if (!grouped.has(id)) slots.push(grouped.set(id, { id, tools: [] }).get(id));
    grouped.get(id).tools.push(tool);
  }
  return slots;
}

// The tool a slot shows: the active one when it's there, else the one last chosen in it, else its first.
export function slotFace(slot, workspace) {
  const ids = slot.tools.map((tool) => tool.id), held = [workspace.activeTool, workspace.slotFaces[slot.id]].find((id) => ids.includes(id));
  return held ? getTool(held) : slot.tools[0];
}

// A key as its tool's button shows it: 'G', or '⇧G' (Shift+G elsewhere) for 'Shift+G'.
export const keyLabel = (key) => keyName(key);

// A tool's keys: the person's (Settings), else its own; its row in the command table is tool.<id> (commands.js).
export const toolKeys = (tool) => keysOf({ id: `tool.${tool.id}`, keys: tool.keys ?? [] });

// A tool's name with its keys, for its button's tooltip: 'Pencil (1px) · P'.
export const toolTitle = (tool) => {
  const title = tool.tip ?? tool.title; // a tool's longer tooltip, where it has one
  const keys = toolKeys(tool).map(keyLabel);
  if (!keys.length) return title;
  return t('tools.titleWithKeys', { title, keys: keys.reduce((acc, key) => t('tools.keysOr', { a: acc, b: key })) });
};
