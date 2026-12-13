<script setup>
import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';
import ToggleGroup from '@/components/ToggleGroup.vue';
import BackupSettings from '@/components/settings/BackupSettings.vue';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { usePluginStore } from '@/store/PluginStore';
import { SUPPORTED_LOCALES, locale, setLocale } from '@/i18n';
import { TOAST_TIMES, toastTime } from '@/composables/useToast';

// Settings > General: the preferences the app already keeps, in one place (the language and the theme are here alone),
// and how long a toast stays. Each is written where the app keeps it, as it changes. Import/export, last, saves them all.
const { t } = useI18n();
const workspace = useWorkspaceStore();
const { theme } = storeToRefs(workspace);
const plugins = usePluginStore();

const one = (keys, on) => Object.fromEntries(keys.map((key) => [key, key === on]));
const lit = (choice) => Object.keys(choice).find((key) => choice[key]);

const THEMES = ['dark', 'light', 'system'];
// A moon, a sun and a computer's display, before their words.
const THEME_ICONS = {
  dark: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-64 -64 640 640"><path d="M256 0C114.6 0 0 114.6 0 256S114.6 512 256 512c68.8 0 131.3-27.2 177.3-71.4 7.3-7 9.4-17.9 5.3-27.1s-13.7-14.9-23.8-14.1c-4.9 .4-9.8 .6-14.8 .6-101.6 0-184-82.4-184-184 0-72.1 41.5-134.6 102.1-164.8 9.1-4.5 14.3-14.3 13.1-24.4S322.6 8.5 312.7 6.3C294.4 2.2 275.4 0 256 0z"/></svg>',
  light: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-32 -64 640 640"><path d="M288-32c8.4 0 16.3 4.4 20.6 11.7L364.1 72.3 468.9 46c8.2-2 16.9 .4 22.8 6.3S500 67 498 75.1l-26.3 104.7 92.7 55.5c7.2 4.3 11.7 12.2 11.7 20.6s-4.4 16.3-11.7 20.6L471.7 332.1 498 436.8c2 8.2-.4 16.9-6.3 22.8S477 468 468.9 466l-104.7-26.3-55.5 92.7c-4.3 7.2-12.2 11.7-20.6 11.7s-16.3-4.4-20.6-11.7L211.9 439.7 107.2 466c-8.2 2-16.8-.4-22.8-6.3S76 445 78 436.8l26.2-104.7-92.6-55.5C4.4 272.2 0 264.4 0 256s4.4-16.3 11.7-20.6L104.3 179.9 78 75.1c-2-8.2 .3-16.8 6.3-22.8S99 44 107.2 46l104.7 26.2 55.5-92.6 1.8-2.6c4.5-5.7 11.4-9.1 18.8-9.1zm0 144a144 144 0 1 0 0 288 144 144 0 1 0 0-288zm0 240a96 96 0 1 1 0-192 96 96 0 1 1 0 192z"/></svg>',
  system: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-64 -64 640 640"><path d="M64 32C28.7 32 0 60.7 0 96L0 352c0 35.3 28.7 64 64 64l144 0-16 48-72 0c-13.3 0-24 10.7-24 24s10.7 24 24 24l272 0c13.3 0 24-10.7 24-24s-10.7-24-24-24l-72 0-16-48 144 0c35.3 0 64-28.7 64-64l0-256c0-35.3-28.7-64-64-64L64 32zM96 96l320 0c17.7 0 32 14.3 32 32l0 160c0 17.7-14.3 32-32 32L96 320c-17.7 0-32-14.3-32-32l0-160c0-17.7 14.3-32 32-32z"/></svg>',
};

const themeOptions = computed(() => THEMES.map((key) => ({ key, label: t(`tabs.themes.${key}`), icon: THEME_ICONS[key] })));
const pluginTheme = computed(() => (plugins.themes.some(({ ref }) => ref === theme.value) ? theme.value : ''));

const toastOptions = computed(() => TOAST_TIMES.map((n) => ({ key: String(n), label: n ? t('preferences.general.seconds', { n }) : t('preferences.general.untilClicked') })));
</script>

<template>
  <dl class="general" data-help="general-settings">
    <dt><label for="settings-language">{{ t('preferences.general.language') }}</label></dt>
    <dd>
      <select id="settings-language" :value="locale" @change="setLocale($event.target.value)">
        <option v-for="item in SUPPORTED_LOCALES" :key="item.code" :value="item.code">{{ item.label }}</option>
      </select>
    </dd>
    <dt>{{ t('preferences.general.theme') }}</dt>
    <dd class="theme"><!-- the plugins' themes after the app's own, with one installed -->
      <ToggleGroup single :model-value="one(THEMES, theme)" :options="themeOptions" :label="t('preferences.general.theme')" @update:model-value="theme = lit($event)"/>
      <select v-if="plugins.themes.length" data-help="plugin-themes" :value="pluginTheme" :aria-label="t('tabs.pluginThemesAria')" @change="theme = $event.target.value">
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
    <dd class="tone">
      <label class="choice"><input v-model="workspace.chatTone" type="checkbox"> {{ t('preferences.general.chatToneLabel') }}</label>
      <span class="hint">{{ t('preferences.general.chatToneHint') }}</span>
    </dd>
    <dt>{{ t('preferences.general.touch') }}</dt>
    <dd class="touch">
      <label class="choice"><input v-model="workspace.touchButton" type="checkbox"> {{ t('preferences.general.touchButton') }}</label>
      <span class="hint">{{ t('preferences.general.touchButtonHint') }}</span>
    </dd>
    <dt class="backup" data-help="settings-backup">{{ t('preferences.general.backup') }}</dt>
    <dd class="backup" data-help="settings-backup"><BackupSettings/></dd>
  </dl>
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
dd.toasts,
dd.tone,
dd.touch {
  flex-wrap: wrap;
  gap: 8px 12px;
}
span.hint {
  color: var(--text-muted);
}
dd.toasts span.hint { /* under the buttons, not beside them */
  flex-basis: 100%;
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
dl.general > dt.backup { /* level with the buttons, over the words under them */
  align-items: flex-start;
  padding-top: 20px;
}label.choice {
  display: flex;
  gap: 6px;
  align-items: center;
}
@media (max-width: 700px) {
  dl.general {
    grid-template-columns: 1fr;
  }
  dl.general > dt {
    padding-bottom: 0;
    border-bottom: 0;
  }
  dl.general > dt.backup {
    padding-top: 10px;
  }
}
</style>
