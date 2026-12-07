import { useMemo, useState } from 'react'
import {
  BellRing,
  CheckCircle2,
  DollarSign,
  FilePlus,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react'
import { usePlatform } from '../store/PlatformContext'
import type { CurrencyCode, Customer, CustomerInvoice, InvoiceLineItem, Payment } from '../types/financial'
import { addCents, formatMoney, fromCents, subCents, toCents } from '../utils/money'
import { Badge, statusVariant } from '../components/ui/Badge'
import { Card, KpiCard } from '../components/ui/Card'
import { Modal } from '../components/ui/Modal'

export function AccountsReceivablePage() {
  const {
    state,
    createCustomer,
    updateCustomer,
    createCustomerInvoice,
    approveAndIssueCustomerInvoice,
    recordCustomerReceipt,
    allocateMultiCustomerReceipt,
    sendCollectionReminder,
  } = usePlatform()

  const [tab, setTab] = useState<'invoices' | 'customers' | 'aging' | 'receipts'>('invoices')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')

  // Customer Add / Edit Modal
  const [cusModalOpen, setCusModalOpen] = useState(false)
  const [editingCus, setEditingCus] = useState<Customer | null>(null)
  const [cusName, setCusName] = useState('')
  const [cusEmail, setCusEmail] = useState('')
  const [cusPhone, setCusPhone] = useState('+1 (555) 018-9900')
  const [cusAddress, setCusAddress] = useState('')
  const [cusTaxId, setCusTaxId] = useState('')
  const [cusTerms, setCusTerms] = useState('30')

  // Customer Profile & Invoice Detail Modals
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [selectedInvoice, setSelectedInvoice] = useState<CustomerInvoice | null>(null)

  // Issue Invoice Modal (Multi-line)
  const [invModalOpen, setInvModalOpen] = useState(false)
  const [invNum, setInvNum] = useState(`INV-C-${1045 + state.customerInvoices.length}`)
  const [invCusId, setInvCusId] = useState(state.customers[0]?.id ?? '')
  const [invRevAccId, setInvRevAccId] = useState('acc-4000')
  const [invIssueDate, setInvIssueDate] = useState('2026-12-07')
  const [invDueDate, setInvDueDate] = useState('2026-12-30')
  const [invDesc, setInvDesc] = useState('')
  const [invIssueNow, setInvIssueNow] = useState(true)
  const [invLines, setInvLines] = useState<
    Array<{ id: string; description: string; qty: string; unitPrice: string; tax: string }>
  >([{ id: 'cl-1', description: 'Enterprise Platform Subscription', qty: '1', unitPrice: '0.00', tax: '0.00' }])

  // Single Receipt Modal
  const [rcpTarget, setRcpTarget] = useState<CustomerInvoice | null>(null)
  const [rcpAmount, setRcpAmount] = useState('')
  const [rcpBankId, setRcpBankId] = useState(state.bankAccounts[0]?.id ?? '')
  const [rcpMethod, setRcpMethod] = useState<Payment['method']>('ACH')

  // Multi-Invoice Receipt Modal
  const [multiRcpOpen, setMultiRcpOpen] = useState(false)
  const [multiCusId, setMultiCusId] = useState(state.customers[0]?.id ?? '')
  const [multiBankId, setMultiBankId] = useState(state.bankAccounts[0]?.id ?? '')
  const [multiMethod, setMultiMethod] = useState<Payment['method']>('ACH')
  const [multiTotal, setMultiTotal] = useState('0.00')
  const [multiAllocMap, setMultiAllocMap] = useState<Record<string, string>>({})

  const openAR = useMemo(
    () =>
      state.customerInvoices
        .filter((i) => !i.isCreditNote && i.status !== 'Paid' && i.status !== 'Draft')
        .reduce((s, i) => addCents(s, subCents(i.totalCents, i.receivedCents)), 0),
    [state.customerInvoices],
  )

  const overdueAR = useMemo(
    () =>
      state.customerInvoices
        .filter((i) => i.status === 'Overdue')
        .reduce((s, i) => addCents(s, subCents(i.totalCents, i.receivedCents)), 0),
    [state.customerInvoices],
  )

  const collectedTotal = useMemo(
    () => state.customerInvoices.reduce((s, i) => addCents(s, i.receivedCents), 0),
    [state.customerInvoices],
  )

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase()
    return state.customerInvoices.filter((i) => {
      if (statusFilter !== 'ALL' && i.status !== statusFilter) return false
      if (!q) return true
      return (
        i.invoiceNumber.toLowerCase().includes(q) ||
        i.customerName.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q)
      )
    })
  }, [state.customerInvoices, search, statusFilter])

  const agingBuckets = useMemo(() => {
    const refDate = new Date('2026-12-07T00:00:00Z').getTime()
    const buckets = { current: 0, d30: 0, d60: 0, d90: 0, d90plus: 0 }
    for (const inv of state.customerInvoices) {
      if (inv.isCreditNote || inv.status === 'Paid' || inv.status === 'Draft') continue
      const rem = subCents(inv.totalCents, inv.receivedCents)
      const due = new Date(`${inv.dueDate}T00:00:00Z`).getTime()
      const daysPast = Math.floor((refDate - due) / 86400000)
      if (daysPast <= 0) buckets.current = addCents(buckets.current, rem)
      else if (daysPast <= 30) buckets.d30 = addCents(buckets.d30, rem)
      else if (daysPast <= 60) buckets.d60 = addCents(buckets.d60, rem)
      else if (daysPast <= 90) buckets.d90 = addCents(buckets.d90, rem)
      else buckets.d90plus = addCents(buckets.d90plus, rem)
    }
    return buckets
  }, [state.customerInvoices])

  const openInvoicesForMultiCus = useMemo(
    () =>
      state.customerInvoices.filter(
        (i) => i.customerId === multiCusId && i.status !== 'Paid' && i.status !== 'Draft' && subCents(i.totalCents, i.receivedCents) > 0,
      ),
    [state.customerInvoices, multiCusId],
  )

  const openNewCustomer = () => {
    setEditingCus(null)
    setCusName('')
    setCusEmail('')
    setCusPhone('+1 (555) 018-9900')
    setCusAddress('')
    setCusTaxId('')
    setCusTerms('30')
    setCusModalOpen(true)
  }

  const openEditCustomer = (c: Customer, e: React.MouseEvent) => {
    e.stopPropagation()
    setEditingCus(c)
    setCusName(c.name)
    setCusEmail(c.email)
    setCusPhone(c.phone)
    setCusAddress(c.billingAddress ?? '')
    setCusTaxId(c.taxId)
    setCusTerms(String(c.paymentTermsDays))
    setCusModalOpen(true)
  }

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault()
    if (!cusName.trim()) return
    if (editingCus) {
      updateCustomer(editingCus.id, {
        name: cusName.trim(),
        email: cusEmail.trim(),
        phone: cusPhone.trim(),
        billingAddress: cusAddress.trim(),
        taxId: cusTaxId.trim(),
        paymentTermsDays: Number(cusTerms) || 30,
      })
      setCusModalOpen(false)
      return
    }
    createCustomer({
      code: `CUS-${205 + state.customers.length}`,
      name: cusName.trim(),
      email: cusEmail.trim() || 'billing@customer.example',
      phone: cusPhone.trim(),
      billingAddress: cusAddress.trim(),
      taxId: cusTaxId.trim() || 'US-00-1122334',
      currency: 'USD' as CurrencyCode,
      paymentTermsDays: Number(cusTerms) || 30,
      creditLimitCents: 30_000_000,
      status: 'Active',
    })
    setCusModalOpen(false)
  }

  const computedInvLines: InvoiceLineItem[] = invLines.map((l) => {
    const qty = Math.max(1, Number(l.qty) || 1)
    const unitCents = toCents(l.unitPrice)
    const taxCents = toCents(l.tax)
    return {
      id: l.id,
      description: l.description,
      quantity: qty,
      unitPriceCents: unitCents,
      taxCents,
      totalCents: addCents(qty * unitCents, taxCents),
    }
  })

  const invSubtotalCents = addCents(...computedInvLines.map((l) => l.quantity * l.unitPriceCents))
  const invTaxCents = addCents(...computedInvLines.map((l) => l.taxCents))
  const invTotalCents = addCents(invSubtotalCents, invTaxCents)

  const handleCreateInvoice = (e: React.FormEvent) => {
    e.preventDefault()
    const cus = state.customers.find((c) => c.id === invCusId)
    if (!cus || invTotalCents <= 0) return
    createCustomerInvoice({
      invoiceNumber: invNum.trim() || `INV-C-${Date.now().toString().slice(-4)}`,
      customerId: cus.id,
      customerName: cus.name,
      issueDate: invIssueDate,
      dueDate: invDueDate,
      currency: cus.currency ?? 'USD',
      subtotalCents: invSubtotalCents,
      taxCents: invTaxCents,
      totalCents: invTotalCents,
      revenueAccountId: invRevAccId,
      description: invDesc.trim() || computedInvLines[0]?.description || 'Enterprise SaaS License',
      lines: computedInvLines,
      issueImmediately: invIssueNow,
    })
    setInvDesc('')
    setInvModalOpen(false)
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard label="Total Open Receivables" value={formatMoney(openAR)} subtext="Outstanding customer balances" />
        <KpiCard label="Overdue Receivables" value={formatMoney(overdueAR)} subtext="Past due collections" trend={overdueAR > 0 ? 'Follow Up' : 'Current'} trendPositive={overdueAR === 0} />
        <KpiCard label="Collected YTD" value={formatMoney(collectedTotal)} subtext="Allocated customer receipts" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              { id: 'invoices', label: 'Customer Invoices' },
              { id: 'customers', label: 'Customers Directory' },
              { id: 'aging', label: 'Receivables Aging' },
              { id: 'receipts', label: 'Receipts History' },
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

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNewCustomer}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Plus className="h-3.5 w-3.5" /> Add Customer
          </button>
          <button
            type="button"
            onClick={() => {
              setMultiAllocMap({})
              setMultiTotal('0.00')
              setMultiRcpOpen(true)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            <DollarSign className="h-3.5 w-3.5" /> Allocate Receipt
          </button>
          <button
            type="button"
            onClick={() => {
              setInvNum(`INV-C-${1045 + state.customerInvoices.length}`)
              setInvLines([{ id: `cl-${Date.now()}`, description: '', qty: '1', unitPrice: '0.00', tax: '0.00' }])
              setInvModalOpen(true)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <FilePlus className="h-3.5 w-3.5" /> Create Invoice
          </button>
        </div>
      </div>

      {tab === 'invoices' && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] max-w-md flex-1">
              <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search invoice # or customer..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-800 dark:bg-slate-900"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-800 dark:bg-slate-900"
            >
              <option value="ALL">All Statuses</option>
              <option value="Draft">Draft</option>
              <option value="Sent">Sent</option>
              <option value="PartiallyPaid">Partially Paid</option>
              <option value="Overdue">Overdue</option>
              <option value="Paid">Paid</option>
            </select>
          </div>

          <Card noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-5 py-3.5">Invoice #</th>
                    <th className="px-4 py-3.5">Customer</th>
                    <th className="px-4 py-3.5">Due Date</th>
                    <th className="px-4 py-3.5 text-right">Total</th>
                    <th className="px-4 py-3.5 text-right">Open Balance</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredInvoices.map((inv) => {
                    const rem = subCents(inv.totalCents, inv.receivedCents)
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => setSelectedInvoice(inv)}
                        className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-5 py-3.5 font-mono-num font-semibold">{inv.invoiceNumber}</td>
                        <td className="px-4 py-3.5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{inv.customerName}</div>
                          <div className="text-[11px] text-slate-500">{inv.description}</div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-slate-500">{inv.dueDate}</td>
                        <td className="px-4 py-3.5 text-right font-mono-num">{formatMoney(inv.totalCents, inv.currency)}</td>
                        <td className="px-4 py-3.5 text-right font-mono-num font-semibold">{formatMoney(rem, inv.currency)}</td>
                        <td className="px-4 py-3.5">
                          <Badge variant={statusVariant(inv.status)}>{inv.status}</Badge>
                        </td>
                        <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                          {inv.status === 'Draft' ? (
                            <button
                              type="button"
                              onClick={() => approveAndIssueCustomerInvoice(inv.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Approve &amp; Issue
                            </button>
                          ) : (
                            rem > 0 && (
                              <div className="inline-flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => sendCollectionReminder(inv.id)}
                                  className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 dark:border-slate-700"
                                >
                                  <BellRing className="mr-1 inline h-3 w-3" />Remind
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRcpTarget(inv)
                                    setRcpAmount(fromCents(rem).toFixed(2))
                                  }}
                                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                                >
                                  <DollarSign className="mr-0.5 inline h-3 w-3" />Receipt
                                </button>
                              </div>
                            )
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {tab === 'customers' && (
        <Card noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-4 py-3.5">Customer</th>
                  <th className="px-4 py-3.5">Terms</th>
                  <th className="px-4 py-3.5 text-right">Open AR</th>
                  <th className="px-4 py-3.5 text-right">Credit Limit</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.customers.map((c) => {
                  const custOpen = state.customerInvoices
                    .filter((i) => i.customerId === c.id && i.status !== 'Paid' && i.status !== 'Draft')
                    .reduce((sum, i) => addCents(sum, subCents(i.totalCents, i.receivedCents)), 0)
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedCustomer(c)}
                      className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-5 py-3.5 font-mono-num font-semibold">{c.code}</td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium">{c.name}</div>
                        <div className="text-[11px] text-slate-500">{c.email} • {c.taxId}</div>
                      </td>
                      <td className="px-4 py-3.5">Net {c.paymentTermsDays}</td>
                      <td className="px-4 py-3.5 text-right font-mono-num font-semibold">{formatMoney(custOpen)}</td>
                      <td className="px-4 py-3.5 text-right font-mono-num">{formatMoney(c.creditLimitCents)}</td>
                      <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={(e) => openEditCustomer(c, e)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 dark:border-slate-700"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'aging' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <KpiCard label="Current (Not Due)" value={formatMoney(agingBuckets.current)} />
          <KpiCard label="1–30 Days" value={formatMoney(agingBuckets.d30)} />
          <KpiCard label="31–60 Days" value={formatMoney(agingBuckets.d60)} />
          <KpiCard label="61–90 Days" value={formatMoney(agingBuckets.d90)} />
          <KpiCard label="Over 90 Days" value={formatMoney(agingBuckets.d90plus)} />
        </div>
      )}

      {tab === 'receipts' && (
        <Card title="Inbound Receipt History">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] uppercase text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2.5">Receipt #</th>
                  <th className="py-2.5">Date</th>
                  <th className="py-2.5">Customer</th>
                  <th className="py-2.5">Method &amp; Allocation</th>
                  <th className="py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.payments
                  .filter((p) => p.direction === 'Inbound')
                  .map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 font-mono-num font-semibold">{p.paymentNumber}</td>
                      <td className="py-3 text-slate-500">{p.date}</td>
                      <td className="py-3 font-medium">{p.counterpartyName}</td>
                      <td className="py-3">
                        {p.method} • {p.invoiceIds.length} invoice(s)
                        {p.unallocatedCents ? ` • Unallocated: ${formatMoney(p.unallocatedCents)}` : ''}
                      </td>
                      <td className="py-3 text-right font-mono-num font-semibold">{formatMoney(p.amountCents, p.currency)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Add / Edit Customer Modal */}
      <Modal open={cusModalOpen} onClose={() => setCusModalOpen(false)} title={editingCus ? `Edit ${editingCus.name}` : 'Add Customer'}>
        <form onSubmit={handleSaveCustomer} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Customer Name</label>
            <input required value={cusName} onChange={(e) => setCusName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Billing Email</label>
              <input type="email" value={cusEmail} onChange={(e) => setCusEmail(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Phone</label>
              <input value={cusPhone} onChange={(e) => setCusPhone(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Billing Address</label>
            <input value={cusAddress} onChange={(e) => setCusAddress(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Tax ID</label>
              <input value={cusTaxId} onChange={(e) => setCusTaxId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Terms (Days)</label>
              <input type="number" value={cusTerms} onChange={(e) => setCusTerms(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCusModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Save Customer</button>
          </div>
        </form>
      </Modal>

      {/* Create Customer Invoice Modal (Multi-Line) */}
      <Modal open={invModalOpen} onClose={() => setInvModalOpen(false)} title="Create Customer Invoice" maxWidth="max-w-2xl">
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Invoice #</label>
              <input required value={invNum} onChange={(e) => setInvNum(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Customer</label>
              <select value={invCusId} onChange={(e) => setInvCusId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Revenue Account</label>
              <select value={invRevAccId} onChange={(e) => setInvRevAccId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                {state.accounts.filter((a) => a.type === 'Revenue').map((a) => (
                  <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Issue Date</label>
              <input type="date" value={invIssueDate} onChange={(e) => setInvIssueDate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Due Date</label>
              <input type="date" value={invDueDate} onChange={(e) => setInvDueDate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">Line Items</span>
              <button
                type="button"
                onClick={() => setInvLines((p) => [...p, { id: `cl-${Date.now()}`, description: '', qty: '1', unitPrice: '0.00', tax: '0.00' }])}
                className="font-semibold text-emerald-600"
              >
                + Add Line
              </button>
            </div>
            {invLines.map((l, idx) => (
              <div key={l.id} className="grid grid-cols-12 items-center gap-2">
                <input
                  required
                  value={l.description}
                  onChange={(e) => setInvLines((p) => p.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))}
                  placeholder="Service / subscription description"
                  className="col-span-5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  type="number"
                  min="1"
                  value={l.qty}
                  onChange={(e) => setInvLines((p) => p.map((x, i) => (i === idx ? { ...x, qty: e.target.value } : x)))}
                  className="col-span-2 rounded-lg border border-slate-200 px-2 py-1.5 text-right text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  type="number"
                  step="0.01"
                  value={l.unitPrice}
                  onChange={(e) => setInvLines((p) => p.map((x, i) => (i === idx ? { ...x, unitPrice: e.target.value } : x)))}
                  placeholder="Unit Price"
                  className="col-span-2 rounded-lg border border-slate-200 px-2 py-1.5 text-right font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  type="number"
                  step="0.01"
                  value={l.tax}
                  onChange={(e) => setInvLines((p) => p.map((x, i) => (i === idx ? { ...x, tax: e.target.value } : x)))}
                  placeholder="Tax"
                  className="col-span-2 rounded-lg border border-slate-200 px-2 py-1.5 text-right font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  disabled={invLines.length <= 1}
                  onClick={() => setInvLines((p) => p.filter((_, i) => i !== idx))}
                  className="col-span-1 flex justify-center text-slate-400 hover:text-rose-500 disabled:opacity-30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <input value={invDesc} onChange={(e) => setInvDesc(e.target.value)} placeholder="Invoice summary note..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />

          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-2.5 text-xs dark:bg-slate-800">
            <span>Subtotal: {formatMoney(invSubtotalCents)} • Tax: {formatMoney(invTaxCents)}</span>
            <strong className="font-mono-num text-sm">Total: {formatMoney(invTotalCents)}</strong>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={invIssueNow} onChange={(e) => setInvIssueNow(e.target.checked)} />
              Approve &amp; Issue immediately (posts AR journal to GL)
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setInvModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium">Cancel</button>
              <button type="submit" disabled={invTotalCents <= 0} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {invIssueNow ? 'Issue & Post to GL' : 'Save as Draft'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Customer Profile Modal */}
      <Modal
        open={!!selectedCustomer}
        onClose={() => setSelectedCustomer(null)}
        title={selectedCustomer ? `${selectedCustomer.code} — ${selectedCustomer.name}` : ''}
        subtitle={selectedCustomer ? `${selectedCustomer.email} • ${selectedCustomer.phone}` : ''}
        maxWidth="max-w-2xl"
      >
        {selectedCustomer && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              <div>Billing Address: <strong>{selectedCustomer.billingAddress || 'On file'}</strong></div>
              <div>Terms: <strong>Net {selectedCustomer.paymentTermsDays}</strong></div>
              <div>Tax ID: <strong>{selectedCustomer.taxId}</strong></div>
              <div>Credit Limit: <strong className="font-mono-num">{formatMoney(selectedCustomer.creditLimitCents)}</strong></div>
            </div>
            <div>
              <h4 className="mb-2 font-semibold uppercase tracking-wider text-slate-500">Customer Invoices</h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.customerInvoices
                  .filter((i) => i.customerId === selectedCustomer.id)
                  .map((i) => (
                    <div key={i.id} className="flex items-center justify-between py-2">
                      <span><strong>{i.invoiceNumber}</strong> • Due {i.dueDate}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num">{formatMoney(i.totalCents)}</span>
                        <Badge variant={statusVariant(i.status)}>{i.status}</Badge>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Customer Invoice Detail & Printable View Modal */}
      <Modal
        open={!!selectedInvoice}
        onClose={() => setSelectedInvoice(null)}
        title={`Invoice ${selectedInvoice?.invoiceNumber ?? ''}`}
        subtitle={selectedInvoice ? `${selectedInvoice.customerName} • Issued ${selectedInvoice.issueDate}` : ''}
        maxWidth="max-w-2xl"
      >
        {selectedInvoice && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
              <div>
                <div className="text-sm font-bold">{selectedInvoice.customerName}</div>
                <div className="text-slate-500">Due Date: {selectedInvoice.dueDate}</div>
              </div>
              <div className="text-right">
                <Badge variant={statusVariant(selectedInvoice.status)}>{selectedInvoice.status}</Badge>
                <div className="mt-1 font-mono-num text-base font-bold">{formatMoney(selectedInvoice.totalCents)}</div>
              </div>
            </div>
            <p className="text-slate-600 dark:text-slate-300">{selectedInvoice.description}</p>
            {selectedInvoice.lines && selectedInvoice.lines.length > 0 && (
              <table className="w-full text-left">
                <thead className="border-b text-[11px] uppercase text-slate-500">
                  <tr><th className="py-1.5">Description</th><th className="py-1.5 text-right">Qty</th><th className="py-1.5 text-right">Unit Price</th><th className="py-1.5 text-right">Total</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedInvoice.lines.map((l) => (
                    <tr key={l.id}>
                      <td className="py-1.5">{l.description}</td>
                      <td className="py-1.5 text-right">{l.quantity}</td>
                      <td className="py-1.5 text-right font-mono-num">{formatMoney(l.unitPriceCents)}</td>
                      <td className="py-1.5 text-right font-mono-num font-semibold">{formatMoney(l.totalCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="flex items-center justify-between border-t pt-3 dark:border-slate-800">
              <span>Received: <strong className="font-mono-num">{formatMoney(selectedInvoice.receivedCents)}</strong> • Open: <strong className="font-mono-num">{formatMoney(subCents(selectedInvoice.totalCents, selectedInvoice.receivedCents))}</strong></span>
              <button
                type="button"
                onClick={() => window.print()}
                className="no-print inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Print Invoice
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Single Receipt Modal */}
      <Modal open={!!rcpTarget} onClose={() => setRcpTarget(null)} title={`Allocate Customer Receipt — ${rcpTarget?.invoiceNumber ?? ''}`}>
        {rcpTarget && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800">
              Customer: <strong>{rcpTarget.customerName}</strong> • Open Balance:{' '}
              <strong className="font-mono-num">{formatMoney(subCents(rcpTarget.totalCents, rcpTarget.receivedCents))}</strong>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Receipt Amount (USD)</label>
              <input type="number" step="0.01" value={rcpAmount} onChange={(e) => setRcpAmount(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Deposit Bank Account</label>
                <select value={rcpBankId} onChange={(e) => setRcpBankId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                  {state.bankAccounts.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Method</label>
                <select value={rcpMethod} onChange={(e) => setRcpMethod(e.target.value as Payment['method'])} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                  <option value="ACH">ACH</option>
                  <option value="Wire">Wire</option>
                  <option value="Card">Card</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRcpTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  const res = recordCustomerReceipt(rcpTarget.id, toCents(rcpAmount), rcpBankId, rcpMethod)
                  if (res.ok) setRcpTarget(null)
                }}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Record &amp; Allocate Receipt
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Multi-Invoice / Unallocated Receipt Modal */}
      <Modal
        open={multiRcpOpen}
        onClose={() => setMultiRcpOpen(false)}
        title="Record & Allocate Customer Receipt"
        subtitle="Allocate a single customer payment across multiple invoices or leave unallocated credit"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block font-medium">Customer</label>
              <select
                value={multiCusId}
                onChange={(e) => {
                  setMultiCusId(e.target.value)
                  setMultiAllocMap({})
                }}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Deposit Bank</label>
              <select value={multiBankId} onChange={(e) => setMultiBankId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                {state.bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Method</label>
              <select value={multiMethod} onChange={(e) => setMultiMethod(e.target.value as Payment['method'])} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <option value="ACH">ACH</option>
                <option value="Wire">Wire</option>
                <option value="Card">Card</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Total Receipt (USD)</label>
              <input type="number" step="0.01" value={multiTotal} onChange={(e) => setMultiTotal(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="font-semibold">Open Invoices for Customer</div>
            {openInvoicesForMultiCus.length === 0 ? (
              <p className="text-slate-500">No open invoices — full amount will be recorded as unallocated receipt.</p>
            ) : (
              openInvoicesForMultiCus.map((inv) => {
                const openBal = subCents(inv.totalCents, inv.receivedCents)
                return (
                  <div key={inv.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-800">
                    <div>
                      <span className="font-mono-num font-semibold">{inv.invoiceNumber}</span> • Open:{' '}
                      <span className="font-mono-num">{formatMoney(openBal)}</span>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={multiAllocMap[inv.id] ?? ''}
                      onChange={(e) => setMultiAllocMap((p) => ({ ...p, [inv.id]: e.target.value }))}
                      className="w-32 rounded-lg border border-slate-200 px-2.5 py-1 text-right font-mono-num dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                )
              })
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMultiRcpOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 font-medium">Cancel</button>
            <button
              type="button"
              onClick={() => {
                const allocations = Object.entries(multiAllocMap)
                  .map(([invoiceId, val]) => ({ invoiceId, amountCents: toCents(val) }))
                  .filter((a) => a.amountCents > 0)
                const res = allocateMultiCustomerReceipt({
                  customerId: multiCusId,
                  bankAccountId: multiBankId,
                  method: multiMethod,
                  totalAmountCents: toCents(multiTotal),
                  allocations,
                })
                if (res.ok) setMultiRcpOpen(false)
              }}
              className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white"
            >
              Confirm Allocation
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
