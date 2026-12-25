const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toPersianDigits(value: string | number): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

export function toEnglishDigits(value: string): string {
  let result = value;
  for (let i = 0; i < 10; i++) {
    result = result.replaceAll(PERSIAN_DIGITS[i], String(i));
    result = result.replaceAll(ARABIC_DIGITS[i], String(i));
  }
  return result;
}

export function formatNumberFa(value: string | number, maxDecimals = 2): string {
  const raw = String(value).trim();
  if (!raw || Number.isNaN(Number(raw))) {
    return toPersianDigits(raw || '۰');
  }
  const [intPart, decPart] = raw.split('.');
  const isNegative = intPart.startsWith('-');
  const absInt = isNegative ? intPart.slice(1) : intPart;
  const withCommas = absInt.replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
  let formatted = (isNegative ? '−' : '') + withCommas;

  if (decPart !== undefined && maxDecimals > 0) {
    const trimmedDec = decPart.slice(0, maxDecimals).replace(/0+$/, '');
    if (trimmedDec.length > 0) {
      formatted += '٫' + trimmedDec;
    }
  }
  return toPersianDigits(formatted);
}

export function sanitizeNumericInput(raw: string): string {
  const eng = toEnglishDigits(raw).replaceAll('٬', '').replaceAll(',', '').replaceAll('٫', '.');
  const cleaned = eng.replace(/[^0-9.-]/g, '');
  return cleaned;
}
