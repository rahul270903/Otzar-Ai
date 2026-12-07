import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { PlatformProvider } from './store/PlatformContext'
import { PosProvider } from './store/PosContext'
import { AppShell } from './components/layout/AppShell'

const PosTerminalPage = lazy(() => import('./pages/pos/PosTerminalPage').then((m) => ({ default: m.PosTerminalPage })))
const PosProductsPage = lazy(() => import('./pages/pos/PosProductsPage').then((m) => ({ default: m.PosProductsPage })))
const PosInventoryPage = lazy(() => import('./pages/pos/PosInventoryPage').then((m) => ({ default: m.PosInventoryPage })))
const PosSalesPage = lazy(() => import('./pages/pos/PosSalesPage').then((m) => ({ default: m.PosSalesPage })))
const PosCustomersPage = lazy(() => import('./pages/pos/PosCustomersPage').then((m) => ({ default: m.PosCustomersPage })))
const PosStoresPage = lazy(() => import('./pages/pos/PosStoresPage').then((m) => ({ default: m.PosStoresPage })))
const PosCashPage = lazy(() => import('./pages/pos/PosCashPage').then((m) => ({ default: m.PosCashPage })))
const PosAnalyticsPage = lazy(() => import('./pages/pos/PosAnalyticsPage').then((m) => ({ default: m.PosAnalyticsPage })))

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const GeneralLedgerPage = lazy(() => import('./pages/GeneralLedgerPage').then((m) => ({ default: m.GeneralLedgerPage })))
const AccountsPayablePage = lazy(() => import('./pages/AccountsPayablePage').then((m) => ({ default: m.AccountsPayablePage })))
const AccountsReceivablePage = lazy(() => import('./pages/AccountsReceivablePage').then((m) => ({ default: m.AccountsReceivablePage })))
const BankingPage = lazy(() => import('./pages/BankingPage').then((m) => ({ default: m.BankingPage })))
const KesaforTreasuryPage = lazy(() => import('./pages/KesaforTreasuryPage').then((m) => ({ default: m.KesaforTreasuryPage })))
const AIIntelligencePage = lazy(() => import('./pages/AIIntelligencePage').then((m) => ({ default: m.AIIntelligencePage })))
const ReportingPage = lazy(() => import('./pages/ReportingPage').then((m) => ({ default: m.ReportingPage })))
const GovernancePage = lazy(() => import('./pages/GovernancePage').then((m) => ({ default: m.GovernancePage })))
const IntegrationsPage = lazy(() => import('./pages/IntegrationsPage').then((m) => ({ default: m.IntegrationsPage })))
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })))

export function App() {
  return (
    <PlatformProvider>
      <PosProvider>
        <BrowserRouter>
          <AppShell>
            <Suspense fallback={<div className="p-6 text-xs text-slate-500">Loading workspace...</div>}>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/gl" element={<GeneralLedgerPage />} />
                <Route path="/ap" element={<AccountsPayablePage />} />
                <Route path="/ar" element={<AccountsReceivablePage />} />
                <Route path="/banking" element={<BankingPage />} />
                <Route path="/kesafor" element={<KesaforTreasuryPage />} />
                <Route path="/pos" element={<PosTerminalPage />} />
                <Route path="/pos/products" element={<PosProductsPage />} />
                <Route path="/pos/inventory" element={<PosInventoryPage />} />
                <Route path="/pos/sales" element={<PosSalesPage />} />
                <Route path="/pos/customers" element={<PosCustomersPage />} />
                <Route path="/pos/stores" element={<PosStoresPage />} />
                <Route path="/pos/cash" element={<PosCashPage />} />
                <Route path="/pos/analytics" element={<PosAnalyticsPage />} />
                <Route path="/ai" element={<AIIntelligencePage />} />
                <Route path="/reporting" element={<ReportingPage />} />
                <Route path="/governance" element={<GovernancePage />} />
                <Route path="/integrations" element={<IntegrationsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </AppShell>
        </BrowserRouter>
      </PosProvider>
    </PlatformProvider>
  )
}

export default App
