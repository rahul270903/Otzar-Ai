import type {
  Account,
  BankTransaction,
  PlatformState,
  TransactionClassificationSuggestion,
} from '../types/financial'
import type { POSState } from '../types/pos'
import { convertCents, formatMoney, subCents } from '../utils/money'
import {
  computeCashPosition,
  computeFinancialStatements,
  computeTrialBalance,
  detectDuplicateSupplierInvoices,
  generateTreasuryForecast,
} from './accountingEngine'

export interface CopilotResponse {
  text: string
  refs: string[]
  structuredRows?: Array<{ label: string; value: string }>
  actionPath?: string
  actionLabel?: string
  followUps: string[]
}

export function answerCopilotQuery(
  prompt: string,
  state: PlatformState,
  posState?: POSState,
): CopilotResponse {
  const q = prompt.trim().toLowerCase()
  const cur = state.displayCurrency
  const conv = (cents: number) => convertCents(cents, 'USD', cur)

  // POS & Retail Intelligence (when posState is provided)
  if (posState) {
    const activeSales = posState.sales.filter((s) => s.status !== 'Voided')
    const todayStr = new Date().toISOString().slice(0, 10)
    const todaySales = activeSales.filter((s) => s.date === todayStr)
    const totalSalesCents = activeSales.reduce((sum, s) => sum + s.totalCents, 0)
    const netSalesCents = activeSales.reduce(
      (sum, s) => sum + (s.subtotalCents - s.lineDiscountCents - s.orderDiscountCents - s.loyaltyDiscountCents),
      0,
    )
    const totalCogsCents = activeSales.reduce((sum, s) => sum + s.cogsCents, 0)
    const grossProfitCents = netSalesCents - totalCogsCents

    if (q.includes('sell today') || q.includes('sold today') || q.includes('today sales')) {
      const todayTotal = todaySales.reduce((sum, s) => sum + s.totalCents, 0)
      return {
        text:
          todaySales.length > 0
            ? `Today (${todayStr}), OTZAR POS recorded ${todaySales.length} completed sale(s) totaling ${formatMoney(conv(todayTotal), cur)}. Across all recorded periods, ${activeSales.length} POS sales total ${formatMoney(conv(totalSalesCents), cur)}.`
            : `No POS sales have been recorded for today (${todayStr}) yet. Total historical POS sales across ${activeSales.length} transactions equal ${formatMoney(conv(totalSalesCents), cur)}.`,
        refs: todaySales.slice(0, 4).map((s) => s.receiptNumber),
        structuredRows: [
          { label: 'Today Transactions', value: String(todaySales.length) },
          { label: 'Today Gross Sales', value: formatMoney(conv(todayTotal), cur) },
          { label: 'All-Time POS Sales', value: formatMoney(conv(totalSalesCents), cur) },
        ],
        actionPath: '/pos/sales',
        actionLabel: 'Open POS Sales',
        followUps: ['Which store generated the most revenue?', 'What were our top-selling products?'],
      }
    }

    if (q.includes('which store') || q.includes('store generated') || q.includes('store performance')) {
      const byStore = new Map<string, number>()
      for (const s of activeSales) {
        byStore.set(s.storeId, (byStore.get(s.storeId) ?? 0) + s.totalCents)
      }
      const ranked = Array.from(byStore.entries())
        .map(([storeId, cents]) => ({
          name: posState.stores.find((st) => st.id === storeId)?.name ?? storeId,
          cents,
        }))
        .sort((a, b) => b.cents - a.cents)
      const top = ranked[0]
      return {
        text: top
          ? `${top.name} generated the highest POS revenue at ${formatMoney(conv(top.cents), cur)} across ${activeSales.length} total retail transactions.`
          : 'No store sales data is available yet.',
        refs: posState.stores.map((st) => st.code),
        structuredRows: ranked.slice(0, 4).map((r) => ({
          label: r.name,
          value: formatMoney(conv(r.cents), cur),
        })),
        actionPath: '/pos/analytics',
        actionLabel: 'Open Sales Analytics',
        followUps: ['What were our top-selling products?', 'What is our gross profit?'],
      }
    }

    if (q.includes('top-selling') || q.includes('top selling') || q.includes('best selling')) {
      const byProd = new Map<string, { name: string; qty: number; revCents: number }>()
      for (const s of activeSales) {
        for (const item of s.items) {
          const prev = byProd.get(item.productId) ?? { name: item.name, qty: 0, revCents: 0 }
          prev.qty += item.quantity
          prev.revCents += item.lineTotalCents
          byProd.set(item.productId, prev)
        }
      }
      const topProds = Array.from(byProd.values()).sort((a, b) => b.revCents - a.revCents).slice(0, 5)
      return {
        text:
          topProds.length > 0
            ? `Top-selling retail product by revenue is ${topProds[0].name} (${topProds[0].qty} units, ${formatMoney(conv(topProds[0].revCents), cur)}).`
            : 'No product sales have been recorded yet.',
        refs: topProds.map((p) => p.name),
        structuredRows: topProds.map((p) => ({
          label: `${p.name} (${p.qty} units)`,
          value: formatMoney(conv(p.revCents), cur),
        })),
        actionPath: '/pos/analytics',
        actionLabel: 'View Product Analytics',
        followUps: ['Which products are approaching reorder levels?', 'What is our gross profit?'],
      }
    }

    if (q.includes('pos revenue') && (q.includes('general ledger') || q.includes('gl') || q.includes('posted'))) {
      const glPosRevCents = state.journalEntries
        .filter((je) => je.source === 'POS' && je.status === 'Posted')
        .reduce((sum, je) => {
          const rev = je.lines
            .filter((l) => l.accountId === 'acc-4000' || l.accountName.toLowerCase().includes('revenue'))
            .reduce((s, l) => s + l.creditCents - l.debitCents, 0)
          return sum + rev
        }, 0)
      const diff = netSalesCents - glPosRevCents
      return {
        text: `POS net sales total ${formatMoney(conv(netSalesCents), cur)}, and ${formatMoney(conv(glPosRevCents), cur)} of POS revenue is posted to the General Ledger (variance: ${formatMoney(conv(diff), cur)}).`,
        refs: state.journalEntries.filter((je) => je.source === 'POS').slice(0, 4).map((je) => je.id),
        structuredRows: [
          { label: 'POS Net Sales', value: formatMoney(conv(netSalesCents), cur) },
          { label: 'GL Posted POS Revenue', value: formatMoney(conv(glPosRevCents), cur) },
          { label: 'Variance', value: formatMoney(conv(diff), cur) },
        ],
        actionPath: '/gl',
        actionLabel: 'Open General Ledger',
        followUps: ['Are there unreconciled card settlements?', 'What is our gross profit?'],
      }
    }

    if (q.includes('card settlement') || q.includes('unreconciled') || q.includes('bank settlement')) {
      const unsettled = state.bankTransactions.filter(
        (bt) =>
          bt.status === 'Unmatched' &&
          (bt.description.toLowerCase().includes('card clearing') ||
            bt.description.toLowerCase().includes('digital clearing') ||
            bt.reference.startsWith('POS-')),
      )
      const unsettledCents = unsettled.reduce((s, bt) => s + Math.max(0, bt.amountCents), 0)
      return {
        text:
          unsettled.length > 0
            ? `There are ${unsettled.length} POS card/digital clearing transaction(s) awaiting bank settlement totaling ${formatMoney(conv(unsettledCents), cur)}.`
            : 'All POS card and digital clearing transactions are currently reconciled in Banking.',
        refs: unsettled.slice(0, 4).map((bt) => bt.reference),
        structuredRows: [
          { label: 'Pending Settlements', value: String(unsettled.length) },
          { label: 'Unreconciled Amount', value: formatMoney(conv(unsettledCents), cur) },
        ],
        actionPath: '/banking',
        actionLabel: 'Open Banking & Recon',
        followUps: ['How much POS revenue has been posted to the General Ledger?'],
      }
    }

    if (q.includes('gross profit') || q.includes('cogs') || q.includes('margin')) {
      const marginPct = netSalesCents > 0 ? ((grossProfitCents / netSalesCents) * 100).toFixed(1) : '0.0'
      return {
        text: `Retail POS Gross Profit is ${formatMoney(conv(grossProfitCents), cur)} (${marginPct}% margin) on ${formatMoney(conv(netSalesCents), cur)} net sales and ${formatMoney(conv(totalCogsCents), cur)} COGS.`,
        refs: ['POS-NET-SALES', 'POS-COGS'],
        structuredRows: [
          { label: 'POS Net Sales', value: formatMoney(conv(netSalesCents), cur) },
          { label: 'POS COGS', value: formatMoney(conv(totalCogsCents), cur) },
          { label: 'Gross Profit', value: `${formatMoney(conv(grossProfitCents), cur)} (${marginPct}%)` },
        ],
        actionPath: '/pos/analytics',
        actionLabel: 'Open Sales Analytics',
        followUps: ['What were our top-selling products?'],
      }
    }

    if (q.includes('reorder') || q.includes('low stock') || q.includes('approaching reorder')) {
      const lowStock = posState.inventory
        .map((inv) => {
          const prod = posState.products.find((p) => p.id === inv.productId)
          const store = posState.stores.find((st) => st.id === inv.storeId)
          return { inv, prod, store }
        })
        .filter((x) => x.prod?.trackInventory && x.inv.onHandQty <= (x.prod?.reorderThreshold ?? 0))
      return {
        text:
          lowStock.length > 0
            ? `${lowStock.length} store-product location(s) are at or below reorder threshold.`
            : 'All tracked retail products are currently above their reorder thresholds.',
        refs: lowStock.slice(0, 5).map((x) => x.prod?.sku ?? x.inv.productId),
        structuredRows: lowStock.slice(0, 5).map((x) => ({
          label: `${x.prod?.name ?? x.inv.productId} (${x.store?.code ?? x.inv.storeId})`,
          value: `${x.inv.onHandQty} on hand (min ${x.prod?.reorderThreshold ?? 0})`,
        })),
        actionPath: '/pos/inventory',
        actionLabel: 'Open Inventory',
        followUps: ['What were our top-selling products?'],
      }
    }

    if (q.includes('refund') || q.includes('discount')) {
      const totalRefundsCents = posState.refunds.reduce((s, r) => s + r.totalRefundCents, 0)
      const highDiscountSales = activeSales.filter(
        (s) =>
          s.subtotalCents > 0 &&
          (s.lineDiscountCents + s.orderDiscountCents + s.loyaltyDiscountCents) / s.subtotalCents > 0.15,
      )
      return {
        text: `Recorded ${posState.refunds.length} POS refund(s) totaling ${formatMoney(conv(totalRefundsCents), cur)}, and ${highDiscountSales.length} sale(s) with >15% discount.`,
        refs: [
          ...posState.refunds.slice(0, 3).map((r) => r.refundNumber),
          ...highDiscountSales.slice(0, 2).map((s) => s.receiptNumber),
        ],
        structuredRows: [
          { label: 'Total Refunds', value: `${posState.refunds.length} (${formatMoney(conv(totalRefundsCents), cur)})` },
          { label: 'High-Discount Sales (>15%)', value: String(highDiscountSales.length) },
        ],
        actionPath: '/pos/sales',
        actionLabel: 'Review POS Sales',
        followUps: ['How much did we sell today?'],
      }
    }
  }

  const cashPos = computeCashPosition(
    state.bankAccounts,
    state.customerInvoices,
    state.supplierInvoices,
    cur,
  )
  const stmts = computeFinancialStatements(state.accounts)
  const tb = computeTrialBalance(state.accounts)
  const forecast30 = generateTreasuryForecast(
    cashPos,
    30,
    'Base',
    state.customerInvoices,
    state.supplierInvoices,
  )

  if (q.includes('budget')) {
    return {
      text: 'Budget vs. Actual comparison cannot be computed because no departmental budget dataset is loaded in this OTZAR Ai prototype. I can, however, analyze actual GL Revenue, Expenses, and Net Income or KESAFOR cash-flow scenarios.',
      refs: ['General Ledger', 'Reporting'],
      actionPath: '/reporting',
      actionLabel: 'Open Financial Statements',
      followUps: [
        'What are our largest operating expenses?',
        'Summarize the financial performance of this company',
      ],
    }
  }

  if (q.includes('bank') && (q.includes('unreconciled') || q.includes('unmatched'))) {
    const unmatched = state.bankTransactions.filter(
      (t) => t.status === 'Unmatched' || t.status === 'Flagged',
    )
    return {
      text:
        unmatched.length === 0
          ? 'All imported bank transactions are currently matched or reconciled.'
          : `There are ${unmatched.length} unreconciled/unmatched bank transaction(s) requiring attention across ${state.bankAccounts.length} accounts.`,
      refs: unmatched.map((t) => `${t.reference} (${formatMoney(t.amountCents, cur)})`),
      structuredRows: unmatched.slice(0, 5).map((t) => ({
        label: `${t.date} • ${t.reference}`,
        value: `${formatMoney(t.amountCents, cur, { showSign: true })} (${t.status})`,
      })),
      actionPath: '/banking',
      actionLabel: 'Open Banking & Reconciliation',
      followUps: ['Are there unusual transactions?', 'How much cash do we have across all bank accounts?'],
    }
  }

  if (q.includes('next month') || q.includes('projected cash') || q.includes('forecast')) {
    return {
      text: `Under KESAFOR Ai's Base Case 30-day forecast, consolidated cash is projected to move from ${formatMoney(cashPos.totalCashCents, cur)} to ${formatMoney(forecast30.endingCashCents, cur)} (Inflows: +${formatMoney(forecast30.totalInflowCents, cur)}, Outflows: -${formatMoney(forecast30.totalOutflowCents, cur)}). Minimum projected cash is ${formatMoney(forecast30.minCashCents, cur)}.`,
      refs: ['KESAFOR 30D Base Forecast', 'Open AR & AP Schedules'],
      structuredRows: forecast30.points.slice(0, 4).map((p) => ({
        label: `${p.label} (${p.date})`,
        value: formatMoney(p.closingCents, cur),
      })),
      actionPath: '/kesafor',
      actionLabel: 'Open KESAFOR Forecasting',
      followUps: ['What payments are due in the next 30 days?', 'Which customers have overdue invoices?'],
    }
  }

  if (q.includes('cash') || q.includes('bank account') || q.includes('liquidity')) {
    return {
      text: `Consolidated cash across ${state.bankAccounts.length} connected accounts (simulated) is ${formatMoney(cashPos.totalCashCents, cur)}. Operating cash is ${formatMoney(cashPos.operatingCashCents, cur)}, Treasury Reserve is ${formatMoney(cashPos.reserveCashCents, cur)}, and Payroll/Restricted is ${formatMoney(cashPos.restrictedCashCents, cur)}.`,
      refs: state.bankAccounts.map((b) => b.name),
      structuredRows: state.bankAccounts.map((b) => ({
        label: `${b.name} (${b.currency})`,
        value: formatMoney(b.bankBalanceCents, b.currency),
      })),
      actionPath: '/kesafor',
      actionLabel: 'Open KESAFOR Ai Treasury',
      followUps: ['What is our projected cash position next month?', 'Which bank transactions remain unreconciled?'],
    }
  }

  if (q.includes('expense') || q.includes('cost') || q.includes('spend')) {
    const sortedExp = [...stmts.expenseAccounts].sort((a, b) => b.balanceCents - a.balanceCents)
    return {
      text: `Total posted operating & direct expenses are ${formatMoney(conv(stmts.totalExpenseCents), cur)}. Your largest expense category is ${sortedExp[0]?.name ?? 'N/A'} at ${formatMoney(conv(sortedExp[0]?.balanceCents ?? 0), cur)}.`,
      refs: sortedExp.slice(0, 3).map((e) => `${e.code} ${e.name}`),
      structuredRows: sortedExp.slice(0, 5).map((e) => ({
        label: `${e.code} — ${e.name}`,
        value: formatMoney(conv(e.balanceCents), cur),
      })),
      actionPath: '/gl',
      actionLabel: 'Inspect General Ledger',
      followUps: ['Explain the change in net income', 'What payments are due in the next 30 days?'],
    }
  }

  if (q.includes('overdue') || q.includes('customer') || q.includes('receivable')) {
    const overdue = state.customerInvoices.filter((i) => i.status === 'Overdue')
    const openAR = state.customerInvoices.filter((i) => !i.isCreditNote && i.status !== 'Paid' && i.status !== 'Draft')
    return {
      text:
        overdue.length === 0
          ? `No customer invoices are currently overdue. Total open AR is ${formatMoney(cashPos.projected30DayInflowCents, cur)} across ${openAR.length} invoice(s).`
          : `${overdue.length} customer invoice(s) are overdue, led by ${overdue[0].customerName} (${overdue[0].invoiceNumber}: ${formatMoney(conv(subCents(overdue[0].totalCents, overdue[0].receivedCents)), cur)}). Total open AR is ${formatMoney(cashPos.projected30DayInflowCents, cur)}.`,
      refs: overdue.map((i) => `${i.invoiceNumber} — ${i.customerName}`),
      structuredRows: openAR.map((i) => ({
        label: `${i.invoiceNumber} (${i.customerName})`,
        value: `${formatMoney(conv(subCents(i.totalCents, i.receivedCents)), cur)} • ${i.status}`,
      })),
      actionPath: '/ar',
      actionLabel: 'Open Accounts Receivable',
      followUps: ['What payments are due in the next 30 days?', 'What is our projected cash position next month?'],
    }
  }

  if (q.includes('payment') || q.includes('due') || q.includes('payable') || q.includes('supplier')) {
    const openAP = state.supplierInvoices.filter(
      (i) => !i.isCreditNote && i.status !== 'Paid' && i.status !== 'Rejected',
    )
    return {
      text: `You have ${openAP.length} open supplier obligation(s) totaling ${formatMoney(cashPos.projected30DayOutflowCents, cur)}.`,
      refs: openAP.map((i) => `${i.invoiceNumber} — ${i.supplierName}`),
      structuredRows: openAP.map((i) => ({
        label: `${i.invoiceNumber} (${i.supplierName})`,
        value: `${formatMoney(conv(subCents(i.totalCents, i.paidCents)), cur)} • Due ${i.dueDate}`,
      })),
      actionPath: '/ap',
      actionLabel: 'Open Accounts Payable',
      followUps: ['How much cash do we have across all bank accounts?', 'Are there unusual transactions?'],
    }
  }

  if (q.includes('anomal') || q.includes('unusual') || q.includes('flag') || q.includes('suspicious')) {
    const anomalies = detectExtendedAnomalies(state)
    return {
      text: `OTZAR Anomaly Engine detected ${anomalies.length} item(s) requiring review. Highest-priority item: ${anomalies[0]?.title ?? 'None'}. Note: Detected anomalies indicate patterns for human review, not confirmed fraud.`,
      refs: anomalies.map((a) => a.transactionRef),
      structuredRows: anomalies.slice(0, 4).map((a) => ({
        label: `[${a.severity}] ${a.title}`,
        value: formatMoney(conv(a.estimatedExposureCents), cur),
      })),
      actionPath: '/ai',
      actionLabel: 'Investigate in AI Workspace',
      followUps: ['Which bank transactions remain unreconciled?', 'What requires my approval right now?'],
    }
  }

  if (q.includes('approval') || q.includes('pending')) {
    const pending = state.approvals.filter((a) => a.status === 'Pending')
    return {
      text:
        pending.length === 0
          ? 'All maker-checker approvals are currently clear.'
          : `There are ${pending.length} pending approval(s) in Governance & Controls.`,
      refs: pending.map((p) => p.title),
      structuredRows: pending.map((p) => ({
        label: `${p.entityType}: ${p.title}`,
        value: formatMoney(conv(p.amountCents), cur),
      })),
      actionPath: '/governance',
      actionLabel: 'Review Approvals Queue',
      followUps: ['Check month-end close readiness'],
    }
  }

  if (q.includes('close') || q.includes('trial') || q.includes('period')) {
    const openTasks = state.closeChecklist.filter((c) => !c.completed)
    return {
      text: `Trial Balance is ${tb.isBalanced ? 'BALANCED' : 'OUT OF BALANCE'} at ${formatMoney(conv(tb.totalDebitCents), cur)}. ${openTasks.length} of ${state.closeChecklist.length} close checklist tasks remain open for Dec 2026.`,
      refs: ['Trial Balance', 'Close Checklist'],
      structuredRows: openTasks.map((t) => ({ label: t.category, value: t.title })),
      actionPath: '/reporting',
      actionLabel: 'Open Close & Reporting',
      followUps: ['Summarize the financial performance of this company'],
    }
  }

  // Default: Executive Financial Position & Performance Summary
  const marginPct =
    stmts.totalRevenueCents > 0
      ? ((stmts.netIncomeCents / stmts.totalRevenueCents) * 100).toFixed(1)
      : '0.0'
  return {
    text: `Executive Financial Position (${cur}): Total Assets ${formatMoney(conv(stmts.totalAssetsCents), cur)}, Total Liabilities ${formatMoney(conv(stmts.totalLiabilitiesCents), cur)}, Consolidated Cash ${formatMoney(cashPos.totalCashCents, cur)}. Posted Revenue is ${formatMoney(conv(stmts.totalRevenueCents), cur)} vs. Expenses ${formatMoney(conv(stmts.totalExpenseCents), cur)}, yielding Net Income of ${formatMoney(conv(stmts.netIncomeCents), cur)} (${marginPct}% margin).`,
    refs: ['General Ledger', 'KESAFOR Cash Position', 'Trial Balance'],
    structuredRows: [
      { label: 'Consolidated Cash', value: formatMoney(cashPos.totalCashCents, cur) },
      { label: 'Net Income (Ledger)', value: formatMoney(conv(stmts.netIncomeCents), cur) },
      { label: 'Open AR / Open AP', value: `${formatMoney(cashPos.projected30DayInflowCents, cur)} / ${formatMoney(cashPos.projected30DayOutflowCents, cur)}` },
      { label: 'Balance Sheet Tie-Out', value: stmts.balanceSheetBalanced ? 'Balanced (A = L + E)' : 'Check Variance' },
    ],
    actionPath: '/reporting',
    actionLabel: 'View Financial Statements',
    followUps: [
      'What are our largest operating expenses?',
      'What is our projected cash position next month?',
      'Are there unusual transactions that require attention?',
    ],
  }
}

export function classifyBankTransaction(
  tx: BankTransaction,
  accounts: Account[],
  learned?: PlatformState['learnedCategorizations'],
): TransactionClassificationSuggestion {
  const learnedEntry = learned?.[tx.id]
  if (learnedEntry) {
    const acc = accounts.find((a) => a.id === learnedEntry.accountId)
    return {
      txId: tx.id,
      suggestedCategory: learnedEntry.category,
      suggestedAccountId: learnedEntry.accountId,
      suggestedAccountLabel: acc ? `${acc.code} — ${acc.name}` : learnedEntry.accountId,
      txType: tx.type === 'Credit' ? 'Revenue' : 'Expense',
      businessPurpose: 'User-confirmed classification pattern',
      taxHint: 'Standard Corporate',
      confidence: 99,
      explanation: 'Learned from previous user confirmation in OTZAR Ai.',
      status: learnedEntry.status,
    }
  }

  const desc = tx.description.toLowerCase()
  let accountId = tx.type === 'Credit' ? 'acc-4000' : 'acc-6100'
  let category = tx.type === 'Credit' ? 'Customer Receipt / SaaS Revenue' : 'Software & SaaS Subscriptions'
  let txType: TransactionClassificationSuggestion['txType'] = tx.type === 'Credit' ? 'Revenue' : 'Expense'
  let purpose = 'Recurring commercial transaction'
  let confidence = 84
  let explanation = 'Matched description keywords and cash direction.'

  if (desc.includes('yield') || desc.includes('interest') || desc.includes('mmf')) {
    accountId = 'acc-4100'
    category = 'Treasury Interest Income'
    txType = 'Treasury'
    purpose = 'Money market / reserve yield distribution'
    confidence = 93
    explanation = 'Keywords "yield/mmf" indicate treasury investment income.'
  } else if (desc.includes('datadog') || desc.includes('aws') || desc.includes('cloud')) {
    accountId = 'acc-5000'
    category = 'Cloud & Observability Infrastructure'
    purpose = 'Production infrastructure hosting & monitoring'
    confidence = 94
    explanation = 'Vendor name matches Cost of Revenue & Cloud Infrastructure (5000).'
  } else if (desc.includes('meridian biolabs') || desc.includes('northstar') || desc.includes('veltrix')) {
    accountId = 'acc-1200'
    category = 'Accounts Receivable Collection'
    txType = 'Revenue'
    purpose = 'Customer invoice settlement'
    confidence = 95
    explanation = 'Counterparty matches active OTZAR customer master record.'
  } else if (desc.includes('offshore') || desc.includes('meridian consult')) {
    accountId = 'acc-6200'
    category = 'Unverified Advisory / Legal Review'
    purpose = 'Requires governance verification before posting'
    confidence = 71
    explanation = 'Counterparty is not in approved supplier master; routed for review.'
  }

  const acc = accounts.find((a) => a.id === accountId)
  return {
    txId: tx.id,
    suggestedCategory: category,
    suggestedAccountId: accountId,
    suggestedAccountLabel: acc ? `${acc.code} — ${acc.name}` : accountId,
    txType,
    businessPurpose: purpose,
    taxHint: tx.type === 'Credit' ? 'Output Tax Exempt / B2B' : 'Deductible Operating Expense',
    confidence,
    explanation,
    status: 'Suggested',
  }
}

export interface ExtendedAnomaly {
  id: string
  caseId: string
  transactionRef: string
  category: string
  severity: 'Critical' | 'High' | 'Medium' | 'Low'
  confidence: number
  title: string
  explanation: string
  evidence: string[]
  estimatedExposureCents: number
  recommendedAction: string
  linkedRoute: string
}

export function detectExtendedAnomalies(state: PlatformState, posState?: POSState): ExtendedAnomaly[] {
  const anomalies: ExtendedAnomaly[] = []

  if (posState) {
    for (const sale of posState.sales) {
      if (sale.status === 'Voided') continue
      const totalDisc = sale.lineDiscountCents + sale.orderDiscountCents + sale.loyaltyDiscountCents
      if (sale.subtotalCents > 0 && totalDisc / sale.subtotalCents > 0.15) {
        anomalies.push({
          id: `anom-pos-disc-${sale.id}`,
          caseId: `POS-${sale.receiptNumber}`,
          transactionRef: sale.receiptNumber,
          category: 'Unusual POS Discount',
          severity: 'Medium',
          confidence: 91,
          title: `High Discount (${Math.round((totalDisc / sale.subtotalCents) * 100)}%) on ${sale.receiptNumber}`,
          explanation: `Sale ${sale.receiptNumber} applied ${formatMoney(totalDisc, sale.currency)} in discounts on ${formatMoney(sale.subtotalCents, sale.currency)} subtotal.`,
          evidence: [`Cashier: ${sale.cashierName}`, `Store: ${sale.storeId}`],
          estimatedExposureCents: totalDisc,
          recommendedAction: 'Review discount authorization and promo code usage.',
          linkedRoute: '/pos/sales',
        })
      }
      if (!sale.journalEntryId) {
        anomalies.push({
          id: `anom-pos-nogl-${sale.id}`,
          caseId: `POS-GL-${sale.receiptNumber}`,
          transactionRef: sale.receiptNumber,
          category: 'Missing POS Accounting Posting',
          severity: 'High',
          confidence: 98,
          title: `POS Sale ${sale.receiptNumber} missing GL journal`,
          explanation: `Completed sale ${sale.receiptNumber} (${formatMoney(sale.totalCents, sale.currency)}) has no linked General Ledger journal entry.`,
          evidence: [`Status: ${sale.status}`, `Date: ${sale.date}`],
          estimatedExposureCents: sale.totalCents,
          recommendedAction: 'Post adjustment journal via Integration Health.',
          linkedRoute: '/integrations',
        })
      }
    }
  }

  // 1. High-value or flagged bank transactions
  for (const tx of state.bankTransactions) {
    if (tx.status === 'Flagged' || Math.abs(tx.amountCents) >= state.aiSettings.anomalyThresholdCents) {
      anomalies.push({
        id: `anom-tx-${tx.id}`,
        caseId: `CASE-${tx.reference}`,
        transactionRef: tx.reference,
        category: 'Unusual Bank Movement',
        severity: tx.status === 'Flagged' ? 'Critical' : 'High',
        confidence: 95,
        title: `Unverified Outbound/Large Wire: ${tx.description}`,
        explanation: `Transaction ${tx.reference} (${formatMoney(Math.abs(tx.amountCents))}) exceeds the ${formatMoney(state.aiSettings.anomalyThresholdCents)} monitoring threshold or lacks an approved subledger match.`,
        evidence: [`Bank Tx: ${tx.id}`, `Date: ${tx.date}`, `Status: ${tx.status}`],
        estimatedExposureCents: Math.abs(tx.amountCents),
        recommendedAction: 'Open Governance Investigation Case',
        linkedRoute: '/banking',
      })
    }
  }

  // 2. Duplicate supplier invoices
  const dupGroups = detectDuplicateSupplierInvoices(state.supplierInvoices)
  for (const grp of dupGroups) {
    anomalies.push({
      id: `anom-dup-${grp[0].id}`,
      caseId: `CASE-DUP-${grp[0].invoiceNumber}`,
      transactionRef: grp.map((g) => g.invoiceNumber).join(' & '),
      category: 'Duplicate Invoice Pattern',
      severity: 'High',
      confidence: 92,
      title: `Potential Duplicate Supplier Bills (${grp[0].supplierName})`,
      explanation: `Multiple bills for ${grp[0].supplierName} share the identical amount ${formatMoney(grp[0].totalCents)}.`,
      evidence: grp.map((g) => `${g.invoiceNumber} (${g.issueDate})`),
      estimatedExposureCents: grp[0].totalCents,
      recommendedAction: 'Hold Payment & Verify with AP',
      linkedRoute: '/ap',
    })
  }

  // 3. Overdue AP / AR concentration
  for (const inv of state.customerInvoices) {
    if (inv.status === 'Overdue') {
      const rem = subCents(inv.totalCents, inv.receivedCents)
      anomalies.push({
        id: `anom-ar-${inv.id}`,
        caseId: `CASE-AR-${inv.invoiceNumber}`,
        transactionRef: inv.invoiceNumber,
        category: 'Collection Risk',
        severity: 'Medium',
        confidence: 88,
        title: `Overdue Receivable: ${inv.customerName}`,
        explanation: `${inv.invoiceNumber} passed its due date (${inv.dueDate}) with ${formatMoney(rem)} uncollected.`,
        evidence: [`Due: ${inv.dueDate}`, `Open Balance: ${formatMoney(rem)}`],
        estimatedExposureCents: rem,
        recommendedAction: 'Dispatch Collection Reminder',
        linkedRoute: '/ar',
      })
    }
  }

  return anomalies
}

export interface PredictivePoint {
  period: string
  actualRevenueCents?: number
  predictedRevenueCents: number
  predictedExpenseCents: number
  predictedNetIncomeCents: number
  predictedCashCents: number
}

export function generatePredictiveProjections(state: PlatformState): {
  points: PredictivePoint[]
  assumptions: string[]
  confidencePct: number
} {
  const stmts = computeFinancialStatements(state.accounts)
  const cashPos = computeCashPosition(
    state.bankAccounts,
    state.customerInvoices,
    state.supplierInvoices,
    state.displayCurrency,
  )
  const fc90 = generateTreasuryForecast(
    cashPos,
    90,
    'Base',
    state.customerInvoices,
    state.supplierInvoices,
  )

  const baseRev = Math.max(stmts.totalRevenueCents, 50_000_000)
  const baseExp = Math.max(stmts.totalExpenseCents, 35_000_000)

  const points: PredictivePoint[] = [
    {
      period: 'Dec 2026 (Actual/Est)',
      actualRevenueCents: stmts.totalRevenueCents,
      predictedRevenueCents: stmts.totalRevenueCents,
      predictedExpenseCents: stmts.totalExpenseCents,
      predictedNetIncomeCents: stmts.netIncomeCents,
      predictedCashCents: cashPos.totalCashCents,
    },
    {
      period: 'Jan 2027 (Proj)',
      predictedRevenueCents: Math.round(baseRev * 1.04),
      predictedExpenseCents: Math.round(baseExp * 1.01),
      predictedNetIncomeCents: subCents(Math.round(baseRev * 1.04), Math.round(baseExp * 1.01)),
      predictedCashCents: fc90.points[2]?.closingCents ?? cashPos.totalCashCents,
    },
    {
      period: 'Feb 2027 (Proj)',
      predictedRevenueCents: Math.round(baseRev * 1.07),
      predictedExpenseCents: Math.round(baseExp * 1.02),
      predictedNetIncomeCents: subCents(Math.round(baseRev * 1.07), Math.round(baseExp * 1.02)),
      predictedCashCents: fc90.points[5]?.closingCents ?? cashPos.totalCashCents,
    },
    {
      period: 'Mar 2027 (Proj)',
      predictedRevenueCents: Math.round(baseRev * 1.11),
      predictedExpenseCents: Math.round(baseExp * 1.03),
      predictedNetIncomeCents: subCents(Math.round(baseRev * 1.11), Math.round(baseExp * 1.03)),
      predictedCashCents: fc90.endingCashCents,
    },
  ]

  return {
    points,
    assumptions: [
      'Illustrative projections derived from posted GL Revenue/Expense run-rate and KESAFOR 90-day Base Case cash forecast.',
      'Assumes 3–4% monthly SaaS expansion and 1–2% operating cost growth.',
    ],
    confidencePct: 84,
  }
}

export function generateExecutiveSummaryReport(state: PlatformState): string {
  const cur = state.displayCurrency
  const stmts = computeFinancialStatements(state.accounts)
  const cashPos = computeCashPosition(
    state.bankAccounts,
    state.customerInvoices,
    state.supplierInvoices,
    cur,
  )
  const tb = computeTrialBalance(state.accounts)
  const pendingApprovals = state.approvals.filter((a) => a.status === 'Pending').length
  const openAnomalies = detectExtendedAnomalies(state).length

  return [
    `OTZAR Ai — EXECUTIVE FINANCIAL SUMMARY (Simulated AI Report)`,
    `Entity: ${state.companies.find((c) => c.id === state.activeCompanyId)?.name ?? 'OTZAR Entity'} | Currency: ${cur}`,
    `------------------------------------------------------------`,
    `1. Cash & Liquidity (KESAFOR Ai): ${formatMoney(cashPos.totalCashCents, cur)} consolidated across ${state.bankAccounts.length} bank accounts.`,
    `   Operating: ${formatMoney(cashPos.operatingCashCents, cur)} | Treasury Reserve: ${formatMoney(cashPos.reserveCashCents, cur)}`,
    `2. Income Statement (Ledger): Revenue ${formatMoney(stmts.totalRevenueCents, cur)} | Expenses ${formatMoney(stmts.totalExpenseCents, cur)} | Net Income ${formatMoney(stmts.netIncomeCents, cur)}`,
    `3. Working Capital: Open AR ${formatMoney(cashPos.projected30DayInflowCents, cur)} | Open AP ${formatMoney(cashPos.projected30DayOutflowCents, cur)}`,
    `4. Controls & Close: Trial Balance ${tb.isBalanced ? 'BALANCED' : 'VARIANCE'} | Pending Approvals: ${pendingApprovals} | Active Anomalies: ${openAnomalies}`,
  ].join('\n')
}
