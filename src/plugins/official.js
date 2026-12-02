// What the official plugins open, read from their manifests at build time (the manifests, never a script), so a file
// of one of those kinds reaches Phosphor, and its offer, with the plugin not installed.
import { openableExtensions } from '@/plugins/formats';

const found = import.meta.glob('/plugins/*/phosphor-plugin.json', { eager: true, import: 'default' });
export const OFFICIAL_OPENS = Object.freeze([...new Set(Object.values(found).flatMap((manifest) => manifest.opens ?? []))].sort());

// The extensions the open picker offers: Phosphor's, an installed format's and the official plugins'.
export const knownExtensions = (plugins) => [...new Set([...openableExtensions(plugins), ...OFFICIAL_OPENS])];
