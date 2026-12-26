import React, { useMemo, useState } from 'react';
import { AlertCircle, BookOpen, Plus, Search, Trash2 } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { Product, Recipe, RecipeItem, UnitType } from '../../types/domain.ts';
import {
  calculateRecipeCost,
  getCompatibleUnitsForMaterial,
  getUnitLabelFa,
} from '../../lib/finance/index.ts';
import { formatJalaliDate } from '../../lib/dates/jalali.ts';
import { formatNumberFa, sanitizeNumericInput, toPersianDigits } from '../../lib/numbers/persian.ts';
import { validatePositiveNumber, validateRequired } from '../../lib/validation/forms.ts';
import { Dialog, EmptyState } from '../../components/DataState.tsx';
import { MoneyDisplay } from '../../components/MoneyDisplay.tsx';
import { MoneyInput } from '../../components/MoneyInput.tsx';

export const ProductsPage: React.FC = () => {
  const { products, recipes, materials, purchases, settings, repo, refresh, notify, setActiveModule } = useWorkshop();

  const [search, setSearch] = useState('');
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [recipeModalProduct, setRecipeModalProduct] = useState<Product | null>(null);

  // Product Form State
  const [name, setName] = useState('');
  const [category, setCategory] = useState('شیرینی سنتی و مجلسی');
  const [description, setDescription] = useState('');
  const [weightGrams, setWeightGrams] = useState('1000');
  const [yieldCount, setYieldCount] = useState('1');
  const [suggestedPriceRials, setSuggestedPriceRials] = useState('10000000');
  const [imageUrl, setImageUrl] = useState('');
  const [active, setActive] = useState(true);
  const [prodErrors, setProdErrors] = useState<Record<string, string | null>>({});

  // Recipe Editor State
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [scaleFactor, setScaleFactor] = useState('1');
  const [recipeTitle, setRecipeTitle] = useState('');
  const [recipeNotes, setRecipeNotes] = useState('');
  const [recipeYield, setRecipeYield] = useState('1');
  const [bakingLossPct, setBakingLossPct] = useState('5');
  const [recipeItems, setRecipeItems] = useState<RecipeItem[]>([]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    );
  }, [products, search]);

  const openCreateProduct = () => {
    setEditingProduct(null);
    setName('');
    setCategory('شیرینی سنتی و مجلسی');
    setDescription('');
    setWeightGrams('1000');
    setYieldCount('1');
    setSuggestedPriceRials('10000000');
    setImageUrl('');
    setActive(true);
    setProdErrors({});
    setProductModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setName(p.name);
    setCategory(p.category);
    setDescription(p.description);
    setWeightGrams(p.weightGrams);
    setYieldCount(String(p.yieldCount));
    setSuggestedPriceRials(p.suggestedPriceRials);
    setImageUrl(p.imageUrl);
    setActive(p.active);
    setProdErrors({});
    setProductModalOpen(true);
  };

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = {
      name: validateRequired(name, 'نام محصول'),
      weight: validatePositiveNumber(weightGrams, 'وزن محصول'),
      yieldCount: validatePositiveNumber(yieldCount, 'تعداد خروجی'),
    };
    setProdErrors(errs);
    if (Object.values(errs).some(Boolean)) return;

    await repo.saveProduct({
      id: editingProduct?.id,
      name,
      category,
      description,
      weightGrams: sanitizeNumericInput(weightGrams),
      yieldCount: Math.max(1, Number(sanitizeNumericInput(yieldCount))),
      suggestedPriceRials,
      imageUrl,
      active,
      defaultRecipeId: editingProduct?.defaultRecipeId,
    });
    await refresh();
    setProductModalOpen(false);
    notify(editingProduct ? 'محصول به‌روزرسانی شد.' : 'محصول جدید ثبت شد.');
  };

  const openRecipeManager = (product: Product) => {
    setRecipeModalProduct(product);
    setScaleFactor('1');
    const prodRecipes = recipes.filter((r) => r.productId === product.id).sort((a, b) => b.version - a.version);
    const activeRec = prodRecipes.find((r) => r.isActive) ?? prodRecipes[0];
    if (activeRec) {
      loadRecipeIntoEditor(activeRec);
    } else {
      setSelectedRecipeId(null);
      setRecipeTitle(`دستور ساخت ${product.name}`);
      setRecipeNotes('');
      setRecipeYield(String(product.yieldCount || 1));
      setBakingLossPct('5');
      setRecipeItems(
        materials.length > 0
          ? [
              {
                id: `ri_${Date.now()}`,
                materialId: materials[0].id,
                quantity: '250',
                unit: materials[0].consumptionUnit,
              },
            ]
          : []
      );
    }
  };

  const loadRecipeIntoEditor = (r: Recipe) => {
    setSelectedRecipeId(r.id);
    setRecipeTitle(r.title);
    setRecipeNotes(r.notes);
    setRecipeYield(String(r.yieldCount));
    setBakingLossPct(r.bakingWeightLossPercent);
    setRecipeItems(r.items.map((i) => ({ ...i })));
  };

  const addRecipeLine = () => {
    if (materials.length === 0) {
      notify('ابتدا مواد اولیه را در بخش مواد اولیه ثبت کنید.', 'error');
      return;
    }
    const mat = materials[0];
    setRecipeItems((prev) => [
      ...prev,
      {
        id: `ri_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        materialId: mat.id,
        quantity: '100',
        unit: mat.consumptionUnit,
      },
    ]);
  };

  const handleSaveNewRecipeVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipeModalProduct) return;
    if (recipeItems.length === 0) {
      notify('حداقل یک ماده اولیه برای دستور ساخت اضافه کنید.', 'error');
      return;
    }
    const created = await repo.saveRecipeVersion({
      productId: recipeModalProduct.id,
      title: recipeTitle,
      notes: recipeNotes,
      yieldCount: Math.max(1, Number(sanitizeNumericInput(recipeYield)) || 1),
      bakingWeightLossPercent: sanitizeNumericInput(bakingLossPct) || '0',
      items: recipeItems,
    });
    await refresh();
    loadRecipeIntoEditor(created);
    notify(`نسخه ${toPersianDigits(created.version)} دستور ساخت ثبت شد (سفارش‌های تأییدشده قبلی دست‌نخورده باقی ماندند).`);
  };

  const previewRecipeCalc = useMemo(() => {
    if (!recipeModalProduct) return null;
    const draftRecipe: Recipe = {
      id: 'preview',
      productId: recipeModalProduct.id,
      version: 1,
      title: recipeTitle,
      notes: recipeNotes,
      yieldCount: Math.max(1, Number(sanitizeNumericInput(recipeYield)) || 1),
      bakingWeightLossPercent: sanitizeNumericInput(bakingLossPct) || '0',
      items: recipeItems,
      isActive: true,
      createdAt: '',
    };
    return calculateRecipeCost(
      draftRecipe,
      materials,
      purchases,
      settings.defaultMaterialPriceMethod,
      sanitizeNumericInput(scaleFactor) || '1'
    );
  }, [
    recipeModalProduct,
    recipeTitle,
    recipeNotes,
    recipeYield,
    bakingLossPct,
    recipeItems,
    materials,
    purchases,
    settings.defaultMaterialPriceMethod,
    scaleFactor,
  ]);

  return (
    <div className="space-y-3">
      <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[#3D2417]">
            محصولات و دستور ساخت (ابزار داخلی کارگاه)
          </h2>
          <p className="text-[11px] text-[#7C6556]">
            این بخش مخصوص مدیریت داخلی فرمول ساخت، محاسبه مصرف مواد اولیه و پایه قیمت‌گذاری سفارش‌هاست.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveModule('costing')}
            className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1.5 text-[11px] font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
          >
            بهای تمام‌شده
          </button>
          <button
            type="button"
            onClick={() => setActiveModule('pricing')}
            className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1.5 text-[11px] font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
          >
            قیمت‌گذاری
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#7C6556] absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جست‌وجوی محصول یا دسته‌بندی..."
            className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] pr-9 pl-3 py-1.5 text-sm outline-none focus:border-[#B86B2B]"
          />
        </div>
        <button
          type="button"
          onClick={openCreateProduct}
          className="inline-flex items-center justify-center gap-1.5 rounded-xs bg-[#3D2417] px-3.5 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221] shrink-0"
        >
          <Plus className="w-4 h-4" />
          محصول جدید
        </button>
      </div>

      {filteredProducts.length === 0 ? (
        <EmptyState
          title="محصولی ثبت نشده است"
          description="محصولات قنادی کارگاه را به همراه دستور ساخت (Recipe) تعریف کنید تا هزینه مواد هر سفارش به‌صورت دقیق محاسبه شود."
          actionLabel="تعریف اولین محصول"
          onAction={openCreateProduct}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredProducts.map((product) => {
            const activeRecipe =
              recipes.find((r) => r.id === product.defaultRecipeId) ||
              recipes.find((r) => r.productId === product.id && r.isActive);
            const recipeCost = activeRecipe
              ? calculateRecipeCost(activeRecipe, materials, purchases, settings.defaultMaterialPriceMethod)
              : null;

            return (
              <div
                key={product.id}
                className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] overflow-hidden flex flex-col"
              >
                <div
                  onClick={() => openRecipeManager(product)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') openRecipeManager(product);
                  }}
                  className="aspect-[16/10] bg-[#EFE6D8] relative overflow-hidden cursor-pointer"
                  title="مشاهده دستور ساخت و جزئیات محصول"
                >
                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-[#7C6556] gap-1.5">
                      <BookOpen className="w-7 h-7 opacity-50" />
                      <span className="text-xs">{product.category}</span>
                    </div>
                  )}
                </div>

                <div className="p-3 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-[11px] text-[#7C6556]">
                      {product.category} · وزن {formatNumberFa(product.weightGrams, 0)} گرم ·{' '}
                      {product.active ? 'فعال' : 'غیرفعال'}
                    </div>
                    <h3
                      onClick={() => openRecipeManager(product)}
                      className="mt-0.5 text-sm font-bold text-[#3D2417] cursor-pointer hover:text-[#B86B2B] transition-colors"
                    >
                      {product.name}
                    </h3>
                    {product.description && (
                      <p className="mt-1 text-xs text-[#5C4334] line-clamp-2">{product.description}</p>
                    )}

                    <div className="mt-2.5 pt-2.5 border-t border-[#EFE6D8] space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[#7C6556]">قیمت پیشنهادی فروش:</span>
                        <MoneyDisplay rials={product.suggestedPriceRials} className="font-bold text-[#3D2417]" />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#7C6556]">
                          هزینه مواد {activeRecipe ? `(نسخه ${toPersianDigits(activeRecipe.version)})` : ''}:
                        </span>
                        {recipeCost ? (
                          <MoneyDisplay rials={recipeCost.costPerYieldUnitRials} className="font-semibold text-[#B86B2B]" />
                        ) : (
                          <span className="text-amber-800">دستور ساخت ندارد</span>
                        )}
                      </div>
                      {recipeCost?.hasMissingPrices && (
                        <div className="flex items-center gap-1.5 text-red-700 pt-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>مواد بدون قیمت: {recipeCost.missingMaterialNames.join('، ')}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => openRecipeManager(product)}
                      className="rounded-xs bg-[#3D2417] py-1.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
                    >
                      دستور ساخت و نسخه‌ها
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditProduct(product)}
                      className="rounded-xs border border-[#E5D9C8] py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#F3ECE1]"
                    >
                      ویرایش محصول
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Product Form Modal */}
      <Dialog
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={editingProduct ? 'ویرایش محصول' : 'ثبت محصول جدید'}
      >
        <form onSubmit={(e) => void handleSaveProduct(e)} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">نام محصول *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
              />
              {prodErrors.name && <p className="text-xs text-red-700">{prodErrors.name}</p>}
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">دسته‌بندی</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">وزن (گرم) *</label>
              <input
                type="text"
                dir="ltr"
                value={weightGrams}
                onChange={(e) => setWeightGrams(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
              />
              {prodErrors.weight && <p className="text-xs text-red-700">{prodErrors.weight}</p>}
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">تعداد خروجی پایه *</label>
              <input
                type="text"
                dir="ltr"
                value={yieldCount}
                onChange={(e) => setYieldCount(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
              />
              {prodErrors.yieldCount && <p className="text-xs text-red-700">{prodErrors.yieldCount}</p>}
            </div>
            <MoneyInput
              label="قیمت پیشنهادی فروش"
              valueRials={suggestedPriceRials}
              onChangeRials={setSuggestedPriceRials}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">تصویر محصول (آپلود از دستگاه)</label>
            <input
              type="file"
              accept="image/*"
              onChange={handleImageFile}
              className="block w-full text-xs text-[#5C4334]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">توضیحات</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#2A1810]">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            محصول در فهرست فروش فعال است
          </label>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setProductModalOpen(false)}
              className="rounded-xs border border-[#E5D9C8] px-3.5 py-2 text-xs text-[#5C4334]"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="rounded-xs bg-[#3D2417] px-4 py-2 text-xs font-medium text-[#FFFDF9]"
            >
              ذخیره محصول
            </button>
          </div>
        </form>
      </Dialog>

      {/* Recipe & Version History Modal */}
      <Dialog
        open={Boolean(recipeModalProduct)}
        onClose={() => setRecipeModalProduct(null)}
        title={`دستور ساخت و نسخه‌ها: ${recipeModalProduct?.name ?? ''}`}
        maxWidthClass="max-w-4xl"
      >
        {recipeModalProduct && (() => {
          const prodRecipes = recipes
            .filter((r) => r.productId === recipeModalProduct.id)
            .sort((a, b) => b.version - a.version);

          return (
            <div className="space-y-3">
              {/* Version History Bar */}
              {prodRecipes.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-[#5C4334] mb-1.5">تاریخچه نسخه‌های دستور ساخت</div>
                  <div className="flex flex-wrap gap-1.5">
                    {prodRecipes.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => loadRecipeIntoEditor(r)}
                        className={`rounded-xs border px-2.5 py-1.5 text-xs transition-colors ${
                          selectedRecipeId === r.id
                            ? 'border-[#3D2417] bg-[#3D2417] text-[#FFFDF9]'
                            : 'border-[#E5D9C8] bg-[#FAF6F0] text-[#2A1810]'
                        }`}
                      >
                        نسخه {toPersianDigits(r.version)} ({formatJalaliDate(r.createdAt.slice(0, 10))})
                        {r.isActive ? ' · فعال' : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={(e) => void handleSaveNewRecipeVersion(e)} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-xs font-medium text-[#5C4334]">عنوان نسخه</label>
                    <input
                      type="text"
                      value={recipeTitle}
                      onChange={(e) => setRecipeTitle(e.target.value)}
                      className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#5C4334]">تعداد خروجی این دستور</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={recipeYield}
                      onChange={(e) => setRecipeYield(e.target.value)}
                      className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#5C4334]">افت وزن پخت (٪)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={bakingLossPct}
                      onChange={(e) => setBakingLossPct(e.target.value)}
                      className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left tabular-nums"
                    />
                  </div>
                </div>

                {/* Scaling Control */}
                <div className="rounded-sm border border-[#E5D9C8] bg-[#FAF6F0] p-3 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="text-xs font-medium text-[#3D2417]">
                    مقیاس‌گذاری دستور ساخت (ضریب آزمایشی تولید):
                  </div>
                  <div className="flex items-center gap-1.5">
                    {['0.5', '1', '2', '3', '5'].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setScaleFactor(s)}
                        className={`rounded-xs px-2.5 py-1 text-xs tabular-nums ${
                          scaleFactor === s ? 'bg-[#3D2417] text-[#FFFDF9]' : 'bg-[#FFFDF9] border border-[#E5D9C8]'
                        }`}
                      >
                        ×{toPersianDigits(s)}
                      </button>
                    ))}
                    <input
                      type="text"
                      dir="ltr"
                      value={scaleFactor}
                      onChange={(e) => setScaleFactor(e.target.value)}
                      className="w-16 rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-2 py-1 text-xs text-center tabular-nums"
                    />
                  </div>
                </div>

                {/* Ingredients Table */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#3D2417]">اقلام مواد اولیه دستور</span>
                    <button
                      type="button"
                      onClick={addRecipeLine}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#B86B2B] hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      افزودن ماده اولیه
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {recipeItems.map((item, idx) => {
                      const mat = materials.find((m) => m.id === item.materialId);
                      const compatUnits = mat ? getCompatibleUnitsForMaterial(mat) : [UnitType.G];
                      const previewLine = previewRecipeCalc?.lines[idx];
                      return (
                        <div
                          key={item.id}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] p-2"
                        >
                          <select
                            value={item.materialId}
                            onChange={(e) => {
                              const nextMat = materials.find((m) => m.id === e.target.value);
                              setRecipeItems((prev) =>
                                prev.map((it) =>
                                  it.id === item.id
                                    ? {
                                        ...it,
                                        materialId: e.target.value,
                                        unit: nextMat?.consumptionUnit ?? it.unit,
                                      }
                                    : it
                                )
                              );
                            }}
                            className="sm:col-span-4 rounded-xs border border-[#E5D9C8] px-2.5 py-1.5 text-xs"
                          >
                            {materials.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </select>

                          <input
                            type="text"
                            dir="ltr"
                            value={item.quantity}
                            onChange={(e) =>
                              setRecipeItems((prev) =>
                                prev.map((it) => (it.id === item.id ? { ...it, quantity: e.target.value } : it))
                              )
                            }
                            className="sm:col-span-2 rounded-xs border border-[#E5D9C8] px-2.5 py-1.5 text-xs text-left tabular-nums"
                          />

                          <select
                            value={item.unit}
                            onChange={(e) =>
                              setRecipeItems((prev) =>
                                prev.map((it) =>
                                  it.id === item.id ? { ...it, unit: e.target.value as UnitType } : it
                                )
                              )
                            }
                            className="sm:col-span-2 rounded-xs border border-[#E5D9C8] px-2 py-1.5 text-xs"
                          >
                            {compatUnits.map((u) => (
                              <option key={u} value={u}>
                                {getUnitLabelFa(u, mat?.customUnitLabel)}
                              </option>
                            ))}
                          </select>

                          <div className="sm:col-span-3 text-xs tabular-nums text-[#5C4334] px-1">
                            {previewLine ? (
                              previewLine.priceMissing ? (
                                <span className="text-red-700 font-medium">بدون قیمت خرید</span>
                              ) : (
                                <>
                                  مقدار مقیاس: {formatNumberFa(previewLine.scaledQuantity, 1)} ·{' '}
                                  <MoneyDisplay rials={previewLine.lineCostRials} className="font-semibold text-[#3D2417]" />
                                </>
                              )
                            ) : null}
                          </div>

                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                setRecipeItems((prev) => prev.filter((it) => it.id !== item.id))
                              }
                              className="p-1.5 text-red-700 hover:bg-red-50 rounded-xs"
                              aria-label="حذف سطر"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {previewRecipeCalc && (
                  <div className="rounded-sm border border-[#C89B3C]/50 bg-[#FAF6F0] p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs sm:text-sm">
                    <div>
                      <span className="text-[#5C4334]">هزینه کل مواد (با ضریب ×{toPersianDigits(scaleFactor)}): </span>
                      <MoneyDisplay rials={previewRecipeCalc.totalMaterialCostRials} className="font-bold text-[#3D2417]" />
                    </div>
                    <div>
                      <span className="text-[#5C4334]">سهم مواد هر عدد خروجی: </span>
                      <MoneyDisplay rials={previewRecipeCalc.costPerYieldUnitRials} className="font-bold text-[#B86B2B]" />
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setRecipeModalProduct(null)}
                    className="rounded-xs border border-[#E5D9C8] px-3.5 py-2 text-xs text-[#5C4334] hover:bg-[#F3ECE1]"
                  >
                    بازگشت
                  </button>
                  <button
                    type="submit"
                    className="rounded-xs bg-[#3D2417] px-4 py-2 text-xs font-medium text-[#FFFDF9]"
                  >
                    ذخیره به عنوان نسخه جدید
                  </button>
                </div>
              </form>
            </div>
          );
        })()}
      </Dialog>
    </div>
  );
};
