import React, { useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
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
