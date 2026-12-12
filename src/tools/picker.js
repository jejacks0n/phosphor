// Picking is handled by the pointer interactions (kind: 'pick' -> the viewport's onColorPick).
import { t } from '@/i18n/index.js';

export default {
  id: 'picker',
  get title() { return t('tools.picker.title'); },
  keys: ['I'],
  icon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"><path d="M405.6 93.2L304 194.8L294.6 185.4C282.1 172.9 261.8 172.9 249.3 185.4C236.8 197.9 236.8 218.2 249.3 230.7L409.3 390.7C421.8 403.2 442.1 403.2 454.6 390.7C467.1 378.2 467.1 357.9 454.6 345.4L445.2 336L546.8 234.4C585.8 195.4 585.8 132.2 546.8 93.3C507.8 54.4 444.6 54.3 405.7 93.3zM119.4 387.3C104.4 402.3 96 422.7 96 443.9L96 486.3L69.4 526.2C60.9 538.9 62.6 555.8 73.4 566.6C84.2 577.4 101.1 579.1 113.8 570.6L153.7 544L196.1 544C217.3 544 237.7 535.6 252.7 520.6L362.1 411.2L316.8 365.9L207.4 475.3C204.4 478.3 200.3 480 196.1 480L160 480L160 443.9C160 439.7 161.7 435.6 164.7 432.6L274.1 323.2L228.8 277.9L119.4 387.3z"/></svg>`,
  views: ['input', 'output', 'vector'],
  kind: 'pick',
  sections: { vector: 'vector' }, // on VECTOR, with the vector tools: no divider before it
  end({ project, workspace, view }) {
    workspace.endPick(); // the old and new colors into the recent colors
    if (view === 'vector' && project._stroke) project.commitEdit(); // the shapes' new color, one step
  },
  options: [
    {
      // ANSI: what a click reads, the cell's two colors, or as PIXEL does the one color of the half-cell pixel under the pointer.
      key: 'pickFrom', get label() { return t('tools.picker.from'); }, type: 'toggles', single: true, views: ['output'],
      options: [
        { key: 'cell', get label() { return t('tools.picker.cell'); } },
        { key: 'pixel', get label() { return t('tools.picker.pixel'); } },
      ],
    },
    {
      key: 'pickLayers', get label() { return t('tools.picker.pick'); }, type: 'toggles', views: ['output'], when: (ws) => !ws.pickFrom.pixel,
      options: [
        { key: 'fg', get label() { return t('tools.matchToggles.fg'); }, get title() { return t('tools.picker.pickFgTitle'); } },
        { key: 'bg', get label() { return t('tools.matchToggles.bg'); }, get title() { return t('tools.picker.pickBgTitle'); } },
      ],
    },
    {
      // The pixel view, and ANSI's picking from the pixel: whether a click picks the foreground or the background color (Shift the other).
      key: 'pixelPickSlot', get label() { return t('tools.picker.pick'); }, type: 'toggles', single: true, shiftFlips: true, views: ['input', 'output'],
      when: (ws) => ws.editorTab === 'input' || ws.pickFrom.pixel,
      options: [
        { key: 'fg', get label() { return t('tools.matchToggles.fg'); } },
        { key: 'bg', get label() { return t('tools.matchToggles.bg'); } },
      ],
    },
    {
      // VECTOR: whether a click sets the Fill or the Stroke (Shift the other), so a phone can set either.
      key: 'vectorPickSlot', get label() { return t('tools.picker.pick'); }, type: 'toggles', single: true, shiftFlips: true, views: ['vector'],
      options: [
        { key: 'fill', get label() { return t('vector.fill'); } },
        { key: 'stroke', get label() { return t('vector.stroke'); } },
      ],
    },
  ],
};
