// A settings file (Settings > Back up, phosphor-settings.json): a person's preferences and keys, to bring to another
// browser or computer. { phosphor: 'settings', format, settings: { key: value }, keys: { mac, other } }. Read here as a
// shape only; what each setting and key may hold is preferences.js's to judge.
export const SETTINGS_FORMAT = 1;

const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
// Each command's keys, kept as lists for the caller to judge; anything else left out.
const half = (v) => (plain(v) ? Object.fromEntries(Object.entries(v).filter(([, keys]) => Array.isArray(keys))) : {});

export function readSettingsFile(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: 'notSettings' };
  }
  if (!plain(data) || data.phosphor !== 'settings' || !Number.isInteger(data.format) || data.format < 1) return { error: 'notSettings' };
  return {
    format: data.format,
    newer: data.format > SETTINGS_FORMAT,
    settings: plain(data.settings) ? data.settings : {},
    keys: { mac: half(data.keys?.mac), other: half(data.keys?.other) },
  };
}

export const settingsFileText = ({ settings, keys }) => `${JSON.stringify({ phosphor: 'settings', format: SETTINGS_FORMAT, settings, keys }, null, 2)}\n`;

// The same value: arrays in order, objects by their keys whatever the order.
export function sameValue(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  if (plain(a) && plain(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && sameValue(a[k], b[k]));
  }
  return Object.is(a, b);
}
