import { useState } from 'react'
import { ArrowLeftRight, Building2, CheckCircle2, FileSpreadsheet, Plus } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import type { CurrencyCode } from '../../types/financial'
import { formatMoney, toCents } from '../../utils/money'
import { Badge, statusVariant } from '../ui/Badge'
import { Card } from '../ui/Card'
import { Modal } from '../ui/Modal'

export function GovernanceEntitiesTab() {
  const {
    state,
    switchCompany,
    createEntity,
    updateEntity,
    createIntercompanyTx,
    matchIntercompanyTx,
    proposeIntercompanyJournal,
  } = usePlatform()

  const [entModalOpen, setEntModalOpen] = useState(false)
  const [eCode, setECode] = useState('')
  const [eName, setEName] = useState('')
  const [eCountry, setECountry] = useState('United Kingdom')
  const [eCurrency, setECurrency] = useState<CurrencyCode>('GBP')
  const [eType, setEType] = useState<'Subsidiary' | 'BusinessUnit' | 'Branch'>('Subsidiary')

  const [icModalOpen, setIcModalOpen] = useState(false)
  const [icFrom, setIcFrom] = useState(state.companies[0]?.id ?? '')
  const [icTo, setIcTo] = useState(state.companies[1]?.id ?? '')
  const [icAmount, setIcAmount] = useState('50000.00')
  const [icDesc, setIcDesc] = useState('Intercompany shared services allocation')

  const handleCreateEntity = (e: React.FormEvent) => {
    e.preventDefault()
    if (!eName.trim()) return
    createEntity({
      code: eCode.trim() || `ENT-${state.companies.length + 1}`,
      name: eName.trim(),
      legalName: eName.trim(),
      taxId: 'PENDING-TAX-ID',
      fiscalYearStartMonth: 1,
      baseCurrency: eCurrency,
      supportedCurrencies: [eCurrency, 'USD'],
      country: eCountry,
      industry: 'Regional Operations',
      address: eCountry,
      taxRatePct: 0,
      entityType: eType,
      parentEntityId: state.companies[0]?.id,
      active: true,
      reportingStatus: 'Consolidated',
    })
    setEName('')
    setECode('')
    setEntModalOpen(false)
  }

  const handleCreateIC = (e: React.FormEvent) => {
    e.preventDefault()
    if (icFrom === icTo) return
    const fromEnt = state.companies.find((c) => c.id === icFrom)
    createIntercompanyTx({
      reference: `IC-2026-${String((state.intercompanyTransactions?.length ?? 0) + 1).padStart(3, '0')}`,
      date: '2026-12-07',
      fromEntityId: icFrom,
      toEntityId: icTo,
      amountCents: toCents(icAmount),
      currency: fromEnt?.baseCurrency ?? 'USD',
      description: icDesc,
    })
    setIcModalOpen(false)
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200">
        <strong>Multi-Entity Prototype Scope:</strong> Entities share the prototype ledger sandbox with entity metadata &amp; intercompany links. Full database-level tenant isolation is reserved for Phase 6.
      </div>

      {/* Organizational Hierarchy */}
      <Card
        title={`Legal Entities & Hierarchy (${state.companies.length})`}
        subtitle="Parent company, subsidiaries, and reporting status"
        action={
          <button
            type="button"
            onClick={() => setEntModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-3.5 w-3.5" /> Add Entity
          </button>
        }
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {state.companies.map((c) => {
            const isActiveEntity = c.id === state.activeCompanyId
            return (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
                <div className={c.parentEntityId ? 'pl-5' : ''}>
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-emerald-600" />
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{c.name}</span>
                    <Badge variant="neutral">{c.code ?? 'ENT'}</Badge>
                    <Badge variant="sky">{c.entityType ?? 'Entity'}</Badge>
                    {isActiveEntity && <Badge variant="emerald">Active Context</Badge>}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {c.country} • Base: {c.baseCurrency} • Tax ID: {c.taxId} • Status: {c.reportingStatus ?? 'Consolidated'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {!isActiveEntity && (
                    <button
                      type="button"
                      onClick={() => switchCompany(c.id)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700"
                    >
                      Switch To
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => updateEntity(c.id, { active: c.active === false, reportingStatus: c.active === false ? 'Consolidated' : 'Inactive' })}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium dark:border-slate-700"
                  >
                    {c.active !== false ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      {/* Intercompany Management */}
      <Card
        title="Intercompany Transactions & Matching"
        subtitle="Entity-to-entity allocations, matching status, and balanced IC journal proposals"
        action={
          <button
            type="button"
            onClick={() => setIcModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" /> New Intercompany Tx
          </button>
        }
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {(state.intercompanyTransactions ?? []).map((ic) => {
            const fromEnt = state.companies.find((c) => c.id === ic.fromEntityId)
            const toEnt = state.companies.find((c) => c.id === ic.toEntityId)
            return (
              <div key={ic.id} className="flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num font-semibold">{ic.reference}</span>
                    <span>{fromEnt?.code ?? ic.fromEntityId} → {toEnt?.code ?? ic.toEntityId}</span>
                    <Badge variant={statusVariant(ic.matchingStatus)}>{ic.matchingStatus}</Badge>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {ic.date} • {ic.description}
                    {ic.counterpartRef ? ` • Counterpart: ${ic.counterpartRef}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono-num font-bold">{formatMoney(ic.amountCents, ic.currency)}</span>
                  {ic.matchingStatus !== 'Matched' && (
                    <button
                      type="button"
                      onClick={() => matchIntercompanyTx(ic.id, `CP-${ic.reference}`)}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                    >
                      <CheckCircle2 className="mr-1 inline h-3 w-3" />Match Pair
                    </button>
                  )}
                  {!ic.proposedJournalId && (
                    <button
                      type="button"
                      onClick={() => proposeIntercompanyJournal(ic.id)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium dark:border-slate-700"
                    >
                      <FileSpreadsheet className="mr-1 inline h-3 w-3" />Propose IC Journal
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      {/* Create Entity Modal */}
      <Modal open={entModalOpen} onClose={() => setEntModalOpen(false)} title="Create Legal Entity">
        <form onSubmit={handleCreateEntity} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Entity Code</label>
              <input required value={eCode} onChange={(e) => setECode(e.target.value)} placeholder="e.g. ENT-UK-01" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Entity Type</label>
              <select value={eType} onChange={(e) => setEType(e.target.value as 'Subsidiary' | 'BusinessUnit' | 'Branch')} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <option value="Subsidiary">Subsidiary</option>
                <option value="BusinessUnit">Business Unit</option>
                <option value="Branch">Branch</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium">Legal Entity Name</label>
            <input required value={eName} onChange={(e) => setEName(e.target.value)} placeholder="e.g. Meridian UK Ltd." className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Country</label>
              <input value={eCountry} onChange={(e) => setECountry(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Base Currency</label>
              <select value={eCurrency} onChange={(e) => setECurrency(e.target.value as CurrencyCode)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="SGD">SGD</option>
                <option value="AED">AED</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEntModalOpen(false)} className="rounded-xl border px-4 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Create Entity</button>
          </div>
        </form>
      </Modal>

      {/* Create Intercompany Tx Modal */}
      <Modal open={icModalOpen} onClose={() => setIcModalOpen(false)} title="Create Intercompany Transaction">
        <form onSubmit={handleCreateIC} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">From Entity</label>
              <select value={icFrom} onChange={(e) => setIcFrom(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                {state.companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">To Entity</label>
              <select value={icTo} onChange={(e) => setIcTo(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                {state.companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium">Amount</label>
            <input type="number" step="0.01" value={icAmount} onChange={(e) => setIcAmount(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Description</label>
            <input required value={icDesc} onChange={(e) => setIcDesc(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setIcModalOpen(false)} className="rounded-xl border px-4 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Create Transaction</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
