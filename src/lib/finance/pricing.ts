import Decimal from 'decimal.js';
import { Order, OrderStatus, PriceRoundingStep, PricingMethod } from '../../types/domain.ts';
import { d, roundPriceRials } from './money.ts';

export interface PricingCalculationInput {
  productionCostRials: string | number | Decimal;
  pricingMethod: PricingMethod;
  targetPercent: string | number | Decimal; // Markup % or Margin %
  discountRials?: string | number | Decimal;
  deliveryExpenseRials?: string | number | Decimal; // Borne by workshop if not passed to customer
  commissionPercent?: string | number | Decimal;
  roundingStep: PriceRoundingStep;
}

export interface PricingCalculationResult {
  productionCostRials: string;
  sellingExpensesRials: string;
  totalBaseCostRials: string;
  minimumPriceRials: string;
  rawSuggestedPriceRials: string;
  suggestedPriceRials: string;
  profitRials: string;
  actualMarkupPercent: string;
  actualMarginPercent: string;
}

export function calculateMarkupPrice(costRials: string | number | Decimal, markupPercent: string | number | Decimal): Decimal {
  const cost = d(costRials);
  const markup = d(markupPercent);
  return cost.mul(new Decimal(1).plus(markup.div(100)));
}

export function calculateMarginPrice(costRials: string | number | Decimal, marginPercent: string | number | Decimal): Decimal {
  const cost = d(costRials);
  const margin = d(marginPercent);
  if (margin.gte(100)) {
    throw new Error('حاشیه سود نمی‌تواند ۱۰۰ درصد یا بیشتر باشد.');
  }
  const denominator = new Decimal(1).minus(margin.div(100));
  return cost.div(denominator);
}

/**
 * Computes pricing independently of production costing, accounting for selling expenses
 * (discount, delivery borne by workshop, commission).
 */
export function calculatePricingProposal(input: PricingCalculationInput): PricingCalculationResult {
  const productionCost = d(input.productionCostRials);
  const discount = d(input.discountRials);
  const delivery = d(input.deliveryExpenseRials);
  const commPct = d(input.commissionPercent);

  if (commPct.gte(100)) {
    throw new Error('درصد کمیسیون نمی‌تواند ۱۰۰ درصد یا بیشتر باشد.');
  }

  // First compute target net price before commission/discount
  const basePlusDelivery = productionCost.plus(delivery);
  let targetNetPrice: Decimal;
  if (input.pricingMethod === PricingMethod.MARKUP) {
    targetNetPrice = calculateMarkupPrice(basePlusDelivery, input.targetPercent);
  } else {
    targetNetPrice = calculateMarginPrice(basePlusDelivery, input.targetPercent);
  }

  // Gross list price needed so that after commission % and discount we still hit targetNetPrice:
  // listPrice * (1 - commPct/100) - discount = targetNetPrice
  const commFactor = new Decimal(1).minus(commPct.div(100));
  const rawSuggested = targetNetPrice.plus(discount).div(commFactor);
  const suggested = roundPriceRials(rawSuggested, input.roundingStep);

  // Minimum break-even list price: listPrice * (1 - commPct/100) - discount = productionCost + delivery
  const minimumPrice = basePlusDelivery.plus(discount).div(commFactor);

  const commissionAmount = suggested.mul(commPct).div(100);
  const sellingExpenses = discount.plus(delivery).plus(commissionAmount);
  const netProceeds = suggested.minus(sellingExpenses);
  const profit = netProceeds.minus(productionCost);

  const actualMarkup = productionCost.gt(0) ? profit.div(productionCost).mul(100) : new Decimal(0);
  const actualMargin = netProceeds.gt(0) ? profit.div(netProceeds).mul(100) : new Decimal(0);

  return {
    productionCostRials: productionCost.toFixed(),
    sellingExpensesRials: sellingExpenses.toFixed(),
    totalBaseCostRials: productionCost.plus(sellingExpenses).toFixed(),
    minimumPriceRials: minimumPrice.toFixed(),
    rawSuggestedPriceRials: rawSuggested.toFixed(),
    suggestedPriceRials: suggested.toFixed(),
    profitRials: profit.toFixed(),
    actualMarkupPercent: actualMarkup.toFixed(),
    actualMarginPercent: actualMargin.toFixed(),
  };
}

export interface OrderThreeProfits {
  /** ۱. سود پیش‌بینی‌شده: بر اساس Snapshot زمان تأیید یا برآورد فعلی */
  projectedProfitRials: string;
  /** ۲. سود نهایی: پس از ثبت هزینه واقعی یا تحویل سفارش (در سفارش‌های لغوشده تهی است) */
  finalProfitRials: string | null;
  /** ۳. سود تحقق‌یافته: صرفاً بر اساس پرداخت‌های معتبر وصول‌شده (بدون پرداخت‌های ابطال‌شده و با کسر برگشت وجه) */
  realizedProfitRials: string;
}

/**
 * Strictly separates Projected Profit, Final Profit, and Realized Profit.
 */
export function calculateOrderThreeProfits(order: Order, validNetCollectedRials: string | number | Decimal): OrderThreeProfits {
  const netPaid = d(validNetCollectedRials);
  const grossSales = order.items.reduce((acc, item) => acc.plus(d(item.lineTotalRials)), new Decimal(0));
  const discount = d(order.discountRials);
  const commission = d(order.commissionRials);

  // Net revenue earned by workshop for products (delivery fee collected from customer vs cost)
  const netRevenue = order.snapshot
    ? d(order.snapshot.netRevenueRials)
    : grossSales.minus(discount).minus(commission);

  const estimatedCost = order.snapshot ? d(order.snapshot.costBreakdown.totalProductionCostRials) : new Decimal(0);
  const projectedProfit = order.snapshot
    ? d(order.snapshot.projectedProfitRials)
    : netRevenue.minus(estimatedCost);

  const effectiveActualCost =
    order.actualProductionCostRials !== undefined && order.actualProductionCostRials !== ''
      ? d(order.actualProductionCostRials)
      : estimatedCost;

  let finalProfit: string | null = null;
  if (order.status === OrderStatus.DELIVERED || (order.actualProductionCostRials !== undefined && order.actualProductionCostRials !== '')) {
    if (order.status !== OrderStatus.CANCELLED) {
      finalProfit = netRevenue.minus(effectiveActualCost).toFixed();
    }
  }

  // Realized profit: cash received (net of refunds, excluding voided payments) minus effective cost incurred
  // Note: If order is cancelled and no production cost recorded, realized profit = retained non-refunded cash.
  const costIncurred =
    order.status === OrderStatus.CANCELLED
      ? d(order.actualProductionCostRials ?? 0)
      : effectiveActualCost.plus(commission);

  const realizedProfit = netPaid.minus(costIncurred);

  return {
    projectedProfitRials: projectedProfit.toFixed(),
    finalProfitRials: finalProfit,
    realizedProfitRials: realizedProfit.toFixed(),
  };
}
