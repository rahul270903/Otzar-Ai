import React from 'react'
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { PlatformProvider, usePlatform } from '../store/PlatformContext'
import { computeFinancialStatements, computeTrialBalance } from '../services/accountingEngine'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <PlatformProvider>{children}</PlatformProvider>
)

describe('Phase 2 End-to-End Financial Workflows', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('Workflow A: Supplier -> Invoice -> Approve -> Partial & Full Payment updates AP, Bank, and GL Trial Balance', () => {
    const { result } = renderHook(() => usePlatform(), { wrapper })

    act(() => {
      result.current.createSupplier({
        code: 'SUP-900',
        name: 'Cloudflare Enterprise',
        email: 'billing@cf.example',
        phone: '+1 555-0100',
        taxId: 'US-99-1234567',
        paymentTermsDays: 30,
        defaultExpenseAccountId: 'acc-5000',
        bankAccountHint: 'ACH •••• 1111',
        status: 'Active',
      })
    })

    const sup = result.current.state.suppliers.find((s) => s.code === 'SUP-900')!
    expect(sup).toBeDefined()

    // Capture invoice
    act(() => {
      const res = result.current.createSupplierInvoice({
        invoiceNumber: 'BILL-9001',
        supplierId: sup.id,
        supplierName: sup.name,
        issueDate: '2026-12-07',
        dueDate: '2026-12-30',
        currency: 'USD',
        subtotalCents: 1_000_000,
        taxCents: 0,
        totalCents: 1_000_000,
        expenseAccountId: 'acc-5000',
        description: 'WAF & CDN Enterprise',
        submitForApproval: true,
      })
      expect(res.ok).toBe(true)
    })

    // Duplicate invoice number for same supplier must be rejected
    act(() => {
      const dup = result.current.createSupplierInvoice({
        invoiceNumber: 'BILL-9001',
        supplierId: sup.id,
        supplierName: sup.name,
        issueDate: '2026-12-07',
        dueDate: '2026-12-30',
        currency: 'USD',
        subtotalCents: 1_000_000,
        taxCents: 0,
        totalCents: 1_000_000,
        expenseAccountId: 'acc-5000',
        description: 'Duplicate test',
        submitForApproval: true,
      })
      expect(dup.ok).toBe(false)
    })

    const inv = result.current.state.supplierInvoices.find((i) => i.invoiceNumber === 'BILL-9001')!
    const bankBefore = result.current.state.bankAccounts.find((b) => b.id === 'bank-1')!.bankBalanceCents

    // Approve & post AP accrual
    act(() => {
      const res = result.current.approveSupplierInvoice(inv.id)
      expect(res.ok).toBe(true)
    })

    // Partial payment ($4,000 of $10,000)
    act(() => {
      const res = result.current.paySupplierInvoice(inv.id, 'bank-1', 'ACH', 400_000)
      expect(res.ok).toBe(true)
    })

    const afterPartial = result.current.state.supplierInvoices.find((i) => i.id === inv.id)!
    expect(afterPartial.status).toBe('PartiallyPaid')
    expect(afterPartial.paidCents).toBe(400_000)

    // Remaining payment ($6,000)
    act(() => {
      const res = result.current.paySupplierInvoice(inv.id, 'bank-1', 'ACH', 600_000)
      expect(res.ok).toBe(true)
    })

    const afterFull = result.current.state.supplierInvoices.find((i) => i.id === inv.id)!
    expect(afterFull.status).toBe('Paid')
    expect(afterFull.paidCents).toBe(1_000_000)

    const bankAfter = result.current.state.bankAccounts.find((b) => b.id === 'bank-1')!.bankBalanceCents
    expect(bankAfter).toBe(bankBefore - 1_000_000)

    const tb = computeTrialBalance(result.current.state.accounts)
    expect(tb.isBalanced).toBe(true)
  })

  it('Workflow B: Customer -> Draft Invoice -> Approve & Issue -> Multi-Invoice & Unallocated Receipt', () => {
    const { result } = renderHook(() => usePlatform(), { wrapper })

    act(() => {
      result.current.createCustomer({
        code: 'CUS-900',
        name: 'Helios Robotics',
        email: 'ap@helios.example',
        phone: '+1 555-0200',
        taxId: 'US-88-7654321',
        paymentTermsDays: 30,
        creditLimitCents: 20_000_000,
        status: 'Active',
      })
    })

    const cus = result.current.state.customers.find((c) => c.code === 'CUS-900')!

    act(() => {
      result.current.createCustomerInvoice({
        invoiceNumber: 'INV-C-9001',
        customerId: cus.id,
        customerName: cus.name,
        issueDate: '2026-12-07',
        dueDate: '2026-12-30',
        currency: 'USD',
        subtotalCents: 500_000,
        taxCents: 0,
        totalCents: 500_000,
        revenueAccountId: 'acc-4000',
        description: 'Phase 2 Draft Invoice',
        issueImmediately: false,
      })
    })

    const draftInv = result.current.state.customerInvoices.find((i) => i.invoiceNumber === 'INV-C-9001')!
    expect(draftInv.status).toBe('Draft')

    act(() => {
      const res = result.current.approveAndIssueCustomerInvoice(draftInv.id)
      expect(res.ok).toBe(true)
    })

    const issuedInv = result.current.state.customerInvoices.find((i) => i.id === draftInv.id)!
    expect(issuedInv.status).toBe('Sent')

    // Multi-invoice / unallocated receipt ($7,500 total, $5,000 allocated, $2,500 unallocated)
    act(() => {
      const res = result.current.allocateMultiCustomerReceipt({
        customerId: cus.id,
        bankAccountId: 'bank-1',
        method: 'Wire',
        totalAmountCents: 750_000,
        allocations: [{ invoiceId: issuedInv.id, amountCents: 500_000 }],
      })
      expect(res.ok).toBe(true)
    })

    const paidInv = result.current.state.customerInvoices.find((i) => i.id === issuedInv.id)!
    expect(paidInv.status).toBe('Paid')
    const latestReceipt = result.current.state.payments[0]
    expect(latestReceipt.unallocatedCents).toBe(250_000)

    const stmts = computeFinancialStatements(result.current.state.accounts)
    expect(stmts.balanceSheetBalanced).toBe(true)
  })

  it('Workflow C & D: Manual Journal Lifecycle + Bank Reconciliation Zero-Variance Guard', () => {
    const { result } = renderHook(() => usePlatform(), { wrapper })

    let entryId = ''
    act(() => {
      const res = result.current.createJournalEntry({
        date: '2026-12-07',
        periodId: 'per-2026-12',
        memo: 'Phase 2 manual accrual',
        reference: 'MAN-901',
        submitForApproval: true,
        lines: [
          { id: '1', accountId: 'acc-6100', accountCode: '6100', accountName: 'Software', description: 'Tooling', debitCents: 250_000, creditCents: 0 },
          { id: '2', accountId: 'acc-2100', accountCode: '2100', accountName: 'Accrued', description: 'Accrual', debitCents: 0, creditCents: 250_000 },
        ],
      })
      expect(res.ok).toBe(true)
      entryId = res.entryId!
    })

    act(() => {
      expect(result.current.approveJournalEntry(entryId).ok).toBe(true)
    })
    expect(result.current.state.journalEntries.find((j) => j.id === entryId)?.status).toBe('Approved')

    act(() => {
      expect(result.current.postJournalEntry(entryId).ok).toBe(true)
    })
    expect(result.current.state.journalEntries.find((j) => j.id === entryId)?.status).toBe('Posted')

    // Reconciliation with non-zero variance and no adjustment must fail
    act(() => {
      const badRec = result.current.completeReconciliation({
        bankAccountId: 'bank-1',
        periodId: 'per-2026-12',
        statementDate: '2026-12-07',
        statementEndingBalanceCents: 100_000,
      })
      expect(badRec.ok).toBe(false)
    })

    // Reconciliation matching exact ledger balance must succeed
    const bank1 = result.current.state.bankAccounts.find((b) => b.id === 'bank-1')!
    act(() => {
      const goodRec = result.current.completeReconciliation({
        bankAccountId: 'bank-1',
        periodId: 'per-2026-12',
        statementDate: '2026-12-07',
        statementEndingBalanceCents: bank1.ledgerBalanceCents,
      })
      expect(goodRec.ok).toBe(true)
    })
  })
})
