import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Download,
  KeyRound,
  Pencil,
  Plus,
  RotateCcw,
  Shield,
  Smartphone,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import {
  AppModuleId,
  CurrencyDisplay,
  MaterialPriceMethod,
  OverheadMethod,
  PriceRoundingStep,
  PricingMethod,
  StaffAccount,
  UserRole,
  WorkspaceMode,
} from '../../types/domain.ts';
import { OVERHEAD_METHOD_LABELS_FA } from '../../lib/finance/index.ts';
import { formatJalaliDateTime } from '../../lib/dates/jalali.ts';
import { downloadJsonFile } from '../../services/exportService.ts';
import { hashPassword } from '../../services/authService.ts';
import {
  ASSIGNABLE_STAFF_MODULES,
  DEFAULT_ROLE_MODULES,
  MODULE_LABELS_FA,
  USER_ROLE_LABELS_FA,
  verifyPasswordWithDigitFallback,
} from '../../services/rbacService.ts';
import { APP_ICON_URL, WorkshopRepository } from '../../data/repositories/workshopRepository.ts';
import { InstallSharePanel } from '../../components/PWAControls.tsx';
import { usePWAInstall } from '../../hooks/usePWAInstall.ts';
import { Dialog } from '../../components/DataState.tsx';

const CloudSyncCard = React.lazy(() =>
  import('../../components/CloudSyncCard.tsx').then((m) => ({ default: m.CloudSyncCard }))
);

export const SettingsPage: React.FC = () => {
  const {
    settings,
    mode,
    repo,
    isAuthenticated,
    isDefaultAdminPassword,
    demoPermanentlyEnded,
    endDemoAndStartReal,
    refresh,
    notify,
  } = useWorkshop();
  const { isInstalled } = usePWAInstall();

  const [workshopName, setWorkshopName] = useState(settings.workshopName);
  const [phone, setPhone] = useState(settings.phone);
  const [address, setAddress] = useState(settings.address);
  const [logoDataUrl, setLogoDataUrl] = useState(settings.logoDataUrl || APP_ICON_URL);
  const [currencyDisplay, setCurrencyDisplay] = useState<CurrencyDisplay>(settings.currencyDisplay);
  const [defaultPricingMethod, setDefaultPricingMethod] = useState<PricingMethod>(
    settings.defaultPricingMethod
  );
  const [defaultOverheadMethod, setDefaultOverheadMethod] = useState<OverheadMethod>(
    settings.defaultOverheadMethod
  );
  const [defaultOverheadValue, setDefaultOverheadValue] = useState(settings.defaultOverheadValue);
  const [defaultMaterialPriceMethod, setDefaultMaterialPriceMethod] = useState<MaterialPriceMethod>(
    settings.defaultMaterialPriceMethod
  );
  const [priceRoundingStep, setPriceRoundingStep] = useState<PriceRoundingStep>(
    settings.priceRoundingStep
  );
  const [newPassword, setNewPassword] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);

  // Staff & Cashier RBAC state
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [staffFullName, setStaffFullName] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffRole, setStaffRole] = useState<UserRole>(UserRole.CASHIER);
  const [staffPassword, setStaffPassword] = useState('');
  const [staffActive, setStaffActive] = useState(true);
  const [staffAllowedModules, setStaffAllowedModules] = useState<AppModuleId[]>([
    ...DEFAULT_ROLE_MODULES[UserRole.CASHIER],
  ]);
  const [staffFormError, setStaffFormError] = useState<string | null>(null);

  // One-time End Demo & Start Real modal state
  const [endDemoOpen, setEndDemoOpen] = useState(false);
  const [endDemoConfirmChecked, setEndDemoConfirmChecked] = useState(false);
  const [requiresRealPassword, setRequiresRealPassword] = useState(false);
  const [realPasswordInput, setRealPasswordInput] = useState('');
  const [endDemoRunning, setEndDemoRunning] = useState(false);
  const [endDemoError, setEndDemoError] = useState<string | null>(null);

  useEffect(() => {
    setWorkshopName(settings.workshopName);
    setPhone(settings.phone);
    setAddress(settings.address);
    setLogoDataUrl(settings.logoDataUrl || APP_ICON_URL);
    setCurrencyDisplay(settings.currencyDisplay);
    setDefaultPricingMethod(settings.defaultPricingMethod);
    setDefaultOverheadMethod(settings.defaultOverheadMethod);
    setDefaultOverheadValue(settings.defaultOverheadValue);
    setDefaultMaterialPriceMethod(settings.defaultMaterialPriceMethod);
    setPriceRoundingStep(settings.priceRoundingStep);
    setNewPassword('');
    setRestoreError(null);
  }, [settings, mode]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    let passwordHash = settings.adminPasswordHash;
    let passwordSalt = settings.adminPasswordSalt;

    if (newPassword.trim()) {
      if (newPassword.trim().length < 4) {
        notify('گذرواژه جدید باید حداقل ۴ کاراکتر باشد.', 'error');
        return;
      }
      const hashed = await hashPassword(newPassword.trim());
      passwordHash = hashed.hash;
      passwordSalt = hashed.salt;
    }

    await repo.saveSettings({
      ...settings,
      workshopName,
      phone,
      address,
      logoDataUrl: logoDataUrl || APP_ICON_URL,
      currencyDisplay,
      defaultPricingMethod,
      defaultOverheadMethod,
      defaultOverheadValue,
      defaultMaterialPriceMethod,
      priceRoundingStep,
      adminPasswordHash: passwordHash,
      adminPasswordSalt: passwordSalt,
    });
    await refresh();
    setNewPassword('');
    notify('تنظیمات کارگاه با موفقیت ذخیره شد.');
  };

  const staffAccounts = settings.staffAccounts ?? [];

  const handleOpenNewStaff = () => {
    setEditingStaffId(null);
    setStaffFullName('');
    setStaffUsername('');
    setStaffRole(UserRole.CASHIER);
    setStaffPassword('');
    setStaffActive(true);
    setStaffAllowedModules([...DEFAULT_ROLE_MODULES[UserRole.CASHIER]]);
    setStaffFormError(null);
    setStaffModalOpen(true);
  };

  const handleOpenEditStaff = (account: StaffAccount) => {
    setEditingStaffId(account.id);
    setStaffFullName(account.fullName);
    setStaffUsername(account.username);
    setStaffRole(account.role);
    setStaffPassword('');
    setStaffActive(account.active);
    setStaffAllowedModules(
      account.role === UserRole.ADMIN
        ? [...ASSIGNABLE_STAFF_MODULES]
        : [...account.allowedModules.filter((m) => m !== 'settings')]
    );
    setStaffFormError(null);
    setStaffModalOpen(true);
  };

  const handleStaffRoleChange = (nextRole: UserRole) => {
    setStaffRole(nextRole);
    if (nextRole === UserRole.ADMIN) {
      setStaffAllowedModules([...ASSIGNABLE_STAFF_MODULES]);
    } else if (!editingStaffId) {
      setStaffAllowedModules([...DEFAULT_ROLE_MODULES[nextRole].filter((m) => m !== 'settings')]);
    }
  };

  const handleToggleStaffModule = (moduleId: AppModuleId) => {
    if (moduleId === 'settings') return;
    setStaffAllowedModules((prev) =>
      prev.includes(moduleId) ? prev.filter((m) => m !== moduleId) : [...prev, moduleId]
    );
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffFormError(null);

    const cleanName = staffFullName.trim();
    const cleanUser = staffUsername.trim().toLowerCase();
    const cleanPass = staffPassword.trim();

    if (!cleanName) {
      setStaffFormError('نام و نام خانوادگی همکار الزامی است.');
      return;
    }
    if (!cleanUser || cleanUser.length < 3) {
      setStaffFormError('نام کاربری باید حداقل ۳ کاراکتر انگلیسی/عدد باشد.');
      return;
    }
    if (cleanUser === 'admin' || cleanUser === 'مدیر') {
      setStaffFormError('نام کاربری admin برای مدیر اصلی کارگاه رزرو شده است.');
      return;
    }
    const duplicate = staffAccounts.find(
      (u) => u.id !== editingStaffId && u.username.trim().toLowerCase() === cleanUser
    );
    if (duplicate) {
      setStaffFormError('این نام کاربری قبلاً برای همکار دیگری ثبت شده است.');
      return;
    }
    if (!editingStaffId && cleanPass.length < 4) {
      setStaffFormError('برای کاربر جدید وارد کردن گذرواژه حداقل ۴ کاراکتری الزامی است.');
      return;
    }
    if (editingStaffId && cleanPass && cleanPass.length < 4) {
      setStaffFormError('در صورت تغییر گذرواژه، باید حداقل ۴ کاراکتر باشد.');
      return;
    }
    if (staffRole !== UserRole.ADMIN && staffAllowedModules.length === 0) {
      setStaffFormError('حداقل یک بخش مجاز برای این کاربر انتخاب کنید.');
      return;
    }

    const existing = editingStaffId ? staffAccounts.find((u) => u.id === editingStaffId) : undefined;
    let passwordHash = existing?.passwordHash ?? '';
    let passwordSalt = existing?.passwordSalt ?? '';

    if (cleanPass) {
      const hashed = await hashPassword(cleanPass);
      passwordHash = hashed.hash;
      passwordSalt = hashed.salt;
    }

    const now = new Date().toISOString();
    const nextRecord: StaffAccount = {
      id: existing?.id ?? `staff_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      fullName: cleanName,
      username: cleanUser,
      role: staffRole,
      passwordHash,
      passwordSalt,
      allowedModules:
        staffRole === UserRole.ADMIN
          ? [...DEFAULT_ROLE_MODULES[UserRole.ADMIN]]
          : [...staffAllowedModules.filter((m) => m !== 'settings')],
      active: staffActive,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const nextAccounts = existing
      ? staffAccounts.map((u) => (u.id === existing.id ? nextRecord : u))
      : [...staffAccounts, nextRecord];

    await repo.saveSettings({
      ...settings,
      staffAccounts: nextAccounts,
    });
    await repo.logAudit(
      existing ? 'UPDATE_STAFF_RBAC' : 'CREATE_STAFF_RBAC',
      'settings',
      nextRecord.id,
      `${existing ? 'ویرایش' : 'تعریف'} دسترسی ${USER_ROLE_LABELS_FA[nextRecord.role]} (${nextRecord.fullName})`
    );
    await refresh();
    setStaffModalOpen(false);
    notify(
      existing
        ? `سطح دسترسی «${nextRecord.fullName}» به‌روزرسانی شد.`
        : `حساب کاربری «${nextRecord.fullName}» با نقش ${USER_ROLE_LABELS_FA[nextRecord.role]} ایجاد شد.`
    );
  };

  const handleToggleStaffActive = async (account: StaffAccount) => {
    const nextAccounts = staffAccounts.map((u) =>
      u.id === account.id ? { ...u, active: !u.active, updatedAt: new Date().toISOString() } : u
    );
    await repo.saveSettings({ ...settings, staffAccounts: nextAccounts });
    await repo.logAudit(
      'TOGGLE_STAFF_ACTIVE',
      'settings',
      account.id,
      `${!account.active ? 'فعال‌سازی' : 'غیرفعال‌سازی'} حساب ${account.fullName}`
    );
    await refresh();
    notify(!account.active ? `حساب «${account.fullName}» فعال شد.` : `حساب «${account.fullName}» غیرفعال شد.`);
  };

  const handleDeleteStaff = async (account: StaffAccount) => {
    const nextAccounts = staffAccounts.filter((u) => u.id !== account.id);
    await repo.saveSettings({ ...settings, staffAccounts: nextAccounts });
    await repo.logAudit(
      'DELETE_STAFF_RBAC',
      'settings',
      account.id,
      `حذف حساب ${USER_ROLE_LABELS_FA[account.role]} (${account.fullName})`
    );
    await refresh();
    notify(`حساب «${account.fullName}» حذف شد.`);
  };

  const handleCopyBackupKey = async () => {
    if (!settings.lastBackupChecksum) return;
    try {
      await navigator.clipboard?.writeText(settings.lastBackupChecksum);
      notify('کلید پشتیبانی (Checksum) کپی شد.');
    } catch {
      notify('کپی خودکار پشتیبانی نشد؛ کلید را به‌صورت دستی انتخاب کنید.', 'info');
    }
  };

  const handleDownloadBackup = async () => {
    const payload = await repo.createBackupPayload();
    await refresh();
    const filename = `shiriniyar-backup-${mode.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`;
    downloadJsonFile(filename, payload);
    notify(`فایل پشتیبان با موفقیت دانلود و کلید پشتیبانی (${payload.checksum}) صادر شد.`);
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setRestoreError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await repo.restoreBackupPayload(parsed);
      await refresh();
      notify('بازیابی نسخه پشتیبان به صورت کامل و اتمیک انجام شد.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'فایل پشتیبان معتبر نیست.';
      setRestoreError(msg);
      notify(msg, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const openEndDemoDialog = async () => {
    setEndDemoError(null);
    setEndDemoConfirmChecked(false);
    setRealPasswordInput('');
    if (mode === WorkspaceMode.DEMO) {
      const { settings: realSettings } = await new WorkshopRepository(WorkspaceMode.REAL).loadAll();
      setRequiresRealPassword(Boolean(realSettings.adminPasswordHash && realSettings.adminPasswordSalt));
    } else {
      setRequiresRealPassword(false);
    }
    setEndDemoOpen(true);
  };

  const handleConfirmEndDemo = async () => {
    if (!isAuthenticated) {
      setEndDemoError('فقط مدیر احراز هویت‌شده مجاز به اجرای این عملیات است.');
      return;
    }
    if (!endDemoConfirmChecked) {
      setEndDemoError('لطفاً تیک تأیید نهایی حذف اطلاعات آزمایشی را فعال کنید.');
      return;
    }

    setEndDemoRunning(true);
    setEndDemoError(null);
    try {
      if (mode === WorkspaceMode.DEMO && requiresRealPassword) {
        const { settings: realSettings } = await new WorkshopRepository(WorkspaceMode.REAL).loadAll();
        if (realSettings.adminPasswordHash && realSettings.adminPasswordSalt) {
          const ok = await verifyPasswordWithDigitFallback(
            realPasswordInput,
            realSettings.adminPasswordHash,
            realSettings.adminPasswordSalt
          );
          if (!ok) {
            setEndDemoError('گذرواژه مدیر کارگاه نادرست است (پیش‌فرض اولیه: 0000).');
            setEndDemoRunning(false);
            return;
          }
        }
      }

      await endDemoAndStartReal({ grantRealSession: true });
      setEndDemoOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در پایان دادن به محیط آزمایشی';
      setEndDemoError(msg);
      notify(msg, 'error');
    } finally {
      setEndDemoRunning(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Workshop Settings Form */}
      <form onSubmit={(e) => void handleSaveSettings(e)} className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#3D2417]">تنظیمات کارگاه و قوانین مالی</h2>
          <div className="flex items-center gap-2 rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1.5">
            <img
              src={logoDataUrl || APP_ICON_URL}
              alt="آیکون شیرینی‌یار"
              className="w-8 h-8 rounded-xs object-cover border border-[#E5D9C8] bg-white shrink-0"
            />
            <div className="text-[11px] text-[#5C4334]">
              <div className="font-semibold text-[#3D2417]">آیکون فعلی نرم‌افزار</div>
              <button
                type="button"
                onClick={() => setLogoDataUrl(APP_ICON_URL)}
                className="inline-flex items-center gap-1 text-[#B86B2B] hover:underline"
              >
                <RotateCcw className="w-3 h-3" />
                تنظیم آیکون کیک پیش‌فرض
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">نام کارگاه</label>
            <input
              type="text"
              value={workshopName}
              onChange={(e) => setWorkshopName(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">شماره تماس (برای فاکتور)</label>
            <input
              type="text"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-sm text-left"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">واحد نمایش مبالغ (ذخیره‌سازی همیشه به ریال)</label>
            <select
              value={currencyDisplay}
              onChange={(e) => setCurrencyDisplay(e.target.value as CurrencyDisplay)}
              className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-sm"
            >
              <option value={CurrencyDisplay.TOMAN}>تومان (تبدیل ۱۰ به ۱)</option>
              <option value={CurrencyDisplay.RIAL}>ریال</option>
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-[#5C4334]">نشانی کارگاه</label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2.5 border-t border-[#EFE6D8]">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">روش قیمت‌گذاری پیش‌فرض</label>
            <select
              value={defaultPricingMethod}
              onChange={(e) => setDefaultPricingMethod(e.target.value as PricingMethod)}
              className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-xs"
            >
              <option value={PricingMethod.MARKUP}>Markup (درصد افزایش)</option>
              <option value={PricingMethod.MARGIN}>Margin (حاشیه سود)</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">روش محاسبه قیمت مواد</label>
            <select
              value={defaultMaterialPriceMethod}
              onChange={(e) => setDefaultMaterialPriceMethod(e.target.value as MaterialPriceMethod)}
              className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-xs"
            >
              <option value={MaterialPriceMethod.WEIGHTED_AVERAGE}>میانگین موزون (پیشنهادی)</option>
              <option value={MaterialPriceMethod.LATEST_PRICE}>آخرین قیمت خرید</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">گرد کردن قیمت</label>
            <select
              value={priceRoundingStep}
              onChange={(e) => setPriceRoundingStep(e.target.value as PriceRoundingStep)}
              className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-xs"
            >
              <option value={PriceRoundingStep.NONE}>بدون گرد کردن</option>
              <option value={PriceRoundingStep.RIAL_1000}>۱٬۰۰۰ ریال</option>
              <option value={PriceRoundingStep.RIAL_10000}>۱۰٬۰۰۰ ریال</option>
              <option value={PriceRoundingStep.RIAL_50000}>۵۰٬۰۰۰ ریال</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">روش تخصیص سربار</label>
            <select
              value={defaultOverheadMethod}
              onChange={(e) => setDefaultOverheadMethod(e.target.value as OverheadMethod)}
              className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-xs"
            >
              {Object.values(OverheadMethod).map((m) => (
                <option key={m} value={m}>
                  {OVERHEAD_METHOD_LABELS_FA[m]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">مقدار/درصد سربار پیش‌فرض</label>
            <input
              type="text"
              dir="ltr"
              value={defaultOverheadValue}
              onChange={(e) => setDefaultOverheadValue(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-sm text-left tabular-nums"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">
              تغییر گذرواژه مدیر {isDefaultAdminPassword ? '(فعلاً رمز پیش‌فرض 0000 فعال است)' : '(در صورت نیاز)'}
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="گذرواژه جدید (حداقل ۴ کاراکتر)"
              className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="rounded-xs bg-[#3D2417] px-4 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
          >
            ذخیره تنظیمات
          </button>
        </div>
      </form>

      {/* Staff & Cashier Role-Based Access Control (RBAC) */}
      <section className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFE6D8]">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#B86B2B] shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-[#3D2417]">
                مدیریت کاربران، نقش‌های کاربری و سطح دسترسی کارمندان و صندوق‌داران
              </h3>
              <p className="text-[11px] text-[#7C6556]">
                تعریف نام کاربری و گذرواژه مجزا برای صندوق‌دار و کارمندان با محدودسازی دسترسی به ماژول‌ها (تنظیمات و پشتیبان فقط در اختیار مدیر است)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleOpenNewStaff}
            className="inline-flex items-center gap-1.5 rounded-xs bg-[#3D2417] px-3 py-1.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
          >
            <Plus className="w-3.5 h-3.5" />
            افزودن کارمند / صندوق‌دار
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
          <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
            <div className="font-bold text-[#3D2417]">مدیر کارگاه (پیش‌فرض سیستم)</div>
            <div className="text-[#5C4334] mt-0.5">
              دسترسی کامل به تمام بخش‌ها، تنظیمات کارگاه، مدیریت کاربران و صدور کلید پشتیبانی.
            </div>
          </div>
          <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
            <div className="font-bold text-[#B86B2B]">صندوق‌دار (پیش‌فرض فروش و دریافت)</div>
            <div className="text-[#5C4334] mt-0.5">
              دسترسی به داشبورد، سفارش‌ها، مشتریان، پرداخت‌ها و خروجی اکسل استیمول‌سافت (قابل تنظیم).
            </div>
          </div>
          <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
            <div className="font-bold text-emerald-800">کارمند کارگاه (پیش‌فرض تولید و انبار)</div>
            <div className="text-[#5C4334] mt-0.5">
              دسترسی به داشبورد، سفارش‌ها، محصولات و دستور ساخت، مواد اولیه و بهای تمام‌شده (قابل تنظیم).
            </div>
          </div>
        </div>

        {staffAccounts.length === 0 ? (
          <div className="rounded-xs border border-dashed border-[#D8C6AF] bg-[#FAF6F0]/60 px-3 py-3 text-xs text-[#7C6556]">
            هنوز حساب کاربری برای کارمند یا صندوق‌دار تعریف نشده است. برای افزودن اولین حساب روی «افزودن کارمند / صندوق‌دار» بزنید.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {staffAccounts.map((acc) => (
              <div
                key={acc.id}
                className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0]/70 p-3 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-[#3D2417]">{acc.fullName}</span>
                      <span className="rounded-xs border border-[#C89B3C]/40 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#7A4419]">
                        {USER_ROLE_LABELS_FA[acc.role]}
                      </span>
                      <span
                        className={`rounded-xs border px-1.5 py-0.5 text-[10px] font-medium ${
                          acc.active
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-red-200 bg-red-50 text-red-700'
                        }`}
                      >
                        {acc.active ? 'فعال' : 'غیرفعال'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#7C6556] mt-0.5">
                      نام کاربری: <span dir="ltr" className="font-mono font-semibold text-[#3D2417]">{acc.username}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenEditStaff(acc)}
                      className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] p-1.5 text-[#3D2417] hover:bg-[#EFE6D8]"
                      title="ویرایش دسترسی و رمز"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleStaffActive(acc)}
                      className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-2 py-1 text-[10px] font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
                    >
                      {acc.active ? 'غیرفعال' : 'فعال'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteStaff(acc)}
                      className="rounded-xs border border-red-200 bg-red-50 p-1.5 text-red-700 hover:bg-red-100"
                      title="حذف کاربر"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1 pt-1 border-t border-[#EFE6D8]">
                  {(acc.role === UserRole.ADMIN
                    ? ASSIGNABLE_STAFF_MODULES.concat('settings')
                    : acc.allowedModules
                  ).map((modId) => (
                    <span
                      key={modId}
                      className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-1.5 py-0.5 text-[10px] text-[#5C4334]"
                    >
                      {MODULE_LABELS_FA[modId] ?? modId}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Backup, Checksum Key Issuance & Atomic Restore */}
      <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h3 className="text-sm font-bold text-[#3D2417] flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-[#B86B2B]" />
              <span>پشتیبان‌گیری، صدور کلید پشتیبانی (Checksum) و بازیابی اطلاعات</span>
            </h3>
            <p className="text-xs text-[#7C6556] mt-0.5">
              آخرین نسخه پشتیبان:{' '}
              {settings.lastBackupAt ? formatJalaliDateTime(settings.lastBackupAt) : 'هنوز تهیه نشده است'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownloadBackup()}
              className="inline-flex items-center gap-1.5 rounded-xs bg-[#3D2417] px-3.5 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
            >
              <Download className="w-3.5 h-3.5" />
              صدور کلید و فایل پشتیبانی (Backup)
            </button>
            <label className="inline-flex items-center gap-1.5 rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3.5 py-2 text-xs font-medium text-[#3D2417] cursor-pointer hover:bg-[#EFE6D8] press-tile">
              <Upload className="w-3.5 h-3.5" />
              بازیابی از Backup
              <input type="file" accept=".json,application/json" onChange={(e) => void handleRestoreFile(e)} className="hidden" />
            </label>
          </div>
        </div>

        <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#3D2417]">کلید پشتیبانی صادرشده (Checksum):</span>
            <code dir="ltr" className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-2 py-0.5 font-mono text-[11px] text-[#3D2417]">
              {settings.lastBackupChecksum || 'پس از تهیه فایل پشتیبان صادر می‌شود'}
            </code>
          </div>
          {settings.lastBackupChecksum && (
            <button
              type="button"
              onClick={() => void handleCopyBackupKey()}
              className="inline-flex items-center gap-1 rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-2.5 py-1 text-[11px] font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
            >
              <Copy className="w-3 h-3" />
              کپی کلید پشتیبانی
            </button>
          )}
        </div>

        {restoreError && <p className="text-xs text-red-700">{restoreError}</p>}
        <p className="text-xs text-[#5C4334] leading-relaxed">
          هنگام صدور فایل پشتیبان، کلید یکتای Checksum ثبت می‌شود و هنگام بازیابی، ابتدا ساختار و مطابقت Checksum فایل بررسی شده و سپس کل اطلاعات در یک تراکنش اتمیک جایگزین می‌گردند.
        </p>
      </div>

      {/* Multi-Device Cloud Sync (Firebase Firestore) */}
      <React.Suspense
        fallback={
          <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 text-xs text-[#7C6556]">
            در حال بارگذاری بخش همگام‌سازی ابری...
          </div>
        }
      >
        <CloudSyncCard />
      </React.Suspense>

      {/* Install on Mobile/Desktop & Share Link (hidden once installed on device) */}
      {!isInstalled && (
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#3D2417]">
            <Smartphone className="w-4 h-4 text-[#B86B2B]" />
            <h3>نصب برنامه روی موبایل و کامپیوتر و اشتراک‌گذاری</h3>
          </div>
          <InstallSharePanel />
        </div>
      )}

      {/* One-time End Demo & Start Real (hidden completely once demo is cleaned up) */}
      {!demoPermanentlyEnded && (
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-[#3D2417] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#B86B2B] shrink-0" />
                <span>پایان محیط آزمایشی و شروع کار واقعی</span>
              </h3>
              <p className="text-xs text-[#5C4334] leading-relaxed">
                این ابزار یک‌بارمصرف، تمام اطلاعات آزمایشی (پایگاه داده آزمایشی) را به‌طور دائم حذف می‌کند تا کارگاه آماده ثبت اطلاعات اصلی شود.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void openEndDemoDialog()}
              disabled={!isAuthenticated}
              className="inline-flex items-center gap-1.5 rounded-xs border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-900 hover:bg-red-100 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              پاک کردن محیط آزمایشی و شروع کار
            </button>
          </div>

          <div className="rounded-xs border border-[#EFE6D8] bg-[#FAF6F0] px-3 py-2 text-[11px] text-[#5C4334] leading-relaxed">
            <strong>حفاظت از اطلاعات کارگاه:</strong> در این عملیات فقط پایگاه داده آزمایشی (<code dir="ltr">shiriniyar_demo_v1</code>) حذف می‌شود و تمام اطلاعات ذخیره‌شده در کارگاه (<code dir="ltr">shiriniyar_real_v1</code>)، رمز عبور مدیر و تنظیمات کارگاه کاملاً دست‌نخورده باقی می‌مانند.
          </div>
        </div>
      )}

      {/* Local Storage & Data Security Status */}
      <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-2">
        <div className="flex items-center gap-2 text-sm font-bold text-[#3D2417]">
          <Shield className="w-4 h-4 text-[#B86B2B]" />
          <h3>وضعیت ذخیره‌سازی و امنیت داده‌ها</h3>
        </div>
        <p className="text-xs text-[#5C4334] leading-relaxed">
          {demoPermanentlyEnded
            ? 'اطلاعات کارگاه شما به‌صورت محلی و مستقل در پایگاه داده IndexedDB مرورگر این دستگاه نگهداری می‌شوند. برای انتقال بین دستگاه‌ها یا نگهداری امن، به‌طور منظم از بخش «پشتیبان‌گیری» بالا فایل JSON تهیه و کلید پشتیبانی را ذخیره کنید.'
            : 'در وضعیت فعلی، داده‌ها به‌صورت محلی در IndexedDB دستگاه نگهداری می‌شوند و پایگاه داده محیط آزمایشی و محیط کارگاه کاملاً از یکدیگر مجزا هستند. پیش از شروع بهره‌برداری روزمره، از بخش «پشتیبان‌گیری» نسخه پشتیبان تهیه کنید.'}
        </p>
      </div>

      {/* Confirmation Dialog for One-Time End Demo */}
      <Dialog
        open={endDemoOpen}
        onClose={() => !endDemoRunning && setEndDemoOpen(false)}
        title="تأیید نهایی: پایان محیط آزمایشی و پاک‌سازی داده‌های نمونه"
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-3 text-xs">
          <div className="rounded-xs border border-red-200 bg-red-50 p-3 text-red-950 space-y-1.5 leading-relaxed">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <span>این عملیات یک‌بارمصرف و غیرقابل بازگشت است:</span>
            </div>
            <ul className="list-disc pr-5 space-y-1">
              <li>
                تمام سفارش‌ها، مشتریان، محصولات، مواد اولیه و پرداخت‌های نمونه داخل <strong>محیط آزمایشی</strong> (<code dir="ltr">shiriniyar_demo_v1</code>) به‌طور کامل حذف می‌شوند.
              </li>
              <li>
                دسترسی و دکمه‌های محیط آزمایشی برای همیشه در این نصب حذف می‌شوند تا برنامه آماده ثبت اطلاعات کارگاه باشد.
              </li>
              <li>
                <strong>اطلاعات کارگاه</strong> (<code dir="ltr">shiriniyar_real_v1</code>)، تنظیمات و رمز عبور شما کاملاً محفوظ و دست‌نخورده باقی می‌مانند.
              </li>
            </ul>
          </div>

          {requiresRealPassword && (
            <div className="space-y-1">
              <label className="font-medium text-[#3D2417] block">
                گذرواژه مدیر کارگاه (برای تأیید هویت — پیش‌فرض اولیه: 0000)
              </label>
              <input
                type="password"
                value={realPasswordInput}
                onChange={(e) => setRealPasswordInput(e.target.value)}
                placeholder="گذرواژه مدیر را وارد کنید"
                className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-xs"
              />
            </div>
          )}

          <label className="flex items-start gap-2 rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={endDemoConfirmChecked}
              onChange={(e) => setEndDemoConfirmChecked(e.target.checked)}
              className="mt-0.5 accent-[#3D2417]"
            />
            <span className="text-[#2A1810] leading-relaxed">
              توضیحات را خواندم و تأیید می‌کنم تمام اطلاعات آزمایشی حذف شوند و نرم‌افزار آماده ثبت اطلاعات کارگاه گردد.
            </span>
          </label>

          {endDemoError && <p className="text-red-700 font-medium">{endDemoError}</p>}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EFE6D8]">
            <button
              type="button"
              onClick={() => setEndDemoOpen(false)}
              disabled={endDemoRunning}
              className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3.5 py-2 font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
            >
              انصراف
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmEndDemo()}
              disabled={endDemoRunning || !endDemoConfirmChecked}
              className="rounded-xs bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-50"
            >
              {endDemoRunning ? 'در حال پاک‌سازی محیط آزمایشی...' : 'تأیید و حذف نهایی محیط آزمایشی'}
            </button>
          </div>
        </div>
      </Dialog>

      {/* Dialog for Adding / Editing Staff & Cashier Account */}
      <Dialog
        open={staffModalOpen}
        onClose={() => setStaffModalOpen(false)}
        title={editingStaffId ? 'ویرایش کاربر و سطح دسترسی' : 'تعریف کارمند یا صندوق‌دار جدید'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveStaff(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="font-medium text-[#5C4334] block">نام و نام خانوادگی</label>
              <input
                type="text"
                value={staffFullName}
                onChange={(e) => setStaffFullName(e.target.value)}
                placeholder="مثلاً: سارا محمدی"
                className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-xs"
                required
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-[#5C4334] block">نام کاربری (برای ورود)</label>
              <input
                type="text"
                dir="ltr"
                value={staffUsername}
                onChange={(e) => setStaffUsername(e.target.value)}
                placeholder="cashier1"
                className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-xs text-left font-mono"
                required
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-[#5C4334] block">نقش کاربری</label>
              <select
                value={staffRole}
                onChange={(e) => handleStaffRoleChange(e.target.value as UserRole)}
                className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-xs bg-[#FFFDF9]"
              >
                <option value={UserRole.CASHIER}>{USER_ROLE_LABELS_FA[UserRole.CASHIER]}</option>
                <option value={UserRole.STAFF}>{USER_ROLE_LABELS_FA[UserRole.STAFF]}</option>
                <option value={UserRole.ADMIN}>{USER_ROLE_LABELS_FA[UserRole.ADMIN]}</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-medium text-[#5C4334] block">
                {editingStaffId ? 'گذرواژه جدید (در صورت نیاز)' : 'گذرواژه ورود (حداقل ۴ کاراکتر)'}
              </label>
              <input
                type="password"
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                placeholder={editingStaffId ? 'خالی بگذارید تا تغییر نکند' : 'حداقل ۴ کاراکتر'}
                className="w-full rounded-xs border border-[#E5D9C8] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={staffActive}
              onChange={(e) => setStaffActive(e.target.checked)}
              className="accent-[#3D2417]"
            />
            <span className="font-medium text-[#3D2417]">حساب کاربری فعال باشد (امکان ورود به برنامه)</span>
          </label>

          {staffRole === UserRole.ADMIN ? (
            <div className="rounded-xs border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950">
              کاربر با نقش «مدیر کارگاه» به‌طور خودکار به تمام بخش‌های سامانه از جمله تنظیمات، تعریف کاربران و پشتیبان‌گیری دسترسی دارد.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#3D2417]">بخش‌های مجاز این کاربر:</span>
                <button
                  type="button"
                  onClick={() =>
                    setStaffAllowedModules([
                      ...DEFAULT_ROLE_MODULES[staffRole].filter((m) => m !== 'settings'),
                    ])
                  }
                  className="text-[11px] text-[#B86B2B] hover:underline"
                >
                  بازنشانی به دسترسی پیش‌فرض {USER_ROLE_LABELS_FA[staffRole]}
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {ASSIGNABLE_STAFF_MODULES.map((modId) => {
                  const checked = staffAllowedModules.includes(modId);
                  return (
                    <label
                      key={modId}
                      className={`flex items-center gap-1.5 rounded-xs border px-2 py-1.5 cursor-pointer text-[11px] ${
                        checked
                          ? 'border-[#3D2417] bg-[#FAF6F0] text-[#3D2417] font-medium'
                          : 'border-[#E5D9C8] bg-[#FFFDF9] text-[#7C6556]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleStaffModule(modId)}
                        className="accent-[#3D2417]"
                      />
                      <span className="truncate">{MODULE_LABELS_FA[modId]}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {staffFormError && <p className="text-red-700 font-medium">{staffFormError}</p>}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EFE6D8]">
            <button
              type="button"
              onClick={() => setStaffModalOpen(false)}
              className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3.5 py-2 font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="rounded-xs bg-[#3D2417] px-4 py-2 font-medium text-[#FFFDF9] hover:bg-[#523221]"
            >
              {editingStaffId ? 'ذخیره تغییرات دسترسی' : 'ایجاد حساب کاربری'}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
