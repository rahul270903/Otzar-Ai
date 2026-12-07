import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Landmark,
  Link2,
  Plus,
  Search,
  Upload,
} from 'lucide-react'
import { usePlatform } from '../store/PlatformContext'
import type { BankTransaction, CurrencyCode } from '../types/financial'
import { addCents, formatMoney, fromCents, subCents, toCents } from '../utils/money'
import { Badge, statusVariant } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { Modal } from '../components/ui/Modal'

const SAMPLE_CSV = `date,description,reference,amount
2026-12-07,VELTRIX CLOUD CORP ACH RECEIPT,ACH-VLT-1044,45000.00
2026-12-07,BAKER & STERLING LLP WIRE,WIRE-BS-8802,-92000.00
2026-12-07,STRIPE SETTLEMENT BATCH 1207,STRP-1207,18450.00`

export function BankingPage() {
  const {
    state,
    addBankAccount,
    createBankTransaction,
    updateBankTransactionCategory,
    importBankCSV,
    matchBankTransaction,
    groupMatchBankTransaction,
    completeReconciliation,
  } = usePlatform()

  const [tab, setTab] = useState<'transactions' | 'reconciliations'>('transactions')
  const [selectedBankId, setSelectedBankId] = useState<string>('ALL')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [search, setSearch] = useState('')

  // Add Bank Account Modal
  const [bankModalOpen, setBankModalOpen] = useState(false)
  const [bankName, setBankName] = useState('')
  const [bankInst, setBankInst] = useState('')
  const [bankMask, setBankMask] = useState('•••• 8810')
  const [bankCurrency, setBankCurrency] = useState<CurrencyCode>('USD')
  const [bankOpening, setBankOpening] = useState('100000.00')
  const [bankGlId, setBankGlId] = useState('acc-1010')

  // Create Demo Transaction Modal
  const [txModalOpen, setTxModalOpen] = useState(false)
  const [txBankId, setTxBankId] = useState(state.bankAccounts[0]?.id ?? '')
  const [txDate, setTxDate] = useState('2026-12-07')
  const [txDesc, setTxDesc] = useState('')
  const [txRef, setTxRef] = useState('')
  const [txType, setTxType] = useState<'Credit' | 'Debit'>('Credit')
  const [txAmount, setTxAmount] = useState('')
  const [txCategory, setTxCategory] = useState('Customer Receipt')

  // Import CSV Modal
  const [importOpen, setImportOpen] = useState(false)
  const [importBankId, setImportBankId] = useState(state.bankAccounts[0]?.id ?? '')
  const [csvText, setCsvText] = useState(SAMPLE_CSV)

  // Manual / Grouped Match Modal
  const [matchTarget, setMatchTarget] = useState<BankTransaction | null>(null)
  const [selectedMatches, setSelectedMatches] = useState<
    Array<{ entityType: 'CustomerInvoice' | 'SupplierInvoice' | 'Payment' | 'JournalEntry'; entityId: string }>
  >([])

  // Reconcile Modal
  const [recOpen, setRecOpen] = useState(false)
  const [recBankId, setRecBankId] = useState(state.bankAccounts[0]?.id ?? '')
  const [recStmtDate, setRecStmtDate] = useState('2026-12-07')
  const [recStmtBalance, setRecStmtBalance] = useState(
    fromCents(state.bankAccounts[0]?.bankBalanceCents ?? 0).toFixed(2),
  )
  const [recAdjAmount, setRecAdjAmount] = useState('0.00')
  const [recAdjReason, setRecAdjReason] = useState('')
  const [recNotes, setRecNotes] = useState('')

  // Detect possible duplicates by (bankAccountId + date + amountCents)
  const duplicateKeys = useMemo(() => {
    const counts = new Map<string, number>()
    for (const tx of state.bankTransactions) {
      const k = `${tx.bankAccountId}::${tx.date}::${tx.amountCents}`
      counts.set(k, (counts.get(k) ?? 0) + 1)
    }
    return new Set(Array.from(counts.entries()).filter(([, c]) => c > 1).map(([k]) => k))
  }, [state.bankTransactions])

  const filteredTxs = useMemo(() => {
    const q = search.trim().toLowerCase()
    return state.bankTransactions.filter((tx) => {
      if (selectedBankId !== 'ALL' && tx.bankAccountId !== selectedBankId) return false
      if (statusFilter !== 'ALL' && tx.status !== statusFilter) return false
      if (q && !tx.description.toLowerCase().includes(q) && !tx.reference.toLowerCase().includes(q)) return false
      return true
    })
  }, [state.bankTransactions, selectedBankId, statusFilter, search])

  // Running balance map when a single bank account is selected
  const runningBalanceByTxId = useMemo(() => {
    const map = new Map<string, number>()
    if (selectedBankId === 'ALL') return map
    const bank = state.bankAccounts.find((b) => b.id === selectedBankId)
    if (!bank) return map
    const chronological = state.bankTransactions
      .filter((t) => t.bankAccountId === selectedBankId)
      .sort((a, b) => a.date.localeCompare(b.date))
    let running = bank.openingBalanceCents ?? bank.bankBalanceCents
    for (const tx of chronological) {
      running = addCents(running, tx.amountCents)
      map.set(tx.id, running)
    }
    return map
  }, [selectedBankId, state.bankAccounts, state.bankTransactions])

  const recBank = state.bankAccounts.find((b) => b.id === recBankId)
  const recVariance = recBank ? subCents(toCents(recStmtBalance), recBank.ledgerBalanceCents) : 0
  const recNetVariance = subCents(recVariance, toCents(recAdjAmount))

  const handleAddBankAccount = (e: React.FormEvent) => {
    e.preventDefault()
    if (!bankName.trim() || !bankInst.trim()) return
    const openCents = toCents(bankOpening)
    addBankAccount({
      name: bankName.trim(),
      bankName: bankInst.trim(),
      accountNumberMasked: bankMask.trim() || '•••• 0000',
      routingOrSwift: 'SIMUS33',
      currency: bankCurrency,
      accountType: 'Operating',
      glAccountId: bankGlId,
      openingBalanceCents: openCents,
      ledgerBalanceCents: openCents,
      bankBalanceCents: openCents,
    })
    setBankName('')
    setBankInst('')
    setBankModalOpen(false)
  }

  const handleCreateDemoTx = (e: React.FormEvent) => {
    e.preventDefault()
    const absCents = toCents(txAmount)
    if (absCents <= 0) return
    const signedCents = txType === 'Credit' ? absCents : -absCents
    createBankTransaction({
      bankAccountId: txBankId,
      date: txDate,
      description: txDesc.trim() || 'Simulated Bank Transaction',
      reference: txRef.trim() || `SIM-${Date.now().toString().slice(-5)}`,
      amountCents: signedCents,
      type: txType,
      categoryHint: txCategory,
    })
    setTxDesc('')
    setTxRef('')
    setTxAmount('')
    setTxModalOpen(false)
  }

  const toggleGroupMatchItem = (
    entityType: 'CustomerInvoice' | 'SupplierInvoice' | 'Payment' | 'JournalEntry',
    entityId: string,
  ) => {
    setSelectedMatches((prev) => {
      const exists = prev.some((m) => m.entityType === entityType && m.entityId === entityId)
      if (exists) return prev.filter((m) => !(m.entityType === entityType && m.entityId === entityId))
      return [...prev, { entityType, entityId }]
    })
  }

  return (
    <div className="space-y-6">
      {/* Simulated Feed Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200">
        <div className="flex items-center gap-2">
          <Landmark className="h-4 w-4 text-sky-600" />
          <span>
            <strong>Simulated Banking Feed:</strong> Bank accounts, CSV imports, and matches operate on local demonstration data.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBankModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-50 dark:border-sky-800 dark:bg-slate-900 dark:text-sky-300"
          >
            <Plus className="h-3.5 w-3.5" /> Add Bank Account
          </button>
          <button
            type="button"
            onClick={() => setTxModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-50 dark:border-sky-800 dark:bg-slate-900 dark:text-sky-300"
          >
            <Plus className="h-3.5 w-3.5" /> Add Demo Tx
          </button>
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-50 dark:border-sky-800 dark:bg-slate-900 dark:text-sky-300"
          >
            <Upload className="h-3.5 w-3.5" /> Import CSV
          </button>
          <button
            type="button"
            onClick={() => {
              const b = state.bankAccounts.find((x) => x.id === selectedBankId) ?? state.bankAccounts[0]
              if (b) {
                setRecBankId(b.id)
                setRecStmtBalance(fromCents(b.bankBalanceCents).toFixed(2))
              }
              setRecAdjAmount('0.00')
              setRecAdjReason('')
              setRecOpen(true)
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <FileCheck2 className="h-3.5 w-3.5" /> Reconcile Account
          </button>
        </div>
      </div>

      {/* Bank Account Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {state.bankAccounts.map((bank) => {
          const diff = subCents(bank.bankBalanceCents, bank.ledgerBalanceCents)
          return (
            <button
              key={bank.id}
              type="button"
              onClick={() => setSelectedBankId(selectedBankId === bank.id ? 'ALL' : bank.id)}
              className={`rounded-xl border p-4 text-left transition-all ${
                selectedBankId === bank.id
                  ? 'border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-500/20 dark:bg-emerald-950/20'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{bank.name}</span>
                <Badge variant="neutral">{bank.currency}</Badge>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {bank.bankName} • {bank.accountNumberMasked}
              </div>
              <div className="mt-3 font-mono-num text-lg font-bold text-slate-900 dark:text-white">
                {formatMoney(bank.bankBalanceCents, bank.currency)}
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px]">
                <span className="text-slate-500">GL: {formatMoney(bank.ledgerBalanceCents, bank.currency)}</span>
                <span className={diff === 0 ? 'font-medium text-emerald-600' : 'font-medium text-amber-600'}>
                  {diff === 0 ? 'In Sync' : `Var: ${formatMoney(diff, bank.currency)}`}
                </span>
              </div>
            </button>
          )
        })}
      </div>

      {/* Tabs & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setTab('transactions')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
              tab === 'transactions' ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Bank Transactions ({filteredTxs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('reconciliations')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
              tab === 'reconciliations' ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Reconciliation History ({state.reconciliations.length})
          </button>
        </div>

        {tab === 'transactions' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search description or ref..."
                className="rounded-xl border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs dark:border-slate-800 dark:bg-slate-900"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-800 dark:bg-slate-900"
            >
              <option value="ALL">All Statuses</option>
              <option value="Unmatched">Unmatched</option>
              <option value="Matched">Matched</option>
              <option value="Reconciled">Reconciled</option>
              <option value="Flagged">Flagged</option>
            </select>
          </div>
        )}
      </div>

      {tab === 'transactions' && (
        <Card noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3.5">Date</th>
                  <th className="px-4 py-3.5">Description &amp; Category</th>
                  <th className="px-4 py-3.5">Match / AI Suggestion</th>
                  <th className="px-4 py-3.5 text-right">Amount</th>
                  {selectedBankId !== 'ALL' && <th className="px-4 py-3.5 text-right">Running Bal</th>}
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTxs.map((tx) => {
                  const bank = state.bankAccounts.find((b) => b.id === tx.bankAccountId)
                  const isDup = duplicateKeys.has(`${tx.bankAccountId}::${tx.date}::${tx.amountCents}`)
                  const runBal = runningBalanceByTxId.get(tx.id)
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3.5 whitespace-nowrap text-slate-500">{tx.date}</td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                          <span>{tx.description}</span>
                          {isDup && <Badge variant="amber">Possible Duplicate</Badge>}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                          <span>{bank?.name} • Ref: {tx.reference}</span>
                          <select
                            value={tx.categoryHint ?? ''}
                            onChange={(e) => updateBankTransactionCategory(tx.id, e.target.value)}
                            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] dark:border-slate-700 dark:bg-slate-800"
                          >
                            <option value="">Categorize...</option>
                            <option value="Customer Receipt">Customer Receipt</option>
                            <option value="Software & SaaS">Software &amp; SaaS</option>
                            <option value="Cloud Infrastructure">Cloud Infrastructure</option>
                            <option value="Payroll">Payroll</option>
                            <option value="Treasury Interest Income">Treasury Interest</option>
                            <option value="Unverified Wire">Unverified Wire</option>
                          </select>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        {tx.matchedEntityIds && tx.matchedEntityIds.length > 1 ? (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Grouped Match ({tx.matchedEntityIds.length} records)
                          </span>
                        ) : tx.matchedEntityId ? (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Linked: {tx.matchedEntityType} ({tx.matchedEntityId})
                          </span>
                        ) : tx.suggestedMatchLabel ? (
                          <span className="text-sky-700 dark:text-sky-400">
                            AI ({tx.suggestedConfidence}%): {tx.suggestedMatchLabel}
                          </span>
                        ) : tx.status === 'Flagged' ? (
                          <span className="inline-flex items-center gap-1 text-rose-600">
                            <AlertTriangle className="h-3.5 w-3.5" /> Anomaly Flagged
                          </span>
                        ) : (
                          <span className="text-slate-400">No automatic match</span>
                        )}
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right font-mono-num font-semibold ${
                          tx.amountCents >= 0 ? 'text-emerald-600' : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {formatMoney(tx.amountCents, bank?.currency ?? 'USD', { showSign: true })}
                      </td>
                      {selectedBankId !== 'ALL' && (
                        <td className="px-4 py-3.5 text-right font-mono-num text-slate-600 dark:text-slate-300">
                          {runBal !== undefined ? formatMoney(runBal, bank?.currency ?? 'USD') : '—'}
                        </td>
                      )}
                      <td className="px-4 py-3.5">
                        <Badge variant={statusVariant(tx.status)}>{tx.status}</Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {tx.status === 'Unmatched' && (
                          <div className="inline-flex gap-1.5">
                            {tx.suggestedMatchId && (
                              <button
                                type="button"
                                onClick={() =>
                                  matchBankTransaction(
                                    tx.id,
                                    tx.type === 'Credit' ? 'CustomerInvoice' : 'SupplierInvoice',
                                    tx.suggestedMatchId!,
                                  )
                                }
                                className="whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                <CheckCircle2 className="mr-1 inline h-3 w-3" />Accept Match
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setMatchTarget(tx)
                                setSelectedMatches([])
                              }}
                              className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 dark:border-slate-700"
                            >
                              <Link2 className="mr-1 inline h-3 w-3" />Match
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'reconciliations' && (
        <Card noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3.5">Statement Date</th>
                  <th className="px-4 py-3.5">Bank Account</th>
                  <th className="px-4 py-3.5 text-right">Statement Bal</th>
                  <th className="px-4 py-3.5 text-right">Ledger Bal</th>
                  <th className="px-4 py-3.5 text-right">Variance / Adj</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Completed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.reconciliations.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-3.5 text-slate-500">{r.statementDate}</td>
                    <td className="px-4 py-3.5 font-medium">{r.bankAccountName}</td>
                    <td className="px-4 py-3.5 text-right font-mono-num">{formatMoney(r.statementEndingBalanceCents)}</td>
                    <td className="px-4 py-3.5 text-right font-mono-num">{formatMoney(r.ledgerEndingBalanceCents)}</td>
                    <td className="px-4 py-3.5 text-right font-mono-num font-semibold">
                      {formatMoney(r.differenceCents)}
                      {r.adjustmentCents ? ` (Adj: ${formatMoney(r.adjustmentCents)})` : ''}
                    </td>
                    <td className="px-4 py-3.5"><Badge variant={statusVariant(r.status)}>{r.status}</Badge></td>
                    <td className="px-5 py-3.5 text-slate-500">{r.completedBy ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Add Bank Account Modal */}
      <Modal open={bankModalOpen} onClose={() => setBankModalOpen(false)} title="Add Simulated Bank Account">
        <form onSubmit={handleAddBankAccount} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Account Alias</label>
              <input required value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="e.g. Silicon Valley Operating" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Bank Institution</label>
              <input required value={bankInst} onChange={(e) => setBankInst(e.target.value)} placeholder="e.g. First Citizens Bank" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block font-medium">Masked #</label>
              <input value={bankMask} onChange={(e) => setBankMask(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Currency</label>
              <select value={bankCurrency} onChange={(e) => setBankCurrency(e.target.value as CurrencyCode)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="SGD">SGD</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Opening Balance</label>
              <input type="number" step="0.01" value={bankOpening} onChange={(e) => setBankOpening(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium">Linked GL Cash Account</label>
            <select value={bankGlId} onChange={(e) => setBankGlId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
              {state.accounts.filter((a) => a.type === 'Asset').map((a) => (
                <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBankModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 font-medium">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Add Account</button>
          </div>
        </form>
      </Modal>

      {/* Create Demo Bank Transaction Modal */}
      <Modal open={txModalOpen} onClose={() => setTxModalOpen(false)} title="Create Demonstration Bank Transaction">
        <form onSubmit={handleCreateDemoTx} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Bank Account</label>
              <select value={txBankId} onChange={(e) => setTxBankId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                {state.bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Date</label>
              <input type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium">Description</label>
            <input required value={txDesc} onChange={(e) => setTxDesc(e.target.value)} placeholder="e.g. APEX FREIGHT WIRE RECEIPT" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block font-medium">Reference</label>
              <input value={txRef} onChange={(e) => setTxRef(e.target.value)} placeholder="WIRE-1043" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Type</label>
              <select value={txType} onChange={(e) => setTxType(e.target.value as 'Credit' | 'Debit')} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <option value="Credit">Credit (Inflow)</option>
                <option value="Debit">Debit (Outflow)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Amount</label>
              <input required type="number" step="0.01" value={txAmount} onChange={(e) => setTxAmount(e.target.value)} placeholder="0.00" className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium">Category</label>
            <input value={txCategory} onChange={(e) => setTxCategory(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTxModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 font-medium">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Create Transaction</button>
          </div>
        </form>
      </Modal>

      {/* Import CSV Modal */}
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import Bank Transactions (Sample CSV)" subtitle="Duplicate references on the same date & amount are automatically skipped">
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Target Bank Account</label>
            <select value={importBankId} onChange={(e) => setImportBankId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
              {state.bankAccounts.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">CSV Content (date,description,reference,amount)</label>
            <textarea rows={5} value={csvText} onChange={(e) => setCsvText(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setImportOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium">Cancel</button>
            <button
              type="button"
              onClick={() => {
                importBankCSV(importBankId, csvText)
                setImportOpen(false)
              }}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Import &amp; Run AI Matching
            </button>
          </div>
        </div>
      </Modal>

      {/* One-to-One or Grouped Match Modal */}
      <Modal
        open={!!matchTarget}
        onClose={() => setMatchTarget(null)}
        title="Match Bank Transaction"
        subtitle="Select one or multiple invoices/payments for 1-to-1 or grouped reconciliation"
        maxWidth="max-w-2xl"
      >
        {matchTarget && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              <strong>{matchTarget.description}</strong> • {formatMoney(matchTarget.amountCents)}
            </div>
            <div className="max-h-64 space-y-1.5 overflow-y-auto">
              {state.customerInvoices.map((i) => {
                const checked = selectedMatches.some((m) => m.entityType === 'CustomerInvoice' && m.entityId === i.id)
                return (
                  <label key={i.id} className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                    <span className="flex items-center gap-2">
                      <input type="checkbox" checked={checked} onChange={() => toggleGroupMatchItem('CustomerInvoice', i.id)} />
                      <span>AR: <strong>{i.invoiceNumber}</strong> — {i.customerName}</span>
                    </span>
                    <span className="font-mono-num">{formatMoney(i.totalCents)}</span>
                  </label>
                )
              })}
              {state.supplierInvoices.map((i) => {
                const checked = selectedMatches.some((m) => m.entityType === 'SupplierInvoice' && m.entityId === i.id)
                return (
                  <label key={i.id} className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                    <span className="flex items-center gap-2">
                      <input type="checkbox" checked={checked} onChange={() => toggleGroupMatchItem('SupplierInvoice', i.id)} />
                      <span>AP: <strong>{i.invoiceNumber}</strong> — {i.supplierName}</span>
                    </span>
                    <span className="font-mono-num">-{formatMoney(i.totalCents)}</span>
                  </label>
                )
              })}
              {state.payments.map((p) => {
                const checked = selectedMatches.some((m) => m.entityType === 'Payment' && m.entityId === p.id)
                return (
                  <label key={p.id} className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                    <span className="flex items-center gap-2">
                      <input type="checkbox" checked={checked} onChange={() => toggleGroupMatchItem('Payment', p.id)} />
                      <span>Payment: <strong>{p.paymentNumber}</strong> — {p.counterpartyName}</span>
                    </span>
                    <span className="font-mono-num">{formatMoney(p.amountCents)}</span>
                  </label>
                )
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setMatchTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 font-medium">Cancel</button>
              <button
                type="button"
                disabled={selectedMatches.length === 0}
                onClick={() => {
                  if (selectedMatches.length === 1) {
                    matchBankTransaction(matchTarget.id, selectedMatches[0].entityType, selectedMatches[0].entityId)
                  } else {
                    groupMatchBankTransaction(matchTarget.id, selectedMatches)
                  }
                  setMatchTarget(null)
                }}
                className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                Confirm Match ({selectedMatches.length})
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Complete Reconciliation Modal (with Zero-Variance Guard) */}
      <Modal
        open={recOpen}
        onClose={() => setRecOpen(false)}
        title="Reconcile Bank Account"
        subtitle="Net variance must be $0.00 (or covered by an authorized adjustment) to complete"
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Bank Account</label>
              <select
                value={recBankId}
                onChange={(e) => {
                  setRecBankId(e.target.value)
                  const b = state.bankAccounts.find((x) => x.id === e.target.value)
                  if (b) setRecStmtBalance(fromCents(b.bankBalanceCents).toFixed(2))
                }}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                {state.bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Statement Date</label>
              <input type="date" value={recStmtDate} onChange={(e) => setRecStmtDate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium">Statement Ending Balance</label>
            <input type="number" step="0.01" value={recStmtBalance} onChange={(e) => setRecStmtBalance(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800">
            <span>Ledger Ending Balance: <strong className="font-mono-num">{formatMoney(recBank?.ledgerBalanceCents ?? 0)}</strong></span>
            <Badge variant={recNetVariance === 0 ? 'emerald' : 'rose'}>
              Net Variance: {formatMoney(recNetVariance)}
            </Badge>
          </div>
          {recVariance !== 0 && (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
              <div>
                <label className="mb-1 block font-medium">Authorized Adjustment</label>
                <input type="number" step="0.01" value={recAdjAmount} onChange={(e) => setRecAdjAmount(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num dark:border-slate-700 dark:bg-slate-900" />
              </div>
              <div>
                <label className="mb-1 block font-medium">Adjustment Reason</label>
                <input value={recAdjReason} onChange={(e) => setRecAdjReason(e.target.value)} placeholder="e.g. Bank fee timing" className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900" />
              </div>
            </div>
          )}
          <div>
            <label className="mb-1 block font-medium">Reconciliation Notes</label>
            <input value={recNotes} onChange={(e) => setRecNotes(e.target.value)} placeholder="Optional notes..." className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRecOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 font-medium">Cancel</button>
            <button
              type="button"
              onClick={() => {
                const res = completeReconciliation({
                  bankAccountId: recBankId,
                  periodId: 'per-2026-12',
                  statementDate: recStmtDate,
                  statementEndingBalanceCents: toCents(recStmtBalance),
                  adjustmentCents: toCents(recAdjAmount),
                  adjustmentReason: recAdjReason,
                  notes: recNotes,
                })
                if (res.ok) setRecOpen(false)
              }}
              className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white"
            >
              Sign Off Reconciliation
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
