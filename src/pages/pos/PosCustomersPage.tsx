import { useMemo, useState } from 'react'
import { Award, Plus, Search } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { usePlatform } from '../../store/PlatformContext'
import { usePos } from '../../store/PosContext'
import type { CurrencyCode } from '../../types/financial'
import { formatMoney, toCents } from '../../utils/money'

export function PosCustomersPage() {
  const { state: platformState, createCustomer } = usePlatform()
  const { posState, adjustLoyaltyPoints } = usePos()

  const [search, setSearch] = useState('')
  const [newCustOpen, setNewCustOpen] = useState(false)
  const [adjustCustId, setAdjustCustId] = useState<string | null>(null)
  const [ptsDelta, setPtsDelta] = useState('100')
  const [ptsReason, setPtsReason] = useState('Executive loyalty bonus')

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('+1 (555) 019-3000')
  const [taxId, setTaxId] = useState('')
  const [creditLimit, setCreditLimit] = useState('25000.00')

  const customers = useMemo(() => {
    const q = search.trim().toLowerCase()
    return platformState.customers.filter(
      (c) => !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q) || c.email.toLowerCase().includes(q),
    )
  }, [platformState.customers, search])

  const handleCreateCustomer = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    createCustomer({
      code: `CUST-${101 + platformState.customers.length}`,
      name: name.trim(),
      email: email.trim() || 'billing@customer.example',
      phone: phone.trim(),
      taxId: taxId.trim() || 'US-00-0000000',
      currency: 'USD' as CurrencyCode,
      paymentTermsDays: 30,
      creditLimitCents: toCents(creditLimit),
      status: 'Active',
    })
    setName('')
    setEmail('')
    setNewCustOpen(false)
  }

  const handleAdjustPoints = (e: React.FormEvent) => {
    e.preventDefault()
    if (!adjustCustId) return
    adjustLoyaltyPoints(adjustCustId, Number(ptsDelta) || 0, ptsReason)
    setAdjustCustId(null)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="relative min-w-[240px] flex-1 max-w-md">
          <Search className="absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search AR & POS customers..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-8 dark:border-slate-800 dark:bg-slate-900"
          />
        </div>
        <button
          type="button"
          onClick={() => setNewCustOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-700"
        >
          <Plus className="h-3.5 w-3.5" /> New Customer (Synced with AR)
        </button>
      </div>

      <Card title={`Customers & Loyalty Directory (${customers.length})`} subtitle="Shared single source of truth with Accounts Receivable — zero duplicate customer records" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-5 py-3">Code</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Tier</th>
                <th className="px-4 py-3 text-right">Loyalty Points</th>
                <th className="px-4 py-3 text-right">AR Balance</th>
                <th className="px-4 py-3 text-right">Credit Limit</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {customers.map((c) => {
                const loy = posState.loyaltyAccounts.find((l) => l.customerId === c.id)
                const openArCents = platformState.customerInvoices
                  .filter((inv) => inv.customerId === c.id && inv.status !== 'Paid')
                  .reduce((s, inv) => s + Math.max(0, inv.totalCents - inv.receivedCents), 0)
                return (
                  <tr key={c.id}>
                    <td className="px-5 py-3 font-mono-num font-semibold">{c.code}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{c.name}</div>
                      <div className="text-[11px] text-slate-500">{c.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={loy?.tier === 'Platinum' ? 'violet' : loy?.tier === 'Gold' ? 'amber' : 'sky'}>
                        {loy?.tier ?? 'Standard'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-bold text-emerald-600">
                      {loy?.pointsBalance ?? 0} pts
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">{formatMoney(openArCents)}</td>
                    <td className="px-4 py-3 text-right font-mono-num">{formatMoney(c.creditLimitCents)}</td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setAdjustCustId(c.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Award className="h-3.5 w-3.5 text-emerald-600" /> Adjust Points
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={newCustOpen} onClose={() => setNewCustOpen(false)} title="Create POS & AR Customer">
        <form onSubmit={handleCreateCustomer} className="space-y-3 text-xs">
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer Name *" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Billing Email" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <div className="grid grid-cols-2 gap-3">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            <input value={taxId} onChange={(e) => setTaxId(e.target.value)} placeholder="Tax ID" className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <input type="number" step="0.01" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} placeholder="Credit Limit ($)" className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNewCustOpen(false)} className="rounded-xl border px-3 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Create Customer</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!adjustCustId} onClose={() => setAdjustCustId(null)} title="Adjust Loyalty Points">
        <form onSubmit={handleAdjustPoints} className="space-y-3 text-xs">
          <input type="number" value={ptsDelta} onChange={(e) => setPtsDelta(e.target.value)} placeholder="Points Delta (e.g. 250 or -100)" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <input required value={ptsReason} onChange={(e) => setPtsReason(e.target.value)} placeholder="Reason" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdjustCustId(null)} className="rounded-xl border px-3 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Save Points</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
