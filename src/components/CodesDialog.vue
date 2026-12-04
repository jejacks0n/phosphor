<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { useDrawingStore } from '@/store/DrawingStore';
import { KIND_IDS, READER_KINDS, cleanKinds, readThrough, rereads, scanKinds } from '@/lib/codes';
import { recordParts } from '@/lib/codeLayout';
import { countColorCodes } from '@/lib/colorCodes';
import { toast } from '@/composables/useToast';
import ModalDialog from '@/components/ModalDialog.vue';

// Codes in name: every kind of code, what the drawing has of each, and a box for each that's checked while it's on. Read
// applies what changed: a text kind is turned on or off, and so is a reader's kind, unless a reader's row that changed
// asks for the held file read otherwise than it was last read (rereads), when it's read again that way and opened the
// way it was opened, asked first over unsaved changes. Leave as text, Escape and the backdrop change nothing. Nothing is applied that
// isn't checked here. Shown while workspace.codesDialog (App.vue), so each opening looks at the drawing as it is then.
const { t } = useI18n();
const project = useProjectStore();
const workspace = useWorkspaceStore();
const drawing = useDrawingStore();

const held = project._artFile; // the file, until another drawing opens
const picture = held?.layer === 'picture';
// A picture keeps no kinds: its two rows are as the held file was read. A drawing's are its kinds, but for a file read
// through a format that keeps no codes (Synchronet 1.0), whose kinds never said so: its Ctrl-A row is checked.
const PICTURE_KINDS = READER_KINDS.filter((id) => id !== 'at'); // a picture has no @-codes to read (until Codes in reads them)
const through = !!held && readThrough(held);
const on = picture ? PICTURE_KINDS.filter((id) => (id === 'ctrlA' ? through : held.reads.pipeColors))
  : through && !held.keptBy ? KIND_IDS.filter((id) => id === 'ctrlA' || project.kinds.includes(id)) : project.kinds;
const file = held && { pipes: held.found.pipeColors?.count ?? 0, ats: held.ats, guessed: held.guessed, reads: held.reads, keptBy: held.keptBy };
const scan = scanKinds(project.cells, project.cols);
const NONE = { count: 0, samples: [] };
// The kept codes of a kind, Ctrl-A's or @-codes (a record can hold both), and the first three different ones.
function keptParts(kind) {
  const texts = Object.values(project.codes).flatMap(({ text }) => (recordParts(text) ?? []).filter((part) => part.kind === kind).map((part) => part.text));
  return { count: texts.length, samples: [...new Set(texts)].slice(0, 3) };
}
const keptAts = keptParts('at');

// What the drawing has of a kind: the kept Ctrl-A codes for ctrlA; for pipe colors, on, the color list and the codes past its
// most (a picture holds no list: the file's), off, the held file's, else the art's text; for @-codes, on, the kept
// codes', off, the held file's, else the art's text; for a text kind, the art's text.
function found(id) {
  if (id === 'ctrlA') return keptParts('ctrlA');
  if (id === 'at') return on.includes(id) ? keptAts : held ? held.found.at ?? NONE : scan.at;
  if (id !== 'pipeColors') return scan[id];
  if (picture) return held.found.pipeColors ?? NONE;
  if (on.includes(id)) return { count: countColorCodes(project.colorCodes) + (held?.colorsOver ?? 0), samples: [] };
  return held ? held.found.pipeColors ?? NONE : scan.pipeColors;
}
const ids = picture ? PICTURE_KINDS : KIND_IDS;
const rows = ids.map((id) => ({ id, ...found(id) }));
const listed = [...rows.filter((row) => row.count > 0), ...rows.filter((row) => !row.count)];

const toggled = (id) => (on.includes(id) ? on.filter((each) => each !== id) : [...on, id]);
// Why a row is off, or null: an artist's are all off; pipe colors need CGA, and can't be turned on over text shaped like
// them with no file to read again; @-codes, where checking or unchecking wouldn't read the file again (none held, or one
// with no @-codes), can't be turned on over text shaped like them, nor off while a kept code holds one; and a change
// that would read the file again is refused where opening is.
const reasons = computed(() => Object.fromEntries(ids.map((id) => [id,
  drawing.hostOnly
    ?? (id === 'pipeColors' && project.quantize !== 'cga' ? t('codes.dialog.needsCga') : null)
    ?? (id === 'pipeColors' && !on.includes(id) && !held && scan.pipeColors.count > 0 ? t('codes.dialog.openAgain') : null)
    ?? (id === 'at' && (!held || rereads({ on, next: toggled(id), held: file }) === null) && (on.includes(id) ? keptAts : scan.at).count > 0 ? t('codes.dialog.openAgainAt') : null)
    ?? (READER_KINDS.includes(id) && rereads({ on, next: toggled(id), held: file }) !== null ? drawing.offWithOthers : null)])));

const checked = ref([...on]);
// A row that turns off (others joining the room, say) shows how it opened again, so what's checked is what Read does.
watch(reasons, (now) => { checked.value = KIND_IDS.filter((id) => (now[id] ? on.includes(id) : checked.value.includes(id))); });
const name = held?.file.name ?? project.filename;
const close = () => { workspace.codesDialog = false; };

const reading = ref(false);
let closed = false; // this dialog gone, though another may be open by the time a read ends
onBeforeUnmount(() => { closed = true; });
async function read() {
  const next = KIND_IDS.filter((id) => checked.value.includes(id));
  if (next.join(' ') === on.join(' ')) return close(); // both in the table's order
  const kinds = cleanKinds(next.join(' '));
  const options = rereads({ on, next, held: file });
  if (options) {
    if (drawing.offWithOthers) return void toast(drawing.offWithOthers); // refused at the moment, as opening is (EditWorkspace)
    const artFile = project._artFile; // what readArtAgain reads
    reading.value = true;
    let art;
    try {
      art = await project.readArtAgain(options);
    } catch (error) {
      // The drawing as it was, the dialog still open; a file changed or gone on disk since says nothing of its own.
      return void toast(error.userMessage ?? t('menu.openFailed'));
    } finally {
      reading.value = false;
    }
    // Still wanted once it's read: the dialog not closed meanwhile, the same file held, and the room still free.
    if (closed || project._artFile !== artFile) return;
    if (drawing.offWithOthers) return void toast(drawing.offWithOthers);
    close();
    // The same file, not another drawing: opened here, on the desktop too.
    const { file, layer } = artFile;
    return workspace.confirmLeave(file.name, () => project.openArtFile(file, { layer, art, kinds }));
  }
  if (!picture) {
    project.setCodeKinds(kinds);
    workspace.codesShown = project.hasCodes;
  }
  close();
}
</script>

<template>
  <ModalDialog :title="name ? t('codes.dialog.title', { name }) : t('codes.dialog.titleNoName')" :sub="t('codes.dialog.sub')" @cancel="close">
    <ul class="kinds">
      <li v-for="row in listed" :key="row.id" class="kind">
        <label>
          <input
              type="checkbox"
              v-model="checked"
              :value="row.id"
              :disabled="!!reasons[row.id]"
              :aria-describedby="reasons[row.id] ? `codes-dialog-${row.id}-off` : null"
          >
          <span class="name">{{ t(`codes.kinds.${row.id}`) }}</span>
        </label>
        <span class="count">{{ row.count || (checked.includes(row.id) ? '' : t('codes.dialog.none')) }}</span><!-- a checked box beside none says nothing -->
        <span class="samples"><code v-for="(sample, i) in row.samples" :key="i">{{ sample }}</code></span>
        <p v-if="reasons[row.id]" :id="`codes-dialog-${row.id}-off`" class="reason">{{ reasons[row.id] }}</p>
      </li>
    </ul>
    <div class="actions">
      <button type="button" @click="close">{{ t('codes.dialog.leave') }}</button>
      <button type="button" class="primary" :disabled="reading" @click="read">{{ t('codes.dialog.read') }}</button>
    </div>
  </ModalDialog>
</template>

<style scoped>
/* A row to a kind: its box, its name, its count and its samples, and why it's off under the name. The label is the box
   and the name, laid out as two of the row's columns. */
ul.kinds {
  display: grid;
  grid-template-columns: max-content max-content max-content minmax(0, 1fr);
  gap: 10px 8px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--ui-13, 13px);
}
li.kind {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  row-gap: 4px; /* the reason's own line, clear of the name above it */
  align-items: center;
}
li.kind label {
  display: contents;
}
span.count {
  margin-left: 6px;
  text-align: right;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
span.samples {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  min-width: 0;
  margin-left: 6px;
}
code {
  overflow-wrap: anywhere;
  color: var(--text-dim);
  font-family: var(--ui-mono-font-family, "JetBrains Mono", monospace);
}
p.reason {
  grid-column: 2 / -1;
  margin: 0;
  font-size: var(--ui-12, 12px);
  line-height: 1.4;
  color: var(--text-muted);
}
div.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}
</style>
