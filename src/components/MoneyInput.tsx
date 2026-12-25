import React, { useEffect, useState } from 'react';
import { useWorkshop } from '../app/WorkshopContext.tsx';
import { displayValueToRials, getCurrencyLabelFa, rialsToDisplayDecimal } from '../lib/finance/index.ts';
import { sanitizeNumericInput, toPersianDigits } from '../lib/numbers/persian.ts';

interface MoneyInputProps {
  label: string;
  valueRials: string;
  onChangeRials: (rials: string) => void;
  placeholder?: string;
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
}

export const MoneyInput: React.FC<MoneyInputProps> = ({
  label,
  valueRials,
  onChangeRials,
  placeholder = '۰',
  error,
  required,
  disabled,
}) => {
  const { settings } = useWorkshop();
  const currency = settings.currencyDisplay;
  const [text, setText] = useState('');

  useEffect(() => {
    if (!valueRials || valueRials === '0') {
      setText(valueRials === '0' ? '0' : '');
      return;
    }
    const disp = rialsToDisplayDecimal(valueRials, currency);
    setText(disp.toDecimalPlaces(2).toString());
  }, [valueRials, currency]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const clean = sanitizeNumericInput(e.target.value);
    setText(clean);
    if (clean === '' || clean === '-' || clean === '.') {
      onChangeRials('0');
      return;
    }
    const rials = displayValueToRials(clean, currency);
    onChangeRials(rials.toFixed());
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-medium text-[#5C4334]">
        {label}
        {required && <span className="text-red-700 mr-1">*</span>}
      </label>
      <div className="relative flex items-center">
        <input
          type="text"
          inputMode="decimal"
          dir="ltr"
          disabled={disabled}
          value={toPersianDigits(text)}
          onChange={handleChange}
          placeholder={placeholder}
          className={`w-full rounded-xs border bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums text-[#2A1810] outline-none transition-colors ${
            error ? 'border-red-600 focus:border-red-700' : 'border-[#E5D9C8] focus:border-[#B86B2B]'
          } disabled:bg-[#F3ECE1] disabled:text-[#7C6556]`}
        />
        <span className="absolute right-3 text-xs text-[#7C6556] pointer-events-none select-none">
          {getCurrencyLabelFa(currency)}
        </span>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
};
