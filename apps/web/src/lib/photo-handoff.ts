/**
 * IndexedDB handoff of a still blob from the editor → /photo.
 */

const DB_NAME = "video-studio-photo-handoff";
const DB_VERSION = 1;
const STORE = "stills";
const KEY = "pending";

export type PhotoHandoffMeta = {
  projectId?: string | null;
  projectName?: string | null;
  projectWidth?: number | null;
  projectHeight?: number | null;
  timeSec?: number | null;
  source: "editor_frame" | "upload" | "asset";
  createdAt: number;
};

type HandoffRecord = PhotoHandoffMeta & {
  blob: Blob;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };
  });
}

export async function writePhotoHandoff(
  blob: Blob,
  meta: Omit<PhotoHandoffMeta, "createdAt"> & { createdAt?: number },
): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const record: HandoffRecord = {
        ...meta,
        createdAt: meta.createdAt ?? Date.now(),
        blob,
      };
      tx.objectStore(STORE).put(record, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("handoff write failed"));
    });
  } finally {
    db.close();
  }
}

export async function consumePhotoHandoff(): Promise<HandoffRecord | null> {
  const db = await openDb();
  try {
    const record = await new Promise<HandoffRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const getReq = store.get(KEY);
      getReq.onsuccess = () => {
        const value = (getReq.result as HandoffRecord | undefined) ?? null;
        if (value) store.delete(KEY);
        resolve(value);
      };
      getReq.onerror = () =>
        reject(getReq.error ?? new Error("handoff read failed"));
    });
    return record;
  } finally {
    db.close();
  }
}

export async function clearPhotoHandoff(): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("handoff clear failed"));
    });
  } finally {
    db.close();
  }
}
