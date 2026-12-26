import React, { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { useWorkshop } from '../app/WorkshopContext.tsx';
import { buildDailyPrepSheet, getUnitLabelFa } from '../lib/finance/index.ts';
import { addDaysIso, formatJalaliDate, todayIsoDate } from '../lib/dates/jalali.ts';
import { formatNumberFa, toPersianDigits } from '../lib/numbers/persian.ts';
import { Dialog } from './DataState.tsx';
import { JalaliDatePicker } from './JalaliDatePicker.tsx';

interface DailyPrepSheetModalProps {
  open: boolean;
  onClose: () => void;
}

export const DailyPrepSheetModal: React.FC<DailyPrepSheetModalProps> = ({ open, onClose }) => {
  const { orders, products, recipes, materials } = useWorkshop();
  const today = todayIsoDate();
  const [targetDate, setTargetDate] = useState(today);
  const [includeOverdue, setIncludeOverdue] = useState(true);

  const sheet = useMemo(
    () =>
      buildDailyPrepSheet({
        orders,
        products,
        recipes,
        materials,
        targetDateIso: targetDate,
        includeOverdue,
      }),
    [orders, products, recipes, materials, targetDate, includeOverdue]
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="لیست پخت و آماده‌سازی روزانه کارگاه"
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-3 text-xs">
        <div className="flex flex-wrap items-end justify-between gap-2 pb-2 border-b border-[#EFE6D8]">
          <div className="flex flex-wrap items-end gap-2">
            <JalaliDatePicker
              label="تاریخ پخت / تحویل"
              valueIso={targetDate}
              onChangeIso={setTargetDate}
            />
            <button
              type="button"
              onClick={() => setTargetDate(today)}
              className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-2 text-[11px] font-medium text-[#3D2417]"
            >
              امروز
            </button>
            <button
              type="button"
              onClick={() => setTargetDate(addDaysIso(today, 1))}
              className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-2 text-[11px] font-medium text-[#3D2417]"
            >
              فردا
            </button>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xs bg-[#3D2417] px-3 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
          >
            <Printer className="w-3.5 h-3.5" />
            چاپ لیست پخت
          </button>
        </div>

        <label className="flex items-center gap-2 text-[#5C4334] cursor-pointer">
          <input
            type="checkbox"
            checked={includeOverdue}
            onChange={(e) => setIncludeOverdue(e.target.checked)}
            className="accent-[#3D2417]"
          />
          <span>شامل سفارش‌های معوق (تحویل عقب‌افتاده قبل از {formatJalaliDate(targetDate, true)})</span>
        </label>

        {sheet.orderCount === 0 ? (
          <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-4 text-center text-[#7C6556]">
            هیچ سفارش فعالی برای آماده‌سازی در این تاریخ وجود ندارد.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <h4 className="font-bold text-[#3D2417]">
                محصولات موردنیاز برای پخت ({formatNumberFa(sheet.orderCount, 0)} سفارش)
              </h4>
              <div className="rounded-xs border border-[#E5D9C8] overflow-hidden">
                <table className="w-full text-right table-fixed">
                  <thead className="bg-[#FAF6F0] text-[#5C4334] border-b border-[#E5D9C8]">
                    <tr>
                      <th className="p-2 w-[45%]">محصول</th>
                      <th className="p-2 w-[18%]">تعداد کل</th>
                      <th className="p-2 w-[37%]">سفارش‌ها</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE6D8]">
                    {sheet.productsToBake.map((row) => (
                      <tr key={row.productId}>
                        <td className="p-2 font-semibold text-[#2A1810] truncate">{row.productName}</td>
                        <td className="p-2 font-bold text-[#3D2417] tabular-nums">
                          {formatNumberFa(row.totalQuantity, 0)}
                        </td>
                        <td className="p-2 text-[11px] text-[#5C4334]">
                          {row.orderRefs
                            .map((r) => `${toPersianDigits(r.orderNumber)} (${formatNumberFa(r.quantity, 0)})`)
                            .join('، ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-1.5">
              <h4 className="font-bold text-[#3D2417]">جمع مواد اولیه موردنیاز</h4>
              <div className="rounded-xs border border-[#E5D9C8] overflow-hidden">
                <table className="w-full text-right table-fixed">
                  <thead className="bg-[#FAF6F0] text-[#5C4334] border-b border-[#E5D9C8]">
                    <tr>
                      <th className="p-2 w-[36%]">ماده اولیه</th>
                      <th className="p-2 w-[24%]">مقدار مصرف</th>
                      <th className="p-2 w-[20%]">موجودی فعلی</th>
                      <th className="p-2 w-[20%]">وضعیت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE6D8]">
                    {sheet.materialsNeeded.map((row) => {
                      const primLbl = getUnitLabelFa(row.material.primaryUnit, row.material.customUnitLabel);
                      const consLbl = getUnitLabelFa(row.material.consumptionUnit, row.material.customUnitLabel);
                      return (
                        <tr key={row.material.id} className={row.isShort ? 'bg-red-50/60' : ''}>
                          <td className="p-2 font-semibold text-[#2A1810] truncate">
                            {row.material.name}
                          </td>
                          <td className="p-2 tabular-nums">
                            {formatNumberFa(row.requiredConsumption, 1)} {consLbl}
                          </td>
                          <td className="p-2 tabular-nums">
                            {formatNumberFa(row.currentStockPrimary, 2)} {primLbl}
                          </td>
                          <td className={`p-2 font-semibold ${row.isShort ? 'text-red-700' : 'text-emerald-800'}`}>
                            {row.isShort
                              ? `کسری ${formatNumberFa(row.shortagePrimary, 2)} ${primLbl}`
                              : 'کافی'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
};
