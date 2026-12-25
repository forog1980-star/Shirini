import Decimal from 'decimal.js';
import {
  CostingInput,
  Material,
  MaterialPriceMethod,
  MaterialPurchase,
  Order,
  OrderItemMaterialSnapshot,
  OrderSnapshot,
  OverheadMethod,
  Product,
  Recipe,
} from '../../types/domain.ts';
import { calculateProductionCost, createDefaultLaborActivities } from './costing.ts';
import { d } from './money.ts';
import { calculateRecipeCost } from './recipe.ts';

export interface BuildSnapshotParams {
  order: Order;
  products: Product[];
  recipes: Recipe[];
  materials: Material[];
  purchases: MaterialPurchase[];
  priceMethod: MaterialPriceMethod;
  overheadMethod: OverheadMethod;
  overheadValue: string;
  packagingCostRials?: string;
  laborActivities?: CostingInput['laborActivities'];
  wasteUnusableMaterialsRials?: string;
  wasteDamagedProductsRials?: string;
  wastePackagingRials?: string;
  productionHours?: string;
}

/**
 * Generates an immutable financial snapshot at the moment an order is confirmed.
 * Subsequent changes to material purchase prices or product recipes will never alter this snapshot.
 */
export function buildOrderSnapshot(params: BuildSnapshotParams): OrderSnapshot {
  const {
    order,
    products,
    recipes,
    materials,
    purchases,
    priceMethod,
    overheadMethod,
    overheadValue,
    packagingCostRials = '0',
    laborActivities = createDefaultLaborActivities(),
    wasteUnusableMaterialsRials = '0',
    wasteDamagedProductsRials = '0',
    wastePackagingRials = '0',
    productionHours = '2',
  } = params;

  const itemMaterials: OrderItemMaterialSnapshot[] = [];
  let totalMaterialsCost = new Decimal(0);
  let totalWeightGrams = new Decimal(0);
  let totalUnits = 0;
  let weightedLossSum = new Decimal(0);

  for (const item of order.items) {
    totalUnits += item.quantity;
    const product = products.find((p) => p.id === item.productId);
    const recipe =
      recipes.find((r) => r.id === item.recipeId) ||
      recipes.find((r) => r.id === product?.defaultRecipeId) ||
      recipes.find((r) => r.productId === item.productId && r.isActive);

    if (product) {
      const perUnitWeight = d(product.weightGrams).div(d(product.yieldCount || 1));
      totalWeightGrams = totalWeightGrams.plus(perUnitWeight.mul(item.quantity));
    }

    if (recipe) {
      const yieldCnt = recipe.yieldCount > 0 ? recipe.yieldCount : 1;
      const scaleFactor = d(item.quantity).div(yieldCnt);
      const calc = calculateRecipeCost(recipe, materials, purchases, priceMethod, scaleFactor);
      totalMaterialsCost = totalMaterialsCost.plus(d(calc.totalMaterialCostRials));
      weightedLossSum = weightedLossSum.plus(d(recipe.bakingWeightLossPercent).mul(item.quantity));

      for (const line of calc.lines) {
        itemMaterials.push({
          orderItemId: item.id,
          productId: item.productId,
          materialId: line.materialId,
          materialName: line.materialName,
          consumedQuantity: line.scaledQuantity,
          consumptionUnit: line.unit,
          unitPriceRials: line.unitPriceRials ?? '0',
          totalCostRials: line.lineCostRials,
          priceMissing: line.priceMissing,
        });
      }
    }
  }

  const avgLossPercent = totalUnits > 0 ? weightedLossSum.div(totalUnits).toFixed() : '0';

  const costBreakdown = calculateProductionCost({
    materialsCostRials: totalMaterialsCost.toFixed(),
    laborActivities,
    packagingCostRials,
    overheadMethod,
    overheadValue,
    productionHours,
    unitCount: totalUnits,
    totalWeightGrams: totalWeightGrams.toFixed(),
    wasteUnusableMaterialsRials,
    wasteDamagedProductsRials,
    wastePackagingRials,
    bakingWeightLossPercent: avgLossPercent,
  });

  const grossSales = order.items.reduce((acc, it) => acc.plus(d(it.lineTotalRials)), new Decimal(0));
  const discount = d(order.discountRials);
  const deliveryFee = d(order.deliveryFeeRials);
  const commission = d(order.commissionRials);

  // Selling expenses borne by workshop = commission + discount (delivery fee charged to customer is pass-through in totalAmount)
  const sellingCost = discount.plus(commission);
  const netRevenue = grossSales.minus(discount).minus(commission);
  const projectedProfit = netRevenue.minus(d(costBreakdown.totalProductionCostRials));
  const projectedMargin = netRevenue.gt(0) ? projectedProfit.div(netRevenue).mul(100) : new Decimal(0);

  return {
    capturedAt: new Date().toISOString(),
    priceMethodUsed: priceMethod,
    overheadMethodUsed: overheadMethod,
    itemMaterials,
    costBreakdown,
    sellingCostRials: sellingCost.toFixed(),
    grossSalesRials: grossSales.toFixed(),
    discountRials: discount.toFixed(),
    deliveryFeeRials: deliveryFee.toFixed(),
    commissionRials: commission.toFixed(),
    netRevenueRials: netRevenue.toFixed(),
    projectedProfitRials: projectedProfit.toFixed(),
    projectedMarginPercent: projectedMargin.toFixed(),
  };
}
