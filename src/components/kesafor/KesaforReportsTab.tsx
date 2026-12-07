import { useMemo, useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import { computeFXExposure } from '../../services/accountingEngine'
import type { CashPosition, TreasuryForecast } from '../../types/financial'
import { convertCents, formatMoney, fromCents, subCents } from '../../utils/money'
import { Badge, statusVariant } from '../ui/Badge'
import { Card } from '../ui/Card'

type ReportType = 'daily-cash' | 'forecast' | 'obligations' | 'fx' | 'movements'

export function KesaforReportsTab({
  cashPos,
  forecast,
}: {
  cashPos: CashPosition
  forecast: TreasuryForecast
}) {
  const { state } = usePlatform()
  const cur = state.displayCurrency
  const [report, setReport] = useState<ReportType>('daily-cash')
  const [bankFilter, setBankFilter] = useState('ALL')

  const fxRows = useMemo(
    () =>
      computeFXExposure(
        state.bankAccounts,
        state.customerInvoices,
        state.supplierInvoices,
        cur,
      ),
    [state.bankAccounts, state.customerInvoices, state.supplierInvoices, cur],
  )

  const exportCSV = () => {
    let csv = ''
    if (report === 'daily-cash') {
      csv = 'Bank Account,Institution,Currency,Native Balance,Converted Balance\n'
      csv += state.bankAccounts
        .map(
          (b) =>
            `"${b.name}","${b.bankName}",${b.currency},${fromCents(b.bankBalanceCents).toFixed(2)},${fromCents(convertCents(b.bankBalanceCents, b.currency, cur)).toFixed(2)}`,
        )
        .join('\n')
    } else if (report === 'forecast') {
      csv = 'Horizon,Date,Opening,Inflows,Outflows,Closing\n'
      csv += forecast.points
        .map(
          (p) =>
            `${p.label},${p.date},${fromCents(p.openingCents).toFixed(2)},${fromCents(p.inflowCents).toFixed(2)},${fromCents(p.outflowCents).toFixed(2)},${fromCents(p.closingCents).toFixed(2)}`,
        )
        .join('\n')
    } else if (report === 'obligations') {
      csv = 'Invoice,Supplier,Due Date,Currency,Open Balance,Status\n'
      csv += state.supplierInvoices
        .filter((i) => i.status !== 'Paid' && i.status !== 'Rejected')
        .map(
          (i) =>
            `${i.invoiceNumber},"${i.supplierName}",${i.dueDate},${i.currency},${fromCents(subCents(i.totalCents, i.paidCents)).toFixed(2)},${i.status}`,
        )
        .join('\n')
    } else if (report === 'fx') {
      csv = `Currency,Sim Rate,Native Cash,Net ${cur}\n`
      csv += fxRows
        .map(
          (r) =>
            `${r.currency},${r.rateToBase.toFixed(4)},${fromCents(r.cashNativeCents).toFixed(2)},${fromCents(r.netBaseCents).toFixed(2)}`,
        )
        .join('\n')
    } else {
      csv = 'Date,Description,Reference,Amount,Status\n'
      csv += state.bankTransactions
        .filter((t) => bankFilter === 'ALL' || t.bankAccountId === bankFilter)
        .map(
          (t) =>
            `${t.date},"${t.description}",${t.reference},${fromCents(t.amountCents).toFixed(2)},${t.status}`,
        )
        .join('\n')
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `kesafor-${report}-report.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              { id: 'daily-cash', label: 'Daily Cash & Banks' },
              { id: 'forecast', label: 'Cash Flow Forecast' },
              { id: 'obligations', label: 'Payment Obligations' },
              { id: 'fx', label: 'Currency Exposure' },
              { id: 'movements', label: 'Cash Movements' },
            ] as const
          ).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setReport(r.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                report === r.id ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {report === 'movements' && (
            <select value={bankFilter} onChange={(e) => setBankFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
              <option value="ALL">All Banks</option>
              {state.bankAccounts.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          )}
          <button type="button" onClick={exportCSV} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-800">
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white dark:bg-emerald-600">
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
        </div>
      </div>

      {report === 'daily-cash' && (
        <Card title={`Daily Cash Position Report (${cur})`} subtitle={`Consolidated Total: ${formatMoney(cashPos.totalCashCents, cur)}`} noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3">Bank Account</th>
                  <th className="px-4 py-3">Institution</th>
                  <th className="px-4 py-3">Currency</th>
                  <th className="px-4 py-3 text-right">Native Balance</th>
                  <th className="px-5 py-3 text-right">Converted ({cur})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.bankAccounts.map((b) => (
                  <tr key={b.id}>
                    <td className="px-5 py-3 font-semibold">{b.name}</td>
                    <td className="px-4 py-3 text-slate-500">{b.bankName}</td>
                    <td className="px-4 py-3">{b.currency}</td>
                    <td className="px-4 py-3 text-right font-mono-num">{formatMoney(b.bankBalanceCents, b.currency)}</td>
                    <td className="px-5 py-3 text-right font-mono-num font-bold">{formatMoney(convertCents(b.bankBalanceCents, b.currency, cur), cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {report === 'forecast' && (
        <Card title={`Cash Flow Forecast Report (${forecast.horizonDays}D — ${forecast.scenarioName})`} noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3">Period</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Inflows</th>
                  <th className="px-4 py-3 text-right">Outflows</th>
                  <th className="px-5 py-3 text-right">Closing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {forecast.points.map((p) => (
                  <tr key={p.label}>
                    <td className="px-5 py-3 font-semibold">{p.label}</td>
                    <td className="px-4 py-3 text-slate-500">{p.date}</td>
                    <td className="px-4 py-3 text-right font-mono-num text-emerald-600">{formatMoney(p.inflowCents, cur)}</td>
                    <td className="px-4 py-3 text-right font-mono-num text-rose-600">{formatMoney(p.outflowCents, cur)}</td>
                    <td className="px-5 py-3 text-right font-mono-num font-bold">{formatMoney(p.closingCents, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {report === 'obligations' && (
        <Card title="Payment Obligations Report" noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3">Invoice</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Open Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.supplierInvoices
                  .filter((i) => i.status !== 'Paid' && i.status !== 'Rejected')
                  .map((i) => (
                    <tr key={i.id}>
                      <td className="px-5 py-3 font-mono-num font-semibold">{i.invoiceNumber}</td>
                      <td className="px-4 py-3">{i.supplierName}</td>
                      <td className="px-4 py-3 text-slate-500">{i.dueDate}</td>
                      <td className="px-4 py-3"><Badge variant={statusVariant(i.status)}>{i.status}</Badge></td>
                      <td className="px-5 py-3 text-right font-mono-num font-bold">{formatMoney(subCents(i.totalCents, i.paidCents), i.currency)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {report === 'fx' && (
        <Card title={`Currency Exposure Report (Base: ${cur})`} noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3">Currency</th>
                  <th className="px-4 py-3 text-right">Sim Rate</th>
                  <th className="px-4 py-3 text-right">Native Net</th>
                  <th className="px-5 py-3 text-right">Base Equivalent ({cur})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {fxRows.map((r) => (
                  <tr key={r.currency}>
                    <td className="px-5 py-3 font-semibold">{r.currency}</td>
                    <td className="px-4 py-3 text-right font-mono-num">{r.rateToBase.toFixed(4)}</td>
                    <td className="px-4 py-3 text-right font-mono-num">{formatMoney(r.netNativeCents, r.currency)}</td>
                    <td className="px-5 py-3 text-right font-mono-num font-bold">{formatMoney(r.netBaseCents, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {report === 'movements' && (
        <Card title="Cash Movement History" noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.bankTransactions
                  .filter((t) => bankFilter === 'ALL' || t.bankAccountId === bankFilter)
                  .map((t) => (
                    <tr key={t.id}>
                      <td className="px-5 py-3 text-slate-500">{t.date}</td>
                      <td className="px-4 py-3 font-medium">{t.description}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-500">{t.reference}</td>
                      <td className="px-4 py-3"><Badge variant={statusVariant(t.status)}>{t.status}</Badge></td>
                      <td className={`px-5 py-3 text-right font-mono-num font-bold ${t.amountCents >= 0 ? 'text-emerald-600' : ''}`}>
                        {formatMoney(t.amountCents, 'USD', { showSign: true })}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
