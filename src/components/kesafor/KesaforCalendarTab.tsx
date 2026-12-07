import { useMemo, useState } from 'react'
import { CalendarClock, CheckCircle2, Plus, XCircle } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import type { TreasuryPaymentProposal } from '../../types/financial'
import { addCents, formatMoney, subCents } from '../../utils/money'
import { Badge, statusVariant } from '../ui/Badge'
import { Card, KpiCard } from '../ui/Card'
import { Modal } from '../ui/Modal'

export function KesaforCalendarTab() {
  const {
    state,
    proposeTreasuryPayment,
    approveTreasuryPayment,
    rejectTreasuryPayment,
  } = usePlatform()

  const [view, setView] = useState<'list' | 'calendar' | 'summary'>('list')
  const [propOpen, setPropOpen] = useState(false)
  const [selInvoiceId, setSelInvoiceId] = useState(
    state.supplierInvoices.find((i) => i.status !== 'Paid' && i.status !== 'Rejected')?.id ?? '',
  )
  const [selBankId, setSelBankId] = useState(state.bankAccounts[0]?.id ?? '')
  const [propDate, setPropDate] = useState('2026-12-15')
  const [priority, setPriority] = useState<TreasuryPaymentProposal['priority']>('High')

  const openPayables = useMemo(
    () => state.supplierInvoices.filter((i) => !i.isCreditNote && i.status !== 'Paid' && i.status !== 'Rejected'),
    [state.supplierInvoices],
  )
  const openReceivables = useMemo(
    () => state.customerInvoices.filter((i) => !i.isCreditNote && i.status !== 'Paid' && i.status !== 'Draft'),
    [state.customerInvoices],
  )

  const totalOutflow = openPayables.reduce((s, i) => addCents(s, subCents(i.totalCents, i.paidCents)), 0)
  const totalInflow = openReceivables.reduce((s, i) => addCents(s, subCents(i.totalCents, i.receivedCents)), 0)
  const proposals = state.treasuryPaymentProposals ?? []

  const selectedBank = state.bankAccounts.find((b) => b.id === selBankId)
  const selectedInvoice = state.supplierInvoices.find((i) => i.id === selInvoiceId)

  const handlePropose = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selInvoiceId) return
    const res = proposeTreasuryPayment({
      supplierInvoiceId: selInvoiceId,
      bankAccountId: selBankId,
      proposedDate: propDate,
      priority,
    })
    if (res.ok) setPropOpen(false)
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard label="Scheduled AP Outflows" value={formatMoney(totalOutflow)} subtext={`${openPayables.length} open vendor bills`} />
        <KpiCard label="Expected AR Inflows" value={formatMoney(totalInflow)} subtext={`${openReceivables.length} open customer invoices`} />
        <KpiCard label="Payment Proposals" value={String(proposals.length)} subtext="Maker-checker approval queue (Simulated)" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {(['list', 'calendar', 'summary'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize ${
                view === v ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {v} View
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setPropOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
        >
          <Plus className="h-3.5 w-3.5" /> Propose Payment Schedule
        </button>
      </div>

      {view === 'list' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card title="Treasury Payment Proposals" subtitle="Proposals require approval and never auto-execute real payments">
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {proposals.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">No payment proposals submitted yet.</p>
              ) : (
                proposals.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{p.invoiceNumber} — {p.supplierName}</span>
                        <Badge variant={statusVariant(p.status)}>{p.status}</Badge>
                        <Badge variant={p.priority === 'Critical' ? 'rose' : 'amber'}>{p.priority}</Badge>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Proposed Pay Date: {p.proposedDate} • Due: {p.dueDate}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num font-bold">{formatMoney(p.amountCents, p.currency)}</span>
                      {p.status === 'Proposed' && (
                        <>
                          <button type="button" onClick={() => approveTreasuryPayment(p.id)} className="rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white">
                            <CheckCircle2 className="inline h-3 w-3 mr-0.5" />Approve
                          </button>
                          <button type="button" onClick={() => rejectTreasuryPayment(p.id, 'Deferred by Treasury')} className="rounded-lg border border-rose-200 px-2 py-1 text-[11px] text-rose-600">
                            <XCircle className="inline h-3 w-3" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card title="Upcoming Obligations & Expected Inflows" subtitle="Sourced live from OTZAR AP & AR subledgers">
            <div className="space-y-2.5 text-xs">
              {openPayables.map((i) => (
                <div key={i.id} className="flex items-center justify-between rounded-xl border border-rose-200/70 bg-rose-50/40 px-4 py-2.5 dark:border-rose-900/40 dark:bg-rose-950/20">
                  <div className="flex items-center gap-2.5">
                    <CalendarClock className="h-4 w-4 text-rose-600" />
                    <div>
                      <div className="font-semibold">AP Outflow: {i.supplierName} ({i.invoiceNumber})</div>
                      <div className="text-[11px] text-slate-500">Due {i.dueDate} • {i.status}</div>
                    </div>
                  </div>
                  <span className="font-mono-num font-bold text-rose-600">-{formatMoney(subCents(i.totalCents, i.paidCents), i.currency)}</span>
                </div>
              ))}
              {openReceivables.map((i) => (
                <div key={i.id} className="flex items-center justify-between rounded-xl border border-emerald-200/70 bg-emerald-50/40 px-4 py-2.5 dark:border-emerald-900/40 dark:bg-emerald-950/20">
                  <div className="flex items-center gap-2.5">
                    <CalendarClock className="h-4 w-4 text-emerald-600" />
                    <div>
                      <div className="font-semibold">AR Inflow: {i.customerName} ({i.invoiceNumber})</div>
                      <div className="text-[11px] text-slate-500">Due {i.dueDate}</div>
                    </div>
                  </div>
                  <span className="font-mono-num font-bold text-emerald-600">+{formatMoney(subCents(i.totalCents, i.receivedCents), i.currency)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {view === 'calendar' && (
        <Card title="Chronological Payment & Receipt Calendar" subtitle="Sorted by due date">
          <div className="space-y-2 text-xs">
            {[
              ...openPayables.map((i) => ({ date: i.dueDate, kind: 'Outflow' as const, label: `${i.supplierName} (${i.invoiceNumber})`, amount: -subCents(i.totalCents, i.paidCents) })),
              ...openReceivables.map((i) => ({ date: i.dueDate, kind: 'Inflow' as const, label: `${i.customerName} (${i.invoiceNumber})`, amount: subCents(i.totalCents, i.receivedCents) })),
            ]
              .sort((a, b) => a.date.localeCompare(b.date))
              .map((ev, idx) => (
                <div key={idx} className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num rounded-lg bg-slate-100 px-2.5 py-1 font-semibold dark:bg-slate-800">{ev.date}</span>
                    <span className="font-medium">{ev.label}</span>
                  </div>
                  <span className={`font-mono-num font-bold ${ev.amount >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {formatMoney(ev.amount, 'USD', { showSign: true })}
                  </span>
                </div>
              ))}
          </div>
        </Card>
      )}

      {view === 'summary' && (
        <Card title="Net Liquidity Coverage Before Obligations">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
            <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
              <div className="text-slate-500">Operating Cash Available</div>
              <div className="mt-1 font-mono-num text-lg font-bold">{formatMoney(state.bankAccounts[0]?.bankBalanceCents ?? 0)}</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
              <div className="text-slate-500">Total Upcoming Obligations</div>
              <div className="mt-1 font-mono-num text-lg font-bold text-rose-600">{formatMoney(totalOutflow)}</div>
            </div>
            <div className="rounded-xl bg-emerald-50 p-4 dark:bg-emerald-950/30">
              <div className="text-emerald-700 dark:text-emerald-300">Coverage Ratio</div>
              <div className="mt-1 font-mono-num text-lg font-bold">
                {totalOutflow > 0 ? `${((state.bankAccounts[0]?.bankBalanceCents ?? 0) / totalOutflow).toFixed(1)}x` : 'N/A'}
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Propose Payment Modal */}
      <Modal open={propOpen} onClose={() => setPropOpen(false)} title="Propose Treasury Payment Schedule">
        <form onSubmit={handlePropose} className="space-y-4 text-xs">
          <div>
            <label className="mb-1 block font-medium">Supplier Invoice</label>
            <select value={selInvoiceId} onChange={(e) => setSelInvoiceId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
              {openPayables.map((i) => (
                <option key={i.id} value={i.id}>{i.invoiceNumber} — {i.supplierName} ({formatMoney(subCents(i.totalCents, i.paidCents))})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Source Bank Account</label>
              <select value={selBankId} onChange={(e) => setSelBankId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                {state.bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({formatMoney(b.bankBalanceCents, b.currency)})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value as TreasuryPaymentProposal['priority'])} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Normal">Normal</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium">Proposed Payment Date</label>
            <input type="date" value={propDate} onChange={(e) => setPropDate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          {selectedBank && selectedInvoice && (
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              Available in {selectedBank.name}: <strong className="font-mono-num">{formatMoney(selectedBank.bankBalanceCents, selectedBank.currency)}</strong>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPropOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 font-medium">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Submit Proposal</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
