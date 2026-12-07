import { useMemo, useState } from 'react'
import { ArrowLeftRight, GitBranch, Printer, RotateCcw, Search, XCircle } from 'lucide-react'
import { TransactionExplorerModal } from '../../components/pos/TransactionExplorerModal'
import { Badge, statusVariant } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { buildUnifiedTransactions } from '../../services/unifiedTransactionEngine'
import { usePlatform } from '../../store/PlatformContext'
import { usePos } from '../../store/PosContext'
import type { Refund, Sale } from '../../types/pos'
import type { UnifiedTransactionRecord } from '../../types/unifiedTransaction'
import { formatMoney } from '../../utils/money'

export function PosSalesPage() {
  const { state, notify } = usePlatform()
  const { posState, activeStore, voidSale, processRefund, completeSale, getProductStock } = usePos()
  const [traceTarget, setTraceTarget] = useState<UnifiedTransactionRecord | null>(null)
  const unifiedMap = useMemo(
    () => new Map(buildUnifiedTransactions(state, posState).map((u) => [u.id, u])),
    [state, posState],
  )

  const [search, setSearch] = useState('')
  const [storeFilter, setStoreFilter] = useState('ALL')
  const [methodFilter, setMethodFilter] = useState('ALL')
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null)
  const [refundTarget, setRefundTarget] = useState<Sale | null>(null)
  const [exchangeTarget, setExchangeTarget] = useState<Sale | null>(null)
  const [exchangeProdId, setExchangeProdId] = useState(posState.products[0]?.id ?? '')
  const [refundReason, setRefundReason] = useState('Customer requested return')
  const [restock, setRestock] = useState(true)
  const [refundMethod, setRefundMethod] = useState<Refund['method']>('Cash')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return posState.sales.filter((s) => {
      if (storeFilter !== 'ALL' && s.storeId !== storeFilter) return false
      if (methodFilter !== 'ALL' && !s.payments.some((p) => p.method === methodFilter)) return false
      if (!q) return true
      return (
        s.receiptNumber.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.cashierName.toLowerCase().includes(q)
      )
    })
  }, [posState.sales, storeFilter, methodFilter, search])

  const handleVoid = (sale: Sale) => {
    const res = voidSale(sale.id, 'Authorized POS void')
    if (!res.ok) notify({ type: 'error', title: 'Void rejected', description: res.error })
    else setSelectedSale(null)
  }

  const handleRefundSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!refundTarget) return
    const res = processRefund({
      saleId: refundTarget.id,
      method: refundMethod,
      reason: refundReason,
      items: refundTarget.items.map((i) => ({
        saleItemId: i.id,
        productId: i.productId,
        name: i.name,
        quantity: i.quantity,
        refundAmountCents: i.lineTotalCents,
        restock,
      })),
    })
    if (!res.ok) notify({ type: 'error', title: 'Refund blocked', description: res.error })
    else setRefundTarget(null)
  }

  const handleExchangeSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!exchangeTarget) return
    const res = processRefund({
      saleId: exchangeTarget.id,
      method: 'Cash',
      reason: `Retail Exchange for ${exchangeProdId}`,
      items: exchangeTarget.items.map((i) => ({
        saleItemId: i.id,
        productId: i.productId,
        name: i.name,
        quantity: i.quantity,
        refundAmountCents: i.lineTotalCents,
        restock: true,
      })),
    })
    if (!res.ok) {
      notify({ type: 'error', title: 'Exchange failed', description: res.error })
      return
    }
    const replacement = posState.products.find((p) => p.id === exchangeProdId)
    if (replacement) {
      const stock = getProductStock(activeStore.id, replacement.id)
      const taxCents = Math.round((replacement.sellingPriceCents * replacement.taxRatePct) / 100)
      const totalCents = replacement.sellingPriceCents + taxCents
      completeSale({
        items: [
          {
            id: `ex-${Date.now()}`,
            productId: replacement.id,
            sku: replacement.sku,
            name: replacement.name,
            quantity: 1,
            unitPriceCents: replacement.sellingPriceCents,
            unitCostCents: stock.weightedAvgCostCents || replacement.costPriceCents,
            discountCents: 0,
            taxRatePct: replacement.taxRatePct,
            taxCents,
            lineTotalCents: totalCents,
          },
        ],
        subtotalCents: replacement.sellingPriceCents,
        lineDiscountCents: 0,
        orderDiscountCents: 0,
        loyaltyDiscountCents: 0,
        taxCents,
        totalCents,
        cogsCents: stock.weightedAvgCostCents || replacement.costPriceCents,
        payments: [
          {
            id: `ex-pay-${Date.now()}`,
            method: 'Cash',
            amountCents: totalCents,
            reference: `EXCH-${Date.now().toString().slice(-4)}`,
            isSimulated: false,
            status: 'Authorized',
          },
        ],
        customerId: exchangeTarget.customerId,
        customerName: exchangeTarget.customerName,
        notes: `Exchange replacement for ${exchangeTarget.receiptNumber}`,
      })
    }
    setExchangeTarget(null)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search receipt #, customer, or cashier..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-8 dark:border-slate-800 dark:bg-slate-900"
          />
        </div>
        <select value={storeFilter} onChange={(e) => setStoreFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
          <option value="ALL">All Stores</option>
          {posState.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
          <option value="ALL">All Payment Methods</option>
          <option value="Cash">Cash</option>
          <option value="Card">Card</option>
          <option value="Digital">Digital</option>
          <option value="CustomerCredit">AR Credit</option>
        </select>
      </div>

      <Card title={`Sales & Receipts (${filtered.length})`} subtitle="Completed sales are immutable; reversals use traceable Void or Refund records" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-5 py-3">Receipt #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Cashier</th>
                <th className="px-4 py-3">Tenders</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((s) => (
                <tr key={s.id} onClick={() => setSelectedSale(s)} className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="px-5 py-3 font-mono-num font-bold">{s.receiptNumber}</td>
                  <td className="px-4 py-3 text-slate-500">{s.date}</td>
                  <td className="px-4 py-3 font-medium">{s.customerName}</td>
                  <td className="px-4 py-3">{s.cashierName}</td>
                  <td className="px-4 py-3">{s.payments.map((p) => p.method).join(', ')}</td>
                  <td className="px-4 py-3 text-right font-mono-num font-bold">{formatMoney(s.totalCents, s.currency)}</td>
                  <td className="px-4 py-3"><Badge variant={statusVariant(s.status)}>{s.status}</Badge></td>
                  <td className="px-5 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    {s.status === 'Completed' && (
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setExchangeTarget(s)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <ArrowLeftRight className="h-3 w-3" /> Exchange
                        </button>
                        <button
                          type="button"
                          onClick={() => setRefundTarget(s)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <RotateCcw className="h-3 w-3" /> Refund
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVoid(s)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-rose-600 hover:bg-rose-50"
                        >
                          <XCircle className="h-3 w-3" /> Void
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

      {posState.refunds.length > 0 && (
        <Card title={`Refund & Return Ledger (${posState.refunds.length})`} noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3">Refund #</th>
                  <th className="px-4 py-3">Orig Receipt</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {posState.refunds.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-2.5 font-mono-num font-bold">{r.refundNumber}</td>
                    <td className="px-4 py-2.5 font-mono-num">{r.receiptNumber}</td>
                    <td className="px-4 py-2.5">{r.method}</td>
                    <td className="px-4 py-2.5">{r.reason}</td>
                    <td className="px-5 py-2.5 text-right font-mono-num font-bold text-rose-600">-{formatMoney(r.totalRefundCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={!!selectedSale} onClose={() => setSelectedSale(null)} title={selectedSale?.receiptNumber ?? ''}>
        {selectedSale && (
          <div className="space-y-3 text-xs">
            <div className="flex justify-between">
              <span>Customer: <strong>{selectedSale.customerName}</strong></span>
              <Badge variant={statusVariant(selectedSale.status)}>{selectedSale.status}</Badge>
            </div>
            <div className="divide-y rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              {selectedSale.items.map((i) => (
                <div key={i.id} className="flex justify-between py-1.5">
                  <span>{i.quantity}x {i.name}</span>
                  <span className="font-mono-num">{formatMoney(i.lineTotalCents, selectedSale.currency)}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const u = unifiedMap.get(selectedSale.id) ?? null
                  setSelectedSale(null)
                  setTraceTarget(u)
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                <GitBranch className="h-3.5 w-3.5" /> Traceability
              </button>
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 font-semibold text-white dark:bg-emerald-600">
                <Printer className="h-3.5 w-3.5" /> Reprint Receipt
              </button>
            </div>
          </div>
        )}
      </Modal>

      <TransactionExplorerModal transaction={traceTarget} onClose={() => setTraceTarget(null)} />

      <Modal open={!!refundTarget} onClose={() => setRefundTarget(null)} title={`Refund ${refundTarget?.receiptNumber ?? ''}`}>
        <form onSubmit={handleRefundSubmit} className="space-y-3 text-xs">
          <select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as Refund['method'])} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
            <option value="Cash">Cash Payout</option>
            <option value="Card">Card Reversal (Sim)</option>
            <option value="Digital">Digital Refund (Sim)</option>
          </select>
          <input required value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="Return reason" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
            Restock returned items to store inventory
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRefundTarget(null)} className="rounded-xl border px-3 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white">Process Refund</button>
          </div>
        </form>
      </Modal>
      <Modal open={!!exchangeTarget} onClose={() => setExchangeTarget(null)} title={`Retail Exchange — ${exchangeTarget?.receiptNumber ?? ''}`}>
        <form onSubmit={handleExchangeSubmit} className="space-y-3 text-xs">
          <p className="text-slate-600 dark:text-slate-300">
            Returns original item(s) to inventory and issues a replacement retail item.
          </p>
          <select value={exchangeProdId} onChange={(e) => setExchangeProdId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
            {posState.products.filter((p) => !p.archived).map((p) => (
              <option key={p.id} value={p.id}>{p.sku} — {p.name} ({formatMoney(p.sellingPriceCents)})</option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setExchangeTarget(null)} className="rounded-xl border px-3 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Complete Exchange</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
