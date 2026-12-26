import Decimal from 'decimal.js';
import { Material, Order, OrderStatus, Product, Recipe } from '../../types/domain.ts';
import { d } from './money.ts';
import { convertUnitQuantity } from './units.ts';

export interface PrepProductRow {
  productId: string;
  productName: string;
  totalQuantity: number;
  orderRefs: Array<{ orderNumber: string; deliveryDate: string; quantity: number }>;
}

export interface PrepMaterialRow {
  material: Material;
  requiredPrimary: string;
  requiredConsumption: string;
  currentStockPrimary: string;
  shortagePrimary: string;
  isShort: boolean;
}

export interface DailyPrepSheetResult {
  targetDateIso: string;
  orderCount: number;
  orders: Order[];
  productsToBake: PrepProductRow[];
  materialsNeeded: PrepMaterialRow[];
}

const PREP_ACTIVE_STATUSES = new Set<OrderStatus>([
  OrderStatus.REGISTERED,
  OrderStatus.CONFIRMED,
  OrderStatus.PENDING_PRODUCTION,
  OrderStatus.IN_PRODUCTION,
]);

/**
 * Aggregates orders due on a target date (and optionally overdue orders)
 * into a concise daily kitchen prep list of products to bake and raw materials needed.
 */
export function buildDailyPrepSheet(params: {
  orders: Order[];
  products: Product[];
  recipes: Recipe[];
  materials: Material[];
  targetDateIso: string;
  includeOverdue?: boolean;
}): DailyPrepSheetResult {
  const { orders, products, recipes, materials, targetDateIso, includeOverdue = true } = params;

  const dueOrders = orders
    .filter((o) => PREP_ACTIVE_STATUSES.has(o.status))
    .filter((o) =>
      includeOverdue ? o.deliveryDate <= targetDateIso : o.deliveryDate === targetDateIso
    )
    .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));

  const productMap = new Map<string, PrepProductRow>();
  const matDemandMap = new Map<string, { primary: Decimal; consumption: Decimal }>();

  const materialById = new Map(materials.map((m) => [m.id, m]));
  const recipeById = new Map(recipes.map((r) => [r.id, r]));
  const productById = new Map(products.map((p) => [p.id, p]));

  const addMatDemand = (matId: string, prim: Decimal, cons: Decimal) => {
    const prev = matDemandMap.get(matId) ?? { primary: new Decimal(0), consumption: new Decimal(0) };
    matDemandMap.set(matId, {
      primary: prev.primary.plus(prim),
      consumption: prev.consumption.plus(cons),
    });
  };

  for (const order of dueOrders) {
    for (const item of order.items) {
      const existing = productMap.get(item.productId) ?? {
        productId: item.productId,
        productName: item.productName,
        totalQuantity: 0,
        orderRefs: [],
      };
      existing.totalQuantity += item.quantity;
      existing.orderRefs.push({
        orderNumber: order.orderNumber,
        deliveryDate: order.deliveryDate,
        quantity: item.quantity,
      });
      productMap.set(item.productId, existing);
    }

    // Prefer immutable snapshot material breakdown if present
    if (order.snapshot?.itemMaterials?.length) {
      for (const im of order.snapshot.itemMaterials) {
        const mat = materialById.get(im.materialId);
        if (!mat) continue;
        let qtyCons = d(im.consumedQuantity);
        let qtyPrim = qtyCons;
        try {
          qtyCons = convertUnitQuantity(im.consumedQuantity, im.consumptionUnit, mat.consumptionUnit, mat);
          qtyPrim = convertUnitQuantity(im.consumedQuantity, im.consumptionUnit, mat.primaryUnit, mat);
        } catch {
          // keep best-effort fallback
        }
        addMatDemand(mat.id, qtyPrim, qtyCons);
      }
      continue;
    }

    // Fallback to active recipe for un-snapshotted orders
    for (const item of order.items) {
      const prod = productById.get(item.productId);
      const recipe =
        (item.recipeId ? recipeById.get(item.recipeId) : undefined) ??
        (prod?.defaultRecipeId ? recipeById.get(prod.defaultRecipeId) : undefined) ??
        recipes.find((r) => r.productId === item.productId && r.isActive);
      if (!recipe || recipe.yieldCount <= 0) continue;
      const multiplier = d(item.quantity).div(recipe.yieldCount);
      for (const ri of recipe.items) {
        const mat = materialById.get(ri.materialId);
        if (!mat) continue;
        const rawQty = d(ri.quantity).mul(multiplier);
        let qtyCons = rawQty;
        let qtyPrim = rawQty;
        try {
          qtyCons = convertUnitQuantity(rawQty, ri.unit, mat.consumptionUnit, mat);
          qtyPrim = convertUnitQuantity(rawQty, ri.unit, mat.primaryUnit, mat);
        } catch {
          // keep raw qty fallback
        }
        addMatDemand(mat.id, qtyPrim, qtyCons);
      }
    }
  }

  const productsToBake = Array.from(productMap.values()).sort(
    (a, b) => b.totalQuantity - a.totalQuantity
  );

  const materialsNeeded: PrepMaterialRow[] = Array.from(matDemandMap.entries())
    .map(([matId, demand]) => {
      const mat = materialById.get(matId)!;
      const current = d(mat.currentStock);
      const shortage = Decimal.max(0, demand.primary.minus(current));
      return {
        material: mat,
        requiredPrimary: demand.primary.toFixed(),
        requiredConsumption: demand.consumption.toFixed(),
        currentStockPrimary: current.toFixed(),
        shortagePrimary: shortage.toFixed(),
        isShort: shortage.gt(0),
      };
    })
    .sort((a, b) => Number(b.isShort) - Number(a.isShort) || a.material.name.localeCompare(b.material.name, 'fa'));

  return {
    targetDateIso,
    orderCount: dueOrders.length,
    orders: dueOrders,
    productsToBake,
    materialsNeeded,
  };
}
