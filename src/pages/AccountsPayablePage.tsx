import { useMemo, useState } from 'react'
import {
  CheckCircle2,
  CreditCard,
  FileText,
  Paperclip,
  Plus,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react'
import { usePlatform } from '../store/PlatformContext'
import type { CurrencyCode, InvoiceLineItem, Payment, Supplier, SupplierInvoice } from '../types/financial'
import { addCents, formatMoney, fromCents, subCents, toCents } from '../utils/money'
import { Badge, statusVariant } from '../components/ui/Badge'
import { Card, KpiCard } from '../components/ui/Card'
import { Modal } from '../components/ui/Modal'

export function AccountsPayablePage() {
  const {
    state,
    createSupplier,
    updateSupplier,
    createSupplierInvoice,
    approveSupplierInvoice,
    rejectSupplierInvoice,
    paySupplierInvoice,
  } = usePlatform()

  const [tab, setTab] = useState<'invoices' | 'suppliers' | 'aging' | 'payments'>('invoices')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')

  // Supplier Add / Edit Modal
  const [supModalOpen, setSupModalOpen] = useState(false)
  const [editingSup, setEditingSup] = useState<Supplier | null>(null)
  const [supName, setSupName] = useState('')
  const [supEmail, setSupEmail] = useState('')
  const [supPhone, setSupPhone] = useState('+1 (555) 010-2000')
  const [supAddress, setSupAddress] = useState('')
  const [supTaxId, setSupTaxId] = useState('')
  const [supTerms, setSupTerms] = useState('30')
  const [supExpAcc, setSupExpAcc] = useState('acc-6100')
  const [supBankHint, setSupBankHint] = useState('ACH •••• 0000')

  // Supplier Profile Modal
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null)

  // Invoice Capture Modal (with line items)
  const [invModalOpen, setInvModalOpen] = useState(false)
  const [invNum, setInvNum] = useState(`BILL-${8804 + state.supplierInvoices.length}`)
  const [invSupId, setInvSupId] = useState(state.suppliers[0]?.id ?? '')
  const [invExpAcc, setInvExpAcc] = useState('acc-5000')
  const [invIssueDate, setInvIssueDate] = useState('2026-12-07')
  const [invDueDate, setInvDueDate] = useState('2026-12-28')
  const [invDesc, setInvDesc] = useState('')
  const [invAttachment, setInvAttachment] = useState('')
  const [invIsCredit, setInvIsCredit] = useState(false)
  const [invSubmitImmediately, setInvSubmitImmediately] = useState(true)
  const [invLines, setInvLines] = useState<
    Array<{ id: string; description: string; qty: string; unitPrice: string; tax: string }>
  >([{ id: 'il-1', description: 'Cloud Compute Services', qty: '1', unitPrice: '0.00', tax: '0.00' }])

  // Invoice Detail / Reject / Pay Modals
  const [selectedInvoice, setSelectedInvoice] = useState<SupplierInvoice | null>(null)
  const [rejectTarget, setRejectTarget] = useState<SupplierInvoice | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [payTarget, setPayTarget] = useState<SupplierInvoice | null>(null)
  const [payAmount, setPayAmount] = useState('')
  const [payBankId, setPayBankId] = useState(state.bankAccounts[0]?.id ?? '')
  const [payMethod, setPayMethod] = useState<Payment['method']>('ACH')
  const [payReference, setPayReference] = useState('')
  const [payDate, setPayDate] = useState('2026-12-07')

  const openAP = useMemo(
    () =>
      state.supplierInvoices
        .filter((i) => !i.isCreditNote && i.status !== 'Paid' && i.status !== 'Rejected')
        .reduce((s, i) => addCents(s, subCents(i.totalCents, i.paidCents)), 0),
    [state.supplierInvoices],
  )

  const overdueAP = useMemo(
    () =>
      state.supplierInvoices
        .filter((i) => i.status === 'Overdue')
        .reduce((s, i) => addCents(s, subCents(i.totalCents, i.paidCents)), 0),
    [state.supplierInvoices],
  )

  const pendingApprovalAP = useMemo(
    () => state.supplierInvoices.filter((i) => i.status === 'PendingApproval').length,
    [state.supplierInvoices],
  )

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase()
    return state.supplierInvoices.filter((i) => {
      if (statusFilter !== 'ALL' && i.status !== statusFilter) return false
      if (!q) return true
      return (
        i.invoiceNumber.toLowerCase().includes(q) ||
        i.supplierName.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q)
      )
    })
  }, [state.supplierInvoices, search, statusFilter])

  const agingBuckets = useMemo(() => {
    const refDate = new Date('2026-12-07T00:00:00Z').getTime()
    const buckets = { current: 0, d30: 0, d60: 0, d90: 0, d90plus: 0 }
    for (const inv of state.supplierInvoices) {
      if (inv.isCreditNote || inv.status === 'Paid' || inv.status === 'Rejected') continue
      const rem = subCents(inv.totalCents, inv.paidCents)
      const due = new Date(`${inv.dueDate}T00:00:00Z`).getTime()
      const daysPast = Math.floor((refDate - due) / 86400000)
      if (daysPast <= 0) buckets.current = addCents(buckets.current, rem)
      else if (daysPast <= 30) buckets.d30 = addCents(buckets.d30, rem)
      else if (daysPast <= 60) buckets.d60 = addCents(buckets.d60, rem)
      else if (daysPast <= 90) buckets.d90 = addCents(buckets.d90, rem)
      else buckets.d90plus = addCents(buckets.d90plus, rem)
    }
    return buckets
  }, [state.supplierInvoices])

  const outboundPayments = useMemo(
    () => state.payments.filter((p) => p.direction === 'Outbound'),
    [state.payments],
  )

  const openNewSupplier = () => {
    setEditingSup(null)
    setSupName('')
    setSupEmail('')
    setSupPhone('+1 (555) 010-2000')
    setSupAddress('')
    setSupTaxId('')
    setSupTerms('30')
    setSupExpAcc('acc-6100')
    setSupBankHint('ACH •••• 0000')
    setSupModalOpen(true)
  }

  const openEditSupplier = (s: Supplier, e: React.MouseEvent) => {
    e.stopPropagation()
    setEditingSup(s)
    setSupName(s.name)
    setSupEmail(s.email)
    setSupPhone(s.phone)
    setSupAddress(s.address ?? '')
    setSupTaxId(s.taxId)
    setSupTerms(String(s.paymentTermsDays))
    setSupExpAcc(s.defaultExpenseAccountId)
    setSupBankHint(s.bankAccountHint)
    setSupModalOpen(true)
  }

  const handleSaveSupplier = (e: React.FormEvent) => {
    e.preventDefault()
    if (!supName.trim()) return
    if (editingSup) {
      updateSupplier(editingSup.id, {
        name: supName.trim(),
        email: supEmail.trim(),
        phone: supPhone.trim(),
        address: supAddress.trim(),
        taxId: supTaxId.trim(),
        paymentTermsDays: Number(supTerms) || 30,
        defaultExpenseAccountId: supExpAcc,
        bankAccountHint: supBankHint.trim(),
      })
      setSupModalOpen(false)
      return
    }
    createSupplier({
      code: `SUP-${105 + state.suppliers.length}`,
      name: supName.trim(),
      email: supEmail.trim() || 'ap@vendor.example',
      phone: supPhone.trim(),
      address: supAddress.trim(),
      taxId: supTaxId.trim() || 'US-00-0000000',
      currency: 'USD' as CurrencyCode,
      paymentTermsDays: Number(supTerms) || 30,
      defaultExpenseAccountId: supExpAcc,
      bankAccountHint: supBankHint.trim() || 'ACH •••• 0000',
      status: 'Active',
    })
    setSupModalOpen(false)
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

  const handleCaptureInvoice = (e: React.FormEvent) => {
    e.preventDefault()
    const sup = state.suppliers.find((s) => s.id === invSupId)
    if (!sup || invTotalCents <= 0) return
    const res = createSupplierInvoice({
      invoiceNumber: invNum.trim() || `BILL-${Date.now().toString().slice(-4)}`,
      supplierId: sup.id,
      supplierName: sup.name,
      issueDate: invIssueDate,
      dueDate: invDueDate,
      currency: sup.currency ?? 'USD',
      subtotalCents: invSubtotalCents,
      taxCents: invTaxCents,
      totalCents: invTotalCents,
      expenseAccountId: invExpAcc || sup.defaultExpenseAccountId,
      description: invDesc.trim() || computedInvLines[0]?.description || 'Vendor services',
      lines: computedInvLines,
      attachments: invAttachment.trim() ? [invAttachment.trim()] : [],
      isCreditNote: invIsCredit,
      submitForApproval: invSubmitImmediately,
    })
    if (res.ok) {
      setInvDesc('')
      setInvAttachment('')
      setInvModalOpen(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard label="Total Open Payables" value={formatMoney(openAP)} subtext="Unpaid supplier obligations" />
        <KpiCard label="Overdue Payables" value={formatMoney(overdueAP)} subtext="Requires immediate scheduling" trend={overdueAP > 0 ? 'Action Needed' : 'Clear'} trendPositive={overdueAP === 0} />
        <KpiCard label="Pending Approval" value={String(pendingApprovalAP)} subtext="Awaiting Controller sign-off" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              { id: 'invoices', label: 'Supplier Invoices' },
              { id: 'suppliers', label: 'Suppliers Directory' },
              { id: 'aging', label: 'Payables Aging' },
              { id: 'payments', label: 'Payment History' },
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

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openNewSupplier}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Plus className="h-3.5 w-3.5" /> Add Supplier
          </button>
          <button
            type="button"
            onClick={() => {
              setInvNum(`BILL-${8804 + state.supplierInvoices.length}`)
              setInvLines([{ id: `il-${Date.now()}`, description: '', qty: '1', unitPrice: '0.00', tax: '0.00' }])
              setInvModalOpen(true)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <FileText className="h-3.5 w-3.5" /> Capture Invoice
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
                placeholder="Search invoice # or supplier..."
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
              <option value="PendingApproval">Pending Approval</option>
              <option value="Approved">Approved</option>
              <option value="PartiallyPaid">Partially Paid</option>
              <option value="Overdue">Overdue</option>
              <option value="Paid">Paid</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>

          <Card noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-5 py-3.5">Invoice #</th>
                    <th className="px-4 py-3.5">Supplier</th>
                    <th className="px-4 py-3.5">Due Date</th>
                    <th className="px-4 py-3.5 text-right">Total</th>
                    <th className="px-4 py-3.5 text-right">Balance</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredInvoices.map((inv) => {
                    const rem = subCents(inv.totalCents, inv.paidCents)
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => setSelectedInvoice(inv)}
                        className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-5 py-3.5 font-mono-num font-semibold">{inv.invoiceNumber}</td>
                        <td className="px-4 py-3.5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{inv.supplierName}</div>
                          <div className="text-[11px] text-slate-500">{inv.description}</div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-slate-500">{inv.dueDate}</td>
                        <td className="px-4 py-3.5 text-right font-mono-num">{formatMoney(inv.totalCents, inv.currency)}</td>
                        <td className="px-4 py-3.5 text-right font-mono-num font-semibold">{formatMoney(rem, inv.currency)}</td>
                        <td className="px-4 py-3.5">
                          <Badge variant={statusVariant(inv.status)}>{inv.status}</Badge>
                        </td>
                        <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex gap-1.5">
                            {(inv.status === 'PendingApproval' || inv.status === 'Draft') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => approveSupplierInvoice(inv.id)}
                                  className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                                >
                                  <CheckCircle2 className="mr-1 inline h-3 w-3" />Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectTarget(inv)
                                    setRejectReason('')
                                  }}
                                  className="rounded-lg border border-rose-200 px-2 py-1 text-[11px] text-rose-600 hover:bg-rose-50"
                                >
                                  <XCircle className="inline h-3 w-3" />
                                </button>
                              </>
                            )}
                            {(inv.status === 'Approved' || inv.status === 'Overdue' || inv.status === 'PartiallyPaid') && rem > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayTarget(inv)
                                  setPayAmount(fromCents(rem).toFixed(2))
                                  setPayReference(`${payMethod}-${inv.invoiceNumber}`)
                                }}
                                className="whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                <CreditCard className="mr-1 inline h-3 w-3" />Pay (Sim)
                              </button>
                            )}
                          </div>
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

      {tab === 'suppliers' && (
        <Card noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-4 py-3.5">Supplier Name</th>
                  <th className="px-4 py-3.5">Terms</th>
                  <th className="px-4 py-3.5">Bank Hint</th>
                  <th className="px-4 py-3.5 text-right">Open Balance</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.suppliers.map((s) => {
                  const supOpen = state.supplierInvoices
                    .filter((i) => i.supplierId === s.id && i.status !== 'Paid' && i.status !== 'Rejected')
                    .reduce((sum, i) => addCents(sum, subCents(i.totalCents, i.paidCents)), 0)
                  return (
                    <tr
                      key={s.id}
                      onClick={() => setSelectedSupplier(s)}
                      className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-5 py-3.5 font-mono-num font-semibold">{s.code}</td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium">{s.name}</div>
                        <div className="text-[11px] text-slate-500">{s.email} • {s.taxId}</div>
                      </td>
                      <td className="px-4 py-3.5">Net {s.paymentTermsDays}</td>
                      <td className="px-4 py-3.5 text-slate-500">{s.bankAccountHint}</td>
                      <td className="px-4 py-3.5 text-right font-mono-num font-semibold">{formatMoney(supOpen)}</td>
                      <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={(e) => openEditSupplier(s, e)}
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

      {tab === 'payments' && (
        <Card title="Outbound Payment History" subtitle="All disbursements are simulated within OTZAR Ai">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] uppercase text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2.5">Payment #</th>
                  <th className="py-2.5">Date</th>
                  <th className="py-2.5">Supplier</th>
                  <th className="py-2.5">Method &amp; Ref</th>
                  <th className="py-2.5 text-right">Amount</th>
                  <th className="py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {outboundPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 font-mono-num font-semibold">{p.paymentNumber}</td>
                    <td className="py-3 text-slate-500">{p.date}</td>
                    <td className="py-3 font-medium">{p.counterpartyName}</td>
                    <td className="py-3">{p.method} • {p.reference}</td>
                    <td className="py-3 text-right font-mono-num font-semibold">{formatMoney(p.amountCents, p.currency)}</td>
                    <td className="py-3 text-right"><Badge variant={statusVariant(p.status)}>{p.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Add / Edit Supplier Modal */}
      <Modal open={supModalOpen} onClose={() => setSupModalOpen(false)} title={editingSup ? `Edit ${editingSup.name}` : 'Add Supplier'}>
        <form onSubmit={handleSaveSupplier} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Supplier Name</label>
            <input required value={supName} onChange={(e) => setSupName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Email</label>
              <input type="email" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Phone</label>
              <input value={supPhone} onChange={(e) => setSupPhone(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Address</label>
            <input value={supAddress} onChange={(e) => setSupAddress(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Tax ID</label>
              <input value={supTaxId} onChange={(e) => setSupTaxId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Bank Details Hint</label>
              <input value={supBankHint} onChange={(e) => setSupBankHint(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Payment Terms (Days)</label>
              <input type="number" value={supTerms} onChange={(e) => setSupTerms(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Default Expense Account</label>
              <select value={supExpAcc} onChange={(e) => setSupExpAcc(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                {state.accounts.filter((a) => a.type === 'Expense').map((a) => (
                  <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSupModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Save Supplier</button>
          </div>
        </form>
      </Modal>

      {/* Capture Supplier Invoice Modal (Line Items) */}
      <Modal open={invModalOpen} onClose={() => setInvModalOpen(false)} title="Capture Supplier Invoice" maxWidth="max-w-2xl">
        <form onSubmit={handleCaptureInvoice} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Invoice #</label>
              <input required value={invNum} onChange={(e) => setInvNum(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Supplier</label>
              <select value={invSupId} onChange={(e) => setInvSupId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                {state.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Expense Account</label>
              <select value={invExpAcc} onChange={(e) => setInvExpAcc(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                {state.accounts.filter((a) => a.type === 'Expense').map((a) => (
                  <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Invoice Date</label>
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
                onClick={() => setInvLines((p) => [...p, { id: `il-${Date.now()}`, description: '', qty: '1', unitPrice: '0.00', tax: '0.00' }])}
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
                  placeholder="Line description"
                  className="col-span-5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  type="number"
                  min="1"
                  value={l.qty}
                  onChange={(e) => setInvLines((p) => p.map((x, i) => (i === idx ? { ...x, qty: e.target.value } : x)))}
                  placeholder="Qty"
                  className="col-span-2 rounded-lg border border-slate-200 px-2 py-1.5 text-right text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  type="number"
                  step="0.01"
                  value={l.unitPrice}
                  onChange={(e) => setInvLines((p) => p.map((x, i) => (i === idx ? { ...x, unitPrice: e.target.value } : x)))}
                  placeholder="Price"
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

          <div className="grid grid-cols-2 gap-3">
            <input value={invDesc} onChange={(e) => setInvDesc(e.target.value)} placeholder="Bill memo / summary" className="rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            <div className="flex items-center gap-2">
              <Paperclip className="h-3.5 w-3.5 text-slate-400" />
              <input value={invAttachment} onChange={(e) => setInvAttachment(e.target.value)} placeholder="Attachment (e.g. bill.pdf)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-2.5 text-xs dark:bg-slate-800">
            <span>Subtotal: {formatMoney(invSubtotalCents)} • Tax: {formatMoney(invTaxCents)}</span>
            <strong className="font-mono-num text-sm">Total: {formatMoney(invTotalCents)}</strong>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4 text-xs">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={invIsCredit} onChange={(e) => setInvIsCredit(e.target.checked)} />
                Credit Note
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={invSubmitImmediately} onChange={(e) => setInvSubmitImmediately(e.target.checked)} />
                Submit for Approval
              </label>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setInvModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium">Cancel</button>
              <button type="submit" disabled={invTotalCents <= 0} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Save Invoice</button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Supplier Profile Modal */}
      <Modal
        open={!!selectedSupplier}
        onClose={() => setSelectedSupplier(null)}
        title={selectedSupplier ? `${selectedSupplier.code} — ${selectedSupplier.name}` : ''}
        subtitle={selectedSupplier ? `${selectedSupplier.email} • ${selectedSupplier.phone} • Tax ID: ${selectedSupplier.taxId}` : ''}
        maxWidth="max-w-2xl"
      >
        {selectedSupplier && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              <div>Address: <strong>{selectedSupplier.address || 'On file'}</strong></div>
              <div>Payment Terms: <strong>Net {selectedSupplier.paymentTermsDays}</strong></div>
              <div>Bank Details: <strong>{selectedSupplier.bankAccountHint}</strong></div>
              <div>Currency: <strong>{selectedSupplier.currency ?? 'USD'}</strong></div>
            </div>
            <div>
              <h4 className="mb-2 font-semibold uppercase tracking-wider text-slate-500">Supplier Invoices</h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.supplierInvoices
                  .filter((i) => i.supplierId === selectedSupplier.id)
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

      {/* Supplier Invoice Detail Modal */}
      <Modal
        open={!!selectedInvoice}
        onClose={() => setSelectedInvoice(null)}
        title={selectedInvoice ? `${selectedInvoice.invoiceNumber} — ${selectedInvoice.supplierName}` : ''}
        subtitle={selectedInvoice ? `Issued ${selectedInvoice.issueDate} • Due ${selectedInvoice.dueDate}` : ''}
        maxWidth="max-w-xl"
      >
        {selectedInvoice && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              <div>Status: <Badge variant={statusVariant(selectedInvoice.status)}>{selectedInvoice.status}</Badge></div>
              <div>Paid: <strong className="font-mono-num">{formatMoney(selectedInvoice.paidCents)}</strong> / <strong className="font-mono-num">{formatMoney(selectedInvoice.totalCents)}</strong></div>
            </div>
            <p className="text-slate-600 dark:text-slate-300">{selectedInvoice.description}</p>
            {selectedInvoice.lines && selectedInvoice.lines.length > 0 && (
              <table className="w-full text-left">
                <thead className="border-b text-[11px] uppercase text-slate-500">
                  <tr><th className="py-1.5">Item</th><th className="py-1.5 text-right">Qty</th><th className="py-1.5 text-right">Total</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedInvoice.lines.map((l) => (
                    <tr key={l.id}><td className="py-1.5">{l.description}</td><td className="py-1.5 text-right">{l.quantity}</td><td className="py-1.5 text-right font-mono-num">{formatMoney(l.totalCents)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </Modal>

      {/* Reject Invoice Modal */}
      <Modal open={!!rejectTarget} onClose={() => setRejectTarget(null)} title={`Reject ${rejectTarget?.invoiceNumber ?? ''}`}>
        <div className="space-y-4">
          <input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Rejection reason..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRejectTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs">Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (rejectTarget) {
                  rejectSupplierInvoice(rejectTarget.id, rejectReason)
                  setRejectTarget(null)
                }
              }}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Confirm Reject
            </button>
          </div>
        </div>
      </Modal>

      {/* Execute Simulated Payment Modal (Full or Partial) */}
      <Modal
        open={!!payTarget}
        onClose={() => setPayTarget(null)}
        title={`Simulate Vendor Payment — ${payTarget?.invoiceNumber ?? ''}`}
        subtitle="Supports full or partial payment • Updates AP, Bank & General Ledger"
      >
        {payTarget && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-3.5 text-xs dark:bg-slate-800">
              <div>Payee: <strong>{payTarget.supplierName}</strong></div>
              <div className="mt-1">Remaining Balance: <strong className="font-mono-num">{formatMoney(subCents(payTarget.totalCents, payTarget.paidCents))}</strong></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Payment Amount (USD)</label>
                <input type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Payment Date</label>
                <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Disbursement Bank Account</label>
                <select value={payBankId} onChange={(e) => setPayBankId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                  {state.bankAccounts.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({formatMoney(b.bankBalanceCents, b.currency)})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Payment Rail (Simulated)</label>
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as Payment['method'])} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                  <option value="ACH">ACH Transfer</option>
                  <option value="Wire">Fedwire / SWIFT</option>
                  <option value="SEPA">SEPA Credit</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Payment Reference</label>
              <input value={payReference} onChange={(e) => setPayReference(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  const res = paySupplierInvoice(payTarget.id, payBankId, payMethod, toCents(payAmount), payReference, payDate)
                  if (res.ok) setPayTarget(null)
                }}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Execute Simulated Payment
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
