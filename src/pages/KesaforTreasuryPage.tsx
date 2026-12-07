import { useMemo, useState } from 'react'
import { Landmark } from 'lucide-react'
import { usePlatform } from '../store/PlatformContext'
import {
  computeCashPosition,
  computeTreasuryAlerts,
  generateTreasuryForecast,
} from '../services/accountingEngine'
import type { TreasuryHorizonDays } from '../types/financial'
import { Badge } from '../components/ui/Badge'
import { KesaforOverviewTab } from '../components/kesafor/KesaforOverviewTab'
import { KesaforForecastTab } from '../components/kesafor/KesaforForecastTab'
import { KesaforScenariosTab } from '../components/kesafor/KesaforScenariosTab'
import { KesaforCalendarTab } from '../components/kesafor/KesaforCalendarTab'
import { KesaforTransfersTab } from '../components/kesafor/KesaforTransfersTab'
import { KesaforFXTab } from '../components/kesafor/KesaforFXTab'
import { KesaforIntelligenceTab } from '../components/kesafor/KesaforIntelligenceTab'
import { KesaforReportsTab } from '../components/kesafor/KesaforReportsTab'

type KesaforTab =
  | 'overview'
  | 'forecast'
  | 'scenarios'
  | 'calendar'
  | 'transfers'
  | 'fx'
  | 'intelligence'
  | 'reports'

const KESAFOR_TABS: Array<{ id: KesaforTab; label: string }> = [
  { id: 'overview', label: 'Treasury Overview' },
  { id: 'forecast', label: 'Cash & Forecasting' },
  { id: 'scenarios', label: 'Scenario Modelling' },
  { id: 'calendar', label: 'Payment Calendar' },
  { id: 'transfers', label: 'Transfers & Concentration' },
  { id: 'fx', label: 'FX Management' },
  { id: 'intelligence', label: 'KESAFOR Intelligence' },
  { id: 'reports', label: 'Treasury Reports' },
]

export function KesaforTreasuryPage() {
  const { state } = usePlatform()
  const [subTab, setSubTab] = useState<KesaforTab>('overview')
  const [horizon, setHorizon] = useState<TreasuryHorizonDays>(30)

  const cur = state.displayCurrency

  const cashPos = useMemo(
    () =>
      computeCashPosition(
        state.bankAccounts,
        state.customerInvoices,
        state.supplierInvoices,
        cur,
      ),
    [state.bankAccounts, state.customerInvoices, state.supplierInvoices, cur],
  )

  const baseForecast = useMemo(
    () =>
      generateTreasuryForecast(
        cashPos,
        horizon,
        'Base',
        state.customerInvoices,
        state.supplierInvoices,
      ),
    [cashPos, horizon, state.customerInvoices, state.supplierInvoices],
  )

  const alerts = useMemo(
    () =>
      computeTreasuryAlerts(
        cashPos,
        baseForecast,
        state.bankAccounts,
        state.supplierInvoices,
        state.bankTransactions,
        cur,
      ),
    [cashPos, baseForecast, state.bankAccounts, state.supplierInvoices, state.bankTransactions, cur],
  )

  return (
    <div className="space-y-6">
      {/* KESAFOR Ai Branded Workspace Header */}
      <div className="no-print rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-[#0A1628] via-[#0F233D] to-[#0A2E2B] p-6 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30">
              <Landmark className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold tracking-tight">KESAFOR Ai</h2>
                <Badge variant="emerald">Treasury Workspace</Badge>
                <Badge variant="amber">Simulated Banking &amp; FX</Badge>
              </div>
              <p className="mt-0.5 text-xs text-slate-300">
                Integrated cash positioning, multi-horizon forecasting, scenario planning, payment calendar &amp; FX risk inside OTZAR Ai.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>Synced with OTZAR GL, AP, AR &amp; Banking</span>
          </div>
        </div>

        {/* KESAFOR Sub-Navigation */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
          {KESAFOR_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                subTab === t.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-white/10 text-slate-200 hover:bg-white/15'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'overview' && (
        <KesaforOverviewTab cashPos={cashPos} forecast={baseForecast} alerts={alerts} />
      )}
      {subTab === 'forecast' && (
        <KesaforForecastTab
          cashPos={cashPos}
          horizon={horizon}
          setHorizon={setHorizon}
          forecast={baseForecast}
        />
      )}
      {subTab === 'scenarios' && (
        <KesaforScenariosTab cashPos={cashPos} horizon={horizon} />
      )}
      {subTab === 'calendar' && <KesaforCalendarTab />}
      {subTab === 'transfers' && <KesaforTransfersTab cashPos={cashPos} />}
      {subTab === 'fx' && <KesaforFXTab />}
      {subTab === 'intelligence' && (
        <KesaforIntelligenceTab
          cashPos={cashPos}
          forecast={baseForecast}
          onNavigateTab={(tab) => setSubTab(tab)}
        />
      )}
      {subTab === 'reports' && (
        <KesaforReportsTab cashPos={cashPos} forecast={baseForecast} />
      )}
    </div>
  )
}
