import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}

// 1. Organizations
export const organizations = pgTable('organizations', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  status: text('status').notNull().default('Active'),
  ...timestamps,
})

// 2. Legal Entities
export const legalEntities = pgTable(
  'legal_entities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    parentEntityId: uuid('parent_entity_id'),
    code: text('code').notNull(),
    name: text('name').notNull(),
    legalName: text('legal_name').notNull(),
    taxId: text('tax_id').notNull(),
    entityType: text('entity_type').notNull().default('Subsidiary'),
    baseCurrency: text('base_currency').notNull().default('USD'),
    supportedCurrencies: jsonb('supported_currencies').$type<string[]>().notNull().default(['USD']),
    country: text('country').notNull(),
    industry: text('industry').notNull(),
    address: text('address').notNull(),
    fiscalYearStartMonth: integer('fiscal_year_start_month').notNull().default(1),
    reportingStatus: text('reporting_status').notNull().default('Consolidated'),
    active: boolean('active').notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('uq_entity_org_code').on(t.organizationId, t.code),
    index('idx_entity_org').on(t.organizationId),
  ],
)

// 3. Users
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    defaultEntityId: uuid('default_entity_id').references(() => legalEntities.id),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    title: text('title').notNull(),
    department: text('department').notNull(),
    status: text('status').notNull().default('Active'), // Active | Inactive | Suspended | PendingInvitation
    active: boolean('active').notNull().default(true),
    failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index('idx_users_org').on(t.organizationId)],
)

// 4. Roles
export const roles = pgTable(
  'roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    label: text('label').notNull(),
    description: text('description').notNull(),
    approvalLimitCents: bigint('approval_limit_cents', { mode: 'number' }), // null = unlimited
    isCustom: boolean('is_custom').notNull().default(false),
    ...timestamps,
  },
  (t) => [uniqueIndex('uq_role_org_key').on(t.organizationId, t.key)],
)

// 5. Permissions
export const permissions = pgTable(
  'permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    module: text('module').notNull(),
    action: text('action').notNull(), // View | Create | Edit | Submit | Approve | Reject | Post | Export | Manage
    ...timestamps,
  },
  (t) => [uniqueIndex('uq_role_module_action').on(t.roleId, t.module, t.action)],
)

// 6. User-Role Assignments (entity-scoped or org-wide when entityId is null)
export const userRoleAssignments = pgTable(
  'user_role_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    entityId: uuid('entity_id').references(() => legalEntities.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (t) => [
    index('idx_ura_user').on(t.userId),
    index('idx_ura_org_entity').on(t.organizationId, t.entityId),
  ],
)

// Auth Session / Refresh Token Rotation & Password Reset
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    familyId: uuid('family_id').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    replacedByTokenId: uuid('replaced_by_token_id'),
    ...timestamps,
  },
  (t) => [index('idx_rt_user').on(t.userId)],
)

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  ...timestamps,
})

// 7. Chart of Accounts
export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
    parentAccountId: uuid('parent_account_id'),
    code: text('code').notNull(),
    name: text('name').notNull(),
    type: text('type').notNull(), // Asset | Liability | Equity | Revenue | Expense
    category: text('category').notNull(),
    normalBalance: text('normal_balance').notNull(), // Debit | Credit
    currency: text('currency').notNull().default('USD'),
    balanceCents: bigint('balance_cents', { mode: 'number' }).notNull().default(0),
    active: boolean('active').notNull().default(true),
    isSystemAccount: boolean('is_system_account').notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('uq_account_entity_code').on(t.entityId, t.code),
    index('idx_accounts_org_ent').on(t.organizationId, t.entityId),
  ],
)

// 8. Financial Periods
export const financialPeriods = pgTable(
  'financial_periods',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
    name: text('name').notNull(),
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    status: text('status').notNull().default('Open'), // Open | SoftClosed | Locked
    closedByUserId: uuid('closed_by_user_id').references(() => users.id),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex('uq_period_entity_name').on(t.entityId, t.name)],
)

// 9. Journal Entries
export const journalEntries = pgTable(
  'journal_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
    periodId: uuid('period_id').notNull().references(() => financialPeriods.id),
    entryNumber: text('entry_number').notNull(),
    date: text('date').notNull(),
    memo: text('memo').notNull(),
    reference: text('reference').notNull(),
    status: text('status').notNull().default('Draft'), // Draft | PendingApproval | Approved | Posted | Rejected | Reversed
    source: text('source').notNull().default('Manual'),
    currency: text('currency').notNull().default('USD'),
    totalDebitCents: bigint('total_debit_cents', { mode: 'number' }).notNull(),
    totalCreditCents: bigint('total_credit_cents', { mode: 'number' }).notNull(),
    attachments: jsonb('attachments').$type<string[]>().notNull().default([]),
    createdByUserId: uuid('created_by_user_id').references(() => users.id),
    approvedByUserId: uuid('approved_by_user_id').references(() => users.id),
    postedByUserId: uuid('posted_by_user_id').references(() => users.id),
    postedAt: timestamp('posted_at', { withTimezone: true }),
    reversesEntryId: uuid('reverses_entry_id'),
    reversedByEntryId: uuid('reversed_by_entry_id'),
    rejectionReason: text('rejection_reason'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('uq_je_entity_number').on(t.entityId, t.entryNumber),
    uniqueIndex('uq_je_entity_reference').on(t.entityId, t.reference),
    index('idx_je_org_ent_status').on(t.organizationId, t.entityId, t.status),
  ],
)

// 10. Journal Lines
export const journalLines = pgTable(
  'journal_lines',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
    journalEntryId: uuid('journal_entry_id')
      .notNull()
      .references(() => journalEntries.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id').notNull().references(() => accounts.id),
    description: text('description').notNull(),
    debitCents: bigint('debit_cents', { mode: 'number' }).notNull().default(0),
    creditCents: bigint('credit_cents', { mode: 'number' }).notNull().default(0),
    ...timestamps,
  },
  (t) => [index('idx_jl_entry').on(t.journalEntryId), index('idx_jl_account').on(t.accountId)],
)

// 11. Customers
export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
    code: text('code').notNull(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    billingAddress: text('billing_address'),
    taxId: text('tax_id').notNull(),
    currency: text('currency').notNull().default('USD'),
    paymentTermsDays: integer('payment_terms_days').notNull().default(30),
    creditLimitCents: bigint('credit_limit_cents', { mode: 'number' }).notNull().default(0),
    status: text('status').notNull().default('Active'),
    ...timestamps,
  },
  (t) => [uniqueIndex('uq_customer_entity_code').on(t.entityId, t.code)],
)

// 12. Suppliers
export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
    code: text('code').notNull(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    address: text('address'),
    taxId: text('tax_id').notNull(),
    currency: text('currency').notNull().default('USD'),
    paymentTermsDays: integer('payment_terms_days').notNull().default(30),
    defaultExpenseAccountId: uuid('default_expense_account_id').references(() => accounts.id),
    bankAccountHint: text('bank_account_hint').notNull(),
    status: text('status').notNull().default('Active'),
    ...timestamps,
  },
  (t) => [uniqueIndex('uq_supplier_entity_code').on(t.entityId, t.code)],
)

// 13. Customer Invoices
export const customerInvoices = pgTable(
  'customer_invoices',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
    customerId: uuid('customer_id').notNull().references(() => customers.id),
    revenueAccountId: uuid('revenue_account_id').notNull().references(() => accounts.id),
    invoiceNumber: text('invoice_number').notNull(),
    issueDate: text('issue_date').notNull(),
    dueDate: text('due_date').notNull(),
    currency: text('currency').notNull().default('USD'),
    subtotalCents: bigint('subtotal_cents', { mode: 'number' }).notNull(),
    taxCents: bigint('tax_cents', { mode: 'number' }).notNull().default(0),
    totalCents: bigint('total_cents', { mode: 'number' }).notNull(),
    receivedCents: bigint('received_cents', { mode: 'number' }).notNull().default(0),
    status: text('status').notNull().default('Draft'),
    description: text('description').notNull(),
    lines: jsonb('lines').$type<unknown[]>().notNull().default([]),
    journalEntryId: uuid('journal_entry_id').references(() => journalEntries.id),
    isCreditNote: boolean('is_credit_note').notNull().default(false),
    ...timestamps,
  },
  (t) => [uniqueIndex('uq_cinv_entity_number').on(t.entityId, t.invoiceNumber)],
)

// 14. Supplier Invoices
export const supplierInvoices = pgTable(
  'supplier_invoices',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
    supplierId: uuid('supplier_id').notNull().references(() => suppliers.id),
    expenseAccountId: uuid('expense_account_id').notNull().references(() => accounts.id),
    invoiceNumber: text('invoice_number').notNull(),
    issueDate: text('issue_date').notNull(),
    dueDate: text('due_date').notNull(),
    currency: text('currency').notNull().default('USD'),
    subtotalCents: bigint('subtotal_cents', { mode: 'number' }).notNull(),
    taxCents: bigint('tax_cents', { mode: 'number' }).notNull().default(0),
    totalCents: bigint('total_cents', { mode: 'number' }).notNull(),
    paidCents: bigint('paid_cents', { mode: 'number' }).notNull().default(0),
    status: text('status').notNull().default('Draft'),
    description: text('description').notNull(),
    lines: jsonb('lines').$type<unknown[]>().notNull().default([]),
    attachments: jsonb('attachments').$type<string[]>().notNull().default([]),
    journalEntryId: uuid('journal_entry_id').references(() => journalEntries.id),
    rejectionReason: text('rejection_reason'),
    isCreditNote: boolean('is_credit_note').notNull().default(false),
    ...timestamps,
  },
  (t) => [uniqueIndex('uq_sinv_supplier_number').on(t.entityId, t.supplierId, t.invoiceNumber)],
)

// 15. Bank Accounts
export const bankAccounts = pgTable(
  'bank_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
    glAccountId: uuid('gl_account_id').notNull().references(() => accounts.id),
    name: text('name').notNull(),
    bankName: text('bank_name').notNull(),
    accountNumberMasked: text('account_number_masked').notNull(),
    routingOrSwift: text('routing_or_swift').notNull(),
    currency: text('currency').notNull().default('USD'),
    accountType: text('account_type').notNull().default('Operating'),
    openingBalanceCents: bigint('opening_balance_cents', { mode: 'number' }).notNull().default(0),
    ledgerBalanceCents: bigint('ledger_balance_cents', { mode: 'number' }).notNull().default(0),
    bankBalanceCents: bigint('bank_balance_cents', { mode: 'number' }).notNull().default(0),
    isSimulatedConnection: boolean('is_simulated_connection').notNull().default(true),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }).defaultNow().notNull(),
    ...timestamps,
  },
  (t) => [index('idx_bank_org_ent').on(t.organizationId, t.entityId)],
)

// 16. Payments
export const payments = pgTable(
  'payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
    bankAccountId: uuid('bank_account_id').notNull().references(() => bankAccounts.id),
    targetBankAccountId: uuid('target_bank_account_id').references(() => bankAccounts.id),
    paymentNumber: text('payment_number').notNull(),
    direction: text('direction').notNull(), // Outbound | Inbound | InternalTransfer
    counterpartyType: text('counterparty_type').notNull(),
    counterpartyId: text('counterparty_id').notNull(),
    counterpartyName: text('counterparty_name').notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    unallocatedCents: bigint('unallocated_cents', { mode: 'number' }).notNull().default(0),
    currency: text('currency').notNull().default('USD'),
    date: text('date').notNull(),
    method: text('method').notNull(),
    status: text('status').notNull(),
    reference: text('reference').notNull(),
    allocations: jsonb('allocations').$type<unknown[]>().notNull().default([]),
    journalEntryId: uuid('journal_entry_id').references(() => journalEntries.id),
    isSimulated: boolean('is_simulated').notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('uq_payment_entity_number').on(t.entityId, t.paymentNumber),
    uniqueIndex('uq_payment_entity_reference').on(t.entityId, t.reference),
  ],
)

// 17. Bank Transactions
export const bankTransactions = pgTable(
  'bank_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
    bankAccountId: uuid('bank_account_id').notNull().references(() => bankAccounts.id),
    date: text('date').notNull(),
    description: text('description').notNull(),
    reference: text('reference').notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    type: text('type').notNull(), // Credit | Debit
    status: text('status').notNull().default('Unmatched'),
    matchedEntityType: text('matched_entity_type'),
    matchedEntityId: text('matched_entity_id'),
    matchedEntityIds: jsonb('matched_entity_ids').$type<unknown[]>(),
    categoryHint: text('category_hint'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('uq_btx_dedupe').on(t.bankAccountId, t.date, t.reference, t.amountCents),
    index('idx_btx_org_ent').on(t.organizationId, t.entityId),
  ],
)

// 18. Reconciliations
export const reconciliations = pgTable('reconciliations', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
  bankAccountId: uuid('bank_account_id').notNull().references(() => bankAccounts.id),
  periodId: uuid('period_id').notNull().references(() => financialPeriods.id),
  statementDate: text('statement_date').notNull(),
  statementEndingBalanceCents: bigint('statement_ending_balance_cents', { mode: 'number' }).notNull(),
  ledgerEndingBalanceCents: bigint('ledger_ending_balance_cents', { mode: 'number' }).notNull(),
  differenceCents: bigint('difference_cents', { mode: 'number' }).notNull(),
  adjustmentCents: bigint('adjustment_cents', { mode: 'number' }).notNull().default(0),
  adjustmentReason: text('adjustment_reason'),
  matchedCount: integer('matched_count').notNull().default(0),
  unmatchedCount: integer('unmatched_count').notNull().default(0),
  status: text('status').notNull().default('Completed'),
  completedByUserId: uuid('completed_by_user_id').references(() => users.id),
  notes: text('notes'),
  ...timestamps,
})

// 19. Treasury Scenarios
export const treasuryScenarios = pgTable('treasury_scenarios', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
  name: text('name').notNull(),
  description: text('description').notNull(),
  inflowMultiplierPct: integer('inflow_multiplier_pct').notNull().default(100),
  outflowMultiplierPct: integer('outflow_multiplier_pct').notNull().default(100),
  collectionDelayDays: integer('collection_delay_days').notNull().default(0),
  extraOpexCents: bigint('extra_opex_cents', { mode: 'number' }).notNull().default(0),
  capexCents: bigint('capex_cents', { mode: 'number' }).notNull().default(0),
  extraFundingCents: bigint('extra_funding_cents', { mode: 'number' }).notNull().default(0),
  isPreset: boolean('is_preset').notNull().default(false),
  ...timestamps,
})

// 20. Treasury Forecasts (persisted snapshots)
export const treasuryForecasts = pgTable('treasury_forecasts', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
  horizonDays: integer('horizon_days').notNull(),
  scenarioName: text('scenario_name').notNull(),
  endingCashCents: bigint('ending_cash_cents', { mode: 'number' }).notNull(),
  minCashCents: bigint('min_cash_cents', { mode: 'number' }).notNull(),
  liquidityGapCents: bigint('liquidity_gap_cents', { mode: 'number' }).notNull().default(0),
  points: jsonb('points').$type<unknown[]>().notNull().default([]),
  ...timestamps,
})

// 21. Treasury Transfers
export const treasuryTransfers = pgTable('treasury_transfers', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
  fromBankAccountId: uuid('from_bank_account_id').notNull().references(() => bankAccounts.id),
  toBankAccountId: uuid('to_bank_account_id').notNull().references(() => bankAccounts.id),
  amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
  feeCents: bigint('fee_cents', { mode: 'number' }).notNull().default(0),
  fxRate: numeric('fx_rate', { precision: 14, scale: 6 }),
  currency: text('currency').notNull().default('USD'),
  transferDate: text('transfer_date').notNull(),
  reference: text('reference').notNull(),
  purpose: text('purpose').notNull(),
  status: text('status').notNull().default('Proposed'),
  proposedByUserId: uuid('proposed_by_user_id').references(() => users.id),
  approvedByUserId: uuid('approved_by_user_id').references(() => users.id),
  rejectionReason: text('rejection_reason'),
  ...timestamps,
})

// 22. AI Recommendations
export const aiRecommendations = pgTable('ai_recommendations', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
  category: text('category').notNull(),
  title: text('title').notNull(),
  explanation: text('explanation').notNull(),
  confidence: integer('confidence').notNull(),
  impactLabel: text('impact_label').notNull(),
  impactCents: bigint('impact_cents', { mode: 'number' }),
  supportingRefs: jsonb('supporting_refs').$type<unknown[]>().notNull().default([]),
  proposedActionLabel: text('proposed_action_label').notNull(),
  proposedActionType: text('proposed_action_type').notNull(),
  requiresApproval: boolean('requires_approval').notNull().default(true),
  status: text('status').notNull().default('PendingReview'),
  ...timestamps,
})

// 23. Automation Rules
export const automationRules = pgTable('automation_rules', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
  name: text('name').notNull(),
  trigger: text('trigger').notNull(),
  conditionThresholdCents: bigint('condition_threshold_cents', { mode: 'number' }),
  conditionDays: integer('condition_days'),
  action: text('action').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  executionCount: integer('execution_count').notNull().default(0),
  lastExecutedAt: timestamp('last_executed_at', { withTimezone: true }),
  lastResult: text('last_result'),
  ...timestamps,
})

// 24. Approval Requests & 25. Approval History
export const approvalRequests = pgTable(
  'approval_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
    targetEntityType: text('target_entity_type').notNull(),
    targetEntityId: text('target_entity_id').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull().default(0),
    currency: text('currency').notNull().default('USD'),
    requiredRoleKey: text('required_role_key').notNull(),
    priority: text('priority').notNull().default('Normal'),
    status: text('status').notNull().default('Pending'),
    requestedByUserId: uuid('requested_by_user_id').references(() => users.id),
    assignedApproverUserId: uuid('assigned_approver_user_id').references(() => users.id),
    ...timestamps,
  },
  (t) => [index('idx_approvals_org_ent_status').on(t.organizationId, t.entityId, t.status)],
)

export const approvalHistory = pgTable('approval_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  approvalRequestId: uuid('approval_request_id')
    .notNull()
    .references(() => approvalRequests.id, { onDelete: 'cascade' }),
  actorUserId: uuid('actor_user_id').references(() => users.id),
  decision: text('decision').notNull(), // Submitted | Approved | Rejected | Returned | Reassigned
  comments: text('comments'),
  ...timestamps,
})

// 26. Close Tasks
export const closeTasks = pgTable('close_tasks', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
  periodId: uuid('period_id').notNull().references(() => financialPeriods.id),
  title: text('title').notNull(),
  category: text('category').notNull(),
  completed: boolean('completed').notNull().default(false),
  assignedToName: text('assigned_to_name'),
  completedByUserId: uuid('completed_by_user_id').references(() => users.id),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  comments: text('comments'),
  attachmentRef: text('attachment_ref'),
  linkedRoute: text('linked_route').notNull(),
  ...timestamps,
})

// 27. Audit Events (Append-Only + SHA-256 Hash Chain)
export const auditEvents = pgTable(
  'audit_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').references(() => legalEntities.id),
    actorUserId: uuid('actor_user_id').references(() => users.id),
    actorName: text('actor_name').notNull(),
    actorRole: text('actor_role').notNull(),
    action: text('action').notNull(),
    module: text('module').notNull(),
    recordType: text('record_type').notNull(),
    recordId: text('record_id').notNull(),
    correlationId: text('correlation_id').notNull(),
    summary: text('summary').notNull(),
    beforeState: jsonb('before_state'),
    afterState: jsonb('after_state'),
    outcome: text('outcome').notNull().default('Success'),
    prevHash: text('prev_hash').notNull(),
    eventHash: text('event_hash').notNull(),
    isSimulated: boolean('is_simulated').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_audit_org_ent').on(t.organizationId, t.entityId),
    index('idx_audit_created').on(t.createdAt),
  ],
)

// 28. Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id),
    entityId: uuid('entity_id').references(() => legalEntities.id),
    userId: uuid('user_id').references(() => users.id),
    category: text('category').notNull(),
    severity: text('severity').notNull().default('Info'),
    title: text('title').notNull(),
    message: text('message').notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index('idx_notif_org_user').on(t.organizationId, t.userId)],
)

// 29. Integration Configurations (Phase 7)
export const integrationConfigs = pgTable('integration_configs', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  provider: text('provider').notNull(),
  category: text('category').notNull(), // LLM | OCR | OpenBanking | ISO20022
  environment: text('environment').notNull().default('sandbox'),
  enabled: boolean('enabled').notNull().default(true),
  status: text('status').notNull().default('SandboxFallback'),
  configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull().default({}),
  encryptedCredentials: text('encrypted_credentials'),
  lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
  lastError: text('last_error'),
  ...timestamps,
})

// 30. Integration Sync Runs
export const integrationSyncRuns = pgTable('integration_sync_runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  integrationId: uuid('integration_id').notNull().references(() => integrationConfigs.id, { onDelete: 'cascade' }),
  status: text('status').notNull(),
  recordsProcessed: integer('records_processed').notNull().default(0),
  durationMs: integer('duration_ms').notNull().default(0),
  errorMessage: text('error_message'),
  correlationId: text('correlation_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

// 31. AI Copilot Messages
export const aiCopilotMessages = pgTable('ai_copilot_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  entityId: uuid('entity_id').references(() => legalEntities.id),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: text('role').notNull(), // user | assistant
  content: text('content').notNull(),
  providerMode: text('provider_mode').notNull(), // LiveLLM | FallbackRuleEngine
  model: text('model').notNull(),
  supportingRefs: jsonb('supporting_refs').$type<unknown[]>().notNull().default([]),
  followUpQuestions: jsonb('follow_up_questions').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

// 32. OCR Invoice Captures
export const ocrInvoiceCaptures = pgTable('ocr_invoice_captures', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
  uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  storagePath: text('storage_path').notNull(),
  provider: text('provider').notNull(),
  isSimulated: boolean('is_simulated').notNull().default(true),
  status: text('status').notNull().default('PendingReview'),
  extractedData: jsonb('extracted_data').$type<Record<string, unknown>>().notNull().default({}),
  fieldConfidences: jsonb('field_confidences').$type<Record<string, number>>().notNull().default({}),
  validationWarnings: jsonb('validation_warnings').$type<string[]>().notNull().default([]),
  duplicateInvoiceId: uuid('duplicate_invoice_id'),
  createdApInvoiceId: uuid('created_ap_invoice_id'),
  ...timestamps,
})

// 33. Open Banking Connections
export const openBankingConnections = pgTable('open_banking_connections', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
  provider: text('provider').notNull(),
  institutionName: text('institution_name').notNull(),
  consentStatus: text('consent_status').notNull().default('Active'),
  consentExpiresAt: timestamp('consent_expires_at', { withTimezone: true }),
  encryptedAccessToken: text('encrypted_access_token'),
  lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
  isSimulated: boolean('is_simulated').notNull().default(true),
  ...timestamps,
})

// 34. ISO 20022 Messages
export const iso20022Messages = pgTable('iso20022_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  entityId: uuid('entity_id').notNull().references(() => legalEntities.id),
  messageType: text('message_type').notNull(),
  direction: text('direction').notNull(),
  messageId: text('message_id').notNull(),
  status: text('status').notNull(),
  xmlPayload: text('xml_payload').notNull(),
  parsedSummary: jsonb('parsed_summary').$type<Record<string, unknown>>().notNull().default({}),
  validationErrors: jsonb('validation_errors').$type<string[]>().notNull().default([]),
  ...timestamps,
})
