import { WorkspaceMode } from '../../types/domain.ts';

export const STORE_NAMES = [
  'settings',
  'customers',
  'materials',
  'purchases',
  'stockAdjustments',
  'products',
  'recipes',
  'orders',
  'payments',
  'expenses',
  'costPresets',
  'auditLogs',
] as const;

export type StoreName = (typeof STORE_NAMES)[number];

export const REAL_DB_NAME = 'shiriniyar_real_v1';
export const DEMO_DB_NAME = 'shiriniyar_demo_v1';

const DB_VERSION = 2;

export function getDbName(mode: WorkspaceMode): string {
  return mode === WorkspaceMode.DEMO ? DEMO_DB_NAME : REAL_DB_NAME;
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

export function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

// Track open connections and active read/write operations on DEMO DB so we can cleanly
// guarantee zero active transactions before deleting `shiriniyar_demo_v1`.
const openDemoConnections = new Set<IDBDatabase>();
let activeDemoOperations = 0;
const demoIdleWaiters: Array<() => void> = [];

function beginDemoOp(mode: WorkspaceMode): void {
  if (mode === WorkspaceMode.DEMO) {
    activeDemoOperations += 1;
  }
}

function endDemoOp(mode: WorkspaceMode): void {
  if (mode === WorkspaceMode.DEMO) {
    activeDemoOperations = Math.max(0, activeDemoOperations - 1);
    if (activeDemoOperations === 0) {
      while (demoIdleWaiters.length > 0) {
        const resolve = demoIdleWaiters.shift();
        resolve?.();
      }
    }
  }
}

async function waitForDemoIdle(timeoutMs = 3000): Promise<void> {
  if (activeDemoOperations === 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      const idx = demoIdleWaiters.indexOf(onIdle);
      if (idx !== -1) demoIdleWaiters.splice(idx, 1);
      reject(new Error('عملیات خواندن یا نوشتن روی پایگاه داده آزمایشی هنوز در حال اجراست. لطفاً چند لحظه بعد دوباره تلاش کنید.'));
    }, timeoutMs);

    const onIdle = () => {
      clearTimeout(timer);
      resolve();
    };
    demoIdleWaiters.push(onIdle);
  });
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
    req.onsuccess = () => {
      const db = req.result;
      if (mode === WorkspaceMode.DEMO) {
        openDemoConnections.add(db);
        const origClose = db.close.bind(db);
        db.close = () => {
          openDemoConnections.delete(db);
          origClose();
        };
        db.onversionchange = () => {
          openDemoConnections.delete(db);
          origClose();
        };
      }
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error('خطا در باز کردن پایگاه داده محلی'));
  });
}

/**
 * Safely deletes ONLY `shiriniyar_demo_v1` using exact `indexedDB.deleteDatabase`.
 * Never enumerates or wipes other databases, and never touches `shiriniyar_real_v1`.
 */
export async function deleteDemoDatabaseOnly(): Promise<void> {
  const targetName: string = DEMO_DB_NAME;
  const realName: string = REAL_DB_NAME;
  if (targetName !== 'shiriniyar_demo_v1' || targetName === realName) {
    throw new Error('خطای امنیتی: هدف حذف باید منحصراً پایگاه داده آزمایشی باشد.');
  }

  await waitForDemoIdle();

  if (!hasIndexedDb()) {
    delete memoryStores[DEMO_DB_NAME];
    return;
  }

  for (const conn of Array.from(openDemoConnections)) {
    try {
      conn.close();
    } catch {
      // ignore close errors on already-closed handles
    }
    openDemoConnections.delete(conn);
  }

  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DEMO_DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () =>
      reject(req.error ?? new Error('خطا در حذف پایگاه داده آزمایشی مرورگر؛ وضعیت تغییر نکرد.'));
    req.onblocked = () =>
      reject(
        new Error(
          'حذف پایگاه داده آزمایشی به دلیل باز بودن در تب یا پنجره دیگر مسدود شد. لطفاً سایر تب‌های شیرینی‌یار را ببندید و دوباره تلاش کنید.'
        )
      );
  });
}

export async function idbGetAll<T>(mode: WorkspaceMode, storeName: StoreName): Promise<T[]> {
  beginDemoOp(mode);
  try {
    if (!hasIndexedDb()) {
      const map = ensureMemoryStore(getDbName(mode), storeName);
      return Array.from(map.values()) as T[];
    }
    const db = await openDb(mode);
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result ?? []) as T[]);
      req.onerror = () => reject(req.error ?? new Error('خطا در خواندن اطلاعات'));
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    });
  } finally {
    endDemoOp(mode);
  }
}

/**
 * Reads all workshop stores in a single IndexedDB connection and a single readonly transaction,
 * avoiding 11 concurrent openDb calls during startup on mobile devices.
 */
export async function idbGetAllStores(
  mode: WorkspaceMode
): Promise<Record<StoreName, unknown[]>> {
  beginDemoOp(mode);
  try {
    if (!hasIndexedDb()) {
      const dbName = getDbName(mode);
      const out = {} as Record<StoreName, unknown[]>;
      for (const storeName of STORE_NAMES) {
        out[storeName] = Array.from(ensureMemoryStore(dbName, storeName).values());
      }
      return out;
    }

    const db = await openDb(mode);
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([...STORE_NAMES], 'readonly');
      const out = {} as Record<StoreName, unknown[]>;
      for (const storeName of STORE_NAMES) {
        out[storeName] = [];
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => {
          out[storeName] = req.result ?? [];
        };
        req.onerror = () => reject(req.error ?? new Error(`خطا در خواندن ${storeName}`));
      }
      tx.oncomplete = () => {
        db.close();
        resolve(out);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('خطا در بارگذاری یکجای اطلاعات'));
      };
      tx.onabort = () => {
        db.close();
        reject(new Error('تراکنش خواندن اطلاعات متوقف شد.'));
      };
    });
  } finally {
    endDemoOp(mode);
  }
}

export async function idbGetById<T>(mode: WorkspaceMode, storeName: StoreName, id: string): Promise<T | undefined> {
  beginDemoOp(mode);
  try {
    if (!hasIndexedDb()) {
      const map = ensureMemoryStore(getDbName(mode), storeName);
      return map.get(id) as T | undefined;
    }
    const db = await openDb(mode);
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error ?? new Error('خطا در خواندن رکورد'));
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    });
  } finally {
    endDemoOp(mode);
  }
}

export async function idbPut<T extends { id: string }>(
  mode: WorkspaceMode,
  storeName: StoreName,
  item: T
): Promise<T> {
  beginDemoOp(mode);
  try {
    if (!hasIndexedDb()) {
      const map = ensureMemoryStore(getDbName(mode), storeName);
      map.set(item.id, structuredClone(item));
      return item;
    }
    const db = await openDb(mode);
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.put(item);
      req.onsuccess = () => resolve(item);
      req.onerror = () => reject(req.error ?? new Error('خطا در ذخیره‌سازی اطلاعات'));
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    });
  } finally {
    endDemoOp(mode);
  }
}

export async function idbDelete(mode: WorkspaceMode, storeName: StoreName, id: string): Promise<void> {
  beginDemoOp(mode);
  try {
    if (!hasIndexedDb()) {
      const map = ensureMemoryStore(getDbName(mode), storeName);
      map.delete(id);
      return;
    }
    const db = await openDb(mode);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('خطا در حذف رکورد'));
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    });
  } finally {
    endDemoOp(mode);
  }
}

/**
 * Replaces all stores in a single atomic IndexedDB readwrite transaction
 * so a failed restore can never leave partial data.
 */
export async function idbReplaceAllAtomic(
  mode: WorkspaceMode,
  payload: Record<StoreName, Array<{ id: string }>>
): Promise<void> {
  beginDemoOp(mode);
  try {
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
    await new Promise<void>((resolve, reject) => {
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
  } finally {
    endDemoOp(mode);
  }
}
