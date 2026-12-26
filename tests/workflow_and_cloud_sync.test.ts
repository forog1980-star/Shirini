import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { WorkshopRepository } from '../src/data/repositories/workshopRepository.ts';
import { clearMemoryStoresForTests } from '../src/data/local/indexedDb.ts';
import {
  OrderStatus,
  StockAdjustmentType,
  UnitType,
  WorkspaceMode,
} from '../src/types/domain.ts';
import { buildDailyPrepSheet } from '../src/lib/finance/index.ts';

test('Auto-deduct inventory ONLY on DELIVERED (idempotent), stocktake/waste logs, quick sale, and daily prep sheet', async () => {
  clearMemoryStoresForTests();
  const repo = new WorkshopRepository(WorkspaceMode.REAL);

  const flour = await repo.saveMaterial({
    name: 'آرد مخصوص',
    category: 'آرد',
    primaryUnit: UnitType.KG,
    purchaseUnit: UnitType.KG,
    consumptionUnit: UnitType.G,
    purchaseToPrimaryFactor: '1',
    primaryToConsumptionFactor: '1000',
    minimumStock: '2',
    currentStock: '0',
    notes: '',
    active: true,
  });

  await repo.registerPurchase({
    materialId: flour.id,
    purchaseDate: '2026-12-20',
    supplier: 'آسیاب',
    quantity: '10',
    unit: UnitType.KG,
    totalAmountRials: '5000000',
    notes: '',
  });

  const cake = await repo.saveProduct({
    name: 'کیک اسفنجی',
    imageUrl: '',
    category: 'کیک',
    description: '',
    weightGrams: '1000',
    yieldCount: 1,
    active: true,
    suggestedPriceRials: '8000000',
  });
  const recipe = await repo.saveRecipeVersion({
    productId: cake.id,
    title: 'نسخه ۱',
    notes: '',
    yieldCount: 1,
    bakingWeightLossPercent: '0',
    items: [{ id: 'ri_1', materialId: flour.id, quantity: '500', unit: UnitType.G }],
  });
  const customer = await repo.saveCustomer({
    name: 'مریم رضایی',
    phone: '09121112233',
    address: 'تهران',
    notes: '',
  });

  // Order of 4 cakes => requires 2 kg flour
  const order = await repo.saveOrder({
    customerId: customer.id,
    orderDate: '2026-12-24',
    deliveryDate: '2026-12-25',
    notes: '',
    items: [
      {
        id: 'oi_1',
        productId: cake.id,
        productName: cake.name,
        recipeId: recipe.id,
        recipeVersion: 1,
        quantity: 4,
        unitSellingPriceRials: '8000000',
        lineTotalRials: '32000000',
      },
    ],
    discountRials: '0',
    deliveryFeeRials: '0',
    commissionRials: '0',
  });

  // Before DELIVERED: stock MUST remain 10 kg
  await repo.confirmOrderWithSnapshot(order.id);
  await repo.updateOrderStatus(order.id, OrderStatus.IN_PRODUCTION);
  let state = await repo.loadAll();
  assert.equal(state.materials[0].currentStock, '10');

  // Daily prep sheet aggregates due IN_PRODUCTION order accurately (4 cakes, 2 kg flour)
  const prep = buildDailyPrepSheet({
    orders: state.orders,
    products: state.products,
    recipes: state.recipes,
    materials: state.materials,
    targetDateIso: '2026-12-25',
    includeOverdue: true,
  });
  assert.equal(prep.orderCount, 1);
  assert.equal(prep.productsToBake[0].totalQuantity, 4);
  assert.equal(prep.materialsNeeded[0].requiredPrimary, '2');
  assert.equal(prep.materialsNeeded[0].isShort, false);

  // Even at READY_FOR_DELIVERY, stock MUST still remain 10 kg
  await repo.updateOrderStatus(order.id, OrderStatus.READY_FOR_DELIVERY);
  state = await repo.loadAll();
  assert.equal(state.materials[0].currentStock, '10');

  // Transition to DELIVERED => deducts 2 kg (stock becomes 8 kg)
  const delivered = await repo.updateOrderStatus(order.id, OrderStatus.DELIVERED);
  assert.ok(delivered.inventoryDeductedAt);
  state = await repo.loadAll();
  assert.equal(state.materials[0].currentStock, '8');
  assert.equal(state.stockAdjustments.length, 1);
  assert.equal(state.stockAdjustments[0].type, StockAdjustmentType.ORDER_DELIVERY);
  assert.equal(state.stockAdjustments[0].deltaPrimary, '-2');

  // Re-setting DELIVERED is idempotent (never double-deducts!)
  await repo.updateOrderStatus(order.id, OrderStatus.DELIVERED);
  state = await repo.loadAll();
  assert.equal(state.materials[0].currentStock, '8');
  assert.equal(state.stockAdjustments.length, 1);

  // Quick stocktake to exact counted 7.5 kg => delta -0.5 kg
  const stocktake = await repo.recordStockAdjustment({
    materialId: flour.id,
    type: StockAdjustmentType.STOCKTAKE,
    quantity: '7.5',
    unit: UnitType.KG,
    reason: 'شمارش هفتگی',
  });
  assert.equal(stocktake.deltaPrimary, '-0.5');
  assert.equal(stocktake.newStockPrimary, '7.5');

  // Manual waste of 500 g => delta -0.5 kg (stock becomes 7 kg)
  const waste = await repo.recordStockAdjustment({
    materialId: flour.id,
    type: StockAdjustmentType.WASTE,
    quantity: '500',
    unit: UnitType.G,
    reason: 'ریختن آرد',
  });
  assert.equal(waste.deltaPrimary, '-0.5');
  assert.equal(waste.newStockPrimary, '7');

  // Quick walk-in sale of 2 cakes => deducts 1 kg (stock becomes 6 kg), creates DELIVERED order & full payment
  const qs = await repo.registerQuickSale({
    items: [{ productId: cake.id, quantity: 2 }],
    paymentMethod: 'CASH',
  });
  assert.equal(qs.order.status, OrderStatus.DELIVERED);
  assert.equal(qs.order.isQuickSale, true);
  assert.equal(qs.payment.amountRials, '16000000');
  state = await repo.loadAll();
  assert.equal(state.materials[0].currentStock, '6');

  // Backup/restore preserves stockAdjustments cleanly
  const backup = await repo.createBackupPayload();
  assert.equal(backup.data.stockAdjustments?.length, 4);
});

test('Firebase blueprint, Firestore rules hardening, and CloudSync secret stripping', () => {
  const root = process.cwd();
  const blueprint = JSON.parse(fs.readFileSync(path.join(root, 'firebase-blueprint.json'), 'utf8'));
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  const syncSrc = fs.readFileSync(path.join(root, 'src/services/cloudSyncService.ts'), 'utf8');

  assert.ok(blueprint.firestore['/users/{userId}']);
  assert.ok(blueprint.firestore['/workshops/{workshopId}']);
  assert.ok(blueprint.firestore['/workshops/{workshopId}/stockAdjustments/{docId}']);
  assert.ok(blueprint.firestore['/workshops/{workshopId}/orders/{docId}']);

  // Core security rules assertions
  assert.match(rules, /rules_version = '2'/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /forog1980@gmail\.com/);
  assert.doesNotMatch(rules, /allow list:\s*if isSignedIn\(\);/);
  assert.match(rules, /isValidId\(/);
  assert.match(rules, /request\.time/);

  // Ensure cloud sync never pushes adminPasswordHash or base64 logo
  assert.doesNotMatch(syncSrc, /adminPasswordHash/);
  assert.doesNotMatch(syncSrc, /logoDataUrl/);
});
