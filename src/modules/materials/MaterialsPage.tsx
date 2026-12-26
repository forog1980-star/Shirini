import React, { useMemo, useState } from 'react';
import { ClipboardCheck, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { Material, MaterialPriceMethod, StockAdjustmentType, UnitType } from '../../types/domain.ts';
import {
  UNIT_LABELS_FA,
  convertUnitQuantity,
  d,
  getCompatibleUnitsForMaterial,
  getMaterialUnitPriceRials,
  getUnitLabelFa,
} from '../../lib/finance/index.ts';
import { formatJalaliDate } from '../../lib/dates/jalali.ts';
import { formatNumberFa, sanitizeNumericInput } from '../../lib/numbers/persian.ts';
import { validatePositiveNumber, validateRequired } from '../../lib/validation/forms.ts';
import { Dialog, EmptyState } from '../../components/DataState.tsx';
import { MoneyDisplay } from '../../components/MoneyDisplay.tsx';

export const MaterialsPage: React.FC = () => {
  const { materials, purchases, stockAdjustments, settings, repo, refresh, notify } = useWorkshop();

  const [search, setSearch] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [showAdjHistory, setShowAdjHistory] = useState(false);
  const [adjModalOpen, setAdjModalOpen] = useState(false);
  const [adjMaterialId, setAdjMaterialId] = useState('');
  const [adjType, setAdjType] = useState<StockAdjustmentType>(StockAdjustmentType.STOCKTAKE);
  const [adjQuantity, setAdjQuantity] = useState('0');
  const [adjUnit, setAdjUnit] = useState<UnitType>(UnitType.KG);
  const [adjReason, setAdjReason] = useState('');
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Material | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [primaryUnit, setPrimaryUnit] = useState<UnitType>(UnitType.KG);
  const [purchaseUnit, setPurchaseUnit] = useState<UnitType>(UnitType.KG);
  const [consumptionUnit, setConsumptionUnit] = useState<UnitType>(UnitType.G);
  const [customUnitLabel, setCustomUnitLabel] = useState('');
  const [purchaseToPrimaryFactor, setPurchaseToPrimaryFactor] = useState('1');
  const [primaryToConsumptionFactor, setPrimaryToConsumptionFactor] = useState('1000');
  const [minimumStock, setMinimumStock] = useState('5');
  const [currentStock, setCurrentStock] = useState('0');
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);
  const [errors, setErrors] = useState<Record<string, string | null>>({});

  const selectedMaterial = useMemo(
    () => materials.find((m) => m.id === selectedMaterialId) ?? null,
    [materials, selectedMaterialId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (onlyLowStock && d(m.currentStock).gt(d(m.minimumStock))) return false;
      if (!q) return true;
      return m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q);
    });
  }, [materials, search, onlyLowStock]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCategory('آرد و غلات');
    setPrimaryUnit(UnitType.KG);
    setPurchaseUnit(UnitType.KG);
    setConsumptionUnit(UnitType.G);
    setCustomUnitLabel('');
    setPurchaseToPrimaryFactor('1');
    setPrimaryToConsumptionFactor('1000');
    setMinimumStock('5');
    setCurrentStock('0');
    setNotes('');
    setActive(true);
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (m: Material) => {
    setEditing(m);
    setName(m.name);
    setCategory(m.category);
    setPrimaryUnit(m.primaryUnit);
    setPurchaseUnit(m.purchaseUnit);
    setConsumptionUnit(m.consumptionUnit);
    setCustomUnitLabel(m.customUnitLabel ?? '');
    setPurchaseToPrimaryFactor(m.purchaseToPrimaryFactor);
    setPrimaryToConsumptionFactor(m.primaryToConsumptionFactor);
    setMinimumStock(m.minimumStock);
    setCurrentStock(m.currentStock);
    setNotes(m.notes);
    setActive(m.active);
    setErrors({});
    setFormOpen(true);
  };

  const handleUnitChange = (role: 'primary' | 'purchase' | 'consumption', val: UnitType) => {
    if (role === 'primary') {
      setPrimaryUnit(val);
      if (val === UnitType.KG && consumptionUnit === UnitType.G) setPrimaryToConsumptionFactor('1000');
      if (val === UnitType.L && consumptionUnit === UnitType.ML) setPrimaryToConsumptionFactor('1000');
      if (val === purchaseUnit) setPurchaseToPrimaryFactor('1');
      if (val === consumptionUnit) setPrimaryToConsumptionFactor('1');
    } else if (role === 'purchase') {
      setPurchaseUnit(val);
      if (val === primaryUnit) setPurchaseToPrimaryFactor('1');
    } else {
      setConsumptionUnit(val);
      if (primaryUnit === UnitType.KG && val === UnitType.G) setPrimaryToConsumptionFactor('1000');
      else if (primaryUnit === UnitType.L && val === UnitType.ML) setPrimaryToConsumptionFactor('1000');
      else if (primaryUnit === val) setPrimaryToConsumptionFactor('1');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErr = {
      name: validateRequired(name, 'نام ماده اولیه'),
      category: validateRequired(category, 'دسته‌بندی'),
      pFactor: validatePositiveNumber(purchaseToPrimaryFactor, 'ضریب تبدیل خرید به واحد اصلی'),
      cFactor: validatePositiveNumber(primaryToConsumptionFactor, 'ضریب تبدیل واحد اصلی به مصرف'),
      minStock: validatePositiveNumber(minimumStock, 'حداقل موجودی', true),
    };
    setErrors(nextErr);
    if (Object.values(nextErr).some(Boolean)) return;

    try {
      await repo.saveMaterial({
        id: editing?.id,
        name,
        category,
        primaryUnit,
        purchaseUnit,
        consumptionUnit,
        customUnitLabel,
        purchaseToPrimaryFactor: sanitizeNumericInput(purchaseToPrimaryFactor),
        primaryToConsumptionFactor: sanitizeNumericInput(primaryToConsumptionFactor),
        minimumStock: sanitizeNumericInput(minimumStock),
        currentStock: sanitizeNumericInput(currentStock) || '0',
        notes,
        active,
      });
      await refresh();
      setFormOpen(false);
      notify(editing ? 'ماده اولیه ویرایش شد.' : 'ماده اولیه جدید ثبت شد.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ذخیره ماده اولیه', 'error');
    }
  };

  const openAdjustmentModal = (mat?: Material, defaultType = StockAdjustmentType.STOCKTAKE) => {
    const target = mat ?? materials[0];
    if (!target) {
      notify('ابتدا یک ماده اولیه ثبت کنید.', 'error');
      return;
    }
    setAdjMaterialId(target.id);
    setAdjType(defaultType);
    setAdjUnit(target.primaryUnit);
    setAdjQuantity(defaultType === StockAdjustmentType.STOCKTAKE ? target.currentStock : '0');
    setAdjReason('');
    setAdjModalOpen(true);
  };

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeNumericInput(adjQuantity);
    if (!cleaned) {
      notify('مقدار را وارد کنید.', 'error');
      return;
    }
    try {
      await repo.recordStockAdjustment({
        materialId: adjMaterialId,
        type: adjType,
        quantity: cleaned,
        unit: adjUnit,
        reason:
          adjReason.trim() ||
          (adjType === StockAdjustmentType.STOCKTAKE
            ? 'شمارش انبارگردانی'
            : adjType === StockAdjustmentType.WASTE
            ? 'ضایعات دستی کارگاه'
            : 'اصلاح دستی موجودی'),
      });
      await refresh();
      setAdjModalOpen(false);
      notify('تغییر موجودی با موفقیت ثبت و در تاریخچه ذخیره شد.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ثبت اصلاح موجودی', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await repo.deleteMaterial(id);
      if (selectedMaterialId === id) {
        setSelectedMaterialId(null);
      }
      await refresh();
      notify('ماده اولیه حذف شد.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در حذف ماده', 'error');
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#7C6556] absolute right-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جست‌وجوی ماده اولیه..."
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] pr-8 pl-2.5 py-1.5 text-xs sm:text-sm outline-none focus:border-[#B86B2B]"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyLowStock((v) => !v)}
            className={`rounded-xs border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              onlyLowStock
                ? 'border-amber-700 bg-amber-50 text-amber-900'
                : 'border-[#E5D9C8] bg-[#FFFDF9] text-[#5C4334]'
            }`}
          >
            فقط کمبود موجودی
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openAdjustmentModal(undefined, StockAdjustmentType.STOCKTAKE)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xs border border-[#C89B3C] bg-[#FAF6F0] px-3 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8] transition-colors"
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-[#B86B2B]" />
            انبارگردانی / ضایعات
          </button>
          <button
            type="button"
            onClick={() => setShowAdjHistory((v) => !v)}
            className={`rounded-xs border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              showAdjHistory
                ? 'border-[#3D2417] bg-[#EFE6D8] text-[#3D2417]'
                : 'border-[#E5D9C8] bg-[#FFFDF9] text-[#5C4334]'
            }`}
          >
            تاریخچه تغییرات ({formatNumberFa(stockAdjustments.length, 0)})
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 rounded-xs bg-[#3D2417] px-3 py-1.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            افزودن ماده اولیه
          </button>
        </div>
      </div>

      {showAdjHistory && (
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3 space-y-2 text-xs">
          <div className="font-bold text-[#3D2417]">تاریخچه انبارگردانی، ضایعات و کسر خودکار سفارش‌ها</div>
          {stockAdjustments.length === 0 ? (
            <p className="text-[#7C6556]">هنوز هیچ تعدیل، ضایعات یا کسر خودکاری ثبت نشده است.</p>
          ) : (
            <div className="divide-y divide-[#EFE6D8] max-h-60 overflow-y-auto">
              {stockAdjustments.slice(0, 40).map((adj) => {
                const mat = materials.find((m) => m.id === adj.materialId);
                const lbl = mat ? getUnitLabelFa(mat.primaryUnit, mat.customUnitLabel) : '';
                const deltaNum = d(adj.deltaPrimary);
                const typeFa =
                  adj.type === StockAdjustmentType.STOCKTAKE
                    ? 'انبارگردانی'
                    : adj.type === StockAdjustmentType.WASTE
                    ? 'ضایعات دستی'
                    : adj.type === StockAdjustmentType.ORDER_DELIVERY
                    ? 'کسر تحویل سفارش'
                    : adj.type === StockAdjustmentType.QUICK_SALE
                    ? 'کسر فروش سریع'
                    : 'اصلاح دستی';
                return (
                  <div key={adj.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0">
                      <span className="font-semibold text-[#2A1810]">{mat?.name ?? 'ماده حذف‌شده'}</span>
                      <span className="text-[#7C6556] mr-1.5">· {typeFa} · {formatJalaliDate(adj.date)}</span>
                      {adj.reason && <div className="text-[#5C4334]">{adj.reason}</div>}
                    </div>
                    <div className="text-left shrink-0 tabular-nums">
                      <span className={`font-bold ${deltaNum.lt(0) ? 'text-red-700' : 'text-emerald-800'}`}>
                        {deltaNum.gt(0) ? '+' : ''}
                        {formatNumberFa(adj.deltaPrimary, 2)} {lbl}
                      </span>
                      <div className="text-[10px] text-[#7C6556]">
                        مانده: {formatNumberFa(adj.newStockPrimary, 2)} {lbl}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="ماده اولیه‌ای ثبت نشده است"
          description="ابتدا مواد اولیه کارگاه (مانند آرد، کره، شکر، شکلات، مغزیجات و جعبه بسته‌بندی) را تعریف کنید."
          actionLabel="افزودن ماده اولیه"
          onAction={openCreate}
        />
      ) : (
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] overflow-hidden">
          <table className="w-full table-fixed text-right text-xs">
            <thead className="bg-[#F3ECE1] text-[11px] font-semibold text-[#5C4334]">
              <tr>
                <th className="px-2.5 sm:px-3 py-2">نام ماده</th>
                <th className="w-24 sm:w-32 px-2.5 sm:px-3 py-2">موجودی فعلی</th>
                <th className="w-24 sm:w-32 px-2.5 sm:px-3 py-2">وضعیت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE6D8]">
              {filtered.map((m) => {
                const isLow = d(m.currentStock).lte(d(m.minimumStock));
                return (
                  <tr
                    key={m.id}
                    onClick={() => setSelectedMaterialId(m.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedMaterialId(m.id);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    title="برای مشاهده اطلاعات کامل ماده اولیه کلیک کنید"
                    className="press-tile cursor-pointer hover:bg-[#FAF6F0] active:bg-[#F3ECE1] transition-colors"
                  >
                    <td className="px-2.5 sm:px-3 py-2">
                      <div className="font-semibold text-[#2A1810] truncate">{m.name}</div>
                      <div className="text-[10px] text-[#7C6556] truncate">{m.category}</div>
                    </td>
                    <td className="px-2.5 sm:px-3 py-2 tabular-nums">
                      <span className={isLow ? 'font-bold text-red-700' : 'font-semibold text-[#2A1810]'}>
                        {formatNumberFa(m.currentStock, 2)} {getUnitLabelFa(m.primaryUnit, m.customUnitLabel)}
                      </span>
                    </td>
                    <td className="px-2.5 sm:px-3 py-2 text-[11px]">
                      {!m.active ? (
                        <span className="text-[#7C6556]">غیرفعال</span>
                      ) : isLow ? (
                        <span className="text-red-700 font-semibold">کمبود موجودی</span>
                      ) : (
                        <span className="text-emerald-800 font-medium">کافی</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="px-3 py-1.5 border-t border-[#EFE6D8] bg-[#FAF6F0]/60 text-[11px] text-[#7C6556]">
            برای مشاهده جزئیات واحدها، نرخ خرید، سوابق خرید، ویرایش یا حذف، روی هر ماده کلیک کنید.
          </div>
        </div>
      )}

      {/* Material Detail Modal */}
      <Dialog
        open={Boolean(selectedMaterial)}
        onClose={() => setSelectedMaterialId(null)}
        title={selectedMaterial ? `جزئیات ماده اولیه: ${selectedMaterial.name}` : 'جزئیات ماده اولیه'}
        maxWidthClass="max-w-2xl"
      >
        {selectedMaterial && (() => {
          const unitConsPrice = getMaterialUnitPriceRials(
            selectedMaterial,
            purchases,
            settings.defaultMaterialPriceMethod,
            selectedMaterial.consumptionUnit
          );
          const unitPrimaryPrice = getMaterialUnitPriceRials(
            selectedMaterial,
            purchases,
            settings.defaultMaterialPriceMethod,
            selectedMaterial.primaryUnit
          );
          const isLow = d(selectedMaterial.currentStock).lte(d(selectedMaterial.minimumStock));
          let currentInConsumption = d(selectedMaterial.currentStock);
          try {
            currentInConsumption = convertUnitQuantity(
              selectedMaterial.currentStock,
              selectedMaterial.primaryUnit,
              selectedMaterial.consumptionUnit,
              selectedMaterial
            );
          } catch {
            // keep primary fallback
          }
          const materialPurchases = purchases
            .filter((p) => p.materialId === selectedMaterial.id)
            .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));

          const primaryLbl = getUnitLabelFa(selectedMaterial.primaryUnit, selectedMaterial.customUnitLabel);
          const purchaseLbl = getUnitLabelFa(selectedMaterial.purchaseUnit, selectedMaterial.customUnitLabel);
          const consLbl = getUnitLabelFa(selectedMaterial.consumptionUnit, selectedMaterial.customUnitLabel);

          return (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#EFE6D8]">
                <div>
                  <div className="text-sm font-bold text-[#3D2417]">{selectedMaterial.name}</div>
                  <div className="text-[11px] text-[#7C6556] mt-0.5">
                    دسته‌بندی: {selectedMaterial.category} · وضعیت:{' '}
                    <strong
                      className={
                        !selectedMaterial.active
                          ? 'text-[#7C6556]'
                          : isLow
                          ? 'text-red-700'
                          : 'text-emerald-800'
                      }
                    >
                      {!selectedMaterial.active ? 'غیرفعال' : isLow ? 'کمبود موجودی' : 'فعال و کافی'}
                    </strong>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedMaterial;
                      setSelectedMaterialId(null);
                      openEdit(target);
                    }}
                    className="inline-flex items-center gap-1 rounded-xs bg-[#3D2417] px-3 py-1.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    ویرایش
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(selectedMaterial.id)}
                    className="inline-flex items-center gap-1 rounded-xs border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    حذف
                  </button>
                </div>
              </div>

              {/* 3-Column Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
                  <div className="text-[11px] text-[#7C6556]">موجودی فعلی انبار</div>
                  <div className={`text-sm font-bold mt-0.5 tabular-nums ${isLow ? 'text-red-700' : 'text-[#3D2417]'}`}>
                    {formatNumberFa(selectedMaterial.currentStock, 2)} {primaryLbl}
                  </div>
                  {selectedMaterial.primaryUnit !== selectedMaterial.consumptionUnit && (
                    <div className="text-[10px] text-[#5C4334] tabular-nums">
                      معادل {formatNumberFa(currentInConsumption.toFixed(), 0)} {consLbl}
                    </div>
                  )}
                </div>

                <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
                  <div className="text-[11px] text-[#7C6556]">حداقل موجودی مجاز</div>
                  <div className="text-sm font-bold text-[#3D2417] mt-0.5 tabular-nums">
                    {formatNumberFa(selectedMaterial.minimumStock, 2)} {primaryLbl}
                  </div>
                </div>

                <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5">
                  <div className="text-[11px] text-[#7C6556]">
                    نرخ فعلی ({settings.defaultMaterialPriceMethod === MaterialPriceMethod.WEIGHTED_AVERAGE ? 'میانگین موزون' : 'آخرین قیمت'})
                  </div>
                  {unitConsPrice === null ? (
                    <div className="text-xs font-medium text-amber-800 mt-1">بدون سابقه خرید</div>
                  ) : (
                    <div className="mt-0.5 space-y-0.5">
                      <div className="font-bold text-[#3D2417]">
                        <MoneyDisplay rials={unitConsPrice.toFixed()} maxDecimals={2} /> / {consLbl}
                      </div>
                      {unitPrimaryPrice && selectedMaterial.primaryUnit !== selectedMaterial.consumptionUnit && (
                        <div className="text-[10px] text-[#5C4334]">
                          <MoneyDisplay rials={unitPrimaryPrice.toFixed()} maxDecimals={0} /> / {primaryLbl}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Units & Factors */}
              <div className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] p-3 space-y-1.5">
                <div className="font-bold text-[#3D2417]">واحدها و ضرایب تبدیل</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-[#5C4334]">
                  <div>واحد اصلی انبار: <strong className="text-[#2A1810]">{primaryLbl}</strong></div>
                  <div>واحد خرید: <strong className="text-[#2A1810]">{purchaseLbl}</strong></div>
                  <div>واحد مصرف دستور: <strong className="text-[#2A1810]">{consLbl}</strong></div>
                </div>
                <div className="text-[11px] text-[#5C4334] pt-1 border-t border-[#EFE6D8] tabular-nums">
                  هر ۱ {purchaseLbl} = {formatNumberFa(selectedMaterial.purchaseToPrimaryFactor, 3)} {primaryLbl} · هر ۱ {primaryLbl} = {formatNumberFa(selectedMaterial.primaryToConsumptionFactor, 3)} {consLbl}
                </div>
              </div>

              {/* Notes */}
              {selectedMaterial.notes && (
                <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5 text-[11px] text-[#4B3629]">
                  <strong>توضیحات:</strong> {selectedMaterial.notes}
                </div>
              )}

              {/* Recent Purchases */}
              <div className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] p-3 space-y-1.5">
                <div className="font-bold text-[#3D2417]">سوابق خرید اخیر این ماده ({formatNumberFa(materialPurchases.length, 0)})</div>
                {materialPurchases.length === 0 ? (
                  <p className="text-[11px] text-[#7C6556]">هنوز خریدی برای این ماده ثبت نشده است.</p>
                ) : (
                  <div className="divide-y divide-[#EFE6D8]">
                    {materialPurchases.slice(0, 4).map((p) => (
                      <div key={p.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-[#2A1810]">
                          {formatJalaliDate(p.purchaseDate)} · {p.supplier || 'تأمین‌کننده'} · {formatNumberFa(p.quantity, 2)} {getUnitLabelFa(p.unit, selectedMaterial.customUnitLabel)}
                        </span>
                        <span className="font-semibold text-[#3D2417] shrink-0">
                          <MoneyDisplay rials={p.totalAmountRials} />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFE6D8]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openAdjustmentModal(selectedMaterial, StockAdjustmentType.STOCKTAKE)}
                    className="rounded-xs border border-[#C89B3C] bg-[#FAF6F0] px-2.5 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
                  >
                    انبارگردانی سریع
                  </button>
                  <button
                    type="button"
                    onClick={() => openAdjustmentModal(selectedMaterial, StockAdjustmentType.WASTE)}
                    className="rounded-xs border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100"
                  >
                    ثبت ضایعات دستی
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMaterialId(null)}
                  className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3.5 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
                >
                  بازگشت
                </button>
              </div>
            </div>
          );
        })()}
      </Dialog>

      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'ویرایش ماده اولیه' : 'ثبت ماده اولیه جدید'}
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">نام ماده اولیه *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none focus:border-[#B86B2B]"
              />
              {errors.name && <p className="text-xs text-red-700">{errors.name}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">دسته‌بندی *</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="مثلاً آرد و غلات"
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none focus:border-[#B86B2B]"
              />
              {errors.category && <p className="text-xs text-red-700">{errors.category}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">واحد اصلی انبار</label>
              <select
                value={primaryUnit}
                onChange={(e) => handleUnitChange('primary', e.target.value as UnitType)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none"
              >
                {Object.values(UnitType).map((u) => (
                  <option key={u} value={u}>
                    {UNIT_LABELS_FA[u]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">واحد خرید</label>
              <select
                value={purchaseUnit}
                onChange={(e) => handleUnitChange('purchase', e.target.value as UnitType)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none"
              >
                {Object.values(UnitType).map((u) => (
                  <option key={u} value={u}>
                    {UNIT_LABELS_FA[u]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">واحد مصرف در دستور</label>
              <select
                value={consumptionUnit}
                onChange={(e) => handleUnitChange('consumption', e.target.value as UnitType)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none"
              >
                {Object.values(UnitType).map((u) => (
                  <option key={u} value={u}>
                    {UNIT_LABELS_FA[u]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {(primaryUnit === UnitType.CUSTOM ||
            purchaseUnit === UnitType.CUSTOM ||
            consumptionUnit === UnitType.CUSTOM) && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">عنوان واحد سفارشی</label>
              <input
                type="text"
                value={customUnitLabel}
                onChange={(e) => setCustomUnitLabel(e.target.value)}
                placeholder="مثلاً کارتن یا قوطی"
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">
                تعداد {getUnitLabelFa(primaryUnit, customUnitLabel)} در هر {getUnitLabelFa(purchaseUnit, customUnitLabel)}
              </label>
              <input
                type="text"
                dir="ltr"
                value={purchaseToPrimaryFactor}
                onChange={(e) => setPurchaseToPrimaryFactor(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
              />
              {errors.pFactor && <p className="text-xs text-red-700">{errors.pFactor}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">
                تعداد {getUnitLabelFa(consumptionUnit, customUnitLabel)} در هر {getUnitLabelFa(primaryUnit, customUnitLabel)}
              </label>
              <input
                type="text"
                dir="ltr"
                value={primaryToConsumptionFactor}
                onChange={(e) => setPrimaryToConsumptionFactor(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
              />
              {errors.cFactor && <p className="text-xs text-red-700">{errors.cFactor}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">
                حداقل موجودی ({getUnitLabelFa(primaryUnit, customUnitLabel)})
              </label>
              <input
                type="text"
                dir="ltr"
                value={minimumStock}
                onChange={(e) => setMinimumStock(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
              />
              {errors.minStock && <p className="text-xs text-red-700">{errors.minStock}</p>}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">
                موجودی فعلی ({getUnitLabelFa(primaryUnit, customUnitLabel)})
              </label>
              <input
                type="text"
                dir="ltr"
                value={currentStock}
                onChange={(e) => setCurrentStock(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">توضیحات</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#2A1810]">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            ماده اولیه فعال است
          </label>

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
              ذخیره ماده اولیه
            </button>
          </div>
        </form>
      </Dialog>

      {/* Quick Stocktake & Waste Adjustment Modal */}
      <Dialog
        open={adjModalOpen}
        onClose={() => setAdjModalOpen(false)}
        title="انبارگردانی سریع و ثبت ضایعات دستی"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleSaveAdjustment(e)} className="space-y-3 text-xs">
          <div className="space-y-1">
            <label className="font-medium text-[#5C4334] block">ماده اولیه</label>
            <select
              value={adjMaterialId}
              onChange={(e) => {
                const next = materials.find((m) => m.id === e.target.value);
                setAdjMaterialId(e.target.value);
                if (next) {
                  setAdjUnit(next.primaryUnit);
                  if (adjType === StockAdjustmentType.STOCKTAKE) {
                    setAdjQuantity(next.currentStock);
                  }
                }
              }}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs"
            >
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (موجودی: {formatNumberFa(m.currentStock, 2)} {getUnitLabelFa(m.primaryUnit, m.customUnitLabel)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {[
              { val: StockAdjustmentType.STOCKTAKE, label: 'شمارش واقعی' },
              { val: StockAdjustmentType.WASTE, label: 'ضایعات دستی' },
              { val: StockAdjustmentType.CORRECTION, label: 'اصلاح (+/-)' },
            ].map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => {
                  setAdjType(opt.val);
                  const mat = materials.find((m) => m.id === adjMaterialId);
                  if (opt.val === StockAdjustmentType.STOCKTAKE && mat) {
                    setAdjQuantity(mat.currentStock);
                  } else {
                    setAdjQuantity('0');
                  }
                }}
                className={`rounded-xs border py-2 font-medium ${
                  adjType === opt.val
                    ? 'border-[#3D2417] bg-[#3D2417] text-white'
                    : 'border-[#E5D9C8] bg-[#FAF6F0] text-[#3D2417]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="font-medium text-[#5C4334] block">
                {adjType === StockAdjustmentType.STOCKTAKE
                  ? 'مقدار شمارش‌شده فعلی'
                  : adjType === StockAdjustmentType.WASTE
                  ? 'مقدار ضایعات'
                  : 'مقدار تغییر (+/-)'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={adjQuantity}
                onChange={(e) => setAdjQuantity(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-[#5C4334] block">واحد</label>
              <select
                value={adjUnit}
                onChange={(e) => setAdjUnit(e.target.value as UnitType)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs"
              >
                {(() => {
                  const target = materials.find((m) => m.id === adjMaterialId);
                  const units = target
                    ? getCompatibleUnitsForMaterial(target)
                    : [UnitType.KG, UnitType.G];
                  return units.map((u) => (
                    <option key={u} value={u}>
                      {target ? getUnitLabelFa(u, target.customUnitLabel) : UNIT_LABELS_FA[u]}
                    </option>
                  ));
                })()}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-[#5C4334] block">علت / توضیح</label>
            <input
              type="text"
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              placeholder={
                adjType === StockAdjustmentType.WASTE
                  ? 'مثلاً: خرابی در نگهداری یا سوختگی'
                  : 'مثلاً: انبارگردانی هفتگی'
              }
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setAdjModalOpen(false)}
              className="rounded-xs border border-[#E5D9C8] px-3.5 py-2 text-xs text-[#5C4334]"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="rounded-xs bg-[#3D2417] px-4 py-2 text-xs font-medium text-[#FFFDF9]"
            >
              ثبت تغییر موجودی
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
