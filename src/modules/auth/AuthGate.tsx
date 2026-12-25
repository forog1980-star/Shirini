import React, { useEffect, useState } from 'react';
import { ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { WorkspaceMode } from '../../types/domain.ts';

export const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    mode,
    switchMode,
    demoPermanentlyEnded,
    isAuthenticated,
    hasPasswordConfigured,
    isDefaultAdminPassword,
    loginWithDetails,
    setupAdminPassword,
    enterDemoSession,
    settings,
    loading,
  } = useWorkshop();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [workshopName, setWorkshopName] = useState(settings.workshopName || 'کارگاه شیرینی‌یار');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setUsername('');
    setPassword('');
    setConfirmPassword('');
    setError(null);
    setWorkshopName(settings.workshopName || 'کارگاه شیرینی‌یار');
  }, [mode, settings.workshopName]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="text-sm text-[#5C4334]">در حال بارگذاری اطلاعات کارگاه...</div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <>{children}</>;
  }

  const isDemoMode = mode === WorkspaceMode.DEMO;
  const hasStaffAccounts = (settings.staffAccounts ?? []).some((u) => u.active);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!password) {
      setError('لطفاً گذرواژه را وارد کنید.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await loginWithDetails(password, username);
      if (!res.ok) {
        setError(res.reason || 'نام کاربری یا گذرواژه واردشده نادرست است.');
      } else {
        setUsername('');
        setPassword('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 4) {
      setError('گذرواژه باید حداقل ۴ کاراکتر باشد.');
      return;
    }
    if (password !== confirmPassword) {
      setError('تکرار گذرواژه با گذرواژه اصلی مطابقت ندارد.');
      return;
    }
    setSubmitting(true);
    try {
      await setupAdminPassword(password, workshopName);
      setPassword('');
      setConfirmPassword('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-3">
      <div className="w-full max-w-md rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-5">
        <div className="flex items-center gap-3 pb-3 mb-3 border-b border-[#EFE6D8]">
          <img
            src="/assets/aistudio/1798227948359_1625ecdb.jpg"
            alt="شیرینی‌یار"
            className="w-11 h-11 rounded-full object-cover border border-[#E5D9C8] bg-white shrink-0"
          />
          <div className="min-w-0">
            <h1 className="text-base font-bold text-[#3D2417]">شیرینی‌یار</h1>
            <p className="text-xs text-[#7C6556]">سامانه مدیریت کارگاه شیرینی‌پزی و حسابداری تولید</p>
          </div>
        </div>

        {/* Active Workspace Mode Indicator */}
        {(!demoPermanentlyEnded || isDemoMode) && (
          <div
            className={`mb-4 rounded-xs border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
              isDemoMode
                ? 'border-[#C89B3C]/50 bg-[#FAF6F0] text-[#7A4419]'
                : 'border-[#E5D9C8] bg-[#F3ECE1]/60 text-[#3D2417]'
            }`}
          >
            <span className="font-semibold">
              {isDemoMode ? 'محیط فعال: محیط آزمایشی (داده‌های نمونه مجزا)' : 'محیط فعال: کارگاه شیرینی‌یار'}
            </span>
            <span className="text-[11px] opacity-80 shrink-0">
              {isDemoMode ? 'ایزوله از اطلاعات کارگاه' : 'کارگاه اصلی'}
            </span>
          </div>
        )}

        {hasPasswordConfigured ? (
          <form onSubmit={(e) => void handleLogin(e)} className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#3D2417]">
              <Lock className="w-4 h-4 text-[#B86B2B] shrink-0" />
              <span>{isDemoMode ? 'ورود به محیط آزمایشی (قفل‌شده)' : 'ورود به کارگاه شیرینی‌یار'}</span>
            </div>
            <p className="text-xs text-[#7C6556] leading-relaxed">
              {isDemoMode
                ? 'برای بازگشایی محیط آزمایشی، گذرواژه محیط آزمایشی را وارد کنید یا به محیط کارگاه بازگردید.'
                : hasStaffAccounts
                ? 'مدیر کارگاه با گذرواژه اصلی (نام کاربری خالی یا admin) و کارمندان یا صندوق‌داران با نام کاربری و گذرواژه اختصاصی خود وارد شوند.'
                : 'برای دسترسی به سفارش‌ها، قیمت تمام‌شده و اطلاعات مشتریان کارگاه، گذرواژه ورود را وارد کنید.'}
            </p>
            {isDefaultAdminPassword && !isDemoMode && (
              <div className="rounded-xs border border-[#C89B3C]/40 bg-[#FAF6F0] px-3 py-2 text-[11px] text-[#5C4334] leading-relaxed">
                <strong>ورود اولیه مدیر:</strong> نام کاربری را خالی بگذارید (یا <code dir="ltr">admin</code> بنویسید) و گذرواژه را <code dir="ltr" className="font-bold text-[#3D2417]">0000</code> (چهار صفر) وارد کنید. پس از ورود می‌توانید در تنظیمات رمز را تغییر دهید و کاربر جدید بسازید.
              </div>
            )}
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">
                نام کاربری (برای کارمند / صندوق‌دار — مدیر خالی بگذارد)
              </label>
              <input
                type="text"
                dir="ltr"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left outline-none focus:border-[#B86B2B]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">گذرواژه</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isDemoMode ? 'گذرواژه پیش‌فرض: 0000' : isDefaultAdminPassword ? 'پیش‌فرض مدیر: 0000' : 'گذرواژه ورود'}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none focus:border-[#B86B2B]"
              />
            </div>
            {error && <p className="text-xs text-red-700">{error}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xs bg-[#3D2417] py-2 text-sm font-medium text-[#FFFDF9] hover:bg-[#523221] transition-colors disabled:opacity-60"
            >
              {submitting
                ? 'در حال بررسی...'
                : isDemoMode
                ? 'ورود به محیط آزمایشی'
                : 'ورود به برنامه'}
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleSetup(e)} className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#3D2417]">
              <ShieldCheck className="w-4 h-4 text-[#B86B2B] shrink-0" />
              <span>
                {isDemoMode ? 'تنظیم گذرواژه محیط آزمایشی' : 'راه‌اندازی اولیه مدیر کارگاه'}
              </span>
            </div>
            <p className="text-xs text-[#7C6556] leading-relaxed">
              {isDemoMode
                ? 'در محیط آزمایشی هنوز گذرواژه‌ای تعریف نشده است؛ می‌توانید گذرواژه بگذارید یا مستقیم به محیط آزمایشی یا کارگاه بروید.'
                : 'برای حفاظت از اطلاعات مالی و مشتریان کارگاه، یک گذرواژه برای مدیر تعریف کنید.'}
            </p>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">نام کارگاه</label>
              <input
                type="text"
                value={workshopName}
                onChange={(e) => setWorkshopName(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none focus:border-[#B86B2B]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">گذرواژه مدیر (حداقل ۴ کاراکتر)</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none focus:border-[#B86B2B]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">تکرار گذرواژه</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none focus:border-[#B86B2B]"
              />
            </div>
            {error && <p className="text-xs text-red-700">{error}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xs bg-[#3D2417] py-2 text-sm font-medium text-[#FFFDF9] hover:bg-[#523221] transition-colors disabled:opacity-60"
            >
              {submitting
                ? 'در حال ثبت...'
                : isDemoMode
                ? 'ذخیره و ورود به محیط آزمایشی'
                : 'ذخیره و ورود به برنامه'}
            </button>
          </form>
        )}

        <div className="mt-4 pt-3 border-t border-[#EFE6D8] space-y-2">
          {isDemoMode ? (
            <>
              <button
                type="button"
                onClick={() => void switchMode(WorkspaceMode.REAL)}
                className="w-full flex items-center justify-center gap-2 rounded-xs border border-[#3D2417]/30 bg-[#FAF6F0] py-2 px-3 text-xs font-semibold text-[#3D2417] hover:bg-[#EFE6D8] transition-colors"
              >
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                <span>بازگشت به محیط کارگاه (احراز هویت مستقل)</span>
              </button>
              {!hasPasswordConfigured && (
                <button
                  type="button"
                  onClick={() => void enterDemoSession()}
                  className="w-full rounded-xs border border-[#C89B3C]/60 bg-[#FFFDF9] py-2 px-3 text-xs font-medium text-[#7A4419] hover:bg-[#FAF6F0] transition-colors"
                >
                  ورود مستقیم به محیط آزمایشی (بدون رمز)
                </button>
              )}
              <p className="text-[11px] text-[#7C6556] text-center leading-relaxed">
                انتخاب محیط کارگاه همیشه به صفحه ورود مستقل و گذرواژه کاربری هدایت می‌شود.
              </p>
            </>
          ) : !demoPermanentlyEnded ? (
            <>
              <button
                type="button"
                onClick={() => void enterDemoSession()}
                className="w-full rounded-xs border border-[#C89B3C]/60 bg-[#FAF6F0] py-2 px-3 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8] transition-colors"
              >
                مشاهده محیط آزمایشی (با داده‌های نمونه مجزا)
              </button>
              <p className="text-[11px] text-[#7C6556] text-center leading-relaxed">
                نسخه آزمایشی از پایگاه داده کاملاً مجزا استفاده می‌کند و داده‌های کارگاه شما را تغییر نمی‌دهد.
              </p>
            </>
          ) : (
            <p className="text-[11px] text-[#7C6556] text-center leading-relaxed">
              اطلاعات کارگاه به‌صورت امن در حافظه محلی دستگاه نگهداری می‌شوند.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
