// The zoom ranges: the ANSI view (VECTOR's too) 25% to 800% of its cell size; a room's art, as a watcher sees it, 25%
// to 100%.
export const ANSI_ZOOM_MIN = 0.25;
export const ANSI_ZOOM_MAX = 1;
export const VIEW_ZOOM_MAX = 8;

export const clampAnsiZoom = (z) => Math.max(ANSI_ZOOM_MIN, Math.min(ANSI_ZOOM_MAX, z));
export const clampViewZoom = (z) => Math.max(ANSI_ZOOM_MIN, Math.min(VIEW_ZOOM_MAX, z));

// The Zoom tool's drag, dx px from where it began, by ratios across the view's range (25% to 800%, 32 times): 300 px
// halves or doubles it, the whole range in 1500 px.
export const dragViewZoom = (from, dx) => clampViewZoom(from * (VIEW_ZOOM_MAX / ANSI_ZOOM_MIN) ** (dx / 1500));
// The Zoom tool's click: the next power of two up (out: down) inside the range, from a zoom between steps too (130%
// goes to 200%, or out to 100%). A zoom a hair off a step, from a drag's or a wheel's rounding, counts as on it.
export const stepZoom = (from, out, clamp) => {
  const n = Math.log2(from);
  return clamp(2 ** (out ? Math.ceil(n - 1e-6) - 1 : Math.floor(n + 1e-6) + 1));
};
