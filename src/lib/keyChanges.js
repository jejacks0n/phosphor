// The person's own keys: their changes to the command table's (commands.js), kept in this browser. Only the commands
// changed are kept, a platform's apart from the other's ({ mac: { id: keys }, other: { id: keys } }), as the table's
// own keys differ by platform; [] is a command whose keys were all taken away. keysOf reads a command's keys through
// them, and everything that matches a key or names one reads keysOf. A command that isn't here now (a plugin's brush,
// before its plugin loads or with plugins off) keeps its change. Never in a drawing; a room never sees them.
import { useLocalStorage } from '@vueuse/core';
import { isMac } from './keyLabels.js';
import { isKey, keysFor, sameKey } from './keymap.js';

const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const empty = () => ({ mac: {}, other: {} });

// Changes as read back (from storage, from a settings file): each platform's ids with lists, each list's good keys.
export function readKeyChanges(value) {
  const out = empty();
  if (!plain(value)) return out;
  for (const platform of ['mac', 'other']) {
    if (!plain(value[platform])) continue;
    for (const [id, keys] of Object.entries(value[platform])) if (Array.isArray(keys)) out[platform][id] = keys.filter(isKey);
  }
  return out;
}

export const keyChanges = useLocalStorage('phosphor.keys', empty(), {
  serializer: {
    read: (raw) => { try { return readKeyChanges(JSON.parse(raw)); } catch { return empty(); } },
    write: JSON.stringify,
  },
  listenToStorageChanges: false,
  writeDefaults: false,
  onError: () => {}, // storage blocked or full: changes last the visit
});

export const platformOf = (mac = isMac) => (mac ? 'mac' : 'other');

export const keysOf = (command, { mac = isMac, changes = keyChanges.value } = {}) =>
  changes[platformOf(mac)]?.[command.id] ?? keysFor(command.keys ?? [], { mac });

export const isChanged = (id, { mac = isMac, changes = keyChanges.value } = {}) => !!changes[platformOf(mac)] && id in changes[platformOf(mac)];

const written = (platform, half) => { keyChanges.value = { ...keyChanges.value, [platform]: half }; };
const without = (half, id) => Object.fromEntries(Object.entries(half).filter(([each]) => each !== id));

// A command's keys set; keys the same as its defaults are no change.
export function setKeys(command, keys, { mac = isMac } = {}) {
  const platform = platformOf(mac), defaults = keysFor(command.keys ?? [], { mac });
  const half = without(keyChanges.value[platform], command.id);
  const same = keys.length === defaults.length && keys.every((key, i) => sameKey(key, defaults[i]));
  written(platform, same ? half : { ...half, [command.id]: [...keys] });
}

// One command's change taken away, or (no id) every change on this platform.
export function resetKeys(id, { mac = isMac } = {}) {
  const platform = platformOf(mac);
  if (id === undefined) return written(platform, {});
  written(platform, without(keyChanges.value[platform], id));
}
