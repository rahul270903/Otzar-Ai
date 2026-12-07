export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'SGD' | 'AED'

export type Role =
  | 'CFO'
  | 'Controller'
  | 'TreasuryManager'
  | 'APClerk'
  | 'ARClerk'
  | 'Auditor'
  | string

export type PermissionAction =
  | 'View'
  | 'Create'
  | 'Edit'
  | 'Submit'
  | 'Approve'
  | 'Reject'
  | 'Post'
  | 'Export'
  | 'Manage'

export interface RoleDefinition {
  role: Role
  label: string
  description: string
  approvalLimitCents: number | null // null = unlimited
  canPostJournal: boolean
  canApprovePayments: boolean
  canClosePeriod: boolean
  canConfigureAI: boolean
  canManageUsers: boolean
  isCustom?: boolean
  permissions?: Record<string, PermissionAction[]>
}

export interface Company {
  id: string
  code?: string
  name: string
  legalName: string
  taxId: string
  fiscalYearStartMonth: number
  baseCurrency: CurrencyCode
  supportedCurrencies: CurrencyCode[]
  country: string
  industry: string
  address: string
  taxRatePct: number
  isSampleData: boolean
  entityType?: 'Parent' | 'Subsidiary' | 'BusinessUnit' | 'Branch'
  parentEntityId?: string
  active?: boolean
  reportingStatus?: 'Consolidated' | 'Standalone' | 'Inactive'
}

export interface User {
  id: string
  name: string
  email: string
  role: Role
  title: string
  department: string
  active: boolean
  status?: 'Active' | 'Inactive' | 'Suspended' | 'PendingInvitation'
  assignedEntityId?: string
  createdAt?: string
  avatarInitials: string
  lastActive: string
}

export type AccountType = 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense'
export type NormalBalance = 'Debit' | 'Credit'

export interface Account {
  id: string
  code: string
  name: string
  type: AccountType
  category: string
  parentId?: string
  normalBalance: NormalBalance
  currency: CurrencyCode
  balanceCents: number
  active: boolean
  isSystemAccount: boolean
}

export type FiscalPeriodStatus = 'Open' | 'SoftClosed' | 'Locked'

export interface FiscalPeriod {
  id: string
  name: string
  startDate: string
  endDate: string
  status: FiscalPeriodStatus
  closedBy?: string
  closedAt?: string
}

export interface JournalLine {
  id: string
  accountId: string
  accountCode: string
  accountName: string
  description: string
  debitCents: number
  creditCents: number
}

export type JournalEntryStatus =
  | 'Draft'
  | 'PendingApproval'
  | 'Approved'
  | 'Posted'
  | 'Rejected'
  | 'Reversed'

export type JournalSource =
  | 'Manual'
  | 'AP'
  | 'AR'
  | 'Bank'
  | 'Treasury'
  | 'POS'
  | 'AI_Suggested'
  | 'Reversal'

export interface JournalEntry {
  id: string
  entryNumber: string
  date: string
  periodId: string
  memo: string
  reference: string
  status: JournalEntryStatus
  source: JournalSource
  currency?: CurrencyCode
  attachments?: string[]
  lines: JournalLine[]
  totalDebitCents: number
  totalCreditCents: number
  createdBy: string
  createdAt: string
  approvedBy?: string
  approvedAt?: string
  postedBy?: string
  postedAt?: string
  rejectedBy?: string
  rejectedAt?: string
  rejectionReason?: string
  reversedByEntryId?: string
  reversesEntryId?: string
}

export interface JournalTemplate {
  id: string
  name: string
  memo: string
  referencePrefix: string
  lines: JournalLine[]
}

export interface Supplier {
  id: string
  code: string
  name: string
  email: string
  phone: string
  address?: string
  taxId: string
  currency?: CurrencyCode
  paymentTermsDays: number
  defaultExpenseAccountId: string
  bankAccountHint: string
  status: 'Active' | 'Inactive'
  totalSpendCents: number
}

export interface InvoiceLineItem {
  id: string
  description: string
  quantity: number
  unitPriceCents: number
  taxCents: number
  totalCents: number
}

export type SupplierInvoiceStatus =
  | 'Draft'
  | 'PendingApproval'
  | 'Approved'
  | 'Scheduled'
  | 'PartiallyPaid'
  | 'Paid'
  | 'Overdue'
  | 'Rejected'
  | 'CreditNote'

export interface SupplierInvoice {
  id: string
  invoiceNumber: string
  supplierId: string
  supplierName: string
  issueDate: string
  dueDate: string
  currency: CurrencyCode
  subtotalCents: number
  taxCents: number
  totalCents: number
  paidCents: number
  status: SupplierInvoiceStatus
  expenseAccountId: string
  description: string
  lines?: InvoiceLineItem[]
  attachments?: string[]
  rejectionReason?: string
  journalEntryId?: string
  scheduledPaymentDate?: string
  isCreditNote?: boolean
}

export interface Customer {
  id: string
  code: string
  name: string
  email: string
  phone: string
  billingAddress?: string
  taxId: string
  currency?: CurrencyCode
  paymentTermsDays: number
  creditLimitCents: number
  status: 'Active' | 'Inactive'
  totalBilledCents: number
}

export type CustomerInvoiceStatus =
  | 'Draft'
  | 'Approved'
  | 'Sent'
  | 'PartiallyPaid'
  | 'Paid'
  | 'Overdue'
  | 'CreditNote'

export interface CustomerInvoice {
  id: string
  invoiceNumber: string
  customerId: string
  customerName: string
  issueDate: string
  dueDate: string
  currency: CurrencyCode
  subtotalCents: number
  taxCents: number
  totalCents: number
  receivedCents: number
  status: CustomerInvoiceStatus
  revenueAccountId: string
  description: string
  lines?: InvoiceLineItem[]
  journalEntryId?: string
  lastReminderSentAt?: string
  isCreditNote?: boolean
}

export interface Payment {
  id: string
  paymentNumber: string
  direction: 'Outbound' | 'Inbound' | 'InternalTransfer'
  counterpartyType: 'Supplier' | 'Customer' | 'Internal'
  counterpartyId: string
  counterpartyName: string
  bankAccountId: string
  targetBankAccountId?: string
  amountCents: number
  currency: CurrencyCode
  date: string
  method: 'ACH' | 'Wire' | 'SEPA' | 'Internal' | 'Card'
  status: 'Proposed' | 'Approved' | 'SimulatedExecuted' | 'Settled' | 'Failed'
  reference: string
  invoiceIds: string[]
  allocations?: Array<{ invoiceId: string; invoiceNumber: string; amountCents: number }>
  unallocatedCents?: number
  journalEntryId?: string
  isSimulated: boolean
}

export interface BankAccount {
  id: string
  name: string
  bankName: string
  accountNumberMasked: string
  routingOrSwift: string
  currency: CurrencyCode
  accountType: 'Operating' | 'Treasury' | 'Reserve' | 'Payroll'
  glAccountId: string
  openingBalanceCents?: number
  ledgerBalanceCents: number
  bankBalanceCents: number
  lastSyncedAt: string
  isSimulatedConnection: boolean
}

export interface BankTransaction {
  id: string
  bankAccountId: string
  date: string
  description: string
  reference: string
  amountCents: number // positive for credit/inflow, negative for debit/outflow
  type: 'Credit' | 'Debit'
  status: 'Unmatched' | 'Matched' | 'Reconciled' | 'Flagged'
  matchedEntityType?: 'JournalEntry' | 'Payment' | 'CustomerInvoice' | 'SupplierInvoice'
  matchedEntityId?: string
  matchedEntityIds?: Array<{
    entityType: 'JournalEntry' | 'Payment' | 'CustomerInvoice' | 'SupplierInvoice'
    entityId: string
  }>
  suggestedMatchId?: string
  suggestedMatchLabel?: string
  suggestedConfidence?: number
  categoryHint?: string
  importedBatchId?: string
}

export interface Reconciliation {
  id: string
  bankAccountId: string
  bankAccountName: string
  periodId: string
  statementDate: string
  statementEndingBalanceCents: number
  ledgerEndingBalanceCents: number
  differenceCents: number
  matchedCount: number
  unmatchedCount: number
  status: 'InProgress' | 'Completed'
  adjustmentCents?: number
  adjustmentReason?: string
  completedBy?: string
  completedAt?: string
  notes?: string
}

export interface CashPosition {
  id: string
  date: string
  totalCashCents: number
  operatingCashCents: number
  reserveCashCents: number
  restrictedCashCents: number
  projected30DayInflowCents: number
  projected30DayOutflowCents: number
  netLiquidityCents: number
  byCurrency: Record<CurrencyCode, number>
}

export type TreasuryHorizonDays = 7 | 30 | 90 | 365

export interface TreasuryScenario {
  id: string
  name: string
  description: string
  inflowMultiplierPct: number // 100 = 1.0x
  outflowMultiplierPct: number // 100 = 1.0x
  collectionDelayDays: number
  extraOpexCents: number
  capexCents: number
  extraFundingCents: number
  createdAt: string
  isPreset?: boolean
}

export interface ForecastPoint {
  date: string
  label: string
  openingCents: number
  inflowCents: number
  outflowCents: number
  closingCents: number
  actualClosingCents?: number
  minThresholdCents: number
}

export interface TreasuryForecast {
  id: string
  horizonDays: TreasuryHorizonDays
  scenarioName: string
  generatedAt: string
  points: ForecastPoint[]
  totalInflowCents: number
  totalOutflowCents: number
  endingCashCents: number
  minCashCents: number
  liquidityGapCents: number
  runwayDays: number
}

export interface TreasuryTransferProposal {
  id: string
  fromBankAccountId: string
  toBankAccountId: string
  amountCents: number
  currency: CurrencyCode
  transferDate?: string
  reference?: string
  feeCents?: number
  fxRate?: number
  purpose: string
  proposedBy: string
  proposedAt: string
  approvedBy?: string
  approvedAt?: string
  rejectedBy?: string
  rejectionReason?: string
  status: 'Proposed' | 'Approved' | 'Executed' | 'Rejected'
}

export interface TreasuryPaymentProposal {
  id: string
  supplierInvoiceId: string
  invoiceNumber: string
  supplierName: string
  amountCents: number
  currency: CurrencyCode
  dueDate: string
  proposedDate: string
  bankAccountId: string
  priority: 'Critical' | 'High' | 'Normal'
  status: 'Proposed' | 'Approved' | 'Rejected' | 'Executed'
  proposedBy: string
  proposedAt: string
  approvedBy?: string
  rejectionReason?: string
}

export interface TreasuryAlert {
  id: string
  severity: 'High' | 'Medium' | 'Low'
  category: 'Liquidity' | 'Payment' | 'Anomaly' | 'Currency' | 'Concentration'
  title: string
  detail: string
  amountCents?: number
}

export interface Approval {
  id: string
  entityType:
    | 'JournalEntry'
    | 'SupplierInvoice'
    | 'Payment'
    | 'TreasuryTransfer'
    | 'PeriodClose'
    | 'ReviewCase'
  entityId: string
  title: string
  description: string
  amountCents: number
  requestedBy: string
  requestedAt: string
  requiredRole: Role
  status: 'Draft' | 'Pending' | 'UnderReview' | 'Approved' | 'Rejected' | 'Returned' | 'Cancelled'
  entityIdRef?: string
  priority?: 'High' | 'Normal' | 'Low'
  assignedApprover?: string
  returnedReason?: string
  reviewedBy?: string
  reviewedAt?: string
  comments?: string
}

export interface ApprovalPolicy {
  id: string
  name: string
  module: string
  transactionType: string
  conditionSummary: string
  thresholdCents: number
  requiredLevels: 1 | 2
  approverRoles: Role[]
  entityId?: string
  active: boolean
  lastUpdated: string
}

export interface ControlPolicy {
  id: string
  name: string
  description: string
  module: string
  condition: string
  responsibleRole: Role
  severity: 'High' | 'Medium' | 'Low'
  active: boolean
  lastUpdated: string
}

export interface IntercompanyTransaction {
  id: string
  reference: string
  date: string
  fromEntityId: string
  toEntityId: string
  amountCents: number
  currency: CurrencyCode
  description: string
  matchingStatus: 'Matched' | 'Unmatched' | 'Discrepancy'
  counterpartRef?: string
  status: 'Draft' | 'PendingApproval' | 'Posted'
  proposedJournalId?: string
}

export interface AuditEvent {
  id: string
  timestamp: string
  actorId: string
  actorName: string
  actorRole: Role
  action: string
  module: string
  entityType: string
  entityId: string
  summary: string
  beforeState?: string
  afterState?: string
  isSimulated?: boolean
}

export interface AIRecommendation {
  id: string
  category:
    | 'Categorization'
    | 'Duplicate'
    | 'Anomaly'
    | 'JournalPrep'
    | 'Reconciliation'
    | 'Payables'
    | 'Receivables'
    | 'Liquidity'
    | 'Close'
  title: string
  explanation: string
  confidence: number
  impactLabel: string
  impactCents?: number
  supportingRefs: Array<{ type: string; id: string; label: string }>
  proposedActionLabel: string
  proposedActionType:
    | 'CreateDraftJournal'
    | 'CreateReviewCase'
    | 'ProposeTransfer'
    | 'ScheduleReminder'
    | 'MatchTransaction'
  requiresApproval: boolean
  status: 'PendingReview' | 'Approved' | 'Executed' | 'Dismissed'
  createdAt: string
}

export interface CloseChecklistItem {
  id: string
  periodId: string
  title: string
  category: 'Subledger' | 'Banking' | 'Adjustments' | 'Review' | 'Lock'
  completed: boolean
  completedBy?: string
  completedAt?: string
  assignedTo?: string
  comments?: string
  attachmentRef?: string
  linkedRoute: string
}

export interface ReviewCase {
  id: string
  title: string
  description: string
  entityType: string
  entityId: string
  severity: 'Low' | 'Medium' | 'High' | 'Critical'
  status: 'Open' | 'UnderReview' | 'Escalated' | 'Approved' | 'Rejected' | 'Dismissed'
  createdBy: string
  createdAt: string
  aiExplanation: string
  assignedTo?: string
  notes?: string
  resolutionDecision?: string
  category?: string
  confidence?: number
  estimatedExposureCents?: number
}

export interface AIAgentConfig {
  id: string
  name: string
  description: string
  enabled: boolean
  capabilities: string[]
  lastRunAt?: string
  lastSummary?: string
  recommendationsGenerated: number
}

export type AutomationTrigger =
  | 'SupplierInvoiceAboveThreshold'
  | 'ReceivableOverdue'
  | 'CashBelowThreshold'
  | 'BankTxUnreconciled'
  | 'JournalPendingApproval'
  | 'DuplicatePaymentCheck'

export type AutomationAction =
  | 'CreateAlert'
  | 'CreateReviewCase'
  | 'SimulateNotification'

export interface AutomationRule {
  id: string
  name: string
  trigger: AutomationTrigger
  conditionThresholdCents?: number
  conditionDays?: number
  action: AutomationAction
  enabled: boolean
  executionCount: number
  lastExecutedAt?: string
  lastResult?: string
}

export interface TransactionClassificationSuggestion {
  txId: string
  suggestedCategory: string
  suggestedAccountId: string
  suggestedAccountLabel: string
  txType: 'Expense' | 'Revenue' | 'Treasury' | 'Transfer'
  businessPurpose: string
  taxHint: string
  confidence: number
  explanation: string
  status: 'Suggested' | 'Accepted' | 'Edited' | 'Rejected'
}

export interface AISettings {
  requireHumanApprovalForJournals: boolean
  requireHumanApprovalForPayments: boolean
  anomalyThresholdCents: number
  autoSuggestReconciliationMatches: boolean
  minConfidenceForSuggestions: number
}

export interface PlatformState {
  companies: Company[]
  activeCompanyId: string
  users: User[]
  activeUserId: string
  roles: RoleDefinition[]
  accounts: Account[]
  fiscalPeriods: FiscalPeriod[]
  journalEntries: JournalEntry[]
  journalTemplates?: JournalTemplate[]
  suppliers: Supplier[]
  supplierInvoices: SupplierInvoice[]
  customers: Customer[]
  customerInvoices: CustomerInvoice[]
  payments: Payment[]
  bankAccounts: BankAccount[]
  bankTransactions: BankTransaction[]
  reconciliations: Reconciliation[]
  treasuryTransfers: TreasuryTransferProposal[]
  treasuryScenarios?: TreasuryScenario[]
  treasuryPaymentProposals?: TreasuryPaymentProposal[]
  approvals: Approval[]
  approvalPolicies?: ApprovalPolicy[]
  controlPolicies?: ControlPolicy[]
  intercompanyTransactions?: IntercompanyTransaction[]
  auditTrail: AuditEvent[]
  aiRecommendations: AIRecommendation[]
  aiAgents?: AIAgentConfig[]
  automationRules?: AutomationRule[]
  learnedCategorizations?: Record<string, { category: string; accountId: string; status: 'Accepted' | 'Edited' | 'Rejected' }>
  closeChecklist: CloseChecklistItem[]
  reviewCases: ReviewCase[]
  aiSettings: AISettings
  theme: 'light' | 'dark'
  displayCurrency: CurrencyCode
  notificationsReadIds: string[]
}
