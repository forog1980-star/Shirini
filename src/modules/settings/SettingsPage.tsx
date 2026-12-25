import React, { useEffect, useState } from 'react';
import { Download, Shield, Upload } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import {
  CurrencyDisplay,
  MaterialPriceMethod,
  OverheadMethod,
  PriceRoundingStep,
  PricingMethod,
} from '../../types/domain.ts';
import { OVERHEAD_METHOD_LABELS_FA } from '../../lib/finance/index.ts';
import { formatJalaliDateTime } from '../../lib/dates/jalali.ts';
import { downloadJsonFile } from '../../services/exportService.ts';
import { hashPassword } from '../../services/authService.ts';

export const SettingsPage: React.FC = () => {
  const { settings, auditLogs, mode, repo, refresh, notify } = useWorkshop();

  const [workshopName, setWorkshopName] = useState(settings.workshopName);
  const [phone, setPhone] = useState(settings.phone);
  const [address, setAddress] = useState(settings.address);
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

  useEffect(() => {
    setWorkshopName(settings.workshopName);
    setPhone(settings.phone);
    setAddress(settings.address);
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

  const handleDownloadBackup = async () => {
    const payload = await repo.createBackupPayload();
    await refresh();
    const filename = `shiriniyar-backup-${mode.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`;
    downloadJsonFile(filename, payload);
    notify('فایل پشتیبان معتبر با Checksum تهیه و دانلود شد.');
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

  return (
    <div className="space-y-3">
      <form onSubmit={(e) => void handleSaveSettings(e)} className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-3.5">
        <h2 className="text-sm font-bold text-[#3D2417]">تنظیمات کارگاه و قوانین مالی</h2>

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
            <label className="text-xs font-medium text-[#5C4334]">تغییر گذرواژه مدیر (در صورت نیاز)</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="گذرواژه جدید"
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

      {/* Backup & Restore */}
      <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h3 className="text-sm font-bold text-[#3D2417]">پشتیبان‌گیری و بازیابی اطلاعات</h3>
            <p className="text-xs text-[#7C6556] mt-0.5">
              آخرین نسخه پشتیبان:{' '}
              {settings.lastBackupAt ? formatJalaliDateTime(settings.lastBackupAt) : 'هنوز تهیه نشده است'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownloadBackup()}
              className="inline-flex items-center gap-1.5 rounded-xs bg-[#3D2417] px-3.5 py-2 text-xs font-medium text-[#FFFDF9]"
            >
              <Download className="w-3.5 h-3.5" />
              تهیه فایل Backup
            </button>
            <label className="inline-flex items-center gap-1.5 rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3.5 py-2 text-xs font-medium text-[#3D2417] cursor-pointer hover:bg-[#EFE6D8] press-tile">
              <Upload className="w-3.5 h-3.5" />
              بازیابی از Backup
              <input type="file" accept=".json,application/json" onChange={(e) => void handleRestoreFile(e)} className="hidden" />
            </label>
          </div>
        </div>
        {restoreError && <p className="text-xs text-red-700">{restoreError}</p>}
        <p className="text-xs text-[#5C4334] leading-relaxed">
          هنگام بازیابی، ابتدا ساختار و Checksum فایل بررسی می‌شود و کل اطلاعات در یک تراکنش اتمیک جایگزین می‌گردند تا از بازیابی ناقص جلوگیری شود.
        </p>
      </div>

      {/* Phase 4 Architecture & Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#3D2417]">
            <Shield className="w-4 h-4 text-[#B86B2B]" />
            <h3>وضعیت ذخیره‌سازی و همگام‌سازی مرکزی (فاز ۴)</h3>
          </div>
          <p className="text-xs text-[#5C4334] leading-relaxed">
            در نسخه آزمایشی فعلی، داده‌ها به صورت محلی در IndexedDB دستگاه نگهداری می‌شوند (محیط آزمایشی و داده واقعی کاملاً مجزا هستند). اتصال به سرور مرکزی و PostgreSQL طبق فایل مستندات <code dir="ltr">docs/postgres_schema.sql</code> پس از تایید زیرساخت توسط شما فعال خواهد شد.
          </p>
        </div>

        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-2">
          <h3 className="text-sm font-bold text-[#3D2417]">گزارش رویدادهای حساس سامانه</h3>
          <div className="max-h-44 overflow-y-auto divide-y divide-[#EFE6D8] text-xs">
            {auditLogs.slice(0, 12).map((log) => (
              <div key={log.id} className="py-1.5 flex items-center justify-between gap-2">
                <span className="text-[#2A1810]">{log.summary}</span>
                <span className="tabular-nums text-[11px] text-[#7C6556] shrink-0">
                  {formatJalaliDateTime(log.timestamp)}
                </span>
              </div>
            ))}
            {auditLogs.length === 0 && (
              <p className="text-[#7C6556] py-3">هنوز رویداد حساسی ثبت نشده است.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
