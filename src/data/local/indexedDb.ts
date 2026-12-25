import { WorkspaceMode } from '../../types/domain.ts';

export const STORE_NAMES = [
  'settings',
  'customers',
  'materials',
  'purchases',
  'products',
  'recipes',
  'orders',
  'payments',
  'expenses',
  'costPresets',
  'auditLogs',
] as const;

export type StoreName = (typeof STORE_NAMES)[number];

const DB_VERSION = 1;

function getDbName(mode: WorkspaceMode): string {
  return mode === WorkspaceMode.DEMO ? 'shiriniyar_demo_v1' : 'shiriniyar_real_v1';
}

// In-memory fallback for unit/integration tests running in Node without IndexedDB
const memoryStores: Record<string, Record<string, Map<string, unknown>>> = {};

function ensureMemoryStore(dbName: string, storeName: StoreName): Map<string, unknown> {
  if (!memoryStores[dbName]) memoryStores[dbName] = {};
  if (!memoryStores[dbName][storeName]) memoryStores[dbName][storeName] = new Map();
  return memoryStores[dbName][storeName];
}

export function clearMemoryStoresForTests(mode?: WorkspaceMode): void {
  if (mode) {
    delete memoryStores[getDbName(mode)];
  } else {
    for (const k of Object.keys(memoryStores)) delete memoryStores[k];
  }
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(mode: WorkspaceMode): Promise<IDBDatabase> {
  const dbName = getDbName(mode);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const storeName of STORE_NAMES) {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: 'id' });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('خطا در باز کردن پایگاه داده محلی'));
  });
}

export async function idbGetAll<T>(mode: WorkspaceMode, storeName: StoreName): Promise<T[]> {
  if (!hasIndexedDb()) {
    const map = ensureMemoryStore(getDbName(mode), storeName);
    return Array.from(map.values()) as T[];
  }
  const db = await openDb(mode);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result ?? []) as T[]);
    req.onerror = () => reject(req.error ?? new Error('خطا در خواندن اطلاعات'));
    tx.oncomplete = () => db.close();
  });
}

export async function idbGetById<T>(mode: WorkspaceMode, storeName: StoreName, id: string): Promise<T | undefined> {
  if (!hasIndexedDb()) {
    const map = ensureMemoryStore(getDbName(mode), storeName);
    return map.get(id) as T | undefined;
  }
  const db = await openDb(mode);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error ?? new Error('خطا در خواندن رکورد'));
    tx.oncomplete = () => db.close();
  });
}

export async function idbPut<T extends { id: string }>(
  mode: WorkspaceMode,
  storeName: StoreName,
  item: T
): Promise<T> {
  if (!hasIndexedDb()) {
    const map = ensureMemoryStore(getDbName(mode), storeName);
    map.set(item.id, structuredClone(item));
    return item;
  }
  const db = await openDb(mode);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(item);
    req.onsuccess = () => resolve(item);
    req.onerror = () => reject(req.error ?? new Error('خطا در ذخیره‌سازی اطلاعات'));
    tx.oncomplete = () => db.close();
  });
}

export async function idbDelete(mode: WorkspaceMode, storeName: StoreName, id: string): Promise<void> {
  if (!hasIndexedDb()) {
    const map = ensureMemoryStore(getDbName(mode), storeName);
    map.delete(id);
    return;
  }
  const db = await openDb(mode);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('خطا در حذف رکورد'));
    tx.oncomplete = () => db.close();
  });
}

/**
 * Replaces all stores in a single atomic IndexedDB readwrite transaction
 * so a failed restore can never leave partial data.
 */
export async function idbReplaceAllAtomic(
  mode: WorkspaceMode,
  payload: Record<StoreName, Array<{ id: string }>>
): Promise<void> {
  if (!hasIndexedDb()) {
    const dbName = getDbName(mode);
    const snapshotPrev = structuredClone(memoryStores[dbName] ?? {});
    try {
      for (const storeName of STORE_NAMES) {
        const map = ensureMemoryStore(dbName, storeName);
        map.clear();
        for (const item of payload[storeName] ?? []) {
          map.set(item.id, structuredClone(item));
        }
      }
    } catch (err) {
      memoryStores[dbName] = snapshotPrev;
      throw err;
    }
    return;
  }

  const db = await openDb(mode);
  return new Promise((resolve, reject) => {
    const tx = db.transaction([...STORE_NAMES], 'readwrite');
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('بازیابی به صورت اتمیک لغو شد و داده‌های قبلی حفظ شدند.'));
    };
    tx.onabort = () => {
      db.close();
      reject(new Error('تراکنش بازیابی متوقف شد؛ هیچ تغییر ناقصی اعمال نشد.'));
    };

    for (const storeName of STORE_NAMES) {
      const store = tx.objectStore(storeName);
      store.clear();
      for (const item of payload[storeName] ?? []) {
        store.put(item);
      }
    }
  });
}
