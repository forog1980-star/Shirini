export enum CurrencyDisplay {
  RIAL = 'RIAL',
  TOMAN = 'TOMAN',
}

export enum UnitType {
  KG = 'KG',
  G = 'G',
  L = 'L',
  ML = 'ML',
  PCS = 'PCS',
  PACK = 'PACK',
  BOX = 'BOX',
  CUSTOM = 'CUSTOM',
}

export enum OrderStatus {
  DRAFT = 'DRAFT',
  REGISTERED = 'REGISTERED',
  CONFIRMED = 'CONFIRMED',
  PENDING_PRODUCTION = 'PENDING_PRODUCTION',
  IN_PRODUCTION = 'IN_PRODUCTION',
  READY_FOR_DELIVERY = 'READY_FOR_DELIVERY',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentType {
  DEPOSIT = 'DEPOSIT',
  PAYMENT = 'PAYMENT',
  OVERPAYMENT = 'OVERPAYMENT',
  REFUND = 'REFUND',
  VOID = 'VOID',
}

export enum PricingMethod {
  MARKUP = 'MARKUP',
  MARGIN = 'MARGIN',
}

export enum OverheadMethod {
  FIXED_PER_ORDER = 'FIXED_PER_ORDER',
  PER_PRODUCTION_HOUR = 'PER_PRODUCTION_HOUR',
  PER_UNIT_COUNT = 'PER_UNIT_COUNT',
  PERCENT_OF_DIRECT_COST = 'PERCENT_OF_DIRECT_COST',
}

export enum MaterialPriceMethod {
  WEIGHTED_AVERAGE = 'WEIGHTED_AVERAGE',
  LATEST_PRICE = 'LATEST_PRICE',
}

export enum ExpenseType {
  FIXED = 'FIXED',
  VARIABLE = 'VARIABLE',
}

export enum ExpenseCategory {
  RENT = 'RENT',
  UTILITIES = 'UTILITIES',
  REPAIRS = 'REPAIRS',
  DEPRECIATION = 'DEPRECIATION',
  GENERAL_SALARIES = 'GENERAL_SALARIES',
  TRANSPORT = 'TRANSPORT',
  OTHER = 'OTHER',
}

export enum PriceRoundingStep {
  NONE = 'NONE',
  RIAL_1000 = '1000',
  RIAL_10000 = '10000',
  RIAL_50000 = '50000',
}

export enum WorkspaceMode {
  REAL = 'REAL',
  DEMO = 'DEMO',
}

export enum UserRole {
  ADMIN = 'ADMIN',
  CASHIER = 'CASHIER',
  STAFF = 'STAFF',
}

export type AppModuleId =
  | 'dashboard'
  | 'orders'
  | 'customers'
  | 'products'
  | 'materials'
  | 'purchases'
  | 'costing'
  | 'pricing'
  | 'expenses'
  | 'payments'
  | 'reports'
  | 'exports'
  | 'settings'
  | 'guide'
  | 'about';

export interface StaffAccount {
  id: string;
  fullName: string;
  username: string;
  role: UserRole;
  passwordHash: string;
  passwordSalt: string;
  allowedModules: AppModuleId[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveUserSession {
  userId: string;
  fullName: string;
  username: string;
  role: UserRole;
  allowedModules: AppModuleId[];
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Material {
  id: string;
  name: string;
  category: string;
  primaryUnit: UnitType;
  purchaseUnit: UnitType;
  consumptionUnit: UnitType;
  customUnitLabel?: string;
  /** Number of primaryUnits per 1 purchaseUnit when custom/pack/box */
  purchaseToPrimaryFactor: string;
  /** Number of consumptionUnits per 1 primaryUnit when custom/pack/box */
  primaryToConsumptionFactor: string;
  minimumStock: string; // in primaryUnit
  currentStock: string; // in primaryUnit
  notes: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialPurchase {
  id: string;
  materialId: string;
  purchaseDate: string; // YYYY-MM-DD (Gregorian ISO)
  supplier: string;
  quantity: string;
  unit: UnitType;
  totalAmountRials: string;
  unitPriceInPurchaseUnitRials: string;
  unitPriceInPrimaryUnitRials: string;
  notes: string;
  createdAt: string;
}

export enum StockAdjustmentType {
  STOCKTAKE = 'STOCKTAKE',
  WASTE = 'WASTE',
  ORDER_DELIVERY = 'ORDER_DELIVERY',
  QUICK_SALE = 'QUICK_SALE',
  CORRECTION = 'CORRECTION',
}

export interface StockAdjustment {
  id: string;
  materialId: string;
  date: string; // YYYY-MM-DD
  type: StockAdjustmentType;
  previousStockPrimary: string;
  deltaPrimary: string; // Signed value in material primaryUnit
  newStockPrimary: string;
  reason: string;
  relatedOrderId?: string;
  createdAt: string;
}

export interface Product {
  id: string;
  name: string;
  imageUrl: string;
  category: string;
  description: string;
  weightGrams: string; // total batch/product weight in grams
  yieldCount: number; // pieces per recipe batch
  active: boolean;
  suggestedPriceRials: string;
  defaultRecipeId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecipeItem {
  id: string;
  materialId: string;
  quantity: string;
  unit: UnitType;
}

export interface Recipe {
  id: string;
  productId: string;
  version: number;
  title: string;
  notes: string;
  yieldCount: number;
  bakingWeightLossPercent: string; // Physical shrinkage only — never billed separately
  items: RecipeItem[];
  isActive: boolean;
  createdAt: string;
}

export interface LaborActivityInput {
  activity: 'PREP' | 'MIXING' | 'BAKING' | 'DECORATING' | 'PACKAGING';
  mode: 'HOURLY' | 'FIXED';
  hours: string;
  hourlyRateRials: string;
  fixedAmountRials: string;
}

export interface CostingInput {
  materialsCostRials: string;
  laborActivities: LaborActivityInput[];
  packagingCostRials: string;
  overheadMethod: OverheadMethod;
  overheadValue: string; // Rials or percent or rate depending on method
  productionHours: string;
  unitCount: number;
  totalWeightGrams: string;
  wasteUnusableMaterialsRials: string;
  wasteDamagedProductsRials: string;
  wastePackagingRials: string;
  /** Physical baking shrinkage % for yield/weight output only; never added as money waste */
  bakingWeightLossPercent: string;
}

export interface CostingResult {
  materialsCostRials: string;
  directLaborCostRials: string;
  packagingCostRials: string;
  directCostTotalRials: string;
  overheadCostRials: string;
  independentWasteCostRials: string;
  totalProductionCostRials: string;
  effectiveOutputWeightGrams: string;
  costPerUnitRials: string;
  costPerKgRials: string;
}

export interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  recipeId?: string;
  recipeVersion?: number;
  quantity: number;
  unitSellingPriceRials: string;
  lineTotalRials: string;
}

export interface OrderItemMaterialSnapshot {
  orderItemId: string;
  productId: string;
  materialId: string;
  materialName: string;
  consumedQuantity: string;
  consumptionUnit: UnitType;
  unitPriceRials: string;
  totalCostRials: string;
  priceMissing: boolean;
}

export interface OrderSnapshot {
  capturedAt: string;
  priceMethodUsed: MaterialPriceMethod;
  overheadMethodUsed: OverheadMethod;
  itemMaterials: OrderItemMaterialSnapshot[];
  costBreakdown: CostingResult;
  sellingCostRials: string; // commission + packaging extras/delivery borne by workshop if any
  grossSalesRials: string;
  discountRials: string;
  deliveryFeeRials: string;
  commissionRials: string;
  netRevenueRials: string;
  projectedProfitRials: string;
  projectedMarginPercent: string;
}

export interface OrderHistoryEntry {
  id: string;
  timestamp: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  note: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  orderDate: string; // YYYY-MM-DD
  deliveryDate: string; // YYYY-MM-DD
  notes: string;
  status: OrderStatus;
  items: OrderItem[];
  discountRials: string;
  deliveryFeeRials: string;
  commissionRials: string;
  totalAmountRials: string;
  snapshot?: OrderSnapshot;
  actualProductionCostRials?: string; // Optional post-production actual cost for variance & final profit
  cancellationReason?: string;
  cancelledAt?: string;
  inventoryDeductedAt?: string;
  inventoryDeductions?: Array<{
    materialId: string;
    materialName: string;
    qtyPrimary: string;
  }>;
  isQuickSale?: boolean;
  history: OrderHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  orderId: string;
  customerId: string;
  paymentDate: string; // YYYY-MM-DD
  amountRials: string; // Always positive magnitude; direction determined by type
  type: PaymentType;
  method: 'CASH' | 'CARD' | 'TRANSFER' | 'OTHER';
  referenceCode: string;
  notes: string;
  voidedByPaymentId?: string;
  voidReason?: string;
  voidedAt?: string;
  isVoided: boolean;
  createdAt: string;
}

export interface WorkshopExpense {
  id: string;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  type: ExpenseType;
  amountRials: string;
  description: string;
  allocatedViaOverhead: boolean; // Helps prevent double-counting with order overhead
  createdAt: string;
}

export interface CostPreset {
  id: string;
  name: string;
  laborActivities: LaborActivityInput[];
  packagingCostPerOrderRials: string;
  overheadMethod: OverheadMethod;
  overheadValue: string;
  defaultWastePercent: string;
  createdAt: string;
}

export interface WorkshopSettings {
  id: 'workshop_settings';
  workshopName: string;
  phone: string;
  address: string;
  logoDataUrl: string;
  currencyDisplay: CurrencyDisplay;
  defaultPricingMethod: PricingMethod;
  defaultOverheadMethod: OverheadMethod;
  defaultOverheadValue: string;
  defaultMaterialPriceMethod: MaterialPriceMethod;
  priceRoundingStep: PriceRoundingStep;
  defaultTargetMarkupPercent: string;
  defaultTargetMarginPercent: string;
  adminPasswordHash?: string;
  adminPasswordSalt?: string;
  staffAccounts?: StaffAccount[];
  lastBackupAt?: string;
  lastBackupChecksum?: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
}

export interface BackupPayload {
  schemaVersion: number;
  app: 'SHIRINIYAR';
  exportedAt: string;
  checksum: string;
  data: {
    settings: WorkshopSettings;
    customers: Customer[];
    materials: Material[];
    purchases: MaterialPurchase[];
    stockAdjustments?: StockAdjustment[];
    products: Product[];
    recipes: Recipe[];
    orders: Order[];
    payments: Payment[];
    expenses: WorkshopExpense[];
    costPresets: CostPreset[];
    auditLogs: AuditLogEntry[];
  };
}
