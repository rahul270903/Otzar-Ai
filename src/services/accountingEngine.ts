import type {
  Account,
  BankAccount,
  BankTransaction,
  CashPosition,
  CurrencyCode,
  CustomerInvoice,
  FiscalPeriod,
  JournalEntry,
  JournalLine,
  Payment,
  SupplierInvoice,
  TreasuryAlert,
  TreasuryForecast,
  TreasuryHorizonDays,
  TreasuryScenario,
  ForecastPoint,
} from '../types/financial'
import { addCents, convertCents, SIMULATED_FX_RATES_FROM_USD, subCents } from '../utils/money'

export interface JournalValidationResult {
  valid: boolean
  errors: string[]
  totalDebitCents: number
  totalCreditCents: number
}

export function validateJournalEntry(
  lines: JournalLine[],
  period?: FiscalPeriod,
): JournalValidationResult {
  const errors: string[] = []

  if (period && period.status !== 'Open') {
    errors.push(`Fiscal period "${period.name}" is ${period.status} and cannot accept postings.`)
  }

  if (lines.length < 2) {
    errors.push('A journal entry must contain at least two lines (debit and credit).')
  }

  let totalDebitCents = 0
  let totalCreditCents = 0

  lines.forEach((line, idx) => {
    if (!line.accountId) {
      errors.push(`Line ${idx + 1}: Account is required.`)
    }
    if (line.debitCents < 0 || line.creditCents < 0) {
      errors.push(`Line ${idx + 1}: Amounts cannot be negative.`)
    }
    if (line.debitCents > 0 && line.creditCents > 0) {
      errors.push(`Line ${idx + 1}: A single line cannot have both debit and credit amounts.`)
    }
    if (line.debitCents === 0 && line.creditCents === 0) {
      errors.push(`Line ${idx + 1}: Enter either a debit or credit amount.`)
    }
    totalDebitCents = addCents(totalDebitCents, line.debitCents)
    totalCreditCents = addCents(totalCreditCents, line.creditCents)
  })

  if (totalDebitCents === 0 && totalCreditCents === 0) {
    errors.push('Journal entry total must be greater than zero.')
  } else if (totalDebitCents !== totalCreditCents) {
    errors.push(
      `Journal entry is out of balance by ${Math.abs(totalDebitCents - totalCreditCents) / 100} units.`,
    )
  }

  return {
    valid: errors.length === 0,
    errors,
    totalDebitCents,
    totalCreditCents,
  }
}

/**
 * Recomputes all account balances strictly from Posted and Reversed journal entries
 * (since a Reversed entry is offset by its posted Reversal entry).
 */
export function recalculateAccountBalances(
  accounts: Account[],
  journalEntries: JournalEntry[],
): Account[] {
  const deltaByAccount = new Map<string, { debit: number; credit: number }>()

  for (const entry of journalEntries) {
    if (entry.status !== 'Posted' && entry.status !== 'Reversed') continue
    for (const line of entry.lines) {
      const current = deltaByAccount.get(line.accountId) ?? { debit: 0, credit: 0 }
      deltaByAccount.set(line.accountId, {
        debit: addCents(current.debit, line.debitCents),
        credit: addCents(current.credit, line.creditCents),
      })
    }
  }

  return accounts.map((acc) => {
    const totals = deltaByAccount.get(acc.id) ?? { debit: 0, credit: 0 }
    const balanceCents =
      acc.normalBalance === 'Debit'
        ? subCents(totals.debit, totals.credit)
        : subCents(totals.credit, totals.debit)
    return {
      ...acc,
      balanceCents,
    }
  })
}

export interface TrialBalanceRow {
  accountId: string
  code: string
  name: string
  type: Account['type']
  debitCents: number
  creditCents: number
}

export interface TrialBalanceReport {
  rows: TrialBalanceRow[]
  totalDebitCents: number
  totalCreditCents: number
  isBalanced: boolean
}

export function computeTrialBalance(accounts: Account[]): TrialBalanceReport {
  const rows: TrialBalanceRow[] = []
  let totalDebitCents = 0
  let totalCreditCents = 0

  for (const acc of [...accounts].sort((a, b) => a.code.localeCompare(b.code))) {
    if (acc.balanceCents === 0) continue
    let debitCents = 0
    let creditCents = 0
    if (acc.normalBalance === 'Debit') {
      if (acc.balanceCents >= 0) debitCents = acc.balanceCents
      else creditCents = Math.abs(acc.balanceCents)
    } else {
      if (acc.balanceCents >= 0) creditCents = acc.balanceCents
      else debitCents = Math.abs(acc.balanceCents)
    }
    totalDebitCents = addCents(totalDebitCents, debitCents)
    totalCreditCents = addCents(totalCreditCents, creditCents)
    rows.push({
      accountId: acc.id,
      code: acc.code,
      name: acc.name,
      type: acc.type,
      debitCents,
      creditCents,
    })
  }

  return {
    rows,
    totalDebitCents,
    totalCreditCents,
    isBalanced: totalDebitCents === totalCreditCents,
  }
}

export interface FinancialStatements {
  revenueAccounts: Account[]
  expenseAccounts: Account[]
  totalRevenueCents: number
  totalExpenseCents: number
  netIncomeCents: number
  assetAccounts: Account[]
  liabilityAccounts: Account[]
  equityAccounts: Account[]
  totalAssetsCents: number
  totalLiabilitiesCents: number
  totalEquityCents: number
  totalLiabilitiesAndEquityCents: number
  balanceSheetBalanced: boolean
}

export function computeFinancialStatements(accounts: Account[]): FinancialStatements {
  const revenueAccounts = accounts.filter((a) => a.type === 'Revenue')
  const expenseAccounts = accounts.filter((a) => a.type === 'Expense')
  const assetAccounts = accounts.filter((a) => a.type === 'Asset')
  const liabilityAccounts = accounts.filter((a) => a.type === 'Liability')
  const equityAccounts = accounts.filter((a) => a.type === 'Equity')

  const totalRevenueCents = addCents(...revenueAccounts.map((a) => a.balanceCents))
  const totalExpenseCents = addCents(...expenseAccounts.map((a) => a.balanceCents))
  const netIncomeCents = subCents(totalRevenueCents, totalExpenseCents)

  const totalAssetsCents = addCents(...assetAccounts.map((a) => a.balanceCents))
  const totalLiabilitiesCents = addCents(...liabilityAccounts.map((a) => a.balanceCents))
  const baseEquityCents = addCents(...equityAccounts.map((a) => a.balanceCents))
  const totalEquityCents = addCents(baseEquityCents, netIncomeCents)
  const totalLiabilitiesAndEquityCents = addCents(totalLiabilitiesCents, totalEquityCents)

  return {
    revenueAccounts,
    expenseAccounts,
    totalRevenueCents,
    totalExpenseCents,
    netIncomeCents,
    assetAccounts,
    liabilityAccounts,
    equityAccounts,
    totalAssetsCents,
    totalLiabilitiesCents,
    totalEquityCents,
    totalLiabilitiesAndEquityCents,
    balanceSheetBalanced: totalAssetsCents === totalLiabilitiesAndEquityCents,
  }
}

export function computeCashPosition(
  bankAccounts: BankAccount[],
  customerInvoices: CustomerInvoice[],
  supplierInvoices: SupplierInvoice[],
  displayCurrency: CurrencyCode = 'USD',
): CashPosition {
  let totalCashCents = 0
  let operatingCashCents = 0
  let reserveCashCents = 0
  let restrictedCashCents = 0

  const byCurrency: Record<CurrencyCode, number> = {
    USD: 0,
    EUR: 0,
    GBP: 0,
    SGD: 0,
    AED: 0,
  }

  for (const bank of bankAccounts) {
    byCurrency[bank.currency] = addCents(byCurrency[bank.currency], bank.bankBalanceCents)
    const converted = convertCents(bank.bankBalanceCents, bank.currency, displayCurrency)
    totalCashCents = addCents(totalCashCents, converted)
    if (bank.accountType === 'Operating') {
      operatingCashCents = addCents(operatingCashCents, converted)
    } else if (bank.accountType === 'Treasury' || bank.accountType === 'Reserve') {
      reserveCashCents = addCents(reserveCashCents, converted)
    } else {
      restrictedCashCents = addCents(restrictedCashCents, converted)
    }
  }

  const openARCents = customerInvoices
    .filter((inv) => !inv.isCreditNote && inv.status !== 'Paid')
    .reduce(
      (sum, inv) =>
        addCents(sum, convertCents(subCents(inv.totalCents, inv.receivedCents), inv.currency, displayCurrency)),
      0,
    )

  const openAPCents = supplierInvoices
    .filter((inv) => !inv.isCreditNote && inv.status !== 'Paid')
    .reduce(
      (sum, inv) =>
        addCents(sum, convertCents(subCents(inv.totalCents, inv.paidCents), inv.currency, displayCurrency)),
      0,
    )

  return {
    id: 'cp-live',
    date: new Date().toISOString().slice(0, 10),
    totalCashCents,
    operatingCashCents,
    reserveCashCents,
    restrictedCashCents,
    projected30DayInflowCents: openARCents,
    projected30DayOutflowCents: openAPCents,
    netLiquidityCents: subCents(addCents(totalCashCents, openARCents), openAPCents),
    byCurrency,
  }
}

function resolveScenarioConfig(scenario: 'Base' | 'Optimistic' | 'Stress' | TreasuryScenario): TreasuryScenario {
  if (typeof scenario !== 'string') return scenario
  if (scenario === 'Optimistic') {
    return {
      id: 'sc-opt',
      name: 'Optimistic',
      description: '+18% inflows, -8% outflows',
      inflowMultiplierPct: 118,
      outflowMultiplierPct: 92,
      collectionDelayDays: 0,
      extraOpexCents: 0,
      capexCents: 0,
      extraFundingCents: 0,
      createdAt: '',
    }
  }
  if (scenario === 'Stress') {
    return {
      id: 'sc-stress',
      name: 'Stress',
      description: '-28% inflows, +24% outflows',
      inflowMultiplierPct: 72,
      outflowMultiplierPct: 124,
      collectionDelayDays: 15,
      extraOpexCents: 25_000_000,
      capexCents: 0,
      extraFundingCents: 0,
      createdAt: '',
    }
  }
  return {
    id: 'sc-base',
    name: 'Base Case',
    description: 'Baseline forecast',
    inflowMultiplierPct: 100,
    outflowMultiplierPct: 100,
    collectionDelayDays: 0,
    extraOpexCents: 0,
    capexCents: 0,
    extraFundingCents: 0,
    createdAt: '',
  }
}

export function generateTreasuryForecast(
  cashPosition: CashPosition,
  horizonDays: TreasuryHorizonDays,
  scenarioInput: 'Base' | 'Optimistic' | 'Stress' | TreasuryScenario,
  customerInvoices: CustomerInvoice[],
  supplierInvoices: SupplierInvoice[],
): TreasuryForecast {
  const sc = resolveScenarioConfig(scenarioInput)
  const buckets = horizonDays === 7 ? 7 : horizonDays === 30 ? 6 : horizonDays === 90 ? 9 : 12
  const stepDays = horizonDays === 7 ? 1 : Math.round(horizonDays / buckets)
  const minThresholdCents = 150_000_000 // $1.50M policy floor

  const inflowFactor = sc.inflowMultiplierPct / 100
  const outflowFactor = sc.outflowMultiplierPct / 100

  const startMs = new Date('2026-12-07T00:00:00Z').getTime()
  const openAR = customerInvoices.filter((i) => !i.isCreditNote && i.status !== 'Paid' && i.status !== 'Draft')
  const openAP = supplierInvoices.filter((i) => !i.isCreditNote && i.status !== 'Paid' && i.status !== 'Rejected')

  // Recurring baseline per day (~$16k/day revenue, ~$14k/day payroll/cloud)
  const recurringInflowPerDay = 1_600_000
  const recurringOutflowPerDay = 1_400_000

  const points: ForecastPoint[] = []
  let running = cashPosition.totalCashCents
  let minCashCents = running
  let totalInflowCents = 0
  let totalOutflowCents = 0

  for (let i = 1; i <= buckets; i++) {
    const bucketStartMs = startMs + (i - 1) * stepDays * 86400000
    const bucketEndMs = startMs + i * stepDays * 86400000
    const dt = new Date(bucketEndMs)

    // Sum actual AR due in this bucket (shifted by collectionDelayDays)
    let scheduledInflow = 0
    for (const inv of openAR) {
      const dueMs = new Date(`${inv.dueDate}T00:00:00Z`).getTime() + sc.collectionDelayDays * 86400000
      if ((i === 1 && dueMs <= bucketEndMs) || (dueMs > bucketStartMs && dueMs <= bucketEndMs)) {
        scheduledInflow = addCents(scheduledInflow, subCents(inv.totalCents, inv.receivedCents))
      }
    }

    // Sum actual AP due in this bucket
    let scheduledOutflow = 0
    for (const inv of openAP) {
      const dueMs = new Date(`${inv.dueDate}T00:00:00Z`).getTime()
      if ((i === 1 && dueMs <= bucketEndMs) || (dueMs > bucketStartMs && dueMs <= bucketEndMs)) {
        scheduledOutflow = addCents(scheduledOutflow, subCents(inv.totalCents, inv.paidCents))
      }
    }

    const baseInflow = addCents(scheduledInflow, recurringInflowPerDay * stepDays)
    const baseOutflow = addCents(scheduledOutflow, recurringOutflowPerDay * stepDays)

    let inflowCents = Math.round(baseInflow * inflowFactor)
    let outflowCents = Math.round(baseOutflow * outflowFactor)

    // Apply scenario one-off funding / capex in bucket 2 and extra opex spread evenly
    if (i === 2 && sc.extraFundingCents > 0) inflowCents = addCents(inflowCents, sc.extraFundingCents)
    if (i === 2 && sc.capexCents > 0) outflowCents = addCents(outflowCents, sc.capexCents)
    if (sc.extraOpexCents > 0) outflowCents = addCents(outflowCents, Math.round(sc.extraOpexCents / buckets))

    const closingCents = subCents(addCents(running, inflowCents), outflowCents)
    if (closingCents < minCashCents) minCashCents = closingCents
    totalInflowCents = addCents(totalInflowCents, inflowCents)
    totalOutflowCents = addCents(totalOutflowCents, outflowCents)

    points.push({
      date: dt.toISOString().slice(0, 10),
      label: horizonDays === 365 ? `M${i}` : `Day ${i * stepDays}`,
      openingCents: running,
      inflowCents,
      outflowCents,
      closingCents,
      actualClosingCents: i === 1 ? cashPosition.totalCashCents : undefined,
      minThresholdCents,
    })
    running = closingCents
  }

  const liquidityGapCents = minCashCents < minThresholdCents ? subCents(minThresholdCents, minCashCents) : 0
  const avgDailyNetBurn = Math.max(1, Math.round((totalOutflowCents - totalInflowCents) / horizonDays))
  const runwayDays =
    totalInflowCents >= totalOutflowCents
      ? 365
      : Math.min(365, Math.max(15, Math.round(cashPosition.totalCashCents / avgDailyNetBurn)))

  return {
    id: `fc-${horizonDays}-${sc.id}`,
    horizonDays,
    scenarioName: sc.name,
    generatedAt: new Date().toISOString(),
    points,
    totalInflowCents,
    totalOutflowCents,
    endingCashCents: running,
    minCashCents,
    liquidityGapCents,
    runwayDays,
  }
}

export function computeTreasuryAlerts(
  cashPos: CashPosition,
  forecast: TreasuryForecast,
  bankAccounts: BankAccount[],
  supplierInvoices: SupplierInvoice[],
  bankTransactions: BankTransaction[],
  displayCurrency: CurrencyCode = 'USD',
): TreasuryAlert[] {
  const alerts: TreasuryAlert[] = []

  if (forecast.minCashCents < 0) {
    alerts.push({
      id: 'alt-neg-cash',
      severity: 'High',
      category: 'Liquidity',
      title: 'Negative Projected Cash Position',
      detail: `Under ${forecast.scenarioName}, projected cash drops to ${formatSimple(forecast.minCashCents, displayCurrency)}.`,
      amountCents: forecast.minCashCents,
    })
  } else if (forecast.liquidityGapCents > 0) {
    alerts.push({
      id: 'alt-low-liq',
      severity: 'High',
      category: 'Liquidity',
      title: 'Policy Liquidity Floor Breach',
      detail: `Projected cash breaches the $1.50M minimum buffer by ${formatSimple(forecast.liquidityGapCents, displayCurrency)}.`,
      amountCents: forecast.liquidityGapCents,
    })
  }

  for (const inv of supplierInvoices) {
    if (inv.status !== 'Paid' && inv.status !== 'Rejected' && subCents(inv.totalCents, inv.paidCents) >= 10_000_000) {
      alerts.push({
        id: `alt-pay-${inv.id}`,
        severity: inv.status === 'Overdue' ? 'High' : 'Medium',
        category: 'Payment',
        title: `Large Obligation: ${inv.supplierName}`,
        detail: `${inv.invoiceNumber} due ${inv.dueDate} (${inv.status}).`,
        amountCents: subCents(inv.totalCents, inv.paidCents),
      })
    }
  }

  for (const tx of bankTransactions) {
    if (tx.status === 'Flagged') {
      alerts.push({
        id: `alt-tx-${tx.id}`,
        severity: 'High',
        category: 'Anomaly',
        title: `Unusual Cash Movement: ${tx.reference}`,
        detail: tx.description,
        amountCents: Math.abs(tx.amountCents),
      })
    }
  }

  if (cashPos.totalCashCents > 0) {
    for (const bank of bankAccounts) {
      const converted = convertCents(bank.bankBalanceCents, bank.currency, displayCurrency)
      const sharePct = Math.round((converted / cashPos.totalCashCents) * 100)
      if (sharePct >= 50) {
        alerts.push({
          id: `alt-conc-${bank.id}`,
          severity: 'Low',
          category: 'Concentration',
          title: `Cash Concentration: ${bank.name} (${sharePct}%)`,
          detail: `${sharePct}% of consolidated liquidity resides in a single institution.`,
          amountCents: converted,
        })
      }
    }

    const nonBaseTotal = bankAccounts
      .filter((b) => b.currency !== displayCurrency)
      .reduce((s, b) => addCents(s, convertCents(b.bankBalanceCents, b.currency, displayCurrency)), 0)
    const fxPct = Math.round((nonBaseTotal / cashPos.totalCashCents) * 100)
    if (fxPct >= 10) {
      alerts.push({
        id: 'alt-fx-exp',
        severity: 'Medium',
        category: 'Currency',
        title: `Non-${displayCurrency} FX Exposure (${fxPct}%)`,
        detail: `${formatSimple(nonBaseTotal, displayCurrency)} held in foreign currency accounts (simulated FX).`,
        amountCents: nonBaseTotal,
      })
    }
  }

  return alerts
}

function formatSimple(cents: number, currency: CurrencyCode): string {
  return `${currency} ${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export interface FXExposureRow {
  currency: CurrencyCode
  rateToBase: number
  cashNativeCents: number
  arNativeCents: number
  apNativeCents: number
  netNativeCents: number
  netBaseCents: number
  shockPlus5PctCents: number
  shockMinus5PctCents: number
}

export function computeFXExposure(
  bankAccounts: BankAccount[],
  customerInvoices: CustomerInvoice[],
  supplierInvoices: SupplierInvoice[],
  baseCurrency: CurrencyCode = 'USD',
): FXExposureRow[] {
  const currencies: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'SGD', 'AED']
  const rows: FXExposureRow[] = []

  for (const cur of currencies) {
    const cashNativeCents = bankAccounts
      .filter((b) => b.currency === cur)
      .reduce((s, b) => addCents(s, b.bankBalanceCents), 0)
    const arNativeCents = customerInvoices
      .filter((i) => i.currency === cur && i.status !== 'Paid' && i.status !== 'Draft')
      .reduce((s, i) => addCents(s, subCents(i.totalCents, i.receivedCents)), 0)
    const apNativeCents = supplierInvoices
      .filter((i) => i.currency === cur && i.status !== 'Paid' && i.status !== 'Rejected')
      .reduce((s, i) => addCents(s, subCents(i.totalCents, i.paidCents)), 0)

    if (cashNativeCents === 0 && arNativeCents === 0 && apNativeCents === 0 && cur !== baseCurrency) {
      continue
    }

    const netNativeCents = subCents(addCents(cashNativeCents, arNativeCents), apNativeCents)
    const netBaseCents = convertCents(netNativeCents, cur, baseCurrency)
    const rateToBase =
      SIMULATED_FX_RATES_FROM_USD[baseCurrency] / SIMULATED_FX_RATES_FROM_USD[cur]

    rows.push({
      currency: cur,
      rateToBase,
      cashNativeCents,
      arNativeCents,
      apNativeCents,
      netNativeCents,
      netBaseCents,
      shockPlus5PctCents: cur === baseCurrency ? 0 : Math.round(netBaseCents * 0.05),
      shockMinus5PctCents: cur === baseCurrency ? 0 : Math.round(netBaseCents * -0.05),
    })
  }

  return rows
}

export function detectDuplicateSupplierInvoices(invoices: SupplierInvoice[]): SupplierInvoice[][] {
  const groups = new Map<string, SupplierInvoice[]>()
  for (const inv of invoices) {
    if (inv.isCreditNote) continue
    const key = `${inv.supplierId}::${inv.totalCents}`
    const list = groups.get(key) ?? []
    list.push(inv)
    groups.set(key, list)
  }
  return Array.from(groups.values()).filter((g) => g.length > 1)
}

export function detectAnomalousTransactions(
  transactions: BankTransaction[],
  thresholdCents: number,
): BankTransaction[] {
  return transactions.filter((tx) => Math.abs(tx.amountCents) >= thresholdCents || tx.status === 'Flagged')
}

export function suggestBankMatches(
  tx: BankTransaction,
  payments: Payment[],
  customerInvoices: CustomerInvoice[],
  supplierInvoices: SupplierInvoice[],
): { entityType: 'Payment' | 'CustomerInvoice' | 'SupplierInvoice'; entityId: string; label: string; confidence: number } | null {
  const absAmount = Math.abs(tx.amountCents)

  for (const p of payments) {
    if (p.amountCents === absAmount) {
      return {
        entityType: 'Payment',
        entityId: p.id,
        label: `${p.paymentNumber} — ${p.counterpartyName}`,
        confidence: 96,
      }
    }
  }

  if (tx.type === 'Credit') {
    for (const inv of customerInvoices) {
      const remaining = subCents(inv.totalCents, inv.receivedCents)
      if (inv.totalCents === absAmount || remaining === absAmount) {
        return {
          entityType: 'CustomerInvoice',
          entityId: inv.id,
          label: `${inv.invoiceNumber} — ${inv.customerName}`,
          confidence: 92,
        }
      }
    }
  } else {
    for (const inv of supplierInvoices) {
      const remaining = subCents(inv.totalCents, inv.paidCents)
      if (inv.totalCents === absAmount || remaining === absAmount) {
        return {
          entityType: 'SupplierInvoice',
          entityId: inv.id,
          label: `${inv.invoiceNumber} — ${inv.supplierName}`,
          confidence: 91,
        }
      }
    }
  }

  return null
}
