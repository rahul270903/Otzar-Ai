import { useMemo, useState } from 'react'
import {
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FilePlus2,
  Lock,
  Paperclip,
  Plus,
  Power,
  RotateCcw,
  Search,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react'
import { usePlatform } from '../store/PlatformContext'
import { computeTrialBalance } from '../services/accountingEngine'
import type { Account, AccountType, CurrencyCode, JournalEntry, JournalLine } from '../types/financial'
import { addCents, formatMoney, fromCents, subCents, toCents } from '../utils/money'
import { Badge, statusVariant } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { Modal } from '../components/ui/Modal'

const PAGE_SIZE = 8

export function GeneralLedgerPage() {
  const {
    state,
    createAccount,
    updateAccount,
    createJournalEntry,
    updateDraftJournalEntry,
    submitJournalForApproval,
    approveJournalEntry,
    rejectJournalEntry,
    postJournalEntry,
    reverseJournalEntry,
    saveJournalTemplate,
    setPeriodStatus,
  } = usePlatform()

  const [tab, setTab] = useState<'journals' | 'coa' | 'transactions' | 'trial' | 'periods'>('journals')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [coaTypeFilter, setCoaTypeFilter] = useState<string>('ALL')
  const [coaSort, setCoaSort] = useState<'code' | 'name' | 'balance'>('code')
  const [coaPage, setCoaPage] = useState(1)
  const [txPage, setTxPage] = useState(1)

  // Account Create / Edit Modal
  const [accModalOpen, setAccModalOpen] = useState(false)
  const [editingAcc, setEditingAcc] = useState<Account | null>(null)
  const [accCode, setAccCode] = useState('')
  const [accName, setAccName] = useState('')
  const [accType, setAccType] = useState<AccountType>('Expense')
  const [accCategory, setAccCategory] = useState('Operating Expenses')
  const [accParentId, setAccParentId] = useState('')
  const [accCurrency, setAccCurrency] = useState<CurrencyCode>('USD')

  // Account Detail Modal (with Running Balance)
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null)

  // Journal Detail Modal
  const [selectedJournal, setSelectedJournal] = useState<JournalEntry | null>(null)

  // Journal Builder Modal
  const [jeModalOpen, setJeModalOpen] = useState(false)
  const [editingJeId, setEditingJeId] = useState<string | null>(null)
  const [jeDate, setJeDate] = useState('2026-12-07')
  const [jePeriodId, setJePeriodId] = useState('per-2026-12')
  const [jeMemo, setJeMemo] = useState('')
  const [jeRef, setJeRef] = useState('')
  const [jeCurrency, setJeCurrency] = useState<CurrencyCode>('USD')
  const [jeAttachments, setJeAttachments] = useState<string[]>([])
  const [newAttachment, setNewAttachment] = useState('')
  const [jeLines, setJeLines] = useState<
    Array<{ id: string; accountId: string; description: string; debit: string; credit: string }>
  >([
    { id: 'l1', accountId: 'acc-6100', description: '', debit: '0.00', credit: '0.00' },
    { id: 'l2', accountId: 'acc-1010', description: '', debit: '0.00', credit: '0.00' },
  ])

  // Reject / Reverse Modals
  const [rejectTarget, setRejectTarget] = useState<JournalEntry | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [reverseTarget, setReverseTarget] = useState<JournalEntry | null>(null)
  const [reverseReason, setReverseReason] = useState('')

  const tb = useMemo(() => computeTrialBalance(state.accounts), [state.accounts])

  const filteredJournals = useMemo(() => {
    const q = search.trim().toLowerCase()
    return state.journalEntries.filter((je) => {
      if (statusFilter !== 'ALL' && je.status !== statusFilter) return false
      if (!q) return true
      return (
        je.entryNumber.toLowerCase().includes(q) ||
        je.memo.toLowerCase().includes(q) ||
        je.reference.toLowerCase().includes(q)
      )
    })
  }, [state.journalEntries, search, statusFilter])

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = state.accounts.filter((a) => {
      if (coaTypeFilter !== 'ALL' && a.type !== coaTypeFilter) return false
      if (!q) return true
      return a.code.includes(q) || a.name.toLowerCase().includes(q) || a.category.toLowerCase().includes(q)
    })
    return [...list].sort((a, b) => {
      if (coaSort === 'name') return a.name.localeCompare(b.name)
      if (coaSort === 'balance') return b.balanceCents - a.balanceCents
      return a.code.localeCompare(b.code)
    })
  }, [state.accounts, search, coaTypeFilter, coaSort])

  const coaTotalPages = Math.max(1, Math.ceil(filteredAccounts.length / PAGE_SIZE))
  const pagedAccounts = filteredAccounts.slice((coaPage - 1) * PAGE_SIZE, coaPage * PAGE_SIZE)

  const postedTransactions = useMemo(() => {
    const q = search.trim().toLowerCase()
    const rows: Array<{
      id: string
      entryNumber: string
      date: string
      accountCode: string
      accountName: string
      description: string
      debitCents: number
      creditCents: number
      source: string
    }> = []
    for (const je of state.journalEntries) {
      if (je.status !== 'Posted' && je.status !== 'Reversed') continue
      for (const l of je.lines) {
        if (
          q &&
          !je.entryNumber.toLowerCase().includes(q) &&
          !l.accountCode.includes(q) &&
          !l.accountName.toLowerCase().includes(q) &&
          !l.description.toLowerCase().includes(q)
        ) {
          continue
        }
        rows.push({
          id: `${je.id}-${l.id}`,
          entryNumber: je.entryNumber,
          date: je.date,
          accountCode: l.accountCode,
          accountName: l.accountName,
          description: l.description || je.memo,
          debitCents: l.debitCents,
          creditCents: l.creditCents,
          source: je.source,
        })
      }
    }
    return rows
  }, [state.journalEntries, search])

  const txTotalPages = Math.max(1, Math.ceil(postedTransactions.length / PAGE_SIZE))
  const pagedTransactions = postedTransactions.slice((txPage - 1) * PAGE_SIZE, txPage * PAGE_SIZE)

  const accountHistoryWithRunning = useMemo(() => {
    if (!selectedAccount) return []
    const rows: Array<{
      entryNumber: string
      date: string
      memo: string
      status: string
      debitCents: number
      creditCents: number
      runningBalanceCents: number
    }> = []
    const chronological = [...state.journalEntries].sort((a, b) => a.date.localeCompare(b.date))
    let running = 0
    for (const je of chronological) {
      for (const l of je.lines) {
        if (l.accountId !== selectedAccount.id) continue
        if (je.status === 'Posted' || je.status === 'Reversed') {
          running =
            selectedAccount.normalBalance === 'Debit'
              ? addCents(running, subCents(l.debitCents, l.creditCents))
              : addCents(running, subCents(l.creditCents, l.debitCents))
        }
        rows.push({
          entryNumber: je.entryNumber,
          date: je.date,
          memo: l.description || je.memo,
          status: je.status,
          debitCents: l.debitCents,
          creditCents: l.creditCents,
          runningBalanceCents: running,
        })
      }
    }
    return rows.reverse()
  }, [selectedAccount, state.journalEntries])

  const selectedJournalAudit = useMemo(() => {
    if (!selectedJournal) return []
    return state.auditTrail.filter((a) => a.entityId === selectedJournal.id)
  }, [selectedJournal, state.auditTrail])

  const openNewAccount = () => {
    setEditingAcc(null)
    setAccCode('')
    setAccName('')
    setAccType('Expense')
    setAccCategory('Operating Expenses')
    setAccParentId('')
    setAccCurrency('USD')
    setAccModalOpen(true)
  }

  const openEditAccount = (acc: Account, e: React.MouseEvent) => {
    e.stopPropagation()
    setEditingAcc(acc)
    setAccCode(acc.code)
    setAccName(acc.name)
    setAccType(acc.type)
    setAccCategory(acc.category)
    setAccParentId(acc.parentId ?? '')
    setAccCurrency(acc.currency)
    setAccModalOpen(true)
  }

  const openNewJournal = () => {
    setEditingJeId(null)
    setJeDate('2026-12-07')
    setJePeriodId(state.fiscalPeriods.find((p) => p.status === 'Open')?.id ?? 'per-2026-12')
    setJeMemo('')
    setJeRef('')
    setJeCurrency('USD')
    setJeAttachments([])
    setJeLines([
      { id: `l-${Date.now()}-1`, accountId: 'acc-6100', description: '', debit: '0.00', credit: '0.00' },
      { id: `l-${Date.now()}-2`, accountId: 'acc-1010', description: '', debit: '0.00', credit: '0.00' },
    ])
    setJeModalOpen(true)
  }

  const openEditDraft = (je: JournalEntry) => {
    setEditingJeId(je.id)
    setJeDate(je.date)
    setJePeriodId(je.periodId)
    setJeMemo(je.memo)
    setJeRef(je.reference)
    setJeCurrency(je.currency ?? 'USD')
    setJeAttachments(je.attachments ?? [])
    setJeLines(
      je.lines.map((l) => ({
        id: l.id,
        accountId: l.accountId,
        description: l.description,
        debit: fromCents(l.debitCents).toFixed(2),
        credit: fromCents(l.creditCents).toFixed(2),
      })),
    )
    setJeModalOpen(true)
  }

  const applyTemplate = (templateId: string) => {
    const tpl = (state.journalTemplates ?? []).find((t) => t.id === templateId)
    if (!tpl) return
    setJeMemo(tpl.memo)
    setJeRef(`${tpl.referencePrefix}-${new Date().toISOString().slice(0, 7)}`)
    setJeLines(
      tpl.lines.map((l, idx) => ({
        id: `l-${Date.now()}-${idx}`,
        accountId: l.accountId,
        description: l.description,
        debit: fromCents(l.debitCents).toFixed(2),
        credit: fromCents(l.creditCents).toFixed(2),
      })),
    )
  }

  const totalDraftDebit = addCents(...jeLines.map((l) => toCents(l.debit)))
  const totalDraftCredit = addCents(...jeLines.map((l) => toCents(l.credit)))
  const isDraftBalanced = totalDraftDebit > 0 && totalDraftDebit === totalDraftCredit

  const parseBuilderLines = (): JournalLine[] =>
    jeLines.map((l) => {
      const acc = state.accounts.find((a) => a.id === l.accountId)
      return {
        id: l.id,
        accountId: l.accountId,
        accountCode: acc?.code ?? '',
        accountName: acc?.name ?? '',
        description: l.description,
        debitCents: toCents(l.debit),
        creditCents: toCents(l.credit),
      }
    })

  const handleSaveJournal = (submitForApproval: boolean) => {
    const parsedLines = parseBuilderLines()
    if (editingJeId) {
      const res = updateDraftJournalEntry(editingJeId, {
        date: jeDate,
        periodId: jePeriodId,
        memo: jeMemo,
        reference: jeRef,
        attachments: jeAttachments,
        lines: parsedLines,
      })
      if (res.ok) {
        if (submitForApproval) submitJournalForApproval(editingJeId)
        setJeModalOpen(false)
      }
    } else {
      const res = createJournalEntry({
        date: jeDate,
        periodId: jePeriodId,
        memo: jeMemo,
        reference: jeRef,
        currency: jeCurrency,
        attachments: jeAttachments,
        lines: parsedLines,
        submitForApproval,
      })
      if (res.ok) setJeModalOpen(false)
    }
  }

  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault()
    if (!accName.trim()) return
    if (editingAcc) {
      updateAccount(editingAcc.id, {
        name: accName.trim(),
        category: accCategory.trim() || 'General',
        parentId: accParentId || undefined,
      })
      setAccModalOpen(false)
      return
    }
    if (!accCode.trim()) return
    const normalBalance = accType === 'Asset' || accType === 'Expense' ? 'Debit' : 'Credit'
    const ok = createAccount({
      code: accCode.trim(),
      name: accName.trim(),
      type: accType,
      category: accCategory.trim() || 'General',
      parentId: accParentId || undefined,
      normalBalance,
      currency: accCurrency,
      active: true,
    })
    if (ok) setAccModalOpen(false)
  }

  return (
    <div className="space-y-6">
      {/* Header Tabs & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              { id: 'journals', label: `Journal Entries (${state.journalEntries.length})` },
              { id: 'coa', label: `Chart of Accounts (${state.accounts.length})` },
              { id: 'transactions', label: `Ledger Transactions (${postedTransactions.length})` },
              { id: 'trial', label: 'Trial Balance' },
              { id: 'periods', label: 'Fiscal Periods' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-slate-900 text-white dark:bg-emerald-600'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openNewAccount}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Plus className="h-3.5 w-3.5" /> New Account
          </button>
          <button
            type="button"
            onClick={openNewJournal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <FilePlus2 className="h-3.5 w-3.5" /> New Journal Entry
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      {(tab === 'journals' || tab === 'coa' || tab === 'transactions') && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] max-w-md flex-1">
            <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setCoaPage(1)
                setTxPage(1)
              }}
              placeholder={
                tab === 'journals'
                  ? 'Search entry #, memo, or reference...'
                  : tab === 'coa'
                    ? 'Search account code, name, or category...'
                    : 'Search posted ledger lines...'
              }
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900"
            />
          </div>
          {tab === 'journals' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-800 dark:bg-slate-900"
            >
              <option value="ALL">All Statuses</option>
              <option value="Draft">Draft</option>
              <option value="PendingApproval">Pending Approval</option>
              <option value="Approved">Approved</option>
              <option value="Posted">Posted</option>
              <option value="Rejected">Rejected</option>
              <option value="Reversed">Reversed</option>
            </select>
          )}
          {tab === 'coa' && (
            <>
              <select
                value={coaTypeFilter}
                onChange={(e) => {
                  setCoaTypeFilter(e.target.value)
                  setCoaPage(1)
                }}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-800 dark:bg-slate-900"
              >
                <option value="ALL">All Types</option>
                <option value="Asset">Assets</option>
                <option value="Liability">Liabilities</option>
                <option value="Equity">Equity</option>
                <option value="Revenue">Revenue</option>
                <option value="Expense">Expenses</option>
              </select>
              <button
                type="button"
                onClick={() => setCoaSort((s) => (s === 'code' ? 'balance' : s === 'balance' ? 'name' : 'code'))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-800 dark:bg-slate-900"
              >
                <ArrowUpDown className="h-3.5 w-3.5" /> Sort: {coaSort}
              </button>
            </>
          )}
        </div>
      )}

      {/* Journal Entries Table */}
      {tab === 'journals' && (
        <Card noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3.5">Entry #</th>
                  <th className="px-4 py-3.5">Date</th>
                  <th className="px-4 py-3.5">Memo &amp; Lines</th>
                  <th className="px-4 py-3.5">Source</th>
                  <th className="px-4 py-3.5 text-right">Debit</th>
                  <th className="px-4 py-3.5 text-right">Credit</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredJournals.map((je) => (
                  <tr
                    key={je.id}
                    onClick={() => setSelectedJournal(je)}
                    className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3.5 font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                      {je.entryNumber}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-slate-600 dark:text-slate-300">{je.date}</td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{je.memo}</div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                        <span>{je.lines.length} lines • Ref: {je.reference}</span>
                        {je.attachments && je.attachments.length > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-emerald-600">
                            <Paperclip className="h-3 w-3" /> {je.attachments.length}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant={je.source === 'AI_Suggested' ? 'violet' : 'neutral'}>{je.source}</Badge>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-num font-semibold">
                      {formatMoney(je.totalDebitCents, je.currency ?? 'USD')}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-num font-semibold">
                      {formatMoney(je.totalCreditCents, je.currency ?? 'USD')}
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant={statusVariant(je.status)}>{je.status}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        {je.status === 'Draft' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditDraft(je)}
                              className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 dark:border-slate-700"
                            >
                              <Edit3 className="mr-1 inline h-3 w-3" />Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => submitJournalForApproval(je.id)}
                              className="rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                            >
                              <Send className="mr-1 inline h-3 w-3" />Submit
                            </button>
                          </>
                        )}
                        {je.status === 'PendingApproval' && (
                          <>
                            <button
                              type="button"
                              onClick={() => approveJournalEntry(je.id)}
                              className="rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => postJournalEntry(je.id)}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="mr-1 inline h-3 w-3" />Post
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget(je)
                                setRejectReason('')
                              }}
                              className="rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
                            >
                              <XCircle className="inline h-3 w-3" />
                            </button>
                          </>
                        )}
                        {je.status === 'Approved' && (
                          <button
                            type="button"
                            onClick={() => postJournalEntry(je.id)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            Post to Ledger
                          </button>
                        )}
                        {je.status === 'Posted' && (
                          <button
                            type="button"
                            onClick={() => {
                              setReverseTarget(je)
                              setReverseReason('')
                            }}
                            className="rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400"
                          >
                            <RotateCcw className="mr-1 inline h-3 w-3" />Reverse
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Chart of Accounts */}
      {tab === 'coa' && (
        <Card noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-4 py-3.5">Account Name &amp; Hierarchy</th>
                  <th className="px-4 py-3.5">Type</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Ledger Balance</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedAccounts.map((acc) => (
                  <tr
                    key={acc.id}
                    onClick={() => setSelectedAccount(acc)}
                    className={`cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${!acc.active ? 'opacity-50' : ''}`}
                  >
                    <td className="px-5 py-3 font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                      {acc.code}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                      <span className={acc.parentId ? 'pl-4 text-slate-700 dark:text-slate-300' : ''}>
                        {acc.parentId ? '↳ ' : ''}
                        {acc.name}
                      </span>
                    </td>
                    <td className="px-4 py-3"><Badge variant="neutral">{acc.type}</Badge></td>
                    <td className="px-4 py-3 text-slate-500">{acc.category}</td>
                    <td className="px-4 py-3">
                      <Badge variant={acc.active ? 'emerald' : 'neutral'}>{acc.active ? 'Active' : 'Inactive'}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                      {formatMoney(acc.balanceCents, acc.currency)}
                    </td>
                    <td className="px-5 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={(e) => openEditAccount(acc, e)}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 dark:border-slate-700"
                        >
                          Edit
                        </button>
                        {!acc.isSystemAccount && (
                          <button
                            type="button"
                            onClick={() => updateAccount(acc.id, { active: !acc.active })}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 dark:border-slate-700"
                            title={acc.active ? 'Deactivate' : 'Activate'}
                          >
                            <Power className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-slate-800">
            <span>Page {coaPage} of {coaTotalPages} ({filteredAccounts.length} accounts)</span>
            <div className="flex gap-1">
              <button type="button" disabled={coaPage <= 1} onClick={() => setCoaPage((p) => p - 1)} className="rounded-lg border px-2 py-1 disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5" /></button>
              <button type="button" disabled={coaPage >= coaTotalPages} onClick={() => setCoaPage((p) => p + 1)} className="rounded-lg border px-2 py-1 disabled:opacity-40"><ChevronRight className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        </Card>
      )}

      {/* Posted Ledger Transactions */}
      {tab === 'transactions' && (
        <Card noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-4 py-3">Entry #</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Debit</th>
                  <th className="px-5 py-3 text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedTransactions.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-3 whitespace-nowrap text-slate-500">{r.date}</td>
                    <td className="px-4 py-3 font-mono-num font-semibold">{r.entryNumber}</td>
                    <td className="px-4 py-3">{r.accountCode} — {r.accountName}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.description}</td>
                    <td className="px-4 py-3 text-right font-mono-num">{r.debitCents ? formatMoney(r.debitCents) : '—'}</td>
                    <td className="px-5 py-3 text-right font-mono-num">{r.creditCents ? formatMoney(r.creditCents) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-slate-800">
            <span>Page {txPage} of {txTotalPages} ({postedTransactions.length} lines)</span>
            <div className="flex gap-1">
              <button type="button" disabled={txPage <= 1} onClick={() => setTxPage((p) => p - 1)} className="rounded-lg border px-2 py-1 disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5" /></button>
              <button type="button" disabled={txPage >= txTotalPages} onClick={() => setTxPage((p) => p + 1)} className="rounded-lg border px-2 py-1 disabled:opacity-40"><ChevronRight className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        </Card>
      )}

      {/* Trial Balance Tab */}
      {tab === 'trial' && (
        <Card
          title="General Ledger Trial Balance"
          subtitle="Live tie-out across all posted accounts"
          action={<Badge variant={tb.isBalanced ? 'emerald' : 'rose'}>{tb.isBalanced ? 'Balanced (Dr = Cr)' : 'Out of Balance'}</Badge>}
          noPadding
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3">Code</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Debit</th>
                  <th className="px-5 py-3 text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tb.rows.map((r) => (
                  <tr key={r.accountId}>
                    <td className="px-5 py-2.5 font-mono-num font-semibold">{r.code}</td>
                    <td className="px-4 py-2.5">{r.name}</td>
                    <td className="px-4 py-2.5 text-slate-500">{r.type}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{r.debitCents ? formatMoney(r.debitCents) : '—'}</td>
                    <td className="px-5 py-2.5 text-right font-mono-num">{r.creditCents ? formatMoney(r.creditCents) : '—'}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold dark:bg-slate-800/60">
                  <td colSpan={3} className="px-5 py-3">Total</td>
                  <td className="px-4 py-3 text-right font-mono-num">{formatMoney(tb.totalDebitCents)}</td>
                  <td className="px-5 py-3 text-right font-mono-num">{formatMoney(tb.totalCreditCents)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Fiscal Periods */}
      {tab === 'periods' && (
        <Card title="Fiscal Periods & Period Locking" subtitle="Locked and Soft-Closed periods prevent unauthorized journal postings.">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {state.fiscalPeriods.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{p.name}</span>
                    <Badge variant={statusVariant(p.status)}>{p.status}</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {p.startDate} to {p.endDate}
                    {p.closedBy ? ` • Closed by ${p.closedBy}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {p.status !== 'Open' && (
                    <button type="button" onClick={() => setPeriodStatus(p.id, 'Open')} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700">
                      Reopen Period
                    </button>
                  )}
                  {p.status === 'Open' && (
                    <button type="button" onClick={() => setPeriodStatus(p.id, 'SoftClosed')} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100">
                      Soft Close
                    </button>
                  )}
                  {p.status !== 'Locked' && (
                    <button type="button" onClick={() => setPeriodStatus(p.id, 'Locked')} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
                      <Lock className="h-3.5 w-3.5" /> Lock Period
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Create / Edit Account Modal */}
      <Modal
        open={accModalOpen}
        onClose={() => setAccModalOpen(false)}
        title={editingAcc ? `Edit Account ${editingAcc.code}` : 'Create GL Account'}
      >
        <form onSubmit={handleSaveAccount} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Account Code</label>
              <input
                required
                disabled={!!editingAcc}
                value={accCode}
                onChange={(e) => setAccCode(e.target.value)}
                placeholder="e.g. 6400"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Account Type</label>
              <select
                disabled={!!editingAcc}
                value={accType}
                onChange={(e) => setAccType(e.target.value as AccountType)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="Asset">Asset (Debit)</option>
                <option value="Liability">Liability (Credit)</option>
                <option value="Equity">Equity (Credit)</option>
                <option value="Revenue">Revenue (Credit)</option>
                <option value="Expense">Expense (Debit)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Account Name</label>
            <input required value={accName} onChange={(e) => setAccName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Category</label>
              <input value={accCategory} onChange={(e) => setAccCategory(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Parent Account (Hierarchy)</label>
              <select value={accParentId} onChange={(e) => setAccParentId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                <option value="">None (Top-Level)</option>
                {state.accounts.filter((a) => a.id !== editingAcc?.id).map((a) => (
                  <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAccModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">
              {editingAcc ? 'Save Changes' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Journal Entry Builder Modal */}
      <Modal
        open={jeModalOpen}
        onClose={() => setJeModalOpen(false)}
        title={editingJeId ? 'Edit Draft Journal Entry' : 'New Double-Entry Journal'}
        subtitle="Load a recurring template or build balanced debit/credit lines"
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          {!editingJeId && (state.journalTemplates?.length ?? 0) > 0 && (
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs dark:bg-slate-800">
              <span className="font-medium text-slate-600 dark:text-slate-300">Recurring Template:</span>
              <select
                defaultValue=""
                onChange={(e) => applyTemplate(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="" disabled>Select a template...</option>
                {(state.journalTemplates ?? []).map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium">Date</label>
              <input type="date" value={jeDate} onChange={(e) => setJeDate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Fiscal Period</label>
              <select value={jePeriodId} onChange={(e) => setJePeriodId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                {state.fiscalPeriods.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.status})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Currency</label>
              <select value={jeCurrency} onChange={(e) => setJeCurrency(e.target.value as CurrencyCode)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Reference</label>
              <input value={jeRef} onChange={(e) => setJeRef(e.target.value)} placeholder="Optional ref #" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">Memo</label>
            <input value={jeMemo} onChange={(e) => setJeMemo(e.target.value)} placeholder="Describe the accounting purpose..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Journal Lines</span>
              <button
                type="button"
                onClick={() => setJeLines((prev) => [...prev, { id: `l-${Date.now()}`, accountId: 'acc-1010', description: '', debit: '0.00', credit: '0.00' }])}
                className="text-xs font-semibold text-emerald-600 hover:text-emerald-700"
              >
                + Add Line
              </button>
            </div>

            {jeLines.map((line, idx) => (
              <div key={line.id} className="grid grid-cols-12 items-center gap-2">
                <select
                  value={line.accountId}
                  onChange={(e) => setJeLines((prev) => prev.map((l, i) => (i === idx ? { ...l, accountId: e.target.value } : l)))}
                  className="col-span-5 rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  {state.accounts.filter((a) => a.active).map((a) => (
                    <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                  ))}
                </select>
                <input
                  value={line.description}
                  onChange={(e) => setJeLines((prev) => prev.map((l, i) => (i === idx ? { ...l, description: e.target.value } : l)))}
                  placeholder="Line memo"
                  className="col-span-3 rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  type="number"
                  step="0.01"
                  value={line.debit}
                  onChange={(e) => setJeLines((prev) => prev.map((l, i) => (i === idx ? { ...l, debit: e.target.value } : l)))}
                  className="col-span-2 rounded-lg border border-slate-200 px-2 py-1.5 text-right font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  type="number"
                  step="0.01"
                  value={line.credit}
                  onChange={(e) => setJeLines((prev) => prev.map((l, i) => (i === idx ? { ...l, credit: e.target.value } : l)))}
                  className="col-span-1 rounded-lg border border-slate-200 px-2 py-1.5 text-right font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  disabled={jeLines.length <= 2}
                  onClick={() => setJeLines((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 flex justify-center text-slate-400 hover:text-rose-500 disabled:opacity-30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Attachments */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Paperclip className="h-3.5 w-3.5 text-slate-400" />
            <input
              value={newAttachment}
              onChange={(e) => setNewAttachment(e.target.value)}
              placeholder="Attach filename (e.g. accrual_schedule.pdf)"
              className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="button"
              onClick={() => {
                if (newAttachment.trim()) {
                  setJeAttachments((prev) => [...prev, newAttachment.trim()])
                  setNewAttachment('')
                }
              }}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium dark:border-slate-700"
            >
              Add Attachment
            </button>
            {jeAttachments.map((att, idx) => (
              <Badge key={idx} variant="sky">{att}</Badge>
            ))}
          </div>

          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-xs dark:bg-slate-800/70">
            <div>
              Total Debits: <strong className="font-mono-num">{formatMoney(totalDraftDebit, jeCurrency)}</strong> • Total Credits:{' '}
              <strong className="font-mono-num">{formatMoney(totalDraftCredit, jeCurrency)}</strong>
            </div>
            <Badge variant={isDraftBalanced ? 'emerald' : 'rose'}>
              {isDraftBalanced ? 'Balanced' : 'Out of Balance'}
            </Badge>
          </div>

          <div className="flex flex-wrap justify-between gap-2">
            <button
              type="button"
              disabled={!isDraftBalanced || !jeMemo.trim()}
              onClick={() =>
                saveJournalTemplate({
                  name: jeMemo.trim(),
                  memo: jeMemo.trim(),
                  referencePrefix: jeRef || 'TPL',
                  lines: parseBuilderLines(),
                })
              }
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
            >
              Save as Template
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setJeModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700">Cancel</button>
              <button type="button" onClick={() => handleSaveJournal(false)} className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">Save Draft</button>
              <button type="button" disabled={!isDraftBalanced} onClick={() => handleSaveJournal(true)} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">Submit for Approval</button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Reject Journal Modal */}
      <Modal open={!!rejectTarget} onClose={() => setRejectTarget(null)} title={`Reject ${rejectTarget?.entryNumber ?? ''}`}>
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Rejection Reason</label>
            <input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Explain what needs correction..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRejectTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium">Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (rejectTarget) {
                  rejectJournalEntry(rejectTarget.id, rejectReason)
                  setRejectTarget(null)
                }
              }}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Confirm Rejection
            </button>
          </div>
        </div>
      </Modal>

      {/* Reverse Journal Modal */}
      <Modal open={!!reverseTarget} onClose={() => setReverseTarget(null)} title={`Reverse ${reverseTarget?.entryNumber ?? ''}`} subtitle="Posted records are immutable. Reversal creates an offsetting entry.">
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Reversal Reason</label>
            <input value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} placeholder="e.g. Accrual superseded by actual invoice" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReverseTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium">Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (reverseTarget) {
                  const res = reverseJournalEntry(reverseTarget.id, reverseReason)
                  if (res.ok) setReverseTarget(null)
                }
              }}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Confirm Reversal
            </button>
          </div>
        </div>
      </Modal>

      {/* Account History Modal with Running Balance */}
      <Modal
        open={!!selectedAccount}
        onClose={() => setSelectedAccount(null)}
        title={selectedAccount ? `${selectedAccount.code} — ${selectedAccount.name}` : ''}
        subtitle={selectedAccount ? `${selectedAccount.type} (${selectedAccount.normalBalance}) • Current Balance: ${formatMoney(selectedAccount.balanceCents)}` : ''}
        maxWidth="max-w-3xl"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 text-[11px] uppercase text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2">Entry #</th>
                <th className="py-2">Date</th>
                <th className="py-2">Description</th>
                <th className="py-2 text-right">Debit</th>
                <th className="py-2 text-right">Credit</th>
                <th className="py-2 text-right">Running Bal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {accountHistoryWithRunning.length === 0 ? (
                <tr><td colSpan={6} className="py-6 text-center text-slate-500">No ledger transactions recorded.</td></tr>
              ) : (
                accountHistoryWithRunning.map((r, i) => (
                  <tr key={i}>
                    <td className="py-2 font-mono-num font-semibold">{r.entryNumber}</td>
                    <td className="py-2 text-slate-500">{r.date}</td>
                    <td className="py-2">{r.memo}</td>
                    <td className="py-2 text-right font-mono-num">{r.debitCents ? formatMoney(r.debitCents) : '—'}</td>
                    <td className="py-2 text-right font-mono-num">{r.creditCents ? formatMoney(r.creditCents) : '—'}</td>
                    <td className="py-2 text-right font-mono-num font-semibold">{formatMoney(r.runningBalanceCents)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Modal>

      {/* Journal Detail & Audit History Modal */}
      <Modal
        open={!!selectedJournal}
        onClose={() => setSelectedJournal(null)}
        title={selectedJournal ? `${selectedJournal.entryNumber} — Detail & Audit` : ''}
        subtitle={selectedJournal ? `${selectedJournal.memo} • Status: ${selectedJournal.status}` : ''}
        maxWidth="max-w-2xl"
      >
        {selectedJournal && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              <div>Date: <strong>{selectedJournal.date}</strong></div>
              <div>Reference: <strong>{selectedJournal.reference}</strong></div>
              <div>Created By: <strong>{selectedJournal.createdBy}</strong></div>
              <div>Posted By: <strong>{selectedJournal.postedBy ?? 'Not posted'}</strong></div>
              {selectedJournal.rejectionReason && (
                <div className="col-span-2 text-rose-600">Rejection Reason: {selectedJournal.rejectionReason}</div>
              )}
            </div>
            <table className="w-full text-left">
              <thead className="border-b border-slate-100 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2">Account</th>
                  <th className="py-2">Description</th>
                  <th className="py-2 text-right">Debit</th>
                  <th className="py-2 text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {selectedJournal.lines.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 font-medium">{l.accountCode} — {l.accountName}</td>
                    <td className="py-2 text-slate-500">{l.description}</td>
                    <td className="py-2 text-right font-mono-num">{l.debitCents ? formatMoney(l.debitCents) : '—'}</td>
                    <td className="py-2 text-right font-mono-num">{l.creditCents ? formatMoney(l.creditCents) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div>
              <h4 className="mb-1.5 font-semibold uppercase tracking-wider text-slate-500">Audit Events</h4>
              {selectedJournalAudit.length === 0 ? (
                <p className="text-slate-400">No audit events recorded.</p>
              ) : (
                selectedJournalAudit.map((ev) => (
                  <div key={ev.id} className="border-l-2 border-emerald-500 pl-3 py-1">
                    <span className="font-semibold">{ev.action}</span> by {ev.actorName} — {ev.summary}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
