// A kind of cell data for the tests: a mark with a weight and a note, drawn as a bar on its cell's left half with the
// weight written over it, and saved as the records' JSON; and a format that writes the whole file, json, as JSON of
// what file is handed (the size asked, the grid's, the records, each layer's, the first cell, each line's characters
// and info.layout). Its layout grows each base or cells layer with a mark noted grow at that mark, to the larger of
// the drawn size and the size asked: the mark's column and line repeated, what's before them kept, what's after
// moved on. A layer set to Scale Double with a picture (its box) is scaled to a box twice its size from the same corner,
// the grid grown to hold it. A layer with neither stays as drawn, and with none anywhere it answers null. And two layer
// settings: Side, which every layer but a vector one takes (a layer set to Right takes no marks), and Scale, which every
// layer takes, a vector layer's shapes scaled too, with a Gap (a number, off at 0) and a Spot (a position) shown while
// it's Double (level 8), which nothing reads.
export default {
  layerSettings: [
    {
      id: 'side',
      name: 'Side',
      fields: [{ id: 'side', kind: 'choice', name: 'Side', choices: ['Left', 'Right'], default: 0 }],
      accepts: (layer) => (layer.kind === 'vector' ? 'No side on a vector layer' : true),
    },
    {
      id: 'scale',
      name: 'Scale',
      fields: [
        { id: 'scale', kind: 'choice', name: 'Scale', choices: ['None', 'Double'], default: 0 },
        { id: 'gap', kind: 'number', name: 'Gap', min: 1, max: 9, step: 1, default: 0, off: 0, when: { scale: 1 } },
        { id: 'spot', kind: 'position', name: 'Spot', default: '50% 50%', when: { scale: 1 } },
      ],
    },
  ],
  cellData: [
    {
      id: 'mark',
      name: 'Mark',
      fields: [
        { id: 'weight', kind: 'slider', name: 'Weight', min: 1, max: 9, step: 1, default: 5 },
        { id: 'note', kind: 'text', name: 'Note', default: '', most: 40 },
      ],
      accepts: (layer) => (layer.settings.side.side === 1 ? 'No marks on a right side' : true),
      draw(ctx, values, box) {
        ctx.fillStyle = 'rgba(255, 0, 255, 0.6)';
        ctx.fillRect(box.x, box.y, box.width / 2, box.height);
        ctx.fillStyle = '#fff';
        ctx.font = `${Math.max(6, box.height * 0.6)}px monospace`;
        ctx.fillText(String(values.weight), box.x + 1, box.y + box.height * 0.8);
      },
    },
  ],
  formats: [
    {
      id: 'json',
      name: 'JSON',
      extensions: ['json'],
      write: {
        colors: 'any',
        layout(drawing, { size }) {
          const doubled = drawing.layers.filter(({ settings, box }) => settings.scale.scale === 1 && box);
          const cols = Math.max(drawing.cols, size.cols, ...doubled.map(({ box }) => box.col + 2 * box.cols));
          const rows = Math.max(drawing.rows, size.rows, ...doubled.map(({ box }) => Math.ceil(box.row + 2 * box.rows)));
          const grown = (to, at, extra) => (to <= at ? to : Math.max(at, to - extra));
          const layers = {};
          for (const { id, box } of doubled) layers[id] = { scale: { col: box.col, row: box.row, cols: 2 * box.cols, rows: 2 * box.rows } };
          for (const { id, kind, data } of drawing.layers) {
            const at = Object.keys(data.mark ?? {}).find((key) => data.mark[key].note === 'grow');
            if (!at || layers[id] || (kind !== 'base' && kind !== 'cells')) continue;
            const [col, row] = at.split(',').map(Number);
            layers[id] = Array.from({ length: cols * rows }, (_, i) =>
              grown(Math.floor(i / cols), row, rows - drawing.rows) * drawing.cols + grown(i % cols, col, cols - drawing.cols));
          }
          return Object.keys(layers).length ? { cols, rows, layers } : null;
        },
        file: (drawing, info) => new TextEncoder().encode(JSON.stringify({
          size: info.size, cols: drawing.cols, rows: drawing.rows, data: drawing.data, layers: drawing.layers, first: drawing.cells[0][0],
          text: drawing.cells.map((line) => line.map(({ char }) => char).join('')),
          layout: info.layout && { ...info.layout, layers: Object.fromEntries(Object.entries(info.layout.layers).map(([id, map]) => [id, map.scale ? map : [...map]])) },
        })),
      },
    },
  ],
  save(drawing) {
    return JSON.stringify(drawing.data);
  },
};
