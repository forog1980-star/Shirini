import { parseJalaliInputToIso } from '../dates/jalali.ts';
import { sanitizeNumericInput } from '../numbers/persian.ts';

export function validateRequired(value: string, fieldName: string): string | null {
  if (!value || !value.trim()) {
    return `وارد کردن ${fieldName} الزامی است.`;
  }
  return null;
}

export function validatePositiveNumber(value: string, fieldName: string, allowZero = false): string | null {
  const clean = sanitizeNumericInput(value);
  const num = Number(clean);
  if (!clean || Number.isNaN(num)) {
    return `${fieldName} باید یک عدد معتبر باشد.`;
  }
  if (allowZero ? num < 0 : num <= 0) {
    return allowZero
      ? `${fieldName} نمی‌تواند منفی باشد.`
      : `${fieldName} باید بزرگ‌تر از صفر باشد.`;
  }
  return null;
}

export function validateIranPhone(phone: string): string | null {
  const clean = sanitizeNumericInput(phone);
  if (!clean) return 'شماره تماس الزامی است.';
  if (clean.length < 8 || clean.length > 13) {
    return 'شماره تماس باید بین ۸ تا ۱۳ رقم باشد.';
  }
  return null;
}

export function validateJalaliDateStr(jalali: string, fieldName: string): string | null {
  const iso = parseJalaliInputToIso(jalali);
  if (!iso) {
    return `${fieldName} باید به فرمت معتبر شمسی (مثلاً ۱۴۰۵/۱۰/۰۴) وارد شود.`;
  }
  return null;
}
