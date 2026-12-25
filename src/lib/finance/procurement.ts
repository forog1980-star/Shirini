import Decimal from 'decimal.js';
import {
  Material,
  MaterialPriceMethod,
  MaterialPurchase,
  Order,
  OrderStatus,
  Product,
  Recipe,
} from '../../types/domain.ts';
import { d } from './money.ts';
import { getMaterialUnitPriceRials } from './purchasing.ts';
import { convertUnitQuantity } from './units.ts';

export type PurchaseSuggestionPriority = 'URGENT' | 'BUFFER' | 'SUFFICIENT';

export interface OrderMaterialDemandRef {
  orderId: string;
  orderNumber: string;
  deliveryDate: string;
  quantityPrimary: string;
  quantityConsumption: string;
}

export interface PurchaseSuggestionItem {
  material: Material;
  requiredForQueuePrimary: string;
  requiredForQueueConsumption: string;
  currentStockPrimary: string;
  minimumStockPrimary: string;
  shortfallForQueuePrimary: string;
  recommendedBuyPrimary: string;
  recommendedBuyPurchaseUnit: string;
  unitPricePrimaryRials: string | null;
  estimatedCostRials: string | null;
  priority: PurchaseSuggestionPriority;
  orderCount: number;
  orderRefs: OrderMaterialDemandRef[];
}

export interface PurchaseEstimationResult {
  queueOrdersCount: number;
  suggestions: PurchaseSuggestionItem[];
  urgentCount: number;
  bufferCount: number;
  itemsNeedingPurchaseCount: number;
  totalEstimatedCostRials: string;
}

export const DEFAULT_PRODUCTION_QUEUE_STATUSES: OrderStatus[] = [
  OrderStatus.CONFIRMED,
  OrderStatus.PENDING_PRODUCTION,
  OrderStatus.IN_PRODUCTION,
];

export const EXTENDED_PRODUCTION_QUEUE_STATUSES: OrderStatus[] = [
  OrderStatus.DRAFT,
  OrderStatus.REGISTERED,
  OrderStatus.CONFIRMED,
  OrderStatus.PENDING_PRODUCTION,
  OrderStatus.IN_PRODUCTION,
];

export interface EstimatePurchaseSuggestionsParams {
  orders: Order[];
  products: Product[];
  recipes: Recipe[];
  materials: Material[];
  purchases: MaterialPurchase[];
  priceMethod: MaterialPriceMethod;
  includedStatuses?: OrderStatus[];
  includeMinimumStockBuffer?: boolean;
}

/**
 * Estimates raw material requirements from orders currently in the production queue,
 * compares against active stock (and optionally minimum stock safety buffer),
 * and produces exact purchase recommendations in each material's purchase unit.
 */
export function estimatePurchaseSuggestions(
  params: EstimatePurchaseSuggestionsParams
): PurchaseEstimationResult {
  const {
    orders,
    products,
    recipes,
    materials,
    purchases,
    priceMethod,
    includedStatuses = DEFAULT_PRODUCTION_QUEUE_STATUSES,
    includeMinimumStockBuffer = true,
  } = params;

  const statusSet = new Set<OrderStatus>(includedStatuses);
  const queueOrders = orders.filter((o) => statusSet.has(o.status));

  interface AccDemand {
    primary: Decimal;
    consumption: Decimal;
    orderMap: Map<string, { orderNumber: string; deliveryDate: string; primary: Decimal; consumption: Decimal }>;
  }

  const demandByMaterial = new Map<string, AccDemand>();

  const ensureEntry = (materialId: string): AccDemand => {
    let entry = demandByMaterial.get(materialId);
    if (!entry) {
      entry = {
        primary: new Decimal(0),
        consumption: new Decimal(0),
        orderMap: new Map(),
      };
      demandByMaterial.set(materialId, entry);
    }
    return entry;
  };

  for (const order of queueOrders) {
    if (order.snapshot?.itemMaterials && order.snapshot.itemMaterials.length > 0) {
      for (const im of order.snapshot.itemMaterials) {
        const mat = materials.find((m) => m.id === im.materialId);
        if (!mat || !mat.active) continue;

        let qtyPrimary = d(im.consumedQuantity);
        let qtyConsumption = d(im.consumedQuantity);
        try {
          qtyPrimary = convertUnitQuantity(im.consumedQuantity, im.consumptionUnit, mat.primaryUnit, mat);
          qtyConsumption = convertUnitQuantity(im.consumedQuantity, im.consumptionUnit, mat.consumptionUnit, mat);
        } catch {
          // Keep raw quantity fallback if custom unit mapping is unavailable
        }

        const acc = ensureEntry(mat.id);
        acc.primary = acc.primary.plus(qtyPrimary);
        acc.consumption = acc.consumption.plus(qtyConsumption);

        const prevOrder = acc.orderMap.get(order.id) ?? {
          orderNumber: order.orderNumber,
          deliveryDate: order.deliveryDate,
          primary: new Decimal(0),
          consumption: new Decimal(0),
        };
        prevOrder.primary = prevOrder.primary.plus(qtyPrimary);
        prevOrder.consumption = prevOrder.consumption.plus(qtyConsumption);
        acc.orderMap.set(order.id, prevOrder);
      }
      continue;
    }

    // Fallback to product recipe if order is in draft/registered state without snapshot
    for (const item of order.items) {
      const prod = products.find((p) => p.id === item.productId);
      const rec =
        recipes.find((r) => r.id === item.recipeId) ??
        recipes.find((r) => r.id === prod?.defaultRecipeId) ??
        recipes.find((r) => r.productId === item.productId && r.isActive);
      if (!rec) continue;

      const yieldCount = rec.yieldCount > 0 ? rec.yieldCount : 1;
      for (const rItem of rec.items) {
        const mat = materials.find((m) => m.id === rItem.materialId);
        if (!mat || !mat.active) continue;

        const rawQty = d(rItem.quantity).mul(item.quantity).div(yieldCount);
        let qtyPrimary = rawQty;
        let qtyConsumption = rawQty;
        try {
          qtyPrimary = convertUnitQuantity(rawQty, rItem.unit, mat.primaryUnit, mat);
          qtyConsumption = convertUnitQuantity(rawQty, rItem.unit, mat.consumptionUnit, mat);
        } catch {
          // Fallback to raw quantity
        }

        const acc = ensureEntry(mat.id);
        acc.primary = acc.primary.plus(qtyPrimary);
        acc.consumption = acc.consumption.plus(qtyConsumption);

        const prevOrder = acc.orderMap.get(order.id) ?? {
          orderNumber: order.orderNumber,
          deliveryDate: order.deliveryDate,
          primary: new Decimal(0),
          consumption: new Decimal(0),
        };
        prevOrder.primary = prevOrder.primary.plus(qtyPrimary);
        prevOrder.consumption = prevOrder.consumption.plus(qtyConsumption);
        acc.orderMap.set(order.id, prevOrder);
      }
    }
  }

  const suggestions: PurchaseSuggestionItem[] = [];
  let urgentCount = 0;
  let bufferCount = 0;
  let totalEstimatedCost = new Decimal(0);

  for (const mat of materials) {
    if (!mat.active) continue;
    const demand = demandByMaterial.get(mat.id);
    const currentStock = d(mat.currentStock);
    const minStock = d(mat.minimumStock);
    const requiredPrimary = demand ? demand.primary : new Decimal(0);
    const requiredConsumption = demand ? demand.consumption : new Decimal(0);

    // Include materials demanded by the queue OR already below minimum when buffer is enabled
    const belowMinimumOnly = includeMinimumStockBuffer && currentStock.lte(minStock);
    if (requiredPrimary.lte(0) && !belowMinimumOnly) continue;

    const shortfallForQueue = Decimal.max(0, requiredPrimary.minus(currentStock));
    const recommendedPrimary = includeMinimumStockBuffer
      ? Decimal.max(0, requiredPrimary.plus(minStock).minus(currentStock))
      : shortfallForQueue;

    let recommendedPurchaseUnit = recommendedPrimary;
    try {
      recommendedPurchaseUnit = convertUnitQuantity(recommendedPrimary, mat.primaryUnit, mat.purchaseUnit, mat);
    } catch {
      // keep primary unit fallback
    }

    const unitPricePrimary = getMaterialUnitPriceRials(mat, purchases, priceMethod, mat.primaryUnit);
    const estimatedCost =
      unitPricePrimary && recommendedPrimary.gt(0) ? unitPricePrimary.mul(recommendedPrimary) : null;

    if (estimatedCost) {
      totalEstimatedCost = totalEstimatedCost.plus(estimatedCost);
    }

    let priority: PurchaseSuggestionPriority = 'SUFFICIENT';
    if (shortfallForQueue.gt(0)) {
      priority = 'URGENT';
      urgentCount += 1;
    } else if (recommendedPrimary.gt(0)) {
      priority = 'BUFFER';
      bufferCount += 1;
    }

    const orderRefs: OrderMaterialDemandRef[] = demand
      ? Array.from(demand.orderMap.entries())
          .map(([orderId, ref]) => ({
            orderId,
            orderNumber: ref.orderNumber,
            deliveryDate: ref.deliveryDate,
            quantityPrimary: ref.primary.toFixed(),
            quantityConsumption: ref.consumption.toFixed(),
          }))
          .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate))
      : [];

    suggestions.push({
      material: mat,
      requiredForQueuePrimary: requiredPrimary.toFixed(),
      requiredForQueueConsumption: requiredConsumption.toFixed(),
      currentStockPrimary: currentStock.toFixed(),
      minimumStockPrimary: minStock.toFixed(),
      shortfallForQueuePrimary: shortfallForQueue.toFixed(),
      recommendedBuyPrimary: recommendedPrimary.toFixed(),
      recommendedBuyPurchaseUnit: recommendedPurchaseUnit.toFixed(),
      unitPricePrimaryRials: unitPricePrimary ? unitPricePrimary.toFixed() : null,
      estimatedCostRials: estimatedCost ? estimatedCost.toFixed() : null,
      priority,
      orderCount: orderRefs.length,
      orderRefs,
    });
  }

  const priorityRank: Record<PurchaseSuggestionPriority, number> = {
    URGENT: 0,
    BUFFER: 1,
    SUFFICIENT: 2,
  };

  suggestions.sort((a, b) => {
    const rankDiff = priorityRank[a.priority] - priorityRank[b.priority];
    if (rankDiff !== 0) return rankDiff;
    return d(b.recommendedBuyPrimary).comparedTo(d(a.recommendedBuyPrimary));
  });

  return {
    queueOrdersCount: queueOrders.length,
    suggestions,
    urgentCount,
    bufferCount,
    itemsNeedingPurchaseCount: urgentCount + bufferCount,
    totalEstimatedCostRials: totalEstimatedCost.toFixed(),
  };
}
