<script setup>
import { computed, nextTick, reactive, ref, useTemplateRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useLocalStorage, useMediaQuery } from '@vueuse/core';
import { useProjectStore } from '@/store/ProjectStore';
import { useDrawingStore } from '@/store/DrawingStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { usePluginStore } from '@/store/PluginStore';
import { useRoomStore } from '@/store/RoomStore';
import { CHAR_KEYS, SETTINGS, getSetting } from '@/store/settings';
import { useLayerName } from '@/composables/useLayerName';
import { useStandIn, solverName } from '@/composables/useStandIn';
import { useSettingsLock } from '@/composables/useSettingsLock';

import ProjectMenu from '@/components/ProjectMenu.vue';
import ProjectFooter from '@/components/ProjectFooter.vue';
import BetaBanner from '@/components/BetaBanner.vue';
import HelpInfo from '@/components/HelpInfo.vue';
import ChoiceDialog from '@/components/ChoiceDialog.vue';
import RangeField from '@/components/RangeField.vue';
import CharsetField from '@/components/CharsetField.vue';
import FontField from '@/components/FontField.vue';
import SolverOptions from '@/components/SolverOptions.vue';
import LayerSetting from '@/components/LayerSetting.vue';
import { fieldShown, fieldValues, isSolverRef } from '@/plugins/solvers';
import { layerSettingOn, layerSettingsOffered } from '@/tools/pluginTool.js';
import { filterEntry } from '@/plugins/filters';
import { ANSI_CHARSETS, ASCII_CHARSETS, charsetPresetsFor } from '@/lib/charsetPresets';
import { resolves } from '@/lib/CharResolver';
import { charRowsOf } from '@/lib/Cells';
import { isUniform } from '@/lib/ImageProcessor';
import { FOCUSABLE } from '@/lib/focus';
import { ownsKey } from '@/lib/fields';
import { desktopQuery } from '@/social/config';
import { vMore } from '@/lib/vMore';

const { t } = useI18n();
const store = useProjectStore();
const drawing = useDrawingStore();
const workspace = useWorkspaceStore();
const layerName = useLayerName();
const plugins = usePluginStore();
const room = useRoomStore();
const standIn = useStandIn();

// Why the settings are off, if they are (useSettingsLock).
const locked = useSettingsLock();
// The color layer on its Palettes page, whatever the Color palette choice, by Manage fonts' rules (FontField): from
// SAUCE or the room tab the art shows first (the color pair is only on ANSI and VECTOR), with no drawing it opens
// over the start screen (EditWorkspace), and a phone's settings drawer, where the link is, shuts so the page shows whole.
const openPalettes = () => {
  if (store.image && !workspace.editMode) workspace.editorTab = 'output';
  workspace.settingsOpen = false;
  workspace.openColors(workspace.colorBox ?? 'fg', 'palettes');
};
// Dimensions: a size typed digit by digit waits for Enter, Tab or a click elsewhere (the field's change), and Escape puts
// the field back to the grid's size, so a half-typed number never reaches the grid, a room or the undo history. The
// stepper arrows and the up and down keys give a whole size at a time, so they resize at once: their input isn't typing.
const stepped = (e) => !e.inputType;
// A host's change of size in a room can't be undone, and clears their undo history (the room gets the whole drawing
// again: drawing/host.js), so it asks first, once a change: as the field commits, or at a stepper press. Cancel puts
// the field back to the grid's size. sizing: the change waiting on the answer.
const sizing = ref(null);
const UPDATE = { cols: (value) => store.updateCols(value), rows: (value) => store.updateRows(value) };
function setSize({ target: field }) {
  const value = field.value; // as typed: a render while it asks puts the field back to the grid's size
  const apply = () => {
    UPDATE[field.id](value);
    field.value = store[field.id];
  };
  if (sizing.value) return; // asking already: the field's change as the question takes the focus
  if (room.role !== 'host' || Number(value) === store[field.id]) return apply();
  sizing.value = { apply, field };
}
function answerSize(yes) {
  const { apply, field } = sizing.value;
  sizing.value = null;
  if (yes) apply();
  else field.value = store[field.id];
}
const SIZE_CHOICE = computed(() => [{ id: 'resize', title: t('panel.sizeDialog.choice'), text: t('panel.sizeDialog.choiceText') }]);
// Characters in a room are the host's alone, and each layer has its own: an artist sees the picked layer's, with that reason.
// A layer's plugin setting is its own record, not the drawing's snapshot or the host's, so the lock leaves it be.
const lockedFor = (group) => (group.setting ? null : group.id === 'characters' && drawing.hostOnly ? t('layers.charsHostOnly') : locked.value);

// The slider groups: Transforms and Adjustments are the whole drawing's, Image filters the picture's.
const sliderGroups = computed(() => [
  { id: 'transform', title: t('panel.groups.transform') },
  { id: 'adjust', title: t('panel.groups.adjust') },
  { id: 'effects', title: t('panel.groups.effects') },
].map(group => ({ ...group, sliders: SETTINGS.filter(s => s.group === group.id && s.min !== undefined) })));

// The layer the Characters section shows: the one picked, or inside an art layer its vector layer. A pick that isn't in
// the stack yet (VECTOR before the first shape brings its layer) shows the bottom's, and so does the start screen: with
// no drawing open there's no Layer 1, only the settings the next drawing starts with.
const picked = computed(() => {
  const id = store.artInside ? store.drawsOn : workspace.pickedLayer;
  return store.image && store.layerById(id) ? id : 'base';
});
const pickedKind = computed(() => store.layerById(picked.value).kind);
// Its character settings, read and written as its own (charsOf, setLayerChars), each change an undo step: a pick or a set
// typed at once, a slider's drag or nudge when it ends (its RangeField's commit).
const SLID = ['solids', 'patternLight', 'dither'];
const own = reactive(Object.fromEntries(CHAR_KEYS.map((key) => [key, computed({
  get: () => store.charsOf(picked.value)[key],
  set: (value) => {
    if (store.setLayerChars(picked.value, { [key]: value }) && !SLID.includes(key)) store.commitLayerChars();
  },
})])));
const ownParams = computed(() => store.layerParams.get(picked.value) ?? store.processParams);
// What the section says above its settings: why a plugin solver the layer chose isn't drawing it, else what it converts.
const charsNote = computed(() => {
  const why = standIn(picked.value);
  if (why) return why;
  if (picked.value === 'base') return null;
  return t('panel.charsNote', { name: layerName(picked.value) });
});
// The sections under Drawing, in order: the picked layer's, Layer and its name (every layer converts something: the base
// its picture, a cells layer its paint, a vector layer its shapes: its character settings, and with the base picked the
// picture's own Smoothing, where it changes something), then each plugin's setting it takes, the drawing's slider groups, and with the base picked Image filters (only with a real image: not a blank canvas's or a
// flattened drawing's stand-in; a working copy, after Bake or Blend into source image, is one the filters work on).
// Every slider back at once (Reset all) is the command list's (drawing.resetSliders).
const hasRealImage = computed(() => !!store.image && !isUniform(store.image));
// The plugin settings the picked layer takes (a plugin's `accepts` runs here), apart from `sections` so a slider drag doesn't ask again.
const offered = computed(() => (store.image ? layerSettingsOffered(store, plugins, room, store.layerById(picked.value)) : []));
const sections = computed(() => {
  const [transform, adjust, effects] = sliderGroups.value;
  const base = workspace.pickedLayer === 'base';
  // Its layer's name beside the title. Smoothing (how the picture and the base's own pixels are scaled to the grid) is
  // the base's, shown only where it changes something. (Its id is the old Characters section's, so a fold kept holds.)
  const layer = { id: 'characters', title: t('panel.groups.layer'), sub: layerName(picked.value), smoothing: base && store.smoothingMatters };
  // After Image filters, and only where they show, a group per plugin filter (store.filterGroups), titled with its name;
  // none in a room, where none applies.
  const filters = room.inRoom ? [] : store.filterGroups.map((filter) => ({ id: filter.ref, title: filter.name, filter }));
  // After Layer, a group per plugin setting the picked layer takes (layerSettingsOffered), titled with its name, the
  // layer's beside it and its plugin's in the chip; none with no drawing open.
  const settings = offered.value.map(({ ref, name, pluginName }) =>
    ({ id: `layer-setting:${ref}`, title: name, sub: layer.sub, chip: pluginName, setting: ref }));
  return [layer, ...settings, transform, adjust, ...(base && hasRealImage.value ? [effects, ...filters] : [])];
});

const help = (key) => getSetting(key).help;
const ansi = computed(() => store.renderStyle === 'ansi');

// The plugin solvers the choice offers after the built-in ones: those that do the drawing's style, by name; none in a
// room, where they aren't used. A plugin solver the layer chose that isn't offered (not installed, off, not this style,
// in a room) stays as one more option, so the choice still shows it, and the file keeps it until another is chosen.
const solverChoices = computed(() => (room.inRoom ? [] : Object.entries(plugins.solvers)
  .filter(([, solver]) => solver.styles.includes(store.renderStyle)).map(([ref, { name }]) => ({ ref, name }))));
const notOffered = computed(() => {
  const ref = ansi.value ? own.charChoice : own.charChoiceAscii;
  if (!isSolverRef(ref) || solverChoices.value.some((choice) => choice.ref === ref)) return null;
  return { ref, name: t('panel.solver.notHere', { name: solverName(plugins, store, ref) }) };
});
// The plugin solver drawing the layer, if one is (not a stand-in), and its options' values (params' solverOptions). A
// change replaces the layer's options for that solver and keeps the others' (setLayerChars), each an undo step as a
// character setting's is: a slider's drag or nudge when it ends, a checkbox or a choice at once.
const solverInUse = computed(() => plugins.solvers[ownParams.value.solver] ?? null);
const setSolverOptions = (values) => store.setLayerChars(picked.value, { solverOptions: { ...own.solverOptions, [ownParams.value.solver]: values } });

// A section folds and unfolds on its title, and stays as it was left in this browser. Each starts folded, a plugin
// filter's too; what's kept is the ones opened. Folded, a slider group says how many of its sliders are on (off their
// defaults), so a forgotten Threshold doesn't change the picture unseen.
const opened = useLocalStorage('phosphor.panel.open', []);
const isFolded = (id) => !opened.value.includes(id);
const toggleFold = (id) => { opened.value = isFolded(id) ? [...opened.value, id] : opened.value.filter((f) => f !== id); };
// A plugin filter's group counts its options off their defaults (with no def, those saved), a layer setting's its fields
// shown off theirs.
const onCount = (group) => {
  if (group.filter) return filterOnCount(group.filter);
  if (group.setting) return settingOnCount(group.setting);
  return (group.sliders ?? []).filter((s) => Number(store[s.key]) !== s.default).length;
};
function settingOnCount(ref) {
  const { def, record } = layerSettingOn(store, ref, picked.value), values = fieldValues(def, record);
  return def.fields.filter((field) => fieldShown(field, values) && values[field.id] !== field.default).length;
}
const filterOnCount = ({ def, values }) => (def ? def.options.filter((option) => values[option.id] !== option.default).length : Object.keys(values).length);

// A plugin filter's group: its options drawn as a solver's are (SolverOptions), each change the drawing's filterOptions
// with this filter's entry replaced (only its values off their defaults, none at all when every one's at its default), an
// undo step as a slider's; its Reset takes the entry out, one step. A group whose filter isn't running says why, dimmed.
const without = (ref) => Object.fromEntries(Object.entries(store.filterOptions).filter(([key]) => key !== ref));
function setFilter({ ref, def, name }, values) {
  const entry = filterEntry(def, name, values);
  store.setSlider('filterOptions', entry ? { ...without(ref), [ref]: entry } : without(ref));
}
function resetFilter(ref) {
  store.setSlider('filterOptions', without(ref));
  store.commitSliders();
}
const dimmed = (group) => !!group.filter && !['on', 'idle'].includes(group.filter.state);
function filterWords({ ref, name, state }) {
  if (state === 'missing') return t('panel.filter.missing', { name });
  if (state === 'off' || state === 'pluginsOff') return t('panel.filter.off', { name });
  if (state !== 'failed') return null;
  const why = plugins.filterFailures[ref];
  return why?.lost ? t('plugins.errors.filterLost', { name }) : t('plugins.errors.filterShader', { name, log: why?.log ?? '' });
}

// Each way of choosing characters' own options, from the way the picked layer's cells are made (an unknown choice
// from an old file or a room converts as Random or By weight, and shows their options).
const showSeed = computed(() => ownParams.value.charMode === 'random' && own.chars.length > 1);
// Pattern light with Best match or By shape, but not Best match with Full color: with no palette ▄ shows a cell's two
// halves exactly, so it's the answer whatever Pattern light says (#207). A value set under a palette is kept, unseen.
const showPatternLight = computed(() => resolves(ownParams.value) && !(ownParams.value.charMode === 'best' && store.quantize === 'none'));
const showSolids = computed(() => ansi.value && resolves(ownParams.value)); // ASCII's background is always black: no solid to prefer
// Dither works on what converts like a picture (the base's picture, a vector layer's shapes), never on paint: not on a
// cells layer, and only with a palette to dither to.
const showDither = computed(() => store.quantize !== 'none' && (picked.value === 'base' || pickedKind.value === 'vector'));

// The ready-made set the Characters field holds, or Custom.
const ansiPresets = computed(() => charsetPresetsFor(store.charFont, ANSI_CHARSETS, t('panel.chars.stockGroup')));
const asciiPresets = computed(() => charsetPresetsFor(store.charFont, ASCII_CHARSETS, t('panel.chars.stockGroup')));
const charsetName = computed(() => {
  const [chars, presets] = store.renderStyle === 'ansi' ? [own.chars, ansiPresets.value] : [own.charsAscii, asciiPresets.value];
  return presets.find((p) => p.chars === chars)?.name ?? t('common.custom');
});

// On a narrow screen the settings are a drawer, opened by the menu button (EditTabs). Opened, focus goes to its first
// control, so Tab goes on through the settings, unless typing has it (Edit Mode's field): the screen's keyboard stays up,
// for a drawer swiped open too, which settles after the finger is up. It opens where it was left scrolled: the first
// control is at the top, and focusing it mustn't scroll back there. Escape shuts it, and focus goes back to the menu
// button. Escape in a field you type in is the field's (it puts back what was typed), and a tip or a menu open in the
// drawer takes it first.
const panel = useTemplateRef('panel');
const wide = useMediaQuery(desktopQuery);
const ORCA = import.meta.env.VITE_ORCA === '1';   // Orca's frame reaches no network: no issue report (docs/orca.md)
watch(() => workspace.settingsOpen, (open) => {
  if (open && !wide.value && !document.activeElement?.matches('[data-text-input]')) panel.value?.querySelector(FOCUSABLE)?.focus({ preventScroll: true });
}, { flush: 'post' }); // once App has taken the drawer's inert off
// The command list's canvas size: the cursor in Dimensions, its number picked to type over (on a narrow screen, in the
// drawer, opened first).
watch(() => workspace.dimensionsRequest, async () => {
  if (!wide.value && !workspace.settingsOpen) workspace.toggleSettings();
  await nextTick();
  const field = panel.value?.querySelector('#cols');
  field?.focus();
  field?.select();
}, { flush: 'post' });
// A layer's setting chosen in LAYERS' ⋯ (which picked the layer): its section unfolded and brought into view, its first
// control focused (on a narrow screen, in the drawer, opened first).
watch(() => workspace.settingRequest, async (request) => {
  if (!request) return;
  if (!wide.value && !workspace.settingsOpen) workspace.toggleSettings();
  const id = `layer-setting:${request.ref}`;
  if (isFolded(id)) toggleFold(id);
  await nextTick();
  const body = document.getElementById(`group-${id}`);
  if (!panel.value?.contains(body)) return;
  body.closest('fieldset').scrollIntoView({ block: 'nearest' });
  body.querySelector(FOCUSABLE)?.focus({ preventScroll: true });
}, { flush: 'post' });
function onKeyDown(event) {
  if (event.key !== 'Escape' || event.defaultPrevented || wide.value || !workspace.settingsOpen || ownsKey(event.target, event)) return;
  event.preventDefault();
  event.stopPropagation(); // the drawer's Escape, not also the art's (a selection kept)
  workspace.toggleSettings();
  document.querySelector('nav.workspace-tabs button.menu-btn')?.focus();
}
</script>

<template>
  <aside v-more.bottom ref="panel" class="control-panel" @keydown="onKeyDown">
    <button class="logo" :aria-label="t('about.label')" :title="t('about.label')" @click="workspace.showAboutModal = true"></button>
    <BetaBanner v-if="!ORCA"/>
    <ProjectMenu/><!-- before the lock: an artist in a room still saves and exports -->
    <fieldset class="drawing" :disabled="!!locked" :title="locked" :aria-label="t('panel.groups.drawing')">

      <div class="field" data-help="cols">
        <div class="label-row">
          <div class="label-group"><label for="cols">{{ getSetting('cols').label }}</label><HelpInfo :name="getSetting('cols').label" :text="help('cols')" article="cols" /></div>
          <span class="value">{{ t('panel.charRows', charRowsOf(store.rows)) }}</span>
        </div>
        <div class="row-inputs">
          <input
              type="number"
              id="cols"
              :value="store.cols"
              @input="stepped($event) && setSize($event)"
              @change="setSize($event)"
              @keydown.esc="$event.target.value = store.cols"
              :disabled="!!drawing.someoneInside"
              :title="drawing.someoneInside"
              min="1"
              :max="store.maxCols"
              class="mono"
          >
          <button :title="t('panel.aspectLock')" :aria-pressed="store.aspectLock" :class="{ active: store.aspectLock }" @click="store.setAspectLock(!store.aspectLock)">
            <svg v-if="store.aspectLock" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><path d="M192 288V192A128 128 0 0 1 448 192V288H384V192A64 64 0 0 0 256 192V288ZM176 288H464A48 48 0 0 1 512 336V528A48 48 0 0 1 464 576H176A48 48 0 0 1 128 528V336A48 48 0 0 1 176 288Z"/></svg>
            <svg v-else xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" aria-hidden="true"><path d="M320 288V192A128 128 0 0 1 576 192V256H512V192A64 64 0 0 0 384 192V288ZM112 288H400A48 48 0 0 1 448 336V528A48 48 0 0 1 400 576H112A48 48 0 0 1 64 528V336A48 48 0 0 1 112 288Z"/></svg>
          </button>
          <input
              type="number"
              id="rows"
              :aria-label="t('panel.rowsAria')"
              :value="store.rows"
              @input="stepped($event) && setSize($event)"
              @change="setSize($event)"
              @keydown.esc="$event.target.value = store.rows"
              :disabled="!!drawing.someoneInside"
              :title="drawing.someoneInside"
              min="1"
              :max="store.maxRows"
              class="mono"
          >
        </div>
      </div>

      <div class="field" data-help="renderStyle">
        <div class="label-group"><label for="renderStyle">{{ t('panel.renderStyle.label') }}</label><HelpInfo :name="t('panel.renderStyle.label')" :text="help('renderStyle')" article="renderStyle" /></div>
        <select id="renderStyle" v-model="store.renderStyle">
          <option value="ansi">{{ t('panel.renderStyle.ansi') }}</option>
          <option value="colorAscii">{{ t('panel.renderStyle.colorAscii') }}</option>
          <option value="ascii">{{ t('panel.renderStyle.ascii') }}</option>
        </select>
      </div>

      <FontField/>

      <div class="field" data-help="quantize">
        <div class="label-row">
          <div class="label-group"><label for="quantize">{{ t('panel.quantize.label') }}</label><HelpInfo :name="t('panel.quantize.label')" :text="help('quantize')" article="quantize" /></div>
          <!-- Doesn't take focus, so the open layer keeps the keyboard; data-colors-toggle: it doesn't close the layer first. -->
          <button type="button" class="text palettes" data-colors-toggle :title="t('panel.quantize.palettesTitle')" :aria-label="t('panel.quantize.palettesAria')" @mousedown.prevent @click="openPalettes">{{ t('panel.quantize.palettes') }}</button>
        </div>
        <select id="quantize" v-model="store.quantize">
          <option value="none">{{ t('panel.quantize.none') }}</option>
          <option value="vga">{{ t('panel.quantize.vga') }}</option>
          <option value="cga">{{ t('panel.quantize.cga') }}</option>
          <option value="count">{{ t('panel.quantize.count') }}</option>
          <option value="palette">{{ t('panel.quantize.palette') }}</option>
        </select>
      </div>

      <RangeField v-if="store.quantize === 'count'" :setting="getSetting('colorCount')" v-model="store.colorCount"/>
    </fieldset>

    <template v-for="(group, i) in sections" :key="group.id">
      <!-- Under a folded group its title's line is the separator; Characters, the first, follows Drawing with none. -->
      <hr v-if="i > 0 && !isFolded(sections[i - 1].id)"/>

      <fieldset :class="[group.filter ? 'plugin-filter' : group.setting ? 'layer-setting' : group.id, { folded: isFolded(group.id), dim: dimmed(group) }]" :data-help="group.setting ? 'layer-actions' : group.id === 'effects' || group.filter ? 'image-filters' : null" :disabled="!!lockedFor(group)" :title="lockedFor(group)">
        <legend class="folds">
          <button class="fold" data-help-opens :aria-expanded="!isFolded(group.id)" :aria-controls="`group-${group.id}`" @click="toggleFold(group.id)">
            <svg class="chevron" viewBox="0 0 448 512" aria-hidden="true"><path d="M201.4 342.6c12.5 12.5 32.8 12.5 45.3 0l160-160c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0L224 274.7 86.6 137.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3l160 160z"/></svg>
            <span class="title" :title="group.sub ? `${group.title} ${group.sub}` : group.title">{{ group.title }}<span v-if="group.sub" class="sub">{{ ` ${group.sub}` }}</span></span>
            <span v-if="isFolded(group.id) && onCount(group)" class="on">{{ t('panel.onCount', onCount(group)) }}</span>
            <span v-if="group.chip || group.filter" class="chip">{{ group.chip ?? t('panel.pluginChip') }}</span>
          </button>
          <button v-if="group.sliders" data-help="reset-sliders" :disabled="!!locked" @click="store.resetGroup(group.id)" tabindex="-1">{{ t('panel.reset') }}</button>
          <button v-else-if="group.filter" data-help="reset-sliders" :disabled="!!locked" @click="resetFilter(group.id)" tabindex="-1">{{ t('panel.reset') }}</button>
        </legend>

        <div v-show="!isFolded(group.id)" :id="`group-${group.id}`">
          <template v-if="group.id === 'characters'">
            <p v-if="charsNote" class="note">{{ charsNote }}</p>

            <div class="field" data-help="charChoice">
              <div class="label-group"><label :for="ansi ? 'charChoice' : 'charChoiceAscii'">{{ t('panel.charChoice.label') }}</label><HelpInfo :name="t('panel.charChoice.label')" :text="help(ansi ? 'charChoice' : 'charChoiceAscii')" article="charChoice" /></div>
              <select v-if="ansi" id="charChoice" v-model="own.charChoice">
                <option value="random">{{ t('panel.charChoice.random') }}</option>
                <option value="best">{{ t('panel.charChoice.best') }}</option>
                <option value="shape">{{ t('panel.charChoice.shape') }}</option>
                <option v-for="choice in solverChoices" :key="choice.ref" :value="choice.ref">{{ choice.name }}</option>
                <option v-if="notOffered" :value="notOffered.ref">{{ notOffered.name }}</option>
              </select>
              <select v-else id="charChoiceAscii" v-model="own.charChoiceAscii">
                <option value="weight">{{ store.renderStyle === 'ascii' ? t('panel.charChoice.brightness') : t('panel.charChoice.intensity') }}</option>
                <option value="shape">{{ t('panel.charChoice.shape') }}</option>
                <option v-for="choice in solverChoices" :key="choice.ref" :value="choice.ref">{{ choice.name }}</option>
                <option v-if="notOffered" :value="notOffered.ref">{{ notOffered.name }}</option>
              </select>
            </div>
            <SolverOptions
                v-if="solverInUse" :options="solverInUse.options" :values="ownParams.solverOptions"
                @change="setSolverOptions" @commit="store.commitLayerChars($event)"
            />

            <div class="field" data-help="chars">
              <div class="label-row">
                <div class="label-group"><label for="chars">{{ t('panel.chars.label') }}</label><HelpInfo :name="t('panel.chars.label')" :text="help('chars')" article="chars" /></div>
                <span class="value" :title="charsetName">{{ charsetName }}</span>
              </div>
              <CharsetField v-if="store.renderStyle === 'ansi'" id="chars" v-model="own.chars" :presets="ansiPresets" :font="store.drawingFont"/>
              <CharsetField v-else id="chars" v-model="own.charsAscii" :presets="asciiPresets" :font="store.drawingFont"/>
            </div>

            <div v-if="showSeed" class="field" data-help="seed">
              <div class="label-group"><label for="seed">{{ t('panel.seed.label') }}</label><HelpInfo :name="t('panel.seed.label')" :text="help('seed')" article="seed" /></div>
              <div class="row-inputs">
                <input type="text" id="seed" v-model.lazy="own.seed" :placeholder="t('panel.seed.placeholder')">
                <button @click="store.randomizeSeed(picked)" :title="t('panel.seed.randomize')" :aria-label="t('panel.seed.randomize')">🎲</button>
              </div>
            </div>

            <RangeField v-if="showSolids" :setting="getSetting('solids')" v-model="own.solids" @commit="store.commitLayerChars($event)"/>
            <RangeField v-if="showPatternLight" :setting="getSetting('patternLight')" v-model="own.patternLight" @commit="store.commitLayerChars($event)"/>

            <template v-if="showDither">
              <div class="field" data-help="ditherStyle">
                <div class="label-group"><label for="ditherStyle">{{ t('panel.ditherStyle.label') }}</label><HelpInfo :name="t('panel.ditherStyle.label')" :text="help('ditherStyle')" article="ditherStyle" /></div>
                <select id="ditherStyle" v-model="own.ditherStyle">
                  <option value="floyd">{{ t('panel.ditherStyle.floyd') }}</option>
                  <option value="bayer">{{ t('panel.ditherStyle.bayer') }}</option>
                </select>
              </div>
              <RangeField :setting="getSetting('dither')" v-model="own.dither" @commit="store.commitLayerChars($event)"/>
            </template>

            <div v-if="group.smoothing" class="field" data-help="smoothing">
              <div class="label-group"><label for="smoothing">{{ t('panel.smoothing.label') }}</label><HelpInfo :name="t('panel.smoothing.label')" :text="help('smoothing')" article="smoothing" /></div>
              <select id="smoothing" v-model="store.smoothing">
                <option value="low">{{ t('panel.smoothing.low') }}</option>
                <option value="medium">{{ t('panel.smoothing.medium') }}</option>
                <option value="high">{{ t('panel.smoothing.high') }}</option>
              </select>
            </div>
          </template>

          <template v-else-if="group.filter">
            <p v-if="filterWords(group.filter)" class="note">{{ filterWords(group.filter) }}</p>
            <SolverOptions
                v-if="group.filter.def" :id-prefix="`filter-${group.id}`" :options="group.filter.def.options" :values="group.filter.values"
                @change="setFilter(group.filter, $event)" @commit="store.commitSliders(`filterOptions:${group.id}`, $event)"
            />
          </template>

          <LayerSetting v-else-if="group.setting" :layer-id="picked" :setting-ref="group.setting"/>

          <template v-else>
          <!-- Undoable: each drag, nudge or color pick is one step (setSlider, then commitSliders). -->
          <RangeField
              v-for="slider in group.sliders"
              :key="slider.key"
              :setting="slider"
              :model-value="store[slider.key]"
              @update:model-value="store.setSlider(slider.key, $event)"
              @commit="store.commitSliders(slider.key, $event)"
          >
            <!-- Its colors: Edges' one, Threshold's dark and light. -->
            <input
                v-for="key in [slider.companion ?? []].flat()"
                :key="key"
                type="color"
                :aria-label="getSetting(key).label"
                :title="getSetting(key).label"
                :value="store[key]"
                @input="store.setSlider(key, $event.target.value)"
                @change="store.commitSliders(key)"
            >
          </RangeField>
          </template>
        </div>
      </fieldset>
    </template>

    <p v-if="workspace.pickedLayer === 'base' && !hasRealImage" class="note effects-note">{{ t('panel.effectsNoImage') }}</p>

    <ProjectFooter/>
    <ChoiceDialog
        v-if="sizing"
        :title="t('panel.sizeDialog.title')"
        :sub="t('panel.sizeDialog.warning')"
        :choices="SIZE_CHOICE"
        @choose="answerSize(true)"
        @cancel="answerSize(false)"
    />
  </aside>
</template>

<style scoped src="./textLink.css"></style>
<style scoped>
aside.control-panel {
  display: flex;
  flex-direction: column;
  flex: 0 0 210px;
  gap: 8px;
  max-width: 210px;
  padding: 20px;
  overflow-y: auto;
}

/* The logo opens About: a button with only the picture, no button look. */
button.logo {
  display: block;
  width: 100%;
  padding: 30% 0;
  margin-bottom: 10px;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  user-select: none;
  background-color: transparent;
  background-image: var(--logo);
  background-size: contain;
  background-repeat: no-repeat;
  background-position: center;
}

fieldset {
  margin: 10px 0 0;
  min-width: 0;
  padding: 0;
  border: 0;
}

legend {
  width: 100%;
  padding: 0 0 4px;
  margin: 10px 0 15px 0;
  opacity: 0.8;
  justify-content: space-between;
  align-items: center;
  font-size: var(--ui-11, 11px);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  border-bottom: 1px solid var(--border-subtle);
  color: var(--text);
}

legend button {
  float: right;
  padding: 3px;
  border: none;
  box-shadow: none !important;
  background: transparent;
  font-size: var(--ui-10, 10px);
  color: var(--text-faint);
}

legend button:hover {
  transform: none;
  color: var(--accent-hot);
}

legend span.sub {
  margin-left: 4px;
  font-weight: 400;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text-faint);
}

/* A line under a section's title: what it's about. */
p.note {
  margin: -8px 0 12px;
  font-size: var(--ui-11, 11px);
  font-style: italic;
  color: var(--text-muted);
}

/* Folded, a group is its underlined title (where it was: folding doesn't move it), with no room for sliders under it. */
fieldset.folded legend {
  margin-bottom: 0;
}

/* A foldable group's title: one line, a long layer name in it cut short (the whole of it on hover), Reset beside it. */
legend.folds {
  display: flex;
  gap: 8px;
}

legend.folds button {
  float: none;
  flex-shrink: 0;
}

legend button.fold {
  float: none;
  display: inline-flex;
  flex-shrink: 1;
  min-width: 0;
  align-items: center;
  gap: 6px;
  padding: 0;
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
  color: inherit;
}

legend button.fold span.title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

legend button.fold svg.chevron {
  flex-shrink: 0;
  width: 9px;
  height: 9px;
  fill: currentColor;
  transition: transform 0.15s;
}

legend button.fold[aria-expanded="false"] svg.chevron {
  transform: rotate(-90deg);
}

/* A plugin filter's group: a small PLUGIN chip after its name (a layer setting's names its plugin), and dimmed (its title and options) while it isn't running. */
legend button.fold span.chip {
  flex-shrink: 0;
  padding: 0 4px;
  border: 1px solid var(--border-subtle);
  border-radius: 3px;
  font-size: var(--ui-9, 9px);
  font-weight: 400;
  color: var(--text-faint);
}

fieldset.dim legend span.title,
fieldset.dim .solver-options {
  opacity: 0.5;
}

legend button.fold span.on {
  flex-shrink: 0;
  color: var(--accent-hot);
  text-transform: none;
  letter-spacing: 0;
}

:deep(div.field) {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 10px;
}

:deep(div.label-row) {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}

/* Palettes keeps to one line, and a long label (French's Palette de couleurs) wraps beside it instead. */
button.palettes {
  flex: none;
  white-space: nowrap;
}

:deep(div.row-inputs) {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 4px;
}

:deep(div.row-inputs button) { /* as tall as the fields beside it, whatever the theme's font makes of its glyph */
  width: 38px;
  height: 34px;
  padding: 8px;
  line-height: 1;
  flex-shrink: 0;
}

:deep(div.row-inputs button svg) {
  display: block;
  width: 16px;
  height: 16px;
  margin: auto;
  fill: currentColor;
}

:deep(label) {
  font-size: var(--ui-12, 12px);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--accent-hot);
}

:deep(div.label-group) {
  display: flex;
  align-items: center;
  gap: 6px;
}

:deep(span.value) { /* a long one (a preset's name in a theme's wide font) is cut short, never wider than the panel */
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-family: var(--ui-mono-font-family, "JetBrains Mono", monospace);
  font-size: var(--ui-11, 11px);
  color: var(--text-muted);
  white-space: nowrap;
}

/* The label row shows the value, so the tooltip is gone (display, not visibility: hidden, so it takes no room;
   at a slider's far end it would hang past the row). */
:deep(span.value-tooltip) {
  display: none;
}

@media (max-width: 768px) {
  aside.control-panel {
    height: 100dvh;
  }

  /* A phone's finger covers the label row's value: the tooltip shows while dragging. */
  :deep(span.value-tooltip) {
    display: block;
  }
}
</style>