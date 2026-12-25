import { DEMO_DB_NAME, deleteDemoDatabaseOnly } from '../data/local/indexedDb.ts';
import { WorkspaceMode } from '../types/domain.ts';

export const DEMO_PERMANENTLY_ENDED_KEY = 'shiriniyar_demo_ended_v1';
export const DEMO_ENDED_AT_KEY = 'shiriniyar_demo_ended_at_v1';

export interface MinimalStorageRead {
  getItem(key: string): string | null;
}

export interface MinimalStorageWrite extends MinimalStorageRead {
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultLocalStorage(): MinimalStorageRead | null {
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

/**
 * Checks an independent external marker outside `shiriniyar_demo_v1`
 * to determine whether the demo environment has been permanently ended.
 */
export function isDemoPermanentlyEnded(storage: MinimalStorageRead | null = getDefaultLocalStorage()): boolean {
  if (!storage) return false;
  return storage.getItem(DEMO_PERMANENTLY_ENDED_KEY) === '1';
}

export function getDemoEndedAt(storage: MinimalStorageRead | null = getDefaultLocalStorage()): string | null {
  if (!storage) return null;
  return storage.getItem(DEMO_ENDED_AT_KEY);
}

export interface EndDemoResult {
  completedAt: string;
  deletedDbName: typeof DEMO_DB_NAME;
}

export interface EndDemoOptions {
  localStorageRef?: MinimalStorageWrite | null;
  sessionStorageRef?: MinimalStorageWrite | null;
  deleteDemoDb?: () => Promise<void>;
  modeStorageKey?: string;
  demoSessionKey?: string;
  realSessionKey?: string;
}

/**
 * One-time irreversible operation:
 * 1. Guards against duplicate execution.
 * 2. Deletes ONLY `shiriniyar_demo_v1` and waits for browser confirmation.
 * 3. Sets external permanent marker outside DEMO DB so `ensureDemoDataSeeded` can never re-seed.
 * 4. Ends DEMO session state and points workspace mode to REAL without altering `shiriniyar_real_v1`.
 */
export async function executeEndDemoAndStartReal(options: EndDemoOptions = {}): Promise<EndDemoResult> {
  const local =
    options.localStorageRef !== undefined
      ? options.localStorageRef
      : typeof localStorage !== 'undefined'
      ? localStorage
      : null;
  const session =
    options.sessionStorageRef !== undefined
      ? options.sessionStorageRef
      : typeof sessionStorage !== 'undefined'
      ? sessionStorage
      : null;
  const deleteFn = options.deleteDemoDb ?? deleteDemoDatabaseOnly;
  const modeKey = options.modeStorageKey ?? 'shiriniyar_workspace_mode';
  const demoSessKey = options.demoSessionKey ?? 'shiriniyar_session_unlocked';
  const realSessKey = options.realSessionKey ?? 'shiriniyar_real_unlocked';

  if (isDemoPermanentlyEnded(local)) {
    throw new Error('محیط آزمایشی قبلاً در این نصب پایان یافته و پاک‌سازی شده است.');
  }

  // Must strictly succeed before setting any completion flags.
  await deleteFn();

  const completedAt = new Date().toISOString();

  if (local) {
    local.setItem(DEMO_PERMANENTLY_ENDED_KEY, '1');
    local.setItem(DEMO_ENDED_AT_KEY, completedAt);
    local.setItem(modeKey, WorkspaceMode.REAL);
  }

  if (session) {
    const hasRealUnlock = session.getItem(realSessKey) === '1';
    if (!hasRealUnlock) {
      session.removeItem(demoSessKey);
    }
  }

  return {
    completedAt,
    deletedDbName: DEMO_DB_NAME,
  };
}
