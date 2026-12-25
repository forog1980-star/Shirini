import Decimal from 'decimal.js';
import { Material, UnitType } from '../../types/domain.ts';
import { d } from './money.ts';

export const UNIT_LABELS_FA: Record<UnitType, string> = {
  [UnitType.KG]: 'کیلوگرم',
  [UnitType.G]: 'گرم',
  [UnitType.L]: 'لیتر',
  [UnitType.ML]: 'میلی‌لیتر',
  [UnitType.PCS]: 'عدد',
  [UnitType.PACK]: 'بسته',
  [UnitType.BOX]: 'جعبه',
  [UnitType.CUSTOM]: 'واحد سفارشی',
};

export function getUnitLabelFa(unit: UnitType, customLabel?: string): string {
  if (unit === UnitType.CUSTOM && customLabel && customLabel.trim()) {
    return customLabel.trim();
  }
  return UNIT_LABELS_FA[unit] ?? unit;
}

function isMassUnit(u: UnitType): boolean {
  return u === UnitType.KG || u === UnitType.G;
}

function isVolumeUnit(u: UnitType): boolean {
  return u === UnitType.L || u === UnitType.ML;
}

/**
 * Converts a quantity from one unit to another in the context of a specific material.
 * Mass (KG <-> G) and Volume (L <-> ML) conversions are exact 1000:1 ratios.
 * Purchase -> Primary -> Consumption conversions use the material's configured conversion factors.
 */
export function convertUnitQuantity(
  quantity: string | number | Decimal,
  fromUnit: UnitType,
  toUnit: UnitType,
  material?: Pick<
    Material,
    'primaryUnit' | 'purchaseUnit' | 'consumptionUnit' | 'purchaseToPrimaryFactor' | 'primaryToConsumptionFactor'
  >
): Decimal {
  const qty = d(quantity);
  if (fromUnit === toUnit) return qty;

  // Direct metric conversions
  if (fromUnit === UnitType.KG && toUnit === UnitType.G) return qty.mul(1000);
  if (fromUnit === UnitType.G && toUnit === UnitType.KG) return qty.div(1000);
  if (fromUnit === UnitType.L && toUnit === UnitType.ML) return qty.mul(1000);
  if (fromUnit === UnitType.ML && toUnit === UnitType.L) return qty.div(1000);

  if (!material) {
    throw new Error(`تبدیل واحد از ${getUnitLabelFa(fromUnit)} به ${getUnitLabelFa(toUnit)} بدون تعریف ماده اولیه ممکن نیست.`);
  }

  // Convert fromUnit -> primaryUnit -> toUnit
  const qtyInPrimary = toPrimaryUnit(qty, fromUnit, material);
  return fromPrimaryUnit(qtyInPrimary, toUnit, material);
}

export function toPrimaryUnit(
  quantity: string | number | Decimal,
  unit: UnitType,
  material: Pick<
    Material,
    'primaryUnit' | 'purchaseUnit' | 'consumptionUnit' | 'purchaseToPrimaryFactor' | 'primaryToConsumptionFactor'
  >
): Decimal {
  const qty = d(quantity);
  const pUnit = material.primaryUnit;
  if (unit === pUnit) return qty;

  if (isMassUnit(unit) && isMassUnit(pUnit)) {
    return unit === UnitType.KG && pUnit === UnitType.G ? qty.mul(1000) : qty.div(1000);
  }
  if (isVolumeUnit(unit) && isVolumeUnit(pUnit)) {
    return unit === UnitType.L && pUnit === UnitType.ML ? qty.mul(1000) : qty.div(1000);
  }

  if (unit === material.purchaseUnit) {
    const factor = d(material.purchaseToPrimaryFactor);
    if (factor.lte(0)) throw new Error('ضریب تبدیل واحد خرید به واحد اصلی باید بزرگ‌تر از صفر باشد.');
    return qty.mul(factor);
  }

  if (unit === material.consumptionUnit) {
    const factor = d(material.primaryToConsumptionFactor);
    if (factor.lte(0)) throw new Error('ضریب تبدیل واحد اصلی به واحد مصرف باید بزرگ‌تر از صفر باشد.');
    return qty.div(factor);
  }

  throw new Error(`واحد ${getUnitLabelFa(unit)} با واحد اصلی این ماده سازگار نیست.`);
}

export function fromPrimaryUnit(
  quantityInPrimary: string | number | Decimal,
  targetUnit: UnitType,
  material: Pick<
    Material,
    'primaryUnit' | 'purchaseUnit' | 'consumptionUnit' | 'purchaseToPrimaryFactor' | 'primaryToConsumptionFactor'
  >
): Decimal {
  const qty = d(quantityInPrimary);
  const pUnit = material.primaryUnit;
  if (targetUnit === pUnit) return qty;

  if (isMassUnit(pUnit) && isMassUnit(targetUnit)) {
    return pUnit === UnitType.KG && targetUnit === UnitType.G ? qty.mul(1000) : qty.div(1000);
  }
  if (isVolumeUnit(pUnit) && isVolumeUnit(targetUnit)) {
    return pUnit === UnitType.L && targetUnit === UnitType.ML ? qty.mul(1000) : qty.div(1000);
  }

  if (targetUnit === material.purchaseUnit) {
    const factor = d(material.purchaseToPrimaryFactor);
    if (factor.lte(0)) throw new Error('ضریب تبدیل واحد خرید به واحد اصلی باید بزرگ‌تر از صفر باشد.');
    return qty.div(factor);
  }

  if (targetUnit === material.consumptionUnit) {
    const factor = d(material.primaryToConsumptionFactor);
    if (factor.lte(0)) throw new Error('ضریب تبدیل واحد اصلی به واحد مصرف باید بزرگ‌تر از صفر باشد.');
    return qty.mul(factor);
  }

  throw new Error(`تبدیل به واحد ${getUnitLabelFa(targetUnit)} برای این ماده تعریف نشده است.`);
}

export function getCompatibleUnitsForMaterial(
  material: Pick<Material, 'primaryUnit' | 'purchaseUnit' | 'consumptionUnit'>
): UnitType[] {
  const set = new Set<UnitType>([material.primaryUnit, material.purchaseUnit, material.consumptionUnit]);
  if (isMassUnit(material.primaryUnit) || isMassUnit(material.purchaseUnit) || isMassUnit(material.consumptionUnit)) {
    set.add(UnitType.KG);
    set.add(UnitType.G);
  }
  if (
    isVolumeUnit(material.primaryUnit) ||
    isVolumeUnit(material.purchaseUnit) ||
    isVolumeUnit(material.consumptionUnit)
  ) {
    set.add(UnitType.L);
    set.add(UnitType.ML);
  }
  return Array.from(set);
}
