import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { OrderStatus } from '../../types/domain.ts';
import {
  buildDeliveredOrdersPnlReport,
  calculateOrderThreeProfits,
  d,
  formatMoney,
  getCurrencyLabelFa,
  getUnitLabelFa,
  rialsToDisplayDecimal,
  summarizeOrderPayments,
} from '../../lib/finance/index.ts';
import { addDaysIso, formatJalaliDate, getJalaliMonthKey, getJalaliMonthName, isoToJalali, todayIsoDate } from '../../lib/dates/jalali.ts';
import { formatNumberFa, toPersianDigits } from '../../lib/numbers/persian.ts';
import { downloadExcelXml } from '../../services/exportService.ts';
import { JalaliDatePicker } from '../../components/JalaliDatePicker.tsx';
import { ORDER_STATUS_LABELS_FA } from '../orders/OrdersPage.tsx';
import { EXPENSE_CATEGORY_LABELS_FA } from '../expenses/ExpensesPage.tsx';

type ReportType =
  | 'sales'
  | 'delivered_pnl'
  | 'order_profit'
  | 'costing'
  | 'purchases'
  | 'price_changes'
  | 'expenses'
  | 'customer_balances'
  | 'cancelled_orders'
  | 'cost_variance'
  | 'profitable_products';

const REPORT_TITLES: Record<ReportType, string> = {
  sales: 'فروش روزانه و ماهانه',
  delivered_pnl: 'سود و زیان تفصیلی سفارش‌های تحویل‌شده',
  order_profit: 'سود سفارش‌ها (تفکیک سه‌گانه)',
  costing: 'بهای تمام‌شده سفارش‌ها',
  purchases: 'خرید مواد اولیه',
  price_changes: 'تغییر قیمت مواد اولیه',
  expenses: 'هزینه‌های کارگاه',
  customer_balances: 'مانده حساب مشتریان',
  cancelled_orders: 'سفارش‌های لغوشده',
  cost_variance: 'انحراف هزینه واقعی و برآوردی',
  profitable_products: 'محصولات سودآور',
};

export const ReportsPage: React.FC = () => {
  const {
    orders,
    customers,
    products,
    materials,
    purchases,
    payments,
    expenses,
    settings,
  } = useWorkshop();

  const today = todayIsoDate();
  const [reportType, setReportType] = useState<ReportType>('sales');
  const [fromDate, setFromDate] = useState(addDaysIso(today, -60));
  const [toDate, setToDate] = useState(today);
  const [customerFilter, setCustomerFilter] = useState('ALL');
  const [productFilter, setProductFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');

  const moneyCell = (rials: string | number | Decimal) =>
    formatMoney(rials, settings.currencyDisplay);
  const rawDisplayNum = (rials: string | number | Decimal) =>
    rialsToDisplayDecimal(rials, settings.currencyDisplay).toFixed(0);

  const deliveredPnl = useMemo(() => {
    return buildDeliveredOrdersPnlReport({
      orders,
      customers,
      payments,
      fromDate,
      toDate,
      customerFilter,
      productFilter,
    });
  }, [orders, customers, payments, fromDate, toDate, customerFilter, productFilter]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (o.orderDate < fromDate || o.orderDate > toDate) return false;
      if (customerFilter !== 'ALL' && o.customerId !== customerFilter) return false;
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (productFilter !== 'ALL' && !o.items.some((i) => i.productId === productFilter)) return false;
      return true;
    });
  }, [orders, fromDate, toDate, customerFilter, statusFilter, productFilter]);

  const reportTable = useMemo((): { headers: string[]; rows: string[][]; exportRows: string[][] } => {
    const unitLabel = getCurrencyLabelFa(settings.currencyDisplay);

    switch (reportType) {
      case 'sales': {
        const byMonth = new Map<string, { label: string; count: number; sales: Decimal }>();
        for (const o of filteredOrders.filter((x) => x.status !== OrderStatus.CANCELLED)) {
          const mk = getJalaliMonthKey(o.orderDate);
          const j = isoToJalali(o.orderDate);
          const entry = byMonth.get(mk) ?? {
            label: `${getJalaliMonthName(j.jm)} ${toPersianDigits(j.jy)}`,
            count: 0,
            sales: new Decimal(0),
          };
          entry.count += 1;
          entry.sales = entry.sales.plus(d(o.totalAmountRials));
          byMonth.set(mk, entry);
        }
        const entries = Array.from(byMonth.values());
        return {
          headers: ['دوره ماهانه', 'تعداد سفارش', `فروش کل (${unitLabel})`],
          rows: entries.map((e) => [e.label, formatNumberFa(e.count, 0), moneyCell(e.sales)]),
          exportRows: entries.map((e) => [e.label, String(e.count), rawDisplayNum(e.sales)]),
        };
      }

      case 'delivered_pnl': {
        const rows: string[][] = [];
        const exportRows: string[][] = [];
        const costTagLabels: Record<'ACTUAL' | 'SNAPSHOT' | 'NONE', string> = {
          ACTUAL: 'واقعی',
          SNAPSHOT: 'برآورد',
          NONE: 'ثبت‌نشده',
        };

        for (const r of deliveredPnl.rows) {
          rows.push([
            toPersianDigits(r.orderNumber),
            formatJalaliDate(r.deliveryDate),
            r.customerName,
            moneyCell(r.grossSalesRials),
            moneyCell(r.sellingExpensesRials),
            moneyCell(r.netRevenueRials),
            `${moneyCell(r.effectiveProductionCostRials)} (${costTagLabels[r.costSource]})`,
            moneyCell(r.finalProfitRials),
            `${formatNumberFa(r.profitMarginPercent, 1)}٪`,
            moneyCell(r.netCollectedRials),
            moneyCell(r.remainingBalanceRials),
          ]);

          exportRows.push([
            r.orderNumber,
            formatJalaliDate(r.deliveryDate),
            r.customerName,
            rawDisplayNum(r.grossSalesRials),
            rawDisplayNum(r.sellingExpensesRials),
            rawDisplayNum(r.netRevenueRials),
            rawDisplayNum(r.effectiveProductionCostRials),
            rawDisplayNum(r.finalProfitRials),
            r.profitMarginPercent,
            rawDisplayNum(r.netCollectedRials),
            rawDisplayNum(r.remainingBalanceRials),
          ]);
        }

        if (deliveredPnl.rows.length > 0) {
          const s = deliveredPnl.summary;
          rows.push([
            `جمع کل (${formatNumberFa(s.orderCount, 0)} سفارش)`,
            '—',
            '—',
            moneyCell(s.grossSalesRials),
            moneyCell(s.sellingExpensesRials),
            moneyCell(s.netRevenueRials),
            moneyCell(s.totalProductionCostRials),
            moneyCell(s.finalProfitRials),
            `${formatNumberFa(s.profitMarginPercent, 1)}٪`,
            moneyCell(s.netCollectedRials),
            moneyCell(s.remainingBalanceRials),
          ]);
          exportRows.push([
            `جمع کل (${s.orderCount})`,
            '',
            '',
            rawDisplayNum(s.grossSalesRials),
            rawDisplayNum(s.sellingExpensesRials),
            rawDisplayNum(s.netRevenueRials),
            rawDisplayNum(s.totalProductionCostRials),
            rawDisplayNum(s.finalProfitRials),
            s.profitMarginPercent,
            rawDisplayNum(s.netCollectedRials),
            rawDisplayNum(s.remainingBalanceRials),
          ]);
        }

        return {
          headers: [
            'شماره سفارش',
            'تاریخ تحویل',
            'مشتری',
            `فروش اقلام (${unitLabel})`,
            'تخفیف و کمیسیون',
            'درآمد خالص',
            'بهای تمام‌شده تولید',
            'سود / زیان نهایی',
            'حاشیه سود',
            'وصولی نقدی',
            'مانده دریافتنی',
          ],
          rows,
          exportRows,
        };
      }

      case 'order_profit': {
        return {
          headers: [
            'شماره سفارش',
            'مشتری',
            `فروش (${unitLabel})`,
            `سود پیش‌بینی‌شده`,
            `سود نهایی`,
            `سود تحقق‌یافته`,
          ],
          rows: filteredOrders.map((o) => {
            const cust = customers.find((c) => c.id === o.customerId)?.name ?? '—';
            const paySum = summarizeOrderPayments(
              o.totalAmountRials,
              payments.filter((p) => p.orderId === o.id)
            );
            const p3 = calculateOrderThreeProfits(o, paySum.netCollectedRials);
            return [
              toPersianDigits(o.orderNumber),
              cust,
              moneyCell(o.totalAmountRials),
              moneyCell(p3.projectedProfitRials),
              p3.finalProfitRials !== null ? moneyCell(p3.finalProfitRials) : '—',
              moneyCell(p3.realizedProfitRials),
            ];
          }),
          exportRows: filteredOrders.map((o) => {
            const cust = customers.find((c) => c.id === o.customerId)?.name ?? '—';
            const paySum = summarizeOrderPayments(
              o.totalAmountRials,
              payments.filter((p) => p.orderId === o.id)
            );
            const p3 = calculateOrderThreeProfits(o, paySum.netCollectedRials);
            return [
              o.orderNumber,
              cust,
              rawDisplayNum(o.totalAmountRials),
              rawDisplayNum(p3.projectedProfitRials),
              p3.finalProfitRials !== null ? rawDisplayNum(p3.finalProfitRials) : '0',
              rawDisplayNum(p3.realizedProfitRials),
            ];
          }),
        };
      }

      case 'costing': {
        const withSnap = filteredOrders.filter((o) => Boolean(o.snapshot));
        return {
          headers: ['سفارش', 'مواد', 'دستمزد', 'بسته‌بندی', 'سربار', 'جمع تولید'],
          rows: withSnap.map((o) => {
            const cb = o.snapshot!.costBreakdown;
            return [
              toPersianDigits(o.orderNumber),
              moneyCell(cb.materialsCostRials),
              moneyCell(cb.directLaborCostRials),
              moneyCell(cb.packagingCostRials),
              moneyCell(cb.overheadCostRials),
              moneyCell(cb.totalProductionCostRials),
            ];
          }),
          exportRows: withSnap.map((o) => {
            const cb = o.snapshot!.costBreakdown;
            return [
              o.orderNumber,
              rawDisplayNum(cb.materialsCostRials),
              rawDisplayNum(cb.directLaborCostRials),
              rawDisplayNum(cb.packagingCostRials),
              rawDisplayNum(cb.overheadCostRials),
              rawDisplayNum(cb.totalProductionCostRials),
            ];
          }),
        };
      }

      case 'purchases': {
        const list = purchases.filter((p) => p.purchaseDate >= fromDate && p.purchaseDate <= toDate);
        return {
          headers: ['تاریخ', 'ماده اولیه', 'فروشنده', 'مقدار', `مبلغ کل (${unitLabel})`],
          rows: list.map((p) => {
            const m = materials.find((x) => x.id === p.materialId);
            return [
              formatJalaliDate(p.purchaseDate),
              m?.name ?? '—',
              p.supplier || '—',
              `${formatNumberFa(p.quantity, 2)} ${getUnitLabelFa(p.unit, m?.customUnitLabel)}`,
              moneyCell(p.totalAmountRials),
            ];
          }),
          exportRows: list.map((p) => {
            const m = materials.find((x) => x.id === p.materialId);
            return [
              formatJalaliDate(p.purchaseDate),
              m?.name ?? '—',
              p.supplier || '—',
              p.quantity,
              rawDisplayNum(p.totalAmountRials),
            ];
          }),
        };
      }

      case 'price_changes': {
        const rows: string[][] = [];
        const exportRows: string[][] = [];
        for (const m of materials) {
          const matPurchases = purchases
            .filter((p) => p.materialId === m.id)
            .sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate));
          if (matPurchases.length === 0) continue;
          const first = matPurchases[0];
          const last = matPurchases[matPurchases.length - 1];
          const pFirst = d(first.unitPriceInPrimaryUnitRials);
          const pLast = d(last.unitPriceInPrimaryUnitRials);
          const diffPct = pFirst.gt(0) ? pLast.minus(pFirst).div(pFirst).mul(100) : new Decimal(0);
          rows.push([
            m.name,
            moneyCell(pFirst),
            moneyCell(pLast),
            `${formatNumberFa(diffPct.toFixed(1), 1)}٪`,
          ]);
          exportRows.push([
            m.name,
            rawDisplayNum(pFirst),
            rawDisplayNum(pLast),
            diffPct.toFixed(1),
          ]);
        }
        return {
          headers: ['ماده اولیه', 'اولین قیمت واحد', 'آخرین قیمت واحد', 'درصد تغییر'],
          rows,
          exportRows,
        };
      }

      case 'expenses': {
        const list = expenses.filter((e) => e.date >= fromDate && e.date <= toDate);
        return {
          headers: ['تاریخ', 'دسته‌بندی', 'نوع', `مبلغ (${unitLabel})`, 'توضیحات'],
          rows: list.map((e) => [
            formatJalaliDate(e.date),
            EXPENSE_CATEGORY_LABELS_FA[e.category],
            e.type === 'FIXED' ? 'ثابت' : 'متغیر',
            moneyCell(e.amountRials),
            e.description || '—',
          ]),
          exportRows: list.map((e) => [
            formatJalaliDate(e.date),
            EXPENSE_CATEGORY_LABELS_FA[e.category],
            e.type === 'FIXED' ? 'ثابت' : 'متغیر',
            rawDisplayNum(e.amountRials),
            e.description || '',
          ]),
        };
      }

      case 'customer_balances': {
        const rows: string[][] = [];
        const exportRows: string[][] = [];
        for (const c of customers) {
          if (customerFilter !== 'ALL' && c.id !== customerFilter) continue;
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
          rows.push([c.name, toPersianDigits(c.phone), moneyCell(total), moneyCell(balance)]);
          exportRows.push([c.name, c.phone, rawDisplayNum(total), rawDisplayNum(balance)]);
        }
        return {
          headers: ['مشتری', 'تلفن', `مجموع سفارش (${unitLabel})`, `مانده بدهی (${unitLabel})`],
          rows,
          exportRows,
        };
      }

      case 'cancelled_orders': {
        const cancelled = filteredOrders.filter((o) => o.status === OrderStatus.CANCELLED);
        return {
          headers: ['شماره سفارش', 'مشتری', 'تاریخ لغو', 'علت لغو', `مبلغ سفارش`],
          rows: cancelled.map((o) => [
            toPersianDigits(o.orderNumber),
            customers.find((c) => c.id === o.customerId)?.name ?? '—',
            formatJalaliDate(o.cancelledAt ?? ''),
            o.cancellationReason ?? '—',
            moneyCell(o.totalAmountRials),
          ]),
          exportRows: cancelled.map((o) => [
            o.orderNumber,
            customers.find((c) => c.id === o.customerId)?.name ?? '—',
            formatJalaliDate(o.cancelledAt ?? ''),
            o.cancellationReason ?? '',
            rawDisplayNum(o.totalAmountRials),
          ]),
        };
      }

      case 'cost_variance': {
        const list = filteredOrders.filter((o) => o.snapshot && o.actualProductionCostRials);
        return {
          headers: ['سفارش', 'برآورد تولید', 'هزینه واقعی', 'انحراف (واقعی − برآورد)'],
          rows: list.map((o) => {
            const est = d(o.snapshot!.costBreakdown.totalProductionCostRials);
            const act = d(o.actualProductionCostRials!);
            const diff = act.minus(est);
            return [
              toPersianDigits(o.orderNumber),
              moneyCell(est),
              moneyCell(act),
              moneyCell(diff),
            ];
          }),
          exportRows: list.map((o) => {
            const est = d(o.snapshot!.costBreakdown.totalProductionCostRials);
            const act = d(o.actualProductionCostRials!);
            return [
              o.orderNumber,
              rawDisplayNum(est),
              rawDisplayNum(act),
              rawDisplayNum(act.minus(est)),
            ];
          }),
        };
      }

      case 'profitable_products': {
        const map = new Map<string, { name: string; qty: number; sales: Decimal; estCost: Decimal }>();
        for (const o of filteredOrders.filter((x) => x.status !== OrderStatus.CANCELLED)) {
          for (const it of o.items) {
            const entry = map.get(it.productId) ?? {
              name: it.productName,
              qty: 0,
              sales: new Decimal(0),
              estCost: new Decimal(0),
            };
            entry.qty += it.quantity;
            entry.sales = entry.sales.plus(d(it.lineTotalRials));
            if (o.snapshot) {
              const itemMatCost = o.snapshot.itemMaterials
                .filter((im) => im.orderItemId === it.id)
                .reduce((acc, im) => acc.plus(d(im.totalCostRials)), new Decimal(0));
              entry.estCost = entry.estCost.plus(itemMatCost);
            }
            map.set(it.productId, entry);
          }
        }
        const sorted = Array.from(map.values()).sort((a, b) =>
          b.sales.minus(b.estCost).comparedTo(a.sales.minus(a.estCost))
        );
        return {
          headers: ['محصول', 'تعداد فروش', 'درآمد فروش', 'هزینه مواد مصرفی', 'حاشیه ناخالص'],
          rows: sorted.map((s) => [
            s.name,
            formatNumberFa(s.qty, 0),
            moneyCell(s.sales),
            moneyCell(s.estCost),
            moneyCell(s.sales.minus(s.estCost)),
          ]),
          exportRows: sorted.map((s) => [
            s.name,
            String(s.qty),
            rawDisplayNum(s.sales),
            rawDisplayNum(s.estCost),
            rawDisplayNum(s.sales.minus(s.estCost)),
          ]),
        };
      }
    }
  }, [
    reportType,
    deliveredPnl,
    filteredOrders,
    customers,
    payments,
    purchases,
    materials,
    expenses,
    orders,
    fromDate,
    toDate,
    customerFilter,
    settings.currencyDisplay,
  ]);

  const deliveredPnlSummary = useMemo(() => {
    if (reportType !== 'delivered_pnl') return null;
    const s = deliveredPnl.summary;
    return {
      count: s.orderCount,
      lossOrdersCount: s.lossOrdersCount,
      missingCostOrdersCount: s.missingCostOrdersCount,
      netRevenue: d(s.netRevenueRials),
      prodCost: d(s.totalProductionCostRials),
      materialsCost: d(s.materialsCostRials),
      otherProdCost: d(s.otherProductionCostRials),
      profit: d(s.finalProfitRials),
      collected: d(s.netCollectedRials),
      remaining: d(s.remainingBalanceRials),
      discountAndComm: d(s.sellingExpensesRials),
      margin: d(s.profitMarginPercent),
    };
  }, [reportType, deliveredPnl]);

  const handleExportExcel = () => {
    downloadExcelXml(
      `shiriniyar-${reportType}-${today}.xls`,
      REPORT_TITLES[reportType].slice(0, 30),
      reportTable.headers,
      reportTable.exportRows
    );
  };

  return (
    <div className="space-y-3">
      {/* Report Type Selector & Exports */}
      <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5 flex-1">
            {(Object.keys(REPORT_TITLES) as ReportType[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setReportType(key)}
                className={`rounded-xs px-2.5 py-1.5 text-xs font-medium text-right truncate transition-colors ${
                  reportType === key
                    ? 'bg-[#3D2417] text-[#FFFDF9]'
                    : 'bg-[#FAF6F0] border border-[#E5D9C8] text-[#5C4334] hover:bg-[#EFE6D8]'
                }`}
                title={REPORT_TITLES[key]}
              >
                {REPORT_TITLES[key]}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              خروجی Excel
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xs bg-[#3D2417] px-3 py-1.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
            >
              <Printer className="w-4 h-4" />
              خروجی PDF / چاپ
            </button>
          </div>
        </div>

        {/* Filters (3-column alignment) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2.5 border-t border-[#EFE6D8]">
          <JalaliDatePicker
            label={reportType === 'delivered_pnl' ? 'از تاریخ تحویل' : 'از تاریخ'}
            valueIso={fromDate}
            onChangeIso={setFromDate}
          />
          <JalaliDatePicker
            label={reportType === 'delivered_pnl' ? 'تا تاریخ تحویل' : 'تا تاریخ'}
            valueIso={toDate}
            onChangeIso={setToDate}
          />
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">مشتری</label>
            <select
              value={customerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs min-h-[38px]"
            >
              <option value="ALL">همه مشتریان</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">محصول</label>
            <select
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs min-h-[38px]"
            >
              <option value="ALL">همه محصولات</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">وضعیت سفارش</label>
            <select
              value={reportType === 'delivered_pnl' ? OrderStatus.DELIVERED : statusFilter}
              disabled={reportType === 'delivered_pnl'}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | OrderStatus)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] disabled:bg-[#F3ECE1] disabled:text-[#7C6556] px-3 py-2 text-xs min-h-[38px]"
            >
              <option value="ALL">همه وضعیت‌ها</option>
              {Object.values(OrderStatus).map((st) => (
                <option key={st} value={st}>
                  {ORDER_STATUS_LABELS_FA[st]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Delivered P&L Summary Strip (3 Columns) */}
      {deliveredPnlSummary && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
              <div className="text-xs text-[#7C6556]">
                درآمد خالص ({formatNumberFa(deliveredPnlSummary.count, 0)} سفارش تحویل‌شده)
              </div>
              <div className="mt-1 text-base font-bold text-[#3D2417] tabular-nums">
                {moneyCell(deliveredPnlSummary.netRevenue)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#7C6556] tabular-nums">
                جمع تخفیف و کمیسیون: {moneyCell(deliveredPnlSummary.discountAndComm)}
              </div>
            </div>

            <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
              <div className="text-xs text-[#7C6556]">بهای تمام‌شده تولید سفارش‌های تحویل‌شده</div>
              <div className="mt-1 text-base font-bold text-[#5C4334] tabular-nums">
                {moneyCell(deliveredPnlSummary.prodCost)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#7C6556] tabular-nums">
                وصولی نقدی: {moneyCell(deliveredPnlSummary.collected)} · مانده: {moneyCell(deliveredPnlSummary.remaining)}
              </div>
            </div>

            <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
              <div className="text-xs text-[#7C6556]">سود / زیان خالص نهایی</div>
              <div
                className={`mt-1 text-base font-bold tabular-nums ${
                  deliveredPnlSummary.profit.gte(0) ? 'text-emerald-800' : 'text-red-700'
                }`}
              >
                {moneyCell(deliveredPnlSummary.profit)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#5C4334] tabular-nums">
                حاشیه سود خالص: {formatNumberFa(deliveredPnlSummary.margin.toFixed(1), 1)}٪
                {deliveredPnlSummary.lossOrdersCount > 0 && (
                  <span className="text-red-700 mr-2">
                    ({formatNumberFa(deliveredPnlSummary.lossOrdersCount, 0)} سفارش زیان‌ده)
                  </span>
                )}
              </div>
            </div>
          </div>

          {deliveredPnlSummary.missingCostOrdersCount > 0 && (
            <div className="rounded-xs border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
              توجه: برای {formatNumberFa(deliveredPnlSummary.missingCostOrdersCount, 0)} سفارش تحویل‌شده، بهای تمام‌شده ثبت نشده و سود آن‌ها بدون کسر هزینه تولید محاسبه شده است.
            </div>
          )}
        </div>
      )}

      {/* Report Table (also cleanly printable) */}
      <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] overflow-hidden print-sheet">
        <div className="px-4 py-3 border-b border-[#EFE6D8] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#3D2417]">{REPORT_TITLES[reportType]}</h2>
            <p className="text-xs text-[#7C6556] mt-0.5 tabular-nums">
              {settings.workshopName} · بازه {formatJalaliDate(fromDate)} تا {formatJalaliDate(toDate)}
            </p>
          </div>
          {reportType !== 'sales' && (
            <button
              type="button"
              onClick={() => setReportType('sales')}
              className="no-print rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-1 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
            >
              بازگشت
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-[#F3ECE1] text-xs font-semibold text-[#5C4334]">
              <tr>
                {reportTable.headers.map((h) => (
                  <th key={h} className="px-3 py-2.5 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE6D8]">
              {reportTable.rows.length === 0 ? (
                <tr>
                  <td colSpan={reportTable.headers.length} className="px-4 py-8 text-center text-xs text-[#7C6556]">
                    رکوردی در این بازه و فیلتر انتخابی یافت نشد.
                  </td>
                </tr>
              ) : (
                reportTable.rows.map((row, idx) => {
                  const isSummaryRow =
                    reportType === 'delivered_pnl' && idx === reportTable.rows.length - 1 && reportTable.rows.length > 1;
                  const pnlRow =
                    reportType === 'delivered_pnl' && !isSummaryRow ? deliveredPnl.rows[idx] : null;
                  const summaryIsLoss =
                    isSummaryRow && deliveredPnlSummary ? deliveredPnlSummary.profit.lt(0) : false;

                  return (
                    <tr
                      key={idx}
                      className={isSummaryRow ? 'bg-[#F3ECE1]/70 font-bold text-[#3D2417]' : 'hover:bg-[#FAF6F0]/70'}
                    >
                      {row.map((cell, cIdx) => {
                        let cellClass = 'px-3 py-2.5 text-xs tabular-nums whitespace-nowrap';
                        if (reportType === 'delivered_pnl' && (cIdx === 7 || cIdx === 8)) {
                          const isNeg = isSummaryRow ? summaryIsLoss : Boolean(pnlRow?.isLoss);
                          cellClass += isNeg ? ' text-red-700 font-bold' : ' text-emerald-800 font-semibold';
                        }
                        return (
                          <td key={cIdx} className={cellClass}>
                            {cell}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
