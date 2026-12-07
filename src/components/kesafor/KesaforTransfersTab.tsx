import { useState } from 'react'
import { ArrowRightLeft, CheckCircle2, Play, XCircle } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import type { CashPosition } from '../../types/financial'
import { convertCents, formatMoney, toCents } from '../../utils/money'
import { Badge, statusVariant } from '../ui/Badge'
import { Card } from '../ui/Card'
import { Modal } from '../ui/Modal'

export function KesaforTransfersTab({ cashPos }: { cashPos: CashPosition }) {
  const {
    state,
    proposeTreasuryTransfer,
    approveTreasuryTransfer,
    rejectTreasuryTransfer,
    executeTreasuryTransfer,
  } = usePlatform()

  const cur = state.displayCurrency
  const [modalOpen, setModalOpen] = useState(false)
  const [fromBankId, setFromBankId] = useState(state.bankAccounts[0]?.id ?? '')
  const [toBankId, setToBankId] = useState(state.bankAccounts[1]?.id ?? '')
  const [amount, setAmount] = useState('250000.00')
  const [transferDate, setTransferDate] = useState('2026-12-08')
  const [reference, setReference] = useState(() => `SWP-${Date.now().toString().slice(-4)}`)
  const [fee, setFee] = useState('0.00')
  const [purpose, setPurpose] = useState('Sweep excess operating liquidity to Treasury Reserve')

  const handlePropose = (e: React.FormEvent) => {
    e.preventDefault()
    const res = proposeTreasuryTransfer({
      fromBankAccountId: fromBankId,
      toBankAccountId: toBankId,
      amountCents: toCents(amount),
      transferDate,
      reference,
      feeCents: toCents(fee),
      purpose,
    })
    if (res.ok) setModalOpen(false)
  }

  return (
    <div className="space-y-6">
      {/* Cash Concentration View */}
      <Card
        title="Cash Concentration & Sweep Opportunities"
        subtitle="Distribution across connected bank accounts (Simulated)"
        action={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <ArrowRightLeft className="h-3.5 w-3.5" /> New Transfer Proposal
          </button>
        }
      >
        <div className="space-y-3 text-xs">
          {state.bankAccounts.map((b) => {
            const converted = convertCents(b.bankBalanceCents, b.currency, cur)
            const sharePct = cashPos.totalCashCents > 0 ? Math.round((converted / cashPos.totalCashCents) * 100) : 0
            return (
              <div key={b.id} className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{b.name} ({b.accountType})</span>
                  <span className="font-mono-num">{formatMoney(converted, cur)} ({sharePct}%)</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, sharePct)}%` }} />
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      {/* Transfer Proposals & History */}
      <Card title="Internal Bank Transfers & Approval Queue" subtitle="Maker-checker separation: Propose → Approve → Simulated Execute">
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {state.treasuryTransfers.map((trf) => {
            const fromB = state.bankAccounts.find((b) => b.id === trf.fromBankAccountId)
            const toB = state.bankAccounts.find((b) => b.id === trf.toBankAccountId)
            return (
              <div key={trf.id} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {fromB?.name} → {toB?.name}
                    </span>
                    <Badge variant={statusVariant(trf.status)}>{trf.status}</Badge>
                    {trf.reference && <span className="font-mono-num text-[11px] text-slate-400">{trf.reference}</span>}
                  </div>
                  <p className="mt-0.5 text-slate-500">
                    {trf.purpose} • Proposed by {trf.proposedBy} • Date: {trf.transferDate ?? 'Immediate'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-sm font-bold">{formatMoney(trf.amountCents, trf.currency)}</span>
                  {trf.status === 'Proposed' && (
                    <>
                      <button type="button" onClick={() => approveTreasuryTransfer(trf.id)} className="rounded-lg bg-slate-900 px-2.5 py-1.5 font-semibold text-white hover:bg-slate-800">
                        <CheckCircle2 className="mr-1 inline h-3 w-3" />Approve
                      </button>
                      <button type="button" onClick={() => rejectTreasuryTransfer(trf.id, 'Rejected by Treasury governance')} className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-rose-600">
                        <XCircle className="inline h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  {(trf.status === 'Approved' || trf.status === 'Proposed') && (
                    <button type="button" onClick={() => executeTreasuryTransfer(trf.id)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700">
                      <Play className="h-3 w-3" /> Execute (Sim)
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      {/* Propose Transfer Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Propose Internal Treasury Transfer" subtitle="Validates available source account balance before submission">
        <form onSubmit={handlePropose} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Source Account</label>
              <select value={fromBankId} onChange={(e) => setFromBankId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                {state.bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({formatMoney(b.bankBalanceCents, b.currency)})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Destination Account</label>
              <select value={toBankId} onChange={(e) => setToBankId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                {state.bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block font-medium">Amount</label>
              <input required type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Transfer Fee</label>
              <input type="number" step="0.01" value={fee} onChange={(e) => setFee(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Value Date</label>
              <input type="date" value={transferDate} onChange={(e) => setTransferDate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Reference</label>
              <input value={reference} onChange={(e) => setReference(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Purpose</label>
              <input required value={purpose} onChange={(e) => setPurpose(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 font-medium">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Submit Proposal</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
