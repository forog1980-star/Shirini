import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  testFirestoreConnection,
} from './firebaseClient.ts';
import type { SnapshotAllData } from '../data/repositories/workshopRepository.ts';
import {
  AuditLogEntry,
  CostPreset,
  Customer,
  Material,
  MaterialPurchase,
  Order,
  Payment,
  Product,
  Recipe,
  StockAdjustment,
  UserRole,
  WorkshopExpense,
  WorkshopSettings,
} from '../types/domain.ts';

export const CLOUD_WORKSHOP_STORAGE_KEY = 'shiriniyar_cloud_workshop_id';
export const CLOUD_LAST_SYNC_KEY = 'shiriniyar_cloud_last_sync_at';

const SYNC_COLLECTIONS = [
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

export type SyncCollectionName = (typeof SYNC_COLLECTIONS)[number];

export interface CloudWorkshopMember {
  userId: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: 'ACTIVE' | 'PENDING' | 'REVOKED';
}

export interface CloudWorkshopInfo {
  id: string;
  name: string;
  ownerId: string;
}

/** Recursively removes undefined values so Firestore never rejects optional fields. */
function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeWorkshopId(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
}

export function getSavedCloudWorkshopId(): string {
  if (typeof localStorage === 'undefined') return '';
  return sanitizeWorkshopId(localStorage.getItem(CLOUD_WORKSHOP_STORAGE_KEY) ?? '');
}

export function setSavedCloudWorkshopId(id: string): void {
  if (typeof localStorage === 'undefined') return;
  const clean = sanitizeWorkshopId(id);
  if (clean) {
    localStorage.setItem(CLOUD_WORKSHOP_STORAGE_KEY, clean);
  } else {
    localStorage.removeItem(CLOUD_WORKSHOP_STORAGE_KEY);
  }
}

export function getSavedLastSyncAt(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem(CLOUD_LAST_SYNC_KEY);
}

export function subscribeAuthState(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGoogleForSync(): Promise<User> {
  await testFirestoreConnection();
  const result = await signInWithPopup(auth, googleProvider);
  await ensureUserProfile(result.user);
  return result.user;
}

export async function signOutFromCloudSync(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserProfile(
  user: User,
  defaultWorkshopId?: string
): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const payload: Record<string, unknown> = {
      uid: user.uid,
      email: (user.email ?? 'unknown@example.com').slice(0, 254),
      displayName: (user.displayName || user.email?.split('@')[0] || 'کاربر شیرینی‌یار').slice(
        0,
        120
      ),
      updatedAt: serverTimestamp(),
    };
    if (defaultWorkshopId !== undefined) {
      payload.defaultWorkshopId = sanitizeWorkshopId(defaultWorkshopId);
    }
    const existing = await getDoc(doc(db, 'users', user.uid));
    if (existing.exists()) {
      const updatePayload: Record<string, unknown> = {
        email: payload.email,
        displayName: payload.displayName,
        updatedAt: serverTimestamp(),
      };
      if (defaultWorkshopId !== undefined) {
        updatePayload.defaultWorkshopId = payload.defaultWorkshopId;
      }
      await updateDoc(doc(db, 'users', user.uid), updatePayload);
    } else {
      await setDoc(doc(db, 'users', user.uid), payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserDefaultWorkshopId(uid: string): Promise<string> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const data = snap.data();
      return typeof data.defaultWorkshopId === 'string'
        ? sanitizeWorkshopId(data.defaultWorkshopId)
        : '';
    }
    return '';
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Atomically creates a shared workshop root and the owner's ACTIVE ADMIN membership.
 */
export async function createCloudWorkshop(
  user: User,
  workshopName: string
): Promise<CloudWorkshopInfo> {
  const cleanName = (workshopName.trim() || 'کارگاه شیرینی‌یار').slice(0, 160);
  const workshopId = `ws_${user.uid.slice(0, 8)}_${Date.now().toString(36)}`;
  const batch = writeBatch(db);

  batch.set(doc(db, 'workshops', workshopId), {
    id: workshopId,
    name: cleanName,
    ownerId: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'workshops', workshopId, 'members', user.uid), {
    userId: user.uid,
    email: (user.email ?? 'owner@example.com').slice(0, 254),
    displayName: (user.displayName || 'مدیر کارگاه').slice(0, 120),
    role: UserRole.ADMIN,
    status: 'ACTIVE',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await ensureUserProfile(user, workshopId);
    setSavedCloudWorkshopId(workshopId);
    return { id: workshopId, name: cleanName, ownerId: user.uid };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workshops/${workshopId}`);
  }
}

export async function requestJoinWorkshop(user: User, rawWorkshopId: string): Promise<void> {
  const workshopId = sanitizeWorkshopId(rawWorkshopId);
  if (!workshopId) {
    throw new Error('کد کارگاه ابری نامعتبر است.');
  }
  const memberPath = `workshops/${workshopId}/members/${user.uid}`;
  try {
    const existing = await getDoc(doc(db, 'workshops', workshopId, 'members', user.uid));
    if (existing.exists()) {
      setSavedCloudWorkshopId(workshopId);
      await ensureUserProfile(user, workshopId);
      return;
    }
    await setDoc(doc(db, 'workshops', workshopId, 'members', user.uid), {
      userId: user.uid,
      email: (user.email ?? 'staff@example.com').slice(0, 254),
      displayName: (user.displayName || user.email?.split('@')[0] || 'کارمند کارگاه').slice(
        0,
        120
      ),
      role: UserRole.STAFF,
      status: 'PENDING',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setSavedCloudWorkshopId(workshopId);
    await ensureUserProfile(user, workshopId);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, memberPath);
  }
}

export async function loadMyMembership(
  workshopIdRaw: string,
  uid: string
): Promise<CloudWorkshopMember | null> {
  const workshopId = sanitizeWorkshopId(workshopIdRaw);
  if (!workshopId) return null;
  const path = `workshops/${workshopId}/members/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'workshops', workshopId, 'members', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      userId: String(d.userId),
      email: String(d.email ?? ''),
      displayName: String(d.displayName ?? ''),
      role: d.role as UserRole,
      status: d.status as CloudWorkshopMember['status'],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listWorkshopMembers(
  workshopIdRaw: string
): Promise<CloudWorkshopMember[]> {
  const workshopId = sanitizeWorkshopId(workshopIdRaw);
  if (!workshopId) return [];
  const path = `workshops/${workshopId}/members`;
  try {
    const q = query(collection(db, 'workshops', workshopId, 'members'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        userId: String(data.userId),
        email: String(data.email ?? ''),
        displayName: String(data.displayName ?? ''),
        role: data.role as UserRole,
        status: data.status as CloudWorkshopMember['status'],
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateWorkshopMemberAccess(
  workshopIdRaw: string,
  member: CloudWorkshopMember,
  nextRole: UserRole,
  nextStatus: CloudWorkshopMember['status']
): Promise<void> {
  const workshopId = sanitizeWorkshopId(workshopIdRaw);
  if (!workshopId) return;
  const path = `workshops/${workshopId}/members/${member.userId}`;
  try {
    await updateDoc(doc(db, 'workshops', workshopId, 'members', member.userId), {
      email: member.email.slice(0, 254),
      displayName: (member.displayName || 'کاربر').slice(0, 120),
      role: nextRole,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function buildSafeSettingsPayload(settings: WorkshopSettings, uid: string) {
  return {
    id: 'workshop_settings',
    workshopName: (settings.workshopName || 'کارگاه شیرینی‌یار').slice(0, 160),
    phone: (settings.phone ?? '').slice(0, 60),
    address: (settings.address ?? '').slice(0, 400),
    currencyDisplay: settings.currencyDisplay,
    defaultPricingMethod: settings.defaultPricingMethod,
    defaultOverheadMethod: settings.defaultOverheadMethod,
    defaultOverheadValue: String(settings.defaultOverheadValue ?? '0').slice(0, 40),
    defaultMaterialPriceMethod: settings.defaultMaterialPriceMethod,
    priceRoundingStep: settings.priceRoundingStep,
    defaultTargetMarkupPercent: String(settings.defaultTargetMarkupPercent ?? '0').slice(0, 40),
    defaultTargetMarginPercent: String(settings.defaultTargetMarginPercent ?? '0').slice(0, 40),
    syncedByUid: uid,
    updatedAt: serverTimestamp(),
  };
}

/**
 * Pushes local workshop data to Firestore in chunked batches (excludes local secrets & base64 logos).
 */
export async function pushWorkshopToCloud(
  workshopIdRaw: string,
  data: SnapshotAllData,
  role: UserRole = UserRole.ADMIN
): Promise<{ pushedCount: number; syncedAt: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('ابتدا با حساب گوگل وارد شوید.');
  const workshopId = sanitizeWorkshopId(workshopIdRaw);
  if (!workshopId) throw new Error('کد کارگاه ابری نامعتبر است.');

  const writes: Array<{ ref: ReturnType<typeof doc>; payload: Record<string, unknown> }> = [];

  if (role === UserRole.ADMIN) {
    writes.push({
      ref: doc(db, 'workshops', workshopId, 'settings', 'workshop_settings'),
      payload: buildSafeSettingsPayload(data.settings, user.uid),
    });
  }

  const allowedCollections: SyncCollectionName[] =
    role === UserRole.ADMIN
      ? [...SYNC_COLLECTIONS]
      : role === UserRole.CASHIER
      ? ['customers', 'orders', 'payments', 'auditLogs']
      : ['materials', 'stockAdjustments', 'products', 'recipes', 'orders', 'auditLogs'];

  for (const colName of allowedCollections) {
    const items = (data[colName] ?? []) as Array<{ id: string }>;
    // Keep auditLogs push bounded to latest 100 entries for quota efficiency
    const boundedItems = colName === 'auditLogs' ? items.slice(0, 100) : items.slice(0, 500);
    for (const item of boundedItems) {
      const cleanId = sanitizeWorkshopId(item.id);
      if (!cleanId) continue;
      writes.push({
        ref: doc(db, 'workshops', workshopId, colName, cleanId),
        payload: {
          id: cleanId,
          workshopId,
          entity: stripUndefinedDeep(item) as Record<string, unknown>,
          syncedByUid: user.uid,
          updatedAt: serverTimestamp(),
        },
      });
    }
  }

  try {
    const CHUNK_SIZE = 350;
    for (let i = 0; i < writes.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const w of writes.slice(i, i + CHUNK_SIZE)) {
        batch.set(w.ref, w.payload);
      }
      await batch.commit();
    }
    const syncedAt = new Date().toISOString();
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CLOUD_LAST_SYNC_KEY, syncedAt);
    }
    return { pushedCount: writes.length, syncedAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workshops/${workshopId}`);
  }
}

export interface PulledCloudWorkshopData {
  settingsPatch: Partial<WorkshopSettings> | null;
  customers: Customer[];
  materials: Material[];
  purchases: MaterialPurchase[];
  stockAdjustments: StockAdjustment[];
  products: Product[];
  recipes: Recipe[];
  orders: Order[];
  payments: Payment[];
  expenses: WorkshopExpense[];
  costPresets: CostPreset[];
  auditLogs: AuditLogEntry[];
  syncedAt: string;
}

/**
 * Pulls latest shared workshop collections from Firestore using bounded, scoped queries.
 */
export async function pullWorkshopFromCloud(
  workshopIdRaw: string
): Promise<PulledCloudWorkshopData> {
  const user = auth.currentUser;
  if (!user) throw new Error('ابتدا با حساب گوگل وارد شوید.');
  const workshopId = sanitizeWorkshopId(workshopIdRaw);
  if (!workshopId) throw new Error('کد کارگاه ابری نامعتبر است.');

  let settingsPatch: Partial<WorkshopSettings> | null = null;
  try {
    const sSnap = await getDoc(doc(db, 'workshops', workshopId, 'settings', 'workshop_settings'));
    if (sSnap.exists()) {
      const sd = sSnap.data();
      settingsPatch = {
        workshopName: typeof sd.workshopName === 'string' ? sd.workshopName : undefined,
        phone: typeof sd.phone === 'string' ? sd.phone : undefined,
        address: typeof sd.address === 'string' ? sd.address : undefined,
        currencyDisplay: sd.currencyDisplay,
        defaultPricingMethod: sd.defaultPricingMethod,
        defaultOverheadMethod: sd.defaultOverheadMethod,
        defaultOverheadValue: sd.defaultOverheadValue,
        defaultMaterialPriceMethod: sd.defaultMaterialPriceMethod,
        priceRoundingStep: sd.priceRoundingStep,
        defaultTargetMarkupPercent: sd.defaultTargetMarkupPercent,
        defaultTargetMarginPercent: sd.defaultTargetMarginPercent,
      };
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.GET,
      `workshops/${workshopId}/settings/workshop_settings`
    );
  }

  const readCol = async <T,>(colName: SyncCollectionName): Promise<T[]> => {
    const path = `workshops/${workshopId}/${colName}`;
    try {
      const q = query(
        collection(db, 'workshops', workshopId, colName),
        where('workshopId', '==', workshopId),
        limit(500)
      );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => d.data().entity as T)
        .filter((e) => e !== undefined && e !== null);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  };

  const [
    customers,
    materials,
    purchases,
    stockAdjustments,
    products,
    recipes,
    orders,
    payments,
    expenses,
    costPresets,
    auditLogs,
  ] = await Promise.all([
    readCol<Customer>('customers'),
    readCol<Material>('materials'),
    readCol<MaterialPurchase>('purchases'),
    readCol<StockAdjustment>('stockAdjustments'),
    readCol<Product>('products'),
    readCol<Recipe>('recipes'),
    readCol<Order>('orders'),
    readCol<Payment>('payments'),
    readCol<WorkshopExpense>('expenses'),
    readCol<CostPreset>('costPresets'),
    readCol<AuditLogEntry>('auditLogs'),
  ]);

  const syncedAt = new Date().toISOString();
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(CLOUD_LAST_SYNC_KEY, syncedAt);
  }

  return {
    settingsPatch,
    customers,
    materials,
    purchases,
    stockAdjustments,
    products,
    recipes,
    orders,
    payments,
    expenses,
    costPresets,
    auditLogs,
    syncedAt,
  };
}

/**
 * Subscribes to live order updates inside a shared workshop to notify staff phones cleanly.
 */
export function subscribeWorkshopOrdersLive(
  workshopIdRaw: string,
  onChange: () => void
): () => void {
  const user = auth.currentUser;
  const workshopId = sanitizeWorkshopId(workshopIdRaw);
  if (!user || !workshopId) return () => undefined;

  let initialized = false;
  const path = `workshops/${workshopId}/orders`;
  const q = query(
    collection(db, 'workshops', workshopId, 'orders'),
    where('workshopId', '==', workshopId),
    limit(100)
  );
  return onSnapshot(
    q,
    () => {
      if (!initialized) {
        initialized = true;
        return;
      }
      onChange();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}
