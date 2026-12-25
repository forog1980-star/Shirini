import React, { useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { LaborActivityInput, OverheadMethod } from '../../types/domain.ts';
import {
  LABOR_ACTIVITY_LABELS_FA,
  OVERHEAD_METHOD_LABELS_FA,
  calculateProductionCost,
  calculateRecipeCost,
  createDefaultLaborActivities,
  d,
} from '../../lib/finance/index.ts';
import { formatNumberFa, sanitizeNumericInput } from '../../lib/numbers/persian.ts';
import { MoneyDisplay } from '../../components/MoneyDisplay.tsx';
import { MoneyInput } from '../../components/MoneyInput.tsx';

export const CostingPage: React.FC = () => {
  const { products, recipes, materials, purchases, settings, costPresets, repo, refresh, notify } =
    useWorkshop();

  const [selectedProductId, setSelectedProductId] = useState<string>('custom');
  const [batchMultiplier, setBatchMultiplier] = useState('1');
  const [materialsCostRials, setMaterialsCostRials] = useState('2500000');
  const [laborActivities, setLaborActivities] = useState<LaborActivityInput[]>(
    createDefaultLaborActivities
  );
  const [packagingCostRials, setPackagingCostRials] = useState('450000');
  const [overheadMethod, setOverheadMethod] = useState<OverheadMethod>(settings.defaultOverheadMethod);
  const [overheadValue, setOverheadValue] = useState(settings.defaultOverheadValue);
  const [productionHours, setProductionHours] = useState('2.25');
  const [unitCount, setUnitCount] = useState('1');
  const [totalWeightGrams, setTotalWeightGrams] = useState('1000');
  const [bakingWeightLossPercent, setBakingWeightLossPercent] = useState('6');
  const [wasteUnusableMaterialsRials, setWasteUnusableMaterialsRials] = useState('0');
  const [wasteDamagedProductsRials, setWasteDamagedProductsRials] = useState('0');
  const [wastePackagingRials, setWastePackagingRials] = useState('0');
  const [presetName, setPresetName] = useState('');

  const handleLoadProduct = (prodId: string, mult = batchMultiplier) => {
    setSelectedProductId(prodId);
    if (prodId === 'custom') return;
    const p = products.find((pr) => pr.id === prodId);
    if (!p) return;
    const rec = recipes.find((r) => r.id === p.defaultRecipeId || (r.productId === p.id && r.isActive));
    const m = d(sanitizeNumericInput(mult) || '1');
    if (rec) {
      const calc = calculateRecipeCost(rec, materials, purchases, settings.defaultMaterialPriceMethod, m);
      setMaterialsCostRials(calc.totalMaterialCostRials);
      setUnitCount(String(Math.max(1, Math.round(rec.yieldCount * m.toNumber()))));
      setBakingWeightLossPercent(rec.bakingWeightLossPercent);
      const perUnitW = d(p.weightGrams).div(d(p.yieldCount || 1));
      setTotalWeightGrams(perUnitW.mul(rec.yieldCount).mul(m).toFixed(0));
    } else {
      setUnitCount(String(Math.max(1, Math.round(p.yieldCount * m.toNumber()))));
      setTotalWeightGrams(d(p.weightGrams).mul(m).toFixed(0));
    }
  };

  const result = useMemo(() => {
    return calculateProductionCost({
      materialsCostRials,
      laborActivities,
      packagingCostRials,
      overheadMethod,
      overheadValue: sanitizeNumericInput(overheadValue) || '0',
      productionHours: sanitizeNumericInput(productionHours) || '0',
      unitCount: Math.max(1, Number(sanitizeNumericInput(unitCount)) || 1),
      totalWeightGrams: sanitizeNumericInput(totalWeightGrams) || '0',
      wasteUnusableMaterialsRials,
      wasteDamagedProductsRials,
      wastePackagingRials,
      bakingWeightLossPercent: sanitizeNumericInput(bakingWeightLossPercent) || '0',
    });
  }, [
    materialsCostRials,
    laborActivities,
    packagingCostRials,
    overheadMethod,
    overheadValue,
    productionHours,
    unitCount,
    totalWeightGrams,
    wasteUnusableMaterialsRials,
    wasteDamagedProductsRials,
    wastePackagingRials,
    bakingWeightLossPercent,
  ]);

  const handleSavePreset = async () => {
    if (!presetName.trim()) {
      notify('برای ذخیره الگو، یک نام وارد کنید.', 'error');
      return;
    }
    await repo.saveCostPreset({
      name: presetName.trim(),
      laborActivities,
      packagingCostPerOrderRials: packagingCostRials,
      overheadMethod,
      overheadValue,
      defaultWastePercent: '0',
    });
    await refresh();
    setPresetName('');
    notify('الگوی هزینه تولید ذخیره شد.');
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* Left Inputs */}
        <div className="lg:col-span-7 space-y-3">
          {/* Product / Preset Loader */}
          <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#3D2417]">۱. بارگذاری از محصول یا الگو</h2>
              {selectedProductId !== 'custom' && (
                <button
                  type="button"
                  onClick={() => setSelectedProductId('custom')}
                  className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1 text-xs text-[#3D2417] hover:bg-[#EFE6D8]"
                >
                  بازگشت
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs text-[#5C4334]">انتخاب محصول</label>
                <select
                  value={selectedProductId}
                  onChange={(e) => handleLoadProduct(e.target.value)}
                  className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
                >
                  <option value="custom">محاسبه دستی (بدون اتصال به محصول)</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#5C4334]">ضریب بچ تولید</label>
                <input
                  type="text"
                  dir="ltr"
                  value={batchMultiplier}
                  onChange={(e) => {
                    setBatchMultiplier(e.target.value);
                    handleLoadProduct(selectedProductId, e.target.value);
                  }}
                  className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
                />
              </div>
            </div>

            {costPresets.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#EFE6D8]">
                <span className="text-xs text-[#7C6556]">بارگذاری الگو:</span>
                {costPresets.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => {
                      setLaborActivities(pr.laborActivities);
                      setPackagingCostRials(pr.packagingCostPerOrderRials);
                      setOverheadMethod(pr.overheadMethod);
                      setOverheadValue(pr.overheadValue);
                      notify(`الگوی «${pr.name}» بارگذاری شد.`, 'info');
                    }}
                    className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1 text-xs text-[#3D2417] hover:bg-[#EFE6D8]"
                  >
                    {pr.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Materials & Packaging & Output */}
          <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3.5 space-y-3">
            <h2 className="text-sm font-bold text-[#3D2417]">۲. مواد اولیه، بسته‌بندی و خروجی</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <MoneyInput label="هزینه کل مواد اولیه" valueRials={materialsCostRials} onChangeRials={setMaterialsCostRials} />
              <MoneyInput label="هزینه بسته‌بندی" valueRials={packagingCostRials} onChangeRials={setPackagingCostRials} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-[#5C4334]">تعداد خروجی (عدد)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={unitCount}
                  onChange={(e) => setUnitCount(e.target.value)}
                  className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#5C4334]">وزن خام قبل پخت (گرم)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={totalWeightGrams}
                  onChange={(e) => setTotalWeightGrams(e.target.value)}
                  className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#5C4334]">افت وزن پخت (٪ فیزیکی)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={bakingWeightLossPercent}
                  onChange={(e) => setBakingWeightLossPercent(e.target.value)}
                  className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
                />
              </div>
            </div>
            <p className="text-[11px] text-[#7C6556]">
              توجه حسابداری: افت وزن پخت صرفاً وزن خروجی نهایی (برای محاسبه هزینه هر کیلوگرم) را تعدیل می‌کند و هرگز به‌عنوان هزینه ضایعات ریالی دوباره شمارش نمی‌شود.
            </p>
          </div>

          {/* 5 Labor Activities */}
          <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3.5 space-y-2.5">
            <h2 className="text-sm font-bold text-[#3D2417]">۳. دستمزد مستقیم بر اساس فعالیت</h2>
            <div className="space-y-2">
              {laborActivities.map((act) => (
                <div
                  key={act.activity}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded-xs border border-[#EFE6D8] bg-[#FAF6F0] p-2.5"
                >
                  <div className="sm:col-span-3 text-xs font-semibold text-[#3D2417] pb-2">
                    {LABOR_ACTIVITY_LABELS_FA[act.activity]}
                  </div>
                  <div className="sm:col-span-3">
                    <label className="text-[10px] text-[#7C6556]">روش</label>
                    <select
                      value={act.mode}
                      onChange={(e) =>
                        setLaborActivities((prev) =>
                          prev.map((a) =>
                            a.activity === act.activity
                              ? { ...a, mode: e.target.value as 'HOURLY' | 'FIXED' }
                              : a
                          )
                        )
                      }
                      className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-2 py-2 text-xs"
                    >
                      <option value="HOURLY">زمان × نرخ</option>
                      <option value="FIXED">مبلغ ثابت</option>
                    </select>
                  </div>
                  {act.mode === 'HOURLY' ? (
                    <>
                      <div className="sm:col-span-2">
                        <label className="text-[10px] text-[#7C6556]">ساعت</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={act.hours}
                          onChange={(e) =>
                            setLaborActivities((prev) =>
                              prev.map((a) =>
                                a.activity === act.activity ? { ...a, hours: e.target.value } : a
                              )
                            )
                          }
                          className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-2 py-2 text-xs text-left tabular-nums"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <MoneyInput
                          label="نرخ هر ساعت"
                          valueRials={act.hourlyRateRials}
                          onChangeRials={(val) =>
                            setLaborActivities((prev) =>
                              prev.map((a) =>
                                a.activity === act.activity ? { ...a, hourlyRateRials: val } : a
                              )
                            )
                          }
                        />
                      </div>
                    </>
                  ) : (
                    <div className="sm:col-span-6">
                      <MoneyInput
                        label="مبلغ ثابت دستمزد"
                        valueRials={act.fixedAmountRials}
                        onChangeRials={(val) =>
                          setLaborActivities((prev) =>
                            prev.map((a) =>
                              a.activity === act.activity ? { ...a, fixedAmountRials: val } : a
                            )
                          )
                        }
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Overhead & Independent Waste */}
          <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3.5 space-y-3">
            <h2 className="text-sm font-bold text-[#3D2417]">۴. سربار کارگاه و ضایعات مستقل</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs text-[#5C4334]">روش تخصیص سربار</label>
                <select
                  value={overheadMethod}
                  onChange={(e) => setOverheadMethod(e.target.value as OverheadMethod)}
                  className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-2.5 py-2 text-xs"
                >
                  {Object.values(OverheadMethod).map((m) => (
                    <option key={m} value={m}>
                      {OVERHEAD_METHOD_LABELS_FA[m]}
                    </option>
                  ))}
                </select>
              </div>
              {overheadMethod === OverheadMethod.PERCENT_OF_DIRECT_COST ? (
                <div className="space-y-1">
                  <label className="text-xs text-[#5C4334]">درصد از هزینه مستقیم (٪)</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={overheadValue}
                    onChange={(e) => setOverheadValue(e.target.value)}
                    className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
                  />
                </div>
              ) : (
                <MoneyInput
                  label="مقدار / نرخ سربار"
                  valueRials={overheadValue}
                  onChangeRials={setOverheadValue}
                />
              )}
              <div className="space-y-1">
                <label className="text-xs text-[#5C4334]">ساعات تولید (برای سربار ساعتی)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={productionHours}
                  onChange={(e) => setProductionHours(e.target.value)}
                  className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#EFE6D8]">
              <MoneyInput
                label="ضایعات مواد غیرقابل استفاده"
                valueRials={wasteUnusableMaterialsRials}
                onChangeRials={setWasteUnusableMaterialsRials}
              />
              <MoneyInput
                label="ضایعات محصول خراب"
                valueRials={wasteDamagedProductsRials}
                onChangeRials={setWasteDamagedProductsRials}
              />
              <MoneyInput
                label="ضایعات بسته‌بندی"
                valueRials={wastePackagingRials}
                onChangeRials={setWastePackagingRials}
              />
            </div>
          </div>
        </div>

        {/* Right Sticky Output Breakdown */}
        <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-16">
          <div className="rounded-sm border border-[#C89B3C]/60 bg-[#FFFDF9] p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#3D2417]">خلاصه بهای تمام‌شده تولید</h3>

            <div className="space-y-2 text-xs sm:text-sm">
              <div className="flex justify-between">
                <span className="text-[#5C4334]">۱. مواد اولیه:</span>
                <MoneyDisplay rials={result.materialsCostRials} className="font-medium" />
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C4334]">۲. دستمزد مستقیم:</span>
                <MoneyDisplay rials={result.directLaborCostRials} className="font-medium" />
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C4334]">۳. بسته‌بندی:</span>
                <MoneyDisplay rials={result.packagingCostRials} className="font-medium" />
              </div>
              <div className="flex justify-between pt-2 border-t border-[#EFE6D8] text-xs text-[#7C6556]">
                <span>جمع هزینه مستقیم:</span>
                <MoneyDisplay rials={result.directCostTotalRials} />
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C4334]">۴. سربار کارگاه:</span>
                <MoneyDisplay rials={result.overheadCostRials} className="font-medium" />
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C4334]">۵. ضایعات مستقل:</span>
                <MoneyDisplay rials={result.independentWasteCostRials} className="font-medium" />
              </div>
            </div>

            <div className="pt-3 border-t border-[#E5D9C8] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[#3D2417]">هزینه کل تولید:</span>
                <MoneyDisplay rials={result.totalProductionCostRials} className="text-lg font-bold text-[#3D2417]" />
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div className="rounded-xs bg-[#FAF6F0] border border-[#E5D9C8] p-2.5">
                  <div className="text-xs text-[#7C6556]">هزینه هر عدد</div>
                  <div className="mt-1 text-sm font-bold text-[#B86B2B]">
                    <MoneyDisplay rials={result.costPerUnitRials} />
                  </div>
                </div>
                <div className="rounded-xs bg-[#FAF6F0] border border-[#E5D9C8] p-2.5">
                  <div className="text-xs text-[#7C6556]">هزینه هر کیلوگرم</div>
                  <div className="mt-1 text-sm font-bold text-[#B86B2B]">
                    <MoneyDisplay rials={result.costPerKgRials} />
                  </div>
                  <div className="text-[11px] text-[#7C6556] mt-0.5 tabular-nums">
                    وزن خالص: {formatNumberFa(result.effectiveOutputWeightGrams, 0)} گرم
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3.5 space-y-2">
            <div className="text-xs font-semibold text-[#3D2417]">ذخیره به عنوان الگوی هزینه</div>
            <div className="flex gap-2">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="مثلاً الگوی کیک عروسی"
                className="flex-1 rounded-xs border border-[#E5D9C8] px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => void handleSavePreset()}
                className="inline-flex items-center gap-1.5 rounded-xs bg-[#3D2417] px-3 py-1.5 text-xs font-medium text-[#FFFDF9]"
              >
                <Save className="w-3.5 h-3.5" />
                ذخیره
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
