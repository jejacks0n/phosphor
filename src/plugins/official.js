// What the official plugins open, read from their manifests at build time (their extensions only, by a virtual module in vite.config.js), so a file
// of one of those kinds reaches Phosphor, and its offer, with the plugin not installed.
import { openableExtensions } from '@/plugins/formats';

import opens from 'virtual:official-opens';

export const OFFICIAL_OPENS = Object.freeze([...opens]);

// The extensions the open picker offers: Phosphor's, an installed format's and the official plugins'.
export const knownExtensions = (plugins) => [...new Set([...openableExtensions(plugins), ...OFFICIAL_OPENS])];
