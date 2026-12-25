import { addDaysIso, todayIsoDate } from '../lib/dates/jalali.ts';
import {
  CurrencyDisplay,
  ExpenseCategory,
  ExpenseType,
  MaterialPriceMethod,
  OrderStatus,
  OverheadMethod,
  PaymentType,
  PriceRoundingStep,
  PricingMethod,
  UnitType,
  WorkspaceMode,
} from '../types/domain.ts';
import { createDefaultLaborActivities } from '../lib/finance/index.ts';
import { WorkshopRepository } from '../data/repositories/workshopRepository.ts';
import { idbGetAll } from '../data/local/indexedDb.ts';
import { isDemoPermanentlyEnded } from '../services/demoCleanupService.ts';
import { hashPassword } from '../services/authService.ts';
import { DEFAULT_ADMIN_PASSWORD } from '../services/rbacService.ts';

let demoSeedPromise: Promise<void> | null = null;

/**
 * Populates ONLY the isolated DEMO database (`shiriniyar_demo_v1`).
 * Never writes into the REAL workshop database.
 * Respects the external permanent cleanup marker and uses an in-flight mutex promise.
 */
export async function ensureDemoDataSeeded(): Promise<void> {
  if (isDemoPermanentlyEnded()) {
    return;
  }
  if (demoSeedPromise) {
    return demoSeedPromise;
  }
  demoSeedPromise = runDemoSeedInternal().finally(() => {
    demoSeedPromise = null;
  });
  return demoSeedPromise;
}

async function runDemoSeedInternal(): Promise<void> {
  if (isDemoPermanentlyEnded()) return;
  const repo = new WorkshopRepository(WorkspaceMode.DEMO);
  const existingMaterials = await idbGetAll(WorkspaceMode.DEMO, 'materials');
  if (existingMaterials.length > 0) return;

  const today = todayIsoDate();

  const defaultDemoPw = await hashPassword(DEFAULT_ADMIN_PASSWORD);
  await repo.saveSettings({
    id: 'workshop_settings',
    workshopName: 'کارگاه قنادی زعفران و پسته (محیط آزمایشی)',
    phone: '۰۲۱-۸۸۴۴۱۲۳۰',
    address: 'تهران، خیابان شریعتی، کوچه قنادی، پلاک ۱۴',
    logoDataUrl: '/assets/aistudio/1798227948359_1625ecdb.jpg',
    currencyDisplay: CurrencyDisplay.TOMAN,
    defaultPricingMethod: PricingMethod.MARKUP,
    defaultOverheadMethod: OverheadMethod.PERCENT_OF_DIRECT_COST,
    defaultOverheadValue: '15',
    defaultMaterialPriceMethod: MaterialPriceMethod.WEIGHTED_AVERAGE,
    priceRoundingStep: PriceRoundingStep.RIAL_10000,
    defaultTargetMarkupPercent: '45',
    defaultTargetMarginPercent: '32',
    adminPasswordHash: defaultDemoPw.hash,
    adminPasswordSalt: defaultDemoPw.salt,
    updatedAt: new Date().toISOString(),
  });

  // Materials
  const flour = await repo.saveMaterial({
    name: 'آرد قنادی سه صفر',
    category: 'آرد و غلات',
    primaryUnit: UnitType.KG,
    purchaseUnit: UnitType.KG,
    consumptionUnit: UnitType.G,
    purchaseToPrimaryFactor: '1',
    primaryToConsumptionFactor: '1000',
    minimumStock: '15',
    currentStock: '0',
    notes: 'آرد سفید الک‌شده مخصوص شیرینی خشک و تر',
    active: true,
  });

  const butter = await repo.saveMaterial({
    name: 'کره حیوانی نیوزلندی',
    category: 'لبنیات و چربی',
    primaryUnit: UnitType.KG,
    purchaseUnit: UnitType.KG,
    consumptionUnit: UnitType.G,
    purchaseToPrimaryFactor: '1',
    primaryToConsumptionFactor: '1000',
    minimumStock: '8',
    currentStock: '0',
    notes: 'کره ۸۲ درصد مخصوص خمیر هزارلا و تارت',
    active: true,
  });

  const pistachio = await repo.saveMaterial({
    name: 'مغز پسته سبز اعلا',
    category: 'مغزیجات',
    primaryUnit: UnitType.KG,
    purchaseUnit: UnitType.KG,
    consumptionUnit: UnitType.G,
    purchaseToPrimaryFactor: '1',
    primaryToConsumptionFactor: '1000',
    minimumStock: '5',
    currentStock: '0',
    notes: 'مغز پسته خردشده و پودرشده',
    active: true,
  });

  const chocolate = await repo.saveMaterial({
    name: 'شکلات تلخ ۵۵٪ بلژیکی',
    category: 'شکلات و کاکائو',
    primaryUnit: UnitType.KG,
    purchaseUnit: UnitType.KG,
    consumptionUnit: UnitType.G,
    purchaseToPrimaryFactor: '1',
    primaryToConsumptionFactor: '1000',
    minimumStock: '4',
    currentStock: '0',
    notes: 'برای گاناش و روکش کیک',
    active: true,
  });

  const sugar = await repo.saveMaterial({
    name: 'شکر سفید دانه ریز',
    category: 'شیرین‌کننده',
    primaryUnit: UnitType.KG,
    purchaseUnit: UnitType.KG,
    consumptionUnit: UnitType.G,
    purchaseToPrimaryFactor: '1',
    primaryToConsumptionFactor: '1000',
    minimumStock: '20',
    currentStock: '0',
    notes: '',
    active: true,
  });

  const saffron = await repo.saveMaterial({
    name: 'زعفران دم‌کرده غلیظ',
    category: 'طعم‌دهنده و ادویه',
    primaryUnit: UnitType.ML,
    purchaseUnit: UnitType.ML,
    consumptionUnit: UnitType.ML,
    purchaseToPrimaryFactor: '1',
    primaryToConsumptionFactor: '1',
    minimumStock: '200',
    currentStock: '0',
    notes: 'هر مثقال معادل ۲۵۰ میلی‌لیتر عصاره',
    active: true,
  });

  const boxPack = await repo.saveMaterial({
    name: 'جعبه کرافت قنادی یک‌کیلویی',
    category: 'بسته‌بندی',
    primaryUnit: UnitType.PCS,
    purchaseUnit: UnitType.PACK,
    consumptionUnit: UnitType.PCS,
    purchaseToPrimaryFactor: '20',
    primaryToConsumptionFactor: '1',
    minimumStock: '40',
    currentStock: '0',
    notes: 'هر بسته شامل ۲۰ عدد جعبه',
    active: true,
  });

  // Purchases (includes exact mandatory benchmark: 10 kg flour = 5,000,000 Rials)
  await repo.registerPurchase({
    materialId: flour.id,
    purchaseDate: addDaysIso(today, -14),
    supplier: 'عمده‌فروشی بهار',
    quantity: '10',
    unit: UnitType.KG,
    totalAmountRials: '5000000',
    notes: 'خرید کیسه ۱۰ کیلویی آرد قنادی (۵۰۰ ریال بر گرم)',
  });

  await repo.registerPurchase({
    materialId: butter.id,
    purchaseDate: addDaysIso(today, -10),
    supplier: 'پخش لبنیات پاک',
    quantity: '6',
    unit: UnitType.KG,
    totalAmountRials: '24000000',
    notes: 'کره قالبی کارگاهی',
  });

  await repo.registerPurchase({
    materialId: pistachio.id,
    purchaseDate: addDaysIso(today, -8),
    supplier: 'خشکبار رفسنجان',
    quantity: '4',
    unit: UnitType.KG,
    totalAmountRials: '48000000',
    notes: 'مغز پسته سبز دوپوست',
  });

  await repo.registerPurchase({
    materialId: chocolate.id,
    purchaseDate: addDaysIso(today, -7),
    supplier: 'تامین‌کننده شکلات کارگاه',
    quantity: '5',
    unit: UnitType.KG,
    totalAmountRials: '32500000',
    notes: 'تخته شکلات ۵۵ درصد',
  });

  await repo.registerPurchase({
    materialId: sugar.id,
    purchaseDate: addDaysIso(today, -12),
    supplier: 'عمده‌فروشی بهار',
    quantity: '25',
    unit: UnitType.KG,
    totalAmountRials: '11250000',
    notes: '',
  });

  await repo.registerPurchase({
    materialId: saffron.id,
    purchaseDate: addDaysIso(today, -5),
    supplier: 'زعفران قائنات',
    quantity: '500',
    unit: UnitType.ML,
    totalAmountRials: '18000000',
    notes: '',
  });

  await repo.registerPurchase({
    materialId: boxPack.id,
    purchaseDate: addDaysIso(today, -6),
    supplier: 'چاپ و بسته‌بندی نگار',
    quantity: '3',
    unit: UnitType.PACK,
    totalAmountRials: '9600000',
    notes: '۳ بسته ۲۰ عددی',
  });

  // Products & Recipes
  const baklava = await repo.saveProduct({
    name: 'باقلوا پسته و زعفران (بسته ۱ کیلویی)',
    imageUrl: '/src/assets/images/pastry_baklava_box_1798210321903.jpg',
    category: 'شیرینی سنتی و مجلسی',
    description: 'باقلوا لوزی لایه‌ای با کره حیوانی، پسته سبز و شربت زعفران',
    weightGrams: '1000',
    yieldCount: 1,
    active: true,
    suggestedPriceRials: '11500000',
  });

  const baklavaRecipe = await repo.saveRecipeVersion({
    productId: baklava.id,
    title: 'دستور استاندارد باقلوا پسته',
    notes: 'تولید سینی ۳ کیلویی معادل ۳ بسته یک‌کیلویی',
    yieldCount: 3,
    bakingWeightLossPercent: '6',
    items: [
      { id: 'ri_1', materialId: flour.id, quantity: '900', unit: UnitType.G },
      { id: 'ri_2', materialId: butter.id, quantity: '600', unit: UnitType.G },
      { id: 'ri_3', materialId: pistachio.id, quantity: '750', unit: UnitType.G },
      { id: 'ri_4', materialId: sugar.id, quantity: '850', unit: UnitType.G },
      { id: 'ri_5', materialId: saffron.id, quantity: '60', unit: UnitType.ML },
      { id: 'ri_6', materialId: boxPack.id, quantity: '3', unit: UnitType.PCS },
    ],
  });

  const chocoCake = await repo.saveProduct({
    name: 'کیک شکلاتی فندق با گاناش',
    imageUrl: '/src/assets/images/pastry_chocolate_cake_1798210340477.jpg',
    category: 'کیک مناسبتی',
    description: 'کیک سه لایه شکلاتی با گاناش براق ۵۵ درصد',
    weightGrams: '1800',
    yieldCount: 1,
    active: true,
    suggestedPriceRials: '14800000',
  });

  const chocoRecipe = await repo.saveRecipeVersion({
    productId: chocoCake.id,
    title: 'دستور کیک گاناش ۱۸۰۰ گرمی',
    notes: 'پخت در دمای ۱۷۵ درجه به مدت ۴۰ دقیقه',
    yieldCount: 1,
    bakingWeightLossPercent: '8',
    items: [
      { id: 'ri_7', materialId: flour.id, quantity: '450', unit: UnitType.G },
      { id: 'ri_8', materialId: chocolate.id, quantity: '550', unit: UnitType.G },
      { id: 'ri_9', materialId: butter.id, quantity: '300', unit: UnitType.G },
      { id: 'ri_10', materialId: sugar.id, quantity: '400', unit: UnitType.G },
      { id: 'ri_11', materialId: boxPack.id, quantity: '1', unit: UnitType.PCS },
    ],
  });

  const danish = await repo.saveProduct({
    name: 'سینی شیرینی دانمارکی و کروسان کره‌ای',
    imageUrl: '/src/assets/images/pastry_danish_croissant_1798210321617.jpg',
    category: 'شیرینی خشک و لایه‌ای',
    description: 'سینی ۱۲ عددی کروسان و دانمارکی با پودر قند',
    weightGrams: '1100',
    yieldCount: 1,
    active: true,
    suggestedPriceRials: '8200000',
  });

  await repo.saveRecipeVersion({
    productId: danish.id,
    title: 'خمیر هزارلا کره‌ای',
    notes: 'استراحت خمیر بین لایه‌گیری ۴ ساعت',
    yieldCount: 2,
    bakingWeightLossPercent: '10',
    items: [
      { id: 'ri_12', materialId: flour.id, quantity: '1000', unit: UnitType.G },
      { id: 'ri_13', materialId: butter.id, quantity: '550', unit: UnitType.G },
      { id: 'ri_14', materialId: sugar.id, quantity: '220', unit: UnitType.G },
      { id: 'ri_15', materialId: pistachio.id, quantity: '80', unit: UnitType.G },
    ],
  });

  const tart = await repo.saveProduct({
    name: 'تارتلت کرم زعفران و بادام (بسته ۶ عددی)',
    imageUrl: '/src/assets/images/pastry_saffron_tart_1798210340170.jpg',
    category: 'تارت و دسر',
    description: 'تارتلت ترد کره‌ای با کرم پاتیسیر زعفرانی و گل محمدی',
    weightGrams: '750',
    yieldCount: 1,
    active: true,
    suggestedPriceRials: '7400000',
  });

  await repo.saveRecipeVersion({
    productId: tart.id,
    title: 'تارتلت زعفرانی نسخه ۱',
    notes: '',
    yieldCount: 2,
    bakingWeightLossPercent: '5',
    items: [
      { id: 'ri_16', materialId: flour.id, quantity: '500', unit: UnitType.G },
      { id: 'ri_17', materialId: butter.id, quantity: '280', unit: UnitType.G },
      { id: 'ri_18', materialId: sugar.id, quantity: '240', unit: UnitType.G },
      { id: 'ri_19', materialId: saffron.id, quantity: '30', unit: UnitType.ML },
      { id: 'ri_20', materialId: pistachio.id, quantity: '100', unit: UnitType.G },
    ],
  });

  // Customers
  const cust1 = await repo.saveCustomer({
    name: 'مریم رضایی',
    phone: '09123456789',
    address: 'تهران، سعادت‌آباد، بلوار دریا، پلاک ۲۸',
    notes: 'مشتری ثابت سفارش‌های مناسبتی و پذیرایی',
  });

  const cust2 = await repo.saveCustomer({
    name: 'کافه گالری سپیدار',
    phone: '02122894510',
    address: 'تهران، جردن، خیابان ناهید شرقی، پلاک ۱۱',
    notes: 'تحویل هفتگی صبح‌ها ساعت ۹',
  });

  const cust3 = await repo.saveCustomer({
    name: 'امیرحسین مرادی',
    phone: '09127718820',
    address: 'تهران، نیاوران، خیابان مژده، پلاک ۶',
    notes: '',
  });

  // Orders across realistic lifecycle statuses
  const ord1 = await repo.saveOrder({
    customerId: cust1.id,
    orderDate: addDaysIso(today, -6),
    deliveryDate: addDaysIso(today, -2),
    notes: 'تحویل جعبه‌ها با روبان طلایی',
    items: [
      {
        id: 'oi_1',
        productId: baklava.id,
        productName: baklava.name,
        recipeId: baklavaRecipe.id,
        recipeVersion: 1,
        quantity: 2,
        unitSellingPriceRials: '11500000',
        lineTotalRials: '23000000',
      },
      {
        id: 'oi_2',
        productId: chocoCake.id,
        productName: chocoCake.name,
        recipeId: chocoRecipe.id,
        recipeVersion: 1,
        quantity: 1,
        unitSellingPriceRials: '14800000',
        lineTotalRials: '14800000',
      },
    ],
    discountRials: '800000',
    deliveryFeeRials: '1200000',
    commissionRials: '0',
    actualProductionCostRials: '22900000',
  });
  await repo.confirmOrderWithSnapshot(ord1.id, '650000');
  await repo.updateOrderStatus(ord1.id, OrderStatus.DELIVERED, 'تحویل کامل به مشتری');

  await repo.registerPayment({
    orderId: ord1.id,
    paymentDate: addDaysIso(today, -6),
    amountRials: '15000000',
    type: PaymentType.DEPOSIT,
    method: 'TRANSFER',
    referenceCode: 'TR-98412',
    notes: 'بیعانه اولیه سفارش',
  });
  await repo.registerPayment({
    orderId: ord1.id,
    paymentDate: addDaysIso(today, -2),
    amountRials: '23200000',
    type: PaymentType.PAYMENT,
    method: 'CARD',
    referenceCode: 'POS-4410',
    notes: 'تسویه کامل هنگام تحویل',
  });

  // Order 2: In Production with a voided payment example
  const ord2 = await repo.saveOrder({
    customerId: cust2.id,
    orderDate: addDaysIso(today, -2),
    deliveryDate: addDaysIso(today, 1),
    notes: 'ارسال صبح برای کافه',
    items: [
      {
        id: 'oi_3',
        productId: danish.id,
        productName: danish.name,
        quantity: 3,
        unitSellingPriceRials: '8200000',
        lineTotalRials: '24600000',
      },
      {
        id: 'oi_4',
        productId: tart.id,
        productName: tart.name,
        quantity: 2,
        unitSellingPriceRials: '7400000',
        lineTotalRials: '14800000',
      },
    ],
    discountRials: '1400000',
    deliveryFeeRials: '800000',
    commissionRials: '0',
  });
  await repo.confirmOrderWithSnapshot(ord2.id, '450000');
  await repo.updateOrderStatus(ord2.id, OrderStatus.IN_PRODUCTION, 'خمیر در مرحله استراحت و پخت');

  const erroneousPay = await repo.registerPayment({
    orderId: ord2.id,
    paymentDate: addDaysIso(today, -2),
    amountRials: '12000000',
    type: PaymentType.DEPOSIT,
    method: 'TRANSFER',
    referenceCode: 'ERR-102',
    notes: 'ثبت اشتباه مبلغ فیش',
  });
  await repo.voidPayment(erroneousPay.id, 'مغایرت مبلغ فیش بانکی و ثبت مبلغ صحیح');
  await repo.registerPayment({
    orderId: ord2.id,
    paymentDate: addDaysIso(today, -1),
    amountRials: '15000000',
    type: PaymentType.DEPOSIT,
    method: 'TRANSFER',
    referenceCode: 'TR-55801',
    notes: 'بیعانه صحیح دریافت‌شده',
  });

  // Order 3: Ready for delivery
  const ord3 = await repo.saveOrder({
    customerId: cust3.id,
    orderDate: addDaysIso(today, -1),
    deliveryDate: today,
    notes: 'نوشته روی جعبه: تولدت مبارک',
    items: [
      {
        id: 'oi_5',
        productId: chocoCake.id,
        productName: chocoCake.name,
        quantity: 1,
        unitSellingPriceRials: '14800000',
        lineTotalRials: '14800000',
      },
    ],
    discountRials: '0',
    deliveryFeeRials: '900000',
    commissionRials: '0',
  });
  await repo.confirmOrderWithSnapshot(ord3.id, '300000');
  await repo.updateOrderStatus(ord3.id, OrderStatus.READY_FOR_DELIVERY, 'آماده تحویل در یخچال کارگاه');
  await repo.registerPayment({
    orderId: ord3.id,
    paymentDate: addDaysIso(today, -1),
    amountRials: '5000000',
    type: PaymentType.DEPOSIT,
    method: 'CARD',
    referenceCode: 'POS-7192',
    notes: 'بیعانه ثبت سفارش',
  });

  // Workshop expenses
  await repo.saveExpense({
    date: addDaysIso(today, -15),
    category: ExpenseCategory.RENT,
    type: ExpenseType.FIXED,
    amountRials: '180000000',
    description: 'اجاره ماهانه فضای کارگاه',
    allocatedViaOverhead: true,
  });
  await repo.saveExpense({
    date: addDaysIso(today, -9),
    category: ExpenseCategory.UTILITIES,
    type: ExpenseType.VARIABLE,
    amountRials: '14500000',
    description: 'قبض برق و گاز فرهای قنادی',
    allocatedViaOverhead: true,
  });
  await repo.saveExpense({
    date: addDaysIso(today, -4),
    category: ExpenseCategory.REPAIRS,
    type: ExpenseType.VARIABLE,
    amountRials: '9200000',
    description: 'سرویس دوره‌ای همزن صنعتی و ترموستات فر',
    allocatedViaOverhead: false,
  });

  // Cost preset
  await repo.saveCostPreset({
    name: 'الگوی استاندارد کیک و شیرینی مجلسی',
    laborActivities: createDefaultLaborActivities(),
    packagingCostPerOrderRials: '450000',
    overheadMethod: OverheadMethod.PERCENT_OF_DIRECT_COST,
    overheadValue: '15',
    defaultWastePercent: '3',
  });
}
