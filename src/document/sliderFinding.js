// "No visible change · Why?": after a slider moves, what the cells show says whether it did anything, and if not,
// the one reason that's measured. A finding never guesses: null (nothing to say) unless the cells were compared.

// The setting each slider's effect waits on (the owner extends it as the articles are walked).
export const SLIDER_NEEDS = {
  edgeThickness: { on: 'edges', isOn: (s) => s.edges > 0 },
  edgeColor: { on: 'edges', isOn: (s) => s.edges > 0 },
  colorize: { on: 'colorizeStrength', isOn: (s) => s.colorizeStrength > 0 },
  thresholdDark: { on: 'threshold', isOn: (s) => s.threshold > 0 },
  thresholdLight: { on: 'threshold', isOn: (s) => s.threshold > 0 },
  ditherStyle: { on: 'dither', isOn: (s) => s.dither > 0 },
};

// Cells are flat records (char, colors, ...), so a shallow compare of their fields.
const same = (a, b) => {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
};

const differing = (before, after) => {
  const out = [];
  const n = Math.max(before.length, after.length);
  for (let i = 0; i < n; i++) if (!same(before[i], after[i])) out.push(i);
  return out;
};

export function sliderFinding({ key, settings, shownBefore, shownAfter, baseBefore, baseAfter, coveredBy, baseHidden, pinnedAt }) {
  if (differing(shownBefore, shownAfter).length) return null;
  const need = SLIDER_NEEDS[key];
  if (need && !need.isOn(settings)) return { kind: 'waits', key, on: need.on };
  const cells = differing(baseBefore, baseAfter);
  if (!cells.length) return { kind: 'absorbed', key };
  const count = cells.length;
  if (baseHidden) return { kind: 'hidden', key, count };
  const layers = new Map();
  for (const i of cells) {
    const layer = coveredBy(i);
    if (!layer) {
      if (!pinnedAt(i)) return null; // a base change nothing explains: no finding
      continue;
    }
    layers.set(layer, (layers.get(layer) ?? 0) + 1);
  }
  const covered = [...layers.values()].reduce((a, b) => a + b, 0);
  if (covered * 2 <= count) return { kind: 'pinned', key, count };
  const [layer] = [...layers].sort((a, b) => b[1] - a[1])[0];
  return { kind: 'covered', key, layer, count, cells };
}
