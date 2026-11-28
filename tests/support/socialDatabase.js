import { vi } from 'vitest';
import { loadKey, forgetKey } from '@/social/keys';

// The browser test files run in parallel in one origin, so they share its IndexedDB. A file that
// deletes a database between its tests would wipe what another file is using, or be blocked by its
// open connection: such a file calls this in beforeEach and gets a copy of its own (of one database, or each of a
// list), and the function that deletes them. Restore the mocks after each test (a second spy would call the first).
export function ownDatabase(shared, name) {
  const open = indexedDB.open.bind(indexedDB), all = [shared].flat();
  const own = (database) => (all.includes(database) ? `${database}-${name}` : database);
  vi.spyOn(indexedDB, 'open').mockImplementation((database, version) => open(own(database), version));
  return () => Promise.all(all.map((database) => new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(own(database));
    req.onsuccess = resolve;
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error(`${database} is still open`));
  })));
}

export const ownSocialDatabase = (name) => ownDatabase('phosphor-social', name);

// A `device` key the browser holds but can't read back: get answers nothing and add says it's taken, until a put
// replaces it. The record is a real one, so add's ConstraintError is the browser's own; only get is faked. Gives the
// public key that can't be read.
export async function plantUnreadableKey() {
  const { publicKey } = await loadKey();
  forgetKey();
  const { get, put } = IDBObjectStore.prototype;
  let unreadable = true;
  vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (key) {
    return get.call(this, unreadable && key === 'device' ? 'nothing' : key);
  });
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args) {
    unreadable = false;
    return put.apply(this, args);
  });
  return publicKey;
}
