import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { Plus, Search, Trash2, User } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { Customer, OrderStatus } from '../../types/domain.ts';
import { d, summarizeOrderPayments } from '../../lib/finance/index.ts';
import { formatJalaliDate } from '../../lib/dates/jalali.ts';
import { formatNumberFa, toPersianDigits } from '../../lib/numbers/persian.ts';
import { validateIranPhone, validateRequired } from '../../lib/validation/forms.ts';
import { Dialog, EmptyState } from '../../components/DataState.tsx';
import { MoneyDisplay } from '../../components/MoneyDisplay.tsx';

export const CustomersPage: React.FC = () => {
  const { customers, orders, payments, repo, refresh, notify } = useWorkshop();

  const [search, setSearch] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<'all' | 'with_debt'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});

  const customerSummaries = useMemo(() => {
    return customers.map((c) => {
      const custOrders = orders.filter((o) => o.customerId === c.id && o.status !== OrderStatus.CANCELLED);
      let totalPurchases = new Decimal(0);
      let balance = new Decimal(0);
      for (const o of custOrders) {
        totalPurchases = totalPurchases.plus(d(o.totalAmountRials));
        const paySummary = summarizeOrderPayments(
          o.totalAmountRials,
          payments.filter((p) => p.orderId === o.id)
        );
        balance = balance.plus(d(paySummary.remainingBalanceRials));
      }
      return {
        customer: c,
        orderCount: custOrders.length,
        totalPurchasesRials: totalPurchases.toFixed(),
        balanceRials: balance.toFixed(),
        orders: orders.filter((o) => o.customerId === c.id),
      };
    });
  }, [customers, orders, payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customerSummaries.filter((item) => {
      if (balanceFilter === 'with_debt' && d(item.balanceRials).lte(0)) return false;
      if (!q) return true;
      return (
        item.customer.name.toLowerCase().includes(q) ||
        item.customer.phone.includes(q) ||
        item.customer.address.toLowerCase().includes(q)
      );
    });
  }, [customerSummaries, search, balanceFilter]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setAddress('');
    setNotes('');
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setName(c.name);
    setPhone(c.phone);
    setAddress(c.address);
    setNotes(c.notes);
    setErrors({});
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors = {
      name: validateRequired(name, 'نام مشتری'),
      phone: validateIranPhone(phone),
    };
    setErrors(nextErrors);
    if (nextErrors.name || nextErrors.phone) return;

    try {
      await repo.saveCustomer({ id: editing?.id, name, phone, address, notes });
      await refresh();
      setFormOpen(false);
      notify(editing ? 'اطلاعات مشتری به‌روزرسانی شد.' : 'مشتری جدید ثبت شد.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ذخیره مشتری', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await repo.deleteCustomer(id);
      await refresh();
      setSelectedCustomer(null);
      notify('مشتری حذف شد.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در حذف مشتری', 'error');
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
              placeholder="جست‌وجوی نام، تلفن یا نشانی مشتری..."
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] pr-9 pl-3 py-1.5 text-sm outline-none focus:border-[#B86B2B]"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#EFE6D8] rounded-xs">
            <button
              type="button"
              onClick={() => setBalanceFilter('all')}
              className={`px-3 py-1 text-xs font-medium rounded-xs transition-colors ${
                balanceFilter === 'all' ? 'bg-[#FFFDF9] text-[#3D2417]' : 'text-[#5C4334]'
              }`}
            >
              همه مشتریان
            </button>
            <button
              type="button"
              onClick={() => setBalanceFilter('with_debt')}
              className={`px-3 py-1 text-xs font-medium rounded-xs transition-colors ${
                balanceFilter === 'with_debt' ? 'bg-[#FFFDF9] text-[#3D2417]' : 'text-[#5C4334]'
              }`}
            >
              دارای مانده حساب
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-1.5 rounded-xs bg-[#3D2417] px-3.5 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221] transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" />
          افزودن مشتری
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="مشتری‌ای یافت نشد"
          description="برای ثبت سفارش و پیگیری مانده حساب، اطلاعات مشتریان کارگاه را ثبت کنید."
          actionLabel="ثبت اولین مشتری"
          onAction={openCreate}
        />
      ) : (
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs sm:text-sm">
              <thead className="bg-[#F3ECE1] text-xs font-semibold text-[#5C4334]">
                <tr>
                  <th className="px-3 py-2.5">نام مشتری</th>
                  <th className="px-3 py-2.5">شماره تماس</th>
                  <th className="px-3 py-2.5 hidden md:table-cell">تعداد سفارش</th>
                  <th className="px-3 py-2.5">مجموع خرید</th>
                  <th className="px-3 py-2.5">مانده حساب</th>
                  <th className="px-3 py-2.5">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE6D8]">
                {filtered.map(({ customer, orderCount, totalPurchasesRials, balanceRials }) => (
                  <tr key={customer.id} className="hover:bg-[#FAF6F0]/80 transition-colors">
                    <td className="px-3 py-2.5 font-medium text-[#2A1810]">
                      <button
                        type="button"
                        onClick={() => setSelectedCustomer(customer)}
                        className="text-right font-semibold hover:text-[#B86B2B] hover:underline"
                      >
                        {customer.name}
                      </button>
                      {customer.address && (
                        <div className="text-[11px] text-[#7C6556] truncate max-w-[220px]">{customer.address}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-[#5C4334]" dir="ltr">
                      {toPersianDigits(customer.phone)}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums hidden md:table-cell">
                      {formatNumberFa(orderCount, 0)}
                    </td>
                    <td className="px-3 py-2.5">
                      <MoneyDisplay rials={totalPurchasesRials} />
                    </td>
                    <td className="px-3 py-2.5">
                      <MoneyDisplay
                        rials={balanceRials}
                        className={d(balanceRials).gt(0) ? 'font-semibold text-[#B86B2B]' : 'text-emerald-800'}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedCustomer(customer)}
                          className="text-xs font-medium text-[#3D2417] hover:underline"
                        >
                          پرونده و سوابق
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(customer)}
                          className="text-xs text-[#7C6556] hover:text-[#2A1810]"
                        >
                          ویرایش
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create/Edit Modal */}
      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'ویرایش مشخصات مشتری' : 'ثبت مشتری جدید'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">نام مشتری *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none focus:border-[#B86B2B]"
            />
            {errors.name && <p className="text-xs text-red-700">{errors.name}</p>}
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">شماره تماس *</label>
            <input
              type="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="09123456789"
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm text-left outline-none focus:border-[#B86B2B]"
            />
            {errors.phone && <p className="text-xs text-red-700">{errors.phone}</p>}
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">نشانی</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none focus:border-[#B86B2B]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">توضیحات</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm outline-none focus:border-[#B86B2B]"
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
              className="rounded-xs bg-[#3D2417] px-4 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
            >
              ذخیره
            </button>
          </div>
        </form>
      </Dialog>

      {/* Customer Detail Drawer */}
      <Dialog
        open={Boolean(selectedCustomer)}
        onClose={() => setSelectedCustomer(null)}
        title={`پرونده مشتری: ${selectedCustomer?.name ?? ''}`}
      >
        {selectedCustomer && (() => {
          const summary = customerSummaries.find((s) => s.customer.id === selectedCustomer.id);
          if (!summary) return null;
          return (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-sm border border-[#E5D9C8] bg-[#FAF6F0] p-3">
                  <div className="text-xs text-[#7C6556]">تلفن و نشانی</div>
                  <div className="mt-1 text-sm font-medium tabular-nums">
                    {toPersianDigits(selectedCustomer.phone)}
                  </div>
                  <div className="text-xs text-[#5C4334] mt-0.5">{selectedCustomer.address || '—'}</div>
                </div>
                <div className="rounded-sm border border-[#E5D9C8] bg-[#FAF6F0] p-3">
                  <div className="text-xs text-[#7C6556]">مجموع خرید فعال</div>
                  <div className="mt-1 text-sm font-bold text-[#3D2417]">
                    <MoneyDisplay rials={summary.totalPurchasesRials} />
                  </div>
                </div>
                <div className="rounded-sm border border-[#E5D9C8] bg-[#FAF6F0] p-3">
                  <div className="text-xs text-[#7C6556]">مانده حساب</div>
                  <div className="mt-1 text-sm font-bold text-[#B86B2B]">
                    <MoneyDisplay rials={summary.balanceRials} />
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold text-[#3D2417] mb-1.5">تاریخچه سفارش‌ها</h4>
                {summary.orders.length === 0 ? (
                  <p className="text-xs text-[#7C6556]">هنوز سفارشی برای این مشتری ثبت نشده است.</p>
                ) : (
                  <div className="divide-y divide-[#EFE6D8] border border-[#E5D9C8] rounded-sm">
                    {summary.orders.map((o) => (
                      <div key={o.id} className="p-2.5 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-semibold text-[#2A1810]">
                            شماره {toPersianDigits(o.orderNumber)} · {formatJalaliDate(o.orderDate)}
                          </div>
                          <div className="text-[#7C6556] mt-0.5">
                            تحویل: {formatJalaliDate(o.deliveryDate)}
                          </div>
                        </div>
                        <div className="text-left">
                          <div className="font-semibold">
                            <MoneyDisplay rials={o.totalAmountRials} />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-[#EFE6D8] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCustomer(null)}
                  className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3.5 py-1.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
                >
                  بازگشت
                </button>
                {summary.orders.length === 0 && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(selectedCustomer.id)}
                    className="inline-flex items-center gap-1.5 rounded-xs border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    حذف مشتری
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
