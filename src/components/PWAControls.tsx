import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Share2, Smartphone, Wifi, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import {
  canUseWebShare,
  copyTextToClipboard,
  resolveCurrentAppOrigin,
  shareInstallLink,
} from '../services/installShareService.ts';
import { Dialog } from './DataState.tsx';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 rounded-xs border border-[#C89B3C]/60 bg-[#FAF6F0] px-2.5 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8] transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 text-[#B86B2B]" />
        نصب برنامه
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-2.5 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-[#B86B2B]" />
          نصب روی آیفون
        </button>
        <Dialog open={showIOSGuide} onClose={() => setShowIOSGuide(false)} title="نصب شیرینی‌یار روی آیفون و آیپد" maxWidthClass="max-w-sm">
          <ol className="space-y-2.5 text-xs text-[#5C4334] leading-relaxed list-decimal pr-5">
            <li>در نوار پایین مرورگر Safari دکمه <strong>Share</strong> (اشتراک‌گذاری) را لمس کنید.</li>
            <li>صفحه را به پایین بکشید و گزینه <strong>Add to Home Screen</strong> را انتخاب کنید.</li>
            <li>گزینه <strong>Add</strong> را بزنید تا آیکون شیرینی‌یار روی صفحه اصلی نصب شود.</li>
          </ol>
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            className="mt-4 w-full rounded-xs bg-[#3D2417] py-2 text-xs font-medium text-[#FFFDF9]"
          >
            متوجه شدم
          </button>
        </Dialog>
      </>
    );
  }

  return null;
};

export const InstallSharePanel: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const originInfo = useMemo(() => resolveCurrentAppOrigin(), []);
  const webShareSupported = useMemo(() => canUseWebShare(), []);
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const handleCopy = async () => {
    setActionError(null);
    setShareFeedback(null);
    try {
      await copyTextToClipboard(originInfo.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'خطا در کپی لینک');
    }
  };

  const handleShare = async () => {
    setActionError(null);
    setShareFeedback(null);
    try {
      const res = await shareInstallLink(originInfo.url);
      if (res === 'shared') {
        setShareFeedback('لینک نصب برنامه آماده اشتراک‌گذاری شد.');
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'خطا در اشتراک‌گذاری لینک');
    }
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Live connectivity & install status */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-2 flex items-center justify-between gap-2">
          <span className="text-[#5C4334]">وضعیت اتصال اینترنت:</span>
          <span
            className={`inline-flex items-center gap-1 font-bold ${
              isOnline ? 'text-emerald-800' : 'text-amber-900'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {isOnline ? 'آنلاین (آماده نصب و بروزرسانی)' : 'آفلاین (ذخیره‌سازی محلی فعال)'}
          </span>
        </div>

        <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-2 flex items-center justify-between gap-2">
          <span className="text-[#5C4334]">وضعیت اجرا:</span>
          <span className="font-bold text-[#3D2417]">
            {isInstalled ? 'نصب‌شده (حالت مستقل)' : 'در حال اجرا در مرورگر'}
          </span>
        </div>
      </div>

      {/* Live Origin URL + Copy + Share */}
      <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[#3D2417]">لینک نصب و دسترسی مستقیم برنامه</span>
          <span
            className={`text-[11px] font-medium ${
              originInfo.isHttps
                ? 'text-emerald-800'
                : originInfo.isLocalhost
                ? 'text-[#B86B2B]'
                : 'text-red-700'
            }`}
          >
            {originInfo.isHttps
              ? 'ارتباط امن HTTPS فعال'
              : originInfo.isLocalhost
              ? 'محیط محلی (Localhost)'
              : 'برای نصب عمومی، انتشار روی HTTPS الزامی است'}
          </span>
        </div>

        <div
          dir="ltr"
          className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs text-left text-[#2A1810] font-mono break-all select-all"
        >
          {originInfo.url || 'نشانی در دسترس نیست'}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={!originInfo.url}
            className="inline-flex items-center gap-1.5 rounded-xs bg-[#3D2417] px-3 py-1.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221] disabled:opacity-50"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'لینک کپی شد' : 'کپی لینک نصب'}
          </button>

          {webShareSupported && (
            <button
              type="button"
              onClick={() => void handleShare()}
              disabled={!originInfo.url}
              className="inline-flex items-center gap-1.5 rounded-xs border border-[#C89B3C] bg-[#FFFDF9] px-3 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8] disabled:opacity-50"
            >
              <Share2 className="w-3.5 h-3.5 text-[#B86B2B]" />
              اشتراک‌گذاری لینک
            </button>
          )}

          {isInstallable && !isInstalled && (
            <button
              type="button"
              onClick={() => void install()}
              className="inline-flex items-center gap-1.5 rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
            >
              <Download className="w-3.5 h-3.5 text-[#B86B2B]" />
              نصب مستقیم روی این دستگاه
            </button>
          )}
        </div>

        {shareFeedback && <p className="text-[11px] text-emerald-800">{shareFeedback}</p>}
        {actionError && <p className="text-[11px] text-red-700">{actionError}</p>}
      </div>

      {/* Platform install guide */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        <div className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] p-2.5 space-y-1">
          <div className="font-bold text-[#3D2417]">اندروید (Chrome)</div>
          <p className="text-[11px] text-[#5C4334] leading-relaxed">
            دکمه «نصب برنامه» در بالای صفحه یا منوی سه‌نقطه مرورگر ← <strong>Install app / Add to Home screen</strong> را بزنید.
          </p>
        </div>

        <div className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] p-2.5 space-y-1">
          <div className="font-bold text-[#3D2417]">آیفون و آیپد (Safari)</div>
          <p className="text-[11px] text-[#5C4334] leading-relaxed">
            در Safari دکمه <strong>Share</strong> و سپس <strong>Add to Home Screen</strong> را لمس کنید {isIOS ? '(حالت iOS فعال است)' : ''}.
          </p>
        </div>

        <div className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] p-2.5 space-y-1">
          <div className="font-bold text-[#3D2417]">کامپیوتر (Chrome / Edge)</div>
          <p className="text-[11px] text-[#5C4334] leading-relaxed">
            روی آیکون نصب در نوار آدرس مرورگر یا منوی مرورگر ← <strong>Install شیرینی‌یار</strong> کلیک کنید.
          </p>
        </div>
      </div>

      {/* Important data separation notice */}
      <div className="rounded-xs border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950 leading-relaxed">
        <strong>نکته بسیار مهم درباره نصب روی دستگاه جدید:</strong> اطلاعات شما به‌صورت امن و محلی در حافظه همین دستگاه نگهداری می‌شوند؛ بنابراین نصب برنامه روی گوشی یا کامپیوتر جدید، اطلاعات دستگاه قبلی را خودکار منتقل نمی‌کند. برای انتقال اطلاعات، در دستگاه قبلی از بخش «تنظیمات و پشتیبان» فایل Backup تهیه و در دستگاه جدید بازیابی کنید.
      </div>
    </div>
  );
};

export const InstallShareButton: React.FC = () => {
  const { isInstalled } = usePWAInstall();
  const [open, setOpen] = useState(false);

  if (isInstalled) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8] transition-colors whitespace-nowrap shrink-0"
        title="لینک نصب و اشتراک‌گذاری برنامه"
      >
        <Smartphone className="w-3.5 h-3.5 text-[#B86B2B]" />
        <span className="hidden sm:inline">لینک نصب</span>
      </button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="لینک نصب و اشتراک‌گذاری برنامه شیرینی‌یار"
        maxWidthClass="max-w-2xl"
      >
        <InstallSharePanel />
      </Dialog>
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-16 lg:bottom-4 left-4 z-40 flex items-center gap-2 rounded-xs border border-amber-700/30 bg-amber-900 px-3 py-1.5 text-xs font-medium text-amber-50 shadow-md no-print">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>حالت آفلاین — داده‌ها در حافظه محلی دستگاه ذخیره می‌شوند</span>
    </div>
  );
};
