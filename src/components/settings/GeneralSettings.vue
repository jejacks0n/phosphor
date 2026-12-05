<script setup>
import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';
import ToggleGroup from '@/components/ToggleGroup.vue';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { usePluginStore } from '@/store/PluginStore';
import { SUPPORTED_LOCALES, locale, setLocale } from '@/i18n';
import { TOAST_TIMES, toastTime } from '@/composables/useToast';

// Settings > General: the preferences the app already keeps, in one place (the language and theme are the panel foot's
// too), and how long a toast stays. Each is written where the app keeps it, as it changes.
const { t } = useI18n();
const workspace = useWorkspaceStore();
const { theme } = storeToRefs(workspace);
const plugins = usePluginStore();

const one = (keys, on) => Object.fromEntries(keys.map((key) => [key, key === on]));
const lit = (choice) => Object.keys(choice).find((key) => choice[key]);

const THEMES = ['dark', 'light', 'system'];
const themeOptions = computed(() => THEMES.map((key) => ({ key, label: t(`tabs.themes.${key}`) })));
const pluginTheme = computed(() => (plugins.themes.some(({ ref }) => ref === theme.value) ? theme.value : ''));

const toastOptions = computed(() => TOAST_TIMES.map((n) => ({ key: String(n), label: n ? t('preferences.general.seconds', { n }) : t('preferences.general.untilClicked') })));

const openPlugins = () => { workspace.pluginsOpen = true; }; // over Settings, which is there again when it closes
</script>

<template>
  <dl class="general">
    <dt><label for="settings-language">{{ t('preferences.general.language') }}</label></dt>
    <dd>
      <select id="settings-language" :value="locale" @change="setLocale($event.target.value)">
        <option v-for="item in SUPPORTED_LOCALES" :key="item.code" :value="item.code">{{ item.label }}</option>
      </select>
    </dd>
    <dt>{{ t('preferences.general.theme') }}</dt>
    <dd class="theme"><!-- the plugins' themes after the app's own, with one installed -->
      <ToggleGroup single :model-value="one(THEMES, theme)" :options="themeOptions" :label="t('preferences.general.theme')" @update:model-value="theme = lit($event)"/>
      <select v-if="plugins.themes.length" :value="pluginTheme" :aria-label="t('tabs.pluginThemesAria')" @change="theme = $event.target.value">
        <option value="" disabled hidden>{{ t('preferences.general.installedThemes') }}</option>
        <option v-for="item in plugins.themes" :key="item.ref" :value="item.ref">{{ item.name }}</option>
      </select>
    </dd>
    <dt>{{ t('preferences.general.toasts') }}</dt>
    <dd class="toasts">
      <ToggleGroup single :model-value="one(TOAST_TIMES.map(String), String(toastTime))" :options="toastOptions" :label="t('preferences.general.toasts')"
          @update:model-value="toastTime = Number(lit($event))"/>
      <span class="hint">{{ t('preferences.general.toastsHint') }}</span>
    </dd>
    <dt>{{ t('preferences.general.chatTone') }}</dt>
    <dd><label class="choice"><input v-model="workspace.chatTone" type="checkbox"> {{ t('preferences.general.chatToneLabel') }}</label></dd>
    <dt>{{ t('preferences.general.saving') }}</dt>
    <dd><label class="choice"><input v-model="workspace.saveForTerminal" type="checkbox"> {{ t('save.forTerminal') }}</label></dd>
    <dt>{{ t('preferences.general.plugins') }}</dt>
    <dd><button type="button" @click="openPlugins">{{ t('menu.plugins') }}</button></dd>
  </dl>
  <p class="kept">{{ t('preferences.general.kept') }}</p>
</template>

<style scoped>
/* A label column and a control column; a phone's narrow window puts each label over its control. */
dl.general {
  display: grid;
  grid-template-columns: minmax(140px, 30%) 1fr;
  margin: 0;
}
dl.general > dt,
dl.general > dd {
  margin: 0;
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
}
dl.general > dt {
  font-size: var(--ui-11, 11px);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--accent);
}
dl.general > dt,
dl.general > dd { /* a row's label and control as tall as each other, so its line runs straight across */
  display: flex;
  align-items: center;
}
dd.theme {
  flex-wrap: wrap;
  gap: 8px;
}
dd.toasts {
  flex-wrap: wrap;
  gap: 8px 12px;
}
span.hint {
  color: var(--text-muted);
}
/* A row of buttons as tall as a field (34px), the theme's beside Installed themes… and the toasts' alike. */
dl.general .toggle-group {
  height: 34px;
}
dd.theme select {
  flex: 1 1 12em;
  width: auto;
}
dl.general select {
  width: 100%;
}
label.choice {
  display: flex;
  gap: 6px;
  align-items: center;
}
p.kept {
  margin: 12px 0 0;
  color: var(--text-muted);
}
@media (max-width: 700px) {
  dl.general {
    grid-template-columns: 1fr;
  }
  dl.general > dt {
    padding-bottom: 0;
    border-bottom: 0;
  }
}
</style>
