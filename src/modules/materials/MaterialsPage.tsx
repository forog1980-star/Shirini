import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { Material, MaterialPriceMethod, UnitType } from '../../types/domain.ts';
import {
  UNIT_LABELS_FA,
  d,
  getMaterialUnitPriceRials,
  getUnitLabelFa,
} from '../../lib/finance/index.ts';
import { formatNumberFa, sanitizeNumericInput } from '../../lib/numbers/persian.ts';
import { validatePositiveNumber, validateRequired } from '../../lib/validation/forms.ts';
import { Dialog, EmptyState } from '../../components/DataState.tsx';
import { MoneyDisplay } from '../../components/MoneyDisplay.tsx';

export const MaterialsPage: React.FC = () => {
  const { materials, purchases, settings, repo, refresh, notify } = useWorkshop();

  const [search, setSearch] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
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

  const handleDelete = async (id: string) => {
    try {
      await repo.deleteMaterial(id);
      await refresh();
      notify('ماده اولیه حذف شد.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در حذف ماده', 'error');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-[#7C6556] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جست‌وجوی نام یا دسته‌بندی ماده اولیه..."
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] pr-9 pl-3 py-1.5 text-sm outline-none focus:border-[#B86B2B]"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyLowStock((v) => !v)}
            className={`rounded-xs border px-3 py-2 text-xs font-medium transition-colors ${
              onlyLowStock
                ? 'border-amber-700 bg-amber-50 text-amber-900'
                : 'border-[#E5D9C8] bg-[#FFFDF9] text-[#5C4334]'
            }`}
          >
            فقط کمبود موجودی
          </button>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-1.5 rounded-xs bg-[#3D2417] px-3.5 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221] transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" />
          افزودن ماده اولیه
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="ماده اولیه‌ای ثبت نشده است"
          description="ابتدا مواد اولیه کارگاه (مانند آرد، کره، شکر، شکلات، مغزیجات و جعبه بسته‌بندی) را تعریف کنید."
          actionLabel="افزودن ماده اولیه"
          onAction={openCreate}
        />
      ) : (
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs sm:text-sm">
              <thead className="bg-[#F3ECE1] text-xs font-semibold text-[#5C4334]">
                <tr>
                  <th className="px-3 py-2.5">نام ماده و دسته</th>
                  <th className="px-3 py-2.5">واحدها (اصلی / خرید / مصرف)</th>
                  <th className="px-3 py-2.5">موجودی فعلی</th>
                  <th className="px-3 py-2.5">نرخ واحد مصرف ({settings.defaultMaterialPriceMethod === MaterialPriceMethod.WEIGHTED_AVERAGE ? 'میانگین موزون' : 'آخرین قیمت'})</th>
                  <th className="px-3 py-2.5">وضعیت</th>
                  <th className="px-3 py-2.5">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE6D8]">
                {filtered.map((m) => {
                  const unitPrice = getMaterialUnitPriceRials(
                    m,
                    purchases,
                    settings.defaultMaterialPriceMethod,
                    m.consumptionUnit
                  );
                  const isLow = d(m.currentStock).lte(d(m.minimumStock));
                  return (
                    <tr key={m.id} className="hover:bg-[#FAF6F0]/80 transition-colors">
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-[#2A1810]">{m.name}</div>
                        <div className="text-[11px] text-[#7C6556]">{m.category}</div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[#5C4334]">
                        {getUnitLabelFa(m.primaryUnit, m.customUnitLabel)} /{' '}
                        {getUnitLabelFa(m.purchaseUnit, m.customUnitLabel)} /{' '}
                        {getUnitLabelFa(m.consumptionUnit, m.customUnitLabel)}
                      </td>
                      <td className="px-3 py-2.5 tabular-nums">
                        <span className={isLow ? 'font-bold text-red-700' : 'text-[#2A1810]'}>
                          {formatNumberFa(m.currentStock, 2)} {getUnitLabelFa(m.primaryUnit, m.customUnitLabel)}
                        </span>
                        <div className="text-[11px] text-[#7C6556]">
                          حداقل: {formatNumberFa(m.minimumStock, 2)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        {unitPrice === null ? (
                          <span className="text-xs text-amber-800">بدون سابقه خرید</span>
                        ) : (
                          <div>
                            <MoneyDisplay rials={unitPrice.toFixed()} maxDecimals={2} />
                            <span className="text-[11px] text-[#7C6556] mr-1">
                              / {getUnitLabelFa(m.consumptionUnit, m.customUnitLabel)}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        {!m.active ? (
                          <span className="text-[#7C6556]">غیرفعال</span>
                        ) : isLow ? (
                          <span className="text-red-700 font-medium">کمبود موجودی</span>
                        ) : (
                          <span className="text-emerald-800 font-medium">فعال و کافی</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-3 text-xs">
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            className="font-medium text-[#3D2417] hover:underline"
                          >
                            ویرایش
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(m.id)}
                            className="text-red-700 hover:text-red-900"
                            title="حذف"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
    </div>
  );
};
