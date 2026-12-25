import Decimal from 'decimal.js';
import { CurrencyDisplay, Customer, Order, OrderStatus, Payment } from '../../types/domain.ts';
import { addDaysIso, diffDaysIso, formatJalaliDate, getJalaliMonthName, isoToJalali } from '../dates/jalali.ts';
import { toPersianDigits } from '../numbers/persian.ts';
import { d, rialsToDisplayDecimal } from './money.ts';
import { summarizeOrderPayments } from './payments.ts';
import { calculateOrderThreeProfits } from './pricing.ts';

export type DeliveredCostSource = 'ACTUAL' | 'SNAPSHOT' | 'NONE';

export interface DeliveredOrderPnlRow {
  orderId: string;
  orderNumber: string;
  deliveryDate: string;
  customerId: string;
  customerName: string;
  itemsSummary: string;
  grossSalesRials: string;
  discountRials: string;
  commissionRials: string;
  sellingExpensesRials: string;
  deliveryFeeRials: string;
  netRevenueRials: string;
  materialsCostRials: string;
  directLaborCostRials: string;
  packagingCostRials: string;
  overheadCostRials: string;
  wasteCostRials: string;
  otherProductionCostRials: string;
  estimatedProductionCostRials: string;
  effectiveProductionCostRials: string;
  costVarianceRials: string;
  costSource: DeliveredCostSource;
  finalProfitRials: string;
  realizedProfitRials: string;
  profitMarginPercent: string;
  netCollectedRials: string;
  remainingBalanceRials: string;
  isLoss: boolean;
}

export interface DeliveredOrdersPnlSummary {
  orderCount: number;
  lossOrdersCount: number;
  missingCostOrdersCount: number;
  grossSalesRials: string;
  discountRials: string;
  commissionRials: string;
  sellingExpensesRials: string;
  deliveryFeeRials: string;
  netRevenueRials: string;
  materialsCostRials: string;
  otherProductionCostRials: string;
  totalProductionCostRials: string;
  totalCostVarianceRials: string;
  finalProfitRials: string;
  totalRealizedProfitRials: string;
  profitMarginPercent: string;
  netCollectedRials: string;
  remainingBalanceRials: string;
}

export interface DeliveredOrdersPnlReport {
  rows: DeliveredOrderPnlRow[];
  summary: DeliveredOrdersPnlSummary;
}

export interface BuildDeliveredOrdersPnlParams {
  orders: Order[];
  customers: Customer[];
  payments: Payment[];
  fromDate: string;
  toDate: string;
  customerFilter?: string;
  productFilter?: string;
}

/**
 * Builds the detailed Profit & Loss statement for DELIVERED orders within a delivery-date range,
 * using Decimal.js precision for revenues, selling expenses, production costs, profit, and cash collections.
 */
export function buildDeliveredOrdersPnlReport(
  params: BuildDeliveredOrdersPnlParams
): DeliveredOrdersPnlReport {
  const {
    orders,
    customers,
    payments,
    fromDate,
    toDate,
    customerFilter = 'ALL',
    productFilter = 'ALL',
  } = params;

  const deliveredOrders = orders
    .filter((o) => {
      if (o.status !== OrderStatus.DELIVERED) return false;
      const effectiveDate = o.deliveryDate || o.orderDate;
      if (effectiveDate < fromDate || effectiveDate > toDate) return false;
      if (customerFilter !== 'ALL' && o.customerId !== customerFilter) return false;
      if (productFilter !== 'ALL' && !o.items.some((i) => i.productId === productFilter)) return false;
      return true;
    })
    .sort((a, b) => {
      const dateCmp = (a.deliveryDate || a.orderDate).localeCompare(b.deliveryDate || b.orderDate);
      if (dateCmp !== 0) return dateCmp;
      return a.orderNumber.localeCompare(b.orderNumber);
    });

  let sumGross = new Decimal(0);
  let sumDiscount = new Decimal(0);
  let sumCommission = new Decimal(0);
  let sumSelling = new Decimal(0);
  let sumDeliveryFee = new Decimal(0);
  let sumNetRevenue = new Decimal(0);
  let sumMaterials = new Decimal(0);
  let sumOtherProd = new Decimal(0);
  let sumProdCost = new Decimal(0);
  let sumCostVariance = new Decimal(0);
  let sumProfit = new Decimal(0);
  let sumRealizedProfit = new Decimal(0);
  let sumCollected = new Decimal(0);
  let sumRemaining = new Decimal(0);
  let lossOrdersCount = 0;
  let missingCostOrdersCount = 0;

  const rows: DeliveredOrderPnlRow[] = [];

  for (const o of deliveredOrders) {
    const customerName = customers.find((c) => c.id === o.customerId)?.name ?? '—';
    const itemsSummary = o.items.map((it) => `${it.productName} (×${it.quantity})`).join('، ');
    const gross = o.items.reduce((acc, it) => acc.plus(d(it.lineTotalRials)), new Decimal(0));
    const discount = d(o.discountRials);
    const commission = d(o.commissionRials);
    const sellingExpenses = discount.plus(commission);
    const deliveryFee = d(o.deliveryFeeRials);
    const netRevenue = o.snapshot
      ? d(o.snapshot.netRevenueRials)
      : gross.minus(discount).minus(commission);

    const hasActual = o.actualProductionCostRials !== undefined && o.actualProductionCostRials !== '';
    const cb = o.snapshot?.costBreakdown;
    const materialsCost = cb ? d(cb.materialsCostRials) : new Decimal(0);
    const laborCost = cb ? d(cb.directLaborCostRials) : new Decimal(0);
    const packagingCost = cb ? d(cb.packagingCostRials) : new Decimal(0);
    const overheadCost = cb ? d(cb.overheadCostRials) : new Decimal(0);
    const wasteCost = cb ? d(cb.independentWasteCostRials) : new Decimal(0);
    const otherProdCost = laborCost.plus(packagingCost).plus(overheadCost).plus(wasteCost);
    const estimatedCost = cb ? d(cb.totalProductionCostRials) : new Decimal(0);

    let costSource: DeliveredCostSource = 'NONE';
    let effectiveProdCost = new Decimal(0);
    if (hasActual) {
      costSource = 'ACTUAL';
      effectiveProdCost = d(o.actualProductionCostRials!);
    } else if (o.snapshot) {
      costSource = 'SNAPSHOT';
      effectiveProdCost = estimatedCost;
    } else {
      missingCostOrdersCount += 1;
    }

    const costVariance = hasActual && o.snapshot ? effectiveProdCost.minus(estimatedCost) : new Decimal(0);

    const paySum = summarizeOrderPayments(
      o.totalAmountRials,
      payments.filter((p) => p.orderId === o.id)
    );
    const threeProfits = calculateOrderThreeProfits(o, paySum.netCollectedRials);
    const finalProfit =
      threeProfits.finalProfitRials !== null
        ? d(threeProfits.finalProfitRials)
        : netRevenue.minus(effectiveProdCost);
    const realizedProfit = d(threeProfits.realizedProfitRials);

    const marginPct = netRevenue.gt(0) ? finalProfit.div(netRevenue).mul(100) : new Decimal(0);
    const collected = d(paySum.netCollectedRials);
    const remaining = d(paySum.remainingBalanceRials);
    const isLoss = finalProfit.lt(0);
    if (isLoss) lossOrdersCount += 1;

    sumGross = sumGross.plus(gross);
    sumDiscount = sumDiscount.plus(discount);
    sumCommission = sumCommission.plus(commission);
    sumSelling = sumSelling.plus(sellingExpenses);
    sumDeliveryFee = sumDeliveryFee.plus(deliveryFee);
    sumNetRevenue = sumNetRevenue.plus(netRevenue);
    sumMaterials = sumMaterials.plus(materialsCost);
    sumOtherProd = sumOtherProd.plus(otherProdCost);
    sumProdCost = sumProdCost.plus(effectiveProdCost);
    sumCostVariance = sumCostVariance.plus(costVariance);
    sumProfit = sumProfit.plus(finalProfit);
    sumRealizedProfit = sumRealizedProfit.plus(realizedProfit);
    sumCollected = sumCollected.plus(collected);
    sumRemaining = sumRemaining.plus(remaining);

    rows.push({
      orderId: o.id,
      orderNumber: o.orderNumber,
      deliveryDate: o.deliveryDate || o.orderDate,
      customerId: o.customerId,
      customerName,
      itemsSummary,
      grossSalesRials: gross.toFixed(),
      discountRials: discount.toFixed(),
      commissionRials: commission.toFixed(),
      sellingExpensesRials: sellingExpenses.toFixed(),
      deliveryFeeRials: deliveryFee.toFixed(),
      netRevenueRials: netRevenue.toFixed(),
      materialsCostRials: materialsCost.toFixed(),
      directLaborCostRials: laborCost.toFixed(),
      packagingCostRials: packagingCost.toFixed(),
      overheadCostRials: overheadCost.toFixed(),
      wasteCostRials: wasteCost.toFixed(),
      otherProductionCostRials: otherProdCost.toFixed(),
      estimatedProductionCostRials: estimatedCost.toFixed(),
      effectiveProductionCostRials: effectiveProdCost.toFixed(),
      costVarianceRials: costVariance.toFixed(),
      costSource,
      finalProfitRials: finalProfit.toFixed(),
      realizedProfitRials: realizedProfit.toFixed(),
      profitMarginPercent: marginPct.toFixed(1),
      netCollectedRials: collected.toFixed(),
      remainingBalanceRials: remaining.toFixed(),
      isLoss,
    });
  }

  const totalMargin = sumNetRevenue.gt(0) ? sumProfit.div(sumNetRevenue).mul(100) : new Decimal(0);

  return {
    rows,
    summary: {
      orderCount: rows.length,
      lossOrdersCount,
      missingCostOrdersCount,
      grossSalesRials: sumGross.toFixed(),
      discountRials: sumDiscount.toFixed(),
      commissionRials: sumCommission.toFixed(),
      sellingExpensesRials: sumSelling.toFixed(),
      deliveryFeeRials: sumDeliveryFee.toFixed(),
      netRevenueRials: sumNetRevenue.toFixed(),
      materialsCostRials: sumMaterials.toFixed(),
      otherProductionCostRials: sumOtherProd.toFixed(),
      totalProductionCostRials: sumProdCost.toFixed(),
      totalCostVarianceRials: sumCostVariance.toFixed(),
      finalProfitRials: sumProfit.toFixed(),
      totalRealizedProfitRials: sumRealizedProfit.toFixed(),
      profitMarginPercent: totalMargin.toFixed(1),
      netCollectedRials: sumCollected.toFixed(),
      remainingBalanceRials: sumRemaining.toFixed(),
    },
  };
}

export interface WeeklyOrdersPoint {
  weekStartIso: string;
  weekEndIso: string;
  weekLabel: string;
  weekRangeLabel: string;
  orderCount: number;
  deliveredCount: number;
  salesRials: string;
  profitRials: string;
  collectedRials: string;
  salesDisplay: number;
  profitDisplay: number;
  collectedDisplay: number;
}

function getIranianWeekStartIso(isoDate: string): string {
  const [y, m, day] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !day) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, day));
  // 0=Sun..6=Sat => Saturday = 0 offset
  const satOffset = (dt.getUTCDay() + 1) % 7;
  return addDaysIso(isoDate.slice(0, 10), -satOffset);
}

/**
 * Groups non-cancelled orders into consecutive Iranian (Saturday–Friday) weeks
 * for Recharts weekly order count, sales, profit, and collection analytics.
 */
export function buildWeeklyOrdersChartSeries(params: {
  orders: Order[];
  payments: Payment[];
  asOfDate: string;
  currencyDisplay: CurrencyDisplay;
  weeksCount?: number;
}): WeeklyOrdersPoint[] {
  const { orders, payments, asOfDate, currencyDisplay, weeksCount = 8 } = params;
  const currentWeekStart = getIranianWeekStartIso(asOfDate);
  const buckets: Array<{
    weekStartIso: string;
    weekEndIso: string;
    orderCount: number;
    deliveredCount: number;
    salesRials: Decimal;
    profitRials: Decimal;
    collectedRials: Decimal;
  }> = [];

  for (let i = weeksCount - 1; i >= 0; i--) {
    const weekStartIso = addDaysIso(currentWeekStart, -i * 7);
    const weekEndIso = addDaysIso(weekStartIso, 6);
    buckets.push({
      weekStartIso,
      weekEndIso,
      orderCount: 0,
      deliveredCount: 0,
      salesRials: new Decimal(0),
      profitRials: new Decimal(0),
      collectedRials: new Decimal(0),
    });
  }

  const activeOrders = orders.filter((o) => o.status !== OrderStatus.CANCELLED);
  for (const o of activeOrders) {
    const orderIso = (o.orderDate || '').slice(0, 10);
    const bucket = buckets.find((b) => orderIso >= b.weekStartIso && orderIso <= b.weekEndIso);
    if (!bucket) continue;

    const orderPayments = payments.filter((p) => p.orderId === o.id);
    const paySummary = summarizeOrderPayments(o.totalAmountRials, orderPayments);
    const threeProfits = calculateOrderThreeProfits(o, paySummary.netCollectedRials);
    const effectiveProfit =
      threeProfits.finalProfitRials !== null
        ? d(threeProfits.finalProfitRials)
        : d(threeProfits.projectedProfitRials);

    bucket.orderCount += 1;
    if (o.status === OrderStatus.DELIVERED) {
      bucket.deliveredCount += 1;
    }
    bucket.salesRials = bucket.salesRials.plus(d(o.totalAmountRials));
    bucket.profitRials = bucket.profitRials.plus(effectiveProfit);
    bucket.collectedRials = bucket.collectedRials.plus(d(paySummary.netCollectedRials));
  }

  return buckets.map((b) => {
    const jStart = isoToJalali(b.weekStartIso);
    const shortLabel = `${toPersianDigits(jStart.jd)} ${getJalaliMonthName(jStart.jm)}`;
    const weekRangeLabel = `${formatJalaliDate(b.weekStartIso)} تا ${formatJalaliDate(b.weekEndIso)}`;
    return {
      weekStartIso: b.weekStartIso,
      weekEndIso: b.weekEndIso,
      weekLabel: shortLabel,
      weekRangeLabel,
      orderCount: b.orderCount,
      deliveredCount: b.deliveredCount,
      salesRials: b.salesRials.toFixed(),
      profitRials: b.profitRials.toFixed(),
      collectedRials: b.collectedRials.toFixed(),
      salesDisplay: Number(rialsToDisplayDecimal(b.salesRials, currencyDisplay).toFixed(0)),
      profitDisplay: Number(rialsToDisplayDecimal(b.profitRials, currencyDisplay).toFixed(0)),
      collectedDisplay: Number(rialsToDisplayDecimal(b.collectedRials, currencyDisplay).toFixed(0)),
    };
  });
}

export type AgingBucketKey = '0_30' | '30_50' | '50_90' | 'OVER_90';

export interface AgingOrderDetail {
  orderId: string;
  orderNumber: string;
  referenceDate: string;
  ageDays: number;
  bucket: AgingBucketKey;
  totalAmountRials: string;
  netCollectedRials: string;
  remainingBalanceRials: string;
}

export interface CustomerAgingRow {
  customerId: string;
  customerName: string;
  phone: string;
  openOrdersCount: number;
  maxAgeDays: number;
  bucket0To30Rials: string;
  bucket30To50Rials: string;
  bucket50To90Rials: string;
  bucketOver90Rials: string;
  totalRemainingRials: string;
  orderRefs: AgingOrderDetail[];
}

export interface CustomerAgingSummary {
  customersCount: number;
  openOrdersCount: number;
  ordersIn30To50Count: number;
  bucket0To30Rials: string;
  bucket30To50Rials: string;
  bucket50To90Rials: string;
  bucketOver90Rials: string;
  totalRemainingRials: string;
}

export interface CustomerAgingReport {
  rows: CustomerAgingRow[];
  summary: CustomerAgingSummary;
}

/**
 * Computes Customer Receivables Aging Report across explicit day brackets:
 * - 0 to 30 days (including upcoming/current orders)
 * - 30 to 50 days (31..50 days elapsed)
 * - 50 to 90 days (51..90 days elapsed)
 * - Over 90 days (> 90 days elapsed)
 */
export function buildCustomerAgingReport(params: {
  orders: Order[];
  customers: Customer[];
  payments: Payment[];
  asOfDate: string;
  customerFilter?: string;
}): CustomerAgingReport {
  const { orders, customers, payments, asOfDate, customerFilter = 'ALL' } = params;

  interface AccCustomer {
    customerId: string;
    customerName: string;
    phone: string;
    maxAgeDays: number;
    b0To30: Decimal;
    b30To50: Decimal;
    b50To90: Decimal;
    bOver90: Decimal;
    total: Decimal;
    orderRefs: AgingOrderDetail[];
  }

  const byCustomer = new Map<string, AccCustomer>();
  let sum0To30 = new Decimal(0);
  let sum30To50 = new Decimal(0);
  let sum50To90 = new Decimal(0);
  let sumOver90 = new Decimal(0);
  let sumTotal = new Decimal(0);
  let openOrdersCount = 0;
  let ordersIn30To50Count = 0;

  for (const o of orders) {
    if (o.status === OrderStatus.CANCELLED) continue;
    if (customerFilter !== 'ALL' && o.customerId !== customerFilter) continue;

    const paySum = summarizeOrderPayments(
      o.totalAmountRials,
      payments.filter((p) => p.orderId === o.id)
    );
    const remaining = d(paySum.remainingBalanceRials);
    if (remaining.lte(0)) continue;

    const refDate = (o.deliveryDate || o.orderDate).slice(0, 10);
    const rawDays = diffDaysIso(refDate, asOfDate.slice(0, 10));
    const ageDays = Math.max(0, rawDays);

    let bucket: AgingBucketKey = '0_30';
    if (ageDays > 90) bucket = 'OVER_90';
    else if (ageDays > 50) bucket = '50_90';
    else if (ageDays > 30) bucket = '30_50';

    const cust = customers.find((c) => c.id === o.customerId);
    const entry = byCustomer.get(o.customerId) ?? {
      customerId: o.customerId,
      customerName: cust?.name ?? 'مشتری',
      phone: cust?.phone ?? '',
      maxAgeDays: 0,
      b0To30: new Decimal(0),
      b30To50: new Decimal(0),
      b50To90: new Decimal(0),
      bOver90: new Decimal(0),
      total: new Decimal(0),
      orderRefs: [],
    };

    entry.maxAgeDays = Math.max(entry.maxAgeDays, ageDays);
    entry.total = entry.total.plus(remaining);

    if (bucket === '0_30') {
      entry.b0To30 = entry.b0To30.plus(remaining);
      sum0To30 = sum0To30.plus(remaining);
    } else if (bucket === '30_50') {
      entry.b30To50 = entry.b30To50.plus(remaining);
      sum30To50 = sum30To50.plus(remaining);
      ordersIn30To50Count += 1;
    } else if (bucket === '50_90') {
      entry.b50To90 = entry.b50To90.plus(remaining);
      sum50To90 = sum50To90.plus(remaining);
    } else {
      entry.bOver90 = entry.bOver90.plus(remaining);
      sumOver90 = sumOver90.plus(remaining);
    }

    entry.orderRefs.push({
      orderId: o.id,
      orderNumber: o.orderNumber,
      referenceDate: refDate,
      ageDays,
      bucket,
      totalAmountRials: o.totalAmountRials,
      netCollectedRials: paySum.netCollectedRials,
      remainingBalanceRials: remaining.toFixed(),
    });

    openOrdersCount += 1;
    sumTotal = sumTotal.plus(remaining);
    byCustomer.set(o.customerId, entry);
  }

  const rows: CustomerAgingRow[] = Array.from(byCustomer.values())
    .map((entry) => ({
      customerId: entry.customerId,
      customerName: entry.customerName,
      phone: entry.phone,
      openOrdersCount: entry.orderRefs.length,
      maxAgeDays: entry.maxAgeDays,
      bucket0To30Rials: entry.b0To30.toFixed(),
      bucket30To50Rials: entry.b30To50.toFixed(),
      bucket50To90Rials: entry.b50To90.toFixed(),
      bucketOver90Rials: entry.bOver90.toFixed(),
      totalRemainingRials: entry.total.toFixed(),
      orderRefs: entry.orderRefs.sort((a, b) => b.ageDays - a.ageDays),
    }))
    .sort((a, b) => {
      const diff = d(b.bucket30To50Rials).comparedTo(d(a.bucket30To50Rials));
      if (diff !== 0) return diff;
      return d(b.totalRemainingRials).comparedTo(d(a.totalRemainingRials));
    });

  return {
    rows,
    summary: {
      customersCount: rows.length,
      openOrdersCount,
      ordersIn30To50Count,
      bucket0To30Rials: sum0To30.toFixed(),
      bucket30To50Rials: sum30To50.toFixed(),
      bucket50To90Rials: sum50To90.toFixed(),
      bucketOver90Rials: sumOver90.toFixed(),
      totalRemainingRials: sumTotal.toFixed(),
    },
  };
}

