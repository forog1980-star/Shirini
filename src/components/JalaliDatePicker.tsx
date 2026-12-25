import React, { useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  formatJalaliDate,
  getJalaliMonthDays,
  getJalaliMonthName,
  isoToJalali,
  jalaliToIso,
} from '../lib/dates/jalali.ts';
import { toPersianDigits } from '../lib/numbers/persian.ts';

interface JalaliDatePickerProps {
  label: string;
  valueIso: string;
  onChangeIso: (iso: string) => void;
  error?: string | null;
  required?: boolean;
}

const WEEKDAY_HEADERS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

export const JalaliDatePicker: React.FC<JalaliDatePickerProps> = ({
  label,
  valueIso,
  onChangeIso,
  error,
  required,
}) => {
  const [open, setOpen] = useState(false);
  const currentJalali = isoToJalali(valueIso || new Date().toISOString().slice(0, 10));
  const [viewYear, setViewYear] = useState(currentJalali.jy);
  const [viewMonth, setViewMonth] = useState(currentJalali.jm);

  const daysInMonth = getJalaliMonthDays(viewYear, viewMonth);
  const firstDayIso = jalaliToIso(viewYear, viewMonth, 1);
  const [gy, gm, gd] = firstDayIso.split('-').map(Number);
  const firstJsDay = new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay();
  const startOffset = (firstJsDay + 1) % 7; // 0 = Shanbeh

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    onChangeIso(jalaliToIso(viewYear, viewMonth, day));
    setOpen(false);
  };

  return (
    <div className="relative flex flex-col gap-1.5">
      <label className="text-xs font-medium text-[#5C4334]">
        {label}
        {required && <span className="text-red-700 mr-1">*</span>}
      </label>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center justify-between rounded-xs border bg-[#FFFDF9] px-3 py-2 text-sm text-[#2A1810] transition-colors min-h-[38px] ${
          error ? 'border-red-600' : 'border-[#E5D9C8] hover:border-[#B86B2B]'
        }`}
      >
        <span className="tabular-nums">{formatJalaliDate(valueIso, true)}</span>
        <Calendar className="w-4 h-4 text-[#7C6556]" />
      </button>
      {error && <p className="text-xs text-red-700">{error}</p>}

      {open && (
        <div className="absolute top-full right-0 z-50 mt-1 w-72 rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-2.5 shadow-lg">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#EFE6D8]">
            <button
              type="button"
              onClick={prevMonth}
              className="p-1.5 rounded-xs hover:bg-[#F3ECE1] text-[#3D2417]"
              aria-label="ماه قبل"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold text-[#3D2417] tabular-nums">
              {getJalaliMonthName(viewMonth)} {toPersianDigits(viewYear)}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              className="p-1.5 rounded-xs hover:bg-[#F3ECE1] text-[#3D2417]"
              aria-label="ماه بعد"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-[#7C6556] mb-1">
            {WEEKDAY_HEADERS.map((w) => (
              <div key={w} className="py-1 font-medium">
                {w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs tabular-nums">
            {Array.from({ length: startOffset }).map((_, i) => (
              <div key={`empty_${i}`} />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const isSelected =
                viewYear === currentJalali.jy &&
                viewMonth === currentJalali.jm &&
                day === currentJalali.jd;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  className={`h-8 rounded-xs font-medium transition-colors ${
                    isSelected
                      ? 'bg-[#3D2417] text-[#FFFDF9]'
                      : 'text-[#2A1810] hover:bg-[#EFE6D8]'
                  }`}
                >
                  {toPersianDigits(day)}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
