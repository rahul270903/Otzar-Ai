import { useState } from 'react'
import { AlertTriangle, ArrowRightLeft, PackagePlus, SlidersHorizontal } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Card, KpiCard } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { usePlatform } from '../../store/PlatformContext'
import { usePos } from '../../store/PosContext'
import { formatMoney, toCents } from '../../utils/money'

export function PosInventoryPage() {
  const { notify } = usePlatform()
  const {
    posState,
    activeStore,
    receiveStock,
    transferStock,
    adjustStock,
    toggleAllowNegativeStock,
  } = usePos()

  const [storeFilter, setStoreFilter] = useState(activeStore.id)
  const [receiveOpen, setReceiveOpen] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [adjustOpen, setAdjustOpen] = useState(false)

  const [selProdId, setSelProdId] = useState(posState.products[0]?.id ?? '')
  const [qty, setQty] = useState('10')
  const [unitCost, setUnitCost] = useState('250.00')
  const [refCode, setRefCode] = useState('PO-2026-201')
  const [toStoreId, setToStoreId] = useState(posState.stores[1]?.id ?? posState.stores[0]?.id ?? '')
  const [adjDelta, setAdjDelta] = useState('-1')
  const [adjReason, setAdjReason] = useState('Damaged packaging write-off')

  const storeInventory = posState.inventory.filter((i) => i.storeId === storeFilter)
  const totalUnits = storeInventory.reduce((s, i) => s + i.onHandQty, 0)
  const totalValuationCents = storeInventory.reduce((s, i) => s + i.onHandQty * i.weightedAvgCostCents, 0)
  const lowStockCount = storeInventory.filter((i) => {
    const prod = posState.products.find((p) => p.id === i.productId)
    return prod?.trackInventory && i.onHandQty <= prod.reorderThreshold
  }).length

  const handleReceive = (e: React.FormEvent) => {
    e.preventDefault()
    const res = receiveStock({
      storeId: storeFilter,
      productId: selProdId,
      quantity: Number(qty) || 0,
      unitCostCents: toCents(unitCost),
      reference: refCode,
    })
    if (!res.ok) notify({ type: 'error', title: 'Receipt failed', description: res.error })
    else setReceiveOpen(false)
  }

  const handleTransfer = (e: React.FormEvent) => {
    e.preventDefault()
    const res = transferStock({
      fromStoreId: storeFilter,
      toStoreId,
      productId: selProdId,
      quantity: Number(qty) || 0,
      reference: `TRF-${Date.now().toString().slice(-4)}`,
    })
    if (!res.ok) notify({ type: 'error', title: 'Transfer failed', description: res.error })
    else setTransferOpen(false)
  }

  const handleAdjust = (e: React.FormEvent) => {
    e.preventDefault()
    const res = adjustStock({
      storeId: storeFilter,
      productId: selProdId,
      quantityDelta: Number(adjDelta) || 0,
      reason: adjReason,
    })
    if (!res.ok) notify({ type: 'error', title: 'Adjustment blocked', description: res.error })
    else setAdjustOpen(false)
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard label="Total Units On Hand" value={String(totalUnits)} subtext="Tracked store SKUs" />
        <KpiCard accent="emerald" label="Inventory Valuation (WAC)" value={formatMoney(totalValuationCents)} subtext="Weighted Average Cost" />
        <KpiCard label="Low-Stock Alerts" value={String(lowStockCount)} trend={lowStockCount > 0 ? 'Reorder Needed' : 'Healthy'} trendPositive={lowStockCount === 0} icon={<AlertTriangle className="h-4 w-4" />} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <select value={storeFilter} onChange={(e) => setStoreFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold dark:border-slate-800 dark:bg-slate-900">
            {posState.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={posState.allowNegativeStock} onChange={toggleAllowNegativeStock} />
            Allow Negative Stock Policy
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setReceiveOpen(true)} className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-700">
            <PackagePlus className="h-3.5 w-3.5" /> Receive Stock
          </button>
          <button type="button" onClick={() => setTransferOpen(true)} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800">
            <ArrowRightLeft className="h-3.5 w-3.5" /> Transfer
          </button>
          <button type="button" onClick={() => setAdjustOpen(true)} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800">
            <SlidersHorizontal className="h-3.5 w-3.5" /> Adjust
          </button>
        </div>
      </div>

      <Card title="Store Stock Levels" subtitle="Consistent Weighted Average Cost (WAC) valuation" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-5 py-3">SKU</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3 text-right">On Hand</th>
                <th className="px-4 py-3 text-right">Available</th>
                <th className="px-4 py-3 text-right">WAC Unit Cost</th>
                <th className="px-4 py-3 text-right">Total Value</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {storeInventory.map((loc) => {
                const prod = posState.products.find((p) => p.id === loc.productId)
                if (!prod || !prod.trackInventory) return null
                const low = loc.onHandQty <= prod.reorderThreshold
                return (
                  <tr key={loc.id}>
                    <td className="px-5 py-3 font-mono-num font-semibold">{prod.sku}</td>
                    <td className="px-4 py-3 font-semibold">{prod.name}</td>
                    <td className="px-4 py-3 text-right font-mono-num">{loc.onHandQty}</td>
                    <td className="px-4 py-3 text-right font-mono-num">{loc.onHandQty - loc.reservedQty}</td>
                    <td className="px-4 py-3 text-right font-mono-num">{formatMoney(loc.weightedAvgCostCents)}</td>
                    <td className="px-4 py-3 text-right font-mono-num font-bold">{formatMoney(loc.onHandQty * loc.weightedAvgCostCents)}</td>
                    <td className="px-5 py-3">
                      <Badge variant={low ? 'amber' : 'emerald'}>{low ? `Low (≤${prod.reorderThreshold})` : 'Optimal'}</Badge>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Stock Movement History" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-5 py-3">Date</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3 text-right">Qty Delta</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-5 py-3">Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {posState.stockMovements.slice(0, 15).map((m) => {
                const prod = posState.products.find((p) => p.id === m.productId)
                return (
                  <tr key={m.id}>
                    <td className="px-5 py-2.5 text-slate-500">{m.timestamp.slice(0, 16).replace('T', ' ')}</td>
                    <td className="px-4 py-2.5"><Badge variant={m.quantityDelta > 0 ? 'emerald' : 'amber'}>{m.type}</Badge></td>
                    <td className="px-4 py-2.5 font-medium">{prod?.name ?? m.productId}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num font-bold">{m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}</td>
                    <td className="px-4 py-2.5 font-mono-num">{m.reference}</td>
                    <td className="px-5 py-2.5">{m.actorName}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={receiveOpen} onClose={() => setReceiveOpen(false)} title="Receive Inventory Stock">
        <form onSubmit={handleReceive} className="space-y-3 text-xs">
          <select value={selProdId} onChange={(e) => setSelProdId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
            {posState.products.filter((p) => p.trackInventory).map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Quantity" className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            <input type="number" step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} placeholder="Unit Cost $" className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <input value={refCode} onChange={(e) => setRefCode(e.target.value)} placeholder="PO Reference" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReceiveOpen(false)} className="rounded-xl border px-3 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Receive</button>
          </div>
        </form>
      </Modal>

      <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="Inter-Store Stock Transfer">
        <form onSubmit={handleTransfer} className="space-y-3 text-xs">
          <select value={selProdId} onChange={(e) => setSelProdId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
            {posState.products.filter((p) => p.trackInventory).map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
          </select>
          <select value={toStoreId} onChange={(e) => setToStoreId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
            {posState.stores.map((s) => <option key={s.id} value={s.id}>To: {s.name}</option>)}
          </select>
          <input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Quantity" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTransferOpen(false)} className="rounded-xl border px-3 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Transfer</button>
          </div>
        </form>
      </Modal>

      <Modal open={adjustOpen} onClose={() => setAdjustOpen(false)} title="Cycle Count Stock Adjustment">
        <form onSubmit={handleAdjust} className="space-y-3 text-xs">
          <select value={selProdId} onChange={(e) => setSelProdId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
            {posState.products.filter((p) => p.trackInventory).map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
          </select>
          <input type="number" value={adjDelta} onChange={(e) => setAdjDelta(e.target.value)} placeholder="Quantity Delta (e.g. -2 or +5)" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <input required value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="Adjustment reason" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdjustOpen(false)} className="rounded-xl border px-3 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Apply Adjustment</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
