// v-more on something that scrolls (a list, a panel, a dialog's body): while there's more past an edge, that edge fades
// (global.css, [data-more]), as the status bar's strip of buttons does, so a list cut between two rows doesn't look whole
// where the system hides scrollbars. It's measured on a scroll, when the box or anything directly in it changes size (a
// section folded, a message come, a picture loaded), when something's put in it or taken out, and when its component
// updates (a :style binding gone empty takes the whole style attribute, --more-* with it). A 1 px slack keeps a phone's
// fractional scroll positions from counting as more.
const EDGES = ['top', 'bottom', 'left', 'right'];

export function moreEdges(el) {
  const { scrollTop: top, scrollLeft: left, scrollHeight, scrollWidth, clientHeight, clientWidth } = el;
  return {
    top: top > 1,
    bottom: top + clientHeight < scrollHeight - 1,
    left: left > 1,
    right: left + clientWidth < scrollWidth - 1,
  };
}

function measure(el) {
  const more = moreEdges(el);
  for (const edge of EDGES) el.style.setProperty(`--more-${edge}`, more[edge] ? 'var(--more-fade)' : '0px');
  el.toggleAttribute('data-more', EDGES.some((edge) => more[edge]));
}

export const vMore = {
  mounted(el) {
    let frame = 0;
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => measure(el));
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
