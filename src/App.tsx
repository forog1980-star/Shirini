import React from 'react';
import { WorkshopProvider, useWorkshop } from './app/WorkshopContext.tsx';
import { AppShell } from './layouts/AppShell.tsx';
import { AuthGate } from './modules/auth/AuthGate.tsx';
import { DashboardPage } from './modules/dashboard/DashboardPage.tsx';
import { OrdersPage } from './modules/orders/OrdersPage.tsx';
import { CustomersPage } from './modules/customers/CustomersPage.tsx';
import { ProductsPage } from './modules/products/ProductsPage.tsx';
import { MaterialsPage } from './modules/materials/MaterialsPage.tsx';
import { PurchasesPage } from './modules/purchases/PurchasesPage.tsx';
import { CostingPage } from './modules/costing/CostingPage.tsx';
import { PricingPage } from './modules/pricing/PricingPage.tsx';
import { ExpensesPage } from './modules/expenses/ExpensesPage.tsx';
import { PaymentsPage } from './modules/payments/PaymentsPage.tsx';
import { ReportsPage } from './modules/reports/ReportsPage.tsx';
import { StimulsoftExcelPage } from './modules/exports/index.ts';
import { SettingsPage } from './modules/settings/SettingsPage.tsx';
import { AboutPage } from './modules/about/index.ts';
import { GuidePage } from './modules/guide/index.ts';

const ModuleRouter: React.FC = () => {
  const { activeModule, setActiveModule } = useWorkshop();

  switch (activeModule) {
    case 'dashboard':
      return <DashboardPage />;
    case 'orders':
      return <OrdersPage />;
    case 'customers':
      return <CustomersPage />;
    case 'products':
      return <ProductsPage />;
    case 'materials':
      return <MaterialsPage />;
    case 'purchases':
      return <PurchasesPage />;
    case 'costing':
      return <CostingPage />;
    case 'pricing':
      return <PricingPage />;
    case 'expenses':
      return <ExpensesPage />;
    case 'payments':
      return <PaymentsPage />;
    case 'reports':
      return <ReportsPage />;
    case 'exports':
      return <StimulsoftExcelPage />;
    case 'settings':
      return <SettingsPage />;
    case 'guide':
      return <GuidePage onNavigate={setActiveModule} />;
    case 'about':
      return <AboutPage />;
    default:
      return <DashboardPage />;
  }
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
