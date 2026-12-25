import test from 'node:test';
import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import { WorkshopRepository } from '../src/data/repositories/workshopRepository.ts';
import { clearMemoryStoresForTests, idbGetAll } from '../src/data/local/indexedDb.ts';
import { ensureDemoDataSeeded } from '../src/models/seedDemoData.ts';
import {
  CurrencyDisplay,
  MaterialPriceMethod,
  Order,
  OrderStatus,
  OverheadMethod,
  PaymentType,
  PriceRoundingStep,
  PricingMethod,
  UnitType,
  WorkspaceMode,
} from '../src/types/domain.ts';
import {
  buildOrderSnapshot,
  calculateOrderThreeProfits,
  calculatePricingProposal,
  calculateProductionCost,
  createDefaultLaborActivities,
  formatMoney,
  summarizeOrderPayments,
} from '../src/lib/finance/index.ts';
import {
  formatJalaliDate,
  getJalaliMonthDays,
  isLeapJalaliYear,
  jalaliToIso,
  parseJalaliInputToIso,
} from '../src/lib/dates/jalali.ts';
import {
  MODE_STORAGE_KEY,
  REAL_SESSION_AUTH_KEY,
  SESSION_AUTH_KEY,
  StorageLike,
  readInitialWorkspaceState,
  transitionEnterDemoStorage,
  transitionLogoutStorage,
  transitionWorkspaceModeStorage,
} from '../src/app/WorkshopContext.tsx';
import { hashPassword, verifyPassword } from '../src/services/authService.ts';

test('Audit 6: Multi-product order snapshot, selling expenses, and 3-way profit separation', async () => {
  clearMemoryStoresForTests();
  const repo = new WorkshopRepository(WorkspaceMode.REAL);

  const cust = await repo.saveCustomer({
    name: 'مشتری چندمحصولی',
    phone: '09121112233',
    address: 'تهران',
    notes: '',
  });

  const flour = await repo.saveMaterial({
    name: 'آرد',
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

  const chocolate = await repo.saveMaterial({
    name: 'شکلات',
    category: 'شکلات',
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

  // 10 kg flour = 5,000,000 Rials -> 500 Rials/g
  await repo.registerPurchase({
    materialId: flour.id,
    purchaseDate: '2026-03-21',
    supplier: 'الف',
    quantity: '10',
    unit: UnitType.KG,
    totalAmountRials: '5000000',
    notes: '',
  });

  // 2 kg chocolate = 8,000,000 Rials -> 4,000 Rials/g
  await repo.registerPurchase({
    materialId: chocolate.id,
    purchaseDate: '2026-03-21',
    supplier: 'ب',
    quantity: '2',
    unit: UnitType.KG,
    totalAmountRials: '8000000',
    notes: '',
  });

  const p1 = await repo.saveProduct({
    name: 'کوکی شکلاتی',
    imageUrl: '',
    category: 'شیرینی خشک',
    description: '',
    weightGrams: '500',
    yieldCount: 1,
    active: true,
    suggestedPriceRials: '3000000',
  });
  const r1 = await repo.saveRecipeVersion({
    productId: p1.id,
    title: 'نسخه ۱ کوکی',
    notes: '',
    yieldCount: 1,
    bakingWeightLossPercent: '5',
    items: [
      { id: 'i1', materialId: flour.id, quantity: '250', unit: UnitType.G }, // 125,000
      { id: 'i2', materialId: chocolate.id, quantity: '100', unit: UnitType.G }, // 400,000 -> total 525,000 / unit
    ],
  });

  const p2 = await repo.saveProduct({
    name: 'کیک عصرانه',
    imageUrl: '',
    category: 'کیک',
    description: '',
    weightGrams: '1000',
    yieldCount: 2,
    active: true,
    suggestedPriceRials: '4000000',
  });
  const r2 = await repo.saveRecipeVersion({
    productId: p2.id,
    title: 'نسخه ۱ کیک',
    notes: '',
    yieldCount: 2,
    bakingWeightLossPercent: '10',
    items: [
      { id: 'i3', materialId: flour.id, quantity: '400', unit: UnitType.G }, // 200,000 for 2 units -> 100,000 / unit
    ],
  });

  // Order: 2 x Cookie (6,000,000) + 1 x Cake (4,000,000) = 10,000,000 gross
  // Discount 500,000, Delivery 300,000, Commission 200,000 -> totalAmount = 9,800,000
  const order = await repo.saveOrder({
    customerId: cust.id,
    orderDate: '2026-03-22',
    deliveryDate: '2026-03-23',
    notes: '',
    items: [
      {
        id: 'oi1',
        productId: p1.id,
        productName: p1.name,
        recipeId: r1.id,
        recipeVersion: 1,
        quantity: 2,
        unitSellingPriceRials: '3000000',
        lineTotalRials: '6000000',
      },
      {
        id: 'oi2',
        productId: p2.id,
        productName: p2.name,
        recipeId: r2.id,
        recipeVersion: 1,
        quantity: 1,
        unitSellingPriceRials: '4000000',
        lineTotalRials: '4000000',
      },
    ],
    discountRials: '500000',
    deliveryFeeRials: '300000',
    commissionRials: '200000',
  });

  assert.equal(order.totalAmountRials, '9800000');

  // Materials cost: 2 * 525,000 + 1 * 100,000 = 1,150,000 Rials
  const confirmed = await repo.confirmOrderWithSnapshot(order.id, '350000');
  assert.ok(confirmed.snapshot);
  assert.equal(confirmed.snapshot.costBreakdown.materialsCostRials, '1150000');
  // Net revenue = 10,000,000 - 500,000 - 200,000 = 9,300,000
  assert.equal(confirmed.snapshot.netRevenueRials, '9300000');

  // Register deposit of 5,000,000 and deliver order with actual cost
  await repo.registerPayment({
    orderId: confirmed.id,
    paymentDate: '2026-03-22',
    amountRials: '5000000',
    type: PaymentType.DEPOSIT,
    method: 'TRANSFER',
    referenceCode: 'A1',
    notes: '',
  });
  const delivered = await repo.updateOrderStatus(confirmed.id, OrderStatus.DELIVERED, 'تحویل');
  const withActual = await repo.saveOrder({
    ...delivered,
    actualProductionCostRials: '4000000',
  });

  const paySum = await repo.getOrderPaymentSummary(withActual.id);
  const p3 = calculateOrderThreeProfits(withActual, paySum.netCollectedRials);
  assert.equal(p3.projectedProfitRials, confirmed.snapshot.projectedProfitRials);
  // Final profit = 9,300,000 - 4,000,000 = 5,300,000
  assert.equal(p3.finalProfitRials, '5300000');
  // Realized profit (cash 5,000,000 - (actual 4,000,000 + commission 200,000)) = 800,000
  assert.equal(p3.realizedProfitRials, '800000');
});

test('Audit 13: Jalali leap years and Rial/Toman formatting', () => {
  // 1403 was a Jalali leap year (Esfand had 30 days); 1404 & 1405 have 29 days
  assert.equal(isLeapJalaliYear(1403), true);
  assert.equal(getJalaliMonthDays(1403, 12), 30);
  assert.equal(isLeapJalaliYear(1404), false);
  assert.equal(getJalaliMonthDays(1404, 12), 29);

  const isoNowruz1405 = jalaliToIso(1405, 1, 1);
  assert.equal(isoNowruz1405, '2026-03-21');
  assert.equal(formatJalaliDate(isoNowruz1405), '۱۴۰۵/۰۱/۰۱');
  assert.equal(parseJalaliInputToIso('1403/12/30'), '2025-03-20');

  assert.equal(formatMoney('5000000', CurrencyDisplay.RIAL), '۵٬۰۰۰٬۰۰۰ ریال');
  assert.equal(formatMoney('5000000', CurrencyDisplay.TOMAN), '۵۰۰٬۰۰۰ تومان');
});

test('Audit 10: Backup rejects malformed structures and preserves existing data on failed restore', async () => {
  clearMemoryStoresForTests();
  const repo = new WorkshopRepository(WorkspaceMode.REAL);
  await repo.saveCustomer({
    name: 'مشتری اصلی',
    phone: '09123334455',
    address: '',
    notes: '',
  });

  const validBackup = await repo.createBackupPayload();
  const missingOrders = {
    ...validBackup,
    data: { ...validBackup.data, orders: undefined },
  };
  await assert.rejects(() => repo.restoreBackupPayload(missingOrders));

  // Existing customer must remain untouched after failed restore
  const state = await repo.loadAll();
  assert.equal(state.customers.length, 1);
  assert.equal(state.customers[0].name, 'مشتری اصلی');
});

function createMockStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

test('Fix verification: Concurrent ensureDemoDataSeeded produces exactly one SY-1001 order', async () => {
  clearMemoryStoresForTests(WorkspaceMode.DEMO);
  await Promise.all([ensureDemoDataSeeded(), ensureDemoDataSeeded(), ensureDemoDataSeeded()]);
  const orders = await idbGetAll<Order>(WorkspaceMode.DEMO, 'orders');
  const sy1001Count = orders.filter((o) => o.orderNumber === 'SY-1001').length;
  assert.equal(sy1001Count, 1);
  assert.equal(orders.length, 3);
});

test('Security Fix 1: Switching REAL -> DEMO invalidates REAL session and requires re-auth on return', () => {
  const local = createMockStorage();
  const session = createMockStorage();

  // Scenario 1: Enter DEMO directly, then switch to REAL -> must lock and require REAL auth
  transitionEnterDemoStorage(local, session);
  assert.equal(local.getItem(MODE_STORAGE_KEY), WorkspaceMode.DEMO);
  assert.equal(session.getItem(SESSION_AUTH_KEY), '1');
  assert.equal(session.getItem(REAL_SESSION_AUTH_KEY), null);

  const s1Return = transitionWorkspaceModeStorage(WorkspaceMode.REAL, local, session);
  assert.equal(s1Return.shouldLock, true);
  assert.equal(session.getItem(SESSION_AUTH_KEY), null);
  assert.equal(readInitialWorkspaceState(local, session).isAuthenticated, false);

  // Scenario 2: Login to REAL -> switch to DEMO -> REAL token MUST be deleted -> return to REAL requires login
  local.setItem(MODE_STORAGE_KEY, WorkspaceMode.REAL);
  session.setItem(SESSION_AUTH_KEY, '1');
  session.setItem(REAL_SESSION_AUTH_KEY, '1');
  assert.equal(readInitialWorkspaceState(local, session).isAuthenticated, true);

  transitionWorkspaceModeStorage(WorkspaceMode.DEMO, local, session);
  assert.equal(local.getItem(MODE_STORAGE_KEY), WorkspaceMode.DEMO);
  assert.equal(session.getItem(REAL_SESSION_AUTH_KEY), null);

  const s2Return = transitionWorkspaceModeStorage(WorkspaceMode.REAL, local, session);
  assert.equal(s2Return.shouldLock, true);
  assert.equal(session.getItem(REAL_SESSION_AUTH_KEY), null);
  assert.equal(session.getItem(SESSION_AUTH_KEY), null);
  assert.deepEqual(readInitialWorkspaceState(local, session), {
    mode: WorkspaceMode.REAL,
    isAuthenticated: false,
  });
});

test('Security Fix 1 & 3: Refresh in REAL blocks unauthorized access and lock-screen return from DEMO gates REAL', () => {
  const local = createMockStorage();
  const session = createMockStorage();

  // Scenario 3: Refresh in REAL with only DEMO session key must NOT grant REAL access
  local.setItem(MODE_STORAGE_KEY, WorkspaceMode.REAL);
  session.setItem(SESSION_AUTH_KEY, '1');
  assert.deepEqual(readInitialWorkspaceState(local, session), {
    mode: WorkspaceMode.REAL,
    isAuthenticated: false,
  });

  // Scenario 4: Lock app in DEMO, then choose REAL from AuthGate -> stays locked in REAL
  transitionEnterDemoStorage(local, session);
  transitionLogoutStorage(session);
  assert.deepEqual(readInitialWorkspaceState(local, session), {
    mode: WorkspaceMode.DEMO,
    isAuthenticated: false,
  });

  const backToReal = transitionWorkspaceModeStorage(WorkspaceMode.REAL, local, session);
  assert.equal(backToReal.shouldLock, true);
  assert.deepEqual(readInitialWorkspaceState(local, session), {
    mode: WorkspaceMode.REAL,
    isAuthenticated: false,
  });
});

test('Security Fix 2 & Data Safety: Mode switches and logout preserve REAL and DEMO stored data & password hashes', async () => {
  clearMemoryStoresForTests();
  const realRepo = new WorkshopRepository(WorkspaceMode.REAL);
  const demoRepo = new WorkshopRepository(WorkspaceMode.DEMO);

  const { hash, salt } = await hashPassword('real-pass-9876');
  const realInitial = await realRepo.loadAll();
  await realRepo.saveSettings({
    ...realInitial.settings,
    workshopName: 'کارگاه واقعی اصلی',
    adminPasswordHash: hash,
    adminPasswordSalt: salt,
  });
  await realRepo.saveCustomer({
    name: 'مشتری واقعی',
    phone: '09121234567',
    address: 'تهران',
    notes: '',
  });

  await ensureDemoDataSeeded();
  const demoBefore = await demoRepo.loadAll();
  const realBefore = await realRepo.loadAll();

  // Perform storage transitions (REAL -> DEMO -> logout -> REAL)
  const local = createMockStorage();
  const session = createMockStorage();
  local.setItem(MODE_STORAGE_KEY, WorkspaceMode.REAL);
  session.setItem(REAL_SESSION_AUTH_KEY, '1');
  transitionWorkspaceModeStorage(WorkspaceMode.DEMO, local, session);
  transitionLogoutStorage(session);
  transitionWorkspaceModeStorage(WorkspaceMode.REAL, local, session);

  const demoAfter = await demoRepo.loadAll();
  const realAfter = await realRepo.loadAll();

  assert.equal(realAfter.settings.workshopName, 'کارگاه واقعی اصلی');
  assert.equal(realAfter.settings.adminPasswordHash, realBefore.settings.adminPasswordHash);
  assert.equal(realAfter.customers.length, 1);
  assert.equal(demoAfter.orders.length, demoBefore.orders.length);
  assert.equal(demoAfter.settings.workshopName, demoBefore.settings.workshopName);
  assert.equal(
    await verifyPassword('real-pass-9876', realAfter.settings.adminPasswordHash!, realAfter.settings.adminPasswordSalt!),
    true
  );
});
