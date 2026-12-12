// A drawing that holds a menu's laid-out @FileNoun@ with the placeholder Disk, for the exports that show the caller's view:
// "A @FileNoun@ b" read with its @-codes laid out, as a board prints it.
import { createTestApp, settle } from './app.js';
import { readArtFile } from '@/lib/ArtFile';

export async function menuWithDisk() {
  const { project, workspace } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 12, rows: 2 });
  const bytes = new TextEncoder().encode('A @FileNoun@ b');
  await project.openArtFile(new File([bytes], 'menu.ans'), { art: readArtFile(bytes, 'menu.ans', undefined, null, { atCodes: true }) });
  await settle(project);
  project.codeValues = { FileNoun: 'Disk' };
  const rowText = (cells) => cells.slice(0, 14).map((cell) => cell.char).join('');
  return { project, workspace, rowText };
}
