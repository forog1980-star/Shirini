import React, { useMemo, useState } from 'react';
import { Minus, Plus, Zap } from 'lucide-react';
import { useWorkshop } from '../app/WorkshopContext.tsx';
import { Payment } from '../types/domain.ts';
import { d } from '../lib/finance/index.ts';
import { formatNumberFa } from '../lib/numbers/persian.ts';
import { Dialog } from './DataState.tsx';
import { MoneyDisplay } from './MoneyDisplay.tsx';
import { MoneyInput } from './MoneyInput.tsx';

interface QuickSaleModalProps {
  open: boolean;
  onClose: () => void;
}

export const QuickSaleModal: React.FC<QuickSaleModalProps> = ({ open, onClose }) => {
  const { products, repo, refresh, notify } = useWorkshop();
  const [cart, setCart] = useState<Record<string, number>>({});
  const [paymentMethod, setPaymentMethod] = useState<Payment['method']>('CARD');
  const [discountRials, setDiscountRials] = useState('0');
  const [customerName, setCustomerName] = useState('');
  const [saving, setSaving] = useState(false);

  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const grossRials = useMemo(() => {
    let sum = d(0);
    for (const p of activeProducts) {
      const qty = cart[p.id] ?? 0;
      if (qty > 0) {
        sum = sum.plus(d(p.suggestedPriceRials).mul(qty));
      }
    }
    return sum;
  }, [activeProducts, cart]);

  const netRials = useMemo(
    () => grossRials.minus(d(discountRials || '0')).toFixed(),
    [grossRials, discountRials]
  );

  const selectedCount = useMemo(
    () => Object.values(cart).reduce((acc, q) => acc + q, 0),
    [cart]
  );

  const adjustQty = (productId: string, delta: number) => {
    setCart((prev) => {
      const next = Math.max(0, (prev[productId] ?? 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: next };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = Object.entries(cart)
      .filter(([, q]) => q > 0)
      .map(([productId, quantity]) => ({ productId, quantity }));
    if (items.length === 0) {
      notify('حداقل یک محصول را به سبد فروش اضافه کنید.', 'error');
      return;
    }
    setSaving(true);
    try {
      const { order } = await repo.registerQuickSale({
        items,
        paymentMethod,
        discountRials: discountRials || '0',
        customerName: customerName.trim() || 'مشتری حضوری',
      });
      await refresh();
      notify(
        `فروش سریع ${order.orderNumber} ثبت، تسویه و موجودی مواد اولیه از انبار کسر شد.`
      );
      setCart({});
      setDiscountRials('0');
      setCustomerName('');
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ثبت فروش سریع', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="فروش سریع حضوری (تسویه و کسر موجودی آنی)"
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
        {activeProducts.length === 0 ? (
          <p className="text-[#7C6556] py-4 text-center">
            هنوز محصول فعالی تعریف نشده است. ابتدا از بخش «محصولات و دستور ساخت» یک محصول اضافه کنید.
          </p>
        ) : (
          <div className="max-h-60 overflow-y-auto space-y-1.5 pr-0.5">
            {activeProducts.map((p) => {
              const qty = cart[p.id] ?? 0;
              return (
                <div
                  key={p.id}
                  className={`rounded-xs border px-3 py-2 flex items-center justify-between gap-2 ${
                    qty > 0
                      ? 'border-[#3D2417] bg-[#FAF6F0]'
                      : 'border-[#E5D9C8] bg-[#FFFDF9]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#2A1810] truncate">{p.name}</div>
                    <div className="text-[11px] text-[#7C6556]">
                      <MoneyDisplay rials={p.suggestedPriceRials} />
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => adjustQty(p.id, -1)}
                      disabled={qty === 0}
                      className="w-8 h-8 rounded-xs border border-[#E5D9C8] bg-white flex items-center justify-center text-[#3D2417] disabled:opacity-35"
                      aria-label="کاهش تعداد"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center font-bold tabular-nums text-[#3D2417]">
                      {formatNumberFa(qty, 0)}
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustQty(p.id, 1)}
                      className="w-8 h-8 rounded-xs bg-[#3D2417] flex items-center justify-center text-white"
                      aria-label="افزایش تعداد"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#EFE6D8]">
          <div className="space-y-1">
            <label className="font-medium text-[#5C4334] block">روش پرداخت</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as Payment['method'])}
              className="w-full rounded-xs border border-[#E5D9C8] bg-white px-2.5 py-2 text-xs"
            >
              <option value="CARD">کارتخوان / کارت‌به‌کارت</option>
              <option value="CASH">نقدی</option>
              <option value="TRANSFER">انتقال بانکی</option>
              <option value="OTHER">سایر</option>
            </select>
          </div>
          <MoneyInput
            label="تخفیف (اختیاری)"
            valueRials={discountRials}
            onChangeRials={setDiscountRials}
          />
        </div>

        <input
          type="text"
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          placeholder="نام مشتری (اختیاری — پیش‌فرض: مشتری حضوری)"
          className="w-full rounded-xs border border-[#E5D9C8] bg-white px-3 py-2 text-xs"
        />

        <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[#5C4334]">
            جمع قابل دریافت ({formatNumberFa(selectedCount, 0)} قلم):
          </span>
          <span className="text-sm font-bold text-[#3D2417]">
            <MoneyDisplay rials={netRials} />
          </span>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3.5 py-2 font-medium text-[#3D2417]"
          >
            انصراف
          </button>
          <button
            type="submit"
            disabled={saving || selectedCount === 0}
            className="inline-flex items-center gap-1.5 rounded-xs bg-[#3D2417] px-4 py-2 font-medium text-[#FFFDF9] hover:bg-[#523221] disabled:opacity-50"
          >
            <Zap className="w-3.5 h-3.5" />
            {saving ? 'در حال ثبت...' : 'ثبت فروش و تسویه آنی'}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
