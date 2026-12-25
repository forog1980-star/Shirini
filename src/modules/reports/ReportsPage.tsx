import React, { useEffect, useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { BarChart3, FileSpreadsheet } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { OrderStatus } from '../../types/domain.ts';
import {
  CustomerAgingRow,
  DeliveredOrderPnlRow,
  buildCustomerAgingReport,
  buildDeliveredOrdersPnlReport,
  calculateOrderThreeProfits,
  d,
  formatMoney,
  getCurrencyLabelFa,
  getUnitLabelFa,
  rialsToDisplayDecimal,
  summarizeOrderPayments,
} from '../../lib/finance/index.ts';
import {
  addDaysIso,
  formatJalaliDate,
  formatJalaliDateTime,
  getJalaliMonthKey,
  getJalaliMonthName,
  isoToJalali,
  todayIsoDate,
} from '../../lib/dates/jalali.ts';
import { formatNumberFa, toPersianDigits } from '../../lib/numbers/persian.ts';
import { downloadExcelXml } from '../../services/exportService.ts';
import { Dialog } from '../../components/DataState.tsx';
import { JalaliDatePicker } from '../../components/JalaliDatePicker.tsx';
import { ORDER_STATUS_LABELS_FA } from '../orders/OrdersPage.tsx';
import { EXPENSE_CATEGORY_LABELS_FA } from '../expenses/ExpensesPage.tsx';
import { StimulsoftExcelPage } from '../exports/StimulsoftExcelPage.tsx';

type ReportType =
  | 'sales'
  | 'delivered_pnl'
  | 'aging_receivables'
  | 'order_profit'
  | 'costing'
  | 'purchases'
  | 'price_changes'
  | 'expenses'
  | 'customer_balances'
  | 'cancelled_orders'
  | 'cost_variance'
  | 'profitable_products'
  | 'audit_logs';

const REPORT_TITLES: Record<ReportType, string> = {
  sales: 'فروش روزانه و ماهانه',
  delivered_pnl: 'سود و زیان تفصیلی سفارش‌های تحویل‌شده',
  aging_receivables: 'گزارش سنی مطالبات (۰-۳۰ و ۳۰-۵۰ روز)',
  order_profit: 'سود سفارش‌ها (تفکیک سه‌گانه)',
  costing: 'بهای تمام‌شده سفارش‌ها',
  purchases: 'خرید مواد اولیه',
  price_changes: 'تغییر قیمت مواد اولیه',
  expenses: 'هزینه‌های کارگاه',
  customer_balances: 'مانده حساب مشتریان',
  cancelled_orders: 'سفارش‌های لغوشده',
  cost_variance: 'انحراف هزینه واقعی و برآوردی',
  profitable_products: 'محصولات سودآور',
  audit_logs: 'رویدادهای حساس سامانه',
};

interface ReportsPageProps {
  initialSection?: 'reports' | 'excel';
}

export const ReportsPage: React.FC<ReportsPageProps> = ({ initialSection = 'reports' }) => {
  const {
    orders,
    customers,
    products,
    materials,
    purchases,
    payments,
    expenses,
    auditLogs,
    settings,
    requestedReportType,
    clearRequestedReportType,
  } = useWorkshop();

  const today = todayIsoDate();
  const [section, setSection] = useState<'reports' | 'excel'>(initialSection);
  const [reportType, setReportType] = useState<ReportType>('sales');
  const [fromDate, setFromDate] = useState(addDaysIso(today, -60));
  const [toDate, setToDate] = useState(today);
  const [customerFilter, setCustomerFilter] = useState('ALL');
  const [productFilter, setProductFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [onlyLossDelivered, setOnlyLossDelivered] = useState(false);
  const [only30To50Aging, setOnly30To50Aging] = useState(false);
  const [selectedPnlOrderId, setSelectedPnlOrderId] = useState<string | null>(null);
  const [selectedAgingCustomerId, setSelectedAgingCustomerId] = useState<string | null>(null);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    if (requestedReportType === 'stimulsoft_excel' || requestedReportType === 'exports') {
      setSection('excel');
      clearRequestedReportType();
    } else if (requestedReportType && requestedReportType in REPORT_TITLES) {
      setSection('reports');
      setReportType(requestedReportType as ReportType);
      clearRequestedReportType();
    }
  }, [requestedReportType, clearRequestedReportType]);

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

  const agingReport = useMemo(() => {
    return buildCustomerAgingReport({
      orders,
      customers,
      payments,
      asOfDate: toDate || today,
      customerFilter,
    });
  }, [orders, customers, payments, toDate, today, customerFilter]);

  const displayedAgingRows = useMemo(
    () =>
      only30To50Aging
        ? agingReport.rows.filter((r) => d(r.bucket30To50Rials).gt(0))
        : agingReport.rows,
    [agingReport.rows, only30To50Aging]
  );

  const selectedAgingRow: CustomerAgingRow | null = useMemo(
    () => agingReport.rows.find((r) => r.customerId === selectedAgingCustomerId) ?? null,
    [agingReport.rows, selectedAgingCustomerId]
  );

  const displayedDeliveredRows = useMemo(
    () => (onlyLossDelivered ? deliveredPnl.rows.filter((r) => r.isLoss) : deliveredPnl.rows),
    [deliveredPnl.rows, onlyLossDelivered]
  );

  const selectedPnlRow: DeliveredOrderPnlRow | null = useMemo(
    () => deliveredPnl.rows.find((r) => r.orderId === selectedPnlOrderId) ?? null,
    [deliveredPnl.rows, selectedPnlOrderId]
  );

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

        for (const r of displayedDeliveredRows) {
          rows.push([
            toPersianDigits(r.orderNumber),
            formatJalaliDate(r.deliveryDate),
            r.customerName,
            moneyCell(r.netRevenueRials),
            `${moneyCell(r.effectiveProductionCostRials)} (${costTagLabels[r.costSource]})`,
            d(r.costVarianceRials).isZero() ? '—' : moneyCell(r.costVarianceRials),
            moneyCell(r.finalProfitRials),
            `${formatNumberFa(r.profitMarginPercent, 1)}٪`,
            moneyCell(r.realizedProfitRials),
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
            rawDisplayNum(r.costVarianceRials),
            rawDisplayNum(r.finalProfitRials),
            r.profitMarginPercent,
            rawDisplayNum(r.realizedProfitRials),
            rawDisplayNum(r.netCollectedRials),
            rawDisplayNum(r.remainingBalanceRials),
          ]);
        }

        if (displayedDeliveredRows.length > 0 && !onlyLossDelivered) {
          const s = deliveredPnl.summary;
          rows.push([
            `جمع کل (${formatNumberFa(s.orderCount, 0)} سفارش)`,
            '—',
            '—',
            moneyCell(s.netRevenueRials),
            moneyCell(s.totalProductionCostRials),
            d(s.totalCostVarianceRials).isZero() ? '—' : moneyCell(s.totalCostVarianceRials),
            moneyCell(s.finalProfitRials),
            `${formatNumberFa(s.profitMarginPercent, 1)}٪`,
            moneyCell(s.totalRealizedProfitRials),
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
            rawDisplayNum(s.totalCostVarianceRials),
            rawDisplayNum(s.finalProfitRials),
            s.profitMarginPercent,
            rawDisplayNum(s.totalRealizedProfitRials),
            rawDisplayNum(s.netCollectedRials),
            rawDisplayNum(s.remainingBalanceRials),
          ]);
        }

        return {
          headers: [
            'شماره سفارش',
            'تاریخ تحویل',
            'مشتری',
            `درآمد خالص (${unitLabel})`,
            'بهای تمام‌شده',
            'انحراف هزینه',
            'سود / زیان نهایی',
            'حاشیه سود',
            'سود نقدی',
            'مانده دریافتنی',
          ],
          rows,
          exportRows,
        };
      }

      case 'aging_receivables': {
        const rows: string[][] = [];
        const exportRows: string[][] = [];
        for (const r of displayedAgingRows) {
          rows.push([
            r.customerName,
            toPersianDigits(r.phone || '—'),
            formatNumberFa(r.openOrdersCount, 0),
            `${formatNumberFa(r.maxAgeDays, 0)} روز`,
            moneyCell(r.bucket0To30Rials),
            moneyCell(r.bucket30To50Rials),
            moneyCell(r.bucket50To90Rials),
            moneyCell(r.bucketOver90Rials),
            moneyCell(r.totalRemainingRials),
          ]);
          exportRows.push([
            r.customerName,
            r.phone || '',
            String(r.openOrdersCount),
            String(r.maxAgeDays),
            rawDisplayNum(r.bucket0To30Rials),
            rawDisplayNum(r.bucket30To50Rials),
            rawDisplayNum(r.bucket50To90Rials),
            rawDisplayNum(r.bucketOver90Rials),
            rawDisplayNum(r.totalRemainingRials),
          ]);
        }

        if (displayedAgingRows.length > 0 && !only30To50Aging) {
          const s = agingReport.summary;
          rows.push([
            `جمع کل (${formatNumberFa(s.customersCount, 0)} مشتری)`,
            '—',
            formatNumberFa(s.openOrdersCount, 0),
            '—',
            moneyCell(s.bucket0To30Rials),
            moneyCell(s.bucket30To50Rials),
            moneyCell(s.bucket50To90Rials),
            moneyCell(s.bucketOver90Rials),
            moneyCell(s.totalRemainingRials),
          ]);
          exportRows.push([
            `جمع کل (${s.customersCount})`,
            '',
            String(s.openOrdersCount),
            '',
            rawDisplayNum(s.bucket0To30Rials),
            rawDisplayNum(s.bucket30To50Rials),
            rawDisplayNum(s.bucket50To90Rials),
            rawDisplayNum(s.bucketOver90Rials),
            rawDisplayNum(s.totalRemainingRials),
          ]);
        }

        return {
          headers: [
            'مشتری',
            'تلفن',
            'سفارش باز',
            'قدیمی‌ترین سابقه',
            `۰ تا ۳۰ روز (${unitLabel})`,
            `۳۰ تا ۵۰ روز (${unitLabel})`,
            `۵۰ تا ۹۰ روز (${unitLabel})`,
            `بالای ۹۰ روز (${unitLabel})`,
            `جمع مانده (${unitLabel})`,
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

      case 'audit_logs': {
        const list = auditLogs.filter((log) => {
          const isoDay = log.timestamp.slice(0, 10);
          return (!fromDate || isoDay >= fromDate) && (!toDate || isoDay <= toDate);
        });
        return {
          headers: ['زمان ثبت', 'نوع عملیات', 'بخش', 'شرح رویداد'],
          rows: list.map((log) => [
            formatJalaliDateTime(log.timestamp),
            log.action,
            log.entityType,
            log.summary,
          ]),
          exportRows: list.map((log) => [
            formatJalaliDateTime(log.timestamp),
            log.action,
            log.entityType,
            log.summary,
          ]),
        };
      }
    }
  }, [
    reportType,
    deliveredPnl,
    displayedDeliveredRows,
    onlyLossDelivered,
    agingReport,
    displayedAgingRows,
    only30To50Aging,
    filteredOrders,
    customers,
    payments,
    purchases,
    materials,
    expenses,
    auditLogs,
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
      costVariance: d(s.totalCostVarianceRials),
      profit: d(s.finalProfitRials),
      realizedProfit: d(s.totalRealizedProfitRials),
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
      {/* Unified Reports + Stimulsoft Excel Section Header */}
      <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3 flex flex-wrap items-center justify-between gap-2.5 no-print">
        <div>
          <h2 className="text-sm font-bold text-[#3D2417]">بخش گزارش‌ها و خروجی اکسل</h2>
          <p className="text-[11px] text-[#7C6556]">
            تمام گزارش‌های تحلیلی و مالی کارگاه همراه با خروجی اکسل استاندارد (استیمول‌سافت) در یک بخش مستقل
          </p>
        </div>
        <div className="inline-flex items-center gap-1 rounded-xs bg-[#F3ECE1] p-1">
          <button
            type="button"
            onClick={() => setSection('reports')}
            className={`inline-flex items-center gap-1.5 rounded-xs px-3 py-1.5 text-xs font-medium transition-colors ${
              section === 'reports'
                ? 'bg-[#3D2417] text-[#FFFDF9]'
                : 'text-[#5C4334] hover:text-[#2A1810]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>گزارش‌های تحلیلی و مالی</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('excel')}
            className={`inline-flex items-center gap-1.5 rounded-xs px-3 py-1.5 text-xs font-medium transition-colors ${
              section === 'excel'
                ? 'bg-emerald-800 text-white'
                : 'text-[#5C4334] hover:text-[#2A1810]'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>خروجی اکسل (استیمول‌سافت)</span>
          </button>
        </div>
      </div>

      {section === 'excel' ? (
        <StimulsoftExcelPage />
      ) : (
        <>
          {/* Report Type Selector & Excel Export */}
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

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 rounded-xs bg-emerald-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-900"
            >
              <FileSpreadsheet className="w-4 h-4" />
              خروجی اکسل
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
          {reportType === 'delivered_pnl' && (
            <div className="flex items-end">
              <label className="w-full min-h-[38px] rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-2 flex items-center gap-2 text-xs text-[#3D2417] cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyLossDelivered}
                  onChange={(e) => setOnlyLossDelivered(e.target.checked)}
                />
                <span>نمایش فقط سفارش‌های زیان‌ده</span>
              </label>
            </div>
          )}
          {reportType === 'aging_receivables' && (
            <div className="flex items-end">
              <label className="w-full min-h-[38px] rounded-xs border border-amber-300 bg-amber-50/70 px-3 py-2 flex items-center gap-2 text-xs font-medium text-[#3D2417] cursor-pointer">
                <input
                  type="checkbox"
                  checked={only30To50Aging}
                  onChange={(e) => setOnly30To50Aging(e.target.checked)}
                />
                <span>نمایش فقط بدهی‌های ۳۰ تا ۵۰ روز</span>
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Aging Receivables Summary Strip (3 Columns, highlighting 30-50 days) */}
      {reportType === 'aging_receivables' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
            <div className="text-xs text-[#7C6556]">
              جمع کل مطالبات باز ({formatNumberFa(agingReport.summary.openOrdersCount, 0)} سفارش)
            </div>
            <div className="mt-1 text-base font-bold text-[#3D2417] tabular-nums">
              {moneyCell(agingReport.summary.totalRemainingRials)}
            </div>
            <div className="mt-0.5 text-[11px] text-[#7C6556] tabular-nums">
              مبنای سنی: تا تاریخ {formatJalaliDate(toDate || today)} · {formatNumberFa(agingReport.summary.customersCount, 0)} مشتری
            </div>
          </div>

          <div className="rounded-sm border border-amber-300 bg-amber-50/60 p-3">
            <div className="text-xs font-medium text-[#7A4419]">
              بازه ۳۰ تا ۵۰ روز ({formatNumberFa(agingReport.summary.ordersIn30To50Count, 0)} سفارش)
            </div>
            <div className="mt-1 text-base font-bold text-[#B86B2B] tabular-nums">
              {moneyCell(agingReport.summary.bucket30To50Rials)}
            </div>
            <div className="mt-0.5 text-[11px] text-[#5C4334] tabular-nums">
              مطالبات معوق میانی نیازمند پیگیری وصول
            </div>
          </div>

          <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
            <div className="text-xs text-[#7C6556]">تفکیک ۰-۳۰ روز و بالای ۵۰ روز</div>
            <div className="mt-1 text-xs font-bold text-emerald-800 tabular-nums">
              ۰ تا ۳۰ روز: {moneyCell(agingReport.summary.bucket0To30Rials)}
            </div>
            <div className="mt-1 text-[11px] text-red-700 font-semibold tabular-nums">
              ۵۰-۹۰ روز: {moneyCell(agingReport.summary.bucket50To90Rials)} · بالای ۹۰: {moneyCell(agingReport.summary.bucketOver90Rials)}
            </div>
          </div>
        </div>
      )}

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
                تخفیف و کمیسیون: {moneyCell(deliveredPnlSummary.discountAndComm)} · وصولی: {moneyCell(deliveredPnlSummary.collected)}
              </div>
            </div>

            <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
              <div className="text-xs text-[#7C6556]">بهای تمام‌شده تولید و انحراف هزینه</div>
              <div className="mt-1 text-base font-bold text-[#5C4334] tabular-nums">
                {moneyCell(deliveredPnlSummary.prodCost)}
              </div>
              <div className="mt-0.5 text-[11px] text-[#7C6556] tabular-nums">
                انحراف واقعی از برآورد:{' '}
                <span className={deliveredPnlSummary.costVariance.gt(0) ? 'text-red-700 font-semibold' : 'text-emerald-800 font-semibold'}>
                  {moneyCell(deliveredPnlSummary.costVariance)}
                </span>{' '}
                · مانده: {moneyCell(deliveredPnlSummary.remaining)}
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
                حاشیه: {formatNumberFa(deliveredPnlSummary.margin.toFixed(1), 1)}٪ · نقدی: {moneyCell(deliveredPnlSummary.realizedProfit)}
                {deliveredPnlSummary.lossOrdersCount > 0 && (
                  <span className="text-red-700 mr-1.5">
                    ({formatNumberFa(deliveredPnlSummary.lossOrdersCount, 0)} زیان‌ده)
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
                    ((reportType === 'delivered_pnl' && !onlyLossDelivered) ||
                      (reportType === 'aging_receivables' && !only30To50Aging)) &&
                    idx === reportTable.rows.length - 1 &&
                    reportTable.rows.length > 1;
                  const pnlRow =
                    reportType === 'delivered_pnl' && !isSummaryRow ? displayedDeliveredRows[idx] : null;
                  const agingRow =
                    reportType === 'aging_receivables' && !isSummaryRow ? displayedAgingRows[idx] : null;
                  const summaryIsLoss =
                    isSummaryRow && deliveredPnlSummary ? deliveredPnlSummary.profit.lt(0) : false;

                  return (
                    <tr
                      key={idx}
                      onClick={() => {
                        if (pnlRow) setSelectedPnlOrderId(pnlRow.orderId);
                        if (agingRow) setSelectedAgingCustomerId(agingRow.customerId);
                      }}
                      className={`${
                        isSummaryRow
                          ? 'bg-[#F3ECE1]/70 font-bold text-[#3D2417]'
                          : pnlRow || agingRow
                          ? 'cursor-pointer hover:bg-[#FAF6F0]'
                          : 'hover:bg-[#FAF6F0]/70'
                      }`}
                    >
                      {row.map((cell, cIdx) => {
                        let cellClass = 'px-3 py-2.5 text-xs tabular-nums whitespace-nowrap';
                        if (reportType === 'delivered_pnl' && cIdx === 5) {
                          const varDec = isSummaryRow
                            ? deliveredPnlSummary?.costVariance ?? d(0)
                            : pnlRow
                            ? d(pnlRow.costVarianceRials)
                            : d(0);
                          if (varDec.gt(0)) cellClass += ' text-red-700 font-semibold';
                          else if (varDec.lt(0)) cellClass += ' text-emerald-800 font-semibold';
                        } else if (reportType === 'delivered_pnl' && (cIdx === 6 || cIdx === 7)) {
                          const isNeg = isSummaryRow ? summaryIsLoss : Boolean(pnlRow?.isLoss);
                          cellClass += isNeg ? ' text-red-700 font-bold' : ' text-emerald-800 font-semibold';
                        } else if (reportType === 'aging_receivables' && cIdx === 5) {
                          const amt3050 = isSummaryRow
                            ? d(agingReport.summary.bucket30To50Rials)
                            : agingRow
                            ? d(agingRow.bucket30To50Rials)
                            : d(0);
                          if (amt3050.gt(0)) cellClass += ' text-[#B86B2B] font-bold';
                        } else if (reportType === 'aging_receivables' && (cIdx === 6 || cIdx === 7)) {
                          cellClass += ' text-red-700';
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
        {reportType === 'delivered_pnl' && displayedDeliveredRows.length > 0 && (
          <div className="px-3 py-1.5 border-t border-[#EFE6D8] bg-[#FAF6F0]/60 text-[11px] text-[#7C6556] no-print">
            برای مشاهده ریز اقلام، تفکیک مواد/دستمزد/بسته‌بندی/سربار و سود نقدی هر سفارش تحویل‌شده، روی ردیف آن کلیک کنید.
          </div>
        )}
        {reportType === 'aging_receivables' && displayedAgingRows.length > 0 && (
          <div className="px-3 py-1.5 border-t border-[#EFE6D8] bg-[#FAF6F0]/60 text-[11px] text-[#7C6556] no-print">
            برای مشاهده فهرست دقیق سفارش‌های باز هر مشتری و سن دقیق آن‌ها (از جمله بازه ۳۰ تا ۵۰ روز)، روی ردیف آن کلیک کنید.
          </div>
        )}
      </div>

      {/* Detailed Customer Aging Modal */}
      <Dialog
        open={reportType === 'aging_receivables' && Boolean(selectedAgingRow)}
        onClose={() => setSelectedAgingCustomerId(null)}
        title={
          selectedAgingRow
            ? `جزئیات سنی مطالبات ${selectedAgingRow.customerName}`
            : 'جزئیات سنی مطالبات'
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedAgingRow && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFE6D8]">
              <div>
                <div className="text-sm font-bold text-[#3D2417]">{selectedAgingRow.customerName}</div>
                <div className="text-[11px] text-[#7C6556] mt-0.5 tabular-nums">
                  تلفن: {toPersianDigits(selectedAgingRow.phone || '—')} · {formatNumberFa(selectedAgingRow.openOrdersCount, 0)} سفارش باز
                </div>
              </div>
              <div className="font-bold text-[#B86B2B] tabular-nums">
                جمع مانده: {moneyCell(selectedAgingRow.totalRemainingRials)}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
              <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2">
                <div className="text-[#7C6556]">۰ تا ۳۰ روز</div>
                <div className="font-bold text-[#3D2417] mt-0.5">{moneyCell(selectedAgingRow.bucket0To30Rials)}</div>
              </div>
              <div className="rounded-xs border border-amber-300 bg-amber-50/70 p-2">
                <div className="text-[#7A4419]">۳۰ تا ۵۰ روز</div>
                <div className="font-bold text-[#B86B2B] mt-0.5">{moneyCell(selectedAgingRow.bucket30To50Rials)}</div>
              </div>
              <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2">
                <div className="text-[#7C6556]">۵۰ تا ۹۰ روز</div>
                <div className="font-bold text-red-700 mt-0.5">{moneyCell(selectedAgingRow.bucket50To90Rials)}</div>
              </div>
              <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2">
                <div className="text-[#7C6556]">بالای ۹۰ روز</div>
                <div className="font-bold text-red-800 mt-0.5">{moneyCell(selectedAgingRow.bucketOver90Rials)}</div>
              </div>
            </div>

            <div className="max-h-60 overflow-y-auto divide-y divide-[#EFE6D8] border border-[#E5D9C8] rounded-xs">
              {selectedAgingRow.orderRefs.map((or) => (
                <div key={or.orderId} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                  <div>
                    <div className="font-semibold text-[#2A1810]">
                      سفارش {toPersianDigits(or.orderNumber)} · {formatNumberFa(or.ageDays, 0)} روز
                    </div>
                    <div className="text-[11px] text-[#7C6556]">
                      تاریخ مبنا: {formatJalaliDate(or.referenceDate)} · جمع کل: {moneyCell(or.totalAmountRials)}
                    </div>
                  </div>
                  <div className="text-left">
                    <div className={`font-bold ${or.bucket === '30_50' ? 'text-[#B86B2B]' : or.bucket === '0_30' ? 'text-emerald-800' : 'text-red-700'}`}>
                      مانده: {moneyCell(or.remainingBalanceRials)}
                    </div>
                    <div className="text-[10px] text-[#7C6556]">
                      وصول‌شده: {moneyCell(or.netCollectedRials)}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-start pt-2 border-t border-[#EFE6D8]">
              <button
                type="button"
                onClick={() => setSelectedAgingCustomerId(null)}
                className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3.5 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
              >
                بازگشت
              </button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Detailed Delivered Order P&L Modal */}
      <Dialog
        open={reportType === 'delivered_pnl' && Boolean(selectedPnlRow)}
        onClose={() => setSelectedPnlOrderId(null)}
        title={
          selectedPnlRow
            ? `جزئیات سود و زیان سفارش تحویل‌شده ${toPersianDigits(selectedPnlRow.orderNumber)}`
            : 'جزئیات سود و زیان سفارش'
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedPnlRow && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFE6D8]">
              <div>
                <div className="text-sm font-bold text-[#3D2417]">{selectedPnlRow.customerName}</div>
                <div className="text-[11px] text-[#7C6556] mt-0.5 tabular-nums">
                  تاریخ تحویل: {formatJalaliDate(selectedPnlRow.deliveryDate)} · منبع هزینه:{' '}
                  {selectedPnlRow.costSource === 'ACTUAL'
                    ? 'هزینه واقعی ثبت‌شده'
                    : selectedPnlRow.costSource === 'SNAPSHOT'
                    ? 'Snapshot زمان تأیید'
                    : 'بهای تمام‌شده ثبت نشده'}
                </div>
              </div>
              <span
                className={`rounded-xs border px-2.5 py-1 text-[11px] font-bold ${
                  selectedPnlRow.isLoss
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {selectedPnlRow.isLoss ? 'زیان‌ده' : 'سودده'} ({formatNumberFa(selectedPnlRow.profitMarginPercent, 1)}٪)
              </span>
            </div>

            {selectedPnlRow.itemsSummary && (
              <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-2 text-[#2A1810]">
                <strong>اقلام سفارش:</strong> {selectedPnlRow.itemsSummary}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
                <div className="text-[11px] text-[#7C6556]">فروش اقلام / درآمد خالص</div>
                <div className="font-bold text-[#3D2417] mt-0.5 tabular-nums">
                  {moneyCell(selectedPnlRow.netRevenueRials)}
                </div>
                <div className="text-[10px] text-[#7C6556] tabular-nums">
                  ناخالص: {moneyCell(selectedPnlRow.grossSalesRials)}
                </div>
              </div>
              <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
                <div className="text-[11px] text-[#7C6556]">بهای تمام‌شده مؤثر</div>
                <div className="font-bold text-[#5C4334] mt-0.5 tabular-nums">
                  {moneyCell(selectedPnlRow.effectiveProductionCostRials)}
                </div>
                <div className="text-[10px] text-[#7C6556] tabular-nums">
                  انحراف از برآورد: {moneyCell(selectedPnlRow.costVarianceRials)}
                </div>
              </div>
              <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
                <div className="text-[11px] text-[#7C6556]">سود نهایی / سود نقدی</div>
                <div
                  className={`font-bold mt-0.5 tabular-nums ${
                    selectedPnlRow.isLoss ? 'text-red-700' : 'text-emerald-800'
                  }`}
                >
                  {moneyCell(selectedPnlRow.finalProfitRials)}
                </div>
                <div className="text-[10px] text-[#5C4334] tabular-nums">
                  نقدی تحقق‌یافته: {moneyCell(selectedPnlRow.realizedProfitRials)}
                </div>
              </div>
            </div>

            <div className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] p-3 space-y-1.5">
              <div className="font-bold text-[#3D2417]">تفکیک اجزای هزینه تولید و فروش (Snapshot)</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] tabular-nums text-[#5C4334]">
                <div>مواد اولیه: <strong className="text-[#2A1810]">{moneyCell(selectedPnlRow.materialsCostRials)}</strong></div>
                <div>دستمزد مستقیم: <strong className="text-[#2A1810]">{moneyCell(selectedPnlRow.directLaborCostRials)}</strong></div>
                <div>بسته‌بندی: <strong className="text-[#2A1810]">{moneyCell(selectedPnlRow.packagingCostRials)}</strong></div>
                <div>سربار کارگاه: <strong className="text-[#2A1810]">{moneyCell(selectedPnlRow.overheadCostRials)}</strong></div>
                <div>ضایعات مستقل: <strong className="text-[#2A1810]">{moneyCell(selectedPnlRow.wasteCostRials)}</strong></div>
                <div>تخفیف و کمیسیون: <strong className="text-[#2A1810]">{moneyCell(selectedPnlRow.sellingExpensesRials)}</strong></div>
              </div>
            </div>

            <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
              <span>وصولی خالص مشتری: <strong>{moneyCell(selectedPnlRow.netCollectedRials)}</strong></span>
              <span>مانده دریافتنی: <strong className="text-[#B86B2B]">{moneyCell(selectedPnlRow.remainingBalanceRials)}</strong></span>
            </div>

            <div className="flex justify-start pt-2 border-t border-[#EFE6D8]">
              <button
                type="button"
                onClick={() => setSelectedPnlOrderId(null)}
                className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3.5 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
              >
                بازگشت
              </button>
            </div>
          </div>
        )}
      </Dialog>
        </>
      )}
    </div>
  );
};
