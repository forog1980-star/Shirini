import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ClipboardList, Plus, Search, ShoppingCart } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { MaterialPriceMethod, UnitType } from '../../types/domain.ts';
import {
  DEFAULT_PRODUCTION_QUEUE_STATUSES,
  EXTENDED_PRODUCTION_QUEUE_STATUSES,
  PurchaseSuggestionItem,
  calculatePurchaseUnitPrices,
  convertUnitQuantity,
  d,
  estimatePurchaseSuggestions,
  getCompatibleUnitsForMaterial,
  getMaterialUnitPriceRials,
  getUnitLabelFa,
} from '../../lib/finance/index.ts';
import { formatJalaliDate, todayIsoDate } from '../../lib/dates/jalali.ts';
import { formatNumberFa, sanitizeNumericInput, toPersianDigits } from '../../lib/numbers/persian.ts';
import { validatePositiveNumber } from '../../lib/validation/forms.ts';
import { Dialog, EmptyState } from '../../components/DataState.tsx';
import { JalaliDatePicker } from '../../components/JalaliDatePicker.tsx';
import { MoneyDisplay } from '../../components/MoneyDisplay.tsx';
import { MoneyInput } from '../../components/MoneyInput.tsx';

export const PurchasesPage: React.FC = () => {
  const { materials, purchases, orders, products, recipes, settings, repo, refresh, notify } = useWorkshop();

  const [includeDraftAndRegistered, setIncludeDraftAndRegistered] = useState(false);
  const [includeMinBuffer, setIncludeMinBuffer] = useState(true);
  const [onlyNeedsBuy, setOnlyNeedsBuy] = useState(true);

  const [search, setSearch] = useState('');
  const [materialFilter, setMaterialFilter] = useState('all');
  const [priceMethodPreview, setPriceMethodPreview] = useState<MaterialPriceMethod>(
    settings.defaultMaterialPriceMethod
  );
  useEffect(() => {
    setPriceMethodPreview(settings.defaultMaterialPriceMethod);
  }, [settings.defaultMaterialPriceMethod]);

  const [selectedSuggestionId, setSelectedSuggestionId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const [materialId, setMaterialId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayIsoDate());
  const [supplier, setSupplier] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [unit, setUnit] = useState<UnitType>(UnitType.KG);
  const [totalAmountRials, setTotalAmountRials] = useState('5000000');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});

  const selectedMaterial = useMemo(
    () => materials.find((m) => m.id === materialId) ?? materials[0],
    [materials, materialId]
  );

  const compatibleUnits = useMemo(
    () => (selectedMaterial ? getCompatibleUnitsForMaterial(selectedMaterial) : [UnitType.KG]),
    [selectedMaterial]
  );

  const liveUnitPreview = useMemo(() => {
    if (!selectedMaterial) return null;
    try {
      const cleanQty = sanitizeNumericInput(quantity);
      if (!cleanQty || Number(cleanQty) <= 0) return null;
      const calc = calculatePurchaseUnitPrices(cleanQty, unit, totalAmountRials, selectedMaterial);
      const consumptionPerPrimary = convertUnitQuantity(
        1,
        selectedMaterial.primaryUnit,
        selectedMaterial.consumptionUnit,
        selectedMaterial
      );
      const pricePerConsumption = calc.unitPriceInPrimaryUnitRials.div(consumptionPerPrimary);
      return {
        perPurchaseUnitRials: calc.unitPriceInPurchaseUnitRials.toFixed(),
        perConsumptionUnitRials: pricePerConsumption.toFixed(),
      };
    } catch {
      return null;
    }
  }, [selectedMaterial, quantity, unit, totalAmountRials]);

  const filteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((p) => {
      if (materialFilter !== 'all' && p.materialId !== materialFilter) return false;
      if (!q) return true;
      const mat = materials.find((m) => m.id === p.materialId);
      return (
        (mat?.name.toLowerCase().includes(q) ?? false) ||
        p.supplier.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q)
      );
    });
  }, [purchases, materials, search, materialFilter]);

  const procurement = useMemo(() => {
    return estimatePurchaseSuggestions({
      orders,
      products,
      recipes,
      materials,
      purchases,
      priceMethod: priceMethodPreview,
      includedStatuses: includeDraftAndRegistered
        ? EXTENDED_PRODUCTION_QUEUE_STATUSES
        : DEFAULT_PRODUCTION_QUEUE_STATUSES,
      includeMinimumStockBuffer: includeMinBuffer,
    });
  }, [orders, products, recipes, materials, purchases, priceMethodPreview, includeDraftAndRegistered, includeMinBuffer]);

  const displayedSuggestions = useMemo(() => {
    if (!onlyNeedsBuy) return procurement.suggestions;
    return procurement.suggestions.filter((s) => s.priority !== 'SUFFICIENT');
  }, [procurement.suggestions, onlyNeedsBuy]);

  const selectedSuggestion = useMemo(
    () => procurement.suggestions.find((s) => s.material.id === selectedSuggestionId) ?? null,
    [procurement.suggestions, selectedSuggestionId]
  );

  const openCreate = () => {
    if (materials.length === 0) {
      notify('ابتدا حداقل یک ماده اولیه تعریف کنید.', 'error');
      return;
    }
    const first = materials[0];
    setMaterialId(first.id);
    setUnit(first.purchaseUnit);
    setPurchaseDate(todayIsoDate());
    setSupplier('');
    setQuantity('10');
    setTotalAmountRials('5000000');
    setNotes('');
    setErrors({});
    setFormOpen(true);
  };

  const openSuggestedPurchase = (item: PurchaseSuggestionItem) => {
    const qtyBuy = d(item.recommendedBuyPurchaseUnit);
    const cleanQty = qtyBuy.gt(0) ? Number(qtyBuy.toFixed(3)).toString() : '1';
    setMaterialId(item.material.id);
    setUnit(item.material.purchaseUnit);
    setPurchaseDate(todayIsoDate());
    setSupplier('');
    setQuantity(cleanQty);
    setTotalAmountRials(item.estimatedCostRials ? d(item.estimatedCostRials).toFixed(0) : '0');
    setNotes(
      item.orderRefs.length > 0
        ? `تامین مواد صف تولید (${item.orderRefs.map((o) => o.orderNumber).join('، ')})`
        : 'تامین حداقل موجودی انبار'
    );
    setErrors({});
    setFormOpen(true);
  };

  const handleMaterialChange = (id: string) => {
    setMaterialId(id);
    const mat = materials.find((m) => m.id === id);
    if (mat) setUnit(mat.purchaseUnit);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetMatId = materialId || materials[0]?.id;
    const nextErrors = {
      quantity: validatePositiveNumber(quantity, 'مقدار خرید'),
      totalAmount: validatePositiveNumber(totalAmountRials, 'مبلغ کل', true),
    };
    setErrors(nextErrors);
    if (!targetMatId || nextErrors.quantity || nextErrors.totalAmount) return;

    try {
      await repo.registerPurchase({
        materialId: targetMatId,
        purchaseDate,
        supplier,
        quantity: sanitizeNumericInput(quantity),
        unit,
        totalAmountRials,
        notes,
      });
      await refresh();
      setFormOpen(false);
      notify('خرید ماده اولیه ثبت شد و موجودی به‌روزرسانی گردید (سفارش‌های تأییدشده قبلی بدون تغییر ماندند).');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ثبت خرید', 'error');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-[#7C6556] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جست‌وجوی ماده یا فروشنده..."
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] pr-9 pl-3 py-1.5 text-sm outline-none focus:border-[#B86B2B]"
            />
          </div>
          <select
            value={materialFilter}
            onChange={(e) => setMaterialFilter(e.target.value)}
            className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs text-[#2A1810]"
          >
            <option value="all">همه مواد اولیه</option>
            {materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1 p-1 bg-[#EFE6D8] rounded-xs">
            <button
              type="button"
              onClick={() => setPriceMethodPreview(MaterialPriceMethod.WEIGHTED_AVERAGE)}
              className={`px-2.5 py-1 text-xs rounded-xs transition-colors ${
                priceMethodPreview === MaterialPriceMethod.WEIGHTED_AVERAGE
                  ? 'bg-[#FFFDF9] text-[#3D2417] font-medium'
                  : 'text-[#5C4334]'
              }`}
            >
              میانگین موزون
            </button>
            <button
              type="button"
              onClick={() => setPriceMethodPreview(MaterialPriceMethod.LATEST_PRICE)}
              className={`px-2.5 py-1 text-xs rounded-xs transition-colors ${
                priceMethodPreview === MaterialPriceMethod.LATEST_PRICE
                  ? 'bg-[#FFFDF9] text-[#3D2417] font-medium'
                  : 'text-[#5C4334]'
              }`}
            >
              آخرین قیمت
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-1.5 rounded-xs bg-[#3D2417] px-3.5 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221] shrink-0"
        >
          <Plus className="w-4 h-4" />
          ثبت خرید جدید
        </button>
      </div>

      {/* Production-Queue Purchase Estimation & Suggestions */}
      {materials.length > 0 && (
        <section className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFE6D8]">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-[#B86B2B] shrink-0" />
              <div>
                <h2 className="text-sm font-bold text-[#3D2417]">
                  تخمین و پیشنهاد خرید مواد اولیه بر اساس صف تولید
                </h2>
                <p className="text-[11px] text-[#7C6556]">
                  محاسبه خودکار نیاز مواد اولیه از روی دستور ساخت سفارش‌های در صف تولید و مقایسه با موجودی فعلی انبار
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1 p-0.5 bg-[#EFE6D8] rounded-xs">
                <button
                  type="button"
                  onClick={() => setIncludeDraftAndRegistered(false)}
                  className={`px-2 py-1 text-[11px] rounded-xs transition-colors ${
                    !includeDraftAndRegistered ? 'bg-[#FFFDF9] text-[#3D2417] font-medium' : 'text-[#5C4334]'
                  }`}
                >
                  صف قطعی تولید
                </button>
                <button
                  type="button"
                  onClick={() => setIncludeDraftAndRegistered(true)}
                  className={`px-2 py-1 text-[11px] rounded-xs transition-colors ${
                    includeDraftAndRegistered ? 'bg-[#FFFDF9] text-[#3D2417] font-medium' : 'text-[#5C4334]'
                  }`}
                >
                  شامل ثبت‌شده و پیش‌نویس
                </button>
              </div>
            </div>
          </div>

          {/* Filter Toggles + 3-Column Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
              <div className="text-[11px] text-[#7C6556]">سفارش‌های در صف تولید</div>
              <div className="mt-0.5 text-base font-bold text-[#3D2417] tabular-nums">
                {formatNumberFa(procurement.queueOrdersCount, 0)} سفارش
              </div>
            </div>
            <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
              <div className="text-[11px] text-[#7C6556]">اقلام پیشنهادی خرید</div>
              <div className="mt-0.5 text-base font-bold text-[#B86B2B] tabular-nums">
                {formatNumberFa(procurement.itemsNeedingPurchaseCount, 0)} قلم
              </div>
              <div className="text-[10px] text-[#7C6556] tabular-nums">
                {formatNumberFa(procurement.urgentCount, 0)} کسری صف · {formatNumberFa(procurement.bufferCount, 0)} تکمیل حداقل
              </div>
            </div>
            <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
              <div className="text-[11px] text-[#7C6556]">برآورد بودجه خرید پیشنهادی</div>
              <div className="mt-0.5 text-base font-bold text-[#3D2417]">
                <MoneyDisplay rials={procurement.totalEstimatedCostRials} />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#5C4334]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeMinBuffer}
                onChange={(e) => setIncludeMinBuffer(e.target.checked)}
              />
              <span>لحاظ کردن حداقل موجودی مجاز انبار در پیشنهاد خرید</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyNeedsBuy}
                onChange={(e) => setOnlyNeedsBuy(e.target.checked)}
              />
              <span>نمایش فقط اقلام نیازمند خرید</span>
            </label>
          </div>

          {(procurement.missingPriceCount > 0 || procurement.missingRecipeItemsCount > 0) && (
            <div className="space-y-1.5">
              {procurement.missingPriceCount > 0 && (
                <div className="rounded-xs border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950 flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span>
                    برای {formatNumberFa(procurement.missingPriceCount, 0)} قلم پیشنهادی هنوز خرید قبلی ثبت نشده و هزینه آن در برآورد کل لحاظ نشده است.
                  </span>
                </div>
              )}
              {procurement.missingRecipeItemsCount > 0 && (
                <div className="rounded-xs border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-900 flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-700 shrink-0" />
                  <span>
                    {formatNumberFa(procurement.missingRecipeItemsCount, 0)} ردیف در سفارش‌های صف تولید بدون دستور ساخت (رسپی) است؛ مصرف مواد آن‌ها در این برآورد محاسبه نشده است.
                  </span>
                </div>
              )}
            </div>
          )}

          {displayedSuggestions.length === 0 ? (
            <div className="rounded-xs border border-dashed border-[#D8C6AF] bg-[#FAF6F0]/60 px-3 py-4 text-center text-xs text-[#5C4334]">
              {procurement.queueOrdersCount === 0 && !includeMinBuffer
                ? 'در حال حاضر سفارشی در صف تولید نیست؛ برای بررسی همه مواد با موجودی کم، گزینه حداقل موجودی را فعال کنید.'
                : 'موجودی فعلی انبار برای تمام سفارش‌های در صف تولید و حداقل مجاز کافی است.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {displayedSuggestions.map((s) => {
                const mat = s.material;
                const primaryLbl = getUnitLabelFa(mat.primaryUnit, mat.customUnitLabel);
                const purchaseLbl = getUnitLabelFa(mat.purchaseUnit, mat.customUnitLabel);
                const consLbl = getUnitLabelFa(mat.consumptionUnit, mat.customUnitLabel);

                const badgeText =
                  s.priority === 'URGENT'
                    ? 'خرید فوری (کسری صف)'
                    : s.priority === 'BUFFER'
                    ? 'تکمیل ذخیره مجاز'
                    : 'موجودی کافی';
                const cardTone =
                  s.priority === 'URGENT'
                    ? 'border-red-300 bg-red-50/60'
                    : s.priority === 'BUFFER'
                    ? 'border-amber-300 bg-amber-50/50'
                    : 'border-[#E5D9C8] bg-[#FAF6F0]';

                return (
                  <div key={mat.id} className={`rounded-sm border p-3 space-y-2 text-xs ${cardTone}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-[#2A1810] truncate">{mat.name}</div>
                        <div className="text-[11px] text-[#7C6556] truncate">{mat.category}</div>
                      </div>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          s.priority === 'URGENT'
                            ? 'text-red-700'
                            : s.priority === 'BUFFER'
                            ? 'text-amber-900'
                            : 'text-emerald-800'
                        }`}
                      >
                        {badgeText}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-[#E5D9C8]/80 text-[11px] tabular-nums">
                      <div>
                        <div className="text-[#7C6556]">موجودی فعلی</div>
                        <div className="font-semibold text-[#2A1810]">
                          {formatNumberFa(s.currentStockPrimary, 2)} {primaryLbl}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#7C6556]">نیاز صف تولید</div>
                        <div className="font-semibold text-[#3D2417]">
                          {formatNumberFa(s.requiredForQueuePrimary, 2)} {primaryLbl}
                        </div>
                        {mat.primaryUnit !== mat.consumptionUnit && d(s.requiredForQueueConsumption).gt(0) && (
                          <div className="text-[10px] text-[#7C6556]">
                            ({formatNumberFa(s.requiredForQueueConsumption, 0)} {consLbl})
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="text-[#7C6556]">پیشنهاد خرید</div>
                        <div className="font-bold text-[#B86B2B]">
                          {formatNumberFa(s.recommendedBuyPurchaseUnit, 2)} {purchaseLbl}
                        </div>
                        {mat.primaryUnit !== mat.purchaseUnit && d(s.recommendedBuyPrimary).gt(0) && (
                          <div className="text-[10px] text-[#7C6556]">
                            ({formatNumberFa(s.recommendedBuyPrimary, 2)} {primaryLbl})
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-[11px] text-[#5C4334] pt-1 border-t border-[#E5D9C8]/60 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span>برآورد هزینه:</span>
                        <span className="font-bold text-[#3D2417]">
                          {s.estimatedCostRials ? (
                            <MoneyDisplay rials={s.estimatedCostRials} />
                          ) : (
                            'نیاز به ثبت نرخ خرید'
                          )}
                        </span>
                      </div>
                      {s.orderRefs.length > 0 && (
                        <div className="flex items-center justify-between gap-2 text-[10px] text-[#7C6556]">
                          <span className="truncate">
                            سفارش‌های صف: {s.orderRefs.map((o) => toPersianDigits(o.orderNumber)).join('، ')}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedSuggestionId(mat.id)}
                            className="text-[#3D2417] font-semibold hover:underline shrink-0"
                          >
                            ریز مصرف ({formatNumberFa(s.orderRefs.length, 0)})
                          </button>
                        </div>
                      )}
                    </div>

                    {d(s.recommendedBuyPurchaseUnit).gt(0) && (
                      <button
                        type="button"
                        onClick={() => openSuggestedPurchase(s)}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xs bg-[#3D2417] py-1.5 px-2.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        ثبت خرید پیشنهادی
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Material Price Comparison Strip (3-Column Grid) */}
      {materials.length > 0 && (
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
          <div className="text-xs font-semibold text-[#5C4334] mb-2">
            نرخ محاسبه‌شده واحد مصرف ({priceMethodPreview === MaterialPriceMethod.WEIGHTED_AVERAGE ? 'روش میانگین موزون' : 'روش آخرین قیمت خرید'})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {materials.slice(0, 9).map((m) => {
              const p = getMaterialUnitPriceRials(m, purchases, priceMethodPreview, m.consumptionUnit);
              return (
                <div key={m.id} className="rounded-xs bg-[#FAF6F0] border border-[#EFE6D8] px-3 py-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#2A1810] truncate">{m.name}</span>
                  <span className="tabular-nums text-[#B86B2B] font-semibold shrink-0 mr-2">
                    {p ? (
                      <>
                        <MoneyDisplay rials={p.toFixed()} maxDecimals={2} /> /{' '}
                        {getUnitLabelFa(m.consumptionUnit, m.customUnitLabel)}
                      </>
                    ) : (
                      'بدون قیمت'
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {filteredPurchases.length === 0 ? (
        <EmptyState
          title="خریدی ثبت نشده است"
          description="با ثبت خرید مواد اولیه، موجودی انبار و قیمت واحد هر گرم/عدد به صورت خودکار محاسبه می‌شود."
          actionLabel="ثبت اولین خرید"
          onAction={openCreate}
        />
      ) : (
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs sm:text-sm">
              <thead className="bg-[#F3ECE1] text-xs font-semibold text-[#5C4334]">
                <tr>
                  <th className="px-3 py-2.5">تاریخ خرید</th>
                  <th className="px-3 py-2.5">ماده اولیه</th>
                  <th className="px-3 py-2.5">فروشنده</th>
                  <th className="px-3 py-2.5">مقدار</th>
                  <th className="px-3 py-2.5">مبلغ کل</th>
                  <th className="px-3 py-2.5">قیمت واحد خرید</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE6D8]">
                {filteredPurchases.map((p) => {
                  const mat = materials.find((m) => m.id === p.materialId);
                  return (
                    <tr key={p.id} className="hover:bg-[#FAF6F0]/80">
                      <td className="px-3 py-2.5 tabular-nums text-xs text-[#5C4334]">
                        {formatJalaliDate(p.purchaseDate)}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-[#2A1810]">{mat?.name ?? '—'}</td>
                      <td className="px-3 py-2.5 text-xs text-[#5C4334]">{p.supplier || '—'}</td>
                      <td className="px-3 py-2.5 tabular-nums">
                        {formatNumberFa(p.quantity, 2)} {getUnitLabelFa(p.unit, mat?.customUnitLabel)}
                      </td>
                      <td className="px-3 py-2.5 font-semibold">
                        <MoneyDisplay rials={p.totalAmountRials} />
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        <MoneyDisplay rials={p.unitPriceInPurchaseUnitRials} maxDecimals={2} />
                        <span className="text-[#7C6556] mr-1">
                          / {getUnitLabelFa(p.unit, mat?.customUnitLabel)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={formOpen} onClose={() => setFormOpen(false)} title="ثبت خرید ماده اولیه">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">ماده اولیه *</label>
              <select
                value={selectedMaterial?.id ?? ''}
                onChange={(e) => handleMaterialChange(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <JalaliDatePicker
              label="تاریخ خرید"
              valueIso={purchaseDate}
              onChangeIso={setPurchaseDate}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">مقدار *</label>
              <input
                type="text"
                dir="ltr"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
              />
              {errors.quantity && <p className="text-xs text-red-700">{errors.quantity}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">واحد خرید</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as UnitType)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
              >
                {compatibleUnits.map((u) => (
                  <option key={u} value={u}>
                    {getUnitLabelFa(u, selectedMaterial?.customUnitLabel)}
                  </option>
                ))}
              </select>
            </div>

            <MoneyInput
              label="مبلغ کل خرید"
              valueRials={totalAmountRials}
              onChangeRials={setTotalAmountRials}
              error={errors.totalAmount}
              required
            />
          </div>

          {liveUnitPreview && selectedMaterial && (
            <div className="rounded-sm bg-[#FAF6F0] border border-[#E5D9C8] p-3 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[#5C4334]">قیمت محاسبه‌شده هر {getUnitLabelFa(unit, selectedMaterial.customUnitLabel)}:</span>
                <MoneyDisplay rials={liveUnitPreview.perPurchaseUnitRials} maxDecimals={2} className="font-bold text-[#3D2417]" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5C4334]">
                  قیمت معادل هر {getUnitLabelFa(selectedMaterial.consumptionUnit, selectedMaterial.customUnitLabel)} مصرفی:
                </span>
                <MoneyDisplay rials={liveUnitPreview.perConsumptionUnitRials} maxDecimals={2} className="font-bold text-[#B86B2B]" />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">فروشنده / تامین‌کننده</label>
            <input
              type="text"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">توضیحات</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xs border border-[#E5D9C8] px-3.5 py-2 text-xs text-[#5C4334]"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="rounded-xs bg-[#3D2417] px-4 py-2 text-xs font-medium text-[#FFFDF9]"
            >
              ثبت خرید
            </button>
          </div>
        </form>
      </Dialog>

      {/* Queue Material Breakdown Modal */}
      <Dialog
        open={Boolean(selectedSuggestion)}
        onClose={() => setSelectedSuggestionId(null)}
        title={selectedSuggestion ? `ریز نیاز صف تولید: ${selectedSuggestion.material.name}` : 'ریز نیاز صف تولید'}
        maxWidthClass="max-w-lg"
      >
        {selectedSuggestion && (() => {
          const mat = selectedSuggestion.material;
          const primaryLbl = getUnitLabelFa(mat.primaryUnit, mat.customUnitLabel);
          const consLbl = getUnitLabelFa(mat.consumptionUnit, mat.customUnitLabel);
          const purchaseLbl = getUnitLabelFa(mat.purchaseUnit, mat.customUnitLabel);
          return (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
                  <div className="text-[11px] text-[#7C6556]">موجودی فعلی</div>
                  <div className="font-bold text-[#3D2417] mt-0.5 tabular-nums">
                    {formatNumberFa(selectedSuggestion.currentStockPrimary, 2)} {primaryLbl}
                  </div>
                </div>
                <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
                  <div className="text-[11px] text-[#7C6556]">جمع نیاز صف</div>
                  <div className="font-bold text-[#3D2417] mt-0.5 tabular-nums">
                    {formatNumberFa(selectedSuggestion.requiredForQueuePrimary, 2)} {primaryLbl}
                  </div>
                </div>
                <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
                  <div className="text-[11px] text-[#7C6556]">پیشنهاد خرید</div>
                  <div className="font-bold text-[#B86B2B] mt-0.5 tabular-nums">
                    {formatNumberFa(selectedSuggestion.recommendedBuyPurchaseUnit, 2)} {purchaseLbl}
                  </div>
                </div>
              </div>

              <div className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] p-3 space-y-1.5">
                <div className="font-bold text-[#3D2417]">مقدار مصرفی به تفکیک سفارش‌های صف</div>
                <div className="divide-y divide-[#EFE6D8]">
                  {selectedSuggestion.orderRefs.map((ref) => (
                    <div key={ref.orderId} className="py-1.5 flex items-center justify-between gap-2 tabular-nums">
                      <div>
                        <span className="font-bold text-[#3D2417]">سفارش {toPersianDigits(ref.orderNumber)}</span>
                        <span className="text-[11px] text-[#7C6556] mr-2">
                          (تحویل: {formatJalaliDate(ref.deliveryDate)})
                        </span>
                      </div>
                      <span className="font-semibold text-[#2A1810]">
                        {formatNumberFa(ref.quantityConsumption, 1)} {consLbl}
                        {mat.primaryUnit !== mat.consumptionUnit && (
                          <span className="text-[10px] text-[#7C6556] mr-1">
                            ({formatNumberFa(ref.quantityPrimary, 2)} {primaryLbl})
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#EFE6D8]">
                <button
                  type="button"
                  onClick={() => setSelectedSuggestionId(null)}
                  className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3.5 py-1.5 text-xs font-medium text-[#3D2417]"
                >
                  بازگشت
                </button>
                {d(selectedSuggestion.recommendedBuyPurchaseUnit).gt(0) && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedSuggestion;
                      setSelectedSuggestionId(null);
                      openSuggestedPurchase(target);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xs bg-[#3D2417] px-3.5 py-1.5 text-xs font-medium text-[#FFFDF9]"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    ثبت خرید پیشنهادی
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </Dialog>
    </div>
  );
};
