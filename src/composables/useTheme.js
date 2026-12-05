// The theme on <html>, for global.css: the one picked (with System the computer's, following a change), a plugin's as
// its base, its colors and its fonts. A plugin theme shown is kept in localStorage, so index.html paints it before the app starts
// next time; a plugin this tab hasn't loaded (another tab installed it) is looked for once. A theme previewed
// (workspace.themePreview) shows over it and is never kept, so a reload comes back in the theme kept; it goes when its
// plugin's theme does (turned off or removed).
import { watch, watchEffect } from 'vue';
import { useMediaQuery } from '@vueuse/core';
import { THEME_CACHE_KEY, applyTheme, isPluginTheme, pluginOfTheme, readThemeCache, resolveTheme } from '@/plugins/themes';
import { usePluginStore } from '@/store/PluginStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';

const storage = (use) => { try { return use(localStorage); } catch { return null; } }; // no storage: nothing kept

export function useTheme() {
  const workspace = useWorkspaceStore(), plugins = usePluginStore();
  const prefersLight = useMediaQuery('(prefers-color-scheme: light)');
  const loaded = plugins.load();

  watchEffect(() => {
    const previewing = !!workspace.themePreview;
    const value = workspace.themePreview ?? workspace.theme;
    const cached = readThemeCache(storage((s) => s.getItem(THEME_CACHE_KEY)));
    const shown = resolveTheme(value, { themes: plugins.themes, prefersLight: prefersLight.value, cached, off: plugins.off });
    applyTheme(document.documentElement, shown);
    if (plugins.off || previewing) return;
    if (!isPluginTheme(value)) storage((s) => s.removeItem(THEME_CACHE_KEY));
    else if (shown.known) storage((s) => s.setItem(THEME_CACHE_KEY, JSON.stringify({ theme: value, base: shown.base, colors: shown.colors, fonts: shown.fonts })));
  });

  watch(() => workspace.themePreview && !plugins.themes.some(({ ref }) => ref === workspace.themePreview), (gone) => {
    if (gone) workspace.themePreview = null;
  });

  const lookedFor = new Set();
  watch(() => workspace.theme, async (value) => {
    await loaded;
    const id = pluginOfTheme(value);
    if (!id || lookedFor.has(value) || plugins.plugins.some((plugin) => plugin.id === id)) return;
    lookedFor.add(value);
    await plugins.load();
  }, { immediate: true });
}
