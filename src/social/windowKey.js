// A desktop window's identity in rooms. One window at a time holds the computer's key (keys.js); any other
// window makes a key of its own, kept in sessionStorage so it lives through a reload and goes with the window.
import { toBase64url } from './base64url.js';
import { loadKey } from './keys.js';

export const DEVICE_LOCK = 'phosphor-device-key';
export const WINDOW_KEY = 'phosphor-window-key';

const ED25519 = { name: 'Ed25519' };

const kept = (storage) => {
  try {
    return JSON.parse(storage.getItem(WINDOW_KEY));
  } catch {
    return null;
  }
};

const keep = (storage, record) => {
  try {
    storage.setItem(WINDOW_KEY, JSON.stringify(record));
  } catch { /* no storage: the key lasts until the next reload */ }
};

// The computer's key's lock, if this window now holds it (until the window goes, or calls what this gives), or null.
const takeDeviceLock = (locks) => new Promise((resolve) => {
  locks.request(DEVICE_LOCK, { ifAvailable: true }, (lock) => {
    if (!lock) return resolve(null);
    return new Promise((release) => resolve(release));
  }).catch(() => resolve(null));
});

async function ownKey(storage) {
  const record = kept(storage);
  if (record?.jwk) {
    try {
      const privateKey = await crypto.subtle.importKey('jwk', record.jwk, ED25519, false, ['sign']);
      return { privateKey, publicKey: record.publicKey };
    } catch { /* what was kept doesn't import: make a new one */ }
  }
  // Extractable, unlike the computer's key, so it can be kept across a reload: it's this window's alone and goes with it.
  const pair = await crypto.subtle.generateKey(ED25519, true, ['sign', 'verify']);
  const publicKey = toBase64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  keep(storage, { jwk, publicKey });
  return { privateKey: pair.privateKey, publicKey };
}

// { privateKey, publicKey } as loadKey gives.
export async function windowKey({ deviceKey = loadKey, locks = navigator.locks, storage = sessionStorage } = {}) {
  if (!locks) return deviceKey();
  if (kept(storage)?.jwk) return ownKey(storage);
  // ponytail: a reload races any window booting at that moment for the computer's key; the loser makes its own key
  const release = await takeDeviceLock(locks);
  if (release) {
    keep(storage, { device: true });
    // No key this time: the lock is let go, or the next try would find it held and make the window a key of its own.
    return deviceKey().catch((error) => {
      release();
      throw error;
    });
  }
  return ownKey(storage);
}
