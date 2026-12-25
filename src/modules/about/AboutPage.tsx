import React, { useState } from 'react';
import { Building2, Globe, ImageOff, Mail, Phone } from 'lucide-react';
import { CREATOR_INFO } from './creatorInfo.ts';

export const AboutPage: React.FC = () => {
  const [logoError, setLogoError] = useState(false);

  return (
    <div className="space-y-3 max-w-2xl mx-auto">
      <section className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3.5 sm:p-5 space-y-3.5">
        {/* 1. Official Creator Logo — enlarged slightly and framed in SHIRINIYAR's warm palette */}
        <div className="flex flex-col items-center justify-center rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5 sm:p-3">
          {!logoError ? (
            <div className="w-full max-w-xs sm:max-w-sm rounded-xs border border-[#EFE6D8] bg-white px-3 py-2 flex items-center justify-center">
              <img
                src={CREATOR_INFO.logoPath}
                alt={CREATOR_INFO.logoAlt}
                onError={() => setLogoError(true)}
                className="max-h-48 sm:max-h-56 w-auto h-auto max-w-full object-contain"
              />
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center text-center gap-1.5 py-2 text-[#5C4334]">
              <div className="w-10 h-10 rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] flex items-center justify-center">
                <ImageOff className="w-4 h-4 text-[#B86B2B]" />
              </div>
              <div className="text-xs font-semibold text-[#3D2417]">{CREATOR_INFO.organization}</div>
              <div className="text-[11px] text-[#7C6556]">
                محل نمایش لوگوی رسمی گروه نرم‌افزاری آسان‌ساز
              </div>
            </div>
          )}
        </div>

        {/* 2. Bilingual 2-Line Header (Persian Right / English Left) */}
        <div className="pb-3 border-b border-[#EFE6D8] space-y-1">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm sm:text-base font-bold text-[#3D2417]">{CREATOR_INFO.pageTitle}</h2>
            <span dir="ltr" className="text-[11px] sm:text-xs font-bold text-[#5C4334] shrink-0">
              {CREATOR_INFO.pageTitleEn}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[11px] sm:text-xs font-semibold text-[#B86B2B]">
              {CREATOR_INFO.headline}
            </p>
            <span dir="ltr" className="text-[10px] sm:text-[11px] font-medium text-[#7C6556] shrink-0">
              {CREATOR_INFO.headlineEn}
            </span>
          </div>
        </div>

        {/* 3. Compact Bilingual Rows: Right = Persian, Left = English */}
        <div className="space-y-2">
          {/* Organization / Group */}
          <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-2 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] flex items-center justify-center shrink-0">
                <Building2 className="w-3.5 h-3.5 text-[#3D2417]" />
              </div>
              <div className="min-w-0 text-right">
                <div className="text-[10px] text-[#7C6556]">گروه توسعه و تولید</div>
                <div className="text-xs font-bold text-[#2A1810] truncate">{CREATOR_INFO.organization}</div>
              </div>
            </div>
            <div dir="ltr" className="text-left shrink-0">
              <div className="text-[10px] text-[#7C6556]">Software Group</div>
              <div className="text-[11px] font-semibold text-[#5C4334]">{CREATOR_INFO.organizationEn}</div>
            </div>
          </div>

          {/* Country */}
          <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-2 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] flex items-center justify-center shrink-0">
                <Globe className="w-3.5 h-3.5 text-[#3D2417]" />
              </div>
              <div className="min-w-0 text-right">
                <div className="text-[10px] text-[#7C6556]">کشور تولیدکننده</div>
                <div className="text-xs font-bold text-[#2A1810]">{CREATOR_INFO.country}</div>
              </div>
            </div>
            <div dir="ltr" className="text-left shrink-0">
              <div className="text-[10px] text-[#7C6556]">Country</div>
              <div className="text-[11px] font-semibold text-[#5C4334]">{CREATOR_INFO.countryEn}</div>
            </div>
          </div>

          {/* Phone (Persian Digits Right / English Digits Left) */}
          <a
            href={`tel:${CREATOR_INFO.phone}`}
            className="press-tile rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] hover:bg-[#F3ECE1] hover:border-[#C89B3C] px-3 py-2 flex items-center justify-between gap-3"
            title={`تماس با ${CREATOR_INFO.phoneFa}`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] flex items-center justify-center shrink-0">
                <Phone className="w-3.5 h-3.5 text-[#B86B2B]" />
              </div>
              <div className="min-w-0 text-right">
                <div className="text-[10px] text-[#7C6556]">شماره موبایل</div>
                <div dir="ltr" className="text-xs font-bold text-[#3D2417] text-right tabular-nums">
                  {CREATOR_INFO.phoneFa}
                </div>
              </div>
            </div>
            <div dir="ltr" className="text-left shrink-0">
              <div className="text-[10px] text-[#7C6556]">Mobile</div>
              <div className="text-[11px] font-semibold text-[#5C4334] tabular-nums">
                {CREATOR_INFO.phone}
              </div>
            </div>
          </a>

          {/* Email — English only, aligned on the left side */}
          <a
            href={`mailto:${CREATOR_INFO.email}`}
            dir="ltr"
            className="press-tile rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] hover:bg-[#F3ECE1] hover:border-[#C89B3C] px-3 py-2 flex items-center justify-start gap-2.5"
            title={CREATOR_INFO.email}
          >
            <div className="w-7 h-7 rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] flex items-center justify-center shrink-0">
              <Mail className="w-3.5 h-3.5 text-[#B86B2B]" />
            </div>
            <div className="min-w-0 text-left">
              <div className="text-[10px] text-[#7C6556]">Email</div>
              <div className="text-[11px] sm:text-xs font-semibold text-[#3D2417] truncate">
                {CREATOR_INFO.email}
              </div>
            </div>
          </a>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFE6D8] text-[10px] text-[#7C6556]">
          <span>برای تماس مستقیم یا ارسال ایمیل، روی ردیف مربوطه کلیک کنید.</span>
          <span dir="ltr">Tap Mobile or Email to contact directly.</span>
        </div>
      </section>
    </div>
  );
};
