import Decimal from 'decimal.js';
import { Customer, Order, OrderStatus, Payment } from '../../types/domain.ts';
import { d } from './money.ts';
import { summarizeOrderPayments } from './payments.ts';
import { calculateOrderThreeProfits } from './pricing.ts';

export type DeliveredCostSource = 'ACTUAL' | 'SNAPSHOT' | 'NONE';

export interface DeliveredOrderPnlRow {
  orderId: string;
  orderNumber: string;
  deliveryDate: string;
  customerId: string;
  customerName: string;
  grossSalesRials: string;
  discountRials: string;
  commissionRials: string;
  sellingExpensesRials: string;
  deliveryFeeRials: string;
  netRevenueRials: string;
  materialsCostRials: string;
  otherProductionCostRials: string;
  estimatedProductionCostRials: string;
  effectiveProductionCostRials: string;
  costVarianceRials: string;
  costSource: DeliveredCostSource;
  finalProfitRials: string;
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
  finalProfitRials: string;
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
  let sumProfit = new Decimal(0);
  let sumCollected = new Decimal(0);
  let sumRemaining = new Decimal(0);
  let lossOrdersCount = 0;
  let missingCostOrdersCount = 0;

  const rows: DeliveredOrderPnlRow[] = [];

  for (const o of deliveredOrders) {
    const customerName = customers.find((c) => c.id === o.customerId)?.name ?? '—';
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
    const otherProdCost = cb
      ? d(cb.directLaborCostRials)
          .plus(d(cb.packagingCostRials))
          .plus(d(cb.overheadCostRials))
          .plus(d(cb.independentWasteCostRials))
      : new Decimal(0);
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
    sumProfit = sumProfit.plus(finalProfit);
    sumCollected = sumCollected.plus(collected);
    sumRemaining = sumRemaining.plus(remaining);

    rows.push({
      orderId: o.id,
      orderNumber: o.orderNumber,
      deliveryDate: o.deliveryDate || o.orderDate,
      customerId: o.customerId,
      customerName,
      grossSalesRials: gross.toFixed(),
      discountRials: discount.toFixed(),
      commissionRials: commission.toFixed(),
      sellingExpensesRials: sellingExpenses.toFixed(),
      deliveryFeeRials: deliveryFee.toFixed(),
      netRevenueRials: netRevenue.toFixed(),
      materialsCostRials: materialsCost.toFixed(),
      otherProductionCostRials: otherProdCost.toFixed(),
      estimatedProductionCostRials: estimatedCost.toFixed(),
      effectiveProductionCostRials: effectiveProdCost.toFixed(),
      costVarianceRials: costVariance.toFixed(),
      costSource,
      finalProfitRials: finalProfit.toFixed(),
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
      finalProfitRials: sumProfit.toFixed(),
      profitMarginPercent: totalMargin.toFixed(1),
      netCollectedRials: sumCollected.toFixed(),
      remainingBalanceRials: sumRemaining.toFixed(),
    },
  };
}
