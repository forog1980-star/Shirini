import Decimal from 'decimal.js';
import { Material, MaterialPriceMethod, MaterialPurchase, Recipe, UnitType } from '../../types/domain.ts';
import { d } from './money.ts';
import { getMaterialUnitPriceRials } from './purchasing.ts';

export interface RecipeLineCost {
  itemId: string;
  materialId: string;
  materialName: string;
  baseQuantity: string;
  scaledQuantity: string;
  unit: UnitType;
  unitPriceRials: string | null;
  lineCostRials: string;
  priceMissing: boolean;
}

export interface RecipeCostCalculation {
  lines: RecipeLineCost[];
  totalMaterialCostRials: string;
  costPerYieldUnitRials: string;
  hasMissingPrices: boolean;
  missingMaterialNames: string[];
}

export function calculateRecipeCost(
  recipe: Recipe,
  materials: Material[],
  purchases: MaterialPurchase[],
  priceMethod: MaterialPriceMethod,
  scaleFactor: string | number | Decimal = '1'
): RecipeCostCalculation {
  const scale = d(scaleFactor);
  const lines: RecipeLineCost[] = [];
  let totalMaterialCost = new Decimal(0);
  const missingNames: string[] = [];

  for (const item of recipe.items) {
    const material = materials.find((m) => m.id === item.materialId);
    const scaledQty = d(item.quantity).mul(scale);

    if (!material) {
      missingNames.push('ماده نامشخص');
      lines.push({
        itemId: item.id,
        materialId: item.materialId,
        materialName: 'ماده یافت نشد',
        baseQuantity: item.quantity,
        scaledQuantity: scaledQty.toFixed(),
        unit: item.unit,
        unitPriceRials: null,
        lineCostRials: '0',
        priceMissing: true,
      });
      continue;
    }

    const unitPrice = getMaterialUnitPriceRials(material, purchases, priceMethod, item.unit);
    if (unitPrice === null) {
      missingNames.push(material.name);
      lines.push({
        itemId: item.id,
        materialId: item.materialId,
        materialName: material.name,
        baseQuantity: item.quantity,
        scaledQuantity: scaledQty.toFixed(),
        unit: item.unit,
        unitPriceRials: null,
        lineCostRials: '0',
        priceMissing: true,
      });
      continue;
    }

    const lineCost = scaledQty.mul(unitPrice);
    totalMaterialCost = totalMaterialCost.plus(lineCost);

    lines.push({
      itemId: item.id,
      materialId: item.materialId,
      materialName: material.name,
      baseQuantity: item.quantity,
      scaledQuantity: scaledQty.toFixed(),
      unit: item.unit,
      unitPriceRials: unitPrice.toFixed(),
      lineCostRials: lineCost.toFixed(),
      priceMissing: false,
    });
  }

  const scaledYield = d(recipe.yieldCount || 1).mul(scale);
  const costPerYield = scaledYield.gt(0) ? totalMaterialCost.div(scaledYield) : new Decimal(0);

  return {
    lines,
    totalMaterialCostRials: totalMaterialCost.toFixed(),
    costPerYieldUnitRials: costPerYield.toFixed(),
    hasMissingPrices: missingNames.length > 0,
    missingMaterialNames: Array.from(new Set(missingNames)),
  };
}
