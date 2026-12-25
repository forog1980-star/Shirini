import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_PRODUCTION_QUEUE_STATUSES,
  EXTENDED_PRODUCTION_QUEUE_STATUSES,
  analyzeDashboardLowStock,
  buildCustomerAgingReport,
  buildDeliveredOrdersPnlReport,
  buildWeeklyOrdersChartSeries,
  estimatePurchaseSuggestions,
  getUnitLabelFa,
} from '../src/lib/finance/index.ts';
import { CREATOR_INFO, AboutPage } from '../src/modules/about/index.ts';
import { GuidePage } from '../src/modules/guide/index.ts';
import { buildExcelXmlString, buildOrdersExcelDataset } from '../src/services/exportService.ts';
import { hashPassword } from '../src/services/authService.ts';
import {
  ASSIGNABLE_STAFF_MODULES,
  DEFAULT_ROLE_MODULES,
  authenticateWorkshopUser,
  canAccessModule,
  createStaffSession,
} from '../src/services/rbacService.ts';
import { clearMemoryStoresForTests } from '../src/data/local/indexedDb.ts';
import { WorkshopRepository, createDefaultSettings } from '../src/data/repositories/workshopRepository.ts';
import {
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
  Product,
  Recipe,
  UnitType,
  UserRole,
  WorkspaceMode,
} from '../src/types/domain.ts';

const baseTime = '2026-04-01T08:00:00Z';

const flour: Material = {
  id: 'mat_flour',
  name: 'آرد قنادی',
  category: 'آرد',
  primaryUnit: UnitType.KG,
  purchaseUnit: UnitType.KG,
  consumptionUnit: UnitType.G,
  purchaseToPrimaryFactor: '1',
  primaryToConsumptionFactor: '1000',
  minimumStock: '5',
  currentStock: '2',
  notes: '',
  active: true,
  createdAt: baseTime,
  updatedAt: baseTime,
};

const boxes: Material = {
  id: 'mat_box',
  name: 'جعبه کیک',
  category: 'بسته‌بندی',
  primaryUnit: UnitType.PCS,
  purchaseUnit: UnitType.PACK,
  consumptionUnit: UnitType.PCS,
  purchaseToPrimaryFactor: '10', // 10 pcs per pack
  primaryToConsumptionFactor: '1',
  minimumStock: '10',
  currentStock: '30',
  notes: '',
  active: true,
  createdAt: baseTime,
  updatedAt: baseTime,
};

const purchases: MaterialPurchase[] = [
  {
    id: 'pur_flour',
    materialId: flour.id,
    purchaseDate: '2026-04-01',
    supplier: 'تامین آرد',
    quantity: '10',
    unit: UnitType.KG,
    totalAmountRials: '5000000', // 500,000 Rials per KG
    unitPriceInPurchaseUnitRials: '500000',
    unitPriceInPrimaryUnitRials: '500000',
    notes: '',
    createdAt: baseTime,
  },
  {
    id: 'pur_box',
    materialId: boxes.id,
    purchaseDate: '2026-04-01',
    supplier: 'تامین جعبه',
    quantity: '2',
    unit: UnitType.PACK,
    totalAmountRials: '2000000', // 1,000,000 Rials per PACK -> 100,000 per PCS
    unitPriceInPurchaseUnitRials: '1000000',
    unitPriceInPrimaryUnitRials: '100000',
    notes: '',
    createdAt: baseTime,
  },
];

const cakeProduct: Product = {
  id: 'prod_cake',
  name: 'کیک اسفنجی',
  imageUrl: '',
  category: 'کیک',
  description: '',
  weightGrams: '1000',
  yieldCount: 1,
  active: true,
  suggestedPriceRials: '4000000',
  defaultRecipeId: 'rec_cake',
  createdAt: baseTime,
  updatedAt: baseTime,
};

const cakeRecipe: Recipe = {
  id: 'rec_cake',
  productId: cakeProduct.id,
  version: 1,
  title: 'دستور پایه',
  notes: '',
  yieldCount: 1,
  bakingWeightLossPercent: '0',
  items: [
    { id: 'ri_1', materialId: flour.id, quantity: '1500', unit: UnitType.G }, // 1.5 kg per cake
    { id: 'ri_2', materialId: boxes.id, quantity: '1', unit: UnitType.PCS },
  ],
  isActive: true,
  createdAt: baseTime,
};

function makeOrder(id: string, orderNumber: string, status: OrderStatus, qty: number, withSnapshot: boolean): Order {
  return {
    id,
    orderNumber,
    customerId: 'cust_1',
    orderDate: '2026-04-01',
    deliveryDate: '2026-04-05',
    notes: '',
    status,
    items: [
      {
        id: `oi_${id}`,
        productId: cakeProduct.id,
        productName: cakeProduct.name,
        recipeId: cakeRecipe.id,
        recipeVersion: 1,
        quantity: qty,
        unitSellingPriceRials: '4000000',
        lineTotalRials: String(qty * 4000000),
      },
    ],
    discountRials: '0',
    deliveryFeeRials: '0',
    commissionRials: '0',
    totalAmountRials: String(qty * 4000000),
    snapshot: withSnapshot
      ? {
          capturedAt: baseTime,
          priceMethodUsed: MaterialPriceMethod.WEIGHTED_AVERAGE,
          overheadMethodUsed: OverheadMethod.FIXED_PER_ORDER,
          itemMaterials: [
            {
              orderItemId: `oi_${id}`,
              productId: cakeProduct.id,
              materialId: flour.id,
              materialName: flour.name,
              consumedQuantity: String(qty * 1500),
              consumptionUnit: UnitType.G,
              unitPriceRials: '500',
              totalCostRials: String(qty * 1500 * 500),
              priceMissing: false,
            },
            {
              orderItemId: `oi_${id}`,
              productId: cakeProduct.id,
              materialId: boxes.id,
              materialName: boxes.name,
              consumedQuantity: String(qty * 1),
              consumptionUnit: UnitType.PCS,
              unitPriceRials: '100000',
              totalCostRials: String(qty * 100000),
              priceMissing: false,
            },
          ],
          costBreakdown: {
            materialsCostRials: '0',
            directLaborCostRials: '0',
            packagingCostRials: '0',
            directCostTotalRials: '0',
            overheadCostRials: '0',
            independentWasteCostRials: '0',
            totalProductionCostRials: '0',
            effectiveOutputWeightGrams: '0',
            costPerUnitRials: '0',
            costPerKgRials: '0',
          },
          sellingCostRials: '0',
          grossSalesRials: '0',
          discountRials: '0',
          deliveryFeeRials: '0',
          commissionRials: '0',
          netRevenueRials: '0',
          projectedProfitRials: '0',
          projectedMarginPercent: '0',
        }
      : undefined,
    history: [],
    createdAt: baseTime,
    updatedAt: baseTime,
  };
}

test('Purchase estimator: calculates queue demand, unit conversion, buffer, and excludes delivered/cancelled orders', () => {
  const orders: Order[] = [
    makeOrder('o1', 'SY-1001', OrderStatus.CONFIRMED, 2, true), // 3 kg flour, 2 boxes
    makeOrder('o2', 'SY-1002', OrderStatus.IN_PRODUCTION, 4, true), // 6 kg flour, 4 boxes
    makeOrder('o3', 'SY-1003', OrderStatus.DRAFT, 2, false), // excluded in default queue
    makeOrder('o4', 'SY-1004', OrderStatus.DELIVERED, 10, true), // excluded always
    makeOrder('o5', 'SY-1005', OrderStatus.CANCELLED, 10, true), // excluded always
  ];

  // With minimum buffer ON:
  // Flour: required = 9 kg, current = 2 kg, min = 5 kg => shortfall = 7 kg (URGENT), recommended = 9 + 5 - 2 = 12 kg = 6,000,000 Rials
  // Boxes: required = 6 pcs, current = 30 pcs, min = 10 pcs => shortfall = 0, recommended = 0 (SUFFICIENT)
  const resWithBuffer = estimatePurchaseSuggestions({
    orders,
    products: [cakeProduct],
    recipes: [cakeRecipe],
    materials: [flour, boxes],
    purchases,
    priceMethod: MaterialPriceMethod.WEIGHTED_AVERAGE,
    includedStatuses: DEFAULT_PRODUCTION_QUEUE_STATUSES,
    includeMinimumStockBuffer: true,
  });

  assert.equal(resWithBuffer.queueOrdersCount, 2);
  assert.equal(resWithBuffer.urgentCount, 1);
  assert.equal(resWithBuffer.bufferCount, 0);
  assert.equal(resWithBuffer.itemsNeedingPurchaseCount, 1);
  assert.equal(resWithBuffer.totalEstimatedCostRials, '6000000');

  const flourSug = resWithBuffer.suggestions.find((s) => s.material.id === flour.id)!;
  assert.equal(flourSug.requiredForQueuePrimary, '9');
  assert.equal(flourSug.requiredForQueueConsumption, '9000');
  assert.equal(flourSug.shortfallForQueuePrimary, '7');
  assert.equal(flourSug.recommendedBuyPrimary, '12');
  assert.equal(flourSug.recommendedBuyPurchaseUnit, '12');
  assert.equal(flourSug.priority, 'URGENT');
  assert.equal(flourSug.orderCount, 2);

  // Without minimum buffer:
  const resNoBuffer = estimatePurchaseSuggestions({
    orders,
    products: [cakeProduct],
    recipes: [cakeRecipe],
    materials: [flour, boxes],
    purchases,
    priceMethod: MaterialPriceMethod.WEIGHTED_AVERAGE,
    includedStatuses: DEFAULT_PRODUCTION_QUEUE_STATUSES,
    includeMinimumStockBuffer: false,
  });
  const flourNoBuf = resNoBuffer.suggestions.find((s) => s.material.id === flour.id)!;
  assert.equal(flourNoBuf.recommendedBuyPrimary, '7');
  assert.equal(resNoBuffer.totalEstimatedCostRials, '3500000');

  // Extended queue including DRAFT (uses recipe fallback for o3: +3 kg flour -> total 12 kg)
  const resExtended = estimatePurchaseSuggestions({
    orders,
    products: [cakeProduct],
    recipes: [cakeRecipe],
    materials: [flour, boxes],
    purchases,
    priceMethod: MaterialPriceMethod.WEIGHTED_AVERAGE,
    includedStatuses: EXTENDED_PRODUCTION_QUEUE_STATUSES,
    includeMinimumStockBuffer: false,
  });
  assert.equal(resExtended.queueOrdersCount, 3);
  const flourExt = resExtended.suggestions.find((s) => s.material.id === flour.id)!;
  assert.equal(flourExt.requiredForQueuePrimary, '12');
  assert.equal(flourExt.recommendedBuyPrimary, '10');
});

test('Purchase estimator: converts primary shortfall to PACK purchase unit and classifies BUFFER priority', () => {
  // Boxes: currentStock = 12, minimumStock = 10, queue requires 7 pcs
  // Queue shortfall = 0, but remaining after queue = 5 < minStock(10) -> BUFFER buy 5 pcs = 0.5 PACK
  const lowBox: Material = { ...boxes, currentStock: '12', minimumStock: '10' };
  const orders: Order[] = [makeOrder('o10', 'SY-1010', OrderStatus.PENDING_PRODUCTION, 7, true)];

  const res = estimatePurchaseSuggestions({
    orders,
    products: [cakeProduct],
    recipes: [cakeRecipe],
    materials: [lowBox],
    purchases,
    priceMethod: MaterialPriceMethod.LATEST_PRICE,
    includedStatuses: DEFAULT_PRODUCTION_QUEUE_STATUSES,
    includeMinimumStockBuffer: true,
  });

  assert.equal(res.urgentCount, 0);
  assert.equal(res.bufferCount, 1);
  assert.equal(res.missingPriceCount, 0);
  assert.equal(res.missingRecipeItemsCount, 0);
  const sug = res.suggestions[0];
  assert.equal(sug.priority, 'BUFFER');
  assert.equal(sug.remainingAfterQueuePrimary, '5');
  assert.equal(sug.recommendedBuyPrimary, '5');
  assert.equal(sug.recommendedBuyPurchaseUnit, '0.5');
  assert.equal(sug.estimatedCostRials, '500000');

  // Missing price + missing recipe warning counters check
  const noPriceMat: Material = { ...flour, id: 'mat_noprice', currentStock: '0', minimumStock: '2' };
  const noRecipeProd: Product = { ...cakeProduct, id: 'prod_norec', defaultRecipeId: '' };
  const unpricedOrder: Order = {
    ...makeOrder('o_missing', 'SY-1011', OrderStatus.DRAFT, 2, false),
    items: [
      {
        id: 'oi_missing',
        productId: noRecipeProd.id,
        productName: 'محصول بدون دستور',
        quantity: 2,
        unitSellingPriceRials: '1000000',
        lineTotalRials: '2000000',
      },
    ],
  };
  const warnRes = estimatePurchaseSuggestions({
    orders: [unpricedOrder],
    products: [noRecipeProd],
    recipes: [],
    materials: [noPriceMat],
    purchases: [],
    priceMethod: MaterialPriceMethod.WEIGHTED_AVERAGE,
    includedStatuses: EXTENDED_PRODUCTION_QUEUE_STATUSES,
    includeMinimumStockBuffer: true,
  });
  assert.equal(warnRes.missingPriceCount, 1);
  assert.equal(warnRes.missingRecipeItemsCount, 1);
});

test('About Us module: exact required creator details, tel/mailto links, and full architectural independence', () => {
  assert.equal(CREATOR_INFO.pageTitle, 'درباره ما');
  assert.equal(CREATOR_INFO.pageTitleEn, 'About Us');
  assert.equal(CREATOR_INFO.headline, 'تولید و توسعه توسط گروه نرم‌افزاری آسان‌ساز');
  assert.equal(CREATOR_INFO.organization, 'گروه نرم‌افزاری آسان‌ساز');
  assert.equal(CREATOR_INFO.organizationEn, 'Asan saz');
  assert.equal(CREATOR_INFO.creatorName, 'مهدی عباسی');
  assert.equal(CREATOR_INFO.creatorNameEn, 'Mahdi Abbasi');
  assert.equal(CREATOR_INFO.phone, '09198675179');
  assert.equal(CREATOR_INFO.phoneFa, '۰۹۱۹۸۶۷۵۱۷۹');
  assert.equal(CREATOR_INFO.email, 'mahdyabbasy@yahoo.com');
  assert.equal(CREATOR_INFO.country, 'ایران');
  assert.equal(CREATOR_INFO.countryEn, 'Iran');
  assert.equal(CREATOR_INFO.logoPath, '/assets/aistudio/step_382_media_0_ff3d8c74.webp');
  assert.equal(fs.existsSync(path.resolve('public/assets/aistudio/step_382_media_0_ff3d8c74.webp')), true);

  const html = renderToStaticMarkup(React.createElement(AboutPage));
  assert.ok(html.includes('درباره ما'));
  assert.ok(html.includes('About Us'));
  assert.ok(html.includes('تولید و توسعه توسط گروه نرم‌افزاری آسان‌ساز'));
  assert.ok(html.includes('Asan saz'));
  assert.equal(html.includes('نام تولیدکننده'), false);
  assert.equal(html.includes('مهدی عباسی'), false);
  assert.equal(html.includes('Mahdi Abbasi'), false);
  assert.equal(html.includes('>ایمیل<'), false);
  assert.ok(html.includes('ایران'));
  assert.ok(html.includes('Iran'));
  assert.ok(html.includes('۰۹۱۹۸۶۷۵۱۷۹'));
  assert.ok(html.includes('09198675179'));
  assert.ok(html.includes('href="tel:09198675179"'));
  assert.ok(html.includes('href="mailto:mahdyabbasy@yahoo.com"'));
  assert.ok(html.includes('src="/assets/aistudio/step_382_media_0_ff3d8c74.webp"'));
  assert.ok(html.includes('object-contain'));

  // Ensure AboutPage has zero imports/dependencies on IndexedDB, WorkshopContext, or financial repositories
  const aboutSource = fs.readFileSync(path.resolve('src/modules/about/AboutPage.tsx'), 'utf8');
  assert.equal(/indexedDB|WorkshopContext|WorkshopRepository|useWorkshop|finance/.test(aboutSource), false);
});

test('Delivered orders detailed P&L report: delivery date range, actual vs snapshot cost, profit/loss, voided/refunded payments, and totals', () => {
  const customers: Customer[] = [
    { id: 'c1', name: 'شیرینی‌پزی بهار', phone: '09120000001', address: '', notes: '', createdAt: baseTime, updatedAt: baseTime },
    { id: 'c2', name: 'کافه مهتاب', phone: '09120000002', address: '', notes: '', createdAt: baseTime, updatedAt: baseTime },
  ];

  // Order 1: Delivered inside range even though ordered earlier; has snapshot cost 2,500,000 + actual cost 3,000,000
  // Gross 6,000,000 - discount 300,000 - commission 200,000 = Net Revenue 5,500,000
  // Final Profit = 5,500,000 - 3,000,000 = 2,500,000
  const o1: Order = {
    ...makeOrder('del_1', 'SY-2001', OrderStatus.DELIVERED, 1, true),
    customerId: 'c1',
    orderDate: '2026-02-01', // Before fromDate, delivered in range!
    deliveryDate: '2026-04-05',
    items: [
      {
        id: 'oi_d1',
        productId: cakeProduct.id,
        productName: cakeProduct.name,
        quantity: 2,
        unitSellingPriceRials: '3000000',
        lineTotalRials: '6000000',
      },
    ],
    discountRials: '300000',
    deliveryFeeRials: '150000',
    commissionRials: '200000',
    totalAmountRials: '5850000', // 6,000,000 - 300,000 + 150,000
    actualProductionCostRials: '3000000',
  };
  o1.snapshot!.netRevenueRials = '5500000';
  o1.snapshot!.costBreakdown.totalProductionCostRials = '2500000';

  // Order 2: Delivered inside range, runs at a LOSS (snapshot cost 4,500,000 > net revenue 4,000,000 => -500,000)
  const o2: Order = {
    ...makeOrder('del_2', 'SY-2002', OrderStatus.DELIVERED, 1, true),
    customerId: 'c2',
    orderDate: '2026-04-03',
    deliveryDate: '2026-04-10',
    items: [
      {
        id: 'oi_d2',
        productId: 'prod_other',
        productName: 'پای سیب',
        quantity: 1,
        unitSellingPriceRials: '4000000',
        lineTotalRials: '4000000',
      },
    ],
    discountRials: '0',
    deliveryFeeRials: '0',
    commissionRials: '0',
    totalAmountRials: '4000000',
  };
  o2.snapshot!.netRevenueRials = '4000000';
  o2.snapshot!.costBreakdown.totalProductionCostRials = '4500000';

  // Non-delivered orders & out-of-range delivered orders must be excluded
  const oExcludedStatus = { ...makeOrder('o_conf', 'SY-2003', OrderStatus.CONFIRMED, 1, true), deliveryDate: '2026-04-06' };
  const oExcludedDate = { ...makeOrder('o_old', 'SY-2004', OrderStatus.DELIVERED, 1, true), deliveryDate: '2026-03-01' };

  const payments: Payment[] = [
    {
      id: 'pay_1',
      orderId: 'del_1',
      customerId: 'c1',
      paymentDate: '2026-04-02',
      amountRials: '5000000',
      type: PaymentType.PAYMENT,
      method: 'CARD',
      referenceCode: '1',
      notes: '',
      isVoided: false,
      createdAt: baseTime,
    },
    {
      id: 'pay_void',
      orderId: 'del_1',
      customerId: 'c1',
      paymentDate: '2026-04-02',
      amountRials: '9999999',
      type: PaymentType.PAYMENT,
      method: 'CASH',
      referenceCode: '2',
      notes: '',
      isVoided: true,
      createdAt: baseTime,
    },
    {
      id: 'pay_refund',
      orderId: 'del_1',
      customerId: 'c1',
      paymentDate: '2026-04-04',
      amountRials: '500000',
      type: PaymentType.REFUND,
      method: 'TRANSFER',
      referenceCode: '3',
      notes: '',
      isVoided: false,
      createdAt: baseTime,
    },
  ];

  const report = buildDeliveredOrdersPnlReport({
    orders: [o1, o2, oExcludedStatus, oExcludedDate],
    customers,
    payments,
    fromDate: '2026-04-01',
    toDate: '2026-04-30',
  });

  assert.equal(report.rows.length, 2);
  assert.equal(report.summary.orderCount, 2);
  assert.equal(report.summary.lossOrdersCount, 1);
  assert.equal(report.summary.missingCostOrdersCount, 0);

  // Row 1 checks (ACTUAL cost + partial collection minus refund)
  const r1 = report.rows[0];
  assert.equal(r1.orderNumber, 'SY-2001');
  assert.equal(r1.itemsSummary, 'کیک اسفنجی (×2)');
  assert.equal(r1.costSource, 'ACTUAL');
  assert.equal(r1.effectiveProductionCostRials, '3000000');
  assert.equal(r1.costVarianceRials, '500000');
  assert.equal(r1.finalProfitRials, '2500000');
  assert.equal(r1.realizedProfitRials, '1300000'); // collected 4,500,000 - actual cost 3,000,000 - commission 200,000
  assert.equal(r1.isLoss, false);
  assert.equal(r1.netCollectedRials, '4500000'); // 5,000,000 - 500,000 refund (voided ignored)
  assert.equal(r1.remainingBalanceRials, '1350000'); // 5,850,000 - 4,500,000

  // Row 2 checks (SNAPSHOT cost, loss order)
  const r2 = report.rows[1];
  assert.equal(r2.orderNumber, 'SY-2002');
  assert.equal(r2.itemsSummary, 'پای سیب (×1)');
  assert.equal(r2.costSource, 'SNAPSHOT');
  assert.equal(r2.finalProfitRials, '-500000');
  assert.equal(r2.realizedProfitRials, '-4500000'); // 0 collected - 4,500,000 snapshot cost
  assert.equal(r2.isLoss, true);

  // Summary Totals checks
  assert.equal(report.summary.grossSalesRials, '10000000');
  assert.equal(report.summary.sellingExpensesRials, '500000');
  assert.equal(report.summary.netRevenueRials, '9500000');
  assert.equal(report.summary.totalProductionCostRials, '7500000');
  assert.equal(report.summary.totalCostVarianceRials, '500000');
  assert.equal(report.summary.finalProfitRials, '2000000'); // 2,500,000 - 500,000
  assert.equal(report.summary.totalRealizedProfitRials, '-3200000'); // 1,300,000 - 4,500,000
  assert.equal(report.summary.netCollectedRials, '4500000');
  assert.equal(report.summary.remainingBalanceRials, '5350000');

  // Product filter isolation check
  const filteredByProduct = buildDeliveredOrdersPnlReport({
    orders: [o1, o2],
    customers,
    payments,
    fromDate: '2026-04-01',
    toDate: '2026-04-30',
    productFilter: 'prod_other',
  });
  assert.equal(filteredByProduct.rows.length, 1);
  assert.equal(filteredByProduct.rows[0].orderNumber, 'SY-2002');
});

test('UI regression: scroll-to-top button is circular arrow-only and back buttons show plain بازگشت', () => {
  const appShell = fs.readFileSync(path.resolve('src/layouts/AppShell.tsx'), 'utf8');
  const dataState = fs.readFileSync(path.resolve('src/components/DataState.tsx'), 'utf8');
  assert.ok(appShell.includes('rounded-full'));
  assert.equal(appShell.includes('<span>به سمت بالا</span>'), false);
  assert.equal(appShell.includes('ArrowRight'), false);
  assert.ok(dataState.includes('rounded-full'));
  assert.equal(dataState.includes('<span>به سمت بالا</span>'), false);
  assert.equal(dataState.includes('ArrowRight'), false);
});

test('Dashboard low-stock alert: detects queue shortage even above minimumStock and breaks down per-order consumption', () => {
  // Flour has currentStock = 8 kg (> minimumStock = 5 kg), yet open queue needs 9 kg (3 kg + 6 kg) => queue_shortage (-1 kg after queue)!
  const flourAboveMin: Material = { ...flour, currentStock: '8', minimumStock: '5' };
  const sufficientBoxes: Material = { ...boxes, currentStock: '100', minimumStock: '10' };

  const orders: Order[] = [
    makeOrder('d_o1', 'SY-3001', OrderStatus.CONFIRMED, 2, true), // 3 kg flour (3000 g)
    makeOrder('d_o2', 'SY-3002', OrderStatus.IN_PRODUCTION, 4, true), // 6 kg flour (6000 g)
    makeOrder('d_o3', 'SY-3003', OrderStatus.DELIVERED, 2, true), // delivered: counted in totalConsumed, NOT committed
    makeOrder('d_o4', 'SY-3004', OrderStatus.CANCELLED, 5, true), // cancelled: ignored completely
  ];

  const alerts = analyzeDashboardLowStock({
    orders,
    products: [cakeProduct],
    recipes: [cakeRecipe],
    materials: [flourAboveMin, sufficientBoxes],
    purchases,
    priceMethod: MaterialPriceMethod.WEIGHTED_AVERAGE,
    getUnitLabelFa,
  });

  // Boxes have 100 >= 10 and 100 - 6 = 94 > 10, so excluded. Flour must appear!
  assert.equal(alerts.length, 1);
  const f = alerts[0];
  assert.equal(f.material.id, flourAboveMin.id);
  assert.equal(f.isBelowMinimum, false);
  assert.equal(f.isQueueShortage, true);
  assert.equal(f.severity, 'queue_shortage');
  assert.equal(f.committedPrimary, '9');
  assert.equal(f.committedConsumption, '9000');
  assert.equal(f.afterQueuePrimary, '-1');
  assert.equal(f.totalNeedWithOrdersPrimary, '6'); // 5 min + 9 queue - 8 current = 6 kg
  assert.equal(f.totalConsumedPrimary, '12'); // 3 + 6 + 3 (delivered)
  assert.equal(f.committedOrderBreakdowns.length, 2);
  assert.equal(f.committedOrderBreakdowns[0].orderNumber, 'SY-3001');
  assert.equal(f.committedOrderBreakdowns[0].qtyConsumption, '3000');
  assert.equal(f.committedOrderBreakdowns[1].orderNumber, 'SY-3002');
  assert.equal(f.committedOrderBreakdowns[1].qtyConsumption, '6000');
  assert.equal(f.recipeUsages.length, 1);
  assert.equal(f.recipeUsages[0].perUnitQty, '1500');
});

test('Weekly Orders Recharts series: groups active orders into Iranian Sat-Fri weeks, converts Toman, and ignores cancelled orders', () => {
  // 2026-04-17 is Friday (end of Sat 2026-04-11 .. Fri 2026-04-17 week)
  const w1Order = { ...makeOrder('wk_1', 'SY-4001', OrderStatus.DELIVERED, 1, true), orderDate: '2026-04-06', deliveryDate: '2026-04-07' }; // previous week (Sat Apr 4 - Fri Apr 10)
  const w2Order = { ...makeOrder('wk_2', 'SY-4002', OrderStatus.CONFIRMED, 2, true), orderDate: '2026-04-12', deliveryDate: '2026-04-15' }; // current week (Sat Apr 11 - Fri Apr 17)
  const w2Cancelled = { ...makeOrder('wk_3', 'SY-4003', OrderStatus.CANCELLED, 5, true), orderDate: '2026-04-13', deliveryDate: '2026-04-15' };

  const series = buildWeeklyOrdersChartSeries({
    orders: [w1Order, w2Order, w2Cancelled],
    payments: [],
    asOfDate: '2026-04-17',
    currencyDisplay: CurrencyDisplay.TOMAN,
    weeksCount: 4,
  });

  assert.equal(series.length, 4);
  const prevWeek = series[2];
  const currWeek = series[3];
  assert.equal(prevWeek.weekStartIso, '2026-04-04');
  assert.equal(prevWeek.weekEndIso, '2026-04-10');
  assert.equal(prevWeek.orderCount, 1);
  assert.equal(prevWeek.deliveredCount, 1);
  assert.equal(prevWeek.salesRials, '4000000');
  assert.equal(prevWeek.salesDisplay, 400000); // Toman

  assert.equal(currWeek.weekStartIso, '2026-04-11');
  assert.equal(currWeek.weekEndIso, '2026-04-17');
  assert.equal(currWeek.orderCount, 1); // cancelled excluded
  assert.equal(currWeek.deliveredCount, 0);
  assert.equal(currWeek.salesRials, '8000000');
  assert.equal(currWeek.salesDisplay, 800000);
});

test('Customer Aging Report: classifies 0-30, 30-50, 50-90, and >90 day receivables accurately', () => {
  const customers: Customer[] = [
    { id: 'c1', name: 'شیرینی‌پزی بهار', phone: '09121112233', address: '', notes: '', createdAt: baseTime, updatedAt: baseTime },
    { id: 'c2', name: 'کافه گندم', phone: '09124445566', address: '', notes: '', createdAt: baseTime, updatedAt: baseTime },
  ];

  // asOfDate = 2026-05-01
  const o0To30: Order = { ...makeOrder('ag_1', 'SY-5001', OrderStatus.DELIVERED, 1, true), customerId: 'c1', deliveryDate: '2026-04-20' }; // 11 days -> 0_30 (4,000,000)
  const o30To50: Order = { ...makeOrder('ag_2', 'SY-5002', OrderStatus.DELIVERED, 2, true), customerId: 'c1', deliveryDate: '2026-03-22' }; // 40 days -> 30_50 (8,000,000 - 2,000,000 = 6,000,000)
  const o50To90: Order = { ...makeOrder('ag_3', 'SY-5003', OrderStatus.DELIVERED, 1, true), customerId: 'c2', deliveryDate: '2026-02-20' }; // 70 days -> 50_90 (4,000,000)
  const oOver90: Order = { ...makeOrder('ag_4', 'SY-5004', OrderStatus.DELIVERED, 1, true), customerId: 'c2', deliveryDate: '2026-01-10' }; // 111 days -> OVER_90 (4,000,000)
  const oFullyPaid: Order = { ...makeOrder('ag_5', 'SY-5005', OrderStatus.DELIVERED, 1, true), customerId: 'c1', deliveryDate: '2026-03-20' }; // fully paid -> excluded

  const payments: Payment[] = [
    {
      id: 'p_ag_2',
      orderId: 'ag_2',
      customerId: 'c1',
      paymentDate: '2026-03-25',
      amountRials: '2000000',
      type: PaymentType.PAYMENT,
      method: 'CARD',
      referenceCode: '10',
      notes: '',
      isVoided: false,
      createdAt: baseTime,
    },
    {
      id: 'p_ag_5',
      orderId: 'ag_5',
      customerId: 'c1',
      paymentDate: '2026-03-21',
      amountRials: '4000000',
      type: PaymentType.PAYMENT,
      method: 'CASH',
      referenceCode: '11',
      notes: '',
      isVoided: false,
      createdAt: baseTime,
    },
  ];

  const report = buildCustomerAgingReport({
    orders: [o0To30, o30To50, o50To90, oOver90, oFullyPaid],
    customers,
    payments,
    asOfDate: '2026-05-01',
  });

  assert.equal(report.summary.customersCount, 2);
  assert.equal(report.summary.openOrdersCount, 4);
  assert.equal(report.summary.ordersIn30To50Count, 1);
  assert.equal(report.summary.bucket0To30Rials, '4000000');
  assert.equal(report.summary.bucket30To50Rials, '6000000');
  assert.equal(report.summary.bucket50To90Rials, '4000000');
  assert.equal(report.summary.bucketOver90Rials, '4000000');
  assert.equal(report.summary.totalRemainingRials, '18000000');

  const c1Row = report.rows.find((r) => r.customerId === 'c1')!;
  assert.equal(c1Row.bucket0To30Rials, '4000000');
  assert.equal(c1Row.bucket30To50Rials, '6000000');
  assert.equal(c1Row.maxAgeDays, 40);
});

test('Excel-only export helpers: generates RTL Persian SpreadsheetML and formats orders Excel dataset', () => {
  const xml = buildExcelXmlString('سفارش‌ها', ['ستون۱', 'مبلغ'], [['تست & <کیک>', '800000']]);
  assert.ok(xml.includes('ss:RightToLeft="1"'));
  assert.ok(xml.includes('تست &amp; &lt;کیک&gt;'));
  assert.ok(xml.includes('<Data ss:Type="Number">800000</Data>'));

  const customers: Customer[] = [
    { id: 'c1', name: 'قنادی گل', phone: '09120001122', address: '', notes: '', createdAt: baseTime, updatedAt: baseTime },
  ];
  const order = { ...makeOrder('xl_1', 'SY-6001', OrderStatus.CONFIRMED, 2, true), customerId: 'c1', notes: 'فوری، با کارت تبریک' };
  const dataset = buildOrdersExcelDataset({
    orders: [order],
    customers,
    payments: [],
    currencyDisplay: CurrencyDisplay.TOMAN,
    statusLabels: {
      [OrderStatus.DRAFT]: 'پیش‌نویس',
      [OrderStatus.REGISTERED]: 'ثبت‌شده',
      [OrderStatus.CONFIRMED]: 'تأییدشده',
      [OrderStatus.PENDING_PRODUCTION]: 'در انتظار تولید',
      [OrderStatus.IN_PRODUCTION]: 'در حال تولید',
      [OrderStatus.READY_FOR_DELIVERY]: 'آماده تحویل',
      [OrderStatus.DELIVERED]: 'تحویل‌شده',
      [OrderStatus.CANCELLED]: 'لغوشده',
    },
  });

  assert.equal(dataset.headers[0], 'شماره سفارش');
  assert.ok(dataset.headers.some((h) => h.includes('تومان')));
  assert.equal(dataset.rows.length, 1);
  assert.equal(dataset.rows[0][0], 'SY-6001');
  assert.equal(dataset.rows[0][3], 'قنادی گل');
  assert.equal(dataset.rows[0][5], 'تأییدشده');
  assert.equal(dataset.rows[0][10], '800000'); // 8,000,000 Rials => 800,000 Toman
  assert.equal(dataset.rows[0][12], '800000');
});

test('Cake app icon, Recharts chart, dedicated Stimulsoft Excel section, Excel-only exports, and Settings hub are wired cleanly', () => {
  assert.equal(fs.existsSync(path.resolve('public/assets/aistudio/1798227948359_1625ecdb.jpg')), true);
  assert.equal(fs.existsSync(path.resolve('public/pwa-192x192.png')), true);
  assert.equal(fs.existsSync(path.resolve('public/pwa-512x512.png')), true);
  assert.equal(fs.existsSync(path.resolve('public/pwa-maskable-512x512.png')), true);
  assert.equal(fs.existsSync(path.resolve('public/apple-touch-icon.png')), true);

  const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const dashboardSrc = fs.readFileSync(path.resolve('src/modules/dashboard/DashboardPage.tsx'), 'utf8');
  const ordersSrc = fs.readFileSync(path.resolve('src/modules/orders/OrdersPage.tsx'), 'utf8');
  const reportsSrc = fs.readFileSync(path.resolve('src/modules/reports/ReportsPage.tsx'), 'utf8');
  const settingsSrc = fs.readFileSync(path.resolve('src/modules/settings/SettingsPage.tsx'), 'utf8');
  const appShellSrc = fs.readFileSync(path.resolve('src/layouts/AppShell.tsx'), 'utf8');
  const exportsSrc = fs.readFileSync(path.resolve('src/modules/exports/StimulsoftExcelPage.tsx'), 'utf8');

  assert.ok(indexHtml.includes('1798227948359_1625ecdb.jpg') && indexHtml.includes('pwa-192x192.png'));
  assert.ok(dashboardSrc.includes('WeeklyOrdersRechartsChart'));
  assert.ok(dashboardSrc.includes('1798227948359_1625ecdb.jpg'));
  // Ensure Dashboard has zero exports, and Orders/Reports/Settings/Exports have zero CSV exports
  assert.equal(/downloadExcelXml|downloadCsvFile|خروجی اکسل|خروجی CSV/.test(dashboardSrc), false);
  assert.equal(/downloadCsvFile|خروجی CSV/.test(ordersSrc), false);
  assert.equal(/downloadCsvFile|خروجی CSV|خروجی PDF/.test(reportsSrc), false);
  assert.equal(/downloadCsvFile|خروجی CSV/.test(settingsSrc), false);
  assert.ok(reportsSrc.includes('خروجی اکسل'));
  assert.ok(reportsSrc.includes('StimulsoftExcelPage') && reportsSrc.includes('audit_logs'));
  assert.ok(reportsSrc.includes('۳۰ تا ۵۰ روز') || reportsSrc.includes('aging_receivables'));
  // Clean two-team separation: sidebar combines Reports & Excel cleanly without separate duplicate nav item,
  // and Settings & Backup contains ZERO overlapping report cards or Excel exports
  assert.ok(appShellSrc.includes("id: 'reports'") && appShellSrc.includes('گزارش‌ها و خروجی اکسل'));
  assert.equal(appShellSrc.includes("id: 'exports'"), false);
  assert.ok(exportsSrc.includes('استیمول‌سافت') && exportsSrc.includes('خروجی اکسل') && exportsSrc.includes('downloadExcelXml'));
  assert.equal(settingsSrc.includes('QUICK_REPORT_LINKS'), false);
  assert.equal(settingsSrc.includes('downloadExcelXml'), false);
  assert.ok(settingsSrc.includes('APP_ICON_URL') && settingsSrc.includes('lastBackupChecksum'));
});

test('RBAC for staff & cashiers: authentication, default permissions, strict admin-only settings lock, and inactive account blocking', async () => {
  const adminPw = await hashPassword('Admin#1234');
  const cashierPw = await hashPassword('Cashier#1234');
  const staffPw = await hashPassword('Staff#1234');

  const settings = {
    ...createDefaultSettings(),
    adminPasswordHash: adminPw.hash,
    adminPasswordSalt: adminPw.salt,
    staffAccounts: [
      {
        id: 'u_cashier',
        fullName: 'مریم رضایی',
        username: 'cashier1',
        role: UserRole.CASHIER,
        passwordHash: cashierPw.hash,
        passwordSalt: cashierPw.salt,
        allowedModules: [...DEFAULT_ROLE_MODULES[UserRole.CASHIER]],
        active: true,
        createdAt: baseTime,
        updatedAt: baseTime,
      },
      {
        id: 'u_staff_disabled',
        fullName: 'علی کریمی',
        username: 'baker1',
        role: UserRole.STAFF,
        passwordHash: staffPw.hash,
        passwordSalt: staffPw.salt,
        allowedModules: [...DEFAULT_ROLE_MODULES[UserRole.STAFF]],
        active: false,
        createdAt: baseTime,
        updatedAt: baseTime,
      },
    ],
  };

  assert.equal(ASSIGNABLE_STAFF_MODULES.includes('settings'), false);

  // Admin login works with blank username or 'admin' and grants full access including settings
  const adminRes = await authenticateWorkshopUser({ settings, password: 'Admin#1234', username: '' });
  assert.equal(adminRes.ok, true);
  assert.equal(adminRes.session?.role, UserRole.ADMIN);
  assert.equal(canAccessModule(adminRes.session, 'settings'), true);
  assert.equal(canAccessModule(adminRes.session, 'exports'), true);

  const badAdmin = await authenticateWorkshopUser({ settings, password: 'Wrong', username: 'admin' });
  assert.equal(badAdmin.ok, false);

  // Cashier login succeeds with own username, sees orders/payments/reports(+excel), blocked from settings & expenses
  const cashierRes = await authenticateWorkshopUser({
    settings,
    password: 'Cashier#1234',
    username: 'Cashier1',
  });
  assert.equal(cashierRes.ok, true);
  assert.equal(cashierRes.session?.role, UserRole.CASHIER);
  assert.equal(canAccessModule(cashierRes.session, 'orders'), true);
  assert.equal(canAccessModule(cashierRes.session, 'payments'), true);
  assert.equal(canAccessModule(cashierRes.session, 'reports'), true);
  assert.equal(canAccessModule(cashierRes.session, 'exports'), true);
  assert.equal(canAccessModule(cashierRes.session, 'settings'), false);
  assert.equal(canAccessModule(cashierRes.session, 'expenses'), false);

  // Wrong cashier password fails
  const badCashier = await authenticateWorkshopUser({
    settings,
    password: 'Wrong',
    username: 'cashier1',
  });
  assert.equal(badCashier.ok, false);

  // Inactive staff account is blocked even with correct password
  const inactiveRes = await authenticateWorkshopUser({
    settings,
    password: 'Staff#1234',
    username: 'baker1',
  });
  assert.equal(inactiveRes.ok, false);
  assert.ok(inactiveRes.reason?.includes('غیرفعال'));

  // Even if 'settings' appears in a non-admin allowedModules list, createStaffSession & canAccessModule block it
  const tamperedSession = createStaffSession({
    ...settings.staffAccounts[0],
    allowedModules: ['dashboard', 'settings'],
  });
  assert.equal(tamperedSession.allowedModules.includes('settings'), false);
  assert.equal(canAccessModule(tamperedSession, 'settings'), false);
});

test('Backup checksum key issuance persists lastBackupChecksum without breaking atomic restore verification', async () => {
  clearMemoryStoresForTests();
  const repo = new WorkshopRepository(WorkspaceMode.REAL);
  await repo.saveCustomer({
    id: 'cust_bk',
    name: 'کافه تست پشتیبان',
    phone: '09120001111',
    address: '',
    notes: '',
  });

  const payload = await repo.createBackupPayload();
  assert.ok(payload.checksum.length > 0);
  const after = await repo.loadAll();
  assert.equal(after.settings.lastBackupChecksum, payload.checksum);
  assert.ok(after.settings.lastBackupAt);

  clearMemoryStoresForTests();
  await repo.restoreBackupPayload(payload);
  const restored = await repo.loadAll();
  assert.equal(restored.customers.length, 1);
  assert.equal(restored.customers[0].name, 'کافه تست پشتیبان');
  clearMemoryStoresForTests();
});

test('Dashboard settings-link removal, Settings RBAC/Backup-Key UI, and Guide final summary section', () => {
  const dashboardSrc = fs.readFileSync(path.resolve('src/modules/dashboard/DashboardPage.tsx'), 'utf8');
  const settingsSrc = fs.readFileSync(path.resolve('src/modules/settings/SettingsPage.tsx'), 'utf8');

  assert.equal(dashboardSrc.includes('تنظیمات و گزارش‌های سامانه'), false);
  assert.ok(settingsSrc.includes('مدیریت کاربران، نقش‌های کاربری و سطح دسترسی کارمندان و صندوق‌داران'));
  assert.ok(settingsSrc.includes('lastBackupChecksum'));
  assert.ok(settingsSrc.includes('کپی کلید پشتیبانی'));

  const guideHtml = renderToStaticMarkup(React.createElement(GuidePage));
  assert.ok(guideHtml.includes('جمع‌بندی نهایی و صفحه آخر راهنما'));
  assert.ok(guideHtml.includes('مهم‌ترین بخش‌های تنظیمات، سطح دسترسی، صدور کلید پشتیبانی و گزارش‌ها'));
  assert.ok(guideHtml.includes('کارمندان و صندوق‌داران'));
  assert.ok(guideHtml.includes('صدور کلید پشتیبانی (Checksum)'));
  assert.ok(guideHtml.includes('استیمول‌سافت'));
  assert.ok(guideHtml.includes('گروه نرم‌افزاری آسان‌ساز'));
  assert.ok(guideHtml.includes('09198675179'));
});




