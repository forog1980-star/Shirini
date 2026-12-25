import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { Plus, Trash2 } from 'lucide-react';
import { useWorkshop } from '../../app/WorkshopContext.tsx';
import { ExpenseCategory, ExpenseType } from '../../types/domain.ts';
import { d } from '../../lib/finance/index.ts';
import { formatJalaliDate, todayIsoDate } from '../../lib/dates/jalali.ts';
import { validatePositiveNumber } from '../../lib/validation/forms.ts';
import { Dialog, EmptyState } from '../../components/DataState.tsx';
import { JalaliDatePicker } from '../../components/JalaliDatePicker.tsx';
import { MoneyDisplay } from '../../components/MoneyDisplay.tsx';
import { MoneyInput } from '../../components/MoneyInput.tsx';

export const EXPENSE_CATEGORY_LABELS_FA: Record<ExpenseCategory, string> = {
  [ExpenseCategory.RENT]: 'اجاره',
  [ExpenseCategory.UTILITIES]: 'آب و برق و گاز',
  [ExpenseCategory.REPAIRS]: 'تعمیرات',
  [ExpenseCategory.DEPRECIATION]: 'استهلاک',
  [ExpenseCategory.GENERAL_SALARIES]: 'حقوق عمومی',
  [ExpenseCategory.TRANSPORT]: 'حمل‌ونقل',
  [ExpenseCategory.OTHER]: 'سایر هزینه‌ها',
};

export const ExpensesPage: React.FC = () => {
  const { expenses, orders, repo, refresh, notify } = useWorkshop();

  const [catFilter, setCatFilter] = useState<'ALL' | ExpenseCategory>('ALL');
  const [formOpen, setFormOpen] = useState(false);

  const [date, setDate] = useState(todayIsoDate());
  const [category, setCategory] = useState<ExpenseCategory>(ExpenseCategory.RENT);
  const [type, setType] = useState<ExpenseType>(ExpenseType.FIXED);
  const [amountRials, setAmountRials] = useState('0');
  const [description, setDescription] = useState('');
  const [allocatedViaOverhead, setAllocatedViaOverhead] = useState(true);
  const [amountError, setAmountError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return expenses.filter((e) => catFilter === 'ALL' || e.category === catFilter);
  }, [expenses, catFilter]);

  const summary = useMemo(() => {
    let totalExpenses = new Decimal(0);
    let overheadCovered = new Decimal(0);
    let directOperating = new Decimal(0);
    for (const e of expenses) {
      totalExpenses = totalExpenses.plus(d(e.amountRials));
      if (e.allocatedViaOverhead) overheadCovered = overheadCovered.plus(d(e.amountRials));
      else directOperating = directOperating.plus(d(e.amountRials));
    }
    const allocatedInOrders = orders.reduce((acc, o) => {
      if (!o.snapshot) return acc;
      return acc.plus(d(o.snapshot.costBreakdown.overheadCostRials));
    }, new Decimal(0));

    return {
      totalExpenses: totalExpenses.toFixed(),
      overheadCovered: overheadCovered.toFixed(),
      directOperating: directOperating.toFixed(),
      allocatedInOrders: allocatedInOrders.toFixed(),
    };
  }, [expenses, orders]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validatePositiveNumber(amountRials, 'مبلغ هزینه');
    setAmountError(err);
    if (err) return;

    await repo.saveExpense({
      date,
      category,
      type,
      amountRials,
      description,
      allocatedViaOverhead,
    });
    await refresh();
    setFormOpen(false);
    setDescription('');
    setAmountRials('0');
    notify('هزینه کارگاه ثبت شد.');
  };

  const handleDelete = async (id: string) => {
    await repo.deleteExpense(id);
    await refresh();
    notify('هزینه حذف شد.');
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
          <div className="text-xs text-[#7C6556]">جمع کل هزینه‌های ثبت‌شده کارگاه</div>
          <div className="mt-1 text-base font-bold text-[#3D2417]">
            <MoneyDisplay rials={summary.totalExpenses} />
          </div>
        </div>
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
          <div className="text-xs text-[#7C6556]">هزینه‌های پوشش‌داده‌شده در نرخ سربار</div>
          <div className="mt-1 text-base font-bold text-[#B86B2B]">
            <MoneyDisplay rials={summary.overheadCovered} />
          </div>
          <div className="text-[11px] text-[#7C6556] mt-0.5">
            سربار جذب‌شده در سفارش‌ها: <MoneyDisplay rials={summary.allocatedInOrders} />
          </div>
        </div>
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-3">
          <div className="text-xs text-[#7C6556]">هزینه‌های مستقل (خارج از سربار سفارش‌ها)</div>
          <div className="mt-1 text-base font-bold text-[#3D2417]">
            <MoneyDisplay rials={summary.directOperating} />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value as 'ALL' | ExpenseCategory)}
          className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-xs"
        >
          <option value="ALL">همه دسته‌بندی‌ها</option>
          {Object.values(ExpenseCategory).map((c) => (
            <option key={c} value={c}>
              {EXPENSE_CATEGORY_LABELS_FA[c]}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setFormOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xs bg-[#3D2417] px-3.5 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
        >
          <Plus className="w-4 h-4" />
          ثبت هزینه جدید
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="هزینه‌ای ثبت نشده است"
          description="هزینه‌های کارگاه مانند اجاره، قبوض، تعمیرات و حقوق عمومی را برای پایش سود واقعی ثبت کنید."
          actionLabel="ثبت اولین هزینه"
          onAction={() => setFormOpen(true)}
        />
      ) : (
        <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs sm:text-sm">
              <thead className="bg-[#F3ECE1] text-xs font-semibold text-[#5C4334]">
                <tr>
                  <th className="px-3 py-2.5">تاریخ</th>
                  <th className="px-3 py-2.5">دسته‌بندی</th>
                  <th className="px-3 py-2.5">نوع</th>
                  <th className="px-3 py-2.5">مبلغ</th>
                  <th className="px-3 py-2.5">ارتباط با سربار</th>
                  <th className="px-3 py-2.5">توضیحات</th>
                  <th className="px-3 py-2.5">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE6D8]">
                {filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#FAF6F0]/80">
                    <td className="px-3 py-2.5 text-xs tabular-nums text-[#5C4334]">
                      {formatJalaliDate(exp.date)}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-[#2A1810]">
                      {EXPENSE_CATEGORY_LABELS_FA[exp.category]}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[#5C4334]">
                      {exp.type === ExpenseType.FIXED ? 'ثابت' : 'متغیر'}
                    </td>
                    <td className="px-3 py-2.5 font-semibold">
                      <MoneyDisplay rials={exp.amountRials} />
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[#5C4334]">
                      {exp.allocatedViaOverhead ? 'پوشش‌یافته در سربار (بدون دوباره‌شماری)' : 'هزینه مستقل دوره'}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[#7C6556]">{exp.description || '—'}</td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => void handleDelete(exp.id)}
                        className="text-red-700 hover:text-red-900"
                        title="حذف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={formOpen} onClose={() => setFormOpen(false)} title="ثبت هزینه کارگاه" maxWidthClass="max-w-lg">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <JalaliDatePicker label="تاریخ هزینه" valueIso={date} onChangeIso={setDate} required />
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">دسته‌بندی</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
              >
                {Object.values(ExpenseCategory).map((c) => (
                  <option key={c} value={c}>
                    {EXPENSE_CATEGORY_LABELS_FA[c]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C4334]">نوع هزینه</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as ExpenseType)}
                className="w-full rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-3 py-2 text-sm"
              >
                <option value={ExpenseType.FIXED}>ثابت</option>
                <option value={ExpenseType.VARIABLE}>متغیر</option>
              </select>
            </div>
            <MoneyInput
              label="مبلغ هزینه"
              valueRials={amountRials}
              onChangeRials={setAmountRials}
              error={amountError}
              required
            />
          </div>

          <label className="flex items-start gap-2 text-xs text-[#2A1810] leading-relaxed">
            <input
              type="checkbox"
              checked={allocatedViaOverhead}
              onChange={(e) => setAllocatedViaOverhead(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              این هزینه از طریق نرخ سربار روی بهای تمام‌شده سفارش‌ها سرشکن می‌شود (برای جلوگیری از دوباره‌شماری در محاسبه سود کل).
            </span>
          </label>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5C4334]">توضیحات</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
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
              ثبت هزینه
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
