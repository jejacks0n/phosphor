// A kind of cell data for the tests: a mark with a weight and a note, drawn as a bar on its cell's left half with the
// weight written over it, and saved as the records' JSON.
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
  save(drawing) {
    return JSON.stringify(drawing.data);
  },
};
