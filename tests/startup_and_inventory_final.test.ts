import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { WorkshopRepository } from '../src/data/repositories/workshopRepository.ts';
import { clearMemoryStoresForTests, idbGetAllStores } from '../src/data/local/indexedDb.ts';
import {
  MaterialPriceMethod,
  OrderStatus,
  PaymentType,
  UnitType,
  WorkspaceMode,
} from '../src/types/domain.ts';
import {
  analyzeDashboardLowStock,
  calculateOrderThreeProfits,
  estimatePurchaseSuggestions,
  getUnitLabelFa,
} from '../src/lib/finance/index.ts';
import { verifyPassword } from '../src/services/authService.ts';
import { DEFAULT_ADMIN_PASSWORD } from '../src/services/rbacService.ts';

test('Startup optimization: single-transaction store load, settingsOnly fast boot, and code-splitting hygiene', async () => {
  clearMemoryStoresForTests();

  const repo = new WorkshopRepository(WorkspaceMode.REAL);
  const fastSettings = await repo.loadSettingsOnly();
  assert.ok(fastSettings.adminPasswordHash);
  assert.ok(fastSettings.adminPasswordSalt);
  const matchesDefault = await verifyPassword(
    DEFAULT_ADMIN_PASSWORD,
    fastSettings.adminPasswordHash,
    fastSettings.adminPasswordSalt
  );
  assert.equal(matchesDefault, true);

  const allStores = await idbGetAllStores(WorkspaceMode.REAL);
  const expectedKeys = [
    'settings',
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
  for (const key of expectedKeys) {
    assert.ok(Array.isArray(allStores[key as keyof typeof allStores]), `Missing store ${key}`);
  }
  assert.equal(allStores.settings.length, 1);

  // Code-splitting & mobile startup hygiene checks
  const root = process.cwd();
  const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  const chartsSrc = fs.readFileSync(path.join(root, 'src/components/Charts.tsx'), 'utf8');
  const weeklyChartSrc = fs.readFileSync(
    path.join(root, 'src/components/WeeklyOrdersChart.tsx'),
    'utf8'
  );
  const dashboardSrc = fs.readFileSync(
    path.join(root, 'src/modules/dashboard/DashboardPage.tsx'),
    'utf8'
  );
  const contextSrc = fs.readFileSync(path.join(root, 'src/app/WorkshopContext.tsx'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const viteConfig = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');

  assert.match(appSrc, /lazy\(/);
  assert.match(appSrc, /<Suspense\b/);
  assert.doesNotMatch(chartsSrc, /from\s+['"]recharts['"]/);
  assert.match(weeklyChartSrc, /from\s+['"]recharts['"]/);
  assert.match(dashboardSrc, /React\.lazy\(/);
  assert.match(dashboardSrc, /WeeklyOrdersChart\.tsx/);
  assert.doesNotMatch(contextSrc, /^import\s+\{\s*ensureDemoDataSeeded\s*\}/m);
  assert.match(contextSrc, /import\(['"]\.\.\/models\/seedDemoData\.ts['"]\)/);
  assert.match(contextSrc, /loadSettingsOnly\(\)/);
  assert.match(indexHtml, /rel="preload"[\s\S]*Vazirmatn/);
  assert.match(viteConfig, /globIgnores:\s*\['src\/assets\/images\/\*\*'\]/);
  assert.match(viteConfig, /demo-pastry-images-cache/);
});

test('Final Inventory (materials & purchases) & Orders verification: units, guards, queue shortage, lifecycle, payments', async () => {
  clearMemoryStoresForTests();
  const repo = new WorkshopRepository(WorkspaceMode.REAL);

  // 1. Multi-unit materials: Pack -> KG -> G (cream) and KG -> G (sugar) + unused material (for delete pass)
  const cream = await repo.saveMaterial({
    name: 'خامه قنادی',
    category: 'لبنیات',
    primaryUnit: UnitType.KG,
    purchaseUnit: UnitType.PACK,
    consumptionUnit: UnitType.G,
    purchaseToPrimaryFactor: '5', // 1 pack = 5 kg
    primaryToConsumptionFactor: '1000', // 1 kg = 1000 g
    minimumStock: '4',
    currentStock: '0',
    notes: '',
    active: true,
  });

  const unusedMat = await repo.saveMaterial({
    name: 'رنگ خوراکی تست',
    category: 'افزودنی',
    primaryUnit: UnitType.PCS,
    purchaseUnit: UnitType.PCS,
    consumptionUnit: UnitType.PCS,
    purchaseToPrimaryFactor: '1',
    primaryToConsumptionFactor: '1',
    minimumStock: '1',
    currentStock: '0',
    notes: '',
    active: true,
  });

  // Delete unused material succeeds
  await repo.deleteMaterial(unusedMat.id);
  let snapshot = await repo.loadAll();
  assert.equal(snapshot.materials.length, 1);

  // Purchase 2 packs of cream = 10 kg primary stock for 14,000,000 Rials
  await repo.registerPurchase({
    materialId: cream.id,
    purchaseDate: '2026-12-20',
    supplier: 'لبنیات مرکزی',
    quantity: '2',
    unit: UnitType.PACK,
    totalAmountRials: '14000000',
    notes: 'خرید تست',
  });

  snapshot = await repo.loadAll();
  assert.equal(snapshot.materials[0].currentStock, '10');
  assert.equal(snapshot.purchases[0].unitPriceInPrimaryUnitRials, '1400000');

  // Cannot delete material with purchase history
  await assert.rejects(() => repo.deleteMaterial(cream.id));

  // Create product & recipe consuming 1,500 g cream per cake (6 cakes = 9 kg demand, leaves 1 kg < 4 kg minStock)
  const customer = await repo.saveCustomer({
    name: 'مشتری نهایی',
    phone: '09123334455',
    address: 'اصفهان',
    notes: '',
  });
  const cake = await repo.saveProduct({
    name: 'کیک خامه‌ای نهایی',
    imageUrl: '',
    category: 'کیک',
    description: '',
    weightGrams: '2000',
    yieldCount: 1,
    active: true,
    suggestedPriceRials: '12000000',
  });
  const recipe = await repo.saveRecipeVersion({
    productId: cake.id,
    title: 'نسخه نهایی',
    notes: '',
    yieldCount: 1,
    bakingWeightLossPercent: '0',
    items: [{ id: 'ri_cream', materialId: cream.id, quantity: '1500', unit: UnitType.G }],
  });

  // Delete draft order allowed before snapshot/payments
  const draftOrder = await repo.saveOrder({
    customerId: customer.id,
    orderDate: '2026-12-21',
    deliveryDate: '2026-12-25',
    notes: 'پیش‌نویس',
    status: OrderStatus.DRAFT,
    items: [
      {
        id: 'oi_draft',
        productId: cake.id,
        productName: cake.name,
        recipeId: recipe.id,
        recipeVersion: 1,
        quantity: 1,
        unitSellingPriceRials: '12000000',
        lineTotalRials: '12000000',
      },
    ],
    discountRials: '0',
    deliveryFeeRials: '0',
    commissionRials: '0',
  });
  await repo.deleteOrder(draftOrder.id);

  // Create real multi-item order and check gross - discount + delivery math
  const order = await repo.saveOrder({
    customerId: customer.id,
    orderDate: '2026-12-22',
    deliveryDate: '2026-12-27',
    notes: 'تحویل ظهر',
    items: [
      {
        id: 'oi_1',
        productId: cake.id,
        productName: cake.name,
        recipeId: recipe.id,
        recipeVersion: 1,
        quantity: 4,
        unitSellingPriceRials: '12000000',
        lineTotalRials: '48000000',
      },
      {
        id: 'oi_2',
        productId: cake.id,
        productName: cake.name,
        recipeId: recipe.id,
        recipeVersion: 1,
        quantity: 2,
        unitSellingPriceRials: '12000000',
        lineTotalRials: '24000000',
      },
    ],
    discountRials: '2000000',
    deliveryFeeRials: '500000',
    commissionRials: '0',
  });
  // 48M + 24M - 2M + 0.5M = 70.5M
  assert.equal(order.totalAmountRials, '70500000');

  // Confirm with Snapshot and verify queue shortage & purchase estimation consistency
  const confirmed = await repo.confirmOrderWithSnapshot(order.id, '500000');
  assert.equal(confirmed.status, OrderStatus.CONFIRMED);
  assert.ok(confirmed.snapshot);

  snapshot = await repo.loadAll();
  const estimation = estimatePurchaseSuggestions({
    orders: snapshot.orders,
    products: snapshot.products,
    recipes: snapshot.recipes,
    materials: snapshot.materials,
    purchases: snapshot.purchases,
    priceMethod: MaterialPriceMethod.WEIGHTED_AVERAGE,
    includeMinimumStockBuffer: true,
  });
  const lowStock = analyzeDashboardLowStock({
    orders: snapshot.orders,
    products: snapshot.products,
    recipes: snapshot.recipes,
    materials: snapshot.materials,
    purchases: snapshot.purchases,
    priceMethod: MaterialPriceMethod.WEIGHTED_AVERAGE,
    getUnitLabelFa,
  });

  // Need: 6 cakes * 1.5 kg = 9 kg demand + 4 kg minimum = 13 kg total target; stock is 10 kg => shortage 3 kg (0.6 pack)
  assert.equal(estimation.suggestions.length, 1);
  assert.equal(estimation.suggestions[0].requiredForQueuePrimary, '9');
  assert.equal(estimation.suggestions[0].recommendedBuyPrimary, '3');
  assert.equal(estimation.suggestions[0].recommendedBuyPurchaseUnit, '0.6');
  assert.equal(estimation.suggestions[0].priority, 'BUFFER');
  assert.equal(lowStock.length, 1);
  assert.equal(lowStock[0].committedPrimary, '9');
  assert.equal(lowStock[0].afterQueuePrimary, '1');
  assert.equal(lowStock[0].totalNeedWithOrdersPrimary, '3');

  // Cannot use updateOrderStatus to bypass cancelOrder reason requirement
  await assert.rejects(() => repo.updateOrderStatus(order.id, OrderStatus.CANCELLED));

  // Walk full status lifecycle to DELIVERED
  await repo.updateOrderStatus(order.id, OrderStatus.IN_PRODUCTION, 'شروع تولید');
  await repo.updateOrderStatus(order.id, OrderStatus.READY_FOR_DELIVERY, 'آماده تحویل');
  const delivered = await repo.updateOrderStatus(order.id, OrderStatus.DELIVERED, 'تحویل به مشتری');
  assert.equal(delivered.status, OrderStatus.DELIVERED);
  assert.equal(delivered.history.length, 5);

  // Delivered order cannot be deleted or cancelled
  await assert.rejects(() => repo.deleteOrder(order.id));
  await assert.rejects(() => repo.cancelOrder(order.id, 'تست لغو'));

  // Partial payment + void exclusion + final profit realized on delivered order
  await repo.registerPayment({
    orderId: order.id,
    paymentDate: '2026-12-22',
    amountRials: '30000000',
    type: PaymentType.DEPOSIT,
    method: 'TRANSFER',
    referenceCode: 'REF-1',
    notes: 'بیعانه',
  });
  const mistaken = await repo.registerPayment({
    orderId: order.id,
    paymentDate: '2026-12-23',
    amountRials: '10000000',
    type: PaymentType.PAYMENT,
    method: 'CARD',
    referenceCode: 'REF-2',
    notes: 'ثبت اشتباه',
  });
  await repo.voidPayment(mistaken.id, 'تکراری');

  const paySummary = await repo.getOrderPaymentSummary(order.id);
  assert.equal(paySummary.netCollectedRials, '30000000');
  assert.equal(paySummary.remainingBalanceRials, '40500000');
  assert.equal(paySummary.voidedTotalRials, '10000000');

  const profits = calculateOrderThreeProfits(delivered, paySummary.netCollectedRials);
  assert.ok(profits.finalProfitRials !== null);
  assert.equal(profits.projectedProfitRials, profits.finalProfitRials);
});
