import Decimal from 'decimal.js';
import { CostingInput, CostingResult, LaborActivityInput, OverheadMethod } from '../../types/domain.ts';
import { d } from './money.ts';

export const LABOR_ACTIVITY_LABELS_FA: Record<LaborActivityInput['activity'], string> = {
  PREP: 'آماده‌سازی',
  MIXING: 'ترکیب مواد',
  BAKING: 'پخت',
  DECORATING: 'تزئین',
  PACKAGING: 'بسته‌بندی',
};

export const OVERHEAD_METHOD_LABELS_FA: Record<OverheadMethod, string> = {
  FIXED_PER_ORDER: 'مبلغ ثابت برای هر سفارش',
  PER_PRODUCTION_HOUR: 'بر اساس ساعت تولید',
  PER_UNIT_COUNT: 'بر اساس تعداد محصول',
  PERCENT_OF_DIRECT_COST: 'درصدی از هزینه مستقیم',
};

export function createDefaultLaborActivities(): LaborActivityInput[] {
  return [
    { activity: 'PREP', mode: 'HOURLY', hours: '0.5', hourlyRateRials: '1500000', fixedAmountRials: '0' },
    { activity: 'MIXING', mode: 'HOURLY', hours: '0.5', hourlyRateRials: '1500000', fixedAmountRials: '0' },
    { activity: 'BAKING', mode: 'HOURLY', hours: '0.75', hourlyRateRials: '1500000', fixedAmountRials: '0' },
    { activity: 'DECORATING', mode: 'HOURLY', hours: '0.5', hourlyRateRials: '1800000', fixedAmountRials: '0' },
    { activity: 'PACKAGING', mode: 'FIXED', hours: '0', hourlyRateRials: '0', fixedAmountRials: '250000' },
  ];
}

export function calculateLaborCost(activities: LaborActivityInput[]): Decimal {
  let total = new Decimal(0);
  for (const act of activities) {
    if (act.mode === 'HOURLY') {
      total = total.plus(d(act.hours).mul(d(act.hourlyRateRials)));
    } else {
      total = total.plus(d(act.fixedAmountRials));
    }
  }
  return total;
}

export function calculateOverheadCost(
  method: OverheadMethod,
  overheadValue: string | number | Decimal,
  directCostTotal: Decimal,
  productionHours: string | number | Decimal,
  unitCount: number
): Decimal {
  const val = d(overheadValue);
  switch (method) {
    case OverheadMethod.FIXED_PER_ORDER:
      return val;
    case OverheadMethod.PER_PRODUCTION_HOUR:
      return val.mul(d(productionHours));
    case OverheadMethod.PER_UNIT_COUNT:
      return val.mul(d(unitCount));
    case OverheadMethod.PERCENT_OF_DIRECT_COST:
      return directCostTotal.mul(val).div(100);
    default:
      return new Decimal(0);
  }
}

/**
 * Computes full production cost breakdown without double-counting.
 * Note: `bakingWeightLossPercent` reduces effective output weight (affecting cost per kg)
 * and is NEVER added again as an independent monetary waste charge.
 */
export function calculateProductionCost(input: CostingInput): CostingResult {
  const materialsCost = d(input.materialsCostRials);
  const directLaborCost = calculateLaborCost(input.laborActivities);
  const packagingCost = d(input.packagingCostRials);

  const directCostTotal = materialsCost.plus(directLaborCost).plus(packagingCost);

  const overheadCost = calculateOverheadCost(
    input.overheadMethod,
    input.overheadValue,
    directCostTotal,
    input.productionHours,
    input.unitCount
  );

  // Independent waste: unusable ingredients + damaged product + packaging waste
  // Baking weight loss is physical shrinkage ONLY and excluded from monetary waste sum.
  const independentWasteCost = d(input.wasteUnusableMaterialsRials)
    .plus(d(input.wasteDamagedProductsRials))
    .plus(d(input.wastePackagingRials));

  const totalProductionCost = directCostTotal.plus(overheadCost).plus(independentWasteCost);

  const rawWeight = d(input.totalWeightGrams);
  const shrinkageFactor = new Decimal(1).minus(d(input.bakingWeightLossPercent).div(100));
  const clampedFactor = shrinkageFactor.gt(0) ? shrinkageFactor : new Decimal(0);
  const effectiveWeightGrams = rawWeight.mul(clampedFactor);

  const units = d(input.unitCount);
  const costPerUnit = units.gt(0) ? totalProductionCost.div(units) : new Decimal(0);
  const costPerKg = effectiveWeightGrams.gt(0)
    ? totalProductionCost.div(effectiveWeightGrams.div(1000))
    : new Decimal(0);

  return {
    materialsCostRials: materialsCost.toFixed(),
    directLaborCostRials: directLaborCost.toFixed(),
    packagingCostRials: packagingCost.toFixed(),
    directCostTotalRials: directCostTotal.toFixed(),
    overheadCostRials: overheadCost.toFixed(),
    independentWasteCostRials: independentWasteCost.toFixed(),
    totalProductionCostRials: totalProductionCost.toFixed(),
    effectiveOutputWeightGrams: effectiveWeightGrams.toFixed(),
    costPerUnitRials: costPerUnit.toFixed(),
    costPerKgRials: costPerKg.toFixed(),
  };
}
