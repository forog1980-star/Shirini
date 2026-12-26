import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveUserSession,
  AppModuleId,
  AuditLogEntry,
  CostPreset,
  CurrencyDisplay,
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
  WorkspaceMode,
} from '../types/domain.ts';
import { WorkshopRepository, createDefaultSettings } from '../data/repositories/workshopRepository.ts';
import { hashPassword, verifyPassword } from '../services/authService.ts';
import {
  DEFAULT_ADMIN_PASSWORD,
  USER_ROLE_LABELS_FA,
  authenticateWorkshopUser,
  canAccessModule,
  createAdminSession,
} from '../services/rbacService.ts';
import {
  executeEndDemoAndStartReal,
  getDemoEndedAt,
  isDemoPermanentlyEnded,
} from '../services/demoCleanupService.ts';
import { formatJalaliDateTime } from '../lib/dates/jalali.ts';

export type ModuleId = AppModuleId;

interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'error' | 'info';
}

interface WorkshopContextValue {
  mode: WorkspaceMode;
  switchMode: (nextMode: WorkspaceMode) => Promise<void>;
  demoPermanentlyEnded: boolean;
  demoEndedAt: string | null;
  endDemoAndStartReal: (options?: { grantRealSession?: boolean }) => Promise<{ completedAt: string }>;
  activeModule: ModuleId;
  setActiveModule: (m: ModuleId) => void;
  requestedReportType: string | null;
  clearRequestedReportType: () => void;
  openReport: (reportType: string) => void;
  canGoBack: boolean;
  goBack: () => void;
  repo: WorkshopRepository;
  loading: boolean;
  isAuthenticated: boolean;
  hasPasswordConfigured: boolean;
  isDefaultAdminPassword: boolean;
  activeUser: ActiveUserSession | null;
  canAccess: (moduleId: ModuleId) => boolean;
  login: (password: string, username?: string) => Promise<boolean>;
  loginWithDetails: (
    password: string,
    username?: string
  ) => Promise<{ ok: boolean; reason?: string }>;
  setupAdminPassword: (password: string, workshopName?: string) => Promise<void>;
  enterDemoSession: () => Promise<void>;
  logout: () => void;
  settings: WorkshopSettings;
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
  refresh: () => Promise<void>;
  toggleCurrencyDisplay: () => Promise<void>;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
}

const WorkshopContext = createContext<WorkshopContextValue | null>(null);

export const MODE_STORAGE_KEY = 'shiriniyar_workspace_mode';
export const SESSION_AUTH_KEY = 'shiriniyar_session_unlocked';
export const REAL_SESSION_AUTH_KEY = 'shiriniyar_real_unlocked';
export const SESSION_USER_KEY = 'shiriniyar_session_user';
export const REAL_SESSION_USER_KEY = 'shiriniyar_real_session_user';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function readInitialWorkspaceState(
  local: StorageLike,
  session: StorageLike
): { mode: WorkspaceMode; isAuthenticated: boolean } {
  if (isDemoPermanentlyEnded(local)) {
    return {
      mode: WorkspaceMode.REAL,
      isAuthenticated: session.getItem(REAL_SESSION_AUTH_KEY) === '1',
    };
  }
  const savedMode = local.getItem(MODE_STORAGE_KEY);
  const mode = savedMode === WorkspaceMode.DEMO ? WorkspaceMode.DEMO : WorkspaceMode.REAL;
  const isAuthenticated =
    mode === WorkspaceMode.DEMO
      ? session.getItem(SESSION_AUTH_KEY) === '1'
      : session.getItem(REAL_SESSION_AUTH_KEY) === '1';
  return { mode, isAuthenticated };
}

export function transitionWorkspaceModeStorage(
  nextMode: WorkspaceMode,
  local: StorageLike,
  session: StorageLike
): { shouldLock: boolean } {
  if (nextMode === WorkspaceMode.DEMO && isDemoPermanentlyEnded(local)) {
    local.setItem(MODE_STORAGE_KEY, WorkspaceMode.REAL);
    return { shouldLock: session.getItem(REAL_SESSION_AUTH_KEY) !== '1' };
  }
  local.setItem(MODE_STORAGE_KEY, nextMode);
  if (nextMode === WorkspaceMode.DEMO) {
    // Switching to DEMO always revokes REAL session authorization without touching stored data
    session.removeItem(REAL_SESSION_AUTH_KEY);
    session.removeItem(REAL_SESSION_USER_KEY);
    return { shouldLock: false };
  }
  const hasRealSession = session.getItem(REAL_SESSION_AUTH_KEY) === '1';
  if (!hasRealSession) {
    session.removeItem(SESSION_AUTH_KEY);
    session.removeItem(SESSION_USER_KEY);
    return { shouldLock: true };
  }
  return { shouldLock: false };
}

export function transitionEnterDemoStorage(local: StorageLike, session: StorageLike): void {
  if (isDemoPermanentlyEnded(local)) {
    throw new Error('محیط آزمایشی در این نصب به‌طور دائم غیرفعال شده است.');
  }
  local.setItem(MODE_STORAGE_KEY, WorkspaceMode.DEMO);
  session.removeItem(REAL_SESSION_AUTH_KEY);
  session.removeItem(REAL_SESSION_USER_KEY);
  session.setItem(SESSION_AUTH_KEY, '1');
}

export function transitionLogoutStorage(session: StorageLike): void {
  session.removeItem(SESSION_AUTH_KEY);
  session.removeItem(REAL_SESSION_AUTH_KEY);
  session.removeItem(SESSION_USER_KEY);
  session.removeItem(REAL_SESSION_USER_KEY);
}

function readStoredSessionUser(
  targetMode: WorkspaceMode,
  isAuthed: boolean,
  session: StorageLike
): ActiveUserSession | null {
  if (!isAuthed) return null;
  const key = targetMode === WorkspaceMode.REAL ? REAL_SESSION_USER_KEY : SESSION_USER_KEY;
  const raw = session.getItem(key);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as ActiveUserSession;
      if (parsed && parsed.role && Array.isArray(parsed.allowedModules)) {
        return parsed;
      }
    } catch {
      // ignore malformed session storage
    }
  }
  return createAdminSession();
}

export const WorkshopProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<WorkspaceMode>(
    () => readInitialWorkspaceState(localStorage, sessionStorage).mode
  );
  const [demoPermanentlyEnded, setDemoPermanentlyEnded] = useState<boolean>(() =>
    isDemoPermanentlyEnded(localStorage)
  );
  const [demoEndedAt, setDemoEndedAt] = useState<string | null>(() => getDemoEndedAt(localStorage));

  const [activeModule, setActiveModuleState] = useState<ModuleId>('dashboard');
  const [moduleHistory, setModuleHistory] = useState<ModuleId[]>([]);
  const [requestedReportType, setRequestedReportType] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const setActiveModule = useCallback((next: ModuleId) => {
    setActiveModuleState((prev) => {
      if (prev === next) return prev;
      setModuleHistory((hist) => [...hist.slice(-19), prev]);
      return next;
    });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const clearRequestedReportType = useCallback(() => {
    setRequestedReportType(null);
  }, []);

  const openReport = useCallback(
    (reportType: string) => {
      setRequestedReportType(reportType);
      setActiveModule('reports');
    },
    [setActiveModule]
  );

  const canGoBack = moduleHistory.length > 0 || activeModule !== 'dashboard';

  const goBack = useCallback(() => {
    setModuleHistory((hist) => {
      if (hist.length > 0) {
        const prev = hist[hist.length - 1];
        setActiveModuleState(prev);
        return hist.slice(0, -1);
      }
      setActiveModuleState('dashboard');
      return hist;
    });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);
  const initialAuthState = readInitialWorkspaceState(localStorage, sessionStorage);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(initialAuthState.isAuthenticated);
  const [activeUser, setActiveUser] = useState<ActiveUserSession | null>(() =>
    readStoredSessionUser(initialAuthState.mode, initialAuthState.isAuthenticated, sessionStorage)
  );

  const [settings, setSettings] = useState<WorkshopSettings>(createDefaultSettings);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [purchases, setPurchases] = useState<MaterialPurchase[]>([]);
  const [stockAdjustments, setStockAdjustments] = useState<StockAdjustment[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<WorkshopExpense[]>([]);
  const [costPresets, setCostPresets] = useState<CostPreset[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const repo = useMemo(() => new WorkshopRepository(mode), [mode]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const isAuthenticatedRef = useRef(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;
  const loadedFullModeRef = useRef<WorkspaceMode | null>(null);

  const loadWorkspaceData = useCallback(
    async (targetMode: WorkspaceMode, options?: { settingsOnly?: boolean }) => {
      setLoading(true);
      try {
        const targetRepo = new WorkshopRepository(targetMode);
        if (options?.settingsOnly) {
          const settingsOnly = await targetRepo.loadSettingsOnly();
          setSettings(settingsOnly);
          return;
        }
        if (targetMode === WorkspaceMode.DEMO) {
          const { ensureDemoDataSeeded } = await import('../models/seedDemoData.ts');
          await ensureDemoDataSeeded();
        }
        const all = await targetRepo.loadAll();
        setSettings(all.settings);
        setCustomers(all.customers);
        setMaterials(all.materials);
        setPurchases(all.purchases);
        setStockAdjustments(all.stockAdjustments);
        setProducts(all.products);
        setRecipes(all.recipes);
        setOrders(all.orders);
        setPayments(all.payments);
        setExpenses(all.expenses);
        setCostPresets(all.costPresets);
        setAuditLogs(all.auditLogs);
        loadedFullModeRef.current = targetMode;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'خطا در بارگذاری اطلاعات کارگاه', 'error');
      } finally {
        setLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    const shouldLoadSettingsOnly =
      mode === WorkspaceMode.REAL && !isAuthenticatedRef.current;
    void loadWorkspaceData(mode, { settingsOnly: shouldLoadSettingsOnly });
  }, [mode, loadWorkspaceData]);

  const refresh = useCallback(async () => {
    await loadWorkspaceData(mode);
  }, [mode, loadWorkspaceData]);

  const switchMode = useCallback(
    async (nextMode: WorkspaceMode) => {
      if (nextMode === WorkspaceMode.DEMO && isDemoPermanentlyEnded(localStorage)) {
        notify('محیط آزمایشی پایان یافته و به‌صورت دائم غیرفعال شده است.', 'info');
        return;
      }
      const { shouldLock } = transitionWorkspaceModeStorage(nextMode, localStorage, sessionStorage);
      if (shouldLock) {
        setIsAuthenticated(false);
        setActiveUser(null);
      } else if (nextMode === WorkspaceMode.DEMO) {
        const adminSess = createAdminSession();
        sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(adminSess));
        setActiveUser(adminSess);
      } else {
        setActiveUser(readStoredSessionUser(WorkspaceMode.REAL, true, sessionStorage));
      }
      setMode(nextMode);
      notify(
        nextMode === WorkspaceMode.DEMO
          ? 'محیط آزمایشی با داده‌های نمونه قنادی فعال شد.'
          : 'محیط کارگاه فعال شد (مستقل از محیط آزمایشی).',
        'info'
      );
    },
    [notify]
  );

  const hasPasswordConfigured = Boolean(settings.adminPasswordHash && settings.adminPasswordSalt);
  const [isDefaultAdminPassword, setIsDefaultAdminPassword] = useState(false);

  useEffect(() => {
    let active = true;
    if (!settings.adminPasswordHash || !settings.adminPasswordSalt) {
      setIsDefaultAdminPassword(true);
      return;
    }
    void verifyPassword(
      DEFAULT_ADMIN_PASSWORD,
      settings.adminPasswordHash,
      settings.adminPasswordSalt
    ).then((matched) => {
      if (active) setIsDefaultAdminPassword(matched);
    });
    return () => {
      active = false;
    };
  }, [settings.adminPasswordHash, settings.adminPasswordSalt]);

  const canAccess = useCallback(
    (moduleId: ModuleId) => canAccessModule(activeUser, moduleId),
    [activeUser]
  );

  const loginWithDetails = useCallback(
    async (
      password: string,
      username?: string
    ): Promise<{ ok: boolean; reason?: string }> => {
      const result = await authenticateWorkshopUser({ settings, password, username });
      if (result.ok && result.session) {
        sessionStorage.setItem(SESSION_AUTH_KEY, '1');
        sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(result.session));
        if (mode === WorkspaceMode.REAL) {
          sessionStorage.setItem(REAL_SESSION_AUTH_KEY, '1');
          sessionStorage.setItem(REAL_SESSION_USER_KEY, JSON.stringify(result.session));
        }
        setActiveUser(result.session);
        setIsAuthenticated(true);
        setActiveModuleState('dashboard');
        setModuleHistory([]);
        await repo.logAudit(
          'USER_LOGIN',
          'auth',
          result.session.userId,
          `ورود ${result.session.fullName} (${USER_ROLE_LABELS_FA[result.session.role]}) به سامانه`
        );
        await refresh();
      }
      return { ok: result.ok, reason: result.reason };
    },
    [settings, mode, repo, refresh]
  );

  const login = useCallback(
    async (password: string, username?: string): Promise<boolean> => {
      const res = await loginWithDetails(password, username);
      return res.ok;
    },
    [loginWithDetails]
  );

  const setupAdminPassword = useCallback(
    async (password: string, workshopName?: string) => {
      const { hash, salt } = await hashPassword(password);
      const nextSettings: WorkshopSettings = {
        ...settings,
        workshopName: workshopName?.trim() || settings.workshopName,
        adminPasswordHash: hash,
        adminPasswordSalt: salt,
      };
      await repo.saveSettings(nextSettings);
      const adminSession = createAdminSession();
      sessionStorage.setItem(SESSION_AUTH_KEY, '1');
      sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(adminSession));
      if (mode === WorkspaceMode.REAL) {
        sessionStorage.setItem(REAL_SESSION_AUTH_KEY, '1');
        sessionStorage.setItem(REAL_SESSION_USER_KEY, JSON.stringify(adminSession));
      }
      setActiveUser(adminSession);
      setIsAuthenticated(true);
      await refresh();
      notify('گذرواژه مدیر با موفقیت ثبت و سامانه فعال شد.');
    },
    [settings, mode, repo, refresh, notify]
  );

  const enterDemoSession = useCallback(async () => {
    if (isDemoPermanentlyEnded(localStorage)) {
      notify('محیط آزمایشی برای این نصب به‌طور دائم غیرفعال شده است.', 'error');
      return;
    }
    transitionEnterDemoStorage(localStorage, sessionStorage);
    const adminSession = createAdminSession();
    sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(adminSession));
    setActiveUser(adminSession);
    setIsAuthenticated(true);
    if (mode === WorkspaceMode.DEMO) {
      await loadWorkspaceData(WorkspaceMode.DEMO);
    } else {
      setMode(WorkspaceMode.DEMO);
    }
    notify('ورود به محیط آزمایشی شیرینی‌یار با داده‌های نمونه انجام شد.', 'info');
  }, [mode, loadWorkspaceData, notify]);

  const endDemoAndStartReal = useCallback(
    async (options?: { grantRealSession?: boolean }): Promise<{ completedAt: string }> => {
      if (!isAuthenticated || activeUser?.role !== UserRole.ADMIN) {
        throw new Error('فقط مدیر احراز هویت‌شده مجاز به اجرای این عملیات است.');
      }
      const result = await executeEndDemoAndStartReal({
        localStorageRef: localStorage,
        sessionStorageRef: sessionStorage,
        modeStorageKey: MODE_STORAGE_KEY,
        demoSessionKey: SESSION_AUTH_KEY,
        realSessionKey: REAL_SESSION_AUTH_KEY,
      });

      setDemoPermanentlyEnded(true);
      setDemoEndedAt(result.completedAt);
      setModuleHistory([]);
      setActiveModuleState('dashboard');

      // Clear any leftover demo records in memory immediately
      setCustomers([]);
      setMaterials([]);
      setPurchases([]);
      setStockAdjustments([]);
      setProducts([]);
      setRecipes([]);
      setOrders([]);
      setPayments([]);
      setExpenses([]);
      setCostPresets([]);
      setAuditLogs([]);

      if (options?.grantRealSession) {
        const adminSession = createAdminSession();
        sessionStorage.setItem(SESSION_AUTH_KEY, '1');
        sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(adminSession));
        sessionStorage.setItem(REAL_SESSION_AUTH_KEY, '1');
        sessionStorage.setItem(REAL_SESSION_USER_KEY, JSON.stringify(adminSession));
      }

      const hasRealSession = sessionStorage.getItem(REAL_SESSION_AUTH_KEY) === '1';
      if (hasRealSession) {
        const realRepo = new WorkshopRepository(WorkspaceMode.REAL);
        await realRepo.logAudit(
          'DEMO_ENDED',
          'system',
          'demo_cleanup',
          `پایان محیط آزمایشی و حذف پایگاه داده آزمایشی در ${formatJalaliDateTime(result.completedAt)}`
        );
        setActiveUser(readStoredSessionUser(WorkspaceMode.REAL, true, sessionStorage));
        setIsAuthenticated(true);
        setMode(WorkspaceMode.REAL);
        await loadWorkspaceData(WorkspaceMode.REAL);
      } else {
        setActiveUser(null);
        setIsAuthenticated(false);
        setMode(WorkspaceMode.REAL);
        await loadWorkspaceData(WorkspaceMode.REAL);
      }

      notify(
        `پاک‌سازی محیط آزمایشی با موفقیت انجام شد (${formatJalaliDateTime(result.completedAt)}). برنامه آماده ثبت اطلاعات کارگاه است.`,
        'success'
      );
      return { completedAt: result.completedAt };
    },
    [isAuthenticated, activeUser, loadWorkspaceData, notify]
  );

  const logout = useCallback(() => {
    transitionLogoutStorage(sessionStorage);
    loadedFullModeRef.current = null;
    setActiveUser(null);
    setIsAuthenticated(false);
    notify('سامانه قفل شد.', 'info');
  }, [notify]);

  const toggleCurrencyDisplay = useCallback(async () => {
    const nextCurrency =
      settings.currencyDisplay === CurrencyDisplay.TOMAN ? CurrencyDisplay.RIAL : CurrencyDisplay.TOMAN;
    await repo.saveSettings({ ...settings, currencyDisplay: nextCurrency });
    await refresh();
  }, [settings, repo, refresh]);

  const value: WorkshopContextValue = {
    mode,
    switchMode,
    demoPermanentlyEnded,
    demoEndedAt,
    endDemoAndStartReal,
    activeModule,
    setActiveModule,
    requestedReportType,
    clearRequestedReportType,
    openReport,
    canGoBack,
    goBack,
    repo,
    loading,
    isAuthenticated,
    hasPasswordConfigured,
    isDefaultAdminPassword,
    activeUser,
    canAccess,
    login,
    loginWithDetails,
    setupAdminPassword,
    enterDemoSession,
    logout,
    settings,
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
    refresh,
    toggleCurrencyDisplay,
    notify,
    toasts,
    dismissToast,
  };

  return <WorkshopContext.Provider value={value}>{children}</WorkshopContext.Provider>;
};

export function useWorkshop(): WorkshopContextValue {
  const ctx = useContext(WorkshopContext);
  if (!ctx) throw new Error('useWorkshop must be used within WorkshopProvider');
  return ctx;
}
