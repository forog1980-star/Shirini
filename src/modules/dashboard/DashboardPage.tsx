import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { AlertTriangle, CheckCircle2, ClipboardList, Clock, Plus, ShoppingBag, ShoppingCart, Zap } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { OrderStatus, WorkspaceMode } from '../../types/domain.ts';
import {
  analyzeDashboardLowStock,
  buildWeeklyOrdersChartSeries,
  calculateOrderThreeProfits,
  d,
  formatMoney,
  getUnitLabelFa,
  summarizeOrderPayments,
} from '../../lib/finance/index.ts';
import {
  diffDaysIso,
  formatJalaliDate,
  getJalaliMonthKey,
  getJalaliMonthName,
  isoToJalali,
  todayIsoDate,
} from '../../lib/dates/jalali.ts';
import { formatNumberFa, toPersianDigits } from '../../lib/numbers/persian.ts';
import { CostShareDonut, SimpleBarChart } from '../../components/Charts.tsx';
import { MoneyDisplay } from '../../components/MoneyDisplay.tsx';

const WeeklyOrdersRechartsChart = React.lazy(
  () => import('../../components/WeeklyOrdersChart.tsx')
);
const QuickSaleModal = React.lazy(() =>
  import('../../components/QuickSaleModal.tsx').then((m) => ({ default: m.QuickSaleModal }))
);
const DailyPrepSheetModal = React.lazy(() =>
  import('../../components/DailyPrepSheetModal.tsx').then((m) => ({
    default: m.DailyPrepSheetModal,
  }))
);

export const DashboardPage: React.FC = () => {
  const {
    orders,
    payments,
    materials,
    purchases,
    products,
    recipes,
    customers,
    settings,
    mode,
    demoPermanentlyEnded,
    switchMode,
    setActiveModule,
  } = useWorkshop();

  const [salesGranularity, setSalesGranularity] = useState<'daily' | 'monthly'>('daily');
  const [quickSaleOpen, setQuickSaleOpen] = useState(false);
  const [prepSheetOpen, setPrepSheetOpen] = useState(false);
  const today = todayIsoDate();

  const metrics = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== OrderStatus.CANCELLED);
    const pendingProd = orders.filter(
      (o) => o.status === OrderStatus.CONFIRMED || o.status === OrderStatus.PENDING_PRODUCTION
    ).length;
    const inProd = orders.filter((o) => o.status === OrderStatus.IN_PRODUCTION).length;
    const readyDelivery = orders.filter((o) => o.status === OrderStatus.READY_FOR_DELIVERY).length;
    const delivered = orders.filter((o) => o.status === OrderStatus.DELIVERED).length;

    let totalSales = new Decimal(0);
    let totalProdCost = new Decimal(0);
    let totalProjectedProfit = new Decimal(0);
    let totalFinalProfit = new Decimal(0);
    let totalCollected = new Decimal(0);
    let totalReceivables = new Decimal(0);

    let sumMaterials = new Decimal(0);
    let sumLabor = new Decimal(0);
    let sumPackaging = new Decimal(0);
    let sumOverhead = new Decimal(0);
    let sumWaste = new Decimal(0);

    for (const order of activeOrders) {
      totalSales = totalSales.plus(d(order.totalAmountRials));
      const orderPayments = payments.filter((p) => p.orderId === order.id);
      const paySummary = summarizeOrderPayments(order.totalAmountRials, orderPayments);
      totalCollected = totalCollected.plus(d(paySummary.netCollectedRials));
      totalReceivables = totalReceivables.plus(d(paySummary.remainingBalanceRials));

      const profits = calculateOrderThreeProfits(order, paySummary.netCollectedRials);
      totalProjectedProfit = totalProjectedProfit.plus(d(profits.projectedProfitRials));
      if (profits.finalProfitRials !== null) {
        totalFinalProfit = totalFinalProfit.plus(d(profits.finalProfitRials));
      }

      if (order.snapshot) {
        const cb = order.snapshot.costBreakdown;
        totalProdCost = totalProdCost.plus(
          order.actualProductionCostRials ? d(order.actualProductionCostRials) : d(cb.totalProductionCostRials)
        );
        sumMaterials = sumMaterials.plus(d(cb.materialsCostRials));
        sumLabor = sumLabor.plus(d(cb.directLaborCostRials));
        sumPackaging = sumPackaging.plus(d(cb.packagingCostRials));
        sumOverhead = sumOverhead.plus(d(cb.overheadCostRials));
        sumWaste = sumWaste.plus(d(cb.independentWasteCostRials));
      }
    }

    const lowStockDetails = analyzeDashboardLowStock({
      orders,
      products,
      recipes,
      materials,
      purchases,
      priceMethod: settings.defaultMaterialPriceMethod,
      getUnitLabelFa,
    });

    const upcomingOrders = activeOrders
      .filter((o) => o.status !== OrderStatus.DELIVERED)
      .filter((o) => {
        const diff = diffDaysIso(today, o.deliveryDate);
        return diff >= -1 && diff <= 4;
      })
      .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));

    return {
      totalCount: orders.length,
      pendingProd,
      inProd,
      readyDelivery,
      delivered,
      totalSales: totalSales.toFixed(),
      totalProdCost: totalProdCost.toFixed(),
      totalProjectedProfit: totalProjectedProfit.toFixed(),
      totalFinalProfit: totalFinalProfit.toFixed(),
      totalCollected: totalCollected.toFixed(),
      totalReceivables: totalReceivables.toFixed(),
      lowStockDetails,
      upcomingOrders,
      costBreakdownSums: {
        materials: sumMaterials.toNumber(),
        labor: sumLabor.toNumber(),
        packaging: sumPackaging.toNumber(),
        overhead: sumOverhead.toNumber(),
        waste: sumWaste.toNumber(),
      },
    };
  }, [orders, payments, materials, purchases, products, recipes, settings.defaultMaterialPriceMethod, today]);

  const salesSeries = useMemo(() => {
    const active = orders.filter((o) => o.status !== OrderStatus.CANCELLED);
    const map = new Map<string, { label: string; sales: Decimal; profit: Decimal }>();

    for (const o of active) {
      const key = salesGranularity === 'daily' ? o.orderDate : getJalaliMonthKey(o.orderDate);
      const label =
        salesGranularity === 'daily'
          ? formatJalaliDate(o.orderDate)
          : (() => {
              const j = isoToJalali(o.orderDate);
              return `${getJalaliMonthName(j.jm)} ${toPersianDigits(j.jy)}`;
            })();
      const entry = map.get(key) ?? { label, sales: new Decimal(0), profit: new Decimal(0) };
      entry.sales = entry.sales.plus(d(o.totalAmountRials));
      const orderPay = summarizeOrderPayments(
        o.totalAmountRials,
        payments.filter((p) => p.orderId === o.id)
      );
      const profits = calculateOrderThreeProfits(o, orderPay.netCollectedRials);
      entry.profit = entry.profit.plus(d(profits.projectedProfitRials));
      map.set(key, entry);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-7)
      .map(([key, v]) => ({
        id: key,
        label: v.label,
        value: v.sales.toNumber(),
        secondaryValue: Math.max(0, v.profit.toNumber()),
        formattedValue: formatMoney(v.sales, settings.currencyDisplay),
        formattedSecondary: `سود ${formatMoney(v.profit, settings.currencyDisplay)}`,
      }));
  }, [orders, payments, salesGranularity, settings.currencyDisplay]);

  const varianceSeries = useMemo(() => {
    return orders
      .filter((o) => o.snapshot && o.actualProductionCostRials)
      .slice(0, 6)
      .map((o) => {
        const est = d(o.snapshot!.costBreakdown.totalProductionCostRials);
        const act = d(o.actualProductionCostRials!);
        return {
          id: o.id,
          label: `سفارش ${toPersianDigits(o.orderNumber)}`,
          value: est.toNumber(),
          secondaryValue: act.toNumber(),
          formattedValue: `برآورد ${formatMoney(est, settings.currencyDisplay)}`,
          formattedSecondary: `واقعی ${formatMoney(act, settings.currencyDisplay)}`,
        };
      });
  }, [orders, settings.currencyDisplay]);

  const weeklyOrdersSeries = useMemo(
    () =>
      buildWeeklyOrdersChartSeries({
        orders,
        payments,
        asOfDate: today,
        currencyDisplay: settings.currencyDisplay,
        weeksCount: 8,
      }),
    [orders, payments, today, settings.currencyDisplay]
  );

  const dashboardIconSrc = settings.logoDataUrl || '/assets/aistudio/1798227948359_1625ecdb.jpg';

  if (orders.length === 0 && materials.length === 0) {
    return (
      <div className="space-y-3">
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-3.5">
            <img
              src={dashboardIconSrc}
              alt={settings.workshopName}
              className="w-14 h-14 rounded-full object-cover border border-[#E5D9C8] bg-white shrink-0"
            />
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[#3D2417]">
                به {settings.workshopName} خوش آمدید
              </h2>
              <p className="text-xs text-[#5C4334] leading-relaxed max-w-3xl">
                {demoPermanentlyEnded
                  ? 'در کارگاه شما هنوز اطلاعاتی ثبت نشده است. هیچ عدد ساختگی در داشبورد نمایش داده نمی‌شود؛ می‌توانید از دسترسی‌های سریع زیر اولین ماده اولیه، محصول یا سفارش خود را ثبت کنید.'
                  : 'در محیط کارگاه هنوز اطلاعاتی ثبت نشده است. هیچ عدد ساختگی در داشبورد نمایش داده نمی‌شود؛ می‌توانید اولین ماده اولیه یا سفارش خود را ثبت کنید یا برای بررسی امکانات به محیط آزمایشی بروید.'}
              </p>
            </div>
          </div>
          <div className="pt-3 border-t border-[#EFE6D8] grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-stretch">
            <button
              type="button"
              onClick={() => setActiveModule('materials')}
              className="press-tile w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xs bg-[#3D2417] px-4 py-2.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221] whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>ثبت اولین ماده اولیه</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('orders')}
              className="press-tile w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-4 py-2.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8] whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span>ثبت سفارش جدید</span>
            </button>
            {mode === WorkspaceMode.REAL && !demoPermanentlyEnded ? (
              <button
                type="button"
                onClick={() => void switchMode(WorkspaceMode.DEMO)}
                className="press-tile w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xs border border-[#C89B3C] bg-[#FFFDF9] px-4 py-2.5 text-xs font-medium text-[#B86B2B] hover:bg-[#FAF6F0] whitespace-nowrap"
              >
                <span>ورود به محیط آزمایشی</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveModule('products')}
                className="press-tile w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xs border border-[#C89B3C] bg-[#FFFDF9] px-4 py-2.5 text-xs font-medium text-[#3D2417] hover:bg-[#FAF6F0] whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0 text-[#B86B2B]" />
                <span>تعریف محصول و دستور</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* 0. Workshop Identity Banner */}
      <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] px-3.5 py-2.5 flex items-center gap-3">
        <img
          src={dashboardIconSrc}
          alt={settings.workshopName}
          className="w-12 h-12 rounded-full object-cover border border-[#E5D9C8] bg-white shrink-0"
        />
        <div className="min-w-0">
          <div className="text-sm font-bold text-[#3D2417] truncate">{settings.workshopName}</div>
          <div className="text-[11px] text-[#7C6556] truncate">
            نمای کلی کارگاه شیرینی‌یار · {formatJalaliDate(today, true)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setActiveModule('orders')}
          className="press-tile min-h-[40px] rounded-xs bg-[#3D2417] px-3 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221] flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
          <span>سفارش‌ها و ثبت سفارش</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveModule('purchases')}
          className="press-tile min-h-[40px] rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs font-medium text-[#3D2417] hover:bg-[#F3ECE1] flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <ShoppingCart className="w-3.5 h-3.5 shrink-0 text-[#B86B2B]" />
          <span>خرید مواد و برآورد صف</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveModule('materials')}
          className="press-tile min-h-[40px] rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs font-medium text-[#3D2417] hover:bg-[#F3ECE1] flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5 shrink-0 text-[#B86B2B]" />
          <span>انبار مواد اولیه</span>
        </button>
      </div>

      {/* Quick Workshop Actions (Walk-in Sale, Daily Prep Sheet, Stocktake) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setQuickSaleOpen(true)}
          className="press-tile min-h-[40px] rounded-xs border border-[#C89B3C] bg-[#FAF6F0] px-3 py-2 text-xs font-semibold text-[#3D2417] hover:bg-[#EFE6D8] flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <Zap className="w-3.5 h-3.5 shrink-0 text-[#B86B2B]" />
          <span>فروش سریع حضوری</span>
        </button>
        <button
          type="button"
          onClick={() => setPrepSheetOpen(true)}
          className="press-tile min-h-[40px] rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs font-medium text-[#3D2417] hover:bg-[#F3ECE1] flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <ClipboardList className="w-3.5 h-3.5 shrink-0 text-[#B86B2B]" />
          <span>لیست پخت روزانه</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveModule('materials')}
          className="press-tile min-h-[40px] rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs font-medium text-[#3D2417] hover:bg-[#F3ECE1] flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <span>انبارگردانی و ضایعات</span>
        </button>
      </div>

      {/* 1. TOP Low Stock & Production Queue Shortage Alert Panel */}
      {metrics.lowStockDetails.length > 0 ? (
        <section className="rounded-sm border border-amber-400/70 bg-[#FFFDF9] p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFE6D8]">
            <div className="flex flex-wrap items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <h2 className="text-sm font-bold text-[#3D2417]">
                هشدار کمبود مواد اولیه و مصرف صف تولید ({formatNumberFa(metrics.lowStockDetails.length, 0)} قلم)
              </h2>
              {metrics.lowStockDetails.some((i) => i.isQueueShortage) && (
                <span className="rounded-xs border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                  {formatNumberFa(metrics.lowStockDetails.filter((i) => i.isQueueShortage).length, 0)} قلم کسری فوری صف تولید
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveModule('materials')}
                className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
              >
                مشاهده انبار مواد
              </button>
              <button
                type="button"
                onClick={() => setActiveModule('purchases')}
                className="inline-flex items-center gap-1.5 rounded-xs bg-[#3D2417] px-3 py-1.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                برآورد و خرید فوری
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {metrics.lowStockDetails.map((item) => {
              const {
                material: m,
                currentPrimary,
                currentConsumption,
                minimumPrimary,
                committedPrimary,
                committedConsumption,
                committedOrderBreakdowns,
                totalConsumedConsumption,
                afterQueuePrimary,
                totalNeedWithOrdersPrimary,
                recommendedBuyPurchaseUnit,
                recipeUsages,
                isBelowMinimum,
                severity,
                estimatedRestockRials,
                lastPurchaseDate,
                lastSupplier,
              } = item;
              const unitLabel = getUnitLabelFa(m.primaryUnit, m.customUnitLabel);
              const consUnitLabel = getUnitLabelFa(m.consumptionUnit, m.customUnitLabel);
              const purchaseUnitLabel = getUnitLabelFa(m.purchaseUnit, m.customUnitLabel);
              const showConsCurrent = m.primaryUnit !== m.consumptionUnit;
              const currentDec = d(currentPrimary);
              const committedDec = d(committedPrimary);
              const afterQueueDec = d(afterQueuePrimary);
              const needTotalDec = d(totalNeedWithOrdersPrimary);
              const recPurchaseDec = d(recommendedBuyPurchaseUnit);
              const totalConsumedDec = d(totalConsumedConsumption);

              const severityText =
                severity === 'out'
                  ? 'اتمام موجودی'
                  : severity === 'queue_shortage'
                  ? 'کمبود برای صف تولید'
                  : severity === 'critical'
                  ? 'کمبود بحرانی (زیر ۵۰٪)'
                  : !isBelowMinimum
                  ? 'کسری ذخیره پس از صف'
                  : 'زیر حداقل مجاز';
              const severityClass =
                severity === 'out' || severity === 'queue_shortage'
                  ? 'text-red-800 border-red-300 bg-red-50/70'
                  : severity === 'critical'
                  ? 'text-red-700 border-amber-300 bg-amber-50/60'
                  : 'text-amber-900 border-[#E5D9C8] bg-[#FAF6F0]';

              return (
                <div
                  key={m.id}
                  onClick={() => setActiveModule('purchases')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setActiveModule('purchases');
                  }}
                  className={`press-tile cursor-pointer rounded-sm border p-3 space-y-2 text-xs ${severityClass}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[#2A1810] truncate">{m.name}</div>
                      <div className="text-[11px] text-[#7C6556] truncate">{m.category}</div>
                    </div>
                    <span className="text-[11px] font-bold shrink-0">{severityText}</span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-[#E5D9C8]/80 text-[11px] tabular-nums">
                    <div>
                      <div className="text-[#7C6556]">موجودی فعلی</div>
                      <div className={`font-bold ${currentDec.lte(d(minimumPrimary)) ? 'text-red-700' : 'text-[#2A1810]'}`}>
                        {formatNumberFa(currentPrimary, 2)} {unitLabel}
                      </div>
                      {showConsCurrent && (
                        <div className="text-[10px] text-[#7C6556]">
                          ({formatNumberFa(currentConsumption, 0)} {consUnitLabel})
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-[#7C6556]">مصرف صف تولید</div>
                      <div className="font-bold text-[#3D2417]">
                        {committedDec.gt(0)
                          ? `${formatNumberFa(committedPrimary, 2)} ${unitLabel}`
                          : `۰ ${unitLabel}`}
                      </div>
                      {showConsCurrent && committedDec.gt(0) && (
                        <div className="text-[10px] text-[#7C6556]">
                          ({formatNumberFa(committedConsumption, 0)} {consUnitLabel})
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-[#7C6556]">مانده پس از صف</div>
                      <div
                        className={`font-bold ${
                          afterQueueDec.lt(0)
                            ? 'text-red-700'
                            : afterQueueDec.lte(d(minimumPrimary))
                            ? 'text-[#B86B2B]'
                            : 'text-emerald-800'
                        }`}
                      >
                        {formatNumberFa(afterQueuePrimary, 2)} {unitLabel}
                      </div>
                      <div className="text-[10px] text-[#7C6556]">
                        حداقل: {formatNumberFa(minimumPrimary, 2)}
                      </div>
                    </div>
                  </div>

                  {/* Exact Consumption Quantities Breakdown */}
                  <div className="pt-1.5 border-t border-[#E5D9C8]/70 space-y-1 text-[11px] text-[#4B3629] tabular-nums">
                    <div className="font-semibold text-[#3D2417]">جزئیات دقیق مقادیر مصرفی:</div>

                    {committedOrderBreakdowns.length > 0 ? (
                      <div className="rounded-xs border border-[#E5D9C8]/80 bg-[#FFFDF9]/80 px-2 py-1.5 space-y-0.5 text-[10px]">
                        {committedOrderBreakdowns.slice(0, 4).map((ob) => (
                          <div key={ob.orderId} className="flex items-center justify-between gap-2">
                            <span className="text-[#5C4334]">
                              سفارش {toPersianDigits(ob.orderNumber)} ({formatJalaliDate(ob.deliveryDate)}):
                            </span>
                            <span className="font-bold text-[#3D2417] shrink-0">
                              {formatNumberFa(ob.qtyConsumption, 1)} {consUnitLabel}
                              {showConsCurrent ? ` (${formatNumberFa(ob.qtyPrimary, 2)} ${unitLabel})` : ''}
                            </span>
                          </div>
                        ))}
                        {committedOrderBreakdowns.length > 4 && (
                          <div className="text-[#7C6556]">
                            و {formatNumberFa(committedOrderBreakdowns.length - 4, 0)} سفارش دیگر در صف...
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#5C4334]">مصرف سفارش‌های جاری:</span>
                        <span className="font-semibold text-[#5C4334]">۰ (بدون سفارش باز)</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5C4334]">کل مصرف ثبت‌شده در تاریخچه سفارش‌ها:</span>
                      <span className="font-semibold text-[#3D2417] shrink-0">
                        {totalConsumedDec.gt(0)
                          ? `${formatNumberFa(totalConsumedConsumption, 1)} ${consUnitLabel}`
                          : '۰'}
                      </span>
                    </div>

                    {needTotalDec.gt(0) && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#5C4334]">پیشنهاد خرید (صف + حداقل مجاز):</span>
                        <span className="font-bold text-[#B86B2B] shrink-0">
                          {formatNumberFa(recPurchaseDec.toFixed(), 2)} {purchaseUnitLabel}
                          {m.purchaseUnit !== m.primaryUnit
                            ? ` (${formatNumberFa(totalNeedWithOrdersPrimary, 2)} ${unitLabel})`
                            : ''}
                        </span>
                      </div>
                    )}

                    {recipeUsages.length > 0 && (
                      <div className="text-[10px] text-[#5C4334] leading-relaxed pt-0.5">
                        <span className="font-medium text-[#3D2417]">مصرف در دستور ساخت: </span>
                        {recipeUsages
                          .slice(0, 3)
                          .map(
                            (ru) =>
                              `${ru.productName}: ${formatNumberFa(ru.perUnitQty, 1)} ${ru.unitLabel}/واحد`
                          )
                          .join(' · ')}
                        {recipeUsages.length > 3 ? ` · و ${formatNumberFa(recipeUsages.length - 3, 0)} محصول دیگر` : ''}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E5D9C8]/60 text-[11px] text-[#5C4334]">
                    <span className="truncate">
                      {lastPurchaseDate
                        ? `آخرین خرید: ${formatJalaliDate(lastPurchaseDate)}${lastSupplier ? ` (${lastSupplier})` : ''}`
                        : 'بدون سابقه خرید'}
                    </span>
                    {estimatedRestockRials && (
                      <span className="font-semibold text-[#3D2417] shrink-0">
                        برآورد تامین: <MoneyDisplay rials={estimatedRestockRials} />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-800 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>وضعیت انبار مواد اولیه عادی است؛ همه اقلام فعال بالاتر از حداقل موجودی و نیاز صف تولید هستند.</span>
          </div>
          <button
            type="button"
            onClick={() => setActiveModule('purchases')}
            className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
          >
            ثبت خرید مواد
          </button>
        </section>
      )}

      {/* 2. Order Pipeline Counts (Compact Row) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {[
          { label: 'کل سفارش‌ها', val: metrics.totalCount },
          { label: 'در انتظار تولید', val: metrics.pendingProd },
          { label: 'در حال تولید', val: metrics.inProd },
          { label: 'آماده تحویل', val: metrics.readyDelivery },
          { label: 'تحویل‌شده', val: metrics.delivered },
        ].map((item) => (
          <div
            key={item.label}
            onClick={() => setActiveModule('orders')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setActiveModule('orders');
            }}
            className="press-tile cursor-pointer rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-2.5 flex items-center justify-between gap-2"
          >
            <span className="text-xs text-[#7C6556]">{item.label}</span>
            <span className="text-lg font-bold text-[#3D2417] tabular-nums">
              {formatNumberFa(item.val, 0)}
            </span>
          </div>
        ))}
      </div>

      {/* 3. Financial KPI Grid (3-Column Alignment) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
          <div className="text-xs text-[#7C6556]">فروش کل (سفارش‌های فعال)</div>
          <div className="mt-1 text-lg font-bold text-[#3D2417]">
            <MoneyDisplay rials={metrics.totalSales} />
          </div>
          <div className="mt-0.5 text-[11px] text-[#7C6556]">
            هزینه تولید ثبت‌شده: <MoneyDisplay rials={metrics.totalProdCost} />
          </div>
        </div>

        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
          <div className="text-xs text-[#7C6556]">سود پیش‌بینی‌شده / سود نهایی</div>
          <div className="mt-1 text-lg font-bold text-[#B86B2B]">
            <MoneyDisplay rials={metrics.totalProjectedProfit} />
          </div>
          <div className="mt-0.5 text-[11px] text-[#5C4334]">
            سود نهایی سفارش‌های تکمیل‌شده: <MoneyDisplay rials={metrics.totalFinalProfit} />
          </div>
        </div>

        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
          <div className="text-xs text-[#7C6556]">مبالغ وصول‌شده و مانده مطالبات</div>
          <div className="mt-1 text-lg font-bold text-emerald-800">
            <MoneyDisplay rials={metrics.totalCollected} />
          </div>
          <div className="mt-0.5 text-[11px] text-[#5C4334]">
            مانده مطالبات از مشتریان: <MoneyDisplay rials={metrics.totalReceivables} className="font-semibold text-[#3D2417]" />
          </div>
        </div>
      </div>

      {/* 4. Recharts Weekly Orders Analysis */}
      <React.Suspense
        fallback={
          <div className="h-64 rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3.5 text-xs text-[#7C6556] flex items-center justify-center">
            در حال بارگذاری نمودار هفتگی...
          </div>
        }
      >
        <WeeklyOrdersRechartsChart
          data={weeklyOrdersSeries}
          currencyDisplay={settings.currencyDisplay}
        />
      </React.Suspense>

      {/* 5. 3-Column Analytics Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5 items-stretch">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 bg-[#EFE6D8] rounded-xs">
              <button
                type="button"
                onClick={() => setSalesGranularity('daily')}
                className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors ${
                  salesGranularity === 'daily' ? 'bg-[#FFFDF9] text-[#3D2417]' : 'text-[#5C4334]'
                }`}
              >
                فروش روزانه
              </button>
              <button
                type="button"
                onClick={() => setSalesGranularity('monthly')}
                className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors ${
                  salesGranularity === 'monthly' ? 'bg-[#FFFDF9] text-[#3D2417]' : 'text-[#5C4334]'
                }`}
              >
                فروش ماهانه
              </button>
            </div>
          </div>
          <SimpleBarChart
            title={salesGranularity === 'daily' ? 'روند فروش و سود روزانه' : 'روند فروش و سود ماهانه'}
            subtitle="محاسبه مستقیم از سفارش‌های فعال"
            data={salesSeries}
            primaryLabel="فروش"
            secondaryLabel="سود"
          />
        </div>

        <CostShareDonut
          title="سهم اجزای هزینه تولید (Snapshot)"
          slices={[
            {
              label: 'مواد اولیه',
              value: metrics.costBreakdownSums.materials,
              color: '#3D2417',
              formattedValue: formatMoney(metrics.costBreakdownSums.materials, settings.currencyDisplay),
            },
            {
              label: 'دستمزد مستقیم',
              value: metrics.costBreakdownSums.labor,
              color: '#B86B2B',
              formattedValue: formatMoney(metrics.costBreakdownSums.labor, settings.currencyDisplay),
            },
            {
              label: 'سربار کارگاه',
              value: metrics.costBreakdownSums.overhead,
              color: '#C89B3C',
              formattedValue: formatMoney(metrics.costBreakdownSums.overhead, settings.currencyDisplay),
            },
            {
              label: 'بسته‌بندی',
              value: metrics.costBreakdownSums.packaging,
              color: '#8E6E53',
              formattedValue: formatMoney(metrics.costBreakdownSums.packaging, settings.currencyDisplay),
            },
            {
              label: 'ضایعات مستقل',
              value: metrics.costBreakdownSums.waste,
              color: '#A94438',
              formattedValue: formatMoney(metrics.costBreakdownSums.waste, settings.currencyDisplay),
            },
          ]}
        />

        <SimpleBarChart
          title="مقایسه هزینه برآوردی و واقعی"
          subtitle="سفارش‌های دارای هزینه واقعی ثبت‌شده"
          data={varianceSeries}
          primaryLabel="برآوردی"
          secondaryLabel="واقعی"
        />
      </div>

      {/* 5. Upcoming Deliveries (Aligned 3-Column Strip) */}
      <section className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-[#3D2417]">
            <Clock className="w-4 h-4 text-[#B86B2B]" />
            <h3>سفارش‌های نزدیک به تحویل</h3>
          </div>
          <button
            type="button"
            onClick={() => setActiveModule('orders')}
            className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
          >
            مشاهده همه سفارش‌ها
          </button>
        </div>

        {metrics.upcomingOrders.length === 0 ? (
          <p className="text-xs text-[#7C6556]">سفارش نزدیکی در ۴ روز آینده ثبت نشده است.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {metrics.upcomingOrders.map((o) => {
              const cust = customers.find((c) => c.id === o.customerId);
              const diff = diffDaysIso(today, o.deliveryDate);
              return (
                <div
                  key={o.id}
                  onClick={() => setActiveModule('orders')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setActiveModule('orders');
                  }}
                  className="press-tile cursor-pointer rounded-sm border border-[#E5D9C8] bg-[#FAF6F0] p-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#2A1810] truncate">
                      {toPersianDigits(o.orderNumber)} · {cust?.name ?? 'مشتری'}
                    </div>
                    <div className="text-[11px] text-[#7C6556] mt-0.5 tabular-nums">
                      تحویل: {formatJalaliDate(o.deliveryDate, true)}
                    </div>
                  </div>
                  <span className={`font-semibold shrink-0 ${diff <= 0 ? 'text-red-700' : 'text-[#B86B2B]'}`}>
                    {diff < 0
                      ? `${formatNumberFa(Math.abs(diff), 0)} روز تأخیر`
                      : diff === 0
                      ? 'تحویل امروز'
                      : `${formatNumberFa(diff, 0)} روز مانده`}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {quickSaleOpen && (
        <React.Suspense fallback={null}>
          <QuickSaleModal open={quickSaleOpen} onClose={() => setQuickSaleOpen(false)} />
        </React.Suspense>
      )}
      {prepSheetOpen && (
        <React.Suspense fallback={null}>
          <DailyPrepSheetModal open={prepSheetOpen} onClose={() => setPrepSheetOpen(false)} />
        </React.Suspense>
      )}
    </div>
  );
};
