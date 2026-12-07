import { useMemo, useState } from 'react'
import { Check, FileSpreadsheet, Sparkles, X } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import { classifyBankTransaction } from '../../services/aiIntelligenceEngine'
import { formatMoney, toCents } from '../../utils/money'
import { Badge, statusVariant } from '../ui/Badge'
import { Card } from '../ui/Card'

export function AICategorizationTab() {
  const {
    state,
    acceptTransactionClassification,
    createJournalEntry,
  } = usePlatform()

  const [editingTxId, setEditingTxId] = useState<string | null>(null)
  const [editAccountId, setEditAccountId] = useState('acc-6100')

  // AI Journal Entry Assistant state
  const [jeDesc, setJeDesc] = useState('December cloud infrastructure usage accrual')
  const [jeAmount, setJeAmount] = useState('18500.00')
  const [jeDebitAcc, setJeDebitAcc] = useState('acc-5000')
  const [jeCreditAcc, setJeCreditAcc] = useState('acc-2100')

  const suggestions = useMemo(
    () =>
      state.bankTransactions.map((tx) => ({
        tx,
        suggestion: classifyBankTransaction(tx, state.accounts, state.learnedCategorizations),
      })),
    [state.bankTransactions, state.accounts, state.learnedCategorizations],
  )

  const handleCreateAIJournal = (submitForApproval: boolean) => {
    const cents = toCents(jeAmount)
    if (cents <= 0) return
    const drAcc = state.accounts.find((a) => a.id === jeDebitAcc)
    const crAcc = state.accounts.find((a) => a.id === jeCreditAcc)
    if (!drAcc || !crAcc) return

    createJournalEntry({
      date: '2026-12-07',
      periodId: 'per-2026-12',
      memo: `AI-Prepared: ${jeDesc}`,
      reference: `AI-JE-${Date.now().toString().slice(-4)}`,
      source: 'AI_Suggested',
      submitForApproval,
      lines: [
        {
          id: `jl-dr-${Date.now()}`,
          accountId: drAcc.id,
          accountCode: drAcc.code,
          accountName: drAcc.name,
          description: jeDesc,
          debitCents: cents,
          creditCents: 0,
        },
        {
          id: `jl-cr-${Date.now()}`,
          accountId: crAcc.id,
          accountCode: crAcc.code,
          accountName: crAcc.name,
          description: jeDesc,
          debitCents: 0,
          creditCents: cents,
        },
      ],
    })
  }

  return (
    <div className="space-y-6">
      {/* Intelligent Transaction Categorization */}
      <Card
        title="Intelligent Bank Transaction Categorization"
        subtitle="Suggests GL accounts & categories — user confirmations are learned locally and never auto-post journals"
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-5 py-3">Bank Transaction</th>
                <th className="px-4 py-3">Suggested Category &amp; GL</th>
                <th className="px-4 py-3">Explanation &amp; Tax Hint</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Confidence</th>
                <th className="px-5 py-3 text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {suggestions.map(({ tx, suggestion }) => (
                <tr key={tx.id}>
                  <td className="px-5 py-3.5">
                    <div className="font-semibold">{tx.description}</div>
                    <div className="text-[11px] text-slate-500">{tx.date} • {tx.reference}</div>
                  </td>
                  <td className="px-4 py-3.5">
                    {editingTxId === tx.id ? (
                      <select
                        value={editAccountId}
                        onChange={(e) => setEditAccountId(e.target.value)}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                      >
                        {state.accounts.map((a) => (
                          <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                        ))}
                      </select>
                    ) : (
                      <>
                        <div className="font-medium text-emerald-700 dark:text-emerald-400">{suggestion.suggestedCategory}</div>
                        <div className="text-[11px] text-slate-500">{suggestion.suggestedAccountLabel}</div>
                      </>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="text-slate-600 dark:text-slate-300">{suggestion.explanation}</div>
                    <div className="text-[11px] text-slate-400">{suggestion.taxHint}</div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono-num font-semibold">{formatMoney(tx.amountCents)}</td>
                  <td className="px-4 py-3.5">
                    <Badge variant={statusVariant(suggestion.status)}>
                      {suggestion.confidence}% • {suggestion.status}
                    </Badge>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {editingTxId === tx.id ? (
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const acc = state.accounts.find((a) => a.id === editAccountId)
                            acceptTransactionClassification(tx.id, acc?.name ?? suggestion.suggestedCategory, editAccountId, 'Edited')
                            setEditingTxId(null)
                          }}
                          className="rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white"
                        >
                          Save
                        </button>
                        <button type="button" onClick={() => setEditingTxId(null)} className="rounded-lg border px-2 py-1 text-[11px]">Cancel</button>
                      </div>
                    ) : (
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            acceptTransactionClassification(
                              tx.id,
                              suggestion.suggestedCategory,
                              suggestion.suggestedAccountId,
                              'Accepted',
                            )
                          }
                          className="rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white"
                          title="Accept classification"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTxId(tx.id)
                            setEditAccountId(suggestion.suggestedAccountId)
                          }}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] dark:border-slate-700"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            acceptTransactionClassification(
                              tx.id,
                              suggestion.suggestedCategory,
                              suggestion.suggestedAccountId,
                              'Rejected',
                            )
                          }
                          className="rounded-lg border border-rose-200 px-2 py-1 text-[11px] text-rose-600"
                          title="Reject"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* AI Journal Entry Assistant */}
      <Card
        title={
          <span className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-600" /> AI Journal Entry Assistant
          </span>
        }
        subtitle="Prepares balanced double-entry drafts for human review — never auto-posts to the General Ledger"
      >
        <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label className="mb-1 block font-medium">Financial Event / Description</label>
            <input value={jeDesc} onChange={(e) => setJeDesc(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Amount (USD)</label>
            <input type="number" step="0.01" value={jeAmount} onChange={(e) => setJeAmount(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">AI Accounting Treatment</label>
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              Accrual / Expense recognition (Balanced Dr = Cr)
            </div>
          </div>
          <div className="lg:col-span-2">
            <label className="mb-1 block font-medium">Suggested Debit Account</label>
            <select value={jeDebitAcc} onChange={(e) => setJeDebitAcc(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
              {state.accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="mb-1 block font-medium">Suggested Credit Account</label>
            <select value={jeCreditAcc} onChange={(e) => setJeCreditAcc(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
              {state.accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => handleCreateAIJournal(false)}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold dark:border-slate-700"
          >
            Save as Draft
          </button>
          <button
            type="button"
            onClick={() => handleCreateAIJournal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Submit AI Journal for Approval
          </button>
        </div>
      </Card>
    </div>
  )
}
