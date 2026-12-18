import { useEventListener, useMediaQuery } from '@vueuse/core';
import { desktopQuery } from '@/social/config';
import { drawerPull } from '@/lib/drawerPull';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { sidePanelPull, toggleSidePanel } from '@/components/SidePanel.vue';

// A phone's two drawers, the settings from the left and the side panel from the right, follow a finger in and out
// (drawerPull: let go, they carry on at its speed and settle open or shut).
// - In: with neither open, a finger put down within EDGE px of the art's (or the start screen's) left or right edge,
//   once it has gone SLOP px in, more across than down, pulls that side's drawer out under it. Those EDGE px are the
//   swipe areas: a finger can't start a stroke or place the text cursor in them (about a column of a phone's 80), so
//   they're as narrow as a swipe from the screen's bezel lands. A second finger before the pull makes it a pinch.
// - Out, from beside it: with one open, a finger on the strip of art left showing (the settings' card, the side
//   panel's scrim) pushes it back. A tap there, or a press that went another way, only shuts it.
// - Out, from inside it: within INNER px of its inner edge (the one by the art), a finger that goes SLOP px toward the
//   art, more across than down, pushes it back. Only then is the press taken: a tap, a scroll, a long press to select
//   text are the drawer's, and with text already selected no press there is watched.
// A press on the art or a strip is taken from its first event, in the capture phase, before the art's own handlers,
// and so are its moves and lift (a finger's touches and pointer events both): no tool starts a stroke, so a finger's
// stroke can't start at the art's edges. A pen's or a mouse's press on the art with the settings open only shuts them,
// as before. A wide screen has none of this.
const EDGE = 10, INNER = 24, SLOP = 8;   // INNER: from the settings' card (SETTINGS_SHIFT) or the side panel's left edge
const SPEED_MS = 100;   // the finger's speed as it lifts: over its last SPEED_MS of moves

// The settings: the art goes as far aside as they're open (SETTINGS_SHIFT, the CSS's 260px in EditWorkspace), shrinking
// and tilting as it goes, as far as they're pulled.
export const SETTINGS_SHIFT = 260;
export const settingsPull = drawerPull(() => SETTINGS_SHIFT, (open) => {
  const workspace = useWorkspaceStore();
  if (open !== workspace.settingsOpen) workspace.toggleSettings();
});

const PRESS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'touchcancel'];

// area: the DropZone (the art, or the start screen).
export function useDrawerSwipes(workspace, area) {
  const wide = useMediaQuery(desktopQuery);
  // The press: taken (all of it swallowed) or watched (till it pulls), and for a finger, the drawer it pulls: s, +1 where
  // a move right pulls it further out (the settings) and -1 where left does; from, how far out it was; dir, the way the
  // finger goes to pull (s going in, -s going out); where it started, its moves ({ x, t }), and what a tap does.
  let press = null;
  const inArea = (target) => area.value?.$el?.contains(target);
  const noSelection = () => getSelection()?.isCollapsed !== false;

  function swipe(drawer, s, opening, take, { x, y }, tap) {
    return { drawer, s, from: opening ? 0 : drawer.size(), dir: opening ? s : -s, x, y, take, tap, pulling: false, moves: [] };
  }
  function start(target, finger) {
    const { clientX: x } = finger;
    if (workspace.settingsOpen) {
      if (inArea(target)) return swipe(settingsPull, 1, false, true, finger, () => workspace.toggleSettings());
      if (x >= SETTINGS_SHIFT - INNER && target.closest('aside.control-panel') && noSelection()) return swipe(settingsPull, 1, false, false, finger);
    } else if (workspace.sidePanelOpen) {
      if (target.closest('div.side-panel-scrim')) return swipe(sidePanelPull, -1, false, true, finger, () => toggleSidePanel(workspace, false));
      const panel = target.closest('div.side-panel.overlay');
      if (panel && x <= panel.getBoundingClientRect().left + INNER && noSelection()) return swipe(sidePanelPull, -1, false, false, finger);
    } else if (inArea(target)) {
      const box = area.value.$el.getBoundingClientRect();
      if (!workspace.sidePanelPinned && box.right - x <= EDGE) return swipe(sidePanelPull, -1, true, true, finger);   // pinned, it's out already
      if (x - box.left <= EDGE) return swipe(settingsPull, 1, true, true, finger);
    }
    return null;
  }

  useEventListener(document, PRESS, (e) => {
    if (e.type === 'pointerdown' && e.pointerType !== 'touch') press = null; // a pen's or a mouse's lifted off the art
    if (!press && (e.type === 'pointerdown' || e.type === 'touchstart')) {
      if (wide.value) return;
      const finger = e.type === 'pointerdown' ? e.pointerType === 'touch' && e : e.touches.length === 1 && e.touches[0].touchType !== 'stylus' && e.touches[0];
      if (finger) press = start(e.target, finger);
      else if (e.type === 'pointerdown' && workspace.settingsOpen && inArea(e.target)) {
        press = { take: true };
        workspace.toggleSettings();
      }
      if (!press) return;
    }
    if (!press) return;
    // A second finger on a swipe in that hasn't pulled yet makes it a pinch: the rest is the art's, which zooms.
    if (e.type === 'touchstart' && e.touches.length > 1 && press.take && press.from === 0 && !press.pulling) return (press = null);
    if (press.moves && e.type === 'touchmove') {
      const { clientX: x, clientY: y } = e.touches[0], along = press.dir * (x - press.x), down = Math.abs(y - press.y);
      if (!press.pulling && Math.max(Math.abs(along), down) > SLOP) {
        if (along > down) press.pulling = true;
        else if (press.take) press.moves = null; // not a swipe: the rest of the press is swallowed
        else return (press = null); // the drawer's own: a scroll, say
      }
      if (press.pulling) {
        press.drawer.pull(press.from + press.s * (x - press.x));
        press.moves.push({ x, t: e.timeStamp });
      }
    }
    if (press.take || press.pulling) {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault(); // no mouse events after it, nor a click
    }
    // A finger's press ends with its last touch (its pointerup comes first); a pen's or a mouse's with the pointer's.
    if (e.type.startsWith('touch') ? (e.type === 'touchend' || e.type === 'touchcancel') && !e.touches.length : (e.type === 'pointerup' || e.type === 'pointercancel') && e.pointerType !== 'touch') {
      if (press.pulling) {
        const moves = press.moves.filter((m) => m.t >= e.timeStamp - SPEED_MS), first = moves[0], last = moves.at(-1);
        press.drawer.release(press.s * (moves.length > 1 ? (last.x - first.x) / (last.t - first.t || 1) : 0));
      } else press.tap?.();
      press = null;
    }
  }, { capture: true, passive: false });
}
