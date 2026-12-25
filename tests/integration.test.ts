import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkshopRepository } from '../src/data/repositories/workshopRepository.ts';
import { clearMemoryStoresForTests } from '../src/data/local/indexedDb.ts';
import {
  OrderStatus,
  PaymentType,
  UnitType,
  WorkspaceMode,
} from '../src/types/domain.ts';
import { calculateOrderThreeProfits } from '../src/lib/finance/index.ts';

test('End-to-end integration: snapshot immutability, payment voiding, delete guard, backup validation, and mode isolation', async () => {
  clearMemoryStoresForTests();

  const realRepo = new WorkshopRepository(WorkspaceMode.REAL);
  const demoRepo = new WorkshopRepository(WorkspaceMode.DEMO);

  // 1. Register customer & material in REAL workspace
  const customer = await realRepo.saveCustomer({
    name: 'زهرا محمدی',
    phone: '09120001122',
    address: 'تهران',
    notes: '',
  });

  const flour = await realRepo.saveMaterial({
    name: 'آرد قنادی',
    category: 'آرد',
    primaryUnit: UnitType.KG,
    purchaseUnit: UnitType.KG,
    consumptionUnit: UnitType.G,
    purchaseToPrimaryFactor: '1',
    primaryToConsumptionFactor: '1000',
    minimumStock: '5',
    currentStock: '0',
    notes: '',
    active: true,
  });

  // 2. Purchase 10 kg flour = 5,000,000 Rials (500 Rials/g)
  await realRepo.registerPurchase({
    materialId: flour.id,
    purchaseDate: '2026-03-25',
    supplier: 'بهار',
    quantity: '10',
    unit: UnitType.KG,
    totalAmountRials: '5000000',
    notes: '',
  });

  // 3. Create product & recipe v1 consuming 250g flour (= 125,000 Rials)
  const cake = await realRepo.saveProduct({
    name: 'کیک تست',
    imageUrl: '',
    category: 'کیک',
    description: '',
    weightGrams: '500',
    yieldCount: 1,
    active: true,
    suggestedPriceRials: '5000000',
  });

  const recipeV1 = await realRepo.saveRecipeVersion({
    productId: cake.id,
    title: 'نسخه ۱',
    notes: '',
    yieldCount: 1,
    bakingWeightLossPercent: '5',
    items: [{ id: 'ri_1', materialId: flour.id, quantity: '250', unit: UnitType.G }],
  });

  // 4. Register order & confirm with immutable Snapshot
  const order = await realRepo.saveOrder({
    customerId: customer.id,
    orderDate: '2026-03-25',
    deliveryDate: '2026-03-26',
    notes: 'فوری',
    items: [
      {
        id: 'oi_1',
        productId: cake.id,
        productName: cake.name,
        recipeId: recipeV1.id,
        recipeVersion: 1,
        quantity: 2,
        unitSellingPriceRials: '5000000',
        lineTotalRials: '10000000',
      },
    ],
    discountRials: '0',
    deliveryFeeRials: '0',
    commissionRials: '0',
  });

  const confirmed = await realRepo.confirmOrderWithSnapshot(order.id, '200000');
  assert.ok(confirmed.snapshot);
  // 2 cakes * 250g * 500 Rials/g = 250,000 Rials materials cost
  assert.equal(confirmed.snapshot.costBreakdown.materialsCostRials, '250000');
  const lockedProjectedProfit = confirmed.snapshot.projectedProfitRials;

  // 5. Register much higher new purchase price & Recipe v2 -> Snapshot MUST NOT change!
  await realRepo.registerPurchase({
    materialId: flour.id,
    purchaseDate: '2026-04-01',
    supplier: 'گران‌فروش',
    quantity: '10',
    unit: UnitType.KG,
    totalAmountRials: '20000000',
    notes: '',
  });
  await realRepo.saveRecipeVersion({
    productId: cake.id,
    title: 'نسخه ۲',
    notes: '',
    yieldCount: 1,
    bakingWeightLossPercent: '5',
    items: [{ id: 'ri_2', materialId: flour.id, quantity: '600', unit: UnitType.G }],
  });

  const reloadedAfterPriceChange = (await realRepo.loadAll()).orders.find((o) => o.id === order.id);
  assert.equal(reloadedAfterPriceChange?.snapshot?.costBreakdown.materialsCostRials, '250000');
  assert.equal(reloadedAfterPriceChange?.snapshot?.projectedProfitRials, lockedProjectedProfit);

  // 6. Register deposit, register erroneous payment & void it, verify balance & realized profit
  await realRepo.registerPayment({
    orderId: order.id,
    paymentDate: '2026-03-25',
    amountRials: '4000000',
    type: PaymentType.DEPOSIT,
    method: 'CARD',
    referenceCode: '111',
    notes: '',
  });
  const wrongPay = await realRepo.registerPayment({
    orderId: order.id,
    paymentDate: '2026-03-25',
    amountRials: '6000000',
    type: PaymentType.PAYMENT,
    method: 'CARD',
    referenceCode: '222',
    notes: '',
  });
  await realRepo.voidPayment(wrongPay.id, 'مبلغ اشتباه');

  const paySummary = await realRepo.getOrderPaymentSummary(order.id);
  assert.equal(paySummary.netCollectedRials, '4000000');
  assert.equal(paySummary.remainingBalanceRials, '6000000');
  assert.equal(paySummary.voidedTotalRials, '6000000');

  const threeProfits = calculateOrderThreeProfits(reloadedAfterPriceChange!, paySummary.netCollectedRials);
  assert.equal(threeProfits.projectedProfitRials, lockedProjectedProfit);
  assert.equal(threeProfits.finalProfitRials, null); // Not delivered yet

  // 7. Hard-delete on confirmed/paid order must throw
  await assert.rejects(() => realRepo.deleteOrder(order.id));

  // 8. Cancel order requires reason
  await assert.rejects(() => realRepo.cancelOrder(order.id, ''));
  const cancelled = await realRepo.cancelOrder(order.id, 'انصراف مشتری', '2026-03-26');
  assert.equal(cancelled.status, OrderStatus.CANCELLED);

  // 9. Demo workspace remains strictly isolated from Real workspace
  const demoState = await demoRepo.loadAll();
  assert.equal(demoState.customers.length, 0);

  // 10. Backup & Restore with tamper check
  const backup = await realRepo.createBackupPayload();
  const tampered = { ...backup, checksum: 'deadbeef' };
  await assert.rejects(() => demoRepo.restoreBackupPayload(tampered));
  await demoRepo.restoreBackupPayload(backup);
  const restoredDemo = await demoRepo.loadAll();
  assert.equal(restoredDemo.customers.length, 1);
  assert.equal(restoredDemo.orders.length, 1);
});
