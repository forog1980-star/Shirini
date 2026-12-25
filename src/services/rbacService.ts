import {
  ActiveUserSession,
  AppModuleId,
  StaffAccount,
  UserRole,
  WorkshopSettings,
} from '../types/domain.ts';
import { verifyPassword } from './authService.ts';

export const ALL_APP_MODULES: AppModuleId[] = [
  'dashboard',
  'orders',
  'customers',
  'products',
  'materials',
  'purchases',
  'costing',
  'pricing',
  'expenses',
  'payments',
  'reports',
  'settings',
  'guide',
  'about',
];

export const ASSIGNABLE_STAFF_MODULES: AppModuleId[] = ALL_APP_MODULES.filter(
  (m) => m !== 'settings'
);

export const MODULE_LABELS_FA: Record<AppModuleId, string> = {
  dashboard: 'داشبورد',
  orders: 'سفارش‌ها',
  customers: 'مشتریان',
  products: 'محصولات و دستور ساخت',
  materials: 'مواد اولیه',
  purchases: 'خرید مواد',
  costing: 'بهای تمام‌شده',
  pricing: 'قیمت‌گذاری',
  expenses: 'هزینه‌های کارگاه',
  payments: 'پرداخت‌ها',
  reports: 'گزارش‌ها و خروجی اکسل',
  exports: 'خروجی اکسل (در گزارش‌ها)',
  settings: 'تنظیمات و پشتیبان',
  guide: 'راهنمای استفاده',
  about: 'درباره ما',
};

export const USER_ROLE_LABELS_FA: Record<UserRole, string> = {
  [UserRole.ADMIN]: 'مدیر کارگاه',
  [UserRole.CASHIER]: 'صندوق‌دار',
  [UserRole.STAFF]: 'کارمند کارگاه',
};

export const DEFAULT_ROLE_MODULES: Record<UserRole, AppModuleId[]> = {
  [UserRole.ADMIN]: [...ALL_APP_MODULES],
  [UserRole.CASHIER]: [
    'dashboard',
    'orders',
    'customers',
    'payments',
    'reports',
    'guide',
    'about',
  ],
  [UserRole.STAFF]: [
    'dashboard',
    'orders',
    'products',
    'materials',
    'costing',
    'guide',
    'about',
  ],
};

export const DEFAULT_ADMIN_PASSWORD = '0000';

export function normalizeDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));
}

export async function verifyPasswordWithDigitFallback(
  password: string,
  expectedHash: string,
  salt: string
): Promise<boolean> {
  if (await verifyPassword(password, expectedHash, salt)) {
    return true;
  }
  const normalized = normalizeDigits(password);
  if (normalized !== password) {
    return verifyPassword(normalized, expectedHash, salt);
  }
  return false;
}

export function createAdminSession(): ActiveUserSession {
  return {
    userId: 'admin',
    fullName: 'مدیر کارگاه',
    username: 'admin',
    role: UserRole.ADMIN,
    allowedModules: [...ALL_APP_MODULES],
  };
}

export function createStaffSession(account: StaffAccount): ActiveUserSession {
  const allowed =
    account.role === UserRole.ADMIN
      ? [...ALL_APP_MODULES]
      : account.allowedModules.filter((m) => m !== 'settings');
  return {
    userId: account.id,
    fullName: account.fullName,
    username: account.username,
    role: account.role,
    allowedModules: allowed.length > 0 ? allowed : ['dashboard'],
  };
}

export function canAccessModule(
  session: ActiveUserSession | null,
  moduleId: AppModuleId
): boolean {
  if (!session) return false;
  if (session.role === UserRole.ADMIN) return true;
  if (moduleId === 'settings') return false;
  if (moduleId === 'exports') {
    return session.allowedModules.includes('reports') || session.allowedModules.includes('exports');
  }
  return session.allowedModules.includes(moduleId);
}

export async function authenticateWorkshopUser(params: {
  settings: WorkshopSettings;
  password: string;
  username?: string;
}): Promise<{
  ok: boolean;
  session: ActiveUserSession | null;
  reason?: string;
}> {
  const { settings, password, username } = params;
  const normalizedUser = normalizeDigits(username ?? '').trim().toLowerCase();

  if (!normalizedUser || normalizedUser === 'admin' || normalizedUser === 'مدیر') {
    if (!settings.adminPasswordHash || !settings.adminPasswordSalt) {
      const normalizedPass = normalizeDigits(password).trim();
      if (password === DEFAULT_ADMIN_PASSWORD || normalizedPass === DEFAULT_ADMIN_PASSWORD) {
        return { ok: true, session: createAdminSession() };
      }
      return {
        ok: false,
        session: null,
        reason: 'گذرواژه پیش‌فرض مدیر چهار صفر (0000) است.',
      };
    }
    const ok = await verifyPasswordWithDigitFallback(
      password,
      settings.adminPasswordHash,
      settings.adminPasswordSalt
    );
    return ok
      ? { ok: true, session: createAdminSession() }
      : { ok: false, session: null, reason: 'گذرواژه مدیر نادرست است.' };
  }

  const staff = (settings.staffAccounts ?? []).find(
    (u) => normalizeDigits(u.username).trim().toLowerCase() === normalizedUser
  );
  if (!staff) {
    return { ok: false, session: null, reason: 'نام کاربری یا گذرواژه نادرست است.' };
  }
  if (!staff.active) {
    return { ok: false, session: null, reason: 'این حساب کاربری توسط مدیر غیرفعال شده است.' };
  }

  const ok = await verifyPasswordWithDigitFallback(password, staff.passwordHash, staff.passwordSalt);
  if (!ok) {
    return { ok: false, session: null, reason: 'نام کاربری یا گذرواژه نادرست است.' };
  }

  return { ok: true, session: createStaffSession(staff) };
}
