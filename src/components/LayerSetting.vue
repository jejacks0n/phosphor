<script setup>
import { computed, ref, watch } from 'vue';
import { useProjectStore } from '@/store/ProjectStore';
import { usePluginStore } from '@/store/PluginStore';
import { fieldValues } from '@/plugins/solvers.js';
import { layerSettingOn } from '@/tools/pluginTool.js';
import SolverOptions from '@/components/SolverOptions.vue';

// A plugin's setting on a layer (docs/plugins.md, Keeping settings on layers), the body of its section in the settings
// column (ControlPanel): its fields, the record's values or (with none) their defaults, each change written whole by
// putLayerSetting, one undo step (a slider's drag once it commits).
const props = defineProps({
  layerId: { type: String, required: true },
  settingRef: { type: String, required: true },
});
const project = useProjectStore(), plugins = usePluginStore();

// plugins.layerKinds is read so a Reload or Follow file (the script registered again) draws the new fields.
const setting = computed(() => (plugins.layerKinds[props.settingRef], layerSettingOn(project, props.settingRef, props.layerId)));
const edits = ref(null);   // the fields as a slider's drag or typing has them, till it commits
watch(() => [props.layerId, props.settingRef], () => { edits.value = null; });   // another layer's, or another setting's
const shown = computed(() => edits.value ?? fieldValues(setting.value.def, setting.value.record));

// The record as stored with the fields changed, as the Cell data tool's box writes one: a value that no longer fits its
// field stays till that field is changed. Nothing changed (a slider dragged back to where it was) writes nothing, so a
// layer with no record doesn't get an empty one.
function commit() {
  const values = edits.value;
  edits.value = null;
  if (!values) return;
  const { def, record } = setting.value, now = fieldValues(def, record);
  const changed = Object.entries(values).filter(([field, value]) => value !== now[field]);
  if (changed.length) project.putLayerSetting(props.settingRef, props.layerId, { ...record, ...Object.fromEntries(changed) });
}
</script>

<template>
  <SolverOptions
      :options="setting.def.fields" :values="shown" :id-prefix="`layer-setting-${settingRef}`"
      @change="edits = $event" @commit="commit"
  />
</template>
