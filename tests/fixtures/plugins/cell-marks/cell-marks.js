// A kind of cell data for the tests: a mark with a weight and a note, drawn as a bar on its cell's left half with the
// weight written over it, and saved as the records' JSON; and a format that writes the whole file, json, as JSON of
// what file is handed (the size asked, the grid's, the records, each layer's and the first cell).
export default {
  cellData: [
    {
      id: 'mark',
      name: 'Mark',
      fields: [
        { id: 'weight', kind: 'slider', name: 'Weight', min: 1, max: 9, step: 1, default: 5 },
        { id: 'note', kind: 'text', name: 'Note', default: '', most: 40 },
      ],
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
        file: (drawing, info) => new TextEncoder().encode(JSON.stringify({ size: info.size, cols: drawing.cols, rows: drawing.rows, data: drawing.data, layers: drawing.layers, first: drawing.cells[0][0] })),
      },
    },
  ],
  save(drawing) {
    return JSON.stringify(drawing.data);
  },
};
