// The extensions a plugin may name: a format's (script.js) and a manifest's opens (manifest.js), which says before its
// script runs what its formats open. No imports from the app: scripts/plugin-list.mjs reads manifests in plain Node.

// An extension Phosphor opens other than as a text art file, and the two it reads by their own readers before any format
// is asked: no format may name them.
export const RESERVED_EXTENSIONS = Object.freeze(['pho', 'phosphor', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif', 'svg', 'xb', 'bin']);
const EXTENSION = /^[a-z0-9]{1,10}$/;
export const goodExtension = (ext) => typeof ext === 'string' && EXTENSION.test(ext) && !RESERVED_EXTENSIONS.includes(ext);

// Whether a manifest's opens is, as a set, the extensions of its script's formats that read: null when it is, else the
// first extension missing from opens ({ missing }) or the first in it that nothing reads ({ extra }).
export function opensMismatch(opens, formats) {
  const read = new Set(formats.filter((def) => def.read).flatMap((def) => def.extensions));
  const missing = [...read].find((ext) => !opens.includes(ext));
  if (missing !== undefined) return { missing };
  const extra = opens.find((ext) => !read.has(ext));
  return extra === undefined ? null : { extra };
}
