// The install question's words, from the manifest and where it came from alone (nothing of its script has run): the
// Settings > Plugins' question and the offer to install a plugin that opens a file (PluginOffer) both say them.
import { shownWords } from '@/plugins/words';
import { t } from '@/i18n';

export const adds = (manifest) => t('plugins.themes', manifest.themes.length);

// What Install adds, counted from the manifest alone: its themes and, with a script, the warning (the script's solvers
// aren't known until it runs, after Install).
export function addsWords(manifest) {
  if (!manifest.script) return t('plugins.install.adds', { adds: adds(manifest) });
  return manifest.themes.length ? t('plugins.install.addsScript', { adds: adds(manifest) }) : t('plugins.install.addsOnlyScript');
}

// Who it's by, and for a listed plugin where it's from: Official, or the listing's repo and path.
export function source({ manifest, listing }) {
  if (listing?.official) return t('plugins.official');
  if (!listing) return t('plugins.by', { author: manifest.author });
  return t('plugins.market.from', { author: manifest.author, source: [listing.repo, listing.path].filter(Boolean).join('/') });
}

// The script warning, for a manifest with a script.
export const warning = (manifest) => (manifest.script ? t('plugins.install.warning') : undefined);

// Settings > Plugins' question: what read or readListed gave ({ manifest, replaces, listing? }).
export function installQuestion(install) {
  const { manifest, replaces } = install;
  const named = { name: shownWords(manifest.name), version: manifest.version };
  return {
    title: replaces ? t('plugins.install.replaceTitle', { ...named, old: replaces.manifest.version }) : t('plugins.install.title', named),
    sub: source(install),
    choices: [{
      id: 'yes', title: replaces ? t('plugins.install.replace') : t('plugins.install.go'), text: addsWords(manifest),
      note: warning(manifest),
    }],
  };
}
