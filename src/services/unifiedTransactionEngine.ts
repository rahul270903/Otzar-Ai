import type { PlatformState } from '../types/financial'
import type { POSState, Sale } from '../types/pos'
import type {
  IntegrationHealthIssue,
  IntegrationHealthReport,
  UnifiedTransactionRecord,
  UnifiedTransactionStatus,
  WorkflowConnectionStep,
} from '../types/unifiedTransaction'
import { formatMoney } from '../utils/money'

function mapSaleStatus(sale: Sale): UnifiedTransactionStatus {
  if (sale.status === 'Refunded') return 'Reversed'
  if (sale.status === 'PartiallyRefunded') return 'Partially Reversed'
  if (sale.status === 'Voided') return 'Cancelled'
  if (sale.status === 'Held') return 'Draft'
  return sale.journalEntryId ? 'Posted' : 'Completed'
}

export function buildUnifiedTransactions(
  platformState: PlatformState,
  posState: POSState,
): UnifiedTransactionRecord[] {
  const storeMap = new Map(posState.stores.map((s) => [s.id, s]))

  return posState.sales.map((sale) => {
    const store = storeMap.get(sale.storeId)
    const journalEntryIds = platformState.journalEntries
      .filter(
        (je) =>
          je.id === sale.journalEntryId ||
          (je.source === 'POS' && je.reference === sale.receiptNumber),
      )
      .map((je) => je.id)

    const stockMovementIds = posState.stockMovements
      .filter((m) => m.reference === sale.receiptNumber)
      .map((m) => m.id)

    const bankTransactionIds = platformState.bankTransactions
      .filter(
        (bt) =>
          bt.reference === sale.receiptNumber ||
          bt.description.includes(sale.receiptNumber),
      )
      .map((bt) => bt.id)

    const customerInvoiceIds = platformState.customerInvoices
      .filter(
        (inv) =>
          inv.invoiceNumber === `AR-${sale.receiptNumber}` ||
          inv.invoiceNumber === sale.receiptNumber ||
          inv.id === sale.arInvoiceId,
      )
      .map((inv) => inv.id)

    const auditEventIds: string[] = []

    const aiRecommendationIds = platformState.aiRecommendations
      .filter((ai) => ai.explanation.includes(sale.receiptNumber) || ai.title.includes(sale.receiptNumber))
      .map((ai) => ai.id)

    const hasTrackedItems = sale.items.some((item) => {
      const prod = posState.products.find((p) => p.id === item.productId)
      return prod?.trackInventory
    })

    const hasCardOrDigital = sale.payments.some((p) => p.method === 'Card' || p.method === 'Digital')
    const hasCash = sale.payments.some((p) => p.method === 'Cash')
    const isCredit = sale.payments.some((p) => p.method === 'CustomerCredit')

    const bankTxs = platformState.bankTransactions.filter((bt) => bankTransactionIds.includes(bt.id))
    const allReconciled = bankTxs.length > 0 && bankTxs.every((bt) => bt.status === 'Matched')

    const workflowSteps: WorkflowConnectionStep[] = [
      {
        step: 'POS Sale',
        status: sale.status === 'Voided' ? 'Failed' : 'Completed',
        referenceId: sale.receiptNumber,
        detail: `${sale.items.length} item(s) • ${formatMoney(sale.totalCents, sale.currency)}`,
      },
      {
        step: 'Inventory Updated',
        status: !hasTrackedItems
          ? 'NotApplicable'
          : stockMovementIds.length > 0
            ? 'Completed'
            : 'Pending',
        referenceId: stockMovementIds[0],
        detail: hasTrackedItems
          ? `${stockMovementIds.length} movement(s)`
          : 'Service / non-tracked items',
      },
      {
        step: 'Accounting Posted',
        status: journalEntryIds.length > 0 ? 'Completed' : 'Pending',
        referenceId: journalEntryIds[0],
        detail:
          journalEntryIds.length > 0
            ? `${journalEntryIds.length} balanced journal(s)`
            : 'Missing GL posting',
      },
      {
        step: 'Payment Reconciled',
        status: isCredit
          ? customerInvoiceIds.length > 0
            ? 'Pending'
            : 'Failed'
          : allReconciled
            ? 'Completed'
            : hasCardOrDigital || hasCash
              ? 'Pending'
              : 'NotApplicable',
        referenceId: bankTransactionIds[0] ?? customerInvoiceIds[0],
        detail: isCredit
          ? 'AR Credit Receivable'
          : allReconciled
            ? 'Bank settled & matched'
            : hasCardOrDigital
              ? 'Card clearing awaiting settlement'
              : 'Cash drawer / pending bank deposit',
      },
      {
        step: 'Treasury Updated',
        status:
          bankTransactionIds.length > 0 || journalEntryIds.length > 0 ? 'Completed' : 'Pending',
        referenceId: store?.linkedBankAccountId,
        detail: store?.linkedBankAccountId ? `Linked ${store.linkedBankAccountId}` : 'KESAFOR cash position',
      },
    ]

    const hasMissingConnection = workflowSteps.some(
      (w) => w.status === 'Failed' || (w.step === 'Accounting Posted' && w.status === 'Pending'),
    )

    return {
      id: sale.id,
      sourceType: 'POS_SALE',
      referenceNumber: sale.receiptNumber,
      date: sale.date,
      entityId: platformState.activeCompanyId,
      currency: sale.currency,
      amountCents: sale.totalCents,
      taxCents: sale.taxCents,
      discountCents: sale.lineDiscountCents + sale.orderDiscountCents + sale.loyaltyDiscountCents,
      cogsCents: sale.cogsCents,
      status: mapSaleStatus(sale),
      storeId: sale.storeId,
      storeName: store?.name ?? sale.storeId,
      customerId: sale.customerId,
      customerName: sale.customerName ?? 'Walk-In Customer',
      paymentMethods: Array.from(new Set(sale.payments.map((p) => p.method))),
      journalEntryIds,
      stockMovementIds,
      bankTransactionIds,
      customerInvoiceIds,
      auditEventIds,
      aiRecommendationIds,
      workflowSteps,
      hasMissingConnection,
    }
  })
}

export function analyzeIntegrationHealth(
  platformState: PlatformState,
  posState: POSState,
): IntegrationHealthReport {
  const issues: IntegrationHealthIssue[] = []
  const unified = buildUnifiedTransactions(platformState, posState)

  // 1. Sales without accounting entries
  for (const tx of unified) {
    if (tx.status !== 'Cancelled' && tx.status !== 'Draft' && tx.journalEntryIds.length === 0) {
      issues.push({
        id: `health-no-je-${tx.id}`,
        severity: 'Critical',
        category: 'MissingJournal',
        title: `POS Sale ${tx.referenceNumber} missing GL journal`,
        description: `Completed POS sale for ${formatMoney(tx.amountCents, tx.currency)} has no linked General Ledger journal entry.`,
        sourceType: 'POS_SALE',
        sourceId: tx.id,
        referenceNumber: tx.referenceNumber,
        suggestedAction: 'Post adjustment/sync journal entry to General Ledger',
        resolutionType: 'PostAdjustmentJournal',
      })
    }
  }

  // 2. Duplicate journal postings for same POS reference
  const posJournalsByRef = new Map<string, string[]>()
  for (const je of platformState.journalEntries) {
    if (je.source === 'POS' && je.reference && !je.memo.startsWith('COGS')) {
      const list = posJournalsByRef.get(je.reference) ?? []
      list.push(je.id)
      posJournalsByRef.set(je.reference, list)
    }
  }
  for (const [ref, jeIds] of posJournalsByRef.entries()) {
    if (jeIds.length > 1) {
      issues.push({
        id: `health-dup-je-${ref}`,
        severity: 'Warning',
        category: 'DuplicateJournal',
        title: `Multiple revenue journals for ${ref}`,
        description: `Found ${jeIds.length} POS revenue journal entries (${jeIds.join(', ')}) referencing ${ref}.`,
        sourceType: 'GL_JOURNAL',
        sourceId: jeIds[0],
        referenceNumber: ref,
        suggestedAction: 'Review and reverse duplicate journal if unintended',
        resolutionType: 'MarkResolved',
      })
    }
  }

  // 3. Inventory movements without source transactions
  const knownRefs = new Set<string>([
    ...posState.sales.map((s) => s.receiptNumber),
    ...posState.refunds.map((r) => r.refundNumber),
    ...posState.refunds.map((r) => r.receiptNumber),
  ])
  for (const mv of posState.stockMovements) {
    if (mv.type === 'SaleDeduction' && !knownRefs.has(mv.reference)) {
      issues.push({
        id: `health-orphan-mv-${mv.id}`,
        severity: 'Warning',
        category: 'OrphanInventoryMovement',
        title: `Orphan inventory deduction ${mv.id}`,
        description: `Stock movement (${mv.quantityDelta} units) references ${mv.reference} which is not in POS sales.`,
        sourceType: 'STOCK_MOVEMENT',
        sourceId: mv.id,
        referenceNumber: mv.reference,
        suggestedAction: 'Audit inventory movement and reconcile stock count',
        resolutionType: 'MarkResolved',
      })
    }
  }

  // 4. POS card/digital payments awaiting bank settlement
  let unsettledCardCents = 0
  for (const bt of platformState.bankTransactions) {
    if (
      bt.status === 'Unmatched' &&
      (bt.description.toLowerCase().includes('card clearing') ||
        bt.description.toLowerCase().includes('digital clearing') ||
        bt.reference.startsWith('POS-'))
    ) {
      unsettledCardCents += Math.max(0, bt.amountCents)
      issues.push({
        id: `health-unsettled-${bt.id}`,
        severity: 'Info',
        category: 'UnsettledCardPayment',
        title: `POS settlement pending: ${bt.reference}`,
        description: `${bt.description} (${formatMoney(bt.amountCents, 'USD')}) is awaiting bank settlement match.`,
        sourceType: 'BANK_TX',
        sourceId: bt.id,
        referenceNumber: bt.reference,
        suggestedAction: 'Reconcile & mark bank settlement as Matched',
        resolutionType: 'ReconcileSettlement',
      })
    }
  }

  // 5. Sales vs GL POS Revenue variance
  const posRevenueCents = posState.sales
    .filter((s) => s.status !== 'Voided')
    .reduce(
      (sum, s) =>
        sum + (s.subtotalCents - s.lineDiscountCents - s.orderDiscountCents - s.loyaltyDiscountCents),
      0,
    )

  const glPosRevenueCents = platformState.journalEntries
    .filter((je) => je.source === 'POS' && je.status === 'Posted')
    .reduce((sum, je) => {
      const revCredit = je.lines
        .filter((l) => l.accountId === 'acc-4000' || l.accountName.toLowerCase().includes('revenue'))
        .reduce((s, l) => s + l.creditCents - l.debitCents, 0)
      return sum + revCredit
    }, 0)

  const revenueVarianceCents = posRevenueCents - glPosRevenueCents
  if (Math.abs(revenueVarianceCents) > 100) {
    issues.push({
      id: 'health-pos-gl-variance',
      severity: 'Warning',
      category: 'SalesLedgerVariance',
      title: 'POS Net Sales vs GL POS Revenue variance',
      description: `POS net sales (${formatMoney(posRevenueCents, 'USD')}) differs from posted GL POS revenue (${formatMoney(glPosRevenueCents, 'USD')}) by ${formatMoney(Math.abs(revenueVarianceCents), 'USD')}.`,
      sourceType: 'GL_RECON',
      sourceId: 'pos-gl-recon',
      referenceNumber: 'POS-GL-RECON',
      suggestedAction: 'Review unposted POS sales or manual GL adjustments',
      resolutionType: 'MarkResolved',
    })
  }

  const totalTransactionsChecked = unified.length
  const healthyCount = unified.filter((u) => !u.hasMissingConnection).length
  const healthScorePct =
    totalTransactionsChecked === 0
      ? 100
      : Math.round((healthyCount / totalTransactionsChecked) * 100)

  return {
    healthScorePct,
    totalTransactionsChecked,
    healthyCount,
    issueCount: issues.length,
    posRevenueCents,
    glPosRevenueCents,
    revenueVarianceCents,
    unsettledCardCents,
    issues,
  }
}
