import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { Ban, Plus, Search } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { Payment, PaymentType } from '../../types/domain.ts';
import { PAYMENT_TYPE_LABELS_FA, d } from '../../lib/finance/index.ts';
import { formatJalaliDate, todayIsoDate } from '../../lib/dates/jalali.ts';
import { toPersianDigits } from '../../lib/numbers/persian.ts';
import { validatePositiveNumber } from '../../lib/validation/forms.ts';
import { Dialog, EmptyState } from '../../components/DataState.tsx';
import { JalaliDatePicker } from '../../components/JalaliDatePicker.tsx';
import { MoneyDisplay } from '../../components/MoneyDisplay.tsx';
import { MoneyInput } from '../../components/MoneyInput.tsx';

export const PaymentsPage: React.FC = () => {
  const { payments, orders, customers, repo, refresh, notify } = useWorkshop();

  const [search, setSearch] = useState('');
  const [showVoided, setShowVoided] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<Payment | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const [orderId, setOrderId] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayIsoDate());
  const [amountRials, setAmountRials] = useState('0');
  const [type, setType] = useState<PaymentType>(PaymentType.PAYMENT);
  const [method, setMethod] = useState<Payment['method']>('TRANSFER');
  const [referenceCode, setReferenceCode] = useState('');
  const [notes, setNotes] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);

  const summary = useMemo(() => {
    let validReceipts = new Decimal(0);
    let refunds = new Decimal(0);
    let voided = new Decimal(0);
    for (const p of payments) {
      if (p.isVoided || p.type === PaymentType.VOID) {
        voided = voided.plus(d(p.amountRials));
      } else if (p.type === PaymentType.REFUND) {
        refunds = refunds.plus(d(p.amountRials));
      } else {
        validReceipts = validReceipts.plus(d(p.amountRials));
      }
    }
    return {
      validReceipts: validReceipts.toFixed(),
      refunds: refunds.toFixed(),
      netCollected: validReceipts.minus(refunds).toFixed(),
      voided: voided.toFixed(),
    };
  }, [payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (!showVoided && p.isVoided) return false;
      if (!q) return true;
      const ord = orders.find((o) => o.id === p.orderId);
      const cust = customers.find((c) => c.id === p.customerId);
      return (
        (ord?.orderNumber.toLowerCase().includes(q) ?? false) ||
        (cust?.name.toLowerCase().includes(q) ?? false) ||
        p.referenceCode.toLowerCase().includes(q)
      );
    });
  }, [payments, orders, customers, search, showVoided]);

  const openCreate = () => {
    if (orders.length === 0) {
      notify('برای ثبت پرداخت ابتدا حداقل یک سفارش ثبت کنید.', 'error');
      return;
    }
    setOrderId(orders[0].id);
    setPaymentDate(todayIsoDate());
    setAmountRials('0');
    setType(PaymentType.PAYMENT);
    setMethod('TRANSFER');
    setReferenceCode('');
    setNotes('');
    setAmountError(null);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validatePositiveNumber(amountRials, 'مبلغ تراکنش');
    setAmountError(err);
    if (err || !orderId) return;

    try {
      await repo.registerPayment({
        orderId,
        paymentDate,
        amountRials,
        type,
        method,
        referenceCode,
        notes,
      });
      await refresh();
      setFormOpen(false);
      notify('تراکنش پرداخت ثبت شد.');
    } catch (err2) {
      notify(err2 instanceof Error ? err2.message : 'خطا در ثبت پرداخت', 'error');
    }
  };

  const handleVoidSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget) return;
    try {
      await repo.voidPayment(voidTarget.id, voidReason);
      await refresh();
      setVoidTarget(null);
      setVoidReason('');
      notify('تراکنش ابطال شد (رکورد جهت شفافیت حسابداری حفظ شده و از وصولی کسر گردید).');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ابطال تراکنش', 'error');
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
          <div className="text-xs text-[#7C6556]">دریافتی معتبر</div>
          <div className="mt-1 text-base font-bold text-emerald-800">
            <MoneyDisplay rials={summary.validReceipts} />
          </div>
        </div>
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
          <div className="text-xs text-[#7C6556]">برگشت وجه (Refund)</div>
          <div className="mt-1 text-base font-bold text-[#B86B2B]">
            <MoneyDisplay rials={summary.refunds} />
          </div>
        </div>
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
          <div className="text-xs text-[#7C6556]">خالص وصول‌شده</div>
          <div className="mt-1 text-base font-bold text-[#3D2417]">
            <MoneyDisplay rials={summary.netCollected} />
          </div>
          <div className="text-[11px] text-[#7C6556] mt-0.5">
            مبلغ ابطال‌شده (خارج از جمع): <MoneyDisplay rials={summary.voided} />
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-[#7C6556] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جست‌وجوی سفارش، مشتری یا کد پیگیری..."
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] pr-9 pl-3 py-1.5 text-sm outline-none"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[#5C4334]">
            <input type="checkbox" checked={showVoided} onChange={(e) => setShowVoided(e.target.checked)} />
            نمایش پرداخت‌های ابطال‌شده
          </label>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-1.5 rounded-xs bg-[#3D2417] px-3.5 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
        >
          <Plus className="w-4 h-4" />
          ثبت پرداخت جدید
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="تراکنش پرداختی ثبت نشده است"
          description="بیعانه‌ها، پرداخت‌های مرحله‌ای و برگشت وجه سفارش‌ها در این دفتر ثبت و نگهداری می‌شوند."
          actionLabel="ثبت اولین پرداخت"
          onAction={openCreate}
        />
      ) : (
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs sm:text-sm">
              <thead className="bg-[#F3ECE1] text-xs font-semibold text-[#5C4334]">
                <tr>
                  <th className="px-3 py-2.5">تاریخ</th>
                  <th className="px-3 py-2.5">سفارش / مشتری</th>
                  <th className="px-3 py-2.5">نوع تراکنش</th>
                  <th className="px-3 py-2.5">مبلغ</th>
                  <th className="px-3 py-2.5">کد پیگیری</th>
                  <th className="px-3 py-2.5">وضعیت</th>
                  <th className="px-3 py-2.5">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE6D8]">
                {filtered.map((p) => {
                  const ord = orders.find((o) => o.id === p.orderId);
                  const cust = customers.find((c) => c.id === p.customerId);
                  return (
                    <tr key={p.id} className={p.isVoided ? 'bg-[#F3ECE1]/50 opacity-75' : 'hover:bg-[#FAF6F0]/80'}>
                      <td className="px-3 py-2.5 tabular-nums text-xs text-[#5C4334]">
                        {formatJalaliDate(p.paymentDate)}
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        <div className="font-semibold text-[#2A1810]">
                          {ord ? toPersianDigits(ord.orderNumber) : '—'} · {cust?.name ?? '—'}
                        </div>
                        {p.notes && <div className="text-[#7C6556]">{p.notes}</div>}
                      </td>
                      <td className="px-3 py-2.5 text-xs font-medium">{PAYMENT_TYPE_LABELS_FA[p.type]}</td>
                      <td className={`px-3 py-2.5 font-semibold ${p.isVoided ? 'line-through text-[#7C6556]' : ''}`}>
                        <MoneyDisplay rials={p.amountRials} />
                      </td>
                      <td className="px-3 py-2.5 text-xs tabular-nums text-[#5C4334]">
                        {p.referenceCode ? toPersianDigits(p.referenceCode) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        {p.isVoided ? (
                          <span className="text-red-700 font-medium">ابطال‌شده ({p.voidReason})</span>
                        ) : (
                          <span className="text-emerald-800 font-medium">معتبر</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {!p.isVoided && p.type !== PaymentType.REFUND && (
                          <button
                            type="button"
                            onClick={() => {
                              setVoidTarget(p);
                              setVoidReason('');
                            }}
                            className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            ابطال
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={formOpen} onClose={() => setFormOpen(false)} title="ثبت تراکنش پرداخت" maxWidthClass="max-w-lg">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">سفارش مرتبط *</label>
            <select
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
            >
              {orders.map((o) => {
                const c = customers.find((cu) => cu.id === o.customerId);
                return (
                  <option key={o.id} value={o.id}>
                    {toPersianDigits(o.orderNumber)} — {c?.name ?? 'مشتری'}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <JalaliDatePicker label="تاریخ پرداخت" valueIso={paymentDate} onChangeIso={setPaymentDate} required />
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">نوع تراکنش</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as PaymentType)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
              >
                <option value={PaymentType.DEPOSIT}>بیعانه</option>
                <option value={PaymentType.PAYMENT}>پرداخت</option>
                <option value={PaymentType.OVERPAYMENT}>اضافه‌پرداخت</option>
                <option value={PaymentType.REFUND}>برگشت وجه (Refund)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <MoneyInput
              label="مبلغ"
              valueRials={amountRials}
              onChangeRials={setAmountRials}
              error={amountError}
              required
            />
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">روش پرداخت</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as Payment['method'])}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
              >
                <option value="TRANSFER">کارت به کارت / پایا</option>
                <option value="CARD">کارت‌خوان (POS)</option>
                <option value="CASH">نقدی</option>
                <option value="OTHER">سایر</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">شماره فیش / پیگیری</label>
            <input
              type="text"
              value={referenceCode}
              onChange={(e) => setReferenceCode(e.target.value)}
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

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xs border border-[#E5D9C8] px-3.5 py-2 text-xs text-[#5C4334]"
            >
              انصراف
            </button>
            <button type="submit" className="rounded-xs bg-[#3D2417] px-4 py-2 text-xs font-medium text-[#FFFDF9]">
              ثبت تراکنش
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog open={Boolean(voidTarget)} onClose={() => setVoidTarget(null)} title="ابطال تراکنش پرداخت" maxWidthClass="max-w-md">
        <form onSubmit={(e) => void handleVoidSubmit(e)} className="space-y-3">
          <p className="text-xs text-[#5C4334] leading-relaxed">
            ابطال پرداخت (Void) با برگشت وجه (Refund) متفاوت است؛ رکورد برای حسابرسی باقی می‌ماند اما از جمع وصولی و سود تحقق‌یافته حذف می‌شود.
          </p>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">علت ابطال *</label>
            <input
              type="text"
              required
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="مثلاً ثبت اشتباه مبلغ یا عدم تایید تراکنش بانکی"
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setVoidTarget(null)}
              className="rounded-xs border border-[#E5D9C8] px-3.5 py-2 text-xs text-[#5C4334]"
            >
              انصراف
            </button>
            <button type="submit" className="rounded-xs bg-red-700 px-3.5 py-2 text-xs font-medium text-white">
              تأیید ابطال
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
