import { t } from '@/i18n/index.js';

// Grid, on the ANSI view's Hard Eraser and Magic Wand: Cell works in whole cells, as the ANSI view does; Pixel in grid
// pixels (half a cell tall), as the Pixel view does. Its value is kept in the workspace under key, one lit.
export const gridOption = (key, when) => ({
  key, get label() { return t('tools.grid.label'); }, type: 'toggles', single: true, when,
  options: [
    { key: 'cell', get label() { return t('tools.grid.cell'); }, get title() { return t('tools.grid.cellTitle'); } },
    { key: 'pixel', get label() { return t('tools.grid.pixel'); }, get title() { return t('tools.grid.pixelTitle'); } },
  ],
});
