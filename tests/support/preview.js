// The Preview (LAYERS' foot) mounted on its own, over fresh stores: a project file's drawing, an ANSI or text file opened
// to draw on top of, or the gradient at cols x rows with a layer, in a bitmap font if one is given; a preview, or with
// pixels the grid pixels. seen(x, y) is a grid pixel's color as it shows it (its canvas is the grid, a canvas pixel a
// grid pixel).
import { createApp, h, nextTick } from 'vue';
import { createTestApp, loadImage, settle } from './app.js';
import PicturePreview from '@/components/PicturePreview.vue';

export async function mountPreview(file = null, { cols = 20, rows = 20, font = null, pixels = false } = {}) {
  const { project, workspace, pinia } = await createTestApp();
  if (font) await project.setDrawingFont(font);
  const bytes = file && await (await fetch(file)).arrayBuffer();
  if (file?.endsWith('.phosphor')) await project.loadProject(new File([bytes], 'x.phosphor'));
  else if (file) await project.openArtFile(new File([bytes], file.slice(file.lastIndexOf('/') + 1)));
  else await loadImage(project, '/tests/fixtures/images/gradient.png', { cols, rows });
  workspace.editorTab = 'output';
  localStorage.setItem('phosphor.preview.pixels', String(pixels)); // Pixels, as the box beside its title keeps it
  const host = document.createElement('div');
  host.style.cssText = 'width:400px;height:400px;position:fixed;left:0;top:0;display:flex;flex-direction:column';
  document.body.append(host);
  const app = createApp({ render: () => h(PicturePreview) });
  app.use(pinia); // the test's own: after the awaits, the active one may be a late test's
  app.mount(host);
  await nextTick();
  await settle(project);
  const canvas = () => host.querySelector('section.preview canvas');
  const seen = (x, y) => [...canvas().getContext('2d').getImageData(x, y, 1, 1).data].slice(0, 3);
  return { project, workspace, host, seen, done: () => { app.unmount(); host.remove(); } };
}
