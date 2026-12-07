import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, KpiCard } from '../../components/ui/Card'
import { usePos } from '../../store/PosContext'
import { formatMoney, fromCents } from '../../utils/money'

export function PosAnalyticsPage() {
  const { posState } = usePos()
  const [storeFilter, setStoreFilter] = useState('ALL')

  const completedSales = useMemo(
    () =>
      posState.sales.filter(
        (s) => s.status !== 'Voided' && (storeFilter === 'ALL' || s.storeId === storeFilter),
      ),
    [posState.sales, storeFilter],
  )

  const grossSalesCents = completedSales.reduce((s, x) => s + x.subtotalCents, 0)
  const discountsCents = completedSales.reduce(
    (s, x) => s + x.lineDiscountCents + x.orderDiscountCents + x.loyaltyDiscountCents,
    0,
  )
  const taxCents = completedSales.reduce((s, x) => s + x.taxCents, 0)
  const netSalesCents = completedSales.reduce((s, x) => s + x.totalCents - x.taxCents, 0)
  const cogsCents = completedSales.reduce((s, x) => s + x.cogsCents, 0)
  const grossProfitCents = netSalesCents - cogsCents
  const unitsSold = completedSales.reduce((s, x) => s + x.items.reduce((q, i) => q + i.quantity, 0), 0)
  const avgTicketCents = completedSales.length > 0 ? Math.round(netSalesCents / completedSales.length) : 0

  const salesByStore = useMemo(
    () =>
      posState.stores.map((st) => ({
        name: st.code,
        sales: Math.round(
          fromCents(
            posState.sales
              .filter((s) => s.status !== 'Voided' && s.storeId === st.id)
              .reduce((sum, s) => sum + s.totalCents, 0),
          ),
        ),
      })),
    [posState.stores, posState.sales],
  )

  const paymentBreakdown = useMemo(() => {
    const map: Record<string, number> = {}
    for (const s of completedSales) {
      for (const p of s.payments) {
        map[p.method] = (map[p.method] ?? 0) + p.amountCents
      }
    }
    return Object.entries(map).map(([method, cents]) => ({
      method,
      amount: Math.round(fromCents(cents)),
    }))
  }, [completedSales])

  const exportCsv = () => {
    const header = 'Receipt,Date,Store,Customer,Total,Tax,COGS,Status\n'
    const rows = completedSales
      .map(
        (s) =>
          `${s.receiptNumber},${s.date},${s.storeId},"${s.customerName}",${fromCents(s.totalCents).toFixed(2)},${fromCents(s.taxCents).toFixed(2)},${fromCents(s.cogsCents).toFixed(2)},${s.status}`,
      )
      .join('\n')
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'otzar-pos-analytics.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <select value={storeFilter} onChange={(e) => setStoreFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold dark:border-slate-800 dark:bg-slate-900">
          <option value="ALL">All Stores Consolidated</option>
          {posState.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800">
          <Download className="h-3.5 w-3.5" /> Export Sales CSV
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard accent="navy" label="Net Sales (Excl. Tax)" value={formatMoney(netSalesCents)} subtext={`Gross ${formatMoney(grossSalesCents)} • Disc -${formatMoney(discountsCents)}`} />
        <KpiCard accent="emerald" label="Gross Profit" value={formatMoney(grossProfitCents)} subtext={`COGS: ${formatMoney(cogsCents)}`} />
        <KpiCard label="Transactions & Units" value={`${completedSales.length} / ${unitsSold}`} subtext={`Avg Ticket: ${formatMoney(avgTicketCents)}`} />
        <KpiCard label="Tax Collected & Refunds" value={formatMoney(taxCents)} subtext={`${posState.refunds.length} refund(s) processed`} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Sales by Store" subtitle="Calculated from live POS transactions">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={salesByStore}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="sales" fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Payment Method Breakdown" subtitle="Physical Cash vs Simulated Card/Digital vs AR Credit">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={paymentBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="method" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="amount" fill="#0f172a" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  )
}
