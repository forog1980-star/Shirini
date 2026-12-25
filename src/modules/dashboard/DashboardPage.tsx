import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { AlertTriangle, CheckCircle2, Clock, Plus, ShoppingBag, ShoppingCart } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { OrderStatus, WorkspaceMode } from '../../types/domain.ts';
import {
  calculateOrderThreeProfits,
  convertUnitQuantity,
  d,
  formatMoney,
  getMaterialUnitPriceRials,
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

    const openProductionStatuses = new Set<OrderStatus>([
      OrderStatus.REGISTERED,
      OrderStatus.CONFIRMED,
      OrderStatus.PENDING_PRODUCTION,
      OrderStatus.IN_PRODUCTION,
    ]);

    const lowStockDetails = materials
      .filter((m) => m.active && d(m.currentStock).lte(d(m.minimumStock)))
      .map((m) => {
        const current = d(m.currentStock);
        const min = d(m.minimumStock);
        const deficit = Decimal.max(0, min.minus(current));
        const ratio = min.gt(0) ? current.div(min).toNumber() : 0;
        const unitPricePrimary = getMaterialUnitPriceRials(
          m,
          purchases,
          settings.defaultMaterialPriceMethod,
          m.primaryUnit
        );

        let committedPrimary = new Decimal(0);
        let committedConsumption = new Decimal(0);
        const committedOrderNumbers: string[] = [];

        let totalConsumedPrimary = new Decimal(0);
        let totalConsumedConsumption = new Decimal(0);

        for (const o of activeOrders) {
          let orderAddedCommitted = false;

          if (o.snapshot?.itemMaterials) {
            for (const im of o.snapshot.itemMaterials) {
              if (im.materialId !== m.id) continue;
              let qtyCons = d(im.consumedQuantity);
              let qtyPrim = d(0);
              try {
                qtyCons = convertUnitQuantity(im.consumedQuantity, im.consumptionUnit, m.consumptionUnit, m);
                qtyPrim = convertUnitQuantity(im.consumedQuantity, im.consumptionUnit, m.primaryUnit, m);
              } catch {
                qtyPrim = qtyCons;
              }
              totalConsumedConsumption = totalConsumedConsumption.plus(qtyCons);
              totalConsumedPrimary = totalConsumedPrimary.plus(qtyPrim);

              if (openProductionStatuses.has(o.status)) {
                committedConsumption = committedConsumption.plus(qtyCons);
                committedPrimary = committedPrimary.plus(qtyPrim);
                orderAddedCommitted = true;
              }
            }
          } else if (openProductionStatuses.has(o.status)) {
            for (const item of o.items) {
              const prod = products.find((p) => p.id === item.productId);
              const rec =
                recipes.find((r) => r.id === item.recipeId) ??
                recipes.find((r) => r.id === prod?.defaultRecipeId) ??
                recipes.find((r) => r.productId === item.productId && r.isActive);
              if (!rec) continue;
              const recYield = d(rec.yieldCount || 1);
              for (const rItem of rec.items) {
                if (rItem.materialId !== m.id) continue;
                const rawQty = d(rItem.quantity).mul(item.quantity).div(recYield.gt(0) ? recYield : 1);
                let qtyCons = rawQty;
                let qtyPrim = rawQty;
                try {
                  qtyCons = convertUnitQuantity(rawQty, rItem.unit, m.consumptionUnit, m);
                  qtyPrim = convertUnitQuantity(rawQty, rItem.unit, m.primaryUnit, m);
                } catch {
                  // fallback to raw quantity
                }
                committedConsumption = committedConsumption.plus(qtyCons);
                committedPrimary = committedPrimary.plus(qtyPrim);
                orderAddedCommitted = true;
              }
            }
          }

          if (orderAddedCommitted) {
            committedOrderNumbers.push(o.orderNumber);
          }
        }

        // Active recipes using this material
        const recipeUsages: { productName: string; perBatchQty: string; perUnitQty: string; unitLabel: string }[] = [];
        for (const p of products) {
          const rec =
            recipes.find((r) => r.id === p.defaultRecipeId) ??
            recipes.find((r) => r.productId === p.id && r.isActive);
          if (!rec) continue;
          const matchingLines = rec.items.filter((it) => it.materialId === m.id);
          if (matchingLines.length === 0) continue;

          let batchQtyCons = new Decimal(0);
          for (const line of matchingLines) {
            try {
              batchQtyCons = batchQtyCons.plus(convertUnitQuantity(line.quantity, line.unit, m.consumptionUnit, m));
            } catch {
              batchQtyCons = batchQtyCons.plus(d(line.quantity));
            }
          }
          const perUnit = d(rec.yieldCount || 1).gt(0) ? batchQtyCons.div(d(rec.yieldCount || 1)) : batchQtyCons;
          recipeUsages.push({
            productName: p.name,
            perBatchQty: batchQtyCons.toFixed(),
            perUnitQty: perUnit.toFixed(),
            unitLabel: getUnitLabelFa(m.consumptionUnit, m.customUnitLabel),
          });
        }

        let currentInConsumption = current;
        try {
          currentInConsumption = convertUnitQuantity(current, m.primaryUnit, m.consumptionUnit, m);
        } catch {
          // keep primary
        }

        const totalNeedWithOrders = Decimal.max(0, min.plus(committedPrimary).minus(current));
        const estimatedRestockBase = totalNeedWithOrders.gt(deficit) ? totalNeedWithOrders : deficit;
        const estimatedRestockRials =
          unitPricePrimary && estimatedRestockBase.gt(0)
            ? unitPricePrimary.mul(estimatedRestockBase).toFixed()
            : null;

        const lastPurchase = purchases
          .filter((p) => p.materialId === m.id)
          .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate))[0];

        const severity: 'out' | 'critical' | 'low' = current.lte(0)
          ? 'out'
          : ratio <= 0.5
          ? 'critical'
          : 'low';

        return {
          material: m,
          current,
          currentInConsumption,
          min,
          deficit,
          committedPrimary,
          committedConsumption,
          committedOrderNumbers,
          totalConsumedPrimary,
          totalConsumedConsumption,
          totalNeedWithOrders,
          recipeUsages,
          ratio,
          severity,
          unitPricePrimary: unitPricePrimary ? unitPricePrimary.toFixed() : null,
          estimatedRestockRials,
          lastPurchaseDate: lastPurchase?.purchaseDate ?? null,
          lastSupplier: lastPurchase?.supplier ?? null,
        };
      })
      .sort((a, b) => a.ratio - b.ratio);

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

  if (orders.length === 0 && materials.length === 0) {
    return (
      <div className="space-y-3">
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 sm:p-5 space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-[#3D2417]">به کارگاه شیرینی‌یار خوش آمدید</h2>
            <p className="text-xs text-[#5C4334] leading-relaxed max-w-3xl">
              {demoPermanentlyEnded
                ? 'در محیط «داده واقعی کارگاه» هنوز اطلاعاتی ثبت نشده است. هیچ عدد ساختگی در داشبورد نمایش داده نمی‌شود؛ می‌توانید از دسترسی‌های سریع زیر اولین ماده اولیه، محصول یا سفارش واقعی خود را ثبت کنید.'
                : 'در محیط «داده واقعی کارگاه» هنوز اطلاعاتی ثبت نشده است. هیچ عدد ساختگی در داشبورد نمایش داده نمی‌شود؛ می‌توانید اولین ماده اولیه یا سفارش خود را ثبت کنید یا برای بررسی امکانات به محیط آزمایشی بروید.'}
            </p>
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
      {/* 0. Quick Access 3-Button Aligned Strip */}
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

      {/* 1. TOP Low Stock Alert Panel with Rich Details */}
      {metrics.lowStockDetails.length > 0 ? (
        <section className="rounded-sm border border-amber-400/70 bg-[#FFFDF9] p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFE6D8]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <h2 className="text-sm font-bold text-[#3D2417]">
                هشدار کمبود مواد اولیه ({formatNumberFa(metrics.lowStockDetails.length, 0)} قلم زیر حد مجاز)
              </h2>
            </div>
            <div className="flex items-center gap-2">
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
                ثبت خرید فوری
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {metrics.lowStockDetails.map((item) => {
              const {
                material: m,
                current,
                currentInConsumption,
                min,
                deficit,
                committedPrimary,
                committedConsumption,
                committedOrderNumbers,
                totalConsumedConsumption,
                totalNeedWithOrders,
                recipeUsages,
                severity,
                estimatedRestockRials,
                lastPurchaseDate,
                lastSupplier,
              } = item;
              const unitLabel = getUnitLabelFa(m.primaryUnit, m.customUnitLabel);
              const consUnitLabel = getUnitLabelFa(m.consumptionUnit, m.customUnitLabel);
              const showConsCurrent = m.primaryUnit !== m.consumptionUnit;
              const severityText =
                severity === 'out'
                  ? 'اتمام موجودی'
                  : severity === 'critical'
                  ? 'کمبود بحرانی (زیر ۵۰٪)'
                  : 'زیر حداقل مجاز';
              const severityClass =
                severity === 'out'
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
                      <div className="font-bold text-red-700">
                        {formatNumberFa(current.toFixed(), 2)} {unitLabel}
                      </div>
                      {showConsCurrent && (
                        <div className="text-[10px] text-[#7C6556]">
                          ({formatNumberFa(currentInConsumption.toFixed(), 0)} {consUnitLabel})
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-[#7C6556]">حداقل مجاز</div>
                      <div className="font-semibold text-[#3D2417]">
                        {formatNumberFa(min.toFixed(), 2)} {unitLabel}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#7C6556]">کسری خرید</div>
                      <div className="font-bold text-[#B86B2B]">
                        {formatNumberFa(deficit.toFixed(), 2)} {unitLabel}
                      </div>
                    </div>
                  </div>

                  {/* Exact Consumption Quantities Breakdown */}
                  <div className="pt-1.5 border-t border-[#E5D9C8]/70 space-y-1 text-[11px] text-[#4B3629] tabular-nums">
                    <div className="font-semibold text-[#3D2417]">جزئیات دقیق مقادیر مصرفی:</div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5C4334]">
                        مصرف سفارش‌های جاری{committedOrderNumbers.length > 0 ? ` (${committedOrderNumbers.map((n) => toPersianDigits(n)).join('، ')})` : ''}:
                      </span>
                      <span className="font-bold text-[#3D2417] shrink-0">
                        {committedConsumption.gt(0)
                          ? `${formatNumberFa(committedConsumption.toFixed(), 1)} ${consUnitLabel}${
                              m.primaryUnit !== m.consumptionUnit
                                ? ` (${formatNumberFa(committedPrimary.toFixed(), 2)} ${unitLabel})`
                                : ''
                            }`
                          : '۰ (بدون سفارش باز)'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5C4334]">کل مصرف ثبت‌شده سفارش‌ها:</span>
                      <span className="font-semibold text-[#3D2417] shrink-0">
                        {totalConsumedConsumption.gt(0)
                          ? `${formatNumberFa(totalConsumedConsumption.toFixed(), 1)} ${consUnitLabel}`
                          : '۰'}
                      </span>
                    </div>
                    {committedPrimary.gt(0) && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#5C4334]">کسری کل با احتساب سفارش‌های جاری:</span>
                        <span className="font-bold text-red-700 shrink-0">
                          {formatNumberFa(totalNeedWithOrders.toFixed(), 2)} {unitLabel}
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
            <span>وضعیت انبار مواد اولیه عادی است؛ همه اقلام فعال بالاتر از حداقل موجودی هستند.</span>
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

      {/* 4. 3-Column Analytics Section */}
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
    </div>
  );
};
