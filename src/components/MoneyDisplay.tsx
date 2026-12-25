import React from 'react';
import { formatMoney } from '../lib/finance/index.ts';
import { useWorkshop } from '../app/WorkshopContext.tsx';

interface MoneyDisplayProps {
  rials: string | number;
  withUnit?: boolean;
  maxDecimals?: number;
  className?: string;
}

export const MoneyDisplay: React.FC<MoneyDisplayProps> = ({
  rials,
  withUnit = true,
  maxDecimals,
  className = '',
}) => {
  const { settings } = useWorkshop();
  return (
    <span className={`tabular-nums ${className}`}>
      {formatMoney(rials, settings.currencyDisplay, { withUnit, maxDecimals })}
    </span>
  );
};
