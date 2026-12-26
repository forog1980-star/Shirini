import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { Cloud, CloudDownload, CloudUpload, Copy, LogIn, LogOut, RefreshCw, Users } from 'lucide-react';
import { useWorkshop } from '../app/WorkshopContext.tsx';
import { UserRole, WorkspaceMode } from '../types/domain.ts';
import { formatJalaliDateTime } from '../lib/dates/jalali.ts';
import {
  CloudWorkshopMember,
  createCloudWorkshop,
  getSavedCloudWorkshopId,
  getSavedLastSyncAt,
  listWorkshopMembers,
  loadMyMembership,
  loadUserDefaultWorkshopId,
  pullWorkshopFromCloud,
  pushWorkshopToCloud,
  requestJoinWorkshop,
  setSavedCloudWorkshopId,
  signInWithGoogleForSync,
  signOutFromCloudSync,
  subscribeAuthState,
  updateWorkshopMemberAccess,
} from '../services/cloudSyncService.ts';
import { USER_ROLE_LABELS_FA } from '../services/rbacService.ts';

export const CloudSyncCard: React.FC = () => {
  const { mode, repo, settings, refresh, notify } = useWorkshop();
  const [user, setUser] = useState<User | null>(null);
  const [workshopId, setWorkshopId] = useState<string>(() => getSavedCloudWorkshopId());
  const [joinInput, setJoinInput] = useState('');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(() => getSavedLastSyncAt());
  const [membership, setMembership] = useState<CloudWorkshopMember | null>(null);
  const [members, setMembers] = useState<CloudWorkshopMember[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const unsub = subscribeAuthState(async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setMembership(null);
        setMembers([]);
        return;
      }
      let activeWs = getSavedCloudWorkshopId();
      if (!activeWs) {
        try {
          activeWs = await loadUserDefaultWorkshopId(nextUser.uid);
          if (activeWs) {
            setSavedCloudWorkshopId(activeWs);
            setWorkshopId(activeWs);
          }
        } catch {
          // ignore on initial connect
        }
      }
      if (activeWs) {
        try {
          const myMem = await loadMyMembership(activeWs, nextUser.uid);
          setMembership(myMem);
          if (myMem?.role === UserRole.ADMIN && myMem.status === 'ACTIVE') {
            setMembers(await listWorkshopMembers(activeWs));
          }
        } catch {
          // ignore until user retries
        }
      }
    });
    return unsub;
  }, []);

  if (mode !== WorkspaceMode.REAL) {
    return (
      <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-1.5">
        <div className="flex items-center gap-2 text-sm font-bold text-[#3D2417]">
          <Cloud className="w-4 h-4 text-[#B86B2B]" />
          <h3>همگام‌سازی ابری چندگوشی</h3>
        </div>
        <p className="text-xs text-[#5C4334]">
          همگام‌سازی ابری فقط در حالت اصلی کارگاه فعال است و به داده‌های محیط آزمایشی متصل نمی‌شود.
        </p>
      </div>
    );
  }

  const refreshMembersAndRole = async (wsId: string, activeUser: User) => {
    const myMem = await loadMyMembership(wsId, activeUser.uid);
    setMembership(myMem);
    if (myMem?.role === UserRole.ADMIN && myMem.status === 'ACTIVE') {
      setMembers(await listWorkshopMembers(wsId));
    } else {
      setMembers([]);
    }
  };

  const handleSignIn = async () => {
    setBusy(true);
    try {
      const signedUser = await signInWithGoogleForSync();
      setUser(signedUser);
      const saved = getSavedCloudWorkshopId() || (await loadUserDefaultWorkshopId(signedUser.uid));
      if (saved) {
        setSavedCloudWorkshopId(saved);
        setWorkshopId(saved);
        await refreshMembersAndRole(saved, signedUser);
      }
      notify('ورود با حساب گوگل برای همگام‌سازی ابری انجام شد.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ورود با حساب گوگل', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOutFromCloudSync();
    notify('خروج از همگام‌سازی ابری انجام شد.', 'info');
  };

  const handleCreateWorkshop = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const ws = await createCloudWorkshop(user, settings.workshopName);
      setWorkshopId(ws.id);
      await refreshMembersAndRole(ws.id, user);
      notify(`کارگاه ابری با کد ${ws.id} ایجاد شد.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ایجاد کارگاه ابری', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinWorkshop = async () => {
    if (!user || !joinInput.trim()) return;
    setBusy(true);
    try {
      await requestJoinWorkshop(user, joinInput);
      const cleanId = getSavedCloudWorkshopId();
      setWorkshopId(cleanId);
      setJoinInput('');
      await refreshMembersAndRole(cleanId, user);
      notify('درخواست اتصال ارسال شد. پس از تأیید مدیر کارگاه می‌توانید همگام‌سازی کنید.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ارسال درخواست اتصال', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePush = async () => {
    if (!user || !workshopId) return;
    setBusy(true);
    try {
      const allData = await repo.loadAll();
      const role = membership?.role ?? UserRole.STAFF;
      const res = await pushWorkshopToCloud(workshopId, allData, role);
      setLastSyncAt(res.syncedAt);
      notify(`اطلاعات این دستگاه (${res.pushedCount} مورد) با موفقیت به ابر ارسال شد.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ارسال اطلاعات به ابر', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePull = async () => {
    if (!user || !workshopId) return;
    setBusy(true);
    try {
      const pulled = await pullWorkshopFromCloud(workshopId);
      await repo.applyPulledCloudData(pulled);
      setLastSyncAt(pulled.syncedAt);
      await refresh();
      notify('آخرین اطلاعات کارگاه از ابر دریافت و روی این دستگاه ذخیره شد.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در دریافت اطلاعات از ابر', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyWorkshopId = async () => {
    if (!workshopId) return;
    try {
      await navigator.clipboard.writeText(workshopId);
      notify('کد کارگاه ابری کپی شد.');
    } catch {
      notify('کپی خودکار ممکن نبود؛ کد را دستی انتخاب کنید.', 'info');
    }
  };

  const handleUpdateMember = async (
    member: CloudWorkshopMember,
    nextRole: UserRole,
    nextStatus: CloudWorkshopMember['status']
  ) => {
    if (!workshopId) return;
    setBusy(true);
    try {
      await updateWorkshopMemberAccess(workshopId, member, nextRole, nextStatus);
      setMembers(await listWorkshopMembers(workshopId));
      notify(`دسترسی ${member.displayName} به‌روزرسانی شد.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در تغییر دسترسی عضو', 'error');
    } finally {
      setBusy(false);
    }
  };

  const isActiveAdmin = membership?.role === UserRole.ADMIN && membership.status === 'ACTIVE';
  const isActiveAny = membership?.status === 'ACTIVE';

  return (
    <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-[#3D2417]">
          <Cloud className="w-4 h-4 text-[#B86B2B]" />
          <h3>همگام‌سازی ابری چندگوشی (Firebase)</h3>
        </div>
        {user && (
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-1 rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-medium text-[#5C4334] hover:bg-[#EFE6D8]"
          >
            <LogOut className="w-3 h-3" />
            خروج حساب گوگل
          </button>
        )}
      </div>

      {!user ? (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xs border border-[#EFE6D8] bg-[#FAF6F0] p-3 text-xs">
          <p className="text-[#5C4334] leading-relaxed">
            برای اشتراک‌گذاری لحظه‌ای سفارش‌ها، انبار و پرداخت‌ها بین گوشی مدیر و کارمندان، با حساب گوگل متصل شوید.
          </p>
          <button
            type="button"
            onClick={() => void handleSignIn()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xs bg-[#3D2417] px-3.5 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221] disabled:opacity-50"
          >
            <LogIn className="w-3.5 h-3.5" />
            ورود با حساب گوگل
          </button>
        </div>
      ) : (
        <div className="space-y-3 text-xs">
          <div className="rounded-xs border border-[#EFE6D8] bg-[#FAF6F0] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-[#3D2417]">{user.displayName || 'کاربر گوگل'}</span>
              <span className="text-[#7C6556] mr-2 font-mono text-[11px]" dir="ltr">
                {user.email}
              </span>
            </div>
            {lastSyncAt && (
              <span className="text-[11px] text-[#5C4334]">
                آخرین همگام‌سازی: {formatJalaliDateTime(lastSyncAt)}
              </span>
            )}
          </div>

          {!workshopId ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleCreateWorkshop()}
                disabled={busy}
                className="rounded-xs bg-[#3D2417] px-3.5 py-2.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221] disabled:opacity-50"
              >
                ایجاد کارگاه ابری جدید (مدیر)
              </button>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  dir="ltr"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  placeholder="کد کارگاه (ws_...)"
                  className="flex-1 min-w-0 rounded-xs border border-[#E5D9C8] bg-white px-2.5 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => void handleJoinWorkshop()}
                  disabled={busy || !joinInput.trim()}
                  className="rounded-xs border border-[#C89B3C] bg-[#FAF6F0] px-3 py-2 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8] disabled:opacity-50 whitespace-nowrap"
                >
                  درخواست اتصال
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#3D2417]">کد کارگاه ابری:</span>
                  <code dir="ltr" className="rounded-xs border border-[#E5D9C8] bg-white px-2 py-0.5 font-mono text-[11px] text-[#3D2417]">
                    {workshopId}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyWorkshopId()}
                  className="inline-flex items-center gap-1 rounded-xs border border-[#E5D9C8] bg-white px-2.5 py-1 text-[11px] font-medium text-[#3D2417] hover:bg-[#EFE6D8]"
                >
                  <Copy className="w-3 h-3" />
                  کپی کد
                </button>
              </div>

              {!isActiveAny ? (
                <div className="rounded-xs border border-amber-300 bg-amber-50 p-2.5 flex flex-wrap items-center justify-between gap-2 text-amber-950">
                  <span>
                    وضعیت دسترسی شما:{' '}
                    <strong>{membership?.status === 'REVOKED' ? 'لغو شده' : 'در انتظار تأیید مدیر کارگاه'}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => void refreshMembersAndRole(workshopId, user)}
                    className="inline-flex items-center gap-1 rounded-xs border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-medium"
                  >
                    <RefreshCw className="w-3 h-3" />
                    بررسی مجدد
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePush()}
                    disabled={busy}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xs bg-[#3D2417] px-3.5 py-2.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221] disabled:opacity-50"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    ارسال داده‌های این گوشی به ابر
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePull()}
                    disabled={busy}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xs border border-[#C89B3C] bg-[#FAF6F0] px-3.5 py-2.5 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8] disabled:opacity-50"
                  >
                    <CloudDownload className="w-3.5 h-3.5" />
                    دریافت آخرین داده‌ها از ابر
                  </button>
                </div>
              )}

              {isActiveAdmin && members.length > 0 && (
                <div className="pt-2 border-t border-[#EFE6D8] space-y-2">
                  <div className="flex items-center gap-1.5 font-semibold text-[#3D2417]">
                    <Users className="w-3.5 h-3.5 text-[#B86B2B]" />
                    <span>اعضای متصل به کارگاه ابری ({members.length})</span>
                  </div>
                  <div className="space-y-1.5">
                    {members.map((m) => (
                      <div
                        key={m.userId}
                        className="rounded-xs border border-[#E5D9C8] bg-[#FAF6F0] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#2A1810] truncate">{m.displayName}</div>
                          <div className="text-[#7C6556] font-mono truncate" dir="ltr">
                            {m.email}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-xs border border-[#E5D9C8] bg-white px-1.5 py-0.5 font-medium text-[#3D2417]">
                            {USER_ROLE_LABELS_FA[m.role]} ·{' '}
                            {m.status === 'ACTIVE'
                              ? 'فعال'
                              : m.status === 'PENDING'
                              ? 'در انتظار'
                              : 'مسدود'}
                          </span>
                          {m.userId !== user.uid && (
                            <>
                              {m.status !== 'ACTIVE' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleUpdateMember(m, UserRole.CASHIER, 'ACTIVE')}
                                    className="rounded-xs bg-emerald-700 px-2 py-1 text-white"
                                  >
                                    تأیید صندوق‌دار
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleUpdateMember(m, UserRole.STAFF, 'ACTIVE')}
                                    className="rounded-xs bg-[#3D2417] px-2 py-1 text-white"
                                  >
                                    تأیید کارمند
                                  </button>
                                </>
                              )}
                              {m.status === 'ACTIVE' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleUpdateMember(m, m.role, 'REVOKED')}
                                  className="rounded-xs border border-red-300 bg-red-50 px-2 py-1 text-red-800"
                                >
                                  لغو دسترسی
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
