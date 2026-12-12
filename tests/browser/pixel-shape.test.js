// The Preview in the drawing's cell shape: a grid pixel is a column wide and pixelAspect columns tall (half as tall in
// an 8×8 font), so the picture agrees with the ANSI view.
import { test, expect } from 'vitest';
import { mountPreview } from '../support/preview.js';
import { cp437Font, font8 } from '../support/blockFonts.js';

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const picture = (host) => host.querySelector('section.preview canvas');

test('with an 8×16 font the Preview of a square grid is as tall as it is wide, as with none', async () => {
  for (const font of [null, cp437Font]) {
    const { project, host, done } = await mountPreview(null, { cols: 20, rows: 20, font });
    expect(project.pixelAspect).toBe(1);
    expect(picture(host).offsetHeight).toBe(picture(host).offsetWidth);
    done();
  }
});

test('in an 8×8 font a grid pixel is half as tall as wide in the Preview, and seen() reads each pixel', async () => {
  const { project, host, seen, done } = await mountPreview(null, { cols: 20, rows: 20, font: font8 });
  expect(picture(host).offsetHeight).toBe(picture(host).offsetWidth / 2);
  for (const [x, y] of [[0, 0], [19, 0], [0, 19], [19, 19]]) expect(seen(x, y)).toEqual(rgb(project.rawColorAt(x, y)));
  done();
});
