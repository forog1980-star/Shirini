import Decimal from 'decimal.js';
import { CurrencyDisplay, PriceRoundingStep } from '../../types/domain.ts';
import { formatNumberFa, toPersianDigits } from '../numbers/persian.ts';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export function d(value: string | number | Decimal | undefined | null): Decimal {
  if (value === undefined || value === null || value === '') {
    return new Decimal(0);
  }
  try {
    return new Decimal(value);
  } catch {
    return new Decimal(0);
  }
}

export function rialsToDisplayDecimal(rials: string | number | Decimal, currency: CurrencyDisplay): Decimal {
  const r = d(rials);
  return currency === CurrencyDisplay.TOMAN ? r.div(10) : r;
}

export function displayValueToRials(value: string | number | Decimal, currency: CurrencyDisplay): Decimal {
  const v = d(value);
  return currency === CurrencyDisplay.TOMAN ? v.mul(10) : v;
}

export function roundPriceRials(rials: string | number | Decimal, step: PriceRoundingStep): Decimal {
  const value = d(rials);
  if (step === PriceRoundingStep.NONE) {
    return value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  }
  const stepNum = d(step);
  if (stepNum.lte(0)) return value;
  return value.div(stepNum).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).mul(stepNum);
}

export function getCurrencyLabelFa(currency: CurrencyDisplay): string {
  return currency === CurrencyDisplay.TOMAN ? 'تومان' : 'ریال';
}

export function formatMoney(
  rials: string | number | Decimal,
  currency: CurrencyDisplay = CurrencyDisplay.TOMAN,
  options?: { withUnit?: boolean; maxDecimals?: number }
): string {
  const withUnit = options?.withUnit ?? true;
  const maxDecimals = options?.maxDecimals ?? (currency === CurrencyDisplay.TOMAN ? 1 : 0);
  const converted = rialsToDisplayDecimal(rials, currency);
  const formatted = formatNumberFa(converted.toFixed(maxDecimals), maxDecimals);
  return withUnit ? `${formatted} ${getCurrencyLabelFa(currency)}` : formatted;
}

export function formatPercentFa(percent: string | number | Decimal, decimals = 1): string {
  const val = d(percent).toFixed(decimals);
  return `${formatNumberFa(val, decimals)}٪`;
}

export function toMoneyString(value: Decimal): string {
  return value.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed();
}

export function formatQuantityFa(qty: string | number | Decimal, decimals = 2): string {
  const str = d(qty).toFixed(decimals);
  return toPersianDigits(formatNumberFa(str, decimals));
}
