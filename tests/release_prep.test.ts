import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEMO_DB_NAME,
  REAL_DB_NAME,
  clearMemoryStoresForTests,
  deleteDemoDatabaseOnly,
  idbGetAll,
} from '../src/data/local/indexedDb.ts';
import { WorkshopRepository, createDefaultSettings } from '../src/data/repositories/workshopRepository.ts';
import { ensureDemoDataSeeded } from '../src/models/seedDemoData.ts';
import {
  DEMO_ENDED_AT_KEY,
  DEMO_PERMANENTLY_ENDED_KEY,
  executeEndDemoAndStartReal,
  isDemoPermanentlyEnded,
} from '../src/services/demoCleanupService.ts';
import {
  MODE_STORAGE_KEY,
  REAL_SESSION_AUTH_KEY,
  SESSION_AUTH_KEY,
  readInitialWorkspaceState,
  transitionEnterDemoStorage,
  transitionWorkspaceModeStorage,
} from '../src/app/WorkshopContext.tsx';
import {
  canUseWebShare,
  resolveCurrentAppOrigin,
  shareInstallLink,
} from '../src/services/installShareService.ts';
import { InstallSharePanel } from '../src/components/PWAControls.tsx';
import { GUIDE_TOPICS, GuidePage } from '../src/modules/guide/index.ts';
import { hashPassword } from '../src/services/authService.ts';
import { WorkspaceMode } from '../src/types/domain.ts';

function createMockStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

test('One-time DEMO deletion deletes ONLY shiriniyar_demo_v1 and preserves shiriniyar_real_v1 data and password', async () => {
  clearMemoryStoresForTests();

  const localMock = createMockStorage({ [MODE_STORAGE_KEY]: WorkspaceMode.DEMO });
  const sessionMock = createMockStorage({
    [SESSION_AUTH_KEY]: '1',
    [REAL_SESSION_AUTH_KEY]: '1',
  });

  // 1. Seed real workshop with admin password and real customer
  const realRepo = new WorkshopRepository(WorkspaceMode.REAL);
  const pw = await hashPassword('RealWorkshop#2026');
  await realRepo.saveSettings({
    ...createDefaultSettings(),
    workshopName: 'کارگاه اصلی بهار',
    adminPasswordHash: pw.hash,
    adminPasswordSalt: pw.salt,
  });
  await realRepo.saveCustomer({
    id: 'real_cust_1',
    name: 'کافه واقعی تهران',
    phone: '09121112233',
    address: 'خیابان ولیعصر',
    notes: 'مشتری واقعی',
  });

  // 2. Seed demo workshop separately
  const demoRepo = new WorkshopRepository(WorkspaceMode.DEMO);
  await demoRepo.saveCustomer({
    id: 'demo_cust_1',
    name: 'مشتری آزمایشی',
    phone: '09120000000',
    address: '',
    notes: '',
  });

  assert.equal((await idbGetAll(WorkspaceMode.REAL, 'customers')).length, 1);
  assert.equal((await idbGetAll(WorkspaceMode.DEMO, 'customers')).length, 1);

  // 3. Execute permanent end-demo cleanup
  const result = await executeEndDemoAndStartReal({
    localStorageRef: localMock,
    sessionStorageRef: sessionMock,
    deleteDemoDb: deleteDemoDatabaseOnly,
  });

  assert.equal(result.deletedDbName, DEMO_DB_NAME);
  assert.equal(isDemoPermanentlyEnded(localMock), true);
  assert.ok(localMock.getItem(DEMO_ENDED_AT_KEY));
  assert.equal(localMock.getItem(MODE_STORAGE_KEY), WorkspaceMode.REAL);

  // DEMO store is completely cleared
  assert.equal((await idbGetAll(WorkspaceMode.DEMO, 'customers')).length, 0);

  // REAL store, settings, and admin password remain 100% intact
  const realCustomersAfter = await idbGetAll<{ id: string; name: string }>(WorkspaceMode.REAL, 'customers');
  assert.equal(realCustomersAfter.length, 1);
  assert.equal(realCustomersAfter[0].name, 'کافه واقعی تهران');
  const { settings: realSettingsAfter } = await realRepo.loadAll();
  assert.equal(realSettingsAfter.workshopName, 'کارگاه اصلی بهار');
  assert.equal(realSettingsAfter.adminPasswordHash, pw.hash);
  assert.equal(realSettingsAfter.adminPasswordSalt, pw.salt);

  // Duplicate execution must throw and refuse re-running
  await assert.rejects(
    () =>
      executeEndDemoAndStartReal({
        localStorageRef: localMock,
        sessionStorageRef: sessionMock,
        deleteDemoDb: deleteDemoDatabaseOnly,
      }),
    /قبلاً/
  );

  // Workspace context helpers permanently block DEMO once ended
  assert.deepEqual(readInitialWorkspaceState(localMock, sessionMock), {
    mode: WorkspaceMode.REAL,
    isAuthenticated: true,
  });
  assert.throws(() => transitionEnterDemoStorage(localMock, sessionMock));
  transitionWorkspaceModeStorage(WorkspaceMode.DEMO, localMock, sessionMock);
  assert.equal(localMock.getItem(MODE_STORAGE_KEY), WorkspaceMode.REAL);

  clearMemoryStoresForTests();
});

test('DEMO deletion failure/blocked never sets completion markers and never switches mode', async () => {
  const localMock = createMockStorage({ [MODE_STORAGE_KEY]: WorkspaceMode.DEMO });
  const sessionMock = createMockStorage({ [SESSION_AUTH_KEY]: '1' });

  await assert.rejects(
    () =>
      executeEndDemoAndStartReal({
        localStorageRef: localMock,
        sessionStorageRef: sessionMock,
        deleteDemoDb: async () => {
          throw new Error('blocked by another tab');
        },
      }),
    /blocked by another tab/
  );

  assert.equal(localMock.getItem(DEMO_PERMANENTLY_ENDED_KEY), null);
  assert.equal(localMock.getItem(DEMO_ENDED_AT_KEY), null);
  assert.equal(localMock.getItem(MODE_STORAGE_KEY), WorkspaceMode.DEMO);
});

test('ensureDemoDataSeeded refuses to re-seed when external demo-ended marker is present', async () => {
  clearMemoryStoresForTests();
  const prevLocal = (globalThis as { localStorage?: unknown }).localStorage;
  const mockLocal = createMockStorage({ [DEMO_PERMANENTLY_ENDED_KEY]: '1' });
  (globalThis as { localStorage?: unknown }).localStorage = mockLocal;

  try {
    await ensureDemoDataSeeded();
    const demoCustomers = await idbGetAll(WorkspaceMode.DEMO, 'customers');
    const demoProducts = await idbGetAll(WorkspaceMode.DEMO, 'products');
    assert.equal(demoCustomers.length, 0);
    assert.equal(demoProducts.length, 0);
  } finally {
    if (prevLocal === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = prevLocal;
    }
    clearMemoryStoresForTests();
  }
});

test('IndexedDB cleanup code strictly avoids indexedDB.databases() and never deletes REAL_DB_NAME', () => {
  const idbSrc = fs.readFileSync(path.resolve('src/data/local/indexedDb.ts'), 'utf8');
  assert.equal(idbSrc.includes('indexedDB.databases'), false);
  assert.ok(idbSrc.includes("REAL_DB_NAME = 'shiriniyar_real_v1'"));
  assert.ok(idbSrc.includes("DEMO_DB_NAME = 'shiriniyar_demo_v1'"));
  assert.equal(idbSrc.includes(`deleteDatabase(${REAL_DB_NAME})`), false);
  assert.equal(idbSrc.includes("deleteDatabase('shiriniyar_real_v1')"), false);
  assert.ok(idbSrc.includes('indexedDB.deleteDatabase(DEMO_DB_NAME)'));
});

test('Install & share service dynamically resolves origin (zero hardcoded URLs) and detects Web Share', async () => {
  const httpsOrigin = resolveCurrentAppOrigin({
    origin: 'https://shirini.example.ir',
    protocol: 'https:',
    hostname: 'shirini.example.ir',
  });
  assert.equal(httpsOrigin.url, 'https://shirini.example.ir');
  assert.equal(httpsOrigin.isHttps, true);
  assert.equal(httpsOrigin.isInstallReadyProtocol, true);

  const localOrigin = resolveCurrentAppOrigin({
    origin: 'http://localhost:3000',
    protocol: 'http:',
    hostname: 'localhost',
  });
  assert.equal(localOrigin.isLocalhost, true);
  assert.equal(localOrigin.isInstallReadyProtocol, true);

  const emptyOrigin = resolveCurrentAppOrigin(null);
  assert.equal(emptyOrigin.url, '');
  assert.equal(emptyOrigin.isInstallReadyProtocol, false);

  assert.equal(canUseWebShare({ share: async () => {} }), true);
  assert.equal(canUseWebShare({}), false);

  let sharedUrl = '';
  const status = await shareInstallLink('https://shirini.example.ir', {
    share: async (data) => {
      sharedUrl = data.url ?? '';
    },
  });
  assert.equal(status, 'shared');
  assert.equal(sharedUrl, 'https://shirini.example.ir');

  const panelHtml = renderToStaticMarkup(React.createElement(InstallSharePanel));
  assert.ok(panelHtml.includes('اندروید'));
  assert.ok(panelHtml.includes('آیفون'));
  assert.ok(panelHtml.includes('کامپیوتر'));
  assert.ok(panelHtml.includes('Backup'));
});

test('User Guide module covers all 16 topics cleanly without context coupling and is wired into navigation', () => {
  assert.equal(GUIDE_TOPICS.length, 16);
  GUIDE_TOPICS.forEach((topic, idx) => {
    assert.equal(topic.orderNumber, idx + 1);
    assert.ok(topic.purpose.length > 20);
    assert.ok(topic.steps.length >= 3);
    assert.ok(topic.example.length > 20);
  });

  const guideHtml = renderToStaticMarkup(React.createElement(GuidePage));
  assert.ok(guideHtml.includes('راهنمای جامع استفاده از شیرینی‌یار'));
  assert.ok(guideHtml.includes('Markup'));
  assert.ok(guideHtml.includes('Margin'));
  assert.ok(guideHtml.includes('پایان محیط آزمایشی'));

  const appShellSrc = fs.readFileSync(path.resolve('src/layouts/AppShell.tsx'), 'utf8');
  assert.ok(appShellSrc.includes("id: 'guide'"));
  assert.ok(appShellSrc.includes('راهنمای استفاده'));
  assert.ok(appShellSrc.includes('<InstallShareButton />'));
});

test('PWA manifest config, icon assets, package version 1.0.0, and Persian README are complete', () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
  assert.equal(pkg.version, '1.0.0');

  const viteCfg = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8');
  assert.ok(viteCfg.includes("short_name: 'شیرینی‌یار'"));
  assert.ok(viteCfg.includes("display: 'standalone'"));
  assert.ok(viteCfg.includes("dir: 'rtl'"));
  assert.ok(viteCfg.includes("lang: 'fa'"));

  for (const iconFile of [
    'public/icon.svg',
    'public/apple-touch-icon.png',
    'public/pwa-192x192.png',
    'public/pwa-512x512.png',
    'public/pwa-maskable-512x512.png',
  ]) {
    assert.equal(fs.existsSync(path.resolve(iconFile)), true, `Missing PWA asset: ${iconFile}`);
  }

  const readme = fs.readFileSync(path.resolve('README.md'), 'utf8');
  assert.ok(readme.includes('شیرینی‌یار'));
  assert.ok(readme.includes('مهدی عباسی'));
  assert.ok(readme.includes('گروه نرم‌افزاری آسان‌ساز'));
  assert.ok(readme.includes('mahdyabbasy@yahoo.com'));
  assert.ok(readme.includes('09198675179'));
  assert.ok(readme.includes('forog1980-star/Shirini'));
  assert.ok(readme.includes('1.0.0'));
  assert.ok(readme.includes('۲۵ دسامبر ۲۰۲۶'));
  assert.ok(readme.includes('Decimal.js'));
  assert.ok(readme.includes('IndexedDB'));
  assert.ok(readme.includes('پایان محیط آزمایشی و شروع کار واقعی'));
});

test('UI ergonomics: compact Orders & Materials tables with detail modals, 3-column Dashboard strip, and distinct Guide/About colors', () => {
  const dashSrc = fs.readFileSync(path.resolve('src/modules/dashboard/DashboardPage.tsx'), 'utf8');
  const ordersSrc = fs.readFileSync(path.resolve('src/modules/orders/OrdersPage.tsx'), 'utf8');
  const materialsSrc = fs.readFileSync(path.resolve('src/modules/materials/MaterialsPage.tsx'), 'utf8');
  const appShellSrc = fs.readFileSync(path.resolve('src/layouts/AppShell.tsx'), 'utf8');

  // 3-column quick-action layout in both empty and populated Dashboard views
  assert.ok(dashSrc.includes('sm:grid-cols-3'));

  // Orders list: compact 3-column (شماره، مشتری، اقلام سفارش) with click-to-open detail Dialog
  assert.ok(ordersSrc.includes('اقلام سفارش'));
  assert.ok(ordersSrc.includes('table-fixed'));
  assert.ok(ordersSrc.includes('setSelectedOrderId(o.id)'));

  // Materials list: compact 3-column (نام ماده، موجودی فعلی، وضعیت) with click-to-open detail Dialog
  assert.ok(materialsSrc.includes('setSelectedMaterialId(m.id)'));
  assert.ok(materialsSrc.includes('جزئیات ماده اولیه:'));
  assert.ok(materialsSrc.includes('table-fixed'));

  // Independent button colors for Guide and About in AppShell
  assert.ok(appShellSrc.includes('#164A3E'));
  assert.ok(appShellSrc.includes('#28345E'));
});

test('Default admin password 0000 works out of the box on fresh install and main UI hides واقعى / installed / post-demo clutter', async () => {
  clearMemoryStoresForTests();
  const repo = new WorkshopRepository(WorkspaceMode.REAL);
  const { settings } = await repo.loadAll();

  assert.ok(settings.adminPasswordHash && settings.adminPasswordSalt);
  const { authenticateWorkshopUser } = await import('../src/services/rbacService.ts');

  const okBlank = await authenticateWorkshopUser({ settings, password: '0000', username: '' });
  assert.equal(okBlank.ok, true);
  assert.equal(okBlank.session?.role, 'ADMIN');

  const okPersian = await authenticateWorkshopUser({ settings, password: '۰۰۰۰', username: 'admin' });
  assert.equal(okPersian.ok, true);
  assert.equal(okPersian.session?.role, 'ADMIN');

  const bad = await authenticateWorkshopUser({ settings, password: '9999', username: 'admin' });
  assert.equal(bad.ok, false);

  // Also works even before loadAll hashes password into settings
  const rawRes = await authenticateWorkshopUser({
    settings: createDefaultSettings(),
    password: '0000',
    username: '',
  });
  assert.equal(rawRes.ok, true);

  // Main screens must not show redundant "محیط واقعی" / "داده واقعی" phrases
  const dashSrc = fs.readFileSync(path.resolve('src/modules/dashboard/DashboardPage.tsx'), 'utf8');
  const appShellSrc = fs.readFileSync(path.resolve('src/layouts/AppShell.tsx'), 'utf8');
  const authGateSrc = fs.readFileSync(path.resolve('src/modules/auth/AuthGate.tsx'), 'utf8');
  const settingsSrc = fs.readFileSync(path.resolve('src/modules/settings/SettingsPage.tsx'), 'utf8');
  const pwaSrc = fs.readFileSync(path.resolve('src/components/PWAControls.tsx'), 'utf8');

  assert.equal(/داده واقعی|محیط واقعی/.test(dashSrc), false);
  assert.equal(/داده واقعی|محیط واقعی/.test(appShellSrc), false);
  assert.equal(/داده واقعی|محیط واقعی/.test(authGateSrc), false);

  // Install sections hide when installed (`isInstalled`) and End-Demo card hides when `demoPermanentlyEnded`
  assert.ok(pwaSrc.includes('if (isInstalled) return null;'));
  assert.ok(settingsSrc.includes('{!isInstalled && ('));
  assert.ok(settingsSrc.includes('{!demoPermanentlyEnded && ('));

  clearMemoryStoresForTests();
});


