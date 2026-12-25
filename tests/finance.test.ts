import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMarginPrice,
  calculateMarkupPrice,
  calculatePricingProposal,
  calculateProductionCost,
  calculatePurchaseUnitPrices,
  calculateRecipeCost,
  convertUnitQuantity,
  createDefaultLaborActivities,
  d,
  displayValueToRials,
  getMaterialUnitPriceRials,
  rialsToDisplayDecimal,
  roundPriceRials,
  summarizeOrderPayments,
} from '../src/lib/finance/index.ts';
import {
  CurrencyDisplay,
  Material,
  MaterialPriceMethod,
  MaterialPurchase,
  OverheadMethod,
  Payment,
  PaymentType,
  PriceRoundingStep,
  PricingMethod,
  Recipe,
  UnitType,
} from '../src/types/domain.ts';
import { gregorianToJalali, jalaliToGregorian, parseJalaliInputToIso } from '../src/lib/dates/jalali.ts';

const flourMaterial: Material = {
  id: 'mat_flour',
  name: 'آرد قنادی',
  category: 'آرد',
  primaryUnit: UnitType.KG,
  purchaseUnit: UnitType.KG,
  consumptionUnit: UnitType.G,
  purchaseToPrimaryFactor: '1',
  primaryToConsumptionFactor: '1000',
  minimumStock: '10',
  currentStock: '10',
  notes: '',
  active: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

test('Money conversion: Rial <-> Toman exact 10:1 and rounding', () => {
  assert.equal(rialsToDisplayDecimal('5000000', CurrencyDisplay.TOMAN).toFixed(), '500000');
  assert.equal(displayValueToRials('500000', CurrencyDisplay.TOMAN).toFixed(), '5000000');
  assert.equal(roundPriceRials('123456', PriceRoundingStep.RIAL_10000).toFixed(), '120000');
  assert.equal(roundPriceRials('126000', PriceRoundingStep.RIAL_10000).toFixed(), '130000');
});

test('Unit conversions: metric and custom pack conversions', () => {
  assert.equal(convertUnitQuantity(10, UnitType.KG, UnitType.G, flourMaterial).toFixed(), '10000');
  assert.equal(convertUnitQuantity(250, UnitType.G, UnitType.KG, flourMaterial).toFixed(), '0.25');

  const boxMat: Material = {
    ...flourMaterial,
    id: 'mat_box',
    primaryUnit: UnitType.PCS,
    purchaseUnit: UnitType.PACK,
    consumptionUnit: UnitType.PCS,
    purchaseToPrimaryFactor: '20',
    primaryToConsumptionFactor: '1',
  };
  assert.equal(convertUnitQuantity(3, UnitType.PACK, UnitType.PCS, boxMat).toFixed(), '60');
});

test('Mandatory benchmark: 10 kg flour = 5,000,000 Rials -> 500 Rials/g -> 250g = 125,000 Rials', () => {
  const prices = calculatePurchaseUnitPrices('10', UnitType.KG, '5000000', flourMaterial);
  assert.equal(prices.unitPriceInPrimaryUnitRials.toFixed(), '500000');

  const purchase: MaterialPurchase = {
    id: 'pur_1',
    materialId: flourMaterial.id,
    purchaseDate: '2026-03-01',
    supplier: 'تامین‌کننده',
    quantity: '10',
    unit: UnitType.KG,
    totalAmountRials: '5000000',
    unitPriceInPurchaseUnitRials: prices.unitPriceInPurchaseUnitRials.toFixed(),
    unitPriceInPrimaryUnitRials: prices.unitPriceInPrimaryUnitRials.toFixed(),
    notes: '',
    createdAt: '2026-03-01T10:00:00Z',
  };

  const pricePerGram = getMaterialUnitPriceRials(
    flourMaterial,
    [purchase],
    MaterialPriceMethod.WEIGHTED_AVERAGE,
    UnitType.G
  );
  assert.ok(pricePerGram !== null);
  assert.equal(pricePerGram.toFixed(), '500');

  const recipe: Recipe = {
    id: 'rec_1',
    productId: 'prod_1',
    version: 1,
    title: 'تست آرد',
    notes: '',
    yieldCount: 1,
    bakingWeightLossPercent: '0',
    items: [{ id: 'ri_1', materialId: flourMaterial.id, quantity: '250', unit: UnitType.G }],
    isActive: true,
    createdAt: '2026-03-01T10:00:00Z',
  };

  const recipeCost = calculateRecipeCost(
    recipe,
    [flourMaterial],
    [purchase],
    MaterialPriceMethod.WEIGHTED_AVERAGE
  );
  assert.equal(recipeCost.totalMaterialCostRials, '125000');
  assert.equal(recipeCost.hasMissingPrices, false);

  // Scaled x2 = 250,000 Rials
  const scaled = calculateRecipeCost(
    recipe,
    [flourMaterial],
    [purchase],
    MaterialPriceMethod.WEIGHTED_AVERAGE,
    '2'
  );
  assert.equal(scaled.totalMaterialCostRials, '250000');
});

test('Weighted average vs Latest purchase price', () => {
  const p1: MaterialPurchase = {
    id: 'p1',
    materialId: flourMaterial.id,
    purchaseDate: '2026-01-01',
    supplier: 'A',
    quantity: '10',
    unit: UnitType.KG,
    totalAmountRials: '5000000',
    unitPriceInPurchaseUnitRials: '500000',
    unitPriceInPrimaryUnitRials: '500000',
    notes: '',
    createdAt: '2026-01-01T10:00:00Z',
  };
  const p2: MaterialPurchase = {
    id: 'p2',
    materialId: flourMaterial.id,
    purchaseDate: '2026-02-01',
    supplier: 'B',
    quantity: '10',
    unit: UnitType.KG,
    totalAmountRials: '7000000',
    unitPriceInPurchaseUnitRials: '700000',
    unitPriceInPrimaryUnitRials: '700000',
    notes: '',
    createdAt: '2026-02-01T10:00:00Z',
  };

  const weightedPerG = getMaterialUnitPriceRials(
    flourMaterial,
    [p1, p2],
    MaterialPriceMethod.WEIGHTED_AVERAGE,
    UnitType.G
  );
  const latestPerG = getMaterialUnitPriceRials(
    flourMaterial,
    [p1, p2],
    MaterialPriceMethod.LATEST_PRICE,
    UnitType.G
  );

  assert.equal(weightedPerG?.toFixed(), '600');
  assert.equal(latestPerG?.toFixed(), '700');
});

test('Production costing prevents double-counting baking weight loss as money waste', () => {
  const labor = createDefaultLaborActivities().map((a) => ({
    ...a,
    mode: 'FIXED' as const,
    fixedAmountRials: a.activity === 'PREP' ? '1000000' : '0',
  }));
  const res = calculateProductionCost({
    materialsCostRials: '2000000',
    laborActivities: labor,
    packagingCostRials: '500000',
    overheadMethod: OverheadMethod.PERCENT_OF_DIRECT_COST,
    overheadValue: '10', // 10% of (2,000,000 + 1,000,000 + 500,000) = 350,000
    productionHours: '2',
    unitCount: 10,
    totalWeightGrams: '2000',
    wasteUnusableMaterialsRials: '150000',
    wasteDamagedProductsRials: '0',
    wastePackagingRials: '0',
    bakingWeightLossPercent: '10', // reduces output weight to 1800g without adding monetary waste
  });

  assert.equal(res.directCostTotalRials, '3500000');
  assert.equal(res.overheadCostRials, '350000');
  assert.equal(res.independentWasteCostRials, '150000');
  assert.equal(res.totalProductionCostRials, '4000000');
  assert.equal(res.effectiveOutputWeightGrams, '1800');
  assert.equal(res.costPerUnitRials, '400000');
  // 4,000,000 / 1.8 kg
  assert.equal(d(res.costPerKgRials).toFixed(0), '2222222');
});

test('Pricing engine: Markup vs Margin & selling expense separation', () => {
  assert.equal(calculateMarkupPrice('1000000', '50').toFixed(), '1500000');
  assert.equal(calculateMarginPrice('1000000', '20').toFixed(), '1250000');
  assert.throws(() => calculateMarginPrice('1000000', '100'));

  const prop = calculatePricingProposal({
    productionCostRials: '1000000',
    pricingMethod: PricingMethod.MARKUP,
    targetPercent: '50',
    discountRials: '0',
    deliveryExpenseRials: '0',
    commissionPercent: '0',
    roundingStep: PriceRoundingStep.NONE,
  });
  assert.equal(prop.suggestedPriceRials, '1500000');
  assert.equal(prop.profitRials, '500000');
});

test('Payments summary excludes voided transactions and subtracts refunds', () => {
  const list: Payment[] = [
    {
      id: 'p1',
      orderId: 'o1',
      customerId: 'c1',
      paymentDate: '2026-03-01',
      amountRials: '5000000',
      type: PaymentType.DEPOSIT,
      method: 'CARD',
      referenceCode: '1',
      notes: '',
      isVoided: false,
      createdAt: '2026-03-01T10:00:00Z',
    },
    {
      id: 'p2',
      orderId: 'o1',
      customerId: 'c1',
      paymentDate: '2026-03-02',
      amountRials: '3000000',
      type: PaymentType.PAYMENT,
      method: 'TRANSFER',
      referenceCode: '2',
      notes: '',
      isVoided: true, // VOIDED
      voidReason: 'اشتباه ثبت',
      createdAt: '2026-03-02T10:00:00Z',
    },
    {
      id: 'p3',
      orderId: 'o1',
      customerId: 'c1',
      paymentDate: '2026-03-03',
      amountRials: '1000000',
      type: PaymentType.REFUND,
      method: 'TRANSFER',
      referenceCode: '3',
      notes: '',
      isVoided: false,
      createdAt: '2026-03-03T10:00:00Z',
    },
  ];

  const sum = summarizeOrderPayments('10000000', list);
  assert.equal(sum.grossCollectedRials, '5000000');
  assert.equal(sum.refundedRials, '1000000');
  assert.equal(sum.netCollectedRials, '4000000');
  assert.equal(sum.voidedTotalRials, '3000000');
  assert.equal(sum.remainingBalanceRials, '6000000');
});

test('Jalali calendar round-trip conversion', () => {
  const j = gregorianToJalali(2026, 3, 21); // Nowruz 1405
  assert.deepEqual(j, { jy: 1405, jm: 1, jd: 1 });
  const g = jalaliToGregorian(1405, 1, 1);
  assert.deepEqual(g, { gy: 2026, gm: 3, gd: 21 });
  assert.equal(parseJalaliInputToIso('۱۴۰۵/۰۱/۰۱'), '2026-03-21');
});
