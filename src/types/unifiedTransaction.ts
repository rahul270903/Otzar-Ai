import type { CurrencyCode } from './financial'

export type UnifiedTransactionStatus =
  | 'Draft'
  | 'Pending Approval'
  | 'Approved'
  | 'Completed'
  | 'Posted'
  | 'Partially Reversed'
  | 'Reversed'
  | 'Cancelled'
  | 'Failed'

export type BusinessEventType =
  | 'SaleCompleted'
  | 'PaymentRecorded'
  | 'InventoryReduced'
  | 'JournalPosted'
  | 'RefundProcessed'
  | 'RegisterClosed'
  | 'BankSettlementReceived'
  | 'ReceivableCreated'
  | 'StockRestocked'
  | 'TreasuryUpdated'

export interface BusinessEvent {
  id: string
  idempotencyKey: string
  type: BusinessEventType
  sourceType: 'POS_SALE' | 'POS_REFUND' | 'POS_SESSION' | 'BANK_TX' | 'AR_INVOICE' | 'GL_JOURNAL'
  sourceId: string
  referenceNumber: string
  timestamp: string
  actorName: string
  status: 'Processed' | 'Failed' | 'Skipped'
  details: string
  errorMessage?: string
}

export type WorkflowStepStatus = 'Completed' | 'Pending' | 'Failed' | 'NotApplicable'

export interface WorkflowConnectionStep {
  step: 'POS Sale' | 'Inventory Updated' | 'Accounting Posted' | 'Payment Reconciled' | 'Treasury Updated'
  status: WorkflowStepStatus
  referenceId?: string
  detail?: string
}

export interface UnifiedTransactionRecord {
  id: string
  sourceType: 'POS_SALE' | 'POS_REFUND'
  referenceNumber: string
  date: string
  entityId: string
  currency: CurrencyCode
  amountCents: number
  taxCents: number
  discountCents: number
  cogsCents: number
  status: UnifiedTransactionStatus
  storeId?: string
  storeName?: string
  customerId?: string
  customerName?: string
  paymentMethods: string[]
  journalEntryIds: string[]
  stockMovementIds: string[]
  bankTransactionIds: string[]
  customerInvoiceIds: string[]
  auditEventIds: string[]
  aiRecommendationIds: string[]
  workflowSteps: WorkflowConnectionStep[]
  hasMissingConnection: boolean
}

export type IntegrationIssueSeverity = 'Critical' | 'Warning' | 'Info'

export type IntegrationIssueCategory =
  | 'MissingJournal'
  | 'OrphanInventoryMovement'
  | 'DuplicateJournal'
  | 'UnsettledCardPayment'
  | 'MissingAuditEvent'
  | 'SalesLedgerVariance'
  | 'FailedEvent'

export interface IntegrationHealthIssue {
  id: string
  severity: IntegrationIssueSeverity
  category: IntegrationIssueCategory
  title: string
  description: string
  sourceType: string
  sourceId: string
  referenceNumber: string
  suggestedAction: string
  resolutionType: 'PostAdjustmentJournal' | 'ReconcileSettlement' | 'RecordAuditEvent' | 'MarkResolved'
}

export interface IntegrationHealthReport {
  healthScorePct: number
  totalTransactionsChecked: number
  healthyCount: number
  issueCount: number
  posRevenueCents: number
  glPosRevenueCents: number
  revenueVarianceCents: number
  unsettledCardCents: number
  issues: IntegrationHealthIssue[]
}
