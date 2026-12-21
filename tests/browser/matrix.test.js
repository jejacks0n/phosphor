// The review matrix as pictures (tests/matrix/README.md): for each foundation, its setup (tests/fixtures/matrix/
// setup-{foundation}.pho, built by tests/matrix/build-setup.mjs: Layer 1 with paint, a poem, Half-block, Half-column
// detail and Write block glyphs circles; Vector 1 with By shape of its own) taken through each scenario, and the ANSI
// view's picture after every step compared with tests/fixtures/reference/matrix/{foundation}/{step}.png. A reference is
// a claim that the picture is right: npm run test:update writes them, and each one changed is looked at before it's
// committed. A failure writes the picture made and a diff under .vitest/attachments/references/, and names the cells
// that differ.
import { describe, test, expect, afterEach } from 'vitest';
import { createTestApp, settle, cellsKey } from '../support/app.js';
import { onSolver } from '../support/pluginSolvers.js';
import { matchImage } from '../support/references.js';
import { cellsPng } from '@/lib/PngFile.js';
import { shapeBounds, makeShape } from '@/document/shapes.js';
import { bitmapOf, setDisplayFont } from '@/lib/displayFonts.js';
import { useBitmapCoverage, setGlyphRasterizer, rasterizeCoverage } from '@/lib/GlyphCoverage.js';
import { blur } from '@/tools/retouch';
import { readScript } from '@/plugins/script';
import { usePluginStore } from '@/store/PluginStore';
import outlines from '../../plugins/outlines/outlines.js';

afterEach(async () => { // the harness's font again (createTestApp's)
  await setDisplayFont('jetbrains');
  setGlyphRasterizer(rasterizeCoverage);
});

// The foundations with a setup built: a slug of tests/matrix/build-setup.mjs's (from, style, mode, palette, adjustment).
const FOUNDATIONS = ['image-ansi-best-vga-none'];

async function opened(foundation) {
  const app = await createTestApp();
  const bytes = await (await fetch(`/tests/fixtures/matrix/setup-${foundation}.pho`)).arrayBuffer();
  await app.project.loadProject(new File([bytes], `setup-${foundation}.pho`));
  await inBitmapFont(app);
  const layer = (kind) => app.project.layers.find((l) => l.kind === kind && l.id !== 'base').id;
  return { ...app, L1: layer('cells'), V: layer('vector') };
}

async function inBitmapFont(app) {
  await settle(app.project);
  // Drawn in a bitmap font, whose glyphs are its bits on every machine: a font of outlines is drawn by the system's own
  // rasterizer, which edges a glyph otherwise on macOS than on Linux, so a reference made on one would fail on the other.
  const font = new Uint8Array(await (await fetch('/fonts/library/moebius/ibm/CP437.F16')).arrayBuffer());
  await app.project.setDrawingFont({ name: 'CP437', height: 16, bytes: font });
  const spec = app.workspace.displayFontSpec; // drawn and measured in it, as App.vue has a drawing's font
  await setDisplayFont(spec);
  useBitmapCoverage(bitmapOf(spec));
  app.project.render();
  await settle(app.project);
}

// The ANSI view's cells as Export › PNG draws them, against matrix/{foundation}/{step}.png. A picture that differs fails
// the test and the test carries on, so one run names every picture a change moved, each with the picture made beside
// it (tests/matrix/README.md, Showing a change).
async function picture(project, foundation, step) { // foundation: the folder, a foundation's slug or a case's
  await settle(project);
  const lines = project.cells.length / project.cols;
  const png = await cellsPng(project.cols, lines, project.cells);
  await expect.soft(matchImage(`matrix/${foundation}/${step}.png`, png, { cols: project.cols, lines })).resolves.toBeUndefined();
}

// Each cell as it looks: one color where its two are the same, whatever the glyph (a █ and a ▒ of one color look alike).
const shown = (project) => project.cells.map(({ char, fg, bg }) => {
  const f = fg.hex.toLowerCase(), b = bg.hex.toLowerCase();
  return f === b ? f : `${char}${f}${b}`;
});

// The cells of the top row's circles (the third, Half-column detail's, among them), as they show.
const circles = (project) => {
  const out = [];
  for (let row = 21; row < 30; row++) for (let col = 48; col < 72; col++) out.push(cellsKey(project)[row * project.cols + col]);
  return out;
};

describe.each(FOUNDATIONS)('%s', (foundation) => {
  describe('merges in ANSI', () => {
    test('opened, and Vector 1 moved under Layer 1: nothing changes but where Layer 1\'s paint is now over a shape', async () => {
      const { project, L1, V } = await opened(foundation);
      await picture(project, foundation, 'opened');
      const before = shown(project);
      project.moveLayer(V, 1); // under Layer 1, whose paint is then an upper layer's (docs/model.md R7)
      await settle(project);
      // Only where Layer 1's paint lies over a shape (which is now under it) can a cell change.
      const paint = project.paintOf(L1), bounds = [...project.shapes.values()].map((shape) => shapeBounds(shape));
      const underPaint = (col, row) => paint.hasPaintIn({ c0: col, r0: row, c1: col, r1: row })
        && bounds.some(({ x, y, w, h }) => col + 1 > x && col < x + w && 2 * row + 2 > y && 2 * row < y + h);
      const changed = shown(project).map((cell, i) => (cell === before[i] ? null : [i % project.cols, Math.floor(i / project.cols)])).filter(Boolean);
      expect(changed.length).toBeGreaterThan(0); // Layer 1's soft paint over the last circle's edge
      expect(changed.filter(([col, row]) => !underPaint(col, row))).toEqual([]);
      await picture(project, foundation, 'vector-under-layer');
    });

    test('Keep crisp cells: Vector 1 into Layer 1, then Layer 1 into Base', async () => {
      const { project, L1, V } = await opened(foundation);
      const before = cellsKey(project);
      expect(project.mergeDown(V)).toBe(true);
      await picture(project, foundation, 'crisp-1-vector-into-layer');
      expect(project.mergeDown(L1)).toBe(true);
      await picture(project, foundation, 'crisp-2-layer-into-base');
      project.undo();
      project.undo();
      await settle(project);
      expect(cellsKey(project)).toEqual(before);
    });

    // Letters and lines merge exactly; every block goes into the picture, so Blur reaches it (docs/model.md R1, R3).
    test('Blend into source image: Vector 1 into Layer 1, Layer 1 into the picture, then Blur over all of it', async () => {
      const { project, workspace, L1, V } = await opened(foundation);
      expect(project.mergeDown(V)).toBe(true);
      await settle(project);
      await project.mergeIntoPicture(null, L1);
      await picture(project, foundation, 'blend-1-layer-into-picture');
      workspace.pickLayer('base');
      Object.assign(workspace, { retouchSize: 4, retouchStrength: 100, retouchHardness: 50, retouchRange: 'midtones', editorTab: 'output' });
      const ctx = { project, workspace, view: 'output', unit: { x: 1, y: 1 } }, ev = { stopPropagation() {}, preventDefault() {}, shiftKey: false };
      for (let row = 0; row < project.cells.length / project.cols; row++) { // a stroke along every line
        blur.begin(ctx, { x: 0.5, y: 2 * row + 1 }, ev);
        for (let col = 1; col < project.cols; col++) blur.move(ctx, { x: col - 0.5, y: 2 * row + 1 }, { x: col + 0.5, y: 2 * row + 1 });
        blur.end?.(ctx);
      }
      project.commitEdit();
      await picture(project, foundation, 'blend-2-blurred');
    }, 60_000); // a Blur move for every cell: 11 s in CI, 17 at worst

    // A vector layer with its own characters goes into the base in one step either way (docs/layers.md).
    test('Vector 1 moved onto Base: Keep crisp cells, and Blend into source image', async () => {
      const { project, V } = await opened(foundation);
      project.moveLayer(V, 1);
      await settle(project);
      const before = cellsKey(project);
      expect(project.mergeDown(V)).toBe(true);
      await picture(project, foundation, 'vector-onto-base-crisp');
      project.undo();
      await settle(project);
      expect(cellsKey(project)).toEqual(before);
      expect(await project.mergeShapesIntoPicture(V)).toBe(true);
      await picture(project, foundation, 'vector-onto-base-blend');
    });
  });

  // docs/model.md R15: Keep crisp cells keeps Half-column detail's ▄ as ▄ in the ASCII styles.
  describe.each(['ascii', 'colorAscii'])('merges in %s', (style) => {
    test('Keep crisp cells: Layer 1 into Base keeps the circles as they show', async () => {
      const { project, L1 } = await opened(foundation);
      project.renderStyle = style;
      project.render();
      await settle(project);
      await picture(project, foundation, `${style}-opened`);
      const before = circles(project);
      expect(project.mergeDown(L1)).toBe(true);
      await picture(project, foundation, `${style}-crisp`);
      expect(circles(project)).toEqual(before);
    });
  });
});

// Reported cases, each on a drawing of its own, their pictures in matrix/{case}/. vector-over-characters: a vector
// layer's soft edge over a cells layer's characters converts over them as they show (in ANSI their look, in the ASCII
// styles the colors Merge down writes for them), so merging that layer into the base changes nothing there
// (docs/model.md R7, R12). Before, it converted over the picture under the layer: a black ring around the report's
// ellipse in ANSI, and the edge's cells changed when the layer was merged. A space or ▄ on a background of its own color
// stays a box of it in Color ASCII once merged too: its pin is backed (R8).

describe('vector-over-characters', () => {
  let pinia = null;
  afterEach(() => usePluginStore(pinia).dropScript('phosphor.outlines'));

  // The report (projects/euphio-blacktype.pho): a white ellipse on a vector layer over Euphio, a logo of characters
  // with settings of their own, on a black picture; with the vector layer on Outlines too.
  for (const solver of ['', 'outlines']) describe.each(['ansi', 'colorAscii', 'ascii'])(`the report${solver && ', on Outlines'}, in %s`, (style) => {
    test('Euphio merged into Base: nothing changes', async () => {
      const app = await createTestApp(), { project } = app;
      ({ pinia } = app);
      await project.loadProject(new File([await (await fetch('/tests/fixtures/projects/euphio-blacktype.pho')).arrayBuffer()], 'euphio-blacktype.pho'));
      project.renderStyle = style;
      if (solver) {
        const ref = await onSolver(readScript({ default: outlines }).solvers[0], { pinia });
        project.setLayerChars('vector', { charChoice: ref, charChoiceAscii: ref });
        project.commitLayerChars();
      }
      await inBitmapFont(app);
      const step = `euphio${solver && `-${solver}`}-${style}`;
      await picture(project, 'vector-over-characters', `${step}-opened`);
      const before = cellsKey(project);
      expect(project.mergeDown('L6')).toBe(true);
      await picture(project, 'vector-over-characters', `${step}-merged`);
      expect(cellsKey(project)).toEqual(before);
    });
  });

  // A white ellipse over a red block of █ on black: the case made small, the block on a layer with the base's settings
  // (in the lower group, converted with the picture) and on one with settings of its own (an upper layer).
  for (const own of [false, true]) describe.each(['ansi', 'colorAscii', 'ascii'])(`an ellipse over a block${own ? ' with settings of its own' : ''}, in %s`, (style) => {
    test('the block merged into Base', async () => {
      const app = await createTestApp(), { project, workspace } = app;
      await project.setBlankCanvas({ cols: 40, rows: 40 });
      project.renderStyle = style;
      const block = project.addLayer('cells', 'base');
      if (own) {
        project.setLayerChars(block, { seed: 'its own' });
        project.commitLayerChars();
      }
      workspace.pickLayer(block);
      const cells = [];
      for (let row = 3; row < 8; row++) for (let col = 4; col < 20; col++) cells.push({ col, row, attrs: { char: '█', fg: '#ff5555', bg: '#ff5555' } });
      project.writeEditCells(cells);
      project.commitEdit();
      const vector = project.addLayer('vector');
      project.setLayerChars(vector, { seed: 'its own' }); // converted as an upper layer after the merge too
      project.commitLayerChars();
      workspace.pickLayer(vector);
      project.addShape(makeShape({ closed: true, fill: '#ffffff', points: [[20, 10, -6.63, 0, 6.63, 0, 1], [32, 20, 0, -5.52, 0, 5.52, 1], [20, 30, 6.63, 0, -6.63, 0, 1], [8, 20, 0, 5.52, 0, -5.52, 1]] }));
      project.commitEdit();
      await inBitmapFont(app);
      expect(project.lowerGroup.upper).toEqual(own ? [block, vector] : [vector]);
      const step = `block${own ? '-own' : ''}-${style}`;
      await picture(project, 'vector-over-characters', `${step}-opened`);
      const before = cellsKey(project);
      expect(project.mergeDown(block)).toBe(true);
      await picture(project, 'vector-over-characters', `${step}-merged`);
      expect(cellsKey(project)).toEqual(before);
    });
  });
});
