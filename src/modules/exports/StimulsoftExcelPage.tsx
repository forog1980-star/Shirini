import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { FileSpreadsheet } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { OrderStatus, PaymentType } from '../../types/domain.ts';
import {
  buildCustomerAgingReport,
  buildDeliveredOrdersPnlReport,
  d,
  formatMoney,
  getCurrencyLabelFa,
  getUnitLabelFa,
  rialsToDisplayDecimal,
  summarizeOrderPayments,
} from '../../lib/finance/index.ts';
import { addDaysIso, formatJalaliDate, todayIsoDate } from '../../lib/dates/jalali.ts';
import { formatNumberFa, toPersianDigits } from '../../lib/numbers/persian.ts';
import { buildOrdersExcelDataset, downloadExcelXml } from '../../services/exportService.ts';
import { JalaliDatePicker } from '../../components/JalaliDatePicker.tsx';
import { ORDER_STATUS_LABELS_FA } from '../orders/OrdersPage.tsx';
import { EXPENSE_CATEGORY_LABELS_FA } from '../expenses/ExpensesPage.tsx';

type StimulsoftDatasetKey =
  | 'orders'
  | 'aging_30_50'
  | 'delivered_pnl'
  | 'customers'
  | 'materials'
  | 'purchases'
  | 'expenses'
  | 'payments';

const DATASET_OPTIONS: Array<{ key: StimulsoftDatasetKey; title: string; sheet: string }> = [
  { key: 'orders', title: 'سفارش‌های کارگاه', sheet: 'سفارش‌ها' },
  { key: 'aging_30_50', title: 'گزارش سنی مطالبات (۰-۳۰ و ۳۰-۵۰ روز)', sheet: 'گزارش سنی مطالبات' },
  { key: 'delivered_pnl', title: 'سود و زیان سفارش‌های تحویل‌شده', sheet: 'سود و زیان تحویل‌شده' },
  { key: 'customers', title: 'فهرست مشتریان و مانده بدهی', sheet: 'مشتریان' },
  { key: 'materials', title: 'موجودی مواد اولیه', sheet: 'مواد اولیه' },
  { key: 'purchases', title: 'خرید مواد اولیه', sheet: 'خرید مواد' },
  { key: 'expenses', title: 'هزینه‌های کارگاه', sheet: 'هزینه‌ها' },
  { key: 'payments', title: 'پرداخت‌ها و دریافت‌ها', sheet: 'پرداخت‌ها' },
];

const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
  [PaymentType.DEPOSIT]: 'بیعانه',
  [PaymentType.PAYMENT]: 'پرداخت',
  [PaymentType.OVERPAYMENT]: 'اضافه‌پرداخت',
  [PaymentType.REFUND]: 'برگشت وجه',
  [PaymentType.VOID]: 'باطل‌شده',
};

export const StimulsoftExcelPage: React.FC = () => {
  const {
    orders,
    customers,
    materials,
    purchases,
    expenses,
    payments,
    settings,
    notify,
  } = useWorkshop();

  const today = todayIsoDate();
  const [selectedKey, setSelectedKey] = useState<StimulsoftDatasetKey>('orders');
  const [fromDate, setFromDate] = useState(addDaysIso(today, -60));
  const [toDate, setToDate] = useState(today);

  const unitLabel = getCurrencyLabelFa(settings.currencyDisplay);
  const rawDisplayNum = (rials: string | number | Decimal) =>
    rialsToDisplayDecimal(rials, settings.currencyDisplay).toFixed(0);
  const moneyCell = (rials: string | number | Decimal) =>
    formatMoney(rials, settings.currencyDisplay);

  const activeMeta =
    DATASET_OPTIONS.find((dOpt) => dOpt.key === selectedKey) ?? DATASET_OPTIONS[0];

  const dataset = useMemo((): {
    headers: string[];
    previewRows: string[][];
    excelRows: string[][];
  } => {
    switch (selectedKey) {
      case 'orders': {
        const filtered = orders.filter((o) => o.orderDate >= fromDate && o.orderDate <= toDate);
        const built = buildOrdersExcelDataset({
          orders: filtered,
          customers,
          payments,
          currencyDisplay: settings.currencyDisplay,
          statusLabels: ORDER_STATUS_LABELS_FA,
        });
        return {
          headers: built.headers,
          previewRows: built.rows.map((r) => [
            toPersianDigits(r[0]),
            r[1],
            r[2],
            r[3],
            toPersianDigits(r[4] || '—'),
            r[5],
            r[6],
            formatNumberFa(r[7], 0),
            formatNumberFa(r[8], 0),
            formatNumberFa(r[9], 0),
            formatNumberFa(r[10], 0),
            formatNumberFa(r[11], 0),
            formatNumberFa(r[12], 0),
            r[13] || '—',
          ]),
          excelRows: built.rows,
        };
      }

      case 'aging_30_50': {
        const aging = buildCustomerAgingReport({
          orders,
          customers,
          payments,
          asOfDate: toDate || today,
        });
        const headers = [
          'مشتری',
          'تلفن',
          'سفارش باز',
          'قدیمی‌ترین سابقه (روز)',
          `۰ تا ۳۰ روز (${unitLabel})`,
          `۳۰ تا ۵۰ روز (${unitLabel})`,
          `۵۰ تا ۹۰ روز (${unitLabel})`,
          `بالای ۹۰ روز (${unitLabel})`,
          `جمع مانده (${unitLabel})`,
        ];
        return {
          headers,
          previewRows: aging.rows.map((r) => [
            r.customerName,
            toPersianDigits(r.phone || '—'),
            formatNumberFa(r.openOrdersCount, 0),
            formatNumberFa(r.maxAgeDays, 0),
            moneyCell(r.bucket0To30Rials),
            moneyCell(r.bucket30To50Rials),
            moneyCell(r.bucket50To90Rials),
            moneyCell(r.bucketOver90Rials),
            moneyCell(r.totalRemainingRials),
          ]),
          excelRows: aging.rows.map((r) => [
            r.customerName,
            r.phone || '',
            String(r.openOrdersCount),
            String(r.maxAgeDays),
            rawDisplayNum(r.bucket0To30Rials),
            rawDisplayNum(r.bucket30To50Rials),
            rawDisplayNum(r.bucket50To90Rials),
            rawDisplayNum(r.bucketOver90Rials),
            rawDisplayNum(r.totalRemainingRials),
          ]),
        };
      }

      case 'delivered_pnl': {
        const pnl = buildDeliveredOrdersPnlReport({
          orders,
          customers,
          payments,
          fromDate,
          toDate,
        });
        const headers = [
          'شماره سفارش',
          'تاریخ تحویل',
          'مشتری',
          `درآمد خالص (${unitLabel})`,
          `بهای تمام‌شده (${unitLabel})`,
          `سود / زیان نهایی (${unitLabel})`,
          'حاشیه سود (٪)',
          `مانده دریافتنی (${unitLabel})`,
        ];
        return {
          headers,
          previewRows: pnl.rows.map((r) => [
            toPersianDigits(r.orderNumber),
            formatJalaliDate(r.deliveryDate),
            r.customerName,
            moneyCell(r.netRevenueRials),
            moneyCell(r.effectiveProductionCostRials),
            moneyCell(r.finalProfitRials),
            `${formatNumberFa(r.profitMarginPercent, 1)}٪`,
            moneyCell(r.remainingBalanceRials),
          ]),
          excelRows: pnl.rows.map((r) => [
            r.orderNumber,
            formatJalaliDate(r.deliveryDate),
            r.customerName,
            rawDisplayNum(r.netRevenueRials),
            rawDisplayNum(r.effectiveProductionCostRials),
            rawDisplayNum(r.finalProfitRials),
            r.profitMarginPercent,
            rawDisplayNum(r.remainingBalanceRials),
          ]),
        };
      }

      case 'customers': {
        const headers = ['نام مشتری', 'تلفن', 'نشانی', `مجموع سفارش (${unitLabel})`, `مانده بدهی (${unitLabel})`];
        const previewRows: string[][] = [];
        const excelRows: string[][] = [];
        for (const c of customers) {
          const custOrders = orders.filter((o) => o.customerId === c.id && o.status !== OrderStatus.CANCELLED);
          let total = new Decimal(0);
          let balance = new Decimal(0);
          for (const o of custOrders) {
            total = total.plus(d(o.totalAmountRials));
            const ps = summarizeOrderPayments(
              o.totalAmountRials,
              payments.filter((p) => p.orderId === o.id)
            );
            balance = balance.plus(d(ps.remainingBalanceRials));
          }
          previewRows.push([
            c.name,
            toPersianDigits(c.phone || '—'),
            c.address || '—',
            moneyCell(total),
            moneyCell(balance),
          ]);
          excelRows.push([c.name, c.phone || '', c.address || '', rawDisplayNum(total), rawDisplayNum(balance)]);
        }
        return { headers, previewRows, excelRows };
      }

      case 'materials': {
        const headers = ['نام ماده اولیه', 'دسته‌بندی', 'واحد', 'موجودی فعلی', 'حداقل مجاز'];
        const activeMats = materials.filter((m) => m.active);
        return {
          headers,
          previewRows: activeMats.map((m) => [
            m.name,
            m.category,
            getUnitLabelFa(m.primaryUnit, m.customUnitLabel),
            formatNumberFa(m.currentStock, 2),
            formatNumberFa(m.minimumStock, 2),
          ]),
          excelRows: activeMats.map((m) => [
            m.name,
            m.category,
            getUnitLabelFa(m.primaryUnit, m.customUnitLabel),
            m.currentStock,
            m.minimumStock,
          ]),
        };
      }

      case 'purchases': {
        const list = purchases.filter((p) => p.purchaseDate >= fromDate && p.purchaseDate <= toDate);
        const headers = ['تاریخ خرید', 'ماده اولیه', 'فروشنده', 'مقدار', `مبلغ کل (${unitLabel})`];
        return {
          headers,
          previewRows: list.map((p) => {
            const m = materials.find((x) => x.id === p.materialId);
            return [
              formatJalaliDate(p.purchaseDate),
              m?.name ?? '—',
              p.supplier || '—',
              `${formatNumberFa(p.quantity, 2)} ${getUnitLabelFa(p.unit, m?.customUnitLabel)}`,
              moneyCell(p.totalAmountRials),
            ];
          }),
          excelRows: list.map((p) => {
            const m = materials.find((x) => x.id === p.materialId);
            return [
              formatJalaliDate(p.purchaseDate),
              m?.name ?? '—',
              p.supplier || '',
              p.quantity,
              rawDisplayNum(p.totalAmountRials),
            ];
          }),
        };
      }

      case 'expenses': {
        const list = expenses.filter((e) => e.date >= fromDate && e.date <= toDate);
        const headers = ['تاریخ', 'دسته‌بندی', 'نوع', `مبلغ (${unitLabel})`, 'توضیحات'];
        return {
          headers,
          previewRows: list.map((e) => [
            formatJalaliDate(e.date),
            EXPENSE_CATEGORY_LABELS_FA[e.category],
            e.type === 'FIXED' ? 'ثابت' : 'متغیر',
            moneyCell(e.amountRials),
            e.description || '—',
          ]),
          excelRows: list.map((e) => [
            formatJalaliDate(e.date),
            EXPENSE_CATEGORY_LABELS_FA[e.category],
            e.type === 'FIXED' ? 'ثابت' : 'متغیر',
            rawDisplayNum(e.amountRials),
            e.description || '',
          ]),
        };
      }

      case 'payments': {
        const list = payments.filter(
          (p) => !p.isVoided && p.paymentDate >= fromDate && p.paymentDate <= toDate
        );
        const headers = ['تاریخ', 'شماره سفارش', 'مشتری', 'نوع تراکنش', `مبلغ (${unitLabel})`, 'شماره پیگیری'];
        return {
          headers,
          previewRows: list.map((p) => {
            const o = orders.find((x) => x.id === p.orderId);
            const c = customers.find((x) => x.id === p.customerId);
            return [
              formatJalaliDate(p.paymentDate),
              o ? toPersianDigits(o.orderNumber) : '—',
              c?.name ?? '—',
              PAYMENT_TYPE_LABELS[p.type] ?? p.type,
              moneyCell(p.amountRials),
              toPersianDigits(p.referenceCode || '—'),
            ];
          }),
          excelRows: list.map((p) => {
            const o = orders.find((x) => x.id === p.orderId);
            const c = customers.find((x) => x.id === p.customerId);
            return [
              formatJalaliDate(p.paymentDate),
              o?.orderNumber ?? '',
              c?.name ?? '—',
              PAYMENT_TYPE_LABELS[p.type] ?? p.type,
              rawDisplayNum(p.amountRials),
              p.referenceCode || '',
            ];
          }),
        };
      }
    }
  }, [
    selectedKey,
    orders,
    customers,
    materials,
    purchases,
    expenses,
    payments,
    fromDate,
    toDate,
    today,
    unitLabel,
    settings.currencyDisplay,
  ]);

  const handleDownloadExcel = () => {
    downloadExcelXml(
      `shiriniyar-${selectedKey}-${today}.xls`,
      activeMeta.sheet,
      dataset.headers,
      dataset.excelRows
    );
    notify(`فایل اکسل «${activeMeta.title}» با موفقیت دانلود شد.`);
  };

  return (
    <div className="space-y-3">
      {/* Clean Stimulsoft Excel Export Controls */}
      <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm font-bold text-[#3D2417]">
              خروجی اکسل در استیمول‌سافت
            </h2>
            <p className="text-xs text-[#7C6556] mt-0.5">
              بخش مورد نظر را انتخاب کنید و فایل اکسل استاندارد فارسی دریافت نمایید.
            </p>
          </div>

          <button
            type="button"
            onClick={handleDownloadExcel}
            className="inline-flex items-center gap-2 rounded-xs bg-emerald-800 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>خروجی اکسل</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2.5 border-t border-[#EFE6D8]">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">نوع خروجی</label>
            <select
              value={selectedKey}
              onChange={(e) => setSelectedKey(e.target.value as StimulsoftDatasetKey)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs min-h-[38px]"
            >
              {DATASET_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.title}
                </option>
              ))}
            </select>
          </div>

          <JalaliDatePicker
            label="از تاریخ"
            valueIso={fromDate}
            onChangeIso={setFromDate}
          />
          <JalaliDatePicker
            label="تا تاریخ"
            valueIso={toDate}
            onChangeIso={setToDate}
          />
        </div>
      </div>

      {/* Simple Preview Sheet */}
      <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#EFE6D8] flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-[#3D2417]">{activeMeta.title}</div>
          <div className="text-[11px] text-[#7C6556] tabular-nums">
            {formatNumberFa(dataset.excelRows.length, 0)} ردیف آماده خروجی اکسل
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#F3ECE1] font-semibold text-[#5C4334]">
              <tr>
                {dataset.headers.map((h) => (
                  <th key={h} className="px-3 py-2 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE6D8]">
              {dataset.previewRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={dataset.headers.length}
                    className="px-4 py-8 text-center text-xs text-[#7C6556]"
                  >
                    داده‌ای برای نمایش و خروجی اکسل در این بازه یافت نشد.
                  </td>
                </tr>
              ) : (
                dataset.previewRows.slice(0, 30).map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-[#FAF6F0]/70">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 tabular-nums whitespace-nowrap text-[#2A1810]">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {dataset.previewRows.length > 30 && (
          <div className="px-4 py-2 border-t border-[#EFE6D8] bg-[#FAF6F0]/60 text-[11px] text-[#7C6556] tabular-nums">
            پیش‌نمایش ۳۰ ردیف اول نمایش داده شده است؛ با زدن «خروجی اکسل» تمام {formatNumberFa(dataset.excelRows.length, 0)} ردیف دریافت می‌شوند.
          </div>
        )}
      </div>
    </div>
  );
};
