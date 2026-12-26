import React from 'react';
import { formatNumberFa } from '../lib/numbers/persian.ts';

export interface BarSeriesPoint {
  id?: string;
  label: string;
  value: number;
  secondaryValue?: number;
  formattedValue: string;
  formattedSecondary?: string;
}

export const SimpleBarChart: React.FC<{
  title: string;
  subtitle?: string;
  data: BarSeriesPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
}> = ({ title, subtitle, data, primaryLabel, secondaryLabel }) => {
  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.value, d.secondaryValue ?? 0))
  );

  return (
    <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-bold text-[#3D2417]">{title}</h3>
          {subtitle && <p className="text-[11px] text-[#7C6556] mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-3 text-xs text-[#5C4334]">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#B86B2B]" />
            {primaryLabel}
          </span>
          {secondaryLabel && (
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#3D2417]" />
              {secondaryLabel}
            </span>
          )}
        </div>
      </div>

      {data.length === 0 ? (
        <p className="text-xs text-[#7C6556] py-6 text-center">داده‌ای برای نمایش نمودار ثبت نشده است.</p>
      ) : (
        <div className="space-y-2.5">
          {data.map((item, idx) => {
            const w1 = Math.max(2, Math.round((item.value / maxVal) * 100));
            const w2 =
              item.secondaryValue !== undefined
                ? Math.max(2, Math.round((item.secondaryValue / maxVal) * 100))
                : 0;
            return (
              <div key={item.id ?? `${item.label}_${idx}`} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#2A1810] truncate">{item.label}</span>
                  <span className="tabular-nums text-[#5C4334]">
                    {item.formattedValue}
                    {item.formattedSecondary ? ` · ${item.formattedSecondary}` : ''}
                  </span>
                </div>
                <div className="h-2 w-full rounded-xs bg-[#F3ECE1] overflow-hidden flex flex-col gap-0.5">
                  <div
                    className="h-full bg-[#B86B2B] rounded-xs transition-all duration-300"
                    style={{ width: `${w1}%` }}
                  />
                </div>
                {item.secondaryValue !== undefined && (
                  <div className="h-1.5 w-full rounded-xs bg-[#F3ECE1] overflow-hidden">
                    <div
                      className="h-full bg-[#3D2417] rounded-xs transition-all duration-300"
                      style={{ width: `${w2}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
  formattedValue: string;
}

export const CostShareDonut: React.FC<{
  title: string;
  slices: DonutSlice[];
}> = ({ title, slices }) => {
  const total = slices.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;

  return (
    <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3.5">
      <h3 className="text-sm font-bold text-[#3D2417] mb-3">{title}</h3>
      {total <= 0 ? (
        <p className="text-xs text-[#7C6556] py-6 text-center">هنوز هزینه‌ای برای محاسبه سهم اجزا ثبت نشده است.</p>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <svg viewBox="0 0 120 120" className="w-32 h-32 shrink-0 -rotate-90">
            <circle cx="60" cy="60" r={radius} fill="none" stroke="#F3ECE1" strokeWidth="16" />
            {slices.map((slice) => {
              const frac = Math.max(0, slice.value) / total;
              const dash = frac * circumference;
              const offset = -cumulative * circumference;
              cumulative += frac;
              if (dash <= 0) return null;
              return (
                <circle
                  key={slice.label}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth="16"
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={offset}
                />
              );
            })}
          </svg>
          <div className="flex-1 w-full space-y-2.5">
            {slices.map((slice) => {
              const pct = total > 0 ? ((slice.value / total) * 100).toFixed(1) : '0';
              return (
                <div key={slice.label} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: slice.color }}
                    />
                    <span className="text-[#2A1810]">{slice.label}</span>
                  </div>
                  <div className="tabular-nums text-[#5C4334]">
                    {slice.formattedValue} ({formatNumberFa(pct, 1)}٪)
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
