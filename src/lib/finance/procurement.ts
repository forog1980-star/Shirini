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
  remainingAfterQueuePrimary: string;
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
  missingPriceCount: number;
  missingRecipeItemsCount: number;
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
  let missingRecipeItemsCount = 0;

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
      if (!rec) {
        missingRecipeItemsCount += 1;
        continue;
      }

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
  let missingPriceCount = 0;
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

    const remainingAfterQueue = currentStock.minus(requiredPrimary);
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
      if (!unitPricePrimary) missingPriceCount += 1;
    } else if (recommendedPrimary.gt(0)) {
      priority = 'BUFFER';
      bufferCount += 1;
      if (!unitPricePrimary) missingPriceCount += 1;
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
      remainingAfterQueuePrimary: remainingAfterQueue.toFixed(),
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
    missingPriceCount,
    missingRecipeItemsCount,
    totalEstimatedCostRials: totalEstimatedCost.toFixed(),
  };
}

export type DashboardLowStockSeverity = 'out' | 'queue_shortage' | 'critical' | 'low';

export interface DashboardCommittedOrderBreakdown {
  orderId: string;
  orderNumber: string;
  deliveryDate: string;
  qtyConsumption: string;
  qtyPrimary: string;
}

export interface DashboardRecipeUsage {
  productName: string;
  perBatchQty: string;
  perUnitQty: string;
  unitLabel: string;
}

export interface DashboardLowStockItem {
  material: Material;
  currentPrimary: string;
  currentConsumption: string;
  minimumPrimary: string;
  deficitToMinPrimary: string;
  committedPrimary: string;
  committedConsumption: string;
  committedOrderBreakdowns: DashboardCommittedOrderBreakdown[];
  totalConsumedPrimary: string;
  totalConsumedConsumption: string;
  afterQueuePrimary: string;
  totalNeedWithOrdersPrimary: string;
  recommendedBuyPurchaseUnit: string;
  recipeUsages: DashboardRecipeUsage[];
  ratio: number;
  isBelowMinimum: boolean;
  isQueueShortage: boolean;
  isPostQueueBelowMin: boolean;
  severity: DashboardLowStockSeverity;
  unitPricePrimary: string | null;
  estimatedRestockRials: string | null;
  lastPurchaseDate: string | null;
  lastSupplier: string | null;
}

export interface AnalyzeDashboardLowStockParams {
  orders: Order[];
  products: Product[];
  recipes: Recipe[];
  materials: Material[];
  purchases: MaterialPurchase[];
  priceMethod: MaterialPriceMethod;
  getUnitLabelFa: (unit: Material['consumptionUnit'], customLabel?: string) => string;
}

const OPEN_PRODUCTION_STATUSES = new Set<OrderStatus>([
  OrderStatus.REGISTERED,
  OrderStatus.CONFIRMED,
  OrderStatus.PENDING_PRODUCTION,
  OrderStatus.IN_PRODUCTION,
]);

/**
 * Computes top-of-dashboard raw material shortage alerts, including:
 * - Materials currently at or below minimum stock
 * - Materials where current stock is insufficient for active queued orders (even if currentStock > minimumStock)
 * - Materials whose stock drops to/below minimum stock after fulfilling open queued orders
 * Along with exact per-order consumption breakdowns and recipe unit-usage metrics.
 */
export function analyzeDashboardLowStock(
  params: AnalyzeDashboardLowStockParams
): DashboardLowStockItem[] {
  const { orders, products, recipes, materials, purchases, priceMethod, getUnitLabelFa } = params;
  const activeOrders = orders.filter((o) => o.status !== OrderStatus.CANCELLED);

  const items: DashboardLowStockItem[] = [];

  for (const m of materials) {
    if (!m.active) continue;

    const current = d(m.currentStock);
    const min = d(m.minimumStock);
    const deficitToMin = Decimal.max(0, min.minus(current));
    const ratio = min.gt(0) ? current.div(min).toNumber() : 0;

    let committedPrimary = new Decimal(0);
    let committedConsumption = new Decimal(0);
    const orderBreakdownMap = new Map<
      string,
      { orderNumber: string; deliveryDate: string; qtyCons: Decimal; qtyPrim: Decimal }
    >();

    let totalConsumedPrimary = new Decimal(0);
    let totalConsumedConsumption = new Decimal(0);

    for (const o of activeOrders) {
      let orderCommittedCons = new Decimal(0);
      let orderCommittedPrim = new Decimal(0);

      if (o.snapshot?.itemMaterials) {
        for (const im of o.snapshot.itemMaterials) {
          if (im.materialId !== m.id) continue;
          let qtyCons = d(im.consumedQuantity);
          let qtyPrim = d(0);
          try {
            qtyCons = convertUnitQuantity(im.consumedQuantity, im.consumptionUnit, m.consumptionUnit, m);
            qtyPrim = convertUnitQuantity(im.consumedQuantity, im.consumptionUnit, m.primaryUnit, m);
          } catch {
            qtyPrim = qtyCons;
          }
          totalConsumedConsumption = totalConsumedConsumption.plus(qtyCons);
          totalConsumedPrimary = totalConsumedPrimary.plus(qtyPrim);

          if (OPEN_PRODUCTION_STATUSES.has(o.status)) {
            committedConsumption = committedConsumption.plus(qtyCons);
            committedPrimary = committedPrimary.plus(qtyPrim);
            orderCommittedCons = orderCommittedCons.plus(qtyCons);
            orderCommittedPrim = orderCommittedPrim.plus(qtyPrim);
          }
        }
      } else if (OPEN_PRODUCTION_STATUSES.has(o.status)) {
        for (const item of o.items) {
          const prod = products.find((p) => p.id === item.productId);
          const rec =
            recipes.find((r) => r.id === item.recipeId) ??
            recipes.find((r) => r.id === prod?.defaultRecipeId) ??
            recipes.find((r) => r.productId === item.productId && r.isActive);
          if (!rec) continue;
          const recYield = d(rec.yieldCount || 1);
          for (const rItem of rec.items) {
            if (rItem.materialId !== m.id) continue;
            const rawQty = d(rItem.quantity).mul(item.quantity).div(recYield.gt(0) ? recYield : 1);
            let qtyCons = rawQty;
            let qtyPrim = rawQty;
            try {
              qtyCons = convertUnitQuantity(rawQty, rItem.unit, m.consumptionUnit, m);
              qtyPrim = convertUnitQuantity(rawQty, rItem.unit, m.primaryUnit, m);
            } catch {
              // fallback to raw quantity
            }
            committedConsumption = committedConsumption.plus(qtyCons);
            committedPrimary = committedPrimary.plus(qtyPrim);
            orderCommittedCons = orderCommittedCons.plus(qtyCons);
            orderCommittedPrim = orderCommittedPrim.plus(qtyPrim);
          }
        }
      }

      if (orderCommittedPrim.gt(0) || orderCommittedCons.gt(0)) {
        const prev = orderBreakdownMap.get(o.id) ?? {
          orderNumber: o.orderNumber,
          deliveryDate: o.deliveryDate,
          qtyCons: new Decimal(0),
          qtyPrim: new Decimal(0),
        };
        prev.qtyCons = prev.qtyCons.plus(orderCommittedCons);
        prev.qtyPrim = prev.qtyPrim.plus(orderCommittedPrim);
        orderBreakdownMap.set(o.id, prev);
      }
    }

    const afterQueue = current.minus(committedPrimary);
    const isBelowMinimum = current.lte(min);
    const isQueueShortage = committedPrimary.gt(0) && current.lt(committedPrimary);
    const isPostQueueBelowMin = committedPrimary.gt(0) && afterQueue.lte(min);

    if (!isBelowMinimum && !isQueueShortage && !isPostQueueBelowMin) {
      continue;
    }

    const unitPricePrimary = getMaterialUnitPriceRials(m, purchases, priceMethod, m.primaryUnit);

    // Active recipes using this material
    const recipeUsages: DashboardRecipeUsage[] = [];
    for (const p of products) {
      const rec =
        recipes.find((r) => r.id === p.defaultRecipeId) ??
        recipes.find((r) => r.productId === p.id && r.isActive);
      if (!rec) continue;
      const matchingLines = rec.items.filter((it) => it.materialId === m.id);
      if (matchingLines.length === 0) continue;

      let batchQtyCons = new Decimal(0);
      for (const line of matchingLines) {
        try {
          batchQtyCons = batchQtyCons.plus(convertUnitQuantity(line.quantity, line.unit, m.consumptionUnit, m));
        } catch {
          batchQtyCons = batchQtyCons.plus(d(line.quantity));
        }
      }
      const perUnit = d(rec.yieldCount || 1).gt(0) ? batchQtyCons.div(d(rec.yieldCount || 1)) : batchQtyCons;
      recipeUsages.push({
        productName: p.name,
        perBatchQty: batchQtyCons.toFixed(),
        perUnitQty: perUnit.toFixed(),
        unitLabel: getUnitLabelFa(m.consumptionUnit, m.customUnitLabel),
      });
    }

    let currentInConsumption = current;
    try {
      currentInConsumption = convertUnitQuantity(current, m.primaryUnit, m.consumptionUnit, m);
    } catch {
      // keep primary
    }

    const totalNeedWithOrders = Decimal.max(0, min.plus(committedPrimary).minus(current));
    const estimatedRestockBase = totalNeedWithOrders.gt(deficitToMin) ? totalNeedWithOrders : deficitToMin;

    let recommendedBuyPurchaseUnit = estimatedRestockBase;
    try {
      recommendedBuyPurchaseUnit = convertUnitQuantity(estimatedRestockBase, m.primaryUnit, m.purchaseUnit, m);
    } catch {
      // fallback to primary
    }

    const estimatedRestockRials =
      unitPricePrimary && estimatedRestockBase.gt(0)
        ? unitPricePrimary.mul(estimatedRestockBase).toFixed()
        : null;

    const lastPurchase = purchases
      .filter((p) => p.materialId === m.id)
      .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate))[0];

    const severity: DashboardLowStockSeverity = current.lte(0)
      ? 'out'
      : isQueueShortage
      ? 'queue_shortage'
      : ratio <= 0.5
      ? 'critical'
      : 'low';

    const committedOrderBreakdowns: DashboardCommittedOrderBreakdown[] = Array.from(
      orderBreakdownMap.entries()
    )
      .map(([orderId, v]) => ({
        orderId,
        orderNumber: v.orderNumber,
        deliveryDate: v.deliveryDate,
        qtyConsumption: v.qtyCons.toFixed(),
        qtyPrimary: v.qtyPrim.toFixed(),
      }))
      .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));

    items.push({
      material: m,
      currentPrimary: current.toFixed(),
      currentConsumption: currentInConsumption.toFixed(),
      minimumPrimary: min.toFixed(),
      deficitToMinPrimary: deficitToMin.toFixed(),
      committedPrimary: committedPrimary.toFixed(),
      committedConsumption: committedConsumption.toFixed(),
      committedOrderBreakdowns,
      totalConsumedPrimary: totalConsumedPrimary.toFixed(),
      totalConsumedConsumption: totalConsumedConsumption.toFixed(),
      afterQueuePrimary: afterQueue.toFixed(),
      totalNeedWithOrdersPrimary: totalNeedWithOrders.toFixed(),
      recommendedBuyPurchaseUnit: recommendedBuyPurchaseUnit.toFixed(),
      recipeUsages,
      ratio,
      isBelowMinimum,
      isQueueShortage,
      isPostQueueBelowMin,
      severity,
      unitPricePrimary: unitPricePrimary ? unitPricePrimary.toFixed() : null,
      estimatedRestockRials,
      lastPurchaseDate: lastPurchase?.purchaseDate ?? null,
      lastSupplier: lastPurchase?.supplier ?? null,
    });
  }

  const severityRank: Record<DashboardLowStockSeverity, number> = {
    out: 0,
    queue_shortage: 1,
    critical: 2,
    low: 3,
  };

  items.sort((a, b) => {
    const rankDiff = severityRank[a.severity] - severityRank[b.severity];
    if (rankDiff !== 0) return rankDiff;
    return a.ratio - b.ratio;
  });

  return items;
}

