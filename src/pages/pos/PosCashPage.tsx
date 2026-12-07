import { useState } from 'react'
import { ArrowDownCircle, ArrowUpCircle } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Card, KpiCard } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { usePlatform } from '../../store/PlatformContext'
import { usePos } from '../../store/PosContext'
import { formatMoney, toCents } from '../../utils/money'

export function PosCashPage() {
  const { notify } = usePlatform()
  const { posState, activeSession, recordCashDrop, recordPettyCash } = usePos()

  const [dropOpen, setDropOpen] = useState(false)
  const [pettyOpen, setPettyOpen] = useState(false)
  const [amount, setAmount] = useState('200.00')
  const [reason, setReason] = useState('Evening safe drop to JPMorgan Operating')

  const handleDrop = (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeSession) return
    const res = recordCashDrop(activeSession.id, toCents(amount), reason)
    if (!res.ok) notify({ type: 'error', title: 'Cash drop failed', description: res.error })
    else setDropOpen(false)
  }

  const handlePetty = (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeSession) return
    const res = recordPettyCash(activeSession.id, toCents(amount), reason)
    if (!res.ok) notify({ type: 'error', title: 'Petty cash failed', description: res.error })
    else setPettyOpen(false)
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <KpiCard label="Opening Float" value={formatMoney(activeSession?.openingCashCents ?? 0)} subtext={activeSession ? 'Active Shift' : 'No Open Shift'} />
        <KpiCard accent="emerald" label="Physical Cash Sales" value={formatMoney(activeSession?.cashSalesCents ?? 0)} subtext="Excludes Card / Digital" />
        <KpiCard label="Cash Drops / Petty Cash" value={formatMoney((activeSession?.cashDropsCents ?? 0) + (activeSession?.pettyCashCents ?? 0))} subtext="Synced to Banking & KESAFOR" />
        <KpiCard accent="navy" label="Expected Drawer Balance" value={formatMoney(activeSession?.expectedCashCents ?? 0)} subtext="Physical cash in till" />
      </div>

      <div className="flex flex-wrap justify-end gap-2 text-xs">
        <button
          type="button"
          disabled={!activeSession}
          onClick={() => setDropOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
        >
          <ArrowUpCircle className="h-3.5 w-3.5" /> Record Safe Cash Drop
        </button>
        <button
          type="button"
          disabled={!activeSession}
          onClick={() => setPettyOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-semibold hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
        >
          <ArrowDownCircle className="h-3.5 w-3.5" /> Petty Cash Payout
        </button>
      </div>

      <Card title="Cash Drawer Movements" subtitle="Physical cash ledger — card & digital sales clear separately via Banking" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Cashier</th>
                <th className="px-5 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {posState.cashMovements.map((m) => (
                <tr key={m.id}>
                  <td className="px-5 py-2.5 text-slate-500">{m.timestamp.slice(0, 16).replace('T', ' ')}</td>
                  <td className="px-4 py-2.5"><Badge variant={m.amountCents >= 0 ? 'emerald' : 'amber'}>{m.type}</Badge></td>
                  <td className="px-4 py-2.5">{m.reason}</td>
                  <td className="px-4 py-2.5">{m.actorName}</td>
                  <td className="px-5 py-2.5 text-right font-mono-num font-bold">{formatMoney(m.amountCents, 'USD', { showSign: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={dropOpen} onClose={() => setDropOpen(false)} title="Record Safe Cash Drop (Bank Deposit)">
        <form onSubmit={handleDrop} className="space-y-3 text-xs">
          <input type="number" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          <input required value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDropOpen(false)} className="rounded-xl border px-3 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Submit Drop</button>
          </div>
        </form>
      </Modal>

      <Modal open={pettyOpen} onClose={() => setPettyOpen(false)} title="Record Petty Cash Payout">
        <form onSubmit={handlePetty} className="space-y-3 text-xs">
          <input type="number" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          <input required value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPettyOpen(false)} className="rounded-xl border px-3 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white dark:bg-emerald-600">Record Payout</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
