// The render service's page side (desktop/render.js reads the requests, the preload hands them here): a .pho's bytes
// opened as the drawing, sized (or, through a whole-file format's layout, laid out), rendered and exported, answered as { cols, rows (text lines, the size made at), bytes, missing (the plugins the drawing uses that aren't loaded) }. It throws with a
// userMessage for what isn't a project or can't be read, and lets every other error throw: nothing on this path asks a person anything.
import { nextTick } from 'vue';
import { holdsProject, readProject, startsAsProject, PROJECT_EXTENSION } from '@/document/projectIO.js';
import { nameOf } from '@/store/project/document.js';
import { charRowsOf } from '@/lib/Cells.js';
import { useWorkspaceStore } from '@/store/WorkspaceStore.js';
import { usePluginStore } from '@/store/PluginStore.js';
import { writingFormat } from '@/plugins/formats.js';
import { missingPlugins } from '@/document/renderPlugins.js';

const NOT_A_PROJECT = 'Not a Phosphor project: open it in Phosphor and use Save project';
const notAProject = () => Object.assign(new Error(NOT_A_PROJECT), { userMessage: NOT_A_PROJECT });
// A project that couldn't be read says so, with what went wrong.
const unreadable = (why) => Object.assign(new Error(why), { userMessage: `This project couldn't be read: ${why}` });
const DAMAGED = 'the file is damaged or cut short';

// Rendered, as the end-to-end tests' settled says, in the display font the drawing asks for (a .pho with its own bitmap
// font changes it, and App.vue loads it and renders again). Polled on the clock: a hidden window may draw no frames.
async function rendered(project, workspace) {
  const font = () => JSON.stringify(workspace.displayFontLoaded) === JSON.stringify(workspace.displayFontSpec);
  const done = () => project.image && project.cells.length && !project._renderQueued && !project._rendering && !project._settling && font();
  while (!done()) await new Promise((resolve) => { setTimeout(resolve, 16); });
}

export async function renderRequest(project, { name, bytes, cols, rows, format, sauce }) {
  const workspace = useWorkspaceStore();
  // Not loadProject: it says a failure in an alert and returns, which would leave the last request's drawing open.
  const file = new File([bytes], name);
  const starts = startsAsProject(bytes.subarray(0, 41)); // a .pho's head, whatever comes after it
  if (!starts && !await holdsProject(file)) throw notAProject(); // a .pho by another name, or a project by its name
  try {
    const parts = await readProject(file);
    await project.openParts(parts, { filename: nameOf(file).filename, fileExt: PROJECT_EXTENSION.slice(1) });
  } catch (error) {
    if (error?.code === 'INVALID_PROJECT') throw starts ? unreadable(DAMAGED) : notAProject(); // a .pho's head on a file that isn't one whole
    throw error?.userMessage ? error : unreadable(error?.message || String(error));
  }

  // A format that writes the whole file makes the drawing at the size itself: the grid stays as drawn (unless its layout
  // moves it, below), and it's handed the size.
  const whole = !!writingFormat(format, usePluginStore())?.def.write.file;
  if (!whole && rows) project.updateSize(cols, rows * 2); // both sides in one change
  else if (!whole) project.updateCols(cols); // the aspect lock as the file has it
  project.render(); // in the app a component renders on a size change (followParams), and none may be mounted
  await nextTick();
  await rendered(project, workspace);

  // Laid out first when the format has a layout that answers (a still alone), and drawn again at the size laid out.
  const size = whole ? { cols, rows: rows ?? charRowsOf(project.rows) } : undefined;
  const layout = whole ? project.layOut(format, size) : null;
  if (layout) {
    project.render();
    await nextTick();
    await rendered(project, workspace);
  }
  let blob;
  await project.exportFile(format, { deliver: (exported) => { blob = exported; }, sauce, size, layout });
  return { cols: project.cols, rows: charRowsOf(project.rows), bytes: new Uint8Array(await blob.arrayBuffer()), missing: missingPlugins(project, usePluginStore()) };
}
