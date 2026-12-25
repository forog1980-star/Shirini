import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpenCheck,
  CheckCircle2,
  Compass,
  FileSpreadsheet,
  KeyRound,
  Lightbulb,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { ModuleId } from '../../app/WorkshopContext.tsx';
import { toPersianDigits } from '../../lib/numbers/persian.ts';
import { GUIDE_TOPICS, GuideVisualTag } from './guideData.ts';

interface GuidePageProps {
  onNavigate?: (moduleId: ModuleId) => void;
}

function tagClass(tone: GuideVisualTag['tone']): string {
  switch (tone) {
    case 'dark':
      return 'border-[#3D2417]/20 bg-[#3D2417] text-[#FFFDF9]';
    case 'caramel':
      return 'border-[#B86B2B]/30 bg-[#B86B2B]/15 text-[#7C3F12]';
    case 'emerald':
      return 'border-emerald-200 bg-emerald-50 text-emerald-900';
    case 'amber':
      return 'border-amber-300 bg-amber-50 text-amber-950';
    case 'red':
      return 'border-red-200 bg-red-50 text-red-900';
    default:
      return 'border-[#E5D9C8] bg-[#FAF6F0] text-[#5C4334]';
  }
}

export const GuidePage: React.FC<GuidePageProps> = ({ onNavigate }) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  const categories = useMemo(() => {
    const seen = new Set<string>();
    for (const topic of GUIDE_TOPICS) {
      seen.add(topic.category);
    }
    return ['ALL', ...Array.from(seen)];
  }, []);

  const filteredTopics = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GUIDE_TOPICS.filter((topic) => {
      if (selectedCategory !== 'ALL' && topic.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        topic.title,
        topic.category,
        topic.purpose,
        topic.example,
        ...topic.steps,
        ...topic.visualSteps,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [query, selectedCategory]);

  const jumpToTopic = (id: string) => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(`guide-topic-${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-3">
      {/* Intro & Search Header */}
      <section className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#3D2417] flex items-center gap-2">
              <BookOpenCheck className="w-5 h-5 text-[#B86B2B] shrink-0" />
              <span>راهنمای جامع استفاده از شیرینی‌یار</span>
            </h2>
            <p className="text-xs text-[#5C4334] leading-relaxed max-w-3xl">
              این راهنما بدون اصطلاحات پیچیده فنی و به‌زبان ساده، کاربرد هر بخش، مراحل گام‌به‌گام کار روزانه، مثال‌های واقعی شیرینی‌پزی و نحوه نصب و پشتیبان‌گیری را توضیح می‌دهد.
            </p>
          </div>
          <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-1.5 text-xs font-semibold text-[#3D2417] shrink-0">
            شامل {toPersianDigits(GUIDE_TOPICS.length)} بخش کاربردی
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-[#7C6556] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجو در راهنما (مثلاً: سفارش، ضایعات، Markup، نصب آیفون، پشتیبان...)"
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] pr-9 pl-3 py-2 text-xs text-[#2A1810]"
            />
          </div>
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs text-[#3D2417]"
            aria-label="فیلتر دسته‌بندی راهنما"
          >
            <option value="ALL">همه دسته‌ها ({toPersianDigits(GUIDE_TOPICS.length)} موضوع)</option>
            {categories
              .filter((c) => c !== 'ALL')
              .map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
          </select>
        </div>

        {/* Quick Table of Contents */}
        <div className="pt-2 border-t border-[#EFE6D8]">
          <div className="text-[11px] font-semibold text-[#7C6556] mb-1.5 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-[#B86B2B]" />
            <span>فهرست سریع موضوعات (برای پرش به هر بخش کلیک کنید):</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
            {GUIDE_TOPICS.map((topic) => (
              <button
                key={topic.id}
                type="button"
                onClick={() => {
                  setSelectedCategory('ALL');
                  setQuery('');
                  setTimeout(() => jumpToTopic(topic.id), 30);
                }}
                className="press-tile rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] hover:bg-[#F3ECE1] px-2.5 py-1.5 text-right text-[11px] text-[#2A1810] flex items-center gap-2 transition-colors"
              >
                <span className="w-5 h-5 rounded-xs bg-[#3D2417] text-[#FFFDF9] text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                  {toPersianDigits(topic.orderNumber)}
                </span>
                <span className="truncate font-medium">{topic.title}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Topic Cards */}
      {filteredTopics.length === 0 ? (
        <div className="rounded-sm border border-dashed border-[#D8C6AF] bg-[#FFFDF9] p-6 text-center space-y-2">
          <p className="text-xs font-semibold text-[#3D2417]">موضوعی مطابق عبارت جستجو یافت نشد.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSelectedCategory('ALL');
            }}
            className="rounded-xs bg-[#3D2417] px-3 py-1.5 text-xs text-[#FFFDF9]"
          >
            نمایش همه {toPersianDigits(GUIDE_TOPICS.length)} موضوع
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTopics.map((topic) => (
            <article
              key={topic.id}
              id={`guide-topic-${topic.id}`}
              className="scroll-mt-14 rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-3"
            >
              {/* Topic Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#EFE6D8]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-xs bg-[#3D2417] text-[#FFFDF9] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                    {toPersianDigits(topic.orderNumber)}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium text-[#B86B2B]">{topic.category}</div>
                    <h3 className="text-sm font-bold text-[#3D2417]">{topic.title}</h3>
                  </div>
                </div>

                {onNavigate && topic.targetModule && (
                  <button
                    type="button"
                    onClick={() => onNavigate(topic.targetModule!)}
                    className="inline-flex items-center gap-1 rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] hover:bg-[#EFE6D8] px-2.5 py-1.5 text-[11px] font-medium text-[#3D2417] shrink-0"
                  >
                    <span>{topic.targetLabel ?? 'رفتن به این بخش'}</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Purpose + Visual Guide */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div className="lg:col-span-2 space-y-2.5">
                  {/* کاربرد */}
                  <div className="rounded-xs border border-[#EFE6D8] bg-[#FAF6F0] p-3 space-y-1">
                    <div className="text-[11px] font-bold text-[#3D2417] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#B86B2B]" />
                      <span>کاربرد این بخش</span>
                    </div>
                    <p className="text-xs text-[#2A1810] leading-relaxed">{topic.purpose}</p>
                  </div>

                  {/* مراحل انجام کار */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#3D2417] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                      <span>مراحل انجام کار</span>
                    </div>
                    <ol className="space-y-1.5 pr-1">
                      {topic.steps.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-xs text-[#2A1810] leading-relaxed">
                          <span className="w-5 h-5 rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] text-[10px] font-bold text-[#3D2417] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            {toPersianDigits(idx + 1)}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  {/* مثال عملی */}
                  <div className="rounded-xs border border-[#C89B3C]/40 bg-amber-50/60 p-3 space-y-1">
                    <div className="text-[11px] font-bold text-[#7C3F12] flex items-center gap-1.5">
                      <Lightbulb className="w-3.5 h-3.5 text-[#B86B2B]" />
                      <span>مثال عملی کارگاه</span>
                    </div>
                    <p className="text-xs text-[#2A1810] leading-relaxed">{topic.example}</p>
                  </div>
                </div>

                {/* Real UI Flow & Badge Reference (no fabricated screenshots) */}
                <aside className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-3 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold text-[#3D2417] pb-1.5 border-b border-[#E5D9C8]">
                      {topic.visualTitle}
                    </div>
                    <div className="space-y-1.5">
                      {topic.visualSteps.map((vs, idx) => (
                        <div
                          key={idx}
                          className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-2.5 py-1.5 text-[11px] text-[#3D2417] font-medium"
                        >
                          {toPersianDigits(idx + 1)}. {vs}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-[#E5D9C8]">
                    <div className="text-[10px] text-[#7C6556]">نشانگرها و برچسب‌های واقعی این بخش:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {topic.visualTags.map((tag) => (
                        <span
                          key={tag.label}
                          className={`inline-block rounded-xs border px-2 py-0.5 text-[10px] font-medium ${tagClass(
                            tag.tone
                          )}`}
                        >
                          {tag.label}
                        </span>
                      ))}
                    </div>
                  </div>
                </aside>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Final Summary Section (صفحه آخر راهنمای نرم‌افزار) */}
      <section
        id="guide-final-summary"
        className="rounded-sm border border-[#C89B3C]/60 bg-[#FFFDF9] p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#EFE6D8]">
          <div>
            <div className="text-[11px] font-semibold text-[#B86B2B]">جمع‌بندی نهایی و صفحه آخر راهنما</div>
            <h3 className="text-sm font-bold text-[#3D2417]">
              مهم‌ترین بخش‌های تنظیمات، سطح دسترسی، صدور کلید پشتیبانی و گزارش‌ها
            </h3>
          </div>
          <span className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-semibold text-[#3D2417] tabular-nums">
            شیرینی‌یار · نسخه ۱.۰.۰
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
          {/* 1. Settings & RBAC Summary */}
          <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-3 flex flex-col justify-between gap-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#3D2417]">
                <ShieldCheck className="w-4 h-4 text-[#B86B2B] shrink-0" />
                <span>۱. تنظیمات کارگاه و نقش کارمندان و صندوق‌داران</span>
              </div>
              <p className="text-[11px] text-[#4B3629] leading-relaxed">
                در بخش «تنظیمات و پشتیبان» می‌توانید مشخصات فاکتور، واحد نمایش (تومان یا ریال)، روش محاسبه قیمت و گذرواژه مدیر را تعیین کنید و برای «صندوق‌دار» یا «کارمند کارگاه» نام کاربری مجزا با سطح دسترسی مشخص به هر ماژول بسازید. دسترسی به تنظیمات و پشتیبان‌گیری همیشه ویژه مدیر باقی می‌ماند.
              </p>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex items-center justify-between gap-2 rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] hover:bg-[#EFE6D8] px-2.5 py-1.5 text-[11px] font-medium text-[#3D2417]"
              >
                <span>باز کردن تنظیمات و تعریف کاربران</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 2. Backup & Checksum Key Issuance Summary */}
          <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-3 flex flex-col justify-between gap-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#3D2417]">
                <KeyRound className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>۲. صدور کلید پشتیبانی (Checksum) و بازیابی اتمیک</span>
              </div>
              <p className="text-[11px] text-[#4B3629] leading-relaxed">
                با زدن «صدور کلید و فایل پشتیبانی (Backup)»، کل اطلاعات کارگاه شامل مشتریان، سفارش‌ها، دستور ساخت‌ها و کاربران در فایل JSON ذخیره و «کلید یکتای Checksum» صادر می‌شود تا هنگام انتقال به دستگاه جدید یا بازیابی اتمیک، اصالت کامل داده‌ها تضمین شود.
              </p>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex items-center justify-between gap-2 rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] hover:bg-[#EFE6D8] px-2.5 py-1.5 text-[11px] font-medium text-[#3D2417]"
              >
                <span>ورود به صدور کلید و فایل پشتیبانی</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 3. Reports, Aging 30-50 & Stimulsoft Excel Summary */}
          <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-3 flex flex-col justify-between gap-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#3D2417]">
                <FileSpreadsheet className="w-4 h-4 text-emerald-800 shrink-0" />
                <span>۳. گزارش‌ها، گزارش سنی ۳۰-۵۰ و خروجی اکسل استیمول‌سافت</span>
              </div>
              <p className="text-[11px] text-[#4B3629] leading-relaxed">
                گزارش سود و زیان تفصیلی سفارش‌های تحویل‌شده، سه‌گانه سود کارگاه و گزارش سنی مطالبات (۰ تا ۳۰ و ۳۰ تا ۵۰ روز) وضعیت نقدینگی را دقیق نشان می‌دهند؛ برای خروجی یک‌جا و استاندارد اکسل از جداول کارگاه، بخش مجزای «خروجی اکسل (استیمول‌سافت)» آماده است.
              </p>
            </div>
            {onNavigate && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="inline-flex items-center justify-center gap-1 rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] hover:bg-[#EFE6D8] px-2 py-1.5 text-[11px] font-medium text-[#3D2417]"
                >
                  <span>گزارش‌ها</span>
                  <ArrowLeft className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('exports')}
                  className="inline-flex items-center justify-center gap-1 rounded-xs bg-emerald-800 hover:bg-emerald-900 px-2 py-1.5 text-[11px] font-medium text-white"
                >
                  <span>خروجی اکسل</span>
                  <ArrowLeft className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Verified Technical & Creator Specification Strip */}
        <div className="rounded-xs border border-[#EFE6D8] bg-[#FAF6F0]/70 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C4334]">
          <div>
            <span className="font-bold text-[#3D2417]">مشخصات فنی و پشتیبانی سامانه: </span>
            محاسبه مالی دقیق ریالی (Decimal.js) · تقویم رسمی هجری شمسی · ذخیره‌سازی آفلاین و مستقل IndexedDB · خروجی اکسل راست‌به‌چپ
          </div>
          <div className="flex flex-wrap items-center gap-3 tabular-nums text-[#3D2417]">
            <span>تولید و توسعه: گروه نرم‌افزاری آسان‌ساز (Asan saz · ایران)</span>
            <span dir="ltr">09198675179 · mahdyabbasy@yahoo.com</span>
          </div>
        </div>
      </section>
    </div>
  );
};
