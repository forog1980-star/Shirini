import {
  AuditLogEntry,
  BackupPayload,
  CostPreset,
  CurrencyDisplay,
  Customer,
  Material,
  MaterialPriceMethod,
  MaterialPurchase,
  Order,
  OrderStatus,
  OverheadMethod,
  Payment,
  PaymentType,
  PriceRoundingStep,
  PricingMethod,
  Product,
  Recipe,
  StockAdjustment,
  StockAdjustmentType,
  UnitType,
  WorkshopExpense,
  WorkshopSettings,
  WorkspaceMode,
} from '../../types/domain.ts';
import {
  buildOrderSnapshot,
  calculatePurchaseUnitPrices,
  convertUnitQuantity,
  d,
  summarizeOrderPayments,
  toPrimaryUnit,
} from '../../lib/finance/index.ts';
import { todayIsoDate } from '../../lib/dates/jalali.ts';
import {
  idbDelete,
  idbGetAll,
  idbGetAllStores,
  idbGetById,
  idbPut,
  idbReplaceAllAtomic,
} from '../local/indexedDb.ts';
import { hashPassword } from '../../services/authService.ts';
import { DEFAULT_ADMIN_PASSWORD } from '../../services/rbacService.ts';

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export const APP_ICON_URL = '/assets/aistudio/1798227948359_1625ecdb.jpg';

export function createDefaultSettings(): WorkshopSettings {
  return {
    id: 'workshop_settings',
    workshopName: 'کارگاه شیرینی‌یار',
    phone: '',
    address: '',
    logoDataUrl: APP_ICON_URL,
    currencyDisplay: CurrencyDisplay.TOMAN,
    defaultPricingMethod: PricingMethod.MARKUP,
    defaultOverheadMethod: OverheadMethod.PERCENT_OF_DIRECT_COST,
    defaultOverheadValue: '15',
    defaultMaterialPriceMethod: MaterialPriceMethod.WEIGHTED_AVERAGE,
    priceRoundingStep: PriceRoundingStep.RIAL_10000,
    defaultTargetMarkupPercent: '45',
    defaultTargetMarginPercent: '32',
    updatedAt: new Date().toISOString(),
  };
}

function computeChecksum(str: string): string {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export interface SnapshotAllData {
  settings: WorkshopSettings;
  customers: Customer[];
  materials: Material[];
  purchases: MaterialPurchase[];
  stockAdjustments: StockAdjustment[];
  products: Product[];
  recipes: Recipe[];
  orders: Order[];
  payments: Payment[];
  expenses: WorkshopExpense[];
  costPresets: CostPreset[];
  auditLogs: AuditLogEntry[];
}

/**
 * Repository Pattern implementation decoupling UI and domain services from storage engine.
 * Phase 1-3 uses isolated IndexedDB stores; Phase 4 swaps this repository for REST/PostgreSQL APIs.
 */
export class WorkshopRepository {
  constructor(public readonly mode: WorkspaceMode) {}

  async logAudit(action: string, entityType: string, entityId: string, summary: string): Promise<void> {
    const entry: AuditLogEntry = {
      id: createId('audit'),
      timestamp: new Date().toISOString(),
      action,
      entityType,
      entityId,
      summary,
    };
    await idbPut(this.mode, 'auditLogs', entry);
  }

  async loadSettingsOnly(): Promise<WorkshopSettings> {
    const settingsArr = await idbGetAll<WorkshopSettings>(this.mode, 'settings');
    let settings = settingsArr[0] ?? createDefaultSettings();
    if (settingsArr.length === 0 || !settings.adminPasswordHash || !settings.adminPasswordSalt) {
      const defaultPw = await hashPassword(DEFAULT_ADMIN_PASSWORD);
      settings = {
        ...settings,
        adminPasswordHash: defaultPw.hash,
        adminPasswordSalt: defaultPw.salt,
      };
      await idbPut(this.mode, 'settings', settings);
    }
    return settings;
  }

  async loadAll(): Promise<SnapshotAllData> {
    const all = await idbGetAllStores(this.mode);
    const settingsArr = all.settings as WorkshopSettings[];
    const customers = all.customers as Customer[];
    const materials = all.materials as Material[];
    const purchases = all.purchases as MaterialPurchase[];
    const stockAdjustments = (all.stockAdjustments ?? []) as StockAdjustment[];
    const products = all.products as Product[];
    const recipes = all.recipes as Recipe[];
    const orders = all.orders as Order[];
    const payments = all.payments as Payment[];
    const expenses = all.expenses as WorkshopExpense[];
    const costPresets = all.costPresets as CostPreset[];
    const auditLogs = all.auditLogs as AuditLogEntry[];

    let settings = settingsArr[0] ?? createDefaultSettings();
    if (settingsArr.length === 0 || !settings.adminPasswordHash || !settings.adminPasswordSalt) {
      const defaultPw = await hashPassword(DEFAULT_ADMIN_PASSWORD);
      settings = {
        ...settings,
        adminPasswordHash: defaultPw.hash,
        adminPasswordSalt: defaultPw.salt,
      };
      await idbPut(this.mode, 'settings', settings);
    }

    return {
      settings,
      customers: customers.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      materials: materials.sort((a, b) => a.name.localeCompare(b.name, 'fa')),
      purchases: purchases.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate)),
      stockAdjustments: stockAdjustments.sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
      ),
      products: products.sort((a, b) => a.name.localeCompare(b.name, 'fa')),
      recipes: recipes.sort((a, b) => b.version - a.version),
      orders: orders.sort((a, b) => b.orderDate.localeCompare(a.orderDate) || b.createdAt.localeCompare(a.createdAt)),
      payments: payments.sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.createdAt.localeCompare(a.createdAt)),
      expenses: expenses.sort((a, b) => b.date.localeCompare(a.date)),
      costPresets,
      auditLogs: auditLogs.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    };
  }

  async saveSettings(settings: WorkshopSettings): Promise<WorkshopSettings> {
    const updated = { ...settings, id: 'workshop_settings' as const, updatedAt: new Date().toISOString() };
    await idbPut(this.mode, 'settings', updated);
    await this.logAudit('UPDATE_SETTINGS', 'settings', updated.id, 'به‌روزرسانی تنظیمات کارگاه');
    return updated;
  }

  // Customers
  async saveCustomer(input: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Customer> {
    const now = new Date().toISOString();
    const existing = input.id ? await idbGetById<Customer>(this.mode, 'customers', input.id) : undefined;
    const customer: Customer = {
      id: input.id ?? createId('cust'),
      name: input.name.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      notes: input.notes.trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await idbPut(this.mode, 'customers', customer);
    return customer;
  }

  async deleteCustomer(id: string): Promise<void> {
    const orders = await idbGetAll<Order>(this.mode, 'orders');
    if (orders.some((o) => o.customerId === id)) {
      throw new Error('حذف مشتری دارای سابقه سفارش مجاز نیست.');
    }
    await idbDelete(this.mode, 'customers', id);
  }

  // Materials
  async saveMaterial(input: Omit<Material, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Material> {
    const now = new Date().toISOString();
    const existing = input.id ? await idbGetById<Material>(this.mode, 'materials', input.id) : undefined;
    const material: Material = {
      ...input,
      id: input.id ?? createId('mat'),
      name: input.name.trim(),
      category: input.category.trim(),
      notes: input.notes.trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await idbPut(this.mode, 'materials', material);
    return material;
  }

  async deleteMaterial(id: string): Promise<void> {
    const [purchases, recipes] = await Promise.all([
      idbGetAll<MaterialPurchase>(this.mode, 'purchases'),
      idbGetAll<Recipe>(this.mode, 'recipes'),
    ]);
    if (purchases.some((p) => p.materialId === id)) {
      throw new Error('این ماده دارای سابقه خرید است و قابل حذف نیست؛ می‌توانید آن را غیرفعال کنید.');
    }
    if (recipes.some((r) => r.items.some((i) => i.materialId === id))) {
      throw new Error('این ماده در دستور ساخت محصولات استفاده شده است.');
    }
    await idbDelete(this.mode, 'materials', id);
  }

  // Purchases
  async registerPurchase(input: {
    materialId: string;
    purchaseDate: string;
    supplier: string;
    quantity: string;
    unit: UnitType;
    totalAmountRials: string;
    notes: string;
  }): Promise<MaterialPurchase> {
    const material = await idbGetById<Material>(this.mode, 'materials', input.materialId);
    if (!material) throw new Error('ماده اولیه انتخاب‌شده یافت نشد.');

    const prices = calculatePurchaseUnitPrices(input.quantity, input.unit, input.totalAmountRials, material);
    const purchase: MaterialPurchase = {
      id: createId('pur'),
      materialId: input.materialId,
      purchaseDate: input.purchaseDate,
      supplier: input.supplier.trim(),
      quantity: d(input.quantity).toFixed(),
      unit: input.unit,
      totalAmountRials: d(input.totalAmountRials).toFixed(),
      unitPriceInPurchaseUnitRials: prices.unitPriceInPurchaseUnitRials.toFixed(),
      unitPriceInPrimaryUnitRials: prices.unitPriceInPrimaryUnitRials.toFixed(),
      notes: input.notes.trim(),
      createdAt: new Date().toISOString(),
    };

    // Update material current stock in primary unit
    const addedPrimary = toPrimaryUnit(input.quantity, input.unit, material);
    const updatedMaterial: Material = {
      ...material,
      currentStock: d(material.currentStock).plus(addedPrimary).toFixed(),
      updatedAt: new Date().toISOString(),
    };

    await idbPut(this.mode, 'purchases', purchase);
    await idbPut(this.mode, 'materials', updatedMaterial);
    return purchase;
  }

  // Stocktake, Waste & Manual Adjustments
  async recordStockAdjustment(input: {
    materialId: string;
    date?: string;
    type: StockAdjustmentType;
    /** For STOCKTAKE: exact counted quantity. For WASTE/CORRECTION: magnitude or signed delta. */
    quantity: string;
    unit: UnitType;
    reason: string;
    relatedOrderId?: string;
  }): Promise<StockAdjustment> {
    const material = await idbGetById<Material>(this.mode, 'materials', input.materialId);
    if (!material) throw new Error('ماده اولیه انتخاب‌شده یافت نشد.');
    const qtyPrimary = toPrimaryUnit(input.quantity, input.unit, material);
    const prevStock = d(material.currentStock);

    let delta = d(0);
    let nextStock = prevStock;
    if (input.type === StockAdjustmentType.STOCKTAKE) {
      nextStock = qtyPrimary;
      if (nextStock.lt(0)) {
        throw new Error('مقدار شمارش انبار نمی‌تواند منفی باشد.');
      }
      delta = nextStock.minus(prevStock);
    } else if (
      input.type === StockAdjustmentType.WASTE ||
      input.type === StockAdjustmentType.ORDER_DELIVERY ||
      input.type === StockAdjustmentType.QUICK_SALE
    ) {
      delta = qtyPrimary.abs().neg();
      nextStock = prevStock.plus(delta);
    } else {
      delta = qtyPrimary;
      nextStock = prevStock.plus(delta);
    }

    const now = new Date().toISOString();
    const adjustment: StockAdjustment = {
      id: createId('adj'),
      materialId: material.id,
      date: input.date || todayIsoDate(),
      type: input.type,
      previousStockPrimary: prevStock.toFixed(),
      deltaPrimary: delta.toFixed(),
      newStockPrimary: nextStock.toFixed(),
      reason: input.reason.trim() || 'اصلاح موجودی انبار',
      relatedOrderId: input.relatedOrderId,
      createdAt: now,
    };

    await idbPut(this.mode, 'stockAdjustments', adjustment);
    await idbPut(this.mode, 'materials', {
      ...material,
      currentStock: nextStock.toFixed(),
      updatedAt: now,
    });
    await this.logAudit(
      `STOCK_${input.type}`,
      'materials',
      material.id,
      `${material.name}: تغییر موجودی ${delta.toFixed()} (${adjustment.reason})`
    );
    return adjustment;
  }

  private async deductInventoryForOrder(
    order: Order,
    type: StockAdjustmentType.ORDER_DELIVERY | StockAdjustmentType.QUICK_SALE,
    reasonPrefix: string
  ): Promise<{
    inventoryDeductedAt: string;
    inventoryDeductions: Array<{ materialId: string; materialName: string; qtyPrimary: string }>;
  }> {
    const [materials, products, recipes, purchases, settingsArr] = await Promise.all([
      idbGetAll<Material>(this.mode, 'materials'),
      idbGetAll<Product>(this.mode, 'products'),
      idbGetAll<Recipe>(this.mode, 'recipes'),
      idbGetAll<MaterialPurchase>(this.mode, 'purchases'),
      idbGetAll<WorkshopSettings>(this.mode, 'settings'),
    ]);
    const settings = settingsArr[0] ?? createDefaultSettings();
    const snapshot =
      order.snapshot ??
      buildOrderSnapshot({
        order,
        products,
        recipes,
        materials,
        purchases,
        priceMethod: settings.defaultMaterialPriceMethod,
        overheadMethod: settings.defaultOverheadMethod,
        overheadValue: settings.defaultOverheadValue,
        packagingCostRials: '0',
      });

    const materialMap = new Map(materials.map((m) => [m.id, m]));
    const deductByMaterial = new Map<string, ReturnType<typeof d>>();

    for (const im of snapshot.itemMaterials) {
      const mat = materialMap.get(im.materialId);
      if (!mat) continue;
      let qtyPrim = d(im.consumedQuantity);
      try {
        qtyPrim = convertUnitQuantity(im.consumedQuantity, im.consumptionUnit, mat.primaryUnit, mat);
      } catch {
        // fallback if custom units mismatch
      }
      if (qtyPrim.lte(0)) continue;
      const prev = deductByMaterial.get(mat.id) ?? d(0);
      deductByMaterial.set(mat.id, prev.plus(qtyPrim));
    }

    const now = new Date().toISOString();
    const today = todayIsoDate();
    const deductions: Array<{ materialId: string; materialName: string; qtyPrimary: string }> = [];

    for (const [matId, totalQtyPrim] of deductByMaterial.entries()) {
      const mat = materialMap.get(matId);
      if (!mat) continue;
      const prevStock = d(mat.currentStock);
      const nextStock = prevStock.minus(totalQtyPrim);
      const adj: StockAdjustment = {
        id: createId('adj'),
        materialId: mat.id,
        date: today,
        type,
        previousStockPrimary: prevStock.toFixed(),
        deltaPrimary: totalQtyPrim.neg().toFixed(),
        newStockPrimary: nextStock.toFixed(),
        reason: `${reasonPrefix} ${order.orderNumber}`,
        relatedOrderId: order.id,
        createdAt: now,
      };
      await idbPut(this.mode, 'stockAdjustments', adj);
      await idbPut(this.mode, 'materials', {
        ...mat,
        currentStock: nextStock.toFixed(),
        updatedAt: now,
      });
      deductions.push({
        materialId: mat.id,
        materialName: mat.name,
        qtyPrimary: totalQtyPrim.toFixed(),
      });
    }

    return {
      inventoryDeductedAt: now,
      inventoryDeductions: deductions,
    };
  }

  // Products & Recipes
  async saveProduct(input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Product> {
    const now = new Date().toISOString();
    const existing = input.id ? await idbGetById<Product>(this.mode, 'products', input.id) : undefined;
    const product: Product = {
      ...input,
      id: input.id ?? createId('prod'),
      name: input.name.trim(),
      category: input.category.trim(),
      description: input.description.trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await idbPut(this.mode, 'products', product);
    return product;
  }

  async saveRecipeVersion(input: {
    productId: string;
    title: string;
    notes: string;
    yieldCount: number;
    bakingWeightLossPercent: string;
    items: Recipe['items'];
  }): Promise<Recipe> {
    const product = await idbGetById<Product>(this.mode, 'products', input.productId);
    if (!product) throw new Error('محصول مرتبط یافت نشد.');

    const allRecipes = await idbGetAll<Recipe>(this.mode, 'recipes');
    const productRecipes = allRecipes.filter((r) => r.productId === input.productId);
    const nextVersion = productRecipes.reduce((max, r) => Math.max(max, r.version), 0) + 1;

    // Deactivate previous active recipes for this product without deleting history
    for (const prev of productRecipes) {
      if (prev.isActive) {
        await idbPut(this.mode, 'recipes', { ...prev, isActive: false });
      }
    }

    const recipe: Recipe = {
      id: createId('rec'),
      productId: input.productId,
      version: nextVersion,
      title: input.title.trim() || `نسخه ${nextVersion}`,
      notes: input.notes.trim(),
      yieldCount: input.yieldCount,
      bakingWeightLossPercent: input.bakingWeightLossPercent || '0',
      items: input.items,
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    await idbPut(this.mode, 'recipes', recipe);
    await idbPut(this.mode, 'products', {
      ...product,
      defaultRecipeId: recipe.id,
      yieldCount: input.yieldCount,
      updatedAt: new Date().toISOString(),
    });
    return recipe;
  }

  // Orders
  async saveOrder(
    input: {
      id?: string;
      customerId: string;
      orderDate: string;
      deliveryDate: string;
      notes: string;
      items: Order['items'];
      discountRials: string;
      deliveryFeeRials: string;
      commissionRials: string;
      status?: OrderStatus;
      actualProductionCostRials?: string;
    }
  ): Promise<Order> {
    const now = new Date().toISOString();
    const existing = input.id ? await idbGetById<Order>(this.mode, 'orders', input.id) : undefined;

    if (existing && existing.status !== OrderStatus.DRAFT && existing.status !== OrderStatus.REGISTERED) {
      // Only allow updating notes or actualProductionCostRials after confirmation; items & financial snapshot stay locked
      const updatedLocked: Order = {
        ...existing,
        notes: input.notes,
        deliveryDate: input.deliveryDate,
        actualProductionCostRials: input.actualProductionCostRials,
        updatedAt: now,
      };
      await idbPut(this.mode, 'orders', updatedLocked);
      return updatedLocked;
    }

    const gross = input.items.reduce((acc, it) => acc.plus(d(it.lineTotalRials)), d(0));
    const totalAmount = gross.minus(d(input.discountRials)).plus(d(input.deliveryFeeRials));
    const allOrders = await idbGetAll<Order>(this.mode, 'orders');
    const maxNum = allOrders.reduce((max, o) => {
      const m = o.orderNumber.match(/^SY-(\d+)$/);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 1000);
    const nextNum = maxNum + 1;

    const status = input.status ?? existing?.status ?? OrderStatus.REGISTERED;
    const order: Order = {
      id: existing?.id ?? createId('ord'),
      orderNumber: existing?.orderNumber ?? `SY-${nextNum}`,
      customerId: input.customerId,
      orderDate: input.orderDate,
      deliveryDate: input.deliveryDate,
      notes: input.notes.trim(),
      status,
      items: input.items,
      discountRials: d(input.discountRials).toFixed(),
      deliveryFeeRials: d(input.deliveryFeeRials).toFixed(),
      commissionRials: d(input.commissionRials).toFixed(),
      totalAmountRials: totalAmount.toFixed(),
      snapshot: existing?.snapshot,
      actualProductionCostRials: input.actualProductionCostRials,
      history: existing?.history ?? [
        {
          id: createId('hist'),
          timestamp: now,
          fromStatus: null,
          toStatus: status,
          note: status === OrderStatus.DRAFT ? 'ایجاد پیش‌نویس سفارش' : 'ثبت اولیه سفارش',
        },
      ],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await idbPut(this.mode, 'orders', order);
    return order;
  }

  async confirmOrderWithSnapshot(orderId: string, overridePackagingCostRials?: string): Promise<Order> {
    const order = await idbGetById<Order>(this.mode, 'orders', orderId);
    if (!order) throw new Error('سفارش یافت نشد.');
    if (order.status === OrderStatus.CANCELLED) {
      throw new Error('سفارش لغوشده قابل تأیید نیست.');
    }

    const [settingsArr, products, recipes, materials, purchases] = await Promise.all([
      idbGetAll<WorkshopSettings>(this.mode, 'settings'),
      idbGetAll<Product>(this.mode, 'products'),
      idbGetAll<Recipe>(this.mode, 'recipes'),
      idbGetAll<Material>(this.mode, 'materials'),
      idbGetAll<MaterialPurchase>(this.mode, 'purchases'),
    ]);
    const settings = settingsArr[0] ?? createDefaultSettings();

    const snapshot = order.snapshot
      ? order.snapshot
      : buildOrderSnapshot({
          order,
          products,
          recipes,
          materials,
          purchases,
          priceMethod: settings.defaultMaterialPriceMethod,
          overheadMethod: settings.defaultOverheadMethod,
          overheadValue: settings.defaultOverheadValue,
          packagingCostRials: overridePackagingCostRials ?? '0',
        });

    const now = new Date().toISOString();
    const updated: Order = {
      ...order,
      status: OrderStatus.CONFIRMED,
      snapshot,
      history: [
        ...order.history,
        {
          id: createId('hist'),
          timestamp: now,
          fromStatus: order.status,
          toStatus: OrderStatus.CONFIRMED,
          note: 'تأیید سفارش و ثبت Snapshot مالی تغییرناپذیر',
        },
      ],
      updatedAt: now,
    };

    await idbPut(this.mode, 'orders', updated);
    await this.logAudit('CONFIRM_ORDER', 'orders', updated.id, `تأیید سفارش ${updated.orderNumber} و قفل Snapshot مالی`);
    return updated;
  }

  async updateOrderStatus(orderId: string, newStatus: OrderStatus, note = ''): Promise<Order> {
    const order = await idbGetById<Order>(this.mode, 'orders', orderId);
    if (!order) throw new Error('سفارش یافت نشد.');
    if (newStatus === OrderStatus.CANCELLED) {
      throw new Error('برای لغو سفارش باید از عملیات لغو با ثبت علت و تاریخ استفاده کنید.');
    }
    if (newStatus === OrderStatus.CONFIRMED && !order.snapshot) {
      return this.confirmOrderWithSnapshot(orderId);
    }

    let finalSnapshot = order.snapshot;
    let inventoryDeductedAt = order.inventoryDeductedAt;
    let inventoryDeductions = order.inventoryDeductions;
    let statusNote = note.trim() || 'تغییر وضعیت سفارش';

    // Automatically deduct raw materials ONLY when transitioning to DELIVERED (once, idempotently)
    if (newStatus === OrderStatus.DELIVERED && !order.inventoryDeductedAt) {
      if (!finalSnapshot) {
        const [settingsArr, products, recipes, materials, purchases] = await Promise.all([
          idbGetAll<WorkshopSettings>(this.mode, 'settings'),
          idbGetAll<Product>(this.mode, 'products'),
          idbGetAll<Recipe>(this.mode, 'recipes'),
          idbGetAll<Material>(this.mode, 'materials'),
          idbGetAll<MaterialPurchase>(this.mode, 'purchases'),
        ]);
        const settings = settingsArr[0] ?? createDefaultSettings();
        finalSnapshot = buildOrderSnapshot({
          order,
          products,
          recipes,
          materials,
          purchases,
          priceMethod: settings.defaultMaterialPriceMethod,
          overheadMethod: settings.defaultOverheadMethod,
          overheadValue: settings.defaultOverheadValue,
          packagingCostRials: '0',
        });
      }
      const orderWithSnap: Order = { ...order, snapshot: finalSnapshot };
      const ded = await this.deductInventoryForOrder(
        orderWithSnap,
        StockAdjustmentType.ORDER_DELIVERY,
        'کسر خودکار بابت تحویل سفارش'
      );
      inventoryDeductedAt = ded.inventoryDeductedAt;
      inventoryDeductions = ded.inventoryDeductions;
      if (ded.inventoryDeductions.length > 0 && !note.trim()) {
        statusNote = `تحویل سفارش و کسر خودکار ${ded.inventoryDeductions.length} قلم ماده اولیه از انبار`;
      }
    }

    const now = new Date().toISOString();
    const updated: Order = {
      ...order,
      status: newStatus,
      snapshot: finalSnapshot,
      inventoryDeductedAt,
      inventoryDeductions,
      history: [
        ...order.history,
        {
          id: createId('hist'),
          timestamp: now,
          fromStatus: order.status,
          toStatus: newStatus,
          note: statusNote,
        },
      ],
      updatedAt: now,
    };
    await idbPut(this.mode, 'orders', updated);
    if (newStatus === OrderStatus.DELIVERED && !order.inventoryDeductedAt) {
      await this.logAudit(
        'DELIVER_ORDER',
        'orders',
        updated.id,
        `تحویل سفارش ${updated.orderNumber} و کسر خودکار موجودی (${inventoryDeductions?.length ?? 0} قلم)`
      );
    }
    return updated;
  }

  /**
   * Registers a quick walk-in retail sale as an immediately DELIVERED order,
   * captures its financial snapshot, deducts ingredients from inventory, and records full payment.
   */
  async registerQuickSale(input: {
    items: Array<{ productId: string; quantity: number; unitSellingPriceRials?: string }>;
    paymentMethod: Payment['method'];
    discountRials?: string;
    customerName?: string;
    notes?: string;
  }): Promise<{ order: Order; payment: Payment }> {
    if (!input.items.length) {
      throw new Error('حداقل یک محصول برای فروش سریع انتخاب کنید.');
    }
    const [customers, products, recipes, materials, purchases, settingsArr] = await Promise.all([
      idbGetAll<Customer>(this.mode, 'customers'),
      idbGetAll<Product>(this.mode, 'products'),
      idbGetAll<Recipe>(this.mode, 'recipes'),
      idbGetAll<Material>(this.mode, 'materials'),
      idbGetAll<MaterialPurchase>(this.mode, 'purchases'),
      idbGetAll<WorkshopSettings>(this.mode, 'settings'),
    ]);
    const settings = settingsArr[0] ?? createDefaultSettings();
    const prodMap = new Map(products.map((p) => [p.id, p]));

    const wantedName = input.customerName?.trim() || 'مشتری حضوری';
    let customer = customers.find((c) => c.name === wantedName);
    if (!customer) {
      customer = await this.saveCustomer({
        name: wantedName,
        phone: '',
        address: '',
        notes: 'ثبت‌شده از بخش فروش سریع حضوری',
      });
    }

    const orderItems: Order['items'] = input.items.map((row) => {
      const prod = prodMap.get(row.productId);
      if (!prod) throw new Error('محصول انتخاب‌شده یافت نشد.');
      const unitPrice = d(row.unitSellingPriceRials ?? prod.suggestedPriceRials);
      const qty = Math.max(1, Math.round(row.quantity));
      const activeRecipe =
        recipes.find((r) => r.id === prod.defaultRecipeId) ??
        recipes.find((r) => r.productId === prod.id && r.isActive);
      return {
        id: createId('oi'),
        productId: prod.id,
        productName: prod.name,
        recipeId: activeRecipe?.id,
        recipeVersion: activeRecipe?.version,
        quantity: qty,
        unitSellingPriceRials: unitPrice.toFixed(),
        lineTotalRials: unitPrice.mul(qty).toFixed(),
      };
    });

    const today = todayIsoDate();
    const discount = d(input.discountRials ?? '0');
    const created = await this.saveOrder({
      customerId: customer.id,
      orderDate: today,
      deliveryDate: today,
      notes: input.notes?.trim() || 'فروش سریع حضوری',
      status: OrderStatus.REGISTERED,
      items: orderItems,
      discountRials: discount.toFixed(),
      deliveryFeeRials: '0',
      commissionRials: '0',
    });

    const snapshot = buildOrderSnapshot({
      order: created,
      products,
      recipes,
      materials,
      purchases,
      priceMethod: settings.defaultMaterialPriceMethod,
      overheadMethod: settings.defaultOverheadMethod,
      overheadValue: settings.defaultOverheadValue,
      packagingCostRials: '0',
    });
    const snappedOrder: Order = { ...created, snapshot, isQuickSale: true };
    const ded = await this.deductInventoryForOrder(
      snappedOrder,
      StockAdjustmentType.QUICK_SALE,
      'کسر خودکار فروش سریع'
    );

    const now = new Date().toISOString();
    const finalOrder: Order = {
      ...snappedOrder,
      status: OrderStatus.DELIVERED,
      inventoryDeductedAt: ded.inventoryDeductedAt,
      inventoryDeductions: ded.inventoryDeductions,
      history: [
        ...created.history,
        {
          id: createId('hist'),
          timestamp: now,
          fromStatus: OrderStatus.REGISTERED,
          toStatus: OrderStatus.DELIVERED,
          note: 'فروش سریع حضوری (تحویل و تسویه آنی)',
        },
      ],
      updatedAt: now,
    };
    await idbPut(this.mode, 'orders', finalOrder);

    const payment = await this.registerPayment({
      orderId: finalOrder.id,
      paymentDate: today,
      amountRials: finalOrder.totalAmountRials,
      type: PaymentType.PAYMENT,
      method: input.paymentMethod,
      referenceCode: 'QUICK',
      notes: 'تسویه آنی فروش سریع حضوری',
    });

    await this.logAudit(
      'QUICK_SALE',
      'orders',
      finalOrder.id,
      `فروش سریع حضوری ${finalOrder.orderNumber} به مبلغ ${finalOrder.totalAmountRials} ریال`
    );
    return { order: finalOrder, payment };
  }

  async cancelOrder(orderId: string, reason: string, cancelDateIso = todayIsoDate()): Promise<Order> {
    if (!reason || !reason.trim()) {
      throw new Error('ثبت علت لغو سفارش الزامی است.');
    }
    const order = await idbGetById<Order>(this.mode, 'orders', orderId);
    if (!order) throw new Error('سفارش یافت نشد.');
    if (order.status === OrderStatus.DELIVERED) {
      throw new Error('سفارش تحویل‌شده قابل لغو نیست.');
    }

    const now = new Date().toISOString();
    const updated: Order = {
      ...order,
      status: OrderStatus.CANCELLED,
      cancellationReason: reason.trim(),
      cancelledAt: cancelDateIso,
      history: [
        ...order.history,
        {
          id: createId('hist'),
          timestamp: now,
          fromStatus: order.status,
          toStatus: OrderStatus.CANCELLED,
          note: `لغو سفارش: ${reason.trim()}`,
        },
      ],
      updatedAt: now,
    };
    await idbPut(this.mode, 'orders', updated);
    await this.logAudit('CANCEL_ORDER', 'orders', updated.id, `لغو سفارش ${updated.orderNumber}: ${reason.trim()}`);
    return updated;
  }

  async deleteOrder(orderId: string): Promise<void> {
    const [order, payments] = await Promise.all([
      idbGetById<Order>(this.mode, 'orders', orderId),
      idbGetAll<Payment>(this.mode, 'payments'),
    ]);
    if (!order) return;
    const hasPayments = payments.some((p) => p.orderId === orderId);
    if (hasPayments || order.status === OrderStatus.DELIVERED || order.snapshot) {
      throw new Error('حذف سخت سفارش دارای سابقه مالی، Snapshot یا وضعیت تحویل‌شده ممنوع است.');
    }
    await idbDelete(this.mode, 'orders', orderId);
  }

  // Payments (No hard-deletes; voiding preserves audit record)
  async registerPayment(input: {
    orderId: string;
    paymentDate: string;
    amountRials: string;
    type: PaymentType;
    method: Payment['method'];
    referenceCode: string;
    notes: string;
  }): Promise<Payment> {
    if (input.type === PaymentType.VOID) {
      throw new Error('برای ابطال پرداخت از دکمه ابطال روی تراکنش مربوطه استفاده کنید.');
    }
    const order = await idbGetById<Order>(this.mode, 'orders', input.orderId);
    if (!order) throw new Error('سفارش یافت نشد.');
    if (d(input.amountRials).lte(0)) {
      throw new Error('مبلغ پرداخت باید بزرگ‌تر از صفر باشد.');
    }

    const payment: Payment = {
      id: createId('pay'),
      orderId: order.id,
      customerId: order.customerId,
      paymentDate: input.paymentDate,
      amountRials: d(input.amountRials).toFixed(),
      type: input.type,
      method: input.method,
      referenceCode: input.referenceCode.trim(),
      notes: input.notes.trim(),
      isVoided: false,
      createdAt: new Date().toISOString(),
    };
    await idbPut(this.mode, 'payments', payment);
    return payment;
  }

  async voidPayment(paymentId: string, reason: string): Promise<Payment> {
    if (!reason || !reason.trim()) {
      throw new Error('ثبت علت ابطال پرداخت الزامی است.');
    }
    const payment = await idbGetById<Payment>(this.mode, 'payments', paymentId);
    if (!payment) throw new Error('تراکنش پرداخت یافت نشد.');
    if (payment.isVoided) throw new Error('این تراکنش قبلاً ابطال شده است.');
    if (payment.type === PaymentType.REFUND) {
      throw new Error('تراکنش برگشت وجه را نمی‌توان ابطال کرد؛ در صورت نیاز پرداخت جدید ثبت کنید.');
    }

    const now = new Date().toISOString();
    const voided: Payment = {
      ...payment,
      isVoided: true,
      voidReason: reason.trim(),
      voidedAt: now,
    };
    await idbPut(this.mode, 'payments', voided);
    await this.logAudit('VOID_PAYMENT', 'payments', payment.id, `ابطال تراکنش به مبلغ ${payment.amountRials} ریال: ${reason.trim()}`);
    return voided;
  }

  async getOrderPaymentSummary(orderId: string) {
    const [order, allPayments] = await Promise.all([
      idbGetById<Order>(this.mode, 'orders', orderId),
      idbGetAll<Payment>(this.mode, 'payments'),
    ]);
    if (!order) throw new Error('سفارش یافت نشد.');
    const orderPayments = allPayments.filter((p) => p.orderId === orderId);
    return summarizeOrderPayments(order.totalAmountRials, orderPayments);
  }

  // Expenses
  async saveExpense(input: Omit<WorkshopExpense, 'id' | 'createdAt'> & { id?: string }): Promise<WorkshopExpense> {
    const existing = input.id ? await idbGetById<WorkshopExpense>(this.mode, 'expenses', input.id) : undefined;
    const expense: WorkshopExpense = {
      ...input,
      id: input.id ?? createId('exp'),
      amountRials: d(input.amountRials).toFixed(),
      description: input.description.trim(),
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    await idbPut(this.mode, 'expenses', expense);
    return expense;
  }

  async deleteExpense(id: string): Promise<void> {
    await idbDelete(this.mode, 'expenses', id);
  }

  // Cost presets
  async saveCostPreset(preset: Omit<CostPreset, 'id' | 'createdAt'> & { id?: string }): Promise<CostPreset> {
    const existing = preset.id ? await idbGetById<CostPreset>(this.mode, 'costPresets', preset.id) : undefined;
    const item: CostPreset = {
      ...preset,
      id: preset.id ?? createId('preset'),
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    await idbPut(this.mode, 'costPresets', item);
    return item;
  }

  // Backup & Restore with integrity validation and atomic replacement
  async createBackupPayload(): Promise<BackupPayload> {
    const data = await this.loadAll();
    const exportedAt = new Date().toISOString();
    const updatedSettings = { ...data.settings, lastBackupAt: exportedAt };
    const payloadData = { ...data, settings: updatedSettings };
    const checksum = computeChecksum(JSON.stringify(payloadData));
    await idbPut(this.mode, 'settings', {
      ...updatedSettings,
      lastBackupChecksum: checksum,
    });
    await this.logAudit(
      'EXPORT_BACKUP',
      'settings',
      updatedSettings.id,
      `تهیه نسخه پشتیبان کامل (کلید پشتیبانی: ${checksum})`
    );
    return {
      schemaVersion: 1,
      app: 'SHIRINIYAR',
      exportedAt,
      checksum,
      data: payloadData,
    };
  }

  async restoreBackupPayload(raw: unknown): Promise<void> {
    if (!raw || typeof raw !== 'object') {
      throw new Error('ساختار فایل پشتیبان نامعتبر است.');
    }
    const candidate = raw as Partial<BackupPayload>;
    if (candidate.app !== 'SHIRINIYAR' || candidate.schemaVersion !== 1 || !candidate.data) {
      throw new Error('فایل انتخاب‌شده متعلق به سامانه شیرینی‌یار نیست یا نسخه آن پشتیبانی نمی‌شود.');
    }

    const requiredArrays: Array<keyof BackupPayload['data']> = [
      'customers',
      'materials',
      'purchases',
      'products',
      'recipes',
      'orders',
      'payments',
      'expenses',
      'costPresets',
      'auditLogs',
    ];
    for (const key of requiredArrays) {
      if (!Array.isArray(candidate.data[key])) {
        throw new Error(`فایل پشتیبان ناقص است: بخش ${key} یافت نشد.`);
      }
    }
    if (!candidate.data.settings || typeof candidate.data.settings !== 'object') {
      throw new Error('فایل پشتیبان ناقص است: تنظیمات کارگاه یافت نشد.');
    }

    const expectedChecksum = computeChecksum(JSON.stringify(candidate.data));
    if (candidate.checksum !== expectedChecksum) {
      throw new Error('فایل پشتیبان دستکاری شده یا آسیب دیده است (عدم تطابق Checksum).');
    }

    await idbReplaceAllAtomic(this.mode, {
      settings: [{ ...candidate.data.settings, id: 'workshop_settings' }],
      customers: candidate.data.customers,
      materials: candidate.data.materials,
      purchases: candidate.data.purchases,
      stockAdjustments: candidate.data.stockAdjustments ?? [],
      products: candidate.data.products,
      recipes: candidate.data.recipes,
      orders: candidate.data.orders,
      payments: candidate.data.payments,
      expenses: candidate.data.expenses,
      costPresets: candidate.data.costPresets,
      auditLogs: candidate.data.auditLogs,
    });

    await this.logAudit('RESTORE_BACKUP', 'settings', 'workshop_settings', 'بازیابی کامل نسخه پشتیبان');
  }

  /**
   * Safely merges a pulled Firestore cloud snapshot into local IndexedDB
   * while preserving local-only auth hashes, staff passwords, and base64 logo.
   */
  async applyPulledCloudData(pulled: {
    settingsPatch: Partial<WorkshopSettings> | null;
    customers: Customer[];
    materials: Material[];
    purchases: MaterialPurchase[];
    stockAdjustments: StockAdjustment[];
    products: Product[];
    recipes: Recipe[];
    orders: Order[];
    payments: Payment[];
    expenses: WorkshopExpense[];
    costPresets: CostPreset[];
    auditLogs: AuditLogEntry[];
  }): Promise<void> {
    const localSettings = await this.loadSettingsOnly();
    const mergedSettings: WorkshopSettings = {
      ...localSettings,
      ...(pulled.settingsPatch
        ? Object.fromEntries(
            Object.entries(pulled.settingsPatch).filter(([, v]) => v !== undefined)
          )
        : {}),
      id: 'workshop_settings',
      updatedAt: new Date().toISOString(),
    };

    await idbReplaceAllAtomic(this.mode, {
      settings: [mergedSettings],
      customers: pulled.customers,
      materials: pulled.materials,
      purchases: pulled.purchases,
      stockAdjustments: pulled.stockAdjustments,
      products: pulled.products,
      recipes: pulled.recipes,
      orders: pulled.orders,
      payments: pulled.payments,
      expenses: pulled.expenses,
      costPresets: pulled.costPresets,
      auditLogs: pulled.auditLogs,
    });
  }
}
