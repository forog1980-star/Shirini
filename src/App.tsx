import React, { Suspense, lazy } from 'react';
import { WorkshopProvider, useWorkshop } from './app/WorkshopContext.tsx';
import { AppShell } from './layouts/AppShell.tsx';
import { AuthGate } from './modules/auth/AuthGate.tsx';

const DashboardPage = lazy(() =>
  import('./modules/dashboard/DashboardPage.tsx').then((m) => ({ default: m.DashboardPage }))
);
const OrdersPage = lazy(() =>
  import('./modules/orders/OrdersPage.tsx').then((m) => ({ default: m.OrdersPage }))
);
const CustomersPage = lazy(() =>
  import('./modules/customers/CustomersPage.tsx').then((m) => ({ default: m.CustomersPage }))
);
const ProductsPage = lazy(() =>
  import('./modules/products/ProductsPage.tsx').then((m) => ({ default: m.ProductsPage }))
);
const MaterialsPage = lazy(() =>
  import('./modules/materials/MaterialsPage.tsx').then((m) => ({ default: m.MaterialsPage }))
);
const PurchasesPage = lazy(() =>
  import('./modules/purchases/PurchasesPage.tsx').then((m) => ({ default: m.PurchasesPage }))
);
const CostingPage = lazy(() =>
  import('./modules/costing/CostingPage.tsx').then((m) => ({ default: m.CostingPage }))
);
const PricingPage = lazy(() =>
  import('./modules/pricing/PricingPage.tsx').then((m) => ({ default: m.PricingPage }))
);
const ExpensesPage = lazy(() =>
  import('./modules/expenses/ExpensesPage.tsx').then((m) => ({ default: m.ExpensesPage }))
);
const PaymentsPage = lazy(() =>
  import('./modules/payments/PaymentsPage.tsx').then((m) => ({ default: m.PaymentsPage }))
);
const ReportsPage = lazy(() =>
  import('./modules/reports/ReportsPage.tsx').then((m) => ({ default: m.ReportsPage }))
);
const SettingsPage = lazy(() =>
  import('./modules/settings/SettingsPage.tsx').then((m) => ({ default: m.SettingsPage }))
);
const AboutPage = lazy(() =>
  import('./modules/about/index.ts').then((m) => ({ default: m.AboutPage }))
);
const GuidePage = lazy(() =>
  import('./modules/guide/index.ts').then((m) => ({ default: m.GuidePage }))
);

const ModuleLoadingFallback: React.FC = () => (
  <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-6 text-center text-xs text-[#7C6556]">
    در حال بارگذاری بخش...
  </div>
);

const ModuleRouter: React.FC = () => {
  const { activeModule, setActiveModule, canAccess } = useWorkshop();

  if (!canAccess(activeModule)) {
    return (
      <div className="rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] p-6 text-center space-y-2.5 max-w-md mx-auto mt-6">
        <h2 className="text-sm font-bold text-[#3D2417]">محدودیت سطح دسترسی</h2>
        <p className="text-xs text-[#5C4334] leading-relaxed">
          حساب کاربری شما اجازه دسترسی به این بخش را ندارد. برای تغییر سطح دسترسی با مدیر کارگاه هماهنگ کنید.
        </p>
        <button
          type="button"
          onClick={() => setActiveModule('dashboard')}
          className="rounded-xs bg-[#3D2417] px-4 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221]"
        >
          بازگشت به داشبورد
        </button>
      </div>
    );
  }

  let content: React.ReactNode;
  switch (activeModule) {
    case 'dashboard':
      content = <DashboardPage />;
      break;
    case 'orders':
      content = <OrdersPage />;
      break;
    case 'customers':
      content = <CustomersPage />;
      break;
    case 'products':
      content = <ProductsPage />;
      break;
    case 'materials':
      content = <MaterialsPage />;
      break;
    case 'purchases':
      content = <PurchasesPage />;
      break;
    case 'costing':
      content = <CostingPage />;
      break;
    case 'pricing':
      content = <PricingPage />;
      break;
    case 'expenses':
      content = <ExpensesPage />;
      break;
    case 'payments':
      content = <PaymentsPage />;
      break;
    case 'reports':
      content = <ReportsPage />;
      break;
    case 'exports':
      content = <ReportsPage initialSection="excel" />;
      break;
    case 'settings':
      content = <SettingsPage />;
      break;
    case 'guide':
      content = <GuidePage onNavigate={setActiveModule} />;
      break;
    case 'about':
      content = <AboutPage />;
      break;
    default:
      content = <DashboardPage />;
  }

  return <Suspense fallback={<ModuleLoadingFallback />}>{content}</Suspense>;
};

export default function App() {
  return (
    <WorkshopProvider>
      <AuthGate>
        <AppShell>
          <ModuleRouter />
        </AppShell>
      </AuthGate>
    </WorkshopProvider>
  );
}
