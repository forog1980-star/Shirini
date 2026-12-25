import React, { useEffect, useState } from 'react';
import {
  ArrowUp,
  BarChart3,
  BookOpen,
  Calculator,
  CreditCard,
  FileSpreadsheet,
  HelpCircle,
  Info,
  LayoutDashboard,
  Lock,
  Menu,
  Package,
  Receipt,
  Settings,
  ShoppingBag,
  Tag,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { ModuleId, useWorkshop } from '../app/WorkshopContext.tsx';
import { CurrencyDisplay, UserRole, WorkspaceMode } from '../types/domain.ts';
import { USER_ROLE_LABELS_FA } from '../services/rbacService.ts';
import {
  InstallShareButton,
  OfflineIndicator,
  PWAInstallButton,
} from '../components/PWAControls.tsx';

interface NavItem {
  id: ModuleId;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'داشبورد', icon: LayoutDashboard },
  { id: 'orders', label: 'سفارش‌ها', icon: ShoppingBag },
  { id: 'customers', label: 'مشتریان', icon: Users },
  { id: 'products', label: 'محصولات و دستور ساخت', icon: BookOpen },
  { id: 'materials', label: 'مواد اولیه', icon: Package },
  { id: 'purchases', label: 'خرید مواد', icon: Receipt },
  { id: 'costing', label: 'بهای تمام‌شده', icon: Calculator },
  { id: 'pricing', label: 'قیمت‌گذاری', icon: Tag },
  { id: 'expenses', label: 'هزینه‌های کارگاه', icon: Wallet },
  { id: 'payments', label: 'پرداخت‌ها', icon: CreditCard },
  { id: 'reports', label: 'گزارش‌ها', icon: BarChart3 },
  { id: 'exports', label: 'خروجی اکسل (استیمول‌سافت)', icon: FileSpreadsheet },
  { id: 'settings', label: 'تنظیمات و پشتیبان', icon: Settings },
  { id: 'guide', label: 'راهنمای استفاده', icon: HelpCircle },
  { id: 'about', label: 'درباره ما', icon: Info },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activeModule,
    setActiveModule,
    canGoBack,
    goBack,
    mode,
    switchMode,
    demoPermanentlyEnded,
    settings,
    toggleCurrencyDisplay,
    logout,
    hasPasswordConfigured,
    activeUser,
    canAccess,
    toasts,
    dismissToast,
  } = useWorkshop();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setShowScrollTop(window.scrollY >= 450);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const visibleNavItems = NAV_ITEMS.filter((item) => canAccess(item.id));
  const currentNav = NAV_ITEMS.find((n) => n.id === activeModule) ?? NAV_ITEMS[0];
  const isAdmin = activeUser?.role === UserRole.ADMIN;

  const handleSelect = (id: ModuleId) => {
    setActiveModule(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#2A1810] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 lg:right-0 border-l border-[#E5D9C8] bg-[#FFFDF9] no-print z-30">
        <div className="px-4 py-3.5 border-b border-[#EFE6D8]">
          <div className="flex items-center gap-2.5">
            <img
              src={settings.logoDataUrl || '/assets/aistudio/1798227948359_1625ecdb.jpg'}
              alt="لوگوی شیرینی‌یار"
              className="w-9 h-9 rounded-full object-cover border border-[#E5D9C8] bg-white shrink-0"
            />
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#3D2417] truncate">شیرینی‌یار</div>
              <div className="text-[11px] text-[#7C6556] truncate">{settings.workshopName}</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            const isGuide = item.id === 'guide';
            const isAbout = item.id === 'about';
            const itemColorClass = isGuide
              ? active
                ? 'border border-[#164A3E] bg-[#164A3E] text-[#FFFDF9] font-medium'
                : 'border border-[#A9D1C4] bg-[#EAF5F1] text-[#164A3E] font-medium hover:bg-[#D8ECE5]'
              : isAbout
              ? active
                ? 'border border-[#28345E] bg-[#28345E] text-[#FFFDF9] font-medium'
                : 'border border-[#C2C8E4] bg-[#EEF0FA] text-[#28345E] font-medium hover:bg-[#E1E5F5]'
              : active
              ? 'bg-[#3D2417] text-[#FFFDF9] font-medium'
              : 'text-[#5C4334] hover:bg-[#F3ECE1] hover:text-[#2A1810]';

            return (
              <React.Fragment key={item.id}>
                {isGuide && <div className="my-1.5 border-t border-[#EFE6D8]" aria-hidden="true" />}
                <button
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`w-full flex items-center gap-2.5 rounded-xs px-3 py-2 text-[13px] transition-colors text-right whitespace-nowrap ${itemColorClass}`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        <div className="p-2.5 border-t border-[#EFE6D8] space-y-1.5">
          {activeUser && (
            <div className="rounded-xs border border-[#EFE6D8] bg-[#FAF6F0] px-2.5 py-1.5 text-[11px] text-[#3D2417] flex items-center justify-between gap-1.5">
              <span className="font-semibold truncate">{activeUser.fullName}</span>
              <span className="text-[#B86B2B] shrink-0">{USER_ROLE_LABELS_FA[activeUser.role]}</span>
            </div>
          )}
          {isAdmin && !demoPermanentlyEnded ? (
            <div className="rounded-xs bg-[#F3ECE1] p-1 grid grid-cols-2 gap-1 text-xs">
              <button
                type="button"
                onClick={() => void switchMode(WorkspaceMode.REAL)}
                className={`rounded-xs py-1.5 font-medium transition-colors ${
                  mode === WorkspaceMode.REAL
                    ? 'bg-[#FFFDF9] text-[#3D2417] shadow-xs'
                    : 'text-[#7C6556] hover:text-[#2A1810]'
                }`}
              >
                داده واقعی
              </button>
              <button
                type="button"
                onClick={() => void switchMode(WorkspaceMode.DEMO)}
                className={`rounded-xs py-1.5 font-medium transition-colors ${
                  mode === WorkspaceMode.DEMO
                    ? 'bg-[#B86B2B] text-[#FFFDF9] shadow-xs'
                    : 'text-[#7C6556] hover:text-[#2A1810]'
                }`}
              >
                محیط آزمایشی
              </button>
            </div>
          ) : demoPermanentlyEnded ? (
            <div className="rounded-xs border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-medium text-emerald-900 text-center">
              محیط عملیاتی: داده واقعی کارگاه
            </div>
          ) : null}
          {hasPasswordConfigured && (
            <button
              type="button"
              onClick={logout}
              className="w-full flex items-center justify-center gap-2 rounded-xs border border-[#E5D9C8] py-1.5 text-xs font-medium text-[#5C4334] hover:bg-[#F3ECE1] transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
              خروج و قفل سامانه
            </button>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pr-60 flex flex-col min-h-screen pb-16 lg:pb-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 h-12 border-b border-[#E5D9C8] bg-[#FFFDF9]/95 backdrop-blur-xs px-3 lg:px-5 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2 min-w-0">
            {canGoBack && (
              <button
                type="button"
                onClick={goBack}
                className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8] shrink-0"
                title="بازگشت"
              >
                بازگشت
              </button>
            )}
            <img
              src={settings.logoDataUrl || '/assets/aistudio/1798227948359_1625ecdb.jpg'}
              alt="شیرینی‌یار"
              className="lg:hidden w-7 h-7 rounded-full object-cover border border-[#E5D9C8] bg-white shrink-0"
            />
            <span className="lg:hidden font-bold text-[#3D2417] text-sm shrink-0">شیرینی‌یار</span>
            <span className="hidden lg:inline text-xs text-[#7C6556]">مدیریت کارگاه</span>
            <span className="text-[#D8C6AF]" aria-hidden="true">/</span>
            <h1 className="text-sm font-bold text-[#3D2417] truncate">
              {currentNav.label}
            </h1>
            {mode === WorkspaceMode.DEMO && (
              <span className="text-xs font-medium text-[#B86B2B] whitespace-nowrap shrink-0">
                (حالت آزمایشی)
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton />
            <InstallShareButton />
            <button
              type="button"
              onClick={() => void toggleCurrencyDisplay()}
              className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8] transition-colors whitespace-nowrap shrink-0"
              title="تغییر واحد نمایش مبلغ"
            >
              واحد: {settings.currencyDisplay === CurrencyDisplay.TOMAN ? 'تومان' : 'ریال'}
            </button>
          </div>
        </header>

        {/* Viewport Content */}
        <main className="flex-1 px-3 py-3.5 lg:px-5 lg:py-4 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation (<= 15% height cap) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#E5D9C8] bg-[#FFFDF9]/95 backdrop-blur-md pb-safe no-print">
        <div className="grid grid-cols-5 h-14 items-center">
          {[
            NAV_ITEMS[0], // داشبورد
            NAV_ITEMS[1], // سفارش‌ها
            NAV_ITEMS[3], // محصولات
            NAV_ITEMS[4], // مواد اولیه
          ]
            .filter((item) => canAccess(item.id))
            .map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`flex flex-col items-center justify-center gap-1 h-full text-[11px] font-medium ${
                  active ? 'text-[#B86B2B]' : 'text-[#7C6556]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-[64px]">{item.label.split(' ')[0]}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center gap-1 h-full text-[11px] font-medium text-[#3D2417]"
          >
            <Menu className="w-5 h-5" />
            <span>بخش‌ها</span>
          </button>
        </div>
      </nav>

      {/* Mobile All-Modules Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-[#2A1810]/45 backdrop-blur-xs flex items-end no-print">
          <div className="w-full rounded-t-sm bg-[#FFFDF9] border-t border-[#E5D9C8] p-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-[#EFE6D8]">
              <span className="text-sm font-bold text-[#3D2417]">تمام بخش‌های شیرینی‌یار</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xs text-[#5C4334]"
                aria-label="بستن منو"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-3">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                const isGuide = item.id === 'guide';
                const isAbout = item.id === 'about';
                const mobileColorClass = isGuide
                  ? active
                    ? 'border-[#164A3E] bg-[#164A3E] text-[#FFFDF9]'
                    : 'border-[#A9D1C4] bg-[#EAF5F1] text-[#164A3E]'
                  : isAbout
                  ? active
                    ? 'border-[#28345E] bg-[#28345E] text-[#FFFDF9]'
                    : 'border-[#C2C8E4] bg-[#EEF0FA] text-[#28345E]'
                  : active
                  ? 'border-[#3D2417] bg-[#3D2417] text-[#FFFDF9]'
                  : 'border-[#E5D9C8] bg-[#FAF6F0] text-[#2A1810]';

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`flex items-center gap-2 rounded-xs border p-2.5 text-xs font-medium text-right min-h-[44px] ${mobileColorClass}`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
            {!demoPermanentlyEnded ? (
              <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-[#EFE6D8]">
                <button
                  type="button"
                  onClick={() => {
                    void switchMode(WorkspaceMode.REAL);
                    setMobileMenuOpen(false);
                  }}
                  className={`rounded-xs py-2 text-xs font-medium border ${
                    mode === WorkspaceMode.REAL
                      ? 'bg-[#3D2417] text-[#FFFDF9] border-[#3D2417]'
                      : 'bg-[#FFFDF9] text-[#5C4334] border-[#E5D9C8]'
                  }`}
                >
                  داده واقعی کارگاه
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void switchMode(WorkspaceMode.DEMO);
                    setMobileMenuOpen(false);
                  }}
                  className={`rounded-xs py-2 text-xs font-medium border ${
                    mode === WorkspaceMode.DEMO
                      ? 'bg-[#B86B2B] text-[#FFFDF9] border-[#B86B2B]'
                      : 'bg-[#FFFDF9] text-[#5C4334] border-[#E5D9C8]'
                  }`}
                >
                  محیط آزمایشی
                </button>
              </div>
            ) : (
              <div className="pt-2.5 border-t border-[#EFE6D8]">
                <div className="rounded-xs border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-medium text-emerald-900 text-center">
                  محیط عملیاتی فعال: داده واقعی کارگاه
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Toast Notifications */}
      <div className="fixed top-14 left-4 z-50 space-y-1.5 max-w-sm no-print">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`flex items-center justify-between gap-2.5 rounded-sm border px-3 py-2.5 text-xs font-medium shadow-md ${
              toast.tone === 'error'
                ? 'border-red-300 bg-red-50 text-red-900'
                : toast.tone === 'info'
                ? 'border-[#C89B3C]/40 bg-[#FFFDF9] text-[#3D2417]'
                : 'border-emerald-300 bg-emerald-50 text-emerald-950'
            }`}
          >
            <span>{toast.text}</span>
            <button type="button" onClick={() => dismissToast(toast.id)} className="shrink-0 opacity-70 hover:opacity-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Floating Circular Scroll-to-Top Button (activates at >= 450px, fades out below) */}
      <button
        type="button"
        onClick={scrollToTop}
        aria-hidden={!showScrollTop}
        aria-label="به سمت بالا"
        title="به سمت بالا"
        tabIndex={showScrollTop ? 0 : -1}
        className={`fixed left-4 bottom-20 lg:bottom-5 z-40 no-print w-10 h-10 rounded-full border border-[#3D2417] bg-[#3D2417] text-[#FFFDF9] shadow-md flex items-center justify-center transition-all duration-200 ${
          showScrollTop
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-2 pointer-events-none'
        }`}
      >
        <ArrowUp className="w-4 h-4" />
      </button>

      <OfflineIndicator />
    </div>
  );
};
