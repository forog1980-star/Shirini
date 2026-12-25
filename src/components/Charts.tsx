import React, { useEffect, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CurrencyDisplay } from '../types/domain.ts';
import { formatMoney, getCurrencyLabelFa, WeeklyOrdersPoint } from '../lib/finance/index.ts';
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

interface WeeklyTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: WeeklyOrdersPoint }>;
  currencyDisplay: CurrencyDisplay;
}

const WeeklyOrdersTooltip: React.FC<WeeklyTooltipProps> = ({ active, payload, currencyDisplay }) => {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const p = payload[0].payload;
  return (
    <div
      dir="rtl"
      className="rounded-xs border border-[#D8C6AF] bg-[#FFFDF9] p-2.5 shadow-sm text-xs space-y-1 text-[#2A1810]"
    >
      <div className="font-bold text-[#3D2417] border-b border-[#EFE6D8] pb-1">
        هفته {p.weekRangeLabel}
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[#5C4334]">کل سفارش‌ها:</span>
        <span className="font-bold">{formatNumberFa(p.orderCount, 0)} سفارش</span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[#5C4334]">تحویل‌شده:</span>
        <span className="font-semibold text-emerald-800">{formatNumberFa(p.deliveredCount, 0)} سفارش</span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[#5C4334]">فروش هفته:</span>
        <span className="font-bold text-[#B86B2B]">{formatMoney(p.salesRials, currencyDisplay)}</span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[#5C4334]">سود برآوردی/نهایی:</span>
        <span className="font-bold text-[#3D2417]">{formatMoney(p.profitRials, currencyDisplay)}</span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[#5C4334]">وصولی نقدی:</span>
        <span className="font-semibold text-emerald-800">{formatMoney(p.collectedRials, currencyDisplay)}</span>
      </div>
    </div>
  );
};

export const WeeklyOrdersRechartsChart: React.FC<{
  data: WeeklyOrdersPoint[];
  currencyDisplay: CurrencyDisplay;
}> = ({ data, currencyDisplay }) => {
  const [chartView, setChartView] = useState<'financial' | 'counts'>('financial');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const totalOrdersInWindow = data.reduce((acc, w) => acc + w.orderCount, 0);
  const currencyUnit = getCurrencyLabelFa(currencyDisplay);

  return (
    <section className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFE6D8]">
        <div>
          <h3 className="text-sm font-bold text-[#3D2417]">تحلیل سفارش‌های هفتگی (۸ هفته اخیر)</h3>
          <p className="text-[11px] text-[#7C6556] mt-0.5 tabular-nums">
            تقسیم‌بندی هفته شمسی (شنبه تا جمعه) · مجموع {formatNumberFa(totalOrdersInWindow, 0)} سفارش فعال
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 text-[11px] text-[#5C4334]">
            {chartView === 'financial' ? (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#B86B2B]" />
                  فروش ({currencyUnit})
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#3D2417]" />
                  سود ({currencyUnit})
                </span>
              </>
            ) : (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#B86B2B]" />
                  کل سفارش ثبت‌شده
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#166534]" />
                  سفارش تحویل‌شده
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 p-0.5 bg-[#EFE6D8] rounded-xs">
            <button
              type="button"
              onClick={() => setChartView('financial')}
              className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors ${
                chartView === 'financial' ? 'bg-[#FFFDF9] text-[#3D2417]' : 'text-[#5C4334]'
              }`}
            >
              فروش و سود
            </button>
            <button
              type="button"
              onClick={() => setChartView('counts')}
              className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors ${
                chartView === 'counts' ? 'bg-[#FFFDF9] text-[#3D2417]' : 'text-[#5C4334]'
              }`}
            >
              تعداد سفارش‌ها
            </button>
          </div>
        </div>
      </div>

      {totalOrdersInWindow === 0 ? (
        <div className="py-8 text-center text-xs text-[#7C6556]">
          در ۸ هفته اخیر سفارشی برای رسم نمودار هفتگی ثبت نشده است.
        </div>
      ) : !mounted ? (
        <div className="h-64 rounded-xs bg-[#FAF6F0]" />
      ) : (
        <div className="h-64 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 10, right: 16, left: 8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EFE6D8" vertical={false} />
              <XAxis
                dataKey="weekLabel"
                tick={{ fontSize: 11, fill: '#5C4334' }}
                axisLine={{ stroke: '#E5D9C8' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#5C4334' }}
                axisLine={false}
                tickLine={false}
                width={64}
                allowDecimals={chartView === 'financial'}
                tickFormatter={(val: number) =>
                  chartView === 'financial'
                    ? formatNumberFa(val, 0)
                    : formatNumberFa(Math.round(val), 0)
                }
              />
              <Tooltip content={<WeeklyOrdersTooltip currencyDisplay={currencyDisplay} />} />
              {chartView === 'financial' ? (
                <>
                  <Bar
                    dataKey="salesDisplay"
                    name="فروش"
                    fill="#B86B2B"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={32}
                  />
                  <Line
                    type="monotone"
                    dataKey="profitDisplay"
                    name="سود"
                    stroke="#3D2417"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#3D2417' }}
                    activeDot={{ r: 5 }}
                  />
                </>
              ) : (
                <>
                  <Bar
                    dataKey="orderCount"
                    name="کل سفارش‌ها"
                    fill="#B86B2B"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={32}
                  />
                  <Line
                    type="monotone"
                    dataKey="deliveredCount"
                    name="تحویل‌شده"
                    stroke="#166534"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#166534' }}
                    activeDot={{ r: 5 }}
                  />
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
};

