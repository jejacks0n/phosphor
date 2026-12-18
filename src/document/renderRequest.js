// The render service's page side (desktop/render.js reads the requests, the preload hands them here): a .pho's bytes
// opened as the drawing, sized, rendered and exported, answered as { cols, rows (text lines), bytes }. It throws with a
// userMessage for what isn't a project, and lets every other error throw: nothing on this path asks a person anything.
import { nextTick } from 'vue';
import { holdsProject, readProject, startsAsProject, PROJECT_EXTENSION } from '@/document/projectIO.js';
import { charRowsOf } from '@/lib/Cells.js';
import { useWorkspaceStore } from '@/store/WorkspaceStore.js';

const NOT_A_PROJECT = 'Not a Phosphor project: open it in Phosphor and use Save project';
const notAProject = () => Object.assign(new Error(NOT_A_PROJECT), { userMessage: NOT_A_PROJECT });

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
  if (!await holdsProject(file) && !startsAsProject(bytes.subarray(0, 41))) throw notAProject(); // by its name, or a .pho by another
  let parts;
  try {
    parts = await readProject(file);
  } catch (error) {
    throw error?.code === 'INVALID_PROJECT' ? notAProject() : error;
  }
  await project.openParts(parts, { filename: name.replace(/\.[^/.]+$/, ''), fileExt: PROJECT_EXTENSION.slice(1) });

  if (rows) {
    project.setAspectLock(false);
    project.updateCols(cols);
    project.updateRows(rows * 2);
    project.updateCols(cols); // again: the first was held to what fits beside the file's own rows
  } else {
    project.updateCols(cols); // the aspect lock as the file has it
  }
  project.render(); // in the app a component renders on a size change (followParams), and none may be mounted
  await nextTick();
  await rendered(project, workspace);

  let blob;
  await project.exportFile(format, { deliver: (exported) => { blob = exported; }, sauce });
  return { cols: project.cols, rows: charRowsOf(project.rows), bytes: new Uint8Array(await blob.arrayBuffer()) };
}
