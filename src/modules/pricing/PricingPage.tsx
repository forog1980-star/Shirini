import React, { useMemo, useState } from 'react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { PriceRoundingStep, PricingMethod } from '../../types/domain.ts';
import {
  calculateOrderThreeProfits,
  calculatePricingProposal,
  calculateRecipeCost,
  formatPercentFa,
  summarizeOrderPayments,
} from '../../lib/finance/index.ts';
import { sanitizeNumericInput, toPersianDigits } from '../../lib/numbers/persian.ts';
import { MoneyDisplay } from '../../components/MoneyDisplay.tsx';
import { MoneyInput } from '../../components/MoneyInput.tsx';

export const PricingPage: React.FC = () => {
  const { products, recipes, materials, purchases, orders, payments, settings, repo, refresh, notify } =
    useWorkshop();

  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [productionCostRials, setProductionCostRials] = useState('6500000');
  const [pricingMethod, setPricingMethod] = useState<PricingMethod>(settings.defaultPricingMethod);
  const [targetPercent, setTargetPercent] = useState(
    settings.defaultPricingMethod === PricingMethod.MARKUP
      ? settings.defaultTargetMarkupPercent
      : settings.defaultTargetMarginPercent
  );
  const [discountRials, setDiscountRials] = useState('0');
  const [deliveryExpenseRials, setDeliveryExpenseRials] = useState('0');
  const [commissionPercent, setCommissionPercent] = useState('0');
  const [roundingStep, setRoundingStep] = useState<PriceRoundingStep>(settings.priceRoundingStep);

  const handleSelectProduct = (prodId: string) => {
    setSelectedProductId(prodId);
    const p = products.find((pr) => pr.id === prodId);
    if (!p) return;
    const rec = recipes.find((r) => r.id === p.defaultRecipeId || (r.productId === p.id && r.isActive));
    if (rec) {
      const calc = calculateRecipeCost(rec, materials, purchases, settings.defaultMaterialPriceMethod);
      setProductionCostRials(calc.costPerYieldUnitRials);
    }
  };

  const proposal = useMemo(() => {
    try {
      return {
        error: null as string | null,
        data: calculatePricingProposal({
          productionCostRials,
          pricingMethod,
          targetPercent: sanitizeNumericInput(targetPercent) || '0',
          discountRials,
          deliveryExpenseRials,
          commissionPercent: sanitizeNumericInput(commissionPercent) || '0',
          roundingStep,
        }),
      };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'خطا در محاسبه قیمت',
        data: null,
      };
    }
  }, [
    productionCostRials,
    pricingMethod,
    targetPercent,
    discountRials,
    deliveryExpenseRials,
    commissionPercent,
    roundingStep,
  ]);

  const handleApplyToProduct = async () => {
    if (!selectedProductId || !proposal.data) return;
    const prod = products.find((p) => p.id === selectedProductId);
    if (!prod) return;
    await repo.saveProduct({
      ...prod,
      suggestedPriceRials: proposal.data.suggestedPriceRials,
    });
    await refresh();
    notify(`قیمت پیشنهادی محصول «${prod.name}» به‌روزرسانی شد.`);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <div className="lg:col-span-7 rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#3D2417]">محاسبه‌گر قیمت‌گذاری (Markup / Margin)</h2>
            {selectedProductId && (
              <button
                type="button"
                onClick={() => setSelectedProductId('')}
                className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1 text-xs text-[#3D2417] hover:bg-[#EFE6D8]"
              >
                بازگشت
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">اتصال به محصول (اختیاری)</label>
              <select
                value={selectedProductId}
                onChange={(e) => handleSelectProduct(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
              >
                <option value="">محاسبه مستقل</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <MoneyInput
              label="بهای تمام‌شده تولید هر واحد"
              valueRials={productionCostRials}
              onChangeRials={setProductionCostRials}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">روش قیمت‌گذاری</label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#EFE6D8] rounded-xs">
                <button
                  type="button"
                  onClick={() => setPricingMethod(PricingMethod.MARKUP)}
                  className={`py-1.5 text-xs rounded-xs font-medium ${
                    pricingMethod === PricingMethod.MARKUP ? 'bg-[#FFFDF9] text-[#3D2417]' : 'text-[#5C4334]'
                  }`}
                >
                  Markup
                </button>
                <button
                  type="button"
                  onClick={() => setPricingMethod(PricingMethod.MARGIN)}
                  className={`py-1.5 text-xs rounded-xs font-medium ${
                    pricingMethod === PricingMethod.MARGIN ? 'bg-[#FFFDF9] text-[#3D2417]' : 'text-[#5C4334]'
                  }`}
                >
                  Margin
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">
                {pricingMethod === PricingMethod.MARKUP ? 'درصد افزایش روی هزینه (٪)' : 'حاشیه سود هدف (٪)'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={targetPercent}
                onChange={(e) => setTargetPercent(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">گرد کردن قیمت</label>
              <select
                value={roundingStep}
                onChange={(e) => setRoundingStep(e.target.value as PriceRoundingStep)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
              >
                <option value={PriceRoundingStep.NONE}>بدون گرد کردن</option>
                <option value={PriceRoundingStep.RIAL_1000}>۱٬۰۰۰ ریال (۱۰۰ تومان)</option>
                <option value={PriceRoundingStep.RIAL_10000}>۱۰٬۰۰۰ ریال (۱٬۰۰۰ تومان)</option>
                <option value={PriceRoundingStep.RIAL_50000}>۵۰٬۰۰۰ ریال (۵٬۰۰۰ تومان)</option>
              </select>
            </div>
          </div>

          <div className="pt-2.5 border-t border-[#EFE6D8] space-y-2.5">
            <div className="text-xs font-semibold text-[#5C4334]">
              هزینه‌های فروش (جدا از هزینه تولید محاسبه می‌شوند)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <MoneyInput label="تخفیف برنامه‌ریزی‌شده" valueRials={discountRials} onChangeRials={setDiscountRials} />
              <MoneyInput label="هزینه ارسال بر عهده کارگاه" valueRials={deliveryExpenseRials} onChangeRials={setDeliveryExpenseRials} />
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#5C4334]">کمیسیون فروش (٪)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={commissionPercent}
                  onChange={(e) => setCommissionPercent(e.target.value)}
                  className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Result Card */}
        <div className="lg:col-span-5 rounded-sm border border-[#C89B3C]/60 bg-[#FFFDF9] p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#3D2417]">نتیجه قیمت‌گذاری</h3>
          {proposal.error ? (
            <p className="text-xs text-red-700">{proposal.error}</p>
          ) : (
            proposal.data && (
              <div className="space-y-2.5 text-xs sm:text-sm">
                <div className="flex justify-between">
                  <span className="text-[#5C4334]">قیمت حداقل (نقطه سر‌به‌سر):</span>
                  <MoneyDisplay rials={proposal.data.minimumPriceRials} className="font-semibold text-red-800" />
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5C4334]">هزینه‌های فروش (تخفیف/ارسال/کمیسیون):</span>
                  <MoneyDisplay rials={proposal.data.sellingExpensesRials} />
                </div>
                <div className="pt-2.5 border-t border-[#EFE6D8] flex items-center justify-between">
                  <span className="font-bold text-[#3D2417]">قیمت پیشنهادی نهایی:</span>
                  <MoneyDisplay rials={proposal.data.suggestedPriceRials} className="text-lg font-bold text-[#B86B2B]" />
                </div>
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div className="rounded-xs bg-[#FAF6F0] border border-[#E5D9C8] p-2.5">
                    <div className="text-xs text-[#7C6556]">سود خالص هر واحد</div>
                    <div className="mt-1 text-sm font-bold text-emerald-800">
                      <MoneyDisplay rials={proposal.data.profitRials} />
                    </div>
                  </div>
                  <div className="rounded-xs bg-[#FAF6F0] border border-[#E5D9C8] p-2.5">
                    <div className="text-xs text-[#7C6556]">درصد سود واقعی</div>
                    <div className="mt-1 text-xs font-semibold text-[#3D2417] tabular-nums">
                      Markup: {formatPercentFa(proposal.data.actualMarkupPercent)}
                    </div>
                    <div className="text-xs font-semibold text-[#5C4334] tabular-nums">
                      Margin: {formatPercentFa(proposal.data.actualMarginPercent)}
                    </div>
                  </div>
                </div>

                {selectedProductId && (
                  <button
                    type="button"
                    onClick={() => void handleApplyToProduct()}
                    className="w-full rounded-xs bg-[#3D2417] py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
                  >
                    اعمال به قیمت پیشنهادی محصول
                  </button>
                )}
              </div>
            )
          )}
        </div>
      </div>

      {/* 3-Profit Separation Table */}
      <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3.5 space-y-2.5">
        <div>
          <h3 className="text-sm font-bold text-[#3D2417]">تفکیک سه‌گانه سود سفارش‌ها</h3>
          <p className="text-xs text-[#7C6556] mt-0.5">
            سود پیش‌بینی‌شده (Snapshot)، سود نهایی (پس از هزینه واقعی/تحویل) و سود تحقق‌یافته (وصول نقدی بدون تراکنش‌های ابطال‌شده) کاملاً مجزا محاسبه می‌شوند.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#F3ECE1] text-[#5C4334]">
              <tr>
                <th className="px-3 py-2">شماره سفارش</th>
                <th className="px-3 py-2">۱. سود پیش‌بینی‌شده</th>
                <th className="px-3 py-2">۲. سود نهایی</th>
                <th className="px-3 py-2">۳. سود تحقق‌یافته (نقدی)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE6D8]">
              {orders.map((o) => {
                const paySum = summarizeOrderPayments(
                  o.totalAmountRials,
                  payments.filter((p) => p.orderId === o.id)
                );
                const p3 = calculateOrderThreeProfits(o, paySum.netCollectedRials);
                return (
                  <tr key={o.id} className="hover:bg-[#FAF6F0]/70">
                    <td className="px-3 py-2 font-semibold tabular-nums">{toPersianDigits(o.orderNumber)}</td>
                    <td className="px-3 py-2">
                      <MoneyDisplay rials={p3.projectedProfitRials} />
                    </td>
                    <td className="px-3 py-2">
                      {p3.finalProfitRials !== null ? (
                        <MoneyDisplay rials={p3.finalProfitRials} />
                      ) : (
                        <span className="text-[#7C6556]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <MoneyDisplay
                        rials={p3.realizedProfitRials}
                        className={Number(p3.realizedProfitRials) >= 0 ? 'text-emerald-800 font-semibold' : 'text-red-700'}
                      />
                    </td>
                  </tr>
                );
              })}
              {orders.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-5 text-center text-[#7C6556]">
                    سفارشی برای مقایسه سود ثبت نشده است.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
