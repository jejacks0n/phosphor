<script setup>
import { cellsAs } from '@/lib/BitmapFont';
import { ref, computed, watch, onMounted, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';
import ModalDialog from '@/components/ModalDialog.vue';
import ArrowIcon from '@/components/ArrowIcon.vue';
import DropdownMenu from '@/components/DropdownMenu.vue';
import SolverOptions from '@/components/SolverOptions.vue';
import { useProjectStore } from '@/store/ProjectStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { usePluginStore } from '@/store/PluginStore';
import { formatNotes, offeredFormats, paletteRefusal } from '@/plugins/formats';
import { optionValues } from '@/plugins/solvers';
import { useLayerName } from '@/composables/useLayerName';
import { formatList } from '@/i18n/format';
import { arrowsBetween } from '@/lib/focus';
import { AnsiFile, formatByte } from '@/lib/AnsiFile';
import { charRowsOf } from '@/lib/Cells';
import { scanKinds } from '@/lib/codes';
import { MOST_COMMENT_LINES, sauceUnmappable } from '@/lib/Sauce';
import { ansByte, cp437Byte } from '@/lib/Cp437';
import { EXPORT_FORMATS as FORMATS, fileStem, timestamped } from '@/document/projectIO';
import { CALLERS_VIEW } from '@/store/project/document';
import { canExportVideo } from '@/lib/VideoFile';
import { shownWords } from '@/plugins/words';
import { locale } from '@/i18n';

// All export formats in one modal: ANS, UTF-8 ANS, ASCII (plain text), XBin, BinaryText, PNG (Still),
// GIF, Video (where the browser encodes video), Animated ANS, Animated UTF-8 ANS, Cast (Animated), and after the still
// ones each plugin format on offer that writes (plugins/formats.js), with a PLUGIN chip. Opened by Cmd/Ctrl+E or the
// Export button in ProjectActions, or from the command list with a format chosen (the workspace's exportModal is its id
// then, a plugin format's ref).

const emit = defineEmits(['close']);
const { t } = useI18n();
const project = useProjectStore();
const workspace = useWorkspaceStore();
const plugins = usePluginStore();

// A row: Phosphor's own (its words by id), or a plugin's format { id: its ref, ext, exts, group, plugin, name, def }.
const builtIn = FORMATS.filter((f) => f.id !== 'mp4' || canExportVideo());
const pluginName = (pluginId) => shownWords(plugins.plugins.find(({ id }) => id === pluginId)?.manifest.name) ?? pluginId;
const pluginRows = computed(() => offeredFormats(plugins).filter(([, , def]) => def.write).map(([ref, pluginId, def]) => ({
  id: ref, ext: def.extensions[0], exts: def.extensions.length > 1 ? def.extensions : undefined, group: 'still',
  plugin: { id: pluginId, name: pluginName(pluginId) }, name: shownWords(def.name), def, // in the app's language: the computed runs again when it changes
})));
const formats = computed(() => [...builtIn, ...pluginRows.value]);
const nameOf = (f) => (f.plugin ? f.name : t(`export.modal.formats.${f.id}.name`));
// What it opens on: a movie's GIF; for a still, the file that holds what the art style shows: Monochrome ASCII is
// characters alone, so plain text, and the styles with colors an ANSI file.
const asked = workspace.exportModal;
const selectedId = ref(formats.value.some((f) => f.id === asked) ? asked : project.hasFrames && project.animate ? 'gif' : project.renderStyle === 'ascii' ? 'txt' : 'ans');
// A plugin's format that isn't on offer: ANS in its place.
const selected = computed(() => formats.value.find((f) => f.id === selectedId.value) ?? builtIn[0]);
// The format it opens on, in view in its list: in a short window the list scrolls, and one far down it (Export .png
// from the command list) would open out of sight.
const list = useTemplateRef('list');
onMounted(() => list.value?.querySelector('.format-btn.selected')?.scrollIntoView({ block: 'nearest' }));
const name = ref(timestamped(project.filename ?? 'untitled'));
const smooth = ref(false); // a PNG's text: hard-edged unless Smooth is picked, whatever the view's Smooth text is
// Plain text's encoding: CP437 (a board's, each row ending CR LF) first on a drawing with pipe colors, UTF-8 otherwise;
// not remembered between exports.
const encoding = ref(project.pipeColorsOn ? 'cp437' : 'utf8');
const saving = ref(false);
const progress = ref(null); // a GIF's or video's share of frames written while it exports
const problem = ref('');
// The words refusing the drawing's palette, or null. XBin holds 16 colors or fewer; BinaryText CGA's 16 alone; a
// plugin's format what its colors say.
const PALETTE_REFUSALS = {
  xb: () => !project.xbinPalette && 'export.errors.xbinPalette',
  bin: () => project.quantize !== 'cga' && 'export.errors.binPalette',
};
function paletteRefused(row) {
  if (row.plugin) return paletteRefusal(row.def, project.quantize);
  const key = PALETTE_REFUSALS[row.id]?.();
  return key ? t(key) : null;
}
const refused = computed(() => paletteRefused(selected.value));
// BinaryText has an even width: an odd one gets a blank column at the right.
const binPicked = computed(() => selectedId.value === 'bin');
const binPadded = computed(() => binPicked.value && project.cols % 2 === 1);
// The extension the file is named with: the format's own, or the one picked where a format with more than one shows it
// (not remembered between exports).
const extension = ref(selected.value.ext);
const stem = computed(() => fileStem(name.value, extension.value));
// A name typed with another of the format's extensions on it ("main.asc") picks that one; the stem drops it.
const typedExtension = () => {
  const lower = name.value.trim().toLowerCase();
  const other = selected.value.exts?.find((ext) => lower.endsWith(`.${ext}`));
  if (other) extension.value = other;
};
watch(name, typedExtension);
// An extension picked from the menu. A name that still ends in another of the format's ("main.asc", then .txt) drops
// that ending, so the file isn't main.asc.txt.
const pickExtension = (picked) => {
  const trimmed = name.value.trim(), lower = trimmed.toLowerCase();
  const typed = selected.value.exts.find((ext) => ext !== picked && lower.endsWith(`.${ext}`));
  if (typed) name.value = trimmed.slice(0, -typed.length - 1);
  extension.value = picked;
};

// The layers that show By shape in place of the plugin solver they chose (their params' standIn), bottom first: what's
// exported is what shows.
const layerName = useLayerName();
const standIns = computed(() => project.layers.filter(({ id }) => project.layerParams.get(id)?.standIn).map(({ id }) => layerName(id)));
// The plugin filters the drawing sets that aren't running (not installed, off, failed), by the names saved with them: the
// export is the picture without them.
const filtersLeftOut = computed(() => project.filterGroups.filter(({ ref, state }) => ref in project.filterOptions && !['on', 'idle'].includes(state)).map(({ name }) => name));

// Without iCE colors the ANSI view blinks bright backgrounds; only .ans, .xb and .bin have blink to
// write, so every other format shows those cells steady, their backgrounds bright, and says so.
// A still drawing in which something blinks has a GIF too: two frames, the letters on and off.
// Plain text says nothing of it either: with pipe colors on it writes a bright background as a pipe color (|24 to |31),
// which blinks on a board as it does here, and otherwise it writes no colors at all, which styleFit says.
// A plugin's format keeps it when its write says blink.
const BLINK_FORMATS = ['ans', 'ansimation', 'xb', 'bin'];
const keepsBlink = (row) => (row.plugin ? row.def.write.blink : BLINK_FORMATS.includes(row.id));
const moving = computed(() => project.hasFrames && project.animate);
const blinkGif = computed(() => selectedId.value === 'gif' && !moving.value && project.blinks);
const losesBlink = computed(() => !!project.blinkingBackgrounds && !keepsBlink(selected.value) && !blinkGif.value && selectedId.value !== 'txt');
// Whether the format picked fits the art style: plain text drops a drawing's colors (with pipe colors on, it writes them
// as those), and a Monochrome ASCII drawing has none for an ANSI file (or a plugin's format, which writes colors) to
// hold. The note's key, or null.
const TEXT_ART = ['ans', 'utf8ans', 'xb', 'bin'];
const styleFit = computed(() => (selectedId.value === 'txt'
  ? project.renderStyle !== 'ascii' && (project.pipeColorsOn ? 'export.modal.textPipeColors' : 'export.modal.textDropsColors')
  : project.renderStyle === 'ascii' && (selected.value.plugin || TEXT_ART.includes(selectedId.value)) && 'export.modal.textHoldsAll') || null);

const tooTall = computed(() => ['ansimation', 'utf8ansimation'].includes(selectedId.value) && (project.cols > 80 || charRowsOf(project.rows) > 25));
// .ans, .bin, plain text in CP437 and a plugin's CP437 format are CP437: the characters they can't keep and what each
// becomes (a .bin keeps the glyphs on control bytes, which an .ans can't, plain text writes them as an .ans does, and a
// plugin's format the characters its cannot names). An animated .ans lists what every frame holds, once they're built
// (a format picked meanwhile keeps its own list).
// A Latin-1 font's cells as the bytes the file holds (BitmapFont.cellsAs), so its ß and Ü are no stand-ins.
const listed = (cells, byteOf) => [...AnsiFile.unmappable(cells, byteOf)].map(([char, { count, as }]) => ({ char, count, as }));
const BYTES_OF = { ans: ansByte, bin: cp437Byte };
const byteOf = (row) => (row.plugin ? row.def.write.text === 'cp437' && formatByte(row.def.write) : row.id === 'txt' ? encoding.value === 'cp437' && ansByte : BYTES_OF[row.id]) || null;
const replacements = ref([]);
watch([selectedId, encoding], ([id]) => {
  const bytes = byteOf(selected.value);
  replacements.value = bytes ? listed(cellsAs(project.cells, project.drawingFont, 'bytes'), bytes) : [];
  if (id !== 'ansimation') return;
  project.animationCells().then((frames) => {
    if (selectedId.value === id) replacements.value = listed((function* all() { for (const cells of frames) yield* cellsAs(cells, project.drawingFont, 'bytes'); })());
  });
}, { immediate: true });

// A plugin's format's notes, asked as it's picked (they walk the drawing), and again when the language, the palette or
// iCE colors change, or the cells (a new palette's land a render later), but not while it refuses the palette, whose
// colors it can't name; then its options, at their defaults each time a format is picked, handed to its write.
const notes = ref([]);
watch([selectedId, locale, () => project.quantize, () => project.sauceIceColors, () => project.cells], () => {
  const row = selected.value;
  notes.value = row.plugin && row.def.write.notes && !paletteRefused(row)
    ? formatNotes({ pluginId: row.plugin.id, def: row.def }, { cols: project.cols, rows: charRowsOf(project.rows), cells: cellsAs(project.steadyCells(), project.drawingFont, 'text'), iceColors: project.sauceIceColors }, plugins)
    : [];
}, { immediate: true });
const defaultsOf = (row) => (row.plugin ? optionValues(row.def) : {});
const formatOptions = ref(defaultsOf(selected.value));

// Text in the art shaped like a pipe color, which plain text with pipe colors on writes as it is, and a board takes as a
// color. Counted as the format is picked, since scanKinds walks the drawing.
const pipeText = ref(0);
watch(selectedId, (id) => {
  pipeText.value = id === 'txt' && project.pipeColorsOn ? scanKinds(project.cells, project.cols).pipeColors.count : 0;
}, { immediate: true });

// Every ANSI format writes a SAUCE record unless Include SAUCE is unchecked (checked each time the dialog opens), in
// CP437 whatever the art is in: the characters of it CP437 lacks, as the export writes it, and the fields each is in.
// BinaryText always has one (its width is there alone): checked and off, whatever was picked for the others.
// A plugin's format has one when its write names sauce.
const SAUCE_FORMATS = ['ans', 'utf8ans', 'xb', 'bin', 'ansimation', 'utf8ansimation'];
const takesSauce = (row) => (row.plugin ? !!row.def.write.sauce : SAUCE_FORMATS.includes(row.id));
const carriesSauce = computed(() => takesSauce(selected.value));
const withSauce = ref(true);
const includesSauce = computed(() => withSauce.value || binPicked.value);
const sauceReplacements = computed(() => (carriesSauce.value && includesSauce.value ? sauceUnmappable(project.sauceFields()) : []));
// Comments past 255 record lines, as the SAUCE tab counts them: from which line of the field they won't be in the file.
const commentsCut = computed(() => (carriesSauce.value && includesSauce.value && project.sauceUserComments ? project.sauceCommentFit().cut : null));
const quoted = (text) => ([...text].length > 30 ? `${[...text].slice(0, 30).join('')}…` : text);

// The drawing's codes a format leaves out: every one, but in a plugin's format that writes codes (its write.code), those
// it can't write where they are, and with @-codes on in an .ans, .utf8ans or .txt, those that aren't @-codes on a row
// laid out, counted by writing the file as the export would (codesLeftOut). Counted as a format is picked, and again
// when what it's written with changes, the layout among it. A picture (PNG, GIF, MP4, .cast, .bin, XBin) shows the
// laid-out @-codes as a caller sees them, so those aren't left out: they get their own note, and the rest are counted
// as before.
const codesNote = ref(null), shownCodes = ref(0);
watch([selectedId, formatOptions, includesSauce, () => project.codes, () => project.laidCodes, () => project.quantize, () => project.cells], ([id]) => {
  const count = project.codesLeftOut(id, { sauce: includesSauce.value, options: formatOptions.value });
  const shown = CALLERS_VIEW.includes(id) ? [...project.laidCodes.rows.values()].flat().reduce((sum, { parts }) => sum + parts.filter(({ kind }) => kind === 'at').length, 0) : 0;
  shownCodes.value = shown;
  codesNote.value = count - shown > 0 ? { key: selected.value.def?.write.code ? 'codesUnwritten' : 'codesLeft', count: count - shown } : null;
}, { immediate: true });

function pickFormat(id) {
  selectedId.value = id;
  extension.value = selected.value.ext;
  typedExtension(); // a name already typed with the format's other extension
  formatOptions.value = defaultsOf(selected.value);
  problem.value = '';
}
// A plugin's format gone while it's picked (switched off, its script changed) leaves ANS picked in its place.
watch(selected, (row) => { if (row.id !== selectedId.value) pickFormat(row.id); });

// Share (PNG, GIF and video, where the browser's share sheet takes the file: phones, Safari, Chrome): the file goes to the
// share sheet in place of a download. The browser opens it only straight after a tap, so a file that took longer to
// write (a long GIF) is kept ready, and Share now opens the sheet with the next tap. A new name or format drops it.
const SHARE_TYPES = { png: 'image/png', gif: 'image/gif', mp4: 'video/mp4' };
const shareable = computed(() => import.meta.env.VITE_DESKTOP !== '1' && !!SHARE_TYPES[selectedId.value]
  && !!navigator.canShare?.({ files: [new File([], `art.${extension.value}`, { type: SHARE_TYPES[selectedId.value] })] }));
const ready = ref(null);
watch([selectedId, name, smooth], () => { ready.value = null; });

async function send(file) {
  try {
    await navigator.share({ files: [file] });
    emit('close');
  } catch (error) {
    if (error.name === 'AbortError') return; // the share sheet put away: the dialog stays
    if (error.name === 'NotAllowedError') return void (ready.value = file); // too long after the tap
    console.warn('Could not share', error);
    problem.value = t('export.modal.shareFailed');
  }
}

async function doExport(share = false) {
  if (!stem.value || saving.value) return;
  if (share && ready.value) return send(ready.value);
  saving.value = true;
  problem.value = '';
  if (['gif', 'mp4'].includes(selectedId.value)) progress.value = 0;
  let file = null;
  const deliver = share ? (blob, filename) => { file = new File([blob], filename, { type: blob.type }); } : undefined;
  try {
    if (selected.value.animated) await project.exportAnimation(selectedId.value, { filename: stem.value, progress: (part) => { progress.value = part; }, deliver, sauce: withSauce.value });
    else await project.exportFile(selectedId.value, { filename: stem.value, extension: extension.value, smooth: smooth.value, deliver, sauce: includesSauce.value, options: formatOptions.value, ...(selectedId.value === 'txt' && { encoding: encoding.value }) });
    if (!share) return emit('close');
  } catch (error) {
    console.warn('Could not export', error);
    problem.value = error.userMessage ?? t('save.saveFailed');
    return;
  } finally {
    saving.value = false;
    progress.value = null;
  }
  await send(file);
}

function cancel() {
  if (!saving.value) emit('close');
}
</script>

<template>
  <ModalDialog :title="t('export.modal.title')" :sub="t('export.modal.sub')" wide closable @cancel="cancel">
    <div class="export-body">

      <!-- Up and Down move between the formats; Enter or Space picks the one focused. -->
      <nav ref="list" class="format-list" aria-label="Export format" @keydown="arrowsBetween($event, $event.currentTarget.querySelectorAll('button'))">
        <div class="group-label">{{ t('export.modal.still') }}</div>
        <button
            v-for="f in formats.filter(f => f.group === 'still')"
            :key="f.id"
            class="format-btn"
            :class="{ selected: f.id === selectedId }"
            @click="pickFormat(f.id)"
        >
          <span class="format-name">{{ nameOf(f) }}</span>
          <span v-if="f.plugin" class="chip">{{ t('panel.pluginChip') }}</span>
          <span class="format-ext">.{{ f.ext }}</span>
        </button>

        <div class="group-label animated-label">{{ t('export.modal.animated') }}</div>
        <button
            v-for="f in formats.filter(f => f.group === 'animated')"
            :key="f.id"
            class="format-btn"
            :class="{ selected: f.id === selectedId }"
            :disabled="!moving && !(f.id === 'gif' && project.blinks)"
            @click="pickFormat(f.id)"
        >
          <span class="format-name">{{ nameOf(f) }}</span>
          <span class="format-ext">.{{ f.ext }}</span>
        </button>
      </nav>

      <div class="format-detail">
        <!-- What the format says and asks, scrolling on its own when it's longer than the room; the file's name and the buttons stay under it -->
        <div class="detail-scroll">
          <p class="detail-desc">{{ selected.plugin ? t('export.modal.pluginFormat', { plugin: selected.plugin.name }) : t(`save.formats.${selectedId}.sub`) }}</p>

          <!-- PNG: its text hard-edged (picked first) or smooth, whatever the view's Smooth text is -->
          <div v-if="selectedId === 'png'" class="option-block">
            <div class="option-label">{{ t('export.modal.textRendering') }}</div>
            <div class="smooth-choices">
              <button
                  type="button"
                  class="smooth-btn"
                  :class="{ selected: !smooth }"
                  :aria-pressed="!smooth"
                  @click="smooth = false"
              >
                <b>{{ t('save.png.hardTitle') }}</b>
                <span>{{ t('save.png.hardText') }}</span>
              </button>
              <button
                  type="button"
                  class="smooth-btn"
                  :class="{ selected: smooth }"
                  :aria-pressed="smooth"
                  @click="smooth = true"
              >
                <b>{{ t('save.png.smoothTitle') }}</b>
                <span>{{ t('save.png.smoothText') }}</span>
              </button>
            </div>
          </div>

          <!-- Plain text: UTF-8 (picked first) or CP437, a board's -->
          <div v-if="selectedId === 'txt'" class="option-block">
            <div class="option-label">{{ t('export.modal.encoding') }}</div>
            <div class="smooth-choices encoding-choices">
              <button
                  v-for="[id, key] in [['utf8', 'Utf8'], ['cp437', 'Cp437']]"
                  :key="id"
                  type="button"
                  class="smooth-btn"
                  :class="{ selected: encoding === id }"
                  :aria-pressed="encoding === id"
                  @click="encoding = id"
              >
                <b>{{ t(`export.modal.encoding${key}`) }}</b>
                <span>{{ t(`export.modal.encoding${key}Text`) }}</span>
              </button>
            </div>
          </div>

          <p v-if="styleFit" class="note style-fit">{{ t(styleFit) }}</p>
          <p v-if="pipeText" class="note pipe-text">{{ t('export.modal.pipeText', { count: pipeText }, pipeText) }}</p>
          <p v-if="standIns.length" class="note warn stand-ins">{{ t('export.standIns', { names: formatList(standIns) }, standIns.length) }}</p>
          <p v-if="filtersLeftOut.length" class="note warn filters-left-out">{{ t('export.filtersLeftOut', { names: formatList(filtersLeftOut) }, filtersLeftOut.length) }}</p>

          <p v-if="losesBlink" class="note steady">{{ t('export.modal.steadyBlink') }}</p>
          <p v-if="blinkGif" class="note blink-gif">{{ t('export.modal.blinkGif') }}</p>

          <!-- Animated ANS: too tall/wide warning -->
          <p v-if="tooTall" class="note warn">{{ t('export.modal.tooTall', { cols: project.cols, rows: charRowsOf(project.rows) }) }}</p>

          <!-- A plugin's format: its notes, its options under them -->
          <p v-for="(note, i) in notes" :key="i" class="note format-note">{{ note }}</p>
          <SolverOptions
              v-if="selected.plugin && selected.def.options.length" class="format-options"
              :options="selected.def.options" :values="formatOptions" id-prefix="export-option" @change="formatOptions = $event"
          />

          <p v-if="shownCodes" class="note codes-shown">{{ t('export.modal.codesShown', { count: shownCodes }, shownCodes) }}</p>
          <p v-if="codesNote" class="note codes-left">{{ t(`export.modal.${codesNote.key}`, { count: codesNote.count }, codesNote.count) }}</p>

          <p v-if="binPadded" class="note bin-column">{{ t('export.modal.binOddWidth', { cols: project.cols, wider: project.cols + 1 }) }}</p>

          <!-- ANS, BinaryText, plain text in CP437 and a plugin's CP437 format: the characters they replace -->
          <template v-if="replacements.length">
            <p class="note">{{ t('save.cp437Note', { count: replacements.length, ext: `.${extension}` }, replacements.length) }}</p>
            <ul class="replacements" :aria-label="t('save.replacementsAria')" tabindex="0">
              <li v-for="r in replacements" :key="r.char">
                <span class="char">{{ r.char }}</span>
                <span class="arrow" role="img" :aria-label="t('save.becomesAria')"><ArrowIcon shape="arrow" :size="14"/></span>
                <span class="char">{{ r.as }}</span>
                <span class="count">{{ t('save.cellCount', { count: r.count }, r.count) }}</span>
              </li>
            </ul>
            <p class="note">{{ t(selectedId === 'txt' ? 'export.modal.keepUtf8' : 'save.keepHint') }}</p>
          </template>

          <!-- Every ANSI format: with or without SAUCE, and what of it won't reach the file as it is on the SAUCE tab -->
          <template v-if="carriesSauce">
            <div class="option-label">{{ t('tabs.sauce') }}</div>
            <label class="sauce-choice"><input type="checkbox" :checked="includesSauce" :disabled="binPicked" @change="withSauce = $event.target.checked"> {{ t('export.modal.includeSauce') }}</label>
            <p v-if="binPicked" class="note">{{ t('export.modal.binSauce') }}</p>
            <p v-else-if="!withSauce" class="note">{{ t('export.modal.noSauceNote') }}</p>
          </template>
          <p v-if="commentsCut" class="note warn">{{ t('save.sauceCommentsOver', { most: MOST_COMMENT_LINES, line: commentsCut.line, text: quoted(commentsCut.text) }) }}</p>
          <template v-if="sauceReplacements.length">
            <p class="note">{{ t('save.sauceNote', { count: sauceReplacements.length }, sauceReplacements.length) }}</p>
            <ul class="replacements" :aria-label="t('save.sauceReplacementsAria')" tabindex="0">
              <li v-for="r in sauceReplacements" :key="r.char">
                <span class="char">{{ r.char }}</span>
                <span class="arrow" role="img" :aria-label="t('save.becomesAria')"><ArrowIcon shape="arrow" :size="14"/></span>
                <span class="char">{{ r.as }}</span>
                <span class="count">{{ r.fields.map((field) => t(`sauce.${field}`)).join(', ') }}</span>
              </li>
            </ul>
            <p class="note">{{ t('save.sauceHint') }}</p>
          </template>

          <p v-if="refused" class="note warn">{{ refused }}</p>
        </div>
        <!-- What an export said: under the scrolling part, so it's never out of sight -->
        <p v-if="problem" class="note problem" role="alert">{{ problem }}</p>
        <p v-if="ready" class="note" role="status">{{ t('export.modal.shareReady') }}</p>

        <form class="foot" @submit.prevent="doExport()">
          <div class="filename-row">
            <input
                v-model="name"
                class="filename-input"
                :aria-label="t('save.fileName')"
                autocomplete="off"
                spellcheck="false"
                autofocus
                @focus="$event.target.select()"
            >
            <!-- A format with more than one extension: the label is a menu of them, looking as the plain label does -->
            <DropdownMenu v-if="selected.exts" class="filename-ext-menu" up :label="t('export.modal.extension')" :trigger-label="t('export.modal.extensionNow', { ext: `.${extension}` })">
              <template #trigger>
                <span>.{{ extension }}</span>
                <ArrowIcon :turn="90" :size="10"/>
              </template>
              <button v-for="ext in selected.exts" :key="ext" type="button" :aria-pressed="ext === extension" @click="pickExtension(ext)">.{{ ext }}</button>
            </DropdownMenu>
            <span v-else class="filename-ext">.{{ selected.ext }}</span>
          </div>
          <div class="actions">
            <progress v-if="progress !== null" :value="progress" :aria-label="t('common.exporting')"/>
            <button type="button" class="cancel" @click="cancel">{{ t('common.cancel') }}</button>
            <button v-if="shareable" type="button" :class="{ primary: ready }" :disabled="!stem || saving" @click="doExport(true)">{{ ready ? t('export.modal.shareNow') : t('export.modal.share') }}</button>
            <button type="submit" :class="{ primary: !ready }" :disabled="!stem || saving || !!refused">
              {{ saving ? t('common.exporting') : t('export.modal.exportBtn', { name: nameOf(selected) }) }}
            </button>
          </div>
        </form>
      </div>

    </div>
  </ModalDialog>
</template>

<style scoped src="./dialogActions.css"></style>
<style scoped>
/* The list of formats beside the one picked, in the room the dialog has under its title and first line. In a dialog
   shorter than they are (a small window, a long list) each scrolls on its own: the title, the × and the file's name
   and buttons stay where they are. Under 180px of room the dialog's own body scrolls instead, as a last resort. */
div.export-body {
  flex: 1 1 auto;
  min-height: 180px;
  display: grid;
  grid-template-columns: 190px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  gap: 0;
  margin-top: 10px;
}

/* 2px in from where it clips, so the picked format's outline and a focus ring aren't cut. */
nav.format-list {
  min-height: 0;
  overflow-y: auto;
  border-right: 1px solid var(--border);
  margin: -2px 0 -2px -2px;
  padding: 2px 8px 2px 2px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
nav.format-list > * { flex: none; } /* its rows keep their height: the list scrolls, it doesn't squeeze */

div.group-label {
  font-size: var(--ui-10, 10px);
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--text-faint);
  padding: 8px 8px 4px;
}
div.animated-label { margin-top: 6px; }

button.format-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 8px;
  border-radius: 5px;
  border: none;
  background: transparent;
  cursor: pointer;
  text-align: left;
  width: 100%;
  transition: background 0.1s;
}
button.format-btn:hover:not(:disabled) { background: var(--surface-3); }
button.format-btn.selected {
  background: color-mix(in srgb, var(--accent) 15%, transparent);
  outline: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
}
button.format-btn:disabled { opacity: 0.35; cursor: default; }

span.format-name {
  flex: 1;
  font-size: var(--ui-12, 12px);
  font-weight: 500;
  color: var(--text-muted);
}
button.format-btn.selected span.format-name { color: var(--text); }

span.format-ext {
  font-family: var(--ui-mono-font-family, "JetBrains Mono", monospace);
  font-size: var(--ui-9, 9px);
  color: var(--text-faint);
  background: var(--surface-3);
  border-radius: 3px;
  padding: 1px 4px;
}
/* A plugin's format: a small PLUGIN chip after its name, as a plugin filter's group has. */
span.chip {
  flex-shrink: 0;
  padding: 0 4px;
  border: 1px solid var(--border-subtle);
  border-radius: 3px;
  font-size: var(--ui-9, 9px);
  color: var(--text-faint);
  text-transform: uppercase;
}

button.format-btn.selected span.format-ext {
  background: color-mix(in srgb, var(--accent) 25%, transparent);
  color: var(--accent);
}

div.format-detail {
  min-height: 0;
  padding: 0 0 0 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
/* Its words, options and notes: as tall as they are, scrolling when that's more than the room over the file's name.
   2px in from where it clips, as the list is. */
div.detail-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  margin: -2px;
  padding: 2px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
div.detail-scroll > * { flex: none; }

p.detail-desc {
  font-size: var(--ui-13, 13px);
  color: var(--text-muted);
  line-height: 1.5;
  margin: 0;
}

div.option-block { display: flex; flex-direction: column; gap: 6px; }

div.option-label {
  font-size: var(--ui-11, 11px);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-faint);
}

div.smooth-choices { display: flex; gap: 8px; }

button.smooth-btn {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--border-light);
  background: var(--surface-2);
  color: var(--text);
  cursor: pointer;
  text-align: left;
  font: inherit;
  line-height: 1.3;
  transition: border-color 0.1s;
}
button.smooth-btn:hover { border-color: var(--accent); }
button.smooth-btn.selected { border-color: var(--accent); }
button.smooth-btn b { font-size: var(--ui-13, 13px); }
button.smooth-btn span { font-size: var(--ui-12, 12px); color: var(--text-muted); }

/* A plugin's format's options, as the settings column draws a solver's: a checkbox, or a choice's name over its menu. */
.format-options {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: var(--ui-13, 13px);
  color: var(--text);
}
.format-options :deep(div.field) {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

label.sauce-choice {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--ui-13, 13px);
  color: var(--text);
}

p.note {
  font-size: var(--ui-12, 12px);
  color: var(--text-muted);
  line-height: 1.4;
  margin: 0;
}
p.warn { color: var(--warning); }

/* As long as it needs to be, scrolling past a few rows. */
ul.replacements {
  max-height: 120px;
  flex-shrink: 0;
  margin: 0;
  padding: 4px 0;
  overflow-y: auto;
  list-style: none;
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  background: var(--surface-1);
}
ul.replacements:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
ul.replacements li {
  display: flex;
  flex-wrap: wrap;   /* SAUCE's field names go under the row before they push it wider */
  align-items: center;
  gap: 10px;
  padding: 3px 12px;
}
span.char {
  width: 1.4em;
  font-family: 'JetBrains Mono', monospace; /* fixed: a character as the art has it */
  font-size: 17px; /* fixed: a character as the art has it */
  text-align: center;
  color: var(--text);
}
span.arrow { color: var(--text-faint); }
span.count {
  margin-left: auto;
  font-size: var(--ui-12, 12px);
  color: var(--text-muted);
}
p.problem { color: var(--danger); }

form.foot {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

div.filename-row {
  display: flex;
  align-items: center;
}

input.filename-input {
  flex: 1;
  min-width: 0;
  border-right: none;
  border-radius: 6px 0 0 6px;
}

/* The extension: a plain label, or for a format with more than one, a menu's trigger in the same box. */
span.filename-ext,
.filename-ext-menu :deep(button.dropdown-trigger) {
  flex-shrink: 0;
  background: var(--surface-3);
  border: 1px solid var(--border-light);
  border-left: none;
  border-radius: 0 6px 6px 0;
  padding: 7px 10px;
  font-family: var(--ui-mono-font-family, "JetBrains Mono", monospace);
  font-size: var(--ui-12, 12px);
  font-weight: normal;
  color: var(--text-faint);
  line-height: 1.4;
}
.filename-ext-menu {
  flex-shrink: 0;
}
.filename-ext-menu :deep(button.dropdown-trigger) {
  height: auto;
  gap: 6px;
}
/* What says it can be changed: its arrow, and its text lit under the pointer or with focus, as the file name's box is. */
.filename-ext-menu :deep(button.dropdown-trigger:hover:not(:disabled)),
.filename-ext-menu.open :deep(button.dropdown-trigger) {
  background: var(--surface-3);
  color: var(--text);
}
.filename-ext-menu :deep(button.dropdown-trigger:focus-visible) {
  outline: none;
  color: var(--text);
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-glow);
}
/* Its choices, in the label's own letters, the one in use marked. */
.filename-ext-menu :deep(div.dropdown-content) {
  min-width: 0;
}
.filename-ext-menu button[aria-pressed] {
  font-family: var(--ui-mono-font-family, "JetBrains Mono", monospace);
  font-weight: normal;
}
.filename-ext-menu button[aria-pressed='true']::after {
  content: '✓' / '';
  margin-left: 10px;
}

div.actions {
  align-items: center;
}

/* Beside the buttons, so nothing moves when it shows. */
progress {
  flex: 1;
  min-width: 0;
  height: 6px;
  appearance: none;
  border: 0;
  border-radius: 3px;
  overflow: hidden;
  background: var(--surface-3);
}
progress::-webkit-progress-bar { background: var(--surface-3); }
progress::-webkit-progress-value { background: var(--accent-hot); }
progress::-moz-progress-bar { background: var(--accent-hot); }

/* A phone: the list above the format it picks, so neither runs off the screen. */
/* Stacked: the list over the format. The list has at most 38% of the window's height and scrolls in it; the format
   has the rest, its words scrolling over the file's name as they do side by side. */
@media (max-width: 768px) {
  div.export-body {
    min-height: 320px;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }
  nav.format-list {
    max-height: 38dvh;
    border-right: none;
    border-bottom: 1px solid var(--border);
    margin: -2px;
    padding: 2px 2px 8px;
  }
  div.format-detail { padding: 14px 0 0; }
}
</style>
