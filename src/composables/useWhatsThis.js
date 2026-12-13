import { onScopeDispose, ref, watch } from 'vue';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { desktopQuery } from '@/social/config';
import { loadIndex } from '@/help/load.js';
import { toggleSidePanel } from '@/components/SidePanel.vue';

// What's this? (workspace.whatsThis): while it's on, a pointer on a control opens HELP on its article instead of working
// it. The nearest of data-help / data-help-opens decides: an opener (the ☰, a fold, a menu's trigger) opens as usual and
// the mode stays; a control whose data-help names an article in the index opens it and ends the mode; anything else
// (a control with no article yet, the art) does nothing, and the bar says so. The bar and HELP itself work as usual.
// The whole gesture is the mode's once its pointerdown is: its mousedown, up and click too, even after the mode ends at
// its pointerup, so a control acting on any of them never sees it (a tap on Flatten never flattens). A finger's
// touchstart is kept from the browser only on a field (a slider would move, a menu open), so a finger can still scroll
// the settings to the control it wants. The listeners are on window in the capture phase, added when this is called
// (App's setup), before any a component adds as it mounts (the text tool's), so they hear everything first.
const GESTURE = ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend', 'click', 'dblclick', 'contextmenu'];

export function useWhatsThis() {
  const workspace = useWorkspaceStore();
  const hover = ref(null);   // the article under a mouse: its index entry and the control's box
  const none = ref(false);   // the last pick had no article (or 'failed': the index couldn't be read)
  let index = Promise.resolve(null), known = null, owned = null;

  watch(() => workspace.whatsThis, (on) => {
    document.documentElement.classList.toggle('whats-this', on);
    hover.value = null;
    none.value = false;
    if (!on) return;
    index = loadIndex().then((read) => (known = read)).catch(() => null);
    if (!matchMedia(desktopQuery).matches && workspace.sidePanelOpen) toggleSidePanel(workspace, false);   // the app shows
  });

  // What the mode does with a pointer on target: nothing (null), or takes it ({ help: the control's id or '' }).
  function claim(target) {
    if (!workspace.whatsThis || !(target instanceof Element) || target.closest('.whats-this-bar, aside.help')) return null;
    const marked = target.closest('[data-help], [data-help-opens]');
    if (marked && !marked.hasAttribute('data-help')) return null;
    return { help: marked?.dataset.help ?? '', field: !!target.closest('input, select, textarea') };
  }
  async function pick({ help }) {
    none.value = false;
    const read = await index;
    if (!workspace.whatsThis) return;
    if (!read) return void (none.value = 'failed');
    if (!help || !read.articles[help]) return void (none.value = true);
    workspace.whatsThis = false;
    workspace.openHelp(help);
  }

  function onGesture(event) {
    // A click with no finished press (a key's, assistive tech's, a script's) is one of its own; a press that never
    // finished (a finger on a field) doesn't keep it.
    if (event.type === 'pointerdown') owned = claim(event.target);
    else if (event.type === 'click' && (!owned?.up || !event.detail) && (owned = claim(event.target))) pick(owned);
    else if (event.type === 'dblclick') owned = claim(event.target);
    if (!owned) return;
    if (event.type === 'pointerup') owned.up = true;
    event.stopImmediatePropagation();
    if (event.type !== 'touchstart' || owned.field) event.preventDefault();
    if (event.type === 'pointerup') pick(owned);
    if (['click', 'dblclick', 'touchend', 'contextmenu'].includes(event.type)) owned = null;   // the last of a gesture
  }
  // Escape ends it; the press it lands in is still the mode's.
  function onKey(event) {
    if (!workspace.whatsThis || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    workspace.whatsThis = false;
  }
  function onMove(event) {
    if (!workspace.whatsThis || event.pointerType !== 'mouse') return;
    const el = claim(event.target) && event.target.closest('[data-help]');
    const entry = el && known?.articles[el.dataset.help];
    hover.value = entry ? { ...entry, box: el.getBoundingClientRect() } : null;
    if (entry) none.value = false;
  }

  const options = { capture: true, passive: false };
  for (const type of GESTURE) window.addEventListener(type, onGesture, options);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('pointermove', onMove, true);
  onScopeDispose(() => {
    for (const type of GESTURE) window.removeEventListener(type, onGesture, options);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('pointermove', onMove, true);
    document.documentElement.classList.remove('whats-this');
  });
  return { hover, none };
}
