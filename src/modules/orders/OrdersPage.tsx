import React, { useMemo, useState } from 'react';
import { Ban, CheckCircle2, ClipboardList, CreditCard, Plus, Printer, Search, Trash2, Zap } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import {
  Order,
  OrderItem,
  OrderStatus,
  PaymentType,
} from '../../types/domain.ts';
import {
  calculateOrderThreeProfits,
  d,
  summarizeOrderPayments,
} from '../../lib/finance/index.ts';
import { formatJalaliDate, formatJalaliDateTime, todayIsoDate } from '../../lib/dates/jalali.ts';
import { formatNumberFa, sanitizeNumericInput, toPersianDigits } from '../../lib/numbers/persian.ts';
import { Dialog, EmptyState } from '../../components/DataState.tsx';
import { JalaliDatePicker } from '../../components/JalaliDatePicker.tsx';
import { MoneyDisplay } from '../../components/MoneyDisplay.tsx';
import { MoneyInput } from '../../components/MoneyInput.tsx';

const QuickSaleModal = React.lazy(() =>
  import('../../components/QuickSaleModal.tsx').then((m) => ({ default: m.QuickSaleModal }))
);
const DailyPrepSheetModal = React.lazy(() =>
  import('../../components/DailyPrepSheetModal.tsx').then((m) => ({
    default: m.DailyPrepSheetModal,
  }))
);

export const ORDER_STATUS_LABELS_FA: Record<OrderStatus, string> = {
  [OrderStatus.DRAFT]: 'پیش‌نویس',
  [OrderStatus.REGISTERED]: 'ثبت‌شده',
  [OrderStatus.CONFIRMED]: 'تأییدشده',
  [OrderStatus.PENDING_PRODUCTION]: 'در انتظار تولید',
  [OrderStatus.IN_PRODUCTION]: 'در حال تولید',
  [OrderStatus.READY_FOR_DELIVERY]: 'آماده تحویل',
  [OrderStatus.DELIVERED]: 'تحویل‌شده',
  [OrderStatus.CANCELLED]: 'لغوشده',
};

export const OrdersPage: React.FC = () => {
  const {
    orders,
    customers,
    products,
    recipes,
    payments,
    settings,
    repo,
    refresh,
    notify,
  } = useWorkshop();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');

  // Create / Edit Draft Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [orderDate, setOrderDate] = useState(todayIsoDate());
  const [deliveryDate, setDeliveryDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<OrderItem[]>([]);
  const [discountRials, setDiscountRials] = useState('0');
  const [deliveryFeeRials, setDeliveryFeeRials] = useState('0');
  const [commissionRials, setCommissionRials] = useState('0');
  const [initialDepositRials, setInitialDepositRials] = useState('0');
  const [showExtraOrderFields, setShowExtraOrderFields] = useState(false);
  const [quickSaleOpen, setQuickSaleOpen] = useState(false);
  const [prepSheetOpen, setPrepSheetOpen] = useState(false);

  // Detail / Invoice / Cancel / Payment Modals
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [printInvoiceState, setPrintInvoiceState] = useState<{
    order: Order;
    docType: 'PROFORMA' | 'INVOICE';
  } | null>(null);
  const [cancelTargetOrder, setCancelTargetOrder] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelDate, setCancelDate] = useState(todayIsoDate());

  const [quickPayOrder, setQuickPayOrder] = useState<Order | null>(null);
  const [quickPayAmount, setQuickPayAmount] = useState('0');
  const [quickPayType, setQuickPayType] = useState<PaymentType>(PaymentType.PAYMENT);
  const [quickPayRef, setQuickPayRef] = useState('');
  const [actualCostInput, setActualCostInput] = useState('');

  const triggerPrint = (order: Order, docType: 'PROFORMA' | 'INVOICE') => {
    setPrintInvoiceState({ order, docType });
    setTimeout(() => window.print(), 160);
  };

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId]
  );

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (!q) return true;
      const cust = customers.find((c) => c.id === o.customerId);
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (cust?.name.toLowerCase().includes(q) ?? false) ||
        o.items.some((i) => i.productName.toLowerCase().includes(q))
      );
    });
  }, [orders, customers, search, statusFilter]);

  const openCreateOrder = () => {
    if (customers.length === 0 || products.length === 0) {
      notify('برای ثبت سفارش، ابتدا حداقل یک مشتری و یک محصول تعریف کنید.', 'error');
      return;
    }
    setEditingOrder(null);
    setCustomerId(customers[0].id);
    setOrderDate(todayIsoDate());
    setDeliveryDate(todayIsoDate());
    setNotes('');
    const firstProd = products[0];
    const rec = recipes.find((r) => r.id === firstProd.defaultRecipeId || (r.productId === firstProd.id && r.isActive));
    setItems([
      {
        id: `oi_${Date.now()}`,
        productId: firstProd.id,
        productName: firstProd.name,
        recipeId: rec?.id,
        recipeVersion: rec?.version,
        quantity: 1,
        unitSellingPriceRials: firstProd.suggestedPriceRials,
        lineTotalRials: firstProd.suggestedPriceRials,
      },
    ]);
    setDiscountRials('0');
    setDeliveryFeeRials('0');
    setCommissionRials('0');
    setInitialDepositRials('0');
    setFormOpen(true);
  };

  const openEditDraft = (order: Order) => {
    setEditingOrder(order);
    setCustomerId(order.customerId);
    setOrderDate(order.orderDate);
    setDeliveryDate(order.deliveryDate);
    setNotes(order.notes);
    setItems(order.items.map((i) => ({ ...i })));
    setDiscountRials(order.discountRials);
    setDeliveryFeeRials(order.deliveryFeeRials);
    setCommissionRials(order.commissionRials);
    setInitialDepositRials('0');
    setFormOpen(true);
  };

  const addOrderLine = () => {
    if (products.length === 0) return;
    const p = products[0];
    const rec = recipes.find((r) => r.id === p.defaultRecipeId || (r.productId === p.id && r.isActive));
    setItems((prev) => [
      ...prev,
      {
        id: `oi_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        productId: p.id,
        productName: p.name,
        recipeId: rec?.id,
        recipeVersion: rec?.version,
        quantity: 1,
        unitSellingPriceRials: p.suggestedPriceRials,
        lineTotalRials: p.suggestedPriceRials,
      },
    ]);
  };

  const computedFormTotal = useMemo(() => {
    const gross = items.reduce((acc, it) => acc.plus(d(it.lineTotalRials)), d(0));
    return gross.minus(d(discountRials)).plus(d(deliveryFeeRials)).toFixed();
  }, [items, discountRials, deliveryFeeRials]);

  const handleSaveOrder = async (asDraft: boolean) => {
    if (!customerId) {
      notify('انتخاب مشتری الزامی است.', 'error');
      return;
    }
    if (items.length === 0) {
      notify('حداقل یک محصول به سفارش اضافه کنید.', 'error');
      return;
    }
    try {
      const saved = await repo.saveOrder({
        id: editingOrder?.id,
        customerId,
        orderDate,
        deliveryDate,
        notes,
        items,
        discountRials,
        deliveryFeeRials,
        commissionRials,
        status: asDraft ? OrderStatus.DRAFT : OrderStatus.REGISTERED,
      });

      if (!editingOrder && d(initialDepositRials).gt(0)) {
        await repo.registerPayment({
          orderId: saved.id,
          paymentDate: orderDate,
          amountRials: initialDepositRials,
          type: PaymentType.DEPOSIT,
          method: 'TRANSFER',
          referenceCode: '',
          notes: 'بیعانه هنگام ثبت سفارش',
        });
      }

      await refresh();
      setFormOpen(false);
      notify(asDraft ? 'پیش‌نویس سفارش ذخیره شد.' : `سفارش ${toPersianDigits(saved.orderNumber)} ثبت شد.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ثبت سفارش', 'error');
    }
  };

  const handleConfirmOrder = async (orderId: string) => {
    try {
      await repo.confirmOrderWithSnapshot(orderId);
      await refresh();
      notify('سفارش تأیید شد و Snapshot مالی تغییرناپذیر ذخیره گردید.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در تأیید سفارش', 'error');
    }
  };

  const handleStatusChange = async (orderId: string, nextStatus: OrderStatus) => {
    try {
      const updated = await repo.updateOrderStatus(orderId, nextStatus);
      await refresh();
      if (nextStatus === OrderStatus.DELIVERED && updated.inventoryDeductions?.length) {
        notify(
          `سفارش تحویل شد و ${formatNumberFa(updated.inventoryDeductions.length, 0)} قلم ماده اولیه به‌صورت خودکار از انبار کسر گردید.`
        );
      } else {
        notify(`وضعیت سفارش به «${ORDER_STATUS_LABELS_FA[nextStatus]}» تغییر یافت.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در تغییر وضعیت', 'error');
    }
  };

  const handleCancelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTargetOrder) return;
    try {
      await repo.cancelOrder(cancelTargetOrder.id, cancelReason, cancelDate);
      await refresh();
      setCancelTargetOrder(null);
      setCancelReason('');
      notify('سفارش با ثبت علت و تاریخ لغو شد.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در لغو سفارش', 'error');
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    try {
      await repo.deleteOrder(orderId);
      await refresh();
      setSelectedOrderId(null);
      notify('سفارش حذف شد.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در حذف سفارش', 'error');
    }
  };

  const handleQuickPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPayOrder) return;
    try {
      await repo.registerPayment({
        orderId: quickPayOrder.id,
        paymentDate: todayIsoDate(),
        amountRials: quickPayAmount,
        type: quickPayType,
        method: 'CARD',
        referenceCode: quickPayRef,
        notes: 'ثبت از بخش سفارش‌ها',
      });
      await refresh();
      setQuickPayOrder(null);
      setQuickPayRef('');
      notify('تراکنش مالی سفارش ثبت شد.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ثبت پرداخت', 'error');
    }
  };

  const handleSaveActualCost = async (order: Order) => {
    if (!actualCostInput) return;
    await repo.saveOrder({
      ...order,
      actualProductionCostRials: actualCostInput,
    });
    await refresh();
    notify('هزینه واقعی تولید ذخیره و سود نهایی به‌روزرسانی شد.');
  };

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 no-print">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-[#7C6556] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جست‌وجو شماره سفارش، مشتری یا محصول..."
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] pr-9 pl-3 py-1.5 text-sm outline-none focus:border-[#B86B2B]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | OrderStatus)}
            className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs"
          >
            <option value="ALL">همه وضعیت‌ها</option>
            {Object.values(OrderStatus).map((st) => (
              <option key={st} value={st}>
                {ORDER_STATUS_LABELS_FA[st]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPrepSheetOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
          >
            <ClipboardList className="w-3.5 h-3.5 text-[#B86B2B]" />
            لیست پخت روزانه
          </button>
          <button
            type="button"
            onClick={() => setQuickSaleOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xs border border-[#C89B3C] bg-[#FAF6F0] px-3 py-2 text-xs font-semibold text-[#3D2417] hover:bg-[#EFE6D8]"
          >
            <Zap className="w-3.5 h-3.5 text-[#B86B2B]" />
            فروش سریع
          </button>
          <button
            type="button"
            onClick={openCreateOrder}
            className="inline-flex items-center justify-center gap-1.5 rounded-xs bg-[#3D2417] px-3.5 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
          >
            <Plus className="w-4 h-4" />
            ثبت سفارش جدید
          </button>
        </div>
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <EmptyState
          title="سفارشی یافت نشد"
          description="اولین سفارش کارگاه را با چند محصول، تاریخ تحویل شمسی و بیعانه ثبت کنید."
          actionLabel="ثبت سفارش جدید"
          onAction={openCreateOrder}
        />
      ) : (
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] overflow-hidden no-print">
          <table className="w-full table-fixed text-right text-xs sm:text-sm">
            <thead className="bg-[#F3ECE1] text-[11px] sm:text-xs font-semibold text-[#5C4334]">
              <tr>
                <th className="w-20 sm:w-28 px-2.5 sm:px-3 py-2.5">شماره</th>
                <th className="w-28 sm:w-44 px-2.5 sm:px-3 py-2.5">مشتری</th>
                <th className="px-2.5 sm:px-3 py-2.5">اقلام سفارش</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE6D8]">
              {filteredOrders.map((o) => {
                const cust = customers.find((c) => c.id === o.customerId);
                const openOrderDetail = () => {
                  setSelectedOrderId(o.id);
                  setActualCostInput(o.actualProductionCostRials ?? '');
                };
                return (
                  <tr
                    key={o.id}
                    onClick={openOrderDetail}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openOrderDetail();
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    title="برای مشاهده جزئیات کامل، مبالغ و عملیات سفارش کلیک کنید"
                    className="press-tile cursor-pointer hover:bg-[#FAF6F0] active:bg-[#F3ECE1] transition-colors"
                  >
                    <td className="px-2.5 sm:px-3 py-2.5 tabular-nums font-bold text-[#3D2417] align-top">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            o.status === OrderStatus.CANCELLED
                              ? 'bg-red-600'
                              : o.status === OrderStatus.DELIVERED
                              ? 'bg-emerald-600'
                              : 'bg-[#B86B2B]'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{toPersianDigits(o.orderNumber)}</span>
                      </div>
                    </td>
                    <td className="px-2.5 sm:px-3 py-2.5 font-medium text-[#2A1810] align-top">
                      <div className="truncate">{cust?.name ?? 'مشتری'}</div>
                    </td>
                    <td className="px-2.5 sm:px-3 py-2.5 text-[11px] sm:text-xs text-[#5C4334] align-top">
                      <div className="line-clamp-2 leading-relaxed">
                        {o.items.map((i) => `${i.productName} (×${formatNumberFa(i.quantity, 0)})`).join('، ')}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="px-3 py-1.5 border-t border-[#EFE6D8] bg-[#FAF6F0]/60 text-[11px] text-[#7C6556]">
            برای مشاهده تاریخ تحویل، وضعیت، مبلغ کل، بیعانه، مانده حساب و عملیات، روی ردیف سفارش کلیک کنید.
          </div>
        </div>
      )}

      {/* Order Form Modal */}
      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingOrder ? `ویرایش سفارش ${toPersianDigits(editingOrder.orderNumber)}` : 'ثبت سفارش جدید'}
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">مشتری *</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <JalaliDatePicker label="تاریخ ثبت" valueIso={orderDate} onChangeIso={setOrderDate} required />
            <JalaliDatePicker label="تاریخ تحویل" valueIso={deliveryDate} onChangeIso={setDeliveryDate} required />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#3D2417]">اقلام سفارش</span>
              <button
                type="button"
                onClick={addOrderLine}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#B86B2B] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                افزودن محصول
              </button>
            </div>

            {items.map((item) => (
              <div
                key={item.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] p-2.5"
              >
                <div className="sm:col-span-5 space-y-1">
                  <label className="text-[11px] text-[#5C4334]">محصول</label>
                  <select
                    value={item.productId}
                    onChange={(e) => {
                      const p = products.find((pr) => pr.id === e.target.value);
                      if (!p) return;
                      const rec = recipes.find(
                        (r) => r.id === p.defaultRecipeId || (r.productId === p.id && r.isActive)
                      );
                      setItems((prev) =>
                        prev.map((it) =>
                          it.id === item.id
                            ? {
                                ...it,
                                productId: p.id,
                                productName: p.name,
                                recipeId: rec?.id,
                                recipeVersion: rec?.version,
                                unitSellingPriceRials: p.suggestedPriceRials,
                                lineTotalRials: d(p.suggestedPriceRials).mul(it.quantity).toFixed(),
                              }
                            : it
                        )
                      );
                    }}
                    className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-2.5 py-2 text-xs"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] text-[#5C4334]">تعداد</label>
                  <input
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) => {
                      const q = Math.max(1, Number(e.target.value) || 1);
                      setItems((prev) =>
                        prev.map((it) =>
                          it.id === item.id
                            ? {
                                ...it,
                                quantity: q,
                                lineTotalRials: d(it.unitSellingPriceRials).mul(q).toFixed(),
                              }
                            : it
                        )
                      );
                    }}
                    className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-2.5 py-2 text-xs text-center tabular-nums"
                  />
                </div>

                <div className="sm:col-span-4">
                  <MoneyInput
                    label="قیمت فروش واحد"
                    valueRials={item.unitSellingPriceRials}
                    onChangeRials={(val) =>
                      setItems((prev) =>
                        prev.map((it) =>
                          it.id === item.id
                            ? {
                                ...it,
                                unitSellingPriceRials: val,
                                lineTotalRials: d(val).mul(it.quantity).toFixed(),
                              }
                            : it
                        )
                      )
                    }
                  />
                </div>

                <div className="sm:col-span-1 flex justify-end pb-1">
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((it) => it.id !== item.id))}
                    className="p-2 text-red-700 hover:bg-red-50 rounded-xs"
                    aria-label="حذف قلم"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {!editingOrder && (
            <MoneyInput
              label="بیعانه دریافتی هنگام ثبت (اختیاری)"
              valueRials={initialDepositRials}
              onChangeRials={setInitialDepositRials}
            />
          )}

          <button
            type="button"
            onClick={() => setShowExtraOrderFields((v) => !v)}
            className="w-full rounded-xs border border-dashed border-[#C89B3C] bg-[#FAF6F0] px-3 py-2 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
          >
            {showExtraOrderFields
              ? 'بستن جزئیات تکمیلی'
              : 'جزئیات تکمیلی (تخفیف، هزینه ارسال، کمیسیون، توضیحات)'}
          </button>

          {showExtraOrderFields && (
            <div className="space-y-3 rounded-xs border border-[#EFE6D8] bg-[#FAF6F0]/60 p-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <MoneyInput label="تخفیف" valueRials={discountRials} onChangeRials={setDiscountRials} />
                <MoneyInput label="هزینه ارسال" valueRials={deliveryFeeRials} onChangeRials={setDeliveryFeeRials} />
                <MoneyInput label="کمیسیون فروش" valueRials={commissionRials} onChangeRials={setCommissionRials} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#5C4334]">توضیحات سفارش</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <div className="rounded-sm bg-[#FAF6F0] border border-[#E5D9C8] p-3 flex items-center justify-between text-sm">
            <span className="font-medium text-[#5C4334]">مبلغ نهایی قابل پرداخت سفارش:</span>
            <MoneyDisplay rials={computedFormTotal} className="text-base font-bold text-[#3D2417]" />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xs border border-[#E5D9C8] px-3.5 py-2 text-xs text-[#5C4334]"
            >
              انصراف
            </button>
            <button
              type="button"
              onClick={() => void handleSaveOrder(true)}
              className="rounded-xs border border-[#B86B2B] px-3.5 py-2 text-xs font-medium text-[#B86B2B] hover:bg-[#FAF6F0]"
            >
              ذخیره پیش‌نویس
            </button>
            <button
              type="button"
              onClick={() => void handleSaveOrder(false)}
              className="rounded-xs bg-[#3D2417] px-4 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
            >
              ثبت سفارش
            </button>
          </div>
        </div>
      </Dialog>

      {/* Order Detail Modal */}
      <Dialog
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrderId(null)}
        title={`جزئیات سفارش ${selectedOrder ? toPersianDigits(selectedOrder.orderNumber) : ''}`}
        maxWidthClass="max-w-4xl"
      >
        {selectedOrder && (() => {
          const cust = customers.find((c) => c.id === selectedOrder.customerId);
          const ordPayments = payments.filter((p) => p.orderId === selectedOrder.id);
          const paySummary = summarizeOrderPayments(selectedOrder.totalAmountRials, ordPayments);
          const profits = calculateOrderThreeProfits(selectedOrder, paySummary.netCollectedRials);

          return (
            <div className="space-y-3">
              {/* Header Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-[#EFE6D8]">
                <div className="text-xs space-y-1">
                  <div className="text-sm font-bold text-[#3D2417]">{cust?.name ?? 'مشتری'}</div>
                  <div className="text-[#5C4334]">
                    ثبت: {formatJalaliDate(selectedOrder.orderDate)} · تحویل: {formatJalaliDate(selectedOrder.deliveryDate)} · وضعیت:{' '}
                    <strong>{ORDER_STATUS_LABELS_FA[selectedOrder.status]}</strong>
                  </div>
                  {selectedOrder.status === OrderStatus.CANCELLED && (
                    <div className="text-red-700">
                      علت لغو ({formatJalaliDate(selectedOrder.cancelledAt ?? '')}): {selectedOrder.cancellationReason}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(selectedOrder.status === OrderStatus.DRAFT ||
                    selectedOrder.status === OrderStatus.REGISTERED) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedOrderId(null);
                        openEditDraft(selectedOrder);
                      }}
                      className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
                    >
                      ویرایش سفارش
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => triggerPrint(selectedOrder, 'PROFORMA')}
                    className="inline-flex items-center gap-1.5 rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    چاپ پیش‌فاکتور
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerPrint(selectedOrder, 'INVOICE')}
                    className="inline-flex items-center gap-1.5 rounded-xs border border-[#B86B2B] bg-[#FFFDF9] px-3 py-1.5 text-xs font-medium text-[#B86B2B] hover:bg-[#FAF6F0]"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    چاپ فاکتور فروش
                  </button>
                  {selectedOrder.status !== OrderStatus.CANCELLED && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickPayOrder(selectedOrder);
                        setQuickPayAmount(paySummary.remainingBalanceRials || '0');
                        setQuickPayType(PaymentType.PAYMENT);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xs bg-[#3D2417] px-3 py-1.5 text-xs font-medium text-[#FFFDF9]"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      ثبت پرداخت
                    </button>
                  )}
                </div>
              </div>

              {/* Order Line Items Breakdown inside Modal */}
              <div className="rounded-sm border border-[#E5D9C8] bg-[#FAF6F0] p-3 space-y-2 text-xs">
                <div className="font-bold text-[#3D2417]">اقلام سفارش</div>
                <div className="divide-y divide-[#EFE6D8] bg-[#FFFDF9] rounded-xs border border-[#EFE6D8]">
                  {selectedOrder.items.map((item) => (
                    <div key={item.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="font-medium text-[#2A1810]">
                        {item.productName}{' '}
                        <span className="text-[#7C6556] tabular-nums">
                          (×{formatNumberFa(item.quantity, 0)})
                        </span>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums text-[#5C4334]">
                        <span>
                          فی: <MoneyDisplay rials={item.unitSellingPriceRials} />
                        </span>
                        <span className="font-bold text-[#3D2417]">
                          جمع: <MoneyDisplay rials={item.lineTotalRials} />
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                {(d(selectedOrder.discountRials).gt(0) ||
                  d(selectedOrder.deliveryFeeRials).gt(0) ||
                  d(selectedOrder.commissionRials).gt(0) ||
                  selectedOrder.notes) && (
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5C4334] pt-1">
                    {d(selectedOrder.discountRials).gt(0) && (
                      <span>
                        تخفیف: <MoneyDisplay rials={selectedOrder.discountRials} />
                      </span>
                    )}
                    {d(selectedOrder.deliveryFeeRials).gt(0) && (
                      <span>
                        هزینه ارسال: <MoneyDisplay rials={selectedOrder.deliveryFeeRials} />
                      </span>
                    )}
                    {d(selectedOrder.commissionRials).gt(0) && (
                      <span>
                        پورسانت: <MoneyDisplay rials={selectedOrder.commissionRials} />
                      </span>
                    )}
                    {selectedOrder.notes && <span>توضیح: {selectedOrder.notes}</span>}
                  </div>
                )}
              </div>

              {/* Status Workflow Buttons */}
              {selectedOrder.status !== OrderStatus.CANCELLED && selectedOrder.status !== OrderStatus.DELIVERED && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {!selectedOrder.snapshot && (
                    <button
                      type="button"
                      onClick={() => void handleConfirmOrder(selectedOrder.id)}
                      className="inline-flex items-center gap-1.5 rounded-xs bg-[#B86B2B] px-3 py-1.5 text-xs font-medium text-[#FFFDF9]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      تأیید سفارش و قفل Snapshot مالی
                    </button>
                  )}
                  {[
                    OrderStatus.PENDING_PRODUCTION,
                    OrderStatus.IN_PRODUCTION,
                    OrderStatus.READY_FOR_DELIVERY,
                    OrderStatus.DELIVERED,
                  ].map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={selectedOrder.status === st}
                      onClick={() => void handleStatusChange(selectedOrder.id, st)}
                      className="rounded-xs border border-[#E5D9C8] px-2.5 py-1.5 text-xs text-[#3D2417] hover:bg-[#F3ECE1] disabled:opacity-40"
                    >
                      تغییر به {ORDER_STATUS_LABELS_FA[st]}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setCancelTargetOrder(selectedOrder);
                      setCancelReason('');
                      setCancelDate(todayIsoDate());
                    }}
                    className="inline-flex items-center gap-1 rounded-xs border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    لغو سفارش
                  </button>
                </div>
              )}

              {selectedOrder.inventoryDeductedAt && (
                <div className="rounded-xs border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                  موجودی مواد اولیه این سفارش در تاریخ {formatJalaliDateTime(selectedOrder.inventoryDeductedAt)} به‌صورت خودکار از انبار کسر شد
                  {selectedOrder.inventoryDeductions?.length
                    ? ` (${formatNumberFa(selectedOrder.inventoryDeductions.length, 0)} قلم).`
                    : '.'}
                </div>
              )}

              {/* Financial Summary & 3 Profits in Balanced 3-Column Rows */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-sm border border-[#E5D9C8] bg-[#FAF6F0] p-3">
                  <div className="text-[#7C6556]">مبلغ کل سفارش</div>
                  <div className="mt-1 text-sm font-bold text-[#3D2417]">
                    <MoneyDisplay rials={selectedOrder.totalAmountRials} />
                  </div>
                </div>
                <div className="rounded-sm border border-[#E5D9C8] bg-[#FAF6F0] p-3">
                  <div className="text-[#7C6556]">وصولی خالص</div>
                  <div className="mt-1 text-sm font-bold text-emerald-800">
                    <MoneyDisplay rials={paySummary.netCollectedRials} />
                  </div>
                </div>
                <div className="rounded-sm border border-[#E5D9C8] bg-[#FAF6F0] p-3">
                  <div className="text-[#7C6556]">مانده حساب مشتری</div>
                  <div className="mt-1 text-sm font-bold text-[#B86B2B]">
                    <MoneyDisplay rials={paySummary.remainingBalanceRials} />
                  </div>
                </div>
                <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
                  <div className="text-[#7C6556]">سود پیش‌بینی‌شده (Snapshot)</div>
                  <div className="mt-1 text-sm font-bold text-[#B86B2B]">
                    <MoneyDisplay rials={profits.projectedProfitRials} />
                  </div>
                </div>
                <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
                  <div className="text-[#7C6556]">سود نهایی</div>
                  <div className="mt-1 text-sm font-bold text-[#3D2417]">
                    {profits.finalProfitRials !== null ? (
                      <MoneyDisplay rials={profits.finalProfitRials} />
                    ) : (
                      'پس از تحویل / ثبت هزینه واقعی'
                    )}
                  </div>
                </div>
                <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
                  <div className="text-[#7C6556]">سود تحقق‌یافته (نقدی)</div>
                  <div className="mt-1 text-sm font-bold text-emerald-800">
                    <MoneyDisplay rials={profits.realizedProfitRials} />
                  </div>
                </div>
              </div>

              {/* Immutable Snapshot Details */}
              {selectedOrder.snapshot ? (
                <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#3D2417]">
                      Snapshot مالی ثبت‌شده در {formatJalaliDateTime(selectedOrder.snapshot.capturedAt)}
                    </span>
                    <span className="text-[#7C6556]">تغییر قیمت مواد یا دستور ساخت در آینده این رکورد را تغییر نمی‌دهد</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    <div>مواد: <MoneyDisplay rials={selectedOrder.snapshot.costBreakdown.materialsCostRials} className="font-semibold" /></div>
                    <div>دستمزد: <MoneyDisplay rials={selectedOrder.snapshot.costBreakdown.directLaborCostRials} className="font-semibold" /></div>
                    <div>بسته‌بندی: <MoneyDisplay rials={selectedOrder.snapshot.costBreakdown.packagingCostRials} className="font-semibold" /></div>
                    <div>سربار: <MoneyDisplay rials={selectedOrder.snapshot.costBreakdown.overheadCostRials} className="font-semibold" /></div>
                    <div>درآمد خالص: <MoneyDisplay rials={selectedOrder.snapshot.netRevenueRials} className="font-semibold" /></div>
                    <div>جمع تولید: <MoneyDisplay rials={selectedOrder.snapshot.costBreakdown.totalProductionCostRials} className="font-bold text-[#3D2417]" /></div>
                  </div>

                  {/* Actual Cost Input for Variance */}
                  <div className="pt-2.5 border-t border-[#EFE6D8] flex flex-wrap items-end gap-2.5">
                    <div className="w-56">
                      <MoneyInput
                        label="ثبت هزینه واقعی تولید (برای گزارش انحراف)"
                        valueRials={actualCostInput || selectedOrder.actualProductionCostRials || '0'}
                        onChangeRials={setActualCostInput}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSaveActualCost(selectedOrder)}
                      className="rounded-xs border border-[#3D2417] px-3 py-2 text-xs font-medium text-[#3D2417] hover:bg-[#FAF6F0]"
                    >
                      ذخیره هزینه واقعی
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-sm border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                  این سفارش هنوز تأیید نهایی نشده و Snapshot مالی برای آن قفل نشده است.
                </div>
              )}

              {/* Order Status History */}
              <div>
                <h4 className="text-xs font-bold text-[#3D2417] mb-1.5">تاریخچه وضعیت سفارش</h4>
                <div className="space-y-1 text-xs">
                  {selectedOrder.history.map((h) => (
                    <div key={h.id} className="flex items-center justify-between text-[#5C4334] bg-[#FAF6F0] px-3 py-1.5 rounded-xs">
                      <span>
                        {ORDER_STATUS_LABELS_FA[h.toStatus]} — {h.note}
                      </span>
                      <span className="tabular-nums text-[11px] text-[#7C6556]">
                        {formatJalaliDateTime(h.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Footer Back & Safe Delete */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EFE6D8]">
                <button
                  type="button"
                  onClick={() => setSelectedOrderId(null)}
                  className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3.5 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
                >
                  بازگشت
                </button>
                {!selectedOrder.snapshot &&
                  selectedOrder.status !== OrderStatus.DELIVERED &&
                  ordPayments.length === 0 && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteOrder(selectedOrder.id)}
                      className="inline-flex items-center gap-1.5 rounded-xs border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      حذف پیش‌نویس
                    </button>
                  )}
              </div>
            </div>
          );
        })()}
      </Dialog>

      {/* Cancel Order Modal */}
      <Dialog
        open={Boolean(cancelTargetOrder)}
        onClose={() => setCancelTargetOrder(null)}
        title="لغو سفارش"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleCancelSubmit(e)} className="space-y-3">
          <JalaliDatePicker label="تاریخ لغو" valueIso={cancelDate} onChangeIso={setCancelDate} required />
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">علت لغو سفارش *</label>
            <textarea
              rows={3}
              required
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="علت لغو را به صورت دقیق بنویسید..."
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCancelTargetOrder(null)}
              className="rounded-xs border border-[#E5D9C8] px-3.5 py-2 text-xs text-[#5C4334]"
            >
              بازگشت
            </button>
            <button
              type="submit"
              className="rounded-xs bg-red-700 px-3.5 py-2 text-xs font-medium text-white"
            >
              ثبت لغو سفارش
            </button>
          </div>
        </form>
      </Dialog>

      {/* Quick Payment Modal */}
      <Dialog
        open={Boolean(quickPayOrder)}
        onClose={() => setQuickPayOrder(null)}
        title={`ثبت پرداخت سفارش ${quickPayOrder ? toPersianDigits(quickPayOrder.orderNumber) : ''}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleQuickPayment(e)} className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">نوع تراکنش</label>
            <select
              value={quickPayType}
              onChange={(e) => setQuickPayType(e.target.value as PaymentType)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
            >
              <option value={PaymentType.DEPOSIT}>بیعانه</option>
              <option value={PaymentType.PAYMENT}>پرداخت</option>
              <option value={PaymentType.OVERPAYMENT}>اضافه‌پرداخت</option>
              <option value={PaymentType.REFUND}>برگشت وجه</option>
            </select>
          </div>
          <MoneyInput label="مبلغ" valueRials={quickPayAmount} onChangeRials={setQuickPayAmount} required />
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">کد پیگیری / شماره فیش</label>
            <input
              type="text"
              value={quickPayRef}
              onChange={(e) => setQuickPayRef(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setQuickPayOrder(null)}
              className="rounded-xs border border-[#E5D9C8] px-3.5 py-2 text-xs text-[#5C4334]"
            >
              انصراف
            </button>
            <button type="submit" className="rounded-xs bg-[#3D2417] px-3.5 py-2 text-xs font-medium text-[#FFFDF9]">
              ثبت تراکنش
            </button>
          </div>
        </form>
      </Dialog>

      {/* Hidden Printable Proforma / Sales Invoice A4 Template */}
      {printInvoiceState && (() => {
        const { order: pOrder, docType } = printInvoiceState;
        const isProforma = docType === 'PROFORMA';
        const cust = customers.find((c) => c.id === pOrder.customerId);
        const grossItemsRials = pOrder.items.reduce((acc, it) => acc.plus(d(it.lineTotalRials)), d(0)).toFixed();
        const pSum = summarizeOrderPayments(
          pOrder.totalAmountRials,
          payments.filter((p) => p.orderId === pOrder.id)
        );
        const isSettled = d(pSum.remainingBalanceRials).lte(0);

        return (
          <div className="hidden print-only print-sheet p-6 text-[#1E140E] bg-white text-xs leading-relaxed">
            {/* Document Header */}
            <div className="flex items-start justify-between gap-4 border-b-2 border-[#3D2417] pb-4 mb-4">
              <div className="flex items-center gap-3">
                <img
                  src={settings.logoDataUrl || '/assets/aistudio/1798227948359_1625ecdb.jpg'}
                  alt={settings.workshopName}
                  className="w-12 h-12 object-contain border border-[#D8C6AF] p-1"
                />
                <div className="space-y-0.5">
                  <h1 className="text-lg font-bold text-[#2A1810]">{settings.workshopName}</h1>
                  {settings.address && <p className="text-[11px] text-[#4B3629]">نشانی: {settings.address}</p>}
                  {settings.phone && <p className="text-[11px] text-[#4B3629]">تلفن تماس: {toPersianDigits(settings.phone)}</p>}
                </div>
              </div>

              <div className="text-left border border-[#3D2417] bg-[#FAF6F0] px-3.5 py-2 min-w-[205px] space-y-1">
                <div className="text-sm font-bold text-[#3D2417] border-b border-[#D8C6AF] pb-1">
                  {isProforma ? 'پیش‌فاکتور فروش' : 'فاکتور فروش'}
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#5C4334]">شماره سند:</span>
                  <strong className="tabular-nums">{toPersianDigits(pOrder.orderNumber)}</strong>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#5C4334]">تاریخ صدور:</span>
                  <span className="tabular-nums">{formatJalaliDate(pOrder.orderDate)}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#5C4334]">تاریخ تحویل:</span>
                  <span className="tabular-nums">{formatJalaliDate(pOrder.deliveryDate)}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#5C4334]">وضعیت:</span>
                  <span>{ORDER_STATUS_LABELS_FA[pOrder.status]}</span>
                </div>
              </div>
            </div>

            {/* Customer & Order Info */}
            <div className="border border-[#BFA88F] bg-[#FFFDF9] p-3 mb-4 grid grid-cols-3 gap-3">
              <div>
                <div className="text-[10px] text-[#7C6556]">نام خریدار / سفارش‌دهنده</div>
                <div className="font-bold text-[#2A1810] mt-0.5">{cust?.name ?? '—'}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#7C6556]">شماره تماس</div>
                <div className="font-medium tabular-nums mt-0.5">{cust?.phone ? toPersianDigits(cust.phone) : '—'}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#7C6556]">نشانی خریدار</div>
                <div className="mt-0.5">{cust?.address || 'ثبت نشده'}</div>
              </div>
              {pOrder.notes && (
                <div className="col-span-3 pt-1.5 border-t border-[#EFE6D8] text-[11px] text-[#4B3629]">
                  <strong>توضیحات سفارش: </strong>
                  {pOrder.notes}
                </div>
              )}
            </div>

            {/* Itemized Table */}
            <table className="w-full border-collapse border border-[#8E7764] mb-4">
              <thead>
                <tr className="bg-[#EFE6D8] text-[#2A1810]">
                  <th className="border border-[#8E7764] px-2.5 py-2 text-center w-10">ردیف</th>
                  <th className="border border-[#8E7764] px-2.5 py-2 text-right">شرح محصول / کالا</th>
                  <th className="border border-[#8E7764] px-2.5 py-2 text-center w-20">تعداد / مقدار</th>
                  <th className="border border-[#8E7764] px-2.5 py-2 text-left w-36">قیمت واحد</th>
                  <th className="border border-[#8E7764] px-2.5 py-2 text-left w-40">مبلغ کل</th>
                </tr>
              </thead>
              <tbody>
                {pOrder.items.map((it, idx) => (
                  <tr key={it.id} className={idx % 2 === 1 ? 'bg-[#FAF6F0]/60' : ''}>
                    <td className="border border-[#8E7764] px-2.5 py-2 text-center tabular-nums">
                      {toPersianDigits(idx + 1)}
                    </td>
                    <td className="border border-[#8E7764] px-2.5 py-2 font-medium text-[#2A1810]">
                      {it.productName}
                    </td>
                    <td className="border border-[#8E7764] px-2.5 py-2 text-center tabular-nums">
                      {formatNumberFa(it.quantity, 0)}
                    </td>
                    <td className="border border-[#8E7764] px-2.5 py-2 text-left">
                      <MoneyDisplay rials={it.unitSellingPriceRials} />
                    </td>
                    <td className="border border-[#8E7764] px-2.5 py-2 text-left font-semibold">
                      <MoneyDisplay rials={it.lineTotalRials} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Financial Totals + Payment Status + Terms + Signatures */}
            <div className="print-keep grid grid-cols-12 gap-4 items-stretch mb-6">
              <div className="col-span-7 border border-[#BFA88F] bg-[#FAF6F0] p-3 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="font-bold text-[#3D2417]">
                    {isProforma ? 'شرایط و اعتبار پیش‌فاکتور' : 'وضعیت پرداخت و شرایط تحویل'}
                  </div>
                  {isProforma ? (
                    <p className="text-[11px] text-[#4B3629]">
                      این پیش‌فاکتور جهت برآورد قیمت صادر شده و پس از تأیید مشتری و دریافت بیعانه، به عنوان سفارش قطعی در برنامه تولید قرار می‌گیرد. اعتبار قیمت‌ها بر اساس نرخ روز مواد اولیه کارگاه است.
                    </p>
                  ) : (
                    <p className="text-[11px] text-[#4B3629]">
                      وضعیت تسویه حساب: <strong>{isSettled ? 'تسویه کامل انجام شده است' : 'دارای مانده حساب قابل پرداخت هنگام تحویل'}</strong>. لطفاً هنگام تحویل کالا، تعداد و سلامت ظاهری بسته‌بندی را بررسی فرمایید.
                    </p>
                  )}
                </div>
                <div className="pt-2 mt-2 border-t border-[#D8C6AF] text-[10px] text-[#7C6556]">
                  تاریخ چاپ سند: {formatJalaliDate(todayIsoDate())} · سامانه مدیریت کارگاه {settings.workshopName}
                </div>
              </div>

              <div className="col-span-5 border border-[#3D2417] bg-white p-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#5C4334]">جمع کل اقلام:</span>
                  <MoneyDisplay rials={grossItemsRials} />
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5C4334]">تخفیف:</span>
                  <MoneyDisplay rials={pOrder.discountRials} />
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5C4334]">هزینه ارسال و بسته‌بندی:</span>
                  <MoneyDisplay rials={pOrder.deliveryFeeRials} />
                </div>
                <div className="flex justify-between font-bold text-sm border-t border-[#3D2417] pt-1.5 text-[#2A1810]">
                  <span>مبلغ نهایی قابل پرداخت:</span>
                  <MoneyDisplay rials={pOrder.totalAmountRials} />
                </div>
                <div className="flex justify-between text-emerald-900 pt-1 border-t border-[#EFE6D8]">
                  <span>مبلغ پرداخت‌شده / بیعانه:</span>
                  <MoneyDisplay rials={pSum.netCollectedRials} />
                </div>
                <div className="flex justify-between font-bold text-[#3D2417]">
                  <span>مانده حساب:</span>
                  <MoneyDisplay rials={pSum.remainingBalanceRials} />
                </div>
              </div>
            </div>

            {/* Signature Blocks */}
            <div className="print-keep grid grid-cols-2 gap-6 pt-3 border-t border-dashed border-[#BFA88F]">
              <div className="text-center space-y-10">
                <div className="font-semibold text-[#3D2417]">مهر و امضای {settings.workshopName}</div>
                <div className="border-t border-[#BFA88F] w-44 mx-auto pt-1 text-[10px] text-[#7C6556]">تأیید مدیریت کارگاه</div>
              </div>
              <div className="text-center space-y-10">
                <div className="font-semibold text-[#3D2417]">
                  {isProforma ? 'تأیید پیش‌فاکتور توسط مشتری' : 'امضای خریدار / تحویل‌گیرنده'}
                </div>
                <div className="border-t border-[#BFA88F] w-44 mx-auto pt-1 text-[10px] text-[#7C6556]">نام و امضا</div>
              </div>
            </div>
          </div>
        );
      })()}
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
