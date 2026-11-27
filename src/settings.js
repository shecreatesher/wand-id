// The "Make it yours" choices, kept in this browser (IndexedDB) so the next
// visit remembers them. Files never leave the computer.
//   { show: 'logo' | 'message', logo: Blob, message: string,
//     shapes: [{ id, svg }], music: Blob, cuts: { bpm, loopStart, loopEnd, reveal } }
// (Older saves had a single `shape` SVG string; myShapes() reads both.)

const DB = 'wand-id', STORE = 'settings', KEY = 'mine';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadSettings() {
  try {
    const db = await open();
    return await new Promise((resolve) => {
      const req = db.transaction(STORE).objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result || {});
      req.onerror = () => resolve({});
    });
  } catch {
    return {};
  }
}

export async function saveSettings(value) {
  try {
    const db = await open();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}

// The person's own shapes, oldest first. Up to MAX_SHAPES are kept.
export const MAX_SHAPES = 6;
export function myShapes(saved) {
  if (Array.isArray(saved.shapes)) return saved.shapes;
  return saved.shape ? [{ id: 'mine', svg: saved.shape }] : [];
}
