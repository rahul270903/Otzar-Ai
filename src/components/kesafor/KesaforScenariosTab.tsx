import { useMemo, useState } from 'react'
import {
  Line,
  LineChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import { generateTreasuryForecast } from '../../services/accountingEngine'
import type { CashPosition, TreasuryHorizonDays, TreasuryScenario } from '../../types/financial'
import { formatMoney, fromCents, subCents, toCents } from '../../utils/money'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'

export function KesaforScenariosTab({
  cashPos,
  horizon,
}: {
  cashPos: CashPosition
  horizon: TreasuryHorizonDays
}) {
  const { state, saveTreasuryScenario, deleteTreasuryScenario } = usePlatform()
  const cur = state.displayCurrency
  const scenarios = state.treasuryScenarios ?? []

  const [selectedId, setSelectedId] = useState<string>(scenarios[0]?.id ?? 'sc-base')
  const [name, setName] = useState('Custom Liquidity Stress')
  const [inflowPct, setInflowPct] = useState('85')
  const [outflowPct, setOutflowPct] = useState('115')
  const [delayDays, setDelayDays] = useState('10')
  const [extraOpex, setExtraOpex] = useState('50000.00')
  const [capex, setCapex] = useState('0.00')
  const [funding, setFunding] = useState('0.00')

  const baseScenario = scenarios.find((s) => s.id === 'sc-base') ?? scenarios[0]
  const activeScenario: TreasuryScenario =
    scenarios.find((s) => s.id === selectedId) ?? baseScenario

  const baseForecast = useMemo(
    () =>
      generateTreasuryForecast(
        cashPos,
        horizon,
        baseScenario ?? 'Base',
        state.customerInvoices,
        state.supplierInvoices,
      ),
    [cashPos, horizon, baseScenario, state.customerInvoices, state.supplierInvoices],
  )

  const activeForecast = useMemo(
    () =>
      generateTreasuryForecast(
        cashPos,
        horizon,
        activeScenario ?? 'Base',
        state.customerInvoices,
        state.supplierInvoices,
      ),
    [cashPos, horizon, activeScenario, state.customerInvoices, state.supplierInvoices],
  )

  const comparisonChart = useMemo(
    () =>
      baseForecast.points.map((bp, i) => ({
        label: bp.label,
        base: Math.round(fromCents(bp.closingCents)),
        scenario: Math.round(fromCents(activeForecast.points[i]?.closingCents ?? bp.closingCents)),
      })),
    [baseForecast, activeForecast],
  )

  const handleSaveCustom = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    saveTreasuryScenario({
      name: name.trim(),
      description: `Inflow ${inflowPct}% • Outflow ${outflowPct}% • Delay +${delayDays}d`,
      inflowMultiplierPct: Number(inflowPct) || 100,
      outflowMultiplierPct: Number(outflowPct) || 100,
      collectionDelayDays: Number(delayDays) || 0,
      extraOpexCents: toCents(extraOpex),
      capexCents: toCents(capex),
      extraFundingCents: toCents(funding),
    })
  }

  const resetInputs = () => {
    setName('Custom Liquidity Stress')
    setInflowPct('100')
    setOutflowPct('100')
    setDelayDays('0')
    setExtraOpex('0.00')
    setCapex('0.00')
    setFunding('0.00')
  }

  const deltaVsBase = subCents(activeForecast.endingCashCents, baseForecast.endingCashCents)

  return (
    <div className="space-y-6">
      {/* Scenario Selector & Comparison */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card title="Saved & Preset Scenarios" subtitle="Does not alter actual OTZAR ledger balances">
          <div className="space-y-2">
            {scenarios.map((sc) => (
              <div
                key={sc.id}
                onClick={() => setSelectedId(sc.id)}
                className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-xs transition-all ${
                  selectedId === sc.id
                    ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30'
                    : 'border-slate-200 hover:border-slate-300 dark:border-slate-800'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2 font-semibold">
                    <span>{sc.name}</span>
                    {sc.isPreset && <Badge variant="neutral">Preset</Badge>}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">{sc.description}</p>
                </div>
                {!sc.isPreset && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      deleteTreasuryScenario(sc.id)
                    }}
                    className="text-slate-400 hover:text-rose-500"
                    aria-label="Delete scenario"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>

        <Card
          title={`Scenario Comparison: ${activeScenario?.name ?? 'Base'} vs. Base Case`}
          subtitle={`${horizon}-Day Horizon (${cur})`}
          className="lg:col-span-2"
        >
          <div className="mb-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs sm:grid-cols-4 dark:bg-slate-800/60">
            <div>
              <span className="text-slate-500">Projected Ending</span>
              <div className="mt-0.5 font-mono-num font-bold">{formatMoney(activeForecast.endingCashCents, cur)}</div>
            </div>
            <div>
              <span className="text-slate-500">Lowest Cash</span>
              <div className="mt-0.5 font-mono-num font-bold">{formatMoney(activeForecast.minCashCents, cur)}</div>
            </div>
            <div>
              <span className="text-slate-500">Variance vs. Base</span>
              <div className={`mt-0.5 font-mono-num font-bold ${deltaVsBase >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {formatMoney(deltaVsBase, cur, { showSign: true })}
              </div>
            </div>
            <div>
              <span className="text-slate-500">Funding Required</span>
              <div className="mt-0.5 font-mono-num font-bold text-amber-600">
                {activeForecast.liquidityGapCents > 0 ? formatMoney(activeForecast.liquidityGapCents, cur) : 'None'}
              </div>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={comparisonChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Line type="monotone" dataKey="base" name="Base Case" stroke="#64748b" strokeWidth={2} strokeDasharray="4 4" />
                <Line type="monotone" dataKey="scenario" name={activeScenario?.name ?? 'Scenario'} stroke="#059669" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Create Custom Scenario Form */}
      <Card title="Build & Save Custom What-If Scenario" subtitle="Test delayed collections, unexpected OpEx, CapEx, or additional funding">
        <form onSubmit={handleSaveCustom} className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block font-medium">Scenario Name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Inflow Multiplier (%)</label>
            <input type="number" value={inflowPct} onChange={(e) => setInflowPct(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Outflow Multiplier (%)</label>
            <input type="number" value={outflowPct} onChange={(e) => setOutflowPct(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Collection Delay (Days)</label>
            <input type="number" value={delayDays} onChange={(e) => setDelayDays(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Unexpected OpEx ({cur})</label>
            <input type="number" step="0.01" value={extraOpex} onChange={(e) => setExtraOpex(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">CapEx Outflow ({cur})</label>
            <input type="number" step="0.01" value={capex} onChange={(e) => setCapex(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Additional Funding ({cur})</label>
            <input type="number" step="0.01" value={funding} onChange={(e) => setFunding(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="flex items-end gap-2">
            <button type="button" onClick={resetInputs} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 font-medium dark:border-slate-700">
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
            <button type="submit" className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
              <Plus className="h-3.5 w-3.5" /> Save Scenario
            </button>
          </div>
        </form>
      </Card>
    </div>
  )
}
