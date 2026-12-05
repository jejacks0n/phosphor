// v-more on something that scrolls (a list, a panel, a dialog's body): while there's more past an edge, that edge fades
// (global.css, [data-more]), as the status bar's strip of buttons does, so a list cut between two rows doesn't look whole
// where the system hides scrollbars. The fade grows with what's past the edge, to FADE px, so it comes in as you scroll
// rather than all at once. Modifiers keep it to some edges (v-more.bottom). It's measured on a scroll, when the box or
// anything directly in it changes size (a section folded, a message come, a picture loaded), when something's put in it
// or taken out, and when its component updates (a :style binding gone empty takes the whole style attribute, --more-*
// with it). A 1 px slack keeps a phone's fractional scroll positions from counting as more.
const EDGES = ['top', 'bottom', 'left', 'right'];
const FADE = 24;

// How far there's more past each edge, in px.
function moreEdges(el) {
  const { scrollTop: top, scrollLeft: left, scrollHeight, scrollWidth, clientHeight, clientWidth } = el;
  return { top, bottom: scrollHeight - clientHeight - top, left, right: scrollWidth - clientWidth - left };
}

function measure(el, edges) {
  const more = moreEdges(el);
  let any = false;
  for (const edge of EDGES) {
    const fade = edges[edge] && more[edge] > 1 ? Math.min(FADE, more[edge]) : 0;
    el.style.setProperty(`--more-${edge}`, `${fade}px`);
    any ||= fade > 0;
  }
  el.toggleAttribute('data-more', any);
}

export const vMore = {
  mounted(el, { modifiers }) {
    const edges = Object.fromEntries(EDGES.map((edge) => [edge, !Object.keys(modifiers).length || !!modifiers[edge]]));
    let frame = 0;
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => measure(el, edges));
    };
    const sizes = new ResizeObserver(soon);
    const watchChildren = () => {
      sizes.disconnect();
      sizes.observe(el);
      for (const child of el.children) sizes.observe(child);
      soon();
    };
    const children = new MutationObserver(watchChildren);
    children.observe(el, { childList: true });
    el.addEventListener('scroll', soon, { passive: true });
    watchChildren();
    el._soon = soon;
    el._more = () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      children.disconnect();
      el.removeEventListener('scroll', soon);
    };
  },
  updated(el) {
    el._soon?.();
  },
  unmounted(el) {
    el._more?.();
  },
};
