import Decimal from 'decimal.js';
import { Material, MaterialPriceMethod, MaterialPurchase, UnitType } from '../../types/domain.ts';
import { d } from './money.ts';
import { convertUnitQuantity, toPrimaryUnit } from './units.ts';

export interface PurchaseUnitPriceResult {
  unitPriceInPurchaseUnitRials: Decimal;
  unitPriceInPrimaryUnitRials: Decimal;
  quantityInPrimaryUnit: Decimal;
}

export function calculatePurchaseUnitPrices(
  quantity: string | number | Decimal,
  purchaseUnit: UnitType,
  totalAmountRials: string | number | Decimal,
  material: Material
): PurchaseUnitPriceResult {
  const qty = d(quantity);
  const total = d(totalAmountRials);
  if (qty.lte(0)) {
    throw new Error('مقدار خرید باید بزرگ‌تر از صفر باشد.');
  }
  if (total.lt(0)) {
    throw new Error('مبلغ خرید نمی‌تواند منفی باشد.');
  }

  const unitPriceInPurchaseUnitRials = total.div(qty);
  const quantityInPrimaryUnit = toPrimaryUnit(qty, purchaseUnit, material);
  if (quantityInPrimaryUnit.lte(0)) {
    throw new Error('مقدار معادل در واحد اصلی باید بزرگ‌تر از صفر باشد.');
  }
  const unitPriceInPrimaryUnitRials = total.div(quantityInPrimaryUnit);

  return {
    unitPriceInPurchaseUnitRials,
    unitPriceInPrimaryUnitRials,
    quantityInPrimaryUnit,
  };
}

export function computeWeightedAveragePricePerPrimaryUnit(
  purchases: MaterialPurchase[],
  material: Material
): Decimal | null {
  if (purchases.length === 0) return null;
  let totalCost = new Decimal(0);
  let totalPrimaryQty = new Decimal(0);

  for (const p of purchases) {
    const qtyPrimary = toPrimaryUnit(p.quantity, p.unit, material);
    totalPrimaryQty = totalPrimaryQty.plus(qtyPrimary);
    totalCost = totalCost.plus(d(p.totalAmountRials));
  }

  if (totalPrimaryQty.lte(0)) return null;
  return totalCost.div(totalPrimaryQty);
}

export function computeLatestPricePerPrimaryUnit(
  purchases: MaterialPurchase[],
  material: Material
): Decimal | null {
  if (purchases.length === 0) return null;
  const sorted = [...purchases].sort((a, b) => {
    const dateDiff = b.purchaseDate.localeCompare(a.purchaseDate);
    if (dateDiff !== 0) return dateDiff;
    return b.createdAt.localeCompare(a.createdAt);
  });
  const latest = sorted[0];
  const qtyPrimary = toPrimaryUnit(latest.quantity, latest.unit, material);
  if (qtyPrimary.lte(0)) return null;
  return d(latest.totalAmountRials).div(qtyPrimary);
}

/**
 * Returns the exact unit price (in Rials) of 1 `targetUnit` of a material.
 * Example: 10 kg flour = 5,000,000 Rials -> primary (KG) = 500,000 Rials/kg.
 * Price per G = 500,000 / 1000 = 500 Rials/g.
 */
export function getMaterialUnitPriceRials(
  material: Material,
  purchases: MaterialPurchase[],
  method: MaterialPriceMethod,
  targetUnit: UnitType
): Decimal | null {
  const materialPurchases = purchases.filter((p) => p.materialId === material.id);
  const pricePerPrimary =
    method === MaterialPriceMethod.LATEST_PRICE
      ? computeLatestPricePerPrimaryUnit(materialPurchases, material)
      : computeWeightedAveragePricePerPrimaryUnit(materialPurchases, material);

  if (pricePerPrimary === null) return null;

  // How many primary units are in 1 targetUnit?
  const primaryPerOneTarget = convertUnitQuantity(1, targetUnit, material.primaryUnit, material);
  return pricePerPrimary.mul(primaryPerOneTarget);
}
