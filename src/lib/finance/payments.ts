import Decimal from 'decimal.js';
import { Payment, PaymentType } from '../../types/domain.ts';
import { d } from './money.ts';

export const PAYMENT_TYPE_LABELS_FA: Record<PaymentType, string> = {
  [PaymentType.DEPOSIT]: 'بیعانه',
  [PaymentType.PAYMENT]: 'پرداخت',
  [PaymentType.OVERPAYMENT]: 'اضافه‌پرداخت',
  [PaymentType.REFUND]: 'برگشت وجه',
  [PaymentType.VOID]: 'ابطال',
};

export interface PaymentSummary {
  grossCollectedRials: string;
  refundedRials: string;
  netCollectedRials: string;
  voidedTotalRials: string;
  remainingBalanceRials: string;
  overpaymentRials: string;
  validPaymentCount: number;
}

/**
 * Computes order payment totals strictly excluding voided transactions (`isVoided` or `PaymentType.VOID`)
 * and subtracting refunds (`PaymentType.REFUND`).
 */
export function summarizeOrderPayments(
  orderTotalRials: string | number | Decimal,
  payments: Payment[]
): PaymentSummary {
  const orderTotal = d(orderTotalRials);
  let grossCollected = new Decimal(0);
  let refunded = new Decimal(0);
  let voidedTotal = new Decimal(0);
  let validCount = 0;

  for (const p of payments) {
    const amount = d(p.amountRials);
    if (p.isVoided || p.type === PaymentType.VOID) {
      voidedTotal = voidedTotal.plus(amount);
      continue;
    }

    if (p.type === PaymentType.REFUND) {
      refunded = refunded.plus(amount);
      validCount += 1;
      continue;
    }

    if (p.type === PaymentType.DEPOSIT || p.type === PaymentType.PAYMENT || p.type === PaymentType.OVERPAYMENT) {
      grossCollected = grossCollected.plus(amount);
      validCount += 1;
    }
  }

  const netCollected = grossCollected.minus(refunded);
  const diff = orderTotal.minus(netCollected);
  const remainingBalance = diff.gt(0) ? diff : new Decimal(0);
  const overpayment = diff.lt(0) ? diff.abs() : new Decimal(0);

  return {
    grossCollectedRials: grossCollected.toFixed(),
    refundedRials: refunded.toFixed(),
    netCollectedRials: netCollected.toFixed(),
    voidedTotalRials: voidedTotal.toFixed(),
    remainingBalanceRials: remainingBalance.toFixed(),
    overpaymentRials: overpayment.toFixed(),
    validPaymentCount: validCount,
  };
}
