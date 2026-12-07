import { describe, expect, it } from 'vitest'
import { INITIAL_PLATFORM_STATE } from '../data/seedData'
import {
  computeCashPosition,
  computeFinancialStatements,
  computeTrialBalance,
  detectAnomalousTransactions,
  detectDuplicateSupplierInvoices,
  generateTreasuryForecast,
  recalculateAccountBalances,
  suggestBankMatches,
  validateJournalEntry,
} from '../services/accountingEngine'
import { addCents, subCents, toCents } from '../utils/money'

describe('Decimal-Safe Money Utilities', () => {
  it('converts decimal strings and floats to exact integer cents without IEEE-754 drift', () => {
    expect(toCents(19.99)).toBe(1999)
    expect(toCents('1,234.56')).toBe(123456)
    expect(toCents('0.005')).toBe(1)
    expect(addCents(1050, 2025)).toBe(3075)
    expect(subCents(5000, 1999)).toBe(3001)
  })
})

describe('Double-Entry Accounting & Ledger Integrity', () => {
  const openPeriod = INITIAL_PLATFORM_STATE.fiscalPeriods.find((p) => p.status === 'Open')
  const lockedPeriod = INITIAL_PLATFORM_STATE.fiscalPeriods.find((p) => p.status === 'Locked')

  it('validates balanced journal entries in an open period', () => {
    const res = validateJournalEntry(
      [
        { id: '1', accountId: 'acc-6100', accountCode: '6100', accountName: 'Software', description: 'SaaS', debitCents: 50000, creditCents: 0 },
        { id: '2', accountId: 'acc-1010', accountCode: '1010', accountName: 'Cash', description: 'Bank', debitCents: 0, creditCents: 50000 },
      ],
      openPeriod,
    )
    expect(res.valid).toBe(true)
    expect(res.totalDebitCents).toBe(50000)
    expect(res.totalCreditCents).toBe(50000)
  })

  it('rejects out-of-balance entries and locked periods', () => {
    const unbalanced = validateJournalEntry(
      [
        { id: '1', accountId: 'acc-6100', accountCode: '6100', accountName: 'Software', description: 'SaaS', debitCents: 50000, creditCents: 0 },
        { id: '2', accountId: 'acc-1010', accountCode: '1010', accountName: 'Cash', description: 'Bank', debitCents: 0, creditCents: 49900 },
      ],
      openPeriod,
    )
    expect(unbalanced.valid).toBe(false)

    const locked = validateJournalEntry(
      [
        { id: '1', accountId: 'acc-6100', accountCode: '6100', accountName: 'Software', description: 'SaaS', debitCents: 10000, creditCents: 0 },
        { id: '2', accountId: 'acc-1010', accountCode: '1010', accountName: 'Cash', description: 'Bank', debitCents: 0, creditCents: 10000 },
      ],
      lockedPeriod,
    )
    expect(locked.valid).toBe(false)
  })

  it('reconciles seed Trial Balance and Balance Sheet to the exact cent', () => {
    const tb = computeTrialBalance(INITIAL_PLATFORM_STATE.accounts)
    expect(tb.isBalanced).toBe(true)
    expect(tb.totalDebitCents).toBe(tb.totalCreditCents)

    const stmts = computeFinancialStatements(INITIAL_PLATFORM_STATE.accounts)
    expect(stmts.balanceSheetBalanced).toBe(true)
    expect(stmts.totalAssetsCents).toBe(stmts.totalLiabilitiesAndEquityCents)
    expect(stmts.netIncomeCents).toBe(subCents(stmts.totalRevenueCents, stmts.totalExpenseCents))
  })

  it('offsets posted balances cleanly when a reversal entry is posted', () => {
    const baseEntry = INITIAL_PLATFORM_STATE.journalEntries[1]
    const reversal = {
      ...baseEntry,
      id: 'je-rev-test',
      status: 'Posted' as const,
      lines: baseEntry.lines.map((l) => ({
        ...l,
        debitCents: l.creditCents,
        creditCents: l.debitCents,
      })),
    }
    const afterReversal = recalculateAccountBalances(
      INITIAL_PLATFORM_STATE.accounts,
      [...INITIAL_PLATFORM_STATE.journalEntries, reversal],
    )
    const tb = computeTrialBalance(afterReversal)
    expect(tb.isBalanced).toBe(true)
  })
})

describe('AP/AR Subledger, Banking Matching & Anomaly Detection', () => {
  it('detects duplicate supplier invoices by supplier + amount', () => {
    const dupList = [
      ...INITIAL_PLATFORM_STATE.supplierInvoices,
      { ...INITIAL_PLATFORM_STATE.supplierInvoices[0], id: 'sinv-dup', invoiceNumber: 'BILL-8801-DUP' },
    ]
    const dups = detectDuplicateSupplierInvoices(dupList)
    expect(dups.length).toBe(1)
  })

  it('flags anomalous bank transactions exceeding threshold', () => {
    const flagged = detectAnomalousTransactions(
      INITIAL_PLATFORM_STATE.bankTransactions,
      INITIAL_PLATFORM_STATE.aiSettings.anomalyThresholdCents,
    )
    expect(flagged.some((t) => t.id === 'btx-4')).toBe(true)
  })

  it('suggests high-confidence matches for unmatched bank transactions', () => {
    const unmatched = INITIAL_PLATFORM_STATE.bankTransactions.find((t) => t.id === 'btx-3')!
    const match = suggestBankMatches(
      unmatched,
      INITIAL_PLATFORM_STATE.payments,
      INITIAL_PLATFORM_STATE.customerInvoices,
      INITIAL_PLATFORM_STATE.supplierInvoices,
    )
    expect(match).not.toBeNull()
    expect(match?.entityId).toBe('cinv-1')
    expect(match?.confidence).toBeGreaterThanOrEqual(90)
  })
})

describe('KESAFOR Ai Treasury & Governance Roles', () => {
  it('computes consolidated cash position and stress scenario forecasts', () => {
    const cash = computeCashPosition(
      INITIAL_PLATFORM_STATE.bankAccounts,
      INITIAL_PLATFORM_STATE.customerInvoices,
      INITIAL_PLATFORM_STATE.supplierInvoices,
      'USD',
    )
    expect(cash.totalCashCents).toBeGreaterThan(0)

    const baseFc = generateTreasuryForecast(cash, 30, 'Base', [], [])
    const stressFc = generateTreasuryForecast(cash, 30, 'Stress', [], [])
    expect(baseFc.points.length).toBe(6)
    expect(stressFc.minCashCents).toBeLessThanOrEqual(baseFc.minCashCents)
  })

  it('enforces segregation of duties in role definitions', () => {
    const apClerk = INITIAL_PLATFORM_STATE.roles.find((r) => r.role === 'APClerk')!
    const cfo = INITIAL_PLATFORM_STATE.roles.find((r) => r.role === 'CFO')!
    expect(apClerk.canPostJournal).toBe(false)
    expect(apClerk.canApprovePayments).toBe(false)
    expect(cfo.approvalLimitCents).toBeNull()
    expect(cfo.canClosePeriod).toBe(true)
  })
})
