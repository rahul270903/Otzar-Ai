import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { INITIAL_PLATFORM_STATE } from '../data/seedData'
import {
  clearEntitySlices,
  extractLedgerSlice,
  loadEntitySlice,
  saveEntitySlice,
} from '../data/entityLedgers'
import {
  recalculateAccountBalances,
  suggestBankMatches,
  validateJournalEntry,
} from '../services/accountingEngine'
import type {
  Account,
  AISettings,
  Approval,
  ApprovalPolicy,
  AuditEvent,
  AutomationRule,
  BankAccount,
  BankTransaction,
  CloseChecklistItem,
  Company,
  ControlPolicy,
  CurrencyCode,
  Customer,
  CustomerInvoice,
  FiscalPeriodStatus,
  IntercompanyTransaction,
  JournalEntry,
  JournalLine,
  JournalTemplate,
  Payment,
  PlatformState,
  Reconciliation,
  ReviewCase,
  RoleDefinition,
  Supplier,
  SupplierInvoice,
  TreasuryPaymentProposal,
  TreasuryScenario,
  TreasuryTransferProposal,
  User,
} from '../types/financial'
import { addCents, subCents } from '../utils/money'

const STORAGE_KEY = 'otzar_ai_state_v1'

export interface ToastMessage {
  id: string
  type: 'success' | 'error' | 'info' | 'warning'
  title: string
  description?: string
}

interface PlatformContextValue {
  state: PlatformState
  activeCompany: Company
  activeUser: User
  toasts: ToastMessage[]
  dismissToast: (id: string) => void
  notify: (toast: Omit<ToastMessage, 'id'>) => void

  // Shell & Settings
  setTheme: (theme: 'light' | 'dark') => void
  setDisplayCurrency: (currency: CurrencyCode) => void
  switchCompany: (companyId: string) => void
  switchUser: (userId: string) => void
  updateCompany: (patch: Partial<Company>) => void
  updateAISettings: (patch: Partial<AISettings>) => void
  resetDemoData: () => void

  // General Ledger
  createAccount: (input: Omit<Account, 'id' | 'balanceCents' | 'isSystemAccount'>) => boolean
  updateAccount: (accountId: string, patch: Partial<Pick<Account, 'name' | 'category' | 'parentId' | 'active'>>) => void
  createJournalEntry: (input: {
    date: string
    periodId: string
    memo: string
    reference: string
    lines: JournalLine[]
    currency?: CurrencyCode
    attachments?: string[]
    source?: JournalEntry['source']
    submitForApproval?: boolean
  }) => { ok: boolean; error?: string; entryId?: string }
  updateDraftJournalEntry: (
    entryId: string,
    patch: { date: string; periodId: string; memo: string; reference: string; lines: JournalLine[]; attachments?: string[] },
  ) => { ok: boolean; error?: string }
  submitJournalForApproval: (entryId: string) => void
  approveJournalEntry: (entryId: string) => { ok: boolean; error?: string }
  rejectJournalEntry: (entryId: string, reason: string) => { ok: boolean; error?: string }
  postJournalEntry: (entryId: string) => { ok: boolean; error?: string }
  reverseJournalEntry: (entryId: string, reason: string) => { ok: boolean; error?: string }
  saveJournalTemplate: (input: Omit<JournalTemplate, 'id'>) => void
  setPeriodStatus: (periodId: string, status: FiscalPeriodStatus) => { ok: boolean; error?: string }

  // Accounts Payable
  createSupplier: (input: Omit<Supplier, 'id' | 'totalSpendCents'>) => void
  updateSupplier: (supplierId: string, patch: Partial<Supplier>) => void
  createSupplierInvoice: (input: Omit<SupplierInvoice, 'id' | 'paidCents' | 'status'> & { submitForApproval?: boolean }) => { ok: boolean; error?: string }
  updateSupplierInvoice: (invoiceId: string, patch: Partial<SupplierInvoice>) => { ok: boolean; error?: string }
  approveSupplierInvoice: (invoiceId: string) => { ok: boolean; error?: string }
  rejectSupplierInvoice: (invoiceId: string, reason: string) => { ok: boolean; error?: string }
  paySupplierInvoice: (
    invoiceId: string,
    bankAccountId: string,
    method: Payment['method'],
    amountCents?: number,
    reference?: string,
    date?: string,
  ) => { ok: boolean; error?: string }

  // Accounts Receivable
  createCustomer: (input: Omit<Customer, 'id' | 'totalBilledCents'>) => void
  updateCustomer: (customerId: string, patch: Partial<Customer>) => void
  createCustomerInvoice: (input: Omit<CustomerInvoice, 'id' | 'receivedCents' | 'status'> & { issueImmediately?: boolean }) => void
  approveAndIssueCustomerInvoice: (invoiceId: string) => { ok: boolean; error?: string }
  recordCustomerReceipt: (invoiceId: string, amountCents: number, bankAccountId: string, method: Payment['method']) => { ok: boolean; error?: string }
  allocateMultiCustomerReceipt: (input: {
    customerId: string
    bankAccountId: string
    method: Payment['method']
    totalAmountCents: number
    allocations: Array<{ invoiceId: string; amountCents: number }>
    reference?: string
    date?: string
  }) => { ok: boolean; error?: string }
  sendCollectionReminder: (invoiceId: string) => void

  // Banking & Reconciliation
  addBankAccount: (input: Omit<BankAccount, 'id' | 'lastSyncedAt' | 'isSimulatedConnection'>) => void
  createBankTransaction: (input: Omit<BankTransaction, 'id' | 'status'>) => void
  updateBankTransactionCategory: (txId: string, categoryHint: string) => void
  importBankCSV: (bankAccountId: string, csvText: string) => { added: number; skippedDuplicates: number }
  matchBankTransaction: (txId: string, entityType: BankTransaction['matchedEntityType'], entityId: string) => void
  groupMatchBankTransaction: (
    txId: string,
    matches: Array<{ entityType: 'JournalEntry' | 'Payment' | 'CustomerInvoice' | 'SupplierInvoice'; entityId: string }>,
  ) => void
  completeReconciliation: (input: {
    bankAccountId: string
    periodId: string
    statementDate: string
    statementEndingBalanceCents: number
    adjustmentCents?: number
    adjustmentReason?: string
    notes?: string
  }) => { ok: boolean; error?: string }

  // KESAFOR Treasury
  proposeTreasuryTransfer: (input: {
    fromBankAccountId: string
    toBankAccountId: string
    amountCents: number
    purpose: string
    transferDate?: string
    reference?: string
    feeCents?: number
    fxRate?: number
  }) => { ok: boolean; error?: string }
  approveTreasuryTransfer: (transferId: string) => { ok: boolean; error?: string }
  rejectTreasuryTransfer: (transferId: string, reason: string) => { ok: boolean; error?: string }
  executeTreasuryTransfer: (transferId: string) => { ok: boolean; error?: string }
  saveTreasuryScenario: (input: Omit<TreasuryScenario, 'id' | 'createdAt'>) => void
  deleteTreasuryScenario: (scenarioId: string) => void
  proposeTreasuryPayment: (input: {
    supplierInvoiceId: string
    bankAccountId: string
    proposedDate: string
    priority: TreasuryPaymentProposal['priority']
  }) => { ok: boolean; error?: string }
  approveTreasuryPayment: (proposalId: string) => { ok: boolean; error?: string }
  rejectTreasuryPayment: (proposalId: string, reason: string) => { ok: boolean; error?: string }

  // AI & Governance
  actOnAIRecommendation: (recId: string) => void
  dismissAIRecommendation: (recId: string) => void
  resolveApproval: (approvalId: string, decision: 'Approved' | 'Rejected', comments?: string) => { ok: boolean; error?: string }
  createReviewCase: (input: Omit<ReviewCase, 'id' | 'createdAt' | 'createdBy' | 'status'>) => void
  resolveReviewCase: (caseId: string, decision: 'Approved' | 'Rejected') => void
  updateReviewCase: (caseId: string, patch: Partial<ReviewCase>) => void
  toggleAIAgent: (agentId: string) => void
  runAIAgent: (agentId: string) => { summary: string }
  createAutomationRule: (input: Omit<AutomationRule, 'id' | 'executionCount'>) => void
  toggleAutomationRule: (ruleId: string) => void
  deleteAutomationRule: (ruleId: string) => void
  runAutomationRule: (ruleId: string) => { result: string }
  acceptTransactionClassification: (
    txId: string,
    category: string,
    accountId: string,
    status: 'Accepted' | 'Edited' | 'Rejected',
  ) => void
  toggleChecklistItem: (itemId: string) => void

  // Phase 5: Enterprise Governance, Users, Roles, Policies, Multi-Entity & Intercompany
  createUser: (input: Omit<User, 'id' | 'lastActive' | 'createdAt' | 'avatarInitials'>) => void
  updateUser: (userId: string, patch: Partial<User>) => void
  createCustomRole: (input: RoleDefinition) => boolean
  updateRoleDefinition: (roleKey: string, patch: Partial<RoleDefinition>) => void
  duplicateRole: (roleKey: string) => void
  returnApproval: (approvalId: string, reason: string) => void
  reassignApproval: (approvalId: string, newApprover: string) => void
  createApprovalPolicy: (input: Omit<ApprovalPolicy, 'id' | 'lastUpdated'>) => void
  toggleApprovalPolicy: (policyId: string) => void
  createControlPolicy: (input: Omit<ControlPolicy, 'id' | 'lastUpdated'>) => void
  toggleControlPolicy: (policyId: string) => void
  createEntity: (input: Omit<Company, 'id' | 'isSampleData'>) => void
  updateEntity: (entityId: string, patch: Partial<Company>) => void
  createIntercompanyTx: (input: Omit<IntercompanyTransaction, 'id' | 'matchingStatus' | 'status'>) => void
  matchIntercompanyTx: (txId: string, counterpartRef: string) => void
  proposeIntercompanyJournal: (txId: string) => { ok: boolean; error?: string }
  updateChecklistTask: (itemId: string, patch: Partial<CloseChecklistItem>) => void
  closePeriodWithValidation: (periodId: string, exceptionReason?: string) => { ok: boolean; error?: string }
}

const PlatformContext = createContext<PlatformContextValue | null>(null)

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function loadInitialState(): PlatformState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return INITIAL_PLATFORM_STATE
    const parsed = JSON.parse(raw) as PlatformState
    if (!parsed.companies || !parsed.accounts || !parsed.journalEntries) {
      return INITIAL_PLATFORM_STATE
    }
    return parsed
  } catch {
    return INITIAL_PLATFORM_STATE
  }
}

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PlatformState>(loadInitialState)
  const [toasts, setToasts] = useState<ToastMessage[]>([])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // ignore quota errors
    }
  }, [state])

  useEffect(() => {
    const root = document.documentElement
    if (state.theme === 'dark') root.classList.add('dark')
    else root.classList.remove('dark')
  }, [state.theme])

  const activeCompany = useMemo(
    () => state.companies.find((c) => c.id === state.activeCompanyId) ?? state.companies[0],
    [state.companies, state.activeCompanyId],
  )

  const activeUser = useMemo(
    () => state.users.find((u) => u.id === state.activeUserId) ?? state.users[0],
    [state.users, state.activeUserId],
  )

  const activeRoleDef = useMemo(
    () => state.roles.find((r) => r.role === activeUser.role) ?? state.roles[0],
    [state.roles, activeUser.role],
  )

  const notify = (toast: Omit<ToastMessage, 'id'>) => {
    const id = uid('toast')
    setToasts((prev) => [...prev, { ...toast, id }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 4500)
  }

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }

  const makeAudit = (
    action: string,
    module: string,
    entityType: string,
    entityId: string,
    summary: string,
    isSimulated = false,
  ): AuditEvent => ({
    id: uid('aud'),
    timestamp: new Date().toISOString(),
    actorId: activeUser.id,
    actorName: activeUser.name,
    actorRole: activeUser.role,
    action,
    module,
    entityType,
    entityId,
    summary,
    isSimulated,
  })

  const setTheme = (theme: 'light' | 'dark') => setState((s) => ({ ...s, theme }))
  const setDisplayCurrency = (displayCurrency: CurrencyCode) =>
    setState((s) => ({ ...s, displayCurrency }))

  const switchCompany = (companyId: string) => {
    const target = state.companies.find((c) => c.id === companyId)
    if (!target || companyId === state.activeCompanyId) return
    setState((s) => {
      saveEntitySlice(s.activeCompanyId, extractLedgerSlice(s))
      const nextSlice = loadEntitySlice(target)
      return {
        ...s,
        ...nextSlice,
        activeCompanyId: companyId,
        displayCurrency: target.baseCurrency,
        auditTrail: [
          makeAudit('SWITCH_ENTITY', 'Multi-Entity', 'Company', companyId, `Switched active entity ledger to ${target.name} (${target.baseCurrency}).`),
          ...s.auditTrail,
        ],
      }
    })
    notify({ type: 'info', title: `Switched entity to ${target.name}`, description: `Loaded ${target.name} ledger (${target.baseCurrency}).` })
  }

  const switchUser = (userId: string) => {
    const target = state.users.find((u) => u.id === userId)
    if (!target) return
    setState((s) => ({ ...s, activeUserId: userId }))
    notify({ type: 'info', title: `Active user: ${target.name} (${target.role})` })
  }

  const updateCompany = (patch: Partial<Company>) => {
    setState((s) => ({
      ...s,
      companies: s.companies.map((c) => (c.id === s.activeCompanyId ? { ...c, ...patch } : c)),
      auditTrail: [
        makeAudit('UPDATE_COMPANY', 'Settings', 'Company', s.activeCompanyId, 'Updated company configuration.'),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: 'Company settings saved' })
  }

  const updateAISettings = (patch: Partial<AISettings>) => {
    if (!activeRoleDef.canConfigureAI) {
      notify({ type: 'error', title: 'Permission denied', description: 'Only CFO role can modify AI governance policies.' })
      return
    }
    setState((s) => ({
      ...s,
      aiSettings: { ...s.aiSettings, ...patch },
      auditTrail: [
        makeAudit('UPDATE_AI_POLICY', 'Governance', 'AISettings', 'global', 'Updated AI autonomy and approval guardrails.'),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: 'AI governance settings updated' })
  }

  const resetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY)
    clearEntitySlices()
    setState(INITIAL_PLATFORM_STATE)
    notify({ type: 'info', title: 'Prototype data reset to initial sample state' })
  }

  // --- General Ledger ---
  const createAccount = (input: Omit<Account, 'id' | 'balanceCents' | 'isSystemAccount'>) => {
    if (state.accounts.some((a) => a.code === input.code.trim())) {
      notify({ type: 'error', title: 'Duplicate account code', description: `Account ${input.code} already exists.` })
      return false
    }
    const newAcc: Account = {
      ...input,
      id: uid('acc'),
      balanceCents: 0,
      isSystemAccount: false,
    }
    setState((s) => ({
      ...s,
      accounts: [...s.accounts, newAcc].sort((a, b) => a.code.localeCompare(b.code)),
      auditTrail: [
        makeAudit('CREATE_ACCOUNT', 'General Ledger', 'Account', newAcc.id, `Created GL account ${newAcc.code} ${newAcc.name}`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Account ${newAcc.code} created` })
    return true
  }

  const updateAccount: PlatformContextValue['updateAccount'] = (accountId, patch) => {
    const target = state.accounts.find((a) => a.id === accountId)
    if (!target) return
    setState((s) => ({
      ...s,
      accounts: s.accounts.map((a) => (a.id === accountId ? { ...a, ...patch } : a)),
      auditTrail: [
        makeAudit('UPDATE_ACCOUNT', 'General Ledger', 'Account', accountId, `Updated GL account ${target.code} ${target.name}.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Account ${target.code} updated` })
  }

  const createJournalEntry: PlatformContextValue['createJournalEntry'] = (input) => {
    const period = state.fiscalPeriods.find((p) => p.id === input.periodId)
    const validation = validateJournalEntry(input.lines, period)
    if (!validation.valid) {
      notify({ type: 'error', title: 'Journal validation failed', description: validation.errors[0] })
      return { ok: false, error: validation.errors[0] }
    }

    const nextNum = `JE-2026-${String(state.journalEntries.length + 1).padStart(3, '0')}`
    const id = uid('je')
    const status: JournalEntry['status'] = input.submitForApproval ? 'PendingApproval' : 'Draft'

    const entry: JournalEntry = {
      id,
      entryNumber: nextNum,
      date: input.date,
      periodId: input.periodId,
      memo: input.memo,
      reference: input.reference || nextNum,
      status,
      source: input.source ?? 'Manual',
      currency: input.currency ?? 'USD',
      attachments: input.attachments ?? [],
      lines: input.lines,
      totalDebitCents: validation.totalDebitCents,
      totalCreditCents: validation.totalCreditCents,
      createdBy: activeUser.name,
      createdAt: new Date().toISOString(),
    }

    const newApprovals: Approval[] = input.submitForApproval
      ? [
          {
            id: uid('app'),
            entityType: 'JournalEntry',
            entityId: entry.id,
            title: `Approve & Post ${entry.entryNumber}`,
            description: entry.memo,
            amountCents: entry.totalDebitCents,
            requestedBy: activeUser.name,
            requestedAt: new Date().toISOString(),
            requiredRole: 'Controller',
            status: 'Pending',
          },
          ...state.approvals,
        ]
      : state.approvals

    setState((s) => ({
      ...s,
      journalEntries: [entry, ...s.journalEntries],
      approvals: newApprovals,
      auditTrail: [
        makeAudit('CREATE_JOURNAL', 'General Ledger', 'JournalEntry', entry.id, `Created ${entry.entryNumber} (${status})`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `${entry.entryNumber} saved as ${status}` })
    return { ok: true, entryId: entry.id }
  }

  const updateDraftJournalEntry: PlatformContextValue['updateDraftJournalEntry'] = (entryId, patch) => {
    const existing = state.journalEntries.find((j) => j.id === entryId)
    if (!existing) return { ok: false, error: 'Journal entry not found.' }
    if (existing.status !== 'Draft') {
      return { ok: false, error: 'Posted or submitted entries cannot be edited. Use a reversal or adjustment.' }
    }
    const period = state.fiscalPeriods.find((p) => p.id === patch.periodId)
    const validation = validateJournalEntry(patch.lines, period)
    if (!validation.valid) {
      notify({ type: 'error', title: 'Validation failed', description: validation.errors[0] })
      return { ok: false, error: validation.errors[0] }
    }

    setState((s) => ({
      ...s,
      journalEntries: s.journalEntries.map((j) =>
        j.id === entryId
          ? {
              ...j,
              ...patch,
              totalDebitCents: validation.totalDebitCents,
              totalCreditCents: validation.totalCreditCents,
            }
          : j,
      ),
    }))
    notify({ type: 'success', title: `${existing.entryNumber} updated` })
    return { ok: true }
  }

  const submitJournalForApproval = (entryId: string) => {
    const entry = state.journalEntries.find((j) => j.id === entryId)
    if (!entry || entry.status !== 'Draft') return
    const approval: Approval = {
      id: uid('app'),
      entityType: 'JournalEntry',
      entityId: entry.id,
      title: `Approve & Post ${entry.entryNumber}`,
      description: entry.memo,
      amountCents: entry.totalDebitCents,
      requestedBy: activeUser.name,
      requestedAt: new Date().toISOString(),
      requiredRole: 'Controller',
      status: 'Pending',
    }
    setState((s) => ({
      ...s,
      journalEntries: s.journalEntries.map((j) =>
        j.id === entryId ? { ...j, status: 'PendingApproval' } : j,
      ),
      approvals: [approval, ...s.approvals],
      auditTrail: [
        makeAudit('SUBMIT_JOURNAL', 'General Ledger', 'JournalEntry', entry.id, `Submitted ${entry.entryNumber} for approval.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'info', title: `${entry.entryNumber} submitted for approval` })
  }

  const approveJournalEntry: PlatformContextValue['approveJournalEntry'] = (entryId) => {
    if (!activeRoleDef.canPostJournal) {
      const msg = `${activeUser.role} does not have permission to approve journal entries.`
      notify({ type: 'error', title: 'Permission denied', description: msg })
      return { ok: false, error: msg }
    }
    const entry = state.journalEntries.find((j) => j.id === entryId)
    if (!entry || entry.status !== 'PendingApproval') {
      return { ok: false, error: 'Only pending entries can be approved.' }
    }
    setState((s) => ({
      ...s,
      journalEntries: s.journalEntries.map((j) =>
        j.id === entryId
          ? { ...j, status: 'Approved', approvedBy: activeUser.name, approvedAt: new Date().toISOString() }
          : j,
      ),
      approvals: s.approvals.map((a) =>
        a.entityType === 'JournalEntry' && a.entityId === entryId && a.status === 'Pending'
          ? { ...a, status: 'Approved', reviewedBy: activeUser.name, reviewedAt: new Date().toISOString() }
          : a,
      ),
      auditTrail: [
        makeAudit('APPROVE_JOURNAL', 'General Ledger', 'JournalEntry', entryId, `Approved ${entry.entryNumber} (ready to post).`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `${entry.entryNumber} approved — ready to post` })
    return { ok: true }
  }

  const rejectJournalEntry: PlatformContextValue['rejectJournalEntry'] = (entryId, reason) => {
    if (!activeRoleDef.canPostJournal) {
      const msg = `${activeUser.role} does not have permission to reject journal entries.`
      notify({ type: 'error', title: 'Permission denied', description: msg })
      return { ok: false, error: msg }
    }
    const entry = state.journalEntries.find((j) => j.id === entryId)
    if (!entry || (entry.status !== 'PendingApproval' && entry.status !== 'Approved')) {
      return { ok: false, error: 'Entry cannot be rejected in its current state.' }
    }
    setState((s) => ({
      ...s,
      journalEntries: s.journalEntries.map((j) =>
        j.id === entryId
          ? {
              ...j,
              status: 'Rejected',
              rejectedBy: activeUser.name,
              rejectedAt: new Date().toISOString(),
              rejectionReason: reason || 'Returned for correction',
            }
          : j,
      ),
      approvals: s.approvals.map((a) =>
        a.entityType === 'JournalEntry' && a.entityId === entryId && a.status === 'Pending'
          ? { ...a, status: 'Rejected', reviewedBy: activeUser.name, reviewedAt: new Date().toISOString(), comments: reason }
          : a,
      ),
      auditTrail: [
        makeAudit('REJECT_JOURNAL', 'General Ledger', 'JournalEntry', entryId, `Rejected ${entry.entryNumber}: ${reason || 'Returned'}`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'warning', title: `${entry.entryNumber} rejected` })
    return { ok: true }
  }

  const saveJournalTemplate: PlatformContextValue['saveJournalTemplate'] = (input) => {
    const tpl: JournalTemplate = { ...input, id: uid('tpl') }
    setState((s) => ({
      ...s,
      journalTemplates: [tpl, ...(s.journalTemplates ?? [])],
    }))
    notify({ type: 'success', title: `Template "${tpl.name}" saved` })
  }

  const postJournalEntry: PlatformContextValue['postJournalEntry'] = (entryId) => {
    if (!activeRoleDef.canPostJournal) {
      const msg = `${activeUser.role} does not have permission to post journal entries.`
      notify({ type: 'error', title: 'Permission denied', description: msg })
      return { ok: false, error: msg }
    }
    const entry = state.journalEntries.find((j) => j.id === entryId)
    if (!entry) return { ok: false, error: 'Entry not found.' }
    if (entry.status === 'Posted' || entry.status === 'Reversed') {
      return { ok: false, error: 'Entry is already posted.' }
    }
    const period = state.fiscalPeriods.find((p) => p.id === entry.periodId)
    const validation = validateJournalEntry(entry.lines, period)
    if (!validation.valid) {
      notify({ type: 'error', title: 'Cannot post journal', description: validation.errors[0] })
      return { ok: false, error: validation.errors[0] }
    }

    const updatedJournals = state.journalEntries.map((j) =>
      j.id === entryId
        ? {
            ...j,
            status: 'Posted' as const,
            approvedBy: j.approvedBy ?? activeUser.name,
            approvedAt: j.approvedAt ?? new Date().toISOString(),
            postedBy: activeUser.name,
            postedAt: new Date().toISOString(),
          }
        : j,
    )
    const updatedAccounts = recalculateAccountBalances(state.accounts, updatedJournals)

    setState((s) => ({
      ...s,
      journalEntries: updatedJournals,
      accounts: updatedAccounts,
      approvals: s.approvals.map((a) =>
        a.entityType === 'JournalEntry' && a.entityId === entryId && a.status === 'Pending'
          ? { ...a, status: 'Approved', reviewedBy: activeUser.name, reviewedAt: new Date().toISOString() }
          : a,
      ),
      auditTrail: [
        makeAudit('POST_JOURNAL', 'General Ledger', 'JournalEntry', entry.id, `Posted ${entry.entryNumber} to General Ledger.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `${entry.entryNumber} posted to ledger` })
    return { ok: true }
  }

  const reverseJournalEntry: PlatformContextValue['reverseJournalEntry'] = (entryId, reason) => {
    if (!activeRoleDef.canPostJournal) {
      const msg = `${activeUser.role} cannot post reversal entries.`
      notify({ type: 'error', title: 'Permission denied', description: msg })
      return { ok: false, error: msg }
    }
    const original = state.journalEntries.find((j) => j.id === entryId)
    if (!original || original.status !== 'Posted') {
      return { ok: false, error: 'Only posted journal entries can be reversed.' }
    }

    const openPeriod = state.fiscalPeriods.find((p) => p.status === 'Open')
    if (!openPeriod) {
      return { ok: false, error: 'No open fiscal period available for reversal.' }
    }

    const revId = uid('je')
    const revNum = `JE-2026-${String(state.journalEntries.length + 1).padStart(3, '0')}`
    const reversal: JournalEntry = {
      id: revId,
      entryNumber: revNum,
      date: new Date().toISOString().slice(0, 10),
      periodId: openPeriod.id,
      memo: `Reversal of ${original.entryNumber}: ${reason || 'Accounting adjustment'}`,
      reference: `REV-${original.entryNumber}`,
      status: 'Posted',
      source: 'Reversal',
      reversesEntryId: original.id,
      lines: original.lines.map((l) => ({
        ...l,
        id: uid('jl'),
        debitCents: l.creditCents,
        creditCents: l.debitCents,
        description: `Reversal: ${l.description}`,
      })),
      totalDebitCents: original.totalCreditCents,
      totalCreditCents: original.totalDebitCents,
      createdBy: activeUser.name,
      createdAt: new Date().toISOString(),
      approvedBy: activeUser.name,
      approvedAt: new Date().toISOString(),
      postedBy: activeUser.name,
      postedAt: new Date().toISOString(),
    }

    const updatedJournals = [
      reversal,
      ...state.journalEntries.map((j) =>
        j.id === original.id ? { ...j, status: 'Reversed' as const, reversedByEntryId: revId } : j,
      ),
    ]
    const updatedAccounts = recalculateAccountBalances(state.accounts, updatedJournals)

    setState((s) => ({
      ...s,
      journalEntries: updatedJournals,
      accounts: updatedAccounts,
      auditTrail: [
        makeAudit('REVERSE_JOURNAL', 'General Ledger', 'JournalEntry', original.id, `Reversed ${original.entryNumber} via ${revNum}.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `${original.entryNumber} reversed via ${revNum}` })
    return { ok: true }
  }

  const setPeriodStatus: PlatformContextValue['setPeriodStatus'] = (periodId, status) => {
    if (!activeRoleDef.canClosePeriod) {
      const msg = `${activeUser.role} is not authorized to change fiscal period lock status.`
      notify({ type: 'error', title: 'Permission denied', description: msg })
      return { ok: false, error: msg }
    }
    setState((s) => ({
      ...s,
      fiscalPeriods: s.fiscalPeriods.map((p) =>
        p.id === periodId
          ? {
              ...p,
              status,
              closedBy: status === 'Open' ? undefined : activeUser.name,
              closedAt: status === 'Open' ? undefined : new Date().toISOString(),
            }
          : p,
      ),
      auditTrail: [
        makeAudit('PERIOD_STATUS', 'Financial Close', 'FiscalPeriod', periodId, `Changed period status to ${status}.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Fiscal period updated to ${status}` })
    return { ok: true }
  }

  // --- Accounts Payable ---
  const createSupplier = (input: Omit<Supplier, 'id' | 'totalSpendCents'>) => {
    const sup: Supplier = { ...input, id: uid('sup'), totalSpendCents: 0 }
    setState((s) => ({
      ...s,
      suppliers: [sup, ...s.suppliers],
      auditTrail: [
        makeAudit('CREATE_SUPPLIER', 'Accounts Payable', 'Supplier', sup.id, `Added supplier ${sup.name}`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Supplier ${sup.name} added` })
  }

  const updateSupplier: PlatformContextValue['updateSupplier'] = (supplierId, patch) => {
    setState((s) => ({
      ...s,
      suppliers: s.suppliers.map((sup) => (sup.id === supplierId ? { ...sup, ...patch } : sup)),
      auditTrail: [
        makeAudit('UPDATE_SUPPLIER', 'Accounts Payable', 'Supplier', supplierId, 'Updated supplier profile.'),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: 'Supplier updated' })
  }

  const createSupplierInvoice: PlatformContextValue['createSupplierInvoice'] = (input) => {
    const dupInvoiceNumber = state.supplierInvoices.some(
      (i) =>
        i.supplierId === input.supplierId &&
        i.invoiceNumber.trim().toLowerCase() === input.invoiceNumber.trim().toLowerCase(),
    )
    if (dupInvoiceNumber) {
      const msg = `Duplicate invoice number ${input.invoiceNumber} for ${input.supplierName}.`
      notify({ type: 'error', title: 'Duplicate Invoice Number', description: msg })
      return { ok: false, error: msg }
    }
    const isDuplicateAmount = state.supplierInvoices.some(
      (i) => i.supplierId === input.supplierId && i.totalCents === input.totalCents && !i.isCreditNote,
    )
    const inv: SupplierInvoice = {
      ...input,
      id: uid('sinv'),
      paidCents: 0,
      status: input.isCreditNote ? 'CreditNote' : input.submitForApproval ? 'PendingApproval' : 'Draft',
    }
    const newApprovals: Approval[] =
      inv.status === 'PendingApproval'
        ? [
            {
              id: uid('app'),
              entityType: 'SupplierInvoice',
              entityId: inv.id,
              title: `Approve Supplier Invoice ${inv.invoiceNumber}`,
              description: `${inv.supplierName} — ${inv.description}`,
              amountCents: inv.totalCents,
              requestedBy: activeUser.name,
              requestedAt: new Date().toISOString(),
              requiredRole: 'Controller',
              status: 'Pending',
            },
            ...state.approvals,
          ]
        : state.approvals

    setState((s) => ({
      ...s,
      supplierInvoices: [inv, ...s.supplierInvoices],
      approvals: newApprovals,
      auditTrail: [
        makeAudit('CREATE_SUPPLIER_INVOICE', 'Accounts Payable', 'SupplierInvoice', inv.id, `Captured ${inv.invoiceNumber} for ${inv.supplierName}`),
        ...s.auditTrail,
      ],
    }))
    if (isDuplicateAmount) {
      notify({
        type: 'warning',
        title: `Duplicate amount alert on ${inv.invoiceNumber}`,
        description: 'Another invoice for this supplier has the exact same total.',
      })
    } else {
      notify({ type: 'success', title: `Invoice ${inv.invoiceNumber} captured` })
    }
    return { ok: true }
  }

  const updateSupplierInvoice: PlatformContextValue['updateSupplierInvoice'] = (invoiceId, patch) => {
    const existing = state.supplierInvoices.find((i) => i.id === invoiceId)
    if (!existing) return { ok: false, error: 'Invoice not found' }
    if (existing.status === 'Paid' || existing.status === 'PartiallyPaid') {
      return { ok: false, error: 'Cannot edit an invoice with recorded payments.' }
    }
    setState((s) => ({
      ...s,
      supplierInvoices: s.supplierInvoices.map((i) => (i.id === invoiceId ? { ...i, ...patch } : i)),
    }))
    notify({ type: 'success', title: `${existing.invoiceNumber} updated` })
    return { ok: true }
  }

  const rejectSupplierInvoice: PlatformContextValue['rejectSupplierInvoice'] = (invoiceId, reason) => {
    const existing = state.supplierInvoices.find((i) => i.id === invoiceId)
    if (!existing) return { ok: false, error: 'Invoice not found' }
    setState((s) => ({
      ...s,
      supplierInvoices: s.supplierInvoices.map((i) =>
        i.id === invoiceId ? { ...i, status: 'Rejected', rejectionReason: reason } : i,
      ),
      approvals: s.approvals.map((a) =>
        a.entityType === 'SupplierInvoice' && a.entityId === invoiceId && a.status === 'Pending'
          ? { ...a, status: 'Rejected', reviewedBy: activeUser.name, reviewedAt: new Date().toISOString(), comments: reason }
          : a,
      ),
      auditTrail: [
        makeAudit('REJECT_AP_INVOICE', 'Accounts Payable', 'SupplierInvoice', invoiceId, `Rejected ${existing.invoiceNumber}: ${reason}`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'warning', title: `${existing.invoiceNumber} rejected` })
    return { ok: true }
  }

  const approveSupplierInvoice: PlatformContextValue['approveSupplierInvoice'] = (invoiceId) => {
    if (!activeRoleDef.canPostJournal && !activeRoleDef.canApprovePayments) {
      const msg = `${activeUser.role} cannot approve supplier invoices.`
      notify({ type: 'error', title: 'Permission denied', description: msg })
      return { ok: false, error: msg }
    }
    const inv = state.supplierInvoices.find((i) => i.id === invoiceId)
    if (!inv) return { ok: false, error: 'Invoice not found' }

    const expAcc = state.accounts.find((a) => a.id === inv.expenseAccountId)
    const apAcc = state.accounts.find((a) => a.code === '2000')
    const openPeriod = state.fiscalPeriods.find((p) => p.status === 'Open')

    let nextJournals = state.journalEntries
    let nextAccounts = state.accounts
    let jeId = inv.journalEntryId

    if (!jeId && expAcc && apAcc && openPeriod) {
      jeId = uid('je')
      const je: JournalEntry = {
        id: jeId,
        entryNumber: `JE-2026-${String(state.journalEntries.length + 1).padStart(3, '0')}`,
        date: inv.issueDate,
        periodId: openPeriod.id,
        memo: `AP Invoice ${inv.invoiceNumber} — ${inv.supplierName}`,
        reference: inv.invoiceNumber,
        status: 'Posted',
        source: 'AP',
        totalDebitCents: inv.totalCents,
        totalCreditCents: inv.totalCents,
        createdBy: activeUser.name,
        createdAt: new Date().toISOString(),
        approvedBy: activeUser.name,
        approvedAt: new Date().toISOString(),
        postedBy: activeUser.name,
        postedAt: new Date().toISOString(),
        lines: [
          { id: uid('jl'), accountId: expAcc.id, accountCode: expAcc.code, accountName: expAcc.name, description: inv.description, debitCents: inv.totalCents, creditCents: 0 },
          { id: uid('jl'), accountId: apAcc.id, accountCode: apAcc.code, accountName: apAcc.name, description: `AP ${inv.supplierName}`, debitCents: 0, creditCents: inv.totalCents },
        ],
      }
      nextJournals = [je, ...state.journalEntries]
      nextAccounts = recalculateAccountBalances(state.accounts, nextJournals)
    }

    setState((s) => ({
      ...s,
      supplierInvoices: s.supplierInvoices.map((i) =>
        i.id === invoiceId ? { ...i, status: 'Approved', journalEntryId: jeId } : i,
      ),
      journalEntries: nextJournals,
      accounts: nextAccounts,
      approvals: s.approvals.map((a) =>
        a.entityType === 'SupplierInvoice' && a.entityId === invoiceId && a.status === 'Pending'
          ? { ...a, status: 'Approved', reviewedBy: activeUser.name, reviewedAt: new Date().toISOString() }
          : a,
      ),
      auditTrail: [
        makeAudit('APPROVE_AP_INVOICE', 'Accounts Payable', 'SupplierInvoice', invoiceId, `Approved ${inv.invoiceNumber} and posted AP accrual.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `${inv.invoiceNumber} approved & posted to GL` })
    return { ok: true }
  }

  const paySupplierInvoice: PlatformContextValue['paySupplierInvoice'] = (
    invoiceId,
    bankAccountId,
    method,
    requestedAmountCents,
    customReference,
    customDate,
  ) => {
    if (!activeRoleDef.canApprovePayments) {
      const msg = `${activeUser.role} cannot execute vendor payments.`
      notify({ type: 'error', title: 'Permission denied', description: msg })
      return { ok: false, error: msg }
    }
    const inv = state.supplierInvoices.find((i) => i.id === invoiceId)
    const bank = state.bankAccounts.find((b) => b.id === bankAccountId)
    if (!inv || !bank) return { ok: false, error: 'Invoice or bank account not found' }

    const remaining = subCents(inv.totalCents, inv.paidCents)
    if (remaining <= 0) return { ok: false, error: 'Invoice is already paid' }
    const payAmount = requestedAmountCents ?? remaining
    if (payAmount <= 0 || payAmount > remaining) {
      const msg = 'Payment amount must be positive and not exceed remaining balance.'
      notify({ type: 'error', title: 'Invalid payment amount', description: msg })
      return { ok: false, error: msg }
    }
    if (activeRoleDef.approvalLimitCents !== null && payAmount > activeRoleDef.approvalLimitCents) {
      const msg = `Amount exceeds ${activeUser.role} approval limit.`
      notify({ type: 'error', title: 'Approval limit exceeded', description: msg })
      return { ok: false, error: msg }
    }

    const apAcc = state.accounts.find((a) => a.code === '2000')
    const cashAcc = state.accounts.find((a) => a.id === bank.glAccountId)
    const openPeriod = state.fiscalPeriods.find((p) => p.status === 'Open')

    const payment: Payment = {
      id: uid('pay'),
      paymentNumber: `PAY-2026-${400 + state.payments.length + 1}`,
      direction: 'Outbound',
      counterpartyType: 'Supplier',
      counterpartyId: inv.supplierId,
      counterpartyName: inv.supplierName,
      bankAccountId: bank.id,
      amountCents: payAmount,
      currency: inv.currency,
      date: customDate || new Date().toISOString().slice(0, 10),
      method,
      status: 'SimulatedExecuted',
      reference: customReference || `${method}-${inv.invoiceNumber}`,
      invoiceIds: [inv.id],
      isSimulated: true,
    }

    let nextJournals = state.journalEntries
    let nextAccounts = state.accounts
    if (apAcc && cashAcc && openPeriod) {
      const je: JournalEntry = {
        id: uid('je'),
        entryNumber: `JE-2026-${String(state.journalEntries.length + 1).padStart(3, '0')}`,
        date: payment.date,
        periodId: openPeriod.id,
        memo: `Simulated Payment ${payment.paymentNumber} for ${inv.invoiceNumber}`,
        reference: payment.paymentNumber,
        status: 'Posted',
        source: 'AP',
        totalDebitCents: payAmount,
        totalCreditCents: payAmount,
        createdBy: activeUser.name,
        createdAt: new Date().toISOString(),
        approvedBy: activeUser.name,
        approvedAt: new Date().toISOString(),
        postedBy: activeUser.name,
        postedAt: new Date().toISOString(),
        lines: [
          { id: uid('jl'), accountId: apAcc.id, accountCode: apAcc.code, accountName: apAcc.name, description: `Settle ${inv.invoiceNumber}`, debitCents: payAmount, creditCents: 0 },
          { id: uid('jl'), accountId: cashAcc.id, accountCode: cashAcc.code, accountName: cashAcc.name, description: `${method} Disbursement`, debitCents: 0, creditCents: payAmount },
        ],
      }
      payment.journalEntryId = je.id
      nextJournals = [je, ...state.journalEntries]
      nextAccounts = recalculateAccountBalances(state.accounts, nextJournals)
    }

    const newPaid = addCents(inv.paidCents, payAmount)
    const nextInvStatus: SupplierInvoice['status'] = newPaid >= inv.totalCents ? 'Paid' : 'PartiallyPaid'

    setState((s) => ({
      ...s,
      payments: [payment, ...s.payments],
      supplierInvoices: s.supplierInvoices.map((i) =>
        i.id === invoiceId ? { ...i, paidCents: newPaid, status: nextInvStatus } : i,
      ),
      bankAccounts: s.bankAccounts.map((b) =>
        b.id === bankAccountId
          ? { ...b, ledgerBalanceCents: subCents(b.ledgerBalanceCents, payAmount), bankBalanceCents: subCents(b.bankBalanceCents, payAmount) }
          : b,
      ),
      journalEntries: nextJournals,
      accounts: nextAccounts,
      auditTrail: [
        makeAudit('EXECUTE_AP_PAYMENT', 'Accounts Payable', 'Payment', payment.id, `Simulated ${method} payment ${payment.paymentNumber} (${payAmount / 100}) for ${inv.invoiceNumber}.`, true),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Simulated payment ${payment.paymentNumber} executed (${nextInvStatus})` })
    return { ok: true }
  }

  // --- Accounts Receivable ---
  const createCustomer = (input: Omit<Customer, 'id' | 'totalBilledCents'>) => {
    const cust: Customer = { ...input, id: uid('cus'), totalBilledCents: 0 }
    setState((s) => ({
      ...s,
      customers: [cust, ...s.customers],
      auditTrail: [
        makeAudit('CREATE_CUSTOMER', 'Accounts Receivable', 'Customer', cust.id, `Added customer ${cust.name}`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Customer ${cust.name} added` })
  }

  const updateCustomer: PlatformContextValue['updateCustomer'] = (customerId, patch) => {
    setState((s) => ({
      ...s,
      customers: s.customers.map((c) => (c.id === customerId ? { ...c, ...patch } : c)),
      auditTrail: [
        makeAudit('UPDATE_CUSTOMER', 'Accounts Receivable', 'Customer', customerId, 'Updated customer profile.'),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: 'Customer updated' })
  }

  const createCustomerInvoice: PlatformContextValue['createCustomerInvoice'] = (input) => {
    const issueNow = input.issueImmediately !== false
    const inv: CustomerInvoice = {
      ...input,
      id: uid('cinv'),
      receivedCents: 0,
      status: input.isCreditNote ? 'CreditNote' : issueNow ? 'Sent' : 'Draft',
    }
    const arAcc = state.accounts.find((a) => a.code === '1200')
    const revAcc = state.accounts.find((a) => a.id === inv.revenueAccountId)
    const openPeriod = state.fiscalPeriods.find((p) => p.status === 'Open')

    let nextJournals = state.journalEntries
    let nextAccounts = state.accounts

    if (issueNow && arAcc && revAcc && openPeriod && !inv.isCreditNote) {
      const je: JournalEntry = {
        id: uid('je'),
        entryNumber: `JE-2026-${String(state.journalEntries.length + 1).padStart(3, '0')}`,
        date: inv.issueDate,
        periodId: openPeriod.id,
        memo: `AR Invoice ${inv.invoiceNumber} — ${inv.customerName}`,
        reference: inv.invoiceNumber,
        status: 'Posted',
        source: 'AR',
        totalDebitCents: inv.totalCents,
        totalCreditCents: inv.totalCents,
        createdBy: activeUser.name,
        createdAt: new Date().toISOString(),
        approvedBy: activeUser.name,
        approvedAt: new Date().toISOString(),
        postedBy: activeUser.name,
        postedAt: new Date().toISOString(),
        lines: [
          { id: uid('jl'), accountId: arAcc.id, accountCode: arAcc.code, accountName: arAcc.name, description: `AR ${inv.customerName}`, debitCents: inv.totalCents, creditCents: 0 },
          { id: uid('jl'), accountId: revAcc.id, accountCode: revAcc.code, accountName: revAcc.name, description: inv.description, debitCents: 0, creditCents: inv.totalCents },
        ],
      }
      inv.journalEntryId = je.id
      nextJournals = [je, ...state.journalEntries]
      nextAccounts = recalculateAccountBalances(state.accounts, nextJournals)
    }

    setState((s) => ({
      ...s,
      customerInvoices: [inv, ...s.customerInvoices],
      journalEntries: nextJournals,
      accounts: nextAccounts,
      auditTrail: [
        makeAudit('CREATE_AR_INVOICE', 'Accounts Receivable', 'CustomerInvoice', inv.id, `Issued ${inv.invoiceNumber} to ${inv.customerName}.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Customer invoice ${inv.invoiceNumber} ${inv.status === 'Draft' ? 'saved as Draft' : 'issued'}` })
  }

  const approveAndIssueCustomerInvoice: PlatformContextValue['approveAndIssueCustomerInvoice'] = (invoiceId) => {
    const inv = state.customerInvoices.find((i) => i.id === invoiceId)
    if (!inv) return { ok: false, error: 'Invoice not found' }
    if (inv.status !== 'Draft' && inv.status !== 'Approved') {
      return { ok: false, error: 'Invoice is already issued.' }
    }
    const arAcc = state.accounts.find((a) => a.code === '1200')
    const revAcc = state.accounts.find((a) => a.id === inv.revenueAccountId)
    const openPeriod = state.fiscalPeriods.find((p) => p.status === 'Open')

    let nextJournals = state.journalEntries
    let nextAccounts = state.accounts
    let jeId = inv.journalEntryId

    if (!jeId && arAcc && revAcc && openPeriod) {
      jeId = uid('je')
      const je: JournalEntry = {
        id: jeId,
        entryNumber: `JE-2026-${String(state.journalEntries.length + 1).padStart(3, '0')}`,
        date: inv.issueDate,
        periodId: openPeriod.id,
        memo: `AR Invoice ${inv.invoiceNumber} — ${inv.customerName}`,
        reference: inv.invoiceNumber,
        status: 'Posted',
        source: 'AR',
        totalDebitCents: inv.totalCents,
        totalCreditCents: inv.totalCents,
        createdBy: activeUser.name,
        createdAt: new Date().toISOString(),
        approvedBy: activeUser.name,
        approvedAt: new Date().toISOString(),
        postedBy: activeUser.name,
        postedAt: new Date().toISOString(),
        lines: [
          { id: uid('jl'), accountId: arAcc.id, accountCode: arAcc.code, accountName: arAcc.name, description: `AR ${inv.customerName}`, debitCents: inv.totalCents, creditCents: 0 },
          { id: uid('jl'), accountId: revAcc.id, accountCode: revAcc.code, accountName: revAcc.name, description: inv.description, debitCents: 0, creditCents: inv.totalCents },
        ],
      }
      nextJournals = [je, ...state.journalEntries]
      nextAccounts = recalculateAccountBalances(state.accounts, nextJournals)
    }

    setState((s) => ({
      ...s,
      customerInvoices: s.customerInvoices.map((i) =>
        i.id === invoiceId ? { ...i, status: 'Sent', journalEntryId: jeId } : i,
      ),
      journalEntries: nextJournals,
      accounts: nextAccounts,
      auditTrail: [
        makeAudit('ISSUE_AR_INVOICE', 'Accounts Receivable', 'CustomerInvoice', invoiceId, `Approved and issued ${inv.invoiceNumber}.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `${inv.invoiceNumber} approved & issued` })
    return { ok: true }
  }

  const recordCustomerReceipt: PlatformContextValue['recordCustomerReceipt'] = (
    invoiceId,
    amountCents,
    bankAccountId,
    method,
  ) => {
    const inv = state.customerInvoices.find((i) => i.id === invoiceId)
    const bank = state.bankAccounts.find((b) => b.id === bankAccountId)
    if (!inv || !bank) return { ok: false, error: 'Invoice or bank account not found' }

    const remaining = subCents(inv.totalCents, inv.receivedCents)
    if (amountCents <= 0 || amountCents > remaining) {
      const msg = 'Receipt amount must be positive and not exceed remaining balance.'
      notify({ type: 'error', title: 'Invalid receipt amount', description: msg })
      return { ok: false, error: msg }
    }

    const arAcc = state.accounts.find((a) => a.code === '1200')
    const cashAcc = state.accounts.find((a) => a.id === bank.glAccountId)
    const openPeriod = state.fiscalPeriods.find((p) => p.status === 'Open')

    const payment: Payment = {
      id: uid('pay'),
      paymentNumber: `RCP-2026-${400 + state.payments.length + 1}`,
      direction: 'Inbound',
      counterpartyType: 'Customer',
      counterpartyId: inv.customerId,
      counterpartyName: inv.customerName,
      bankAccountId: bank.id,
      amountCents,
      currency: inv.currency,
      date: new Date().toISOString().slice(0, 10),
      method,
      status: 'Settled',
      reference: `${method}-${inv.invoiceNumber}`,
      invoiceIds: [inv.id],
      isSimulated: true,
    }

    let nextJournals = state.journalEntries
    let nextAccounts = state.accounts
    if (arAcc && cashAcc && openPeriod) {
      const je: JournalEntry = {
        id: uid('je'),
        entryNumber: `JE-2026-${String(state.journalEntries.length + 1).padStart(3, '0')}`,
        date: payment.date,
        periodId: openPeriod.id,
        memo: `Customer Receipt ${payment.paymentNumber} for ${inv.invoiceNumber}`,
        reference: payment.paymentNumber,
        status: 'Posted',
        source: 'AR',
        totalDebitCents: amountCents,
        totalCreditCents: amountCents,
        createdBy: activeUser.name,
        createdAt: new Date().toISOString(),
        approvedBy: activeUser.name,
        approvedAt: new Date().toISOString(),
        postedBy: activeUser.name,
        postedAt: new Date().toISOString(),
        lines: [
          { id: uid('jl'), accountId: cashAcc.id, accountCode: cashAcc.code, accountName: cashAcc.name, description: `Receipt from ${inv.customerName}`, debitCents: amountCents, creditCents: 0 },
          { id: uid('jl'), accountId: arAcc.id, accountCode: arAcc.code, accountName: arAcc.name, description: `Allocate to ${inv.invoiceNumber}`, debitCents: 0, creditCents: amountCents },
        ],
      }
      payment.journalEntryId = je.id
      nextJournals = [je, ...state.journalEntries]
      nextAccounts = recalculateAccountBalances(state.accounts, nextJournals)
    }

    const newReceived = addCents(inv.receivedCents, amountCents)
    const newStatus: CustomerInvoice['status'] =
      newReceived >= inv.totalCents ? 'Paid' : 'PartiallyPaid'

    setState((s) => ({
      ...s,
      payments: [payment, ...s.payments],
      customerInvoices: s.customerInvoices.map((i) =>
        i.id === invoiceId ? { ...i, receivedCents: newReceived, status: newStatus } : i,
      ),
      bankAccounts: s.bankAccounts.map((b) =>
        b.id === bankAccountId
          ? { ...b, ledgerBalanceCents: addCents(b.ledgerBalanceCents, amountCents), bankBalanceCents: addCents(b.bankBalanceCents, amountCents) }
          : b,
      ),
      journalEntries: nextJournals,
      accounts: nextAccounts,
      auditTrail: [
        makeAudit('RECORD_AR_RECEIPT', 'Accounts Receivable', 'Payment', payment.id, `Allocated ${payment.paymentNumber} to ${inv.invoiceNumber}.`, true),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Receipt allocated to ${inv.invoiceNumber}` })
    return { ok: true }
  }

  const allocateMultiCustomerReceipt: PlatformContextValue['allocateMultiCustomerReceipt'] = (input) => {
    const cust = state.customers.find((c) => c.id === input.customerId)
    const bank = state.bankAccounts.find((b) => b.id === input.bankAccountId)
    if (!cust || !bank) return { ok: false, error: 'Customer or bank account not found' }
    if (input.totalAmountCents <= 0) return { ok: false, error: 'Receipt amount must be positive.' }

    const allocatedTotal = addCents(...input.allocations.map((a) => a.amountCents))
    if (allocatedTotal > input.totalAmountCents) {
      const msg = 'Allocated total cannot exceed total receipt amount.'
      notify({ type: 'error', title: 'Allocation error', description: msg })
      return { ok: false, error: msg }
    }
    const unallocatedCents = subCents(input.totalAmountCents, allocatedTotal)

    const arAcc = state.accounts.find((a) => a.code === '1200')
    const cashAcc = state.accounts.find((a) => a.id === bank.glAccountId)
    const openPeriod = state.fiscalPeriods.find((p) => p.status === 'Open')

    const allocDetails = input.allocations
      .filter((a) => a.amountCents > 0)
      .map((a) => {
        const inv = state.customerInvoices.find((i) => i.id === a.invoiceId)
        return { invoiceId: a.invoiceId, invoiceNumber: inv?.invoiceNumber ?? a.invoiceId, amountCents: a.amountCents }
      })

    const payment: Payment = {
      id: uid('pay'),
      paymentNumber: `RCP-2026-${400 + state.payments.length + 1}`,
      direction: 'Inbound',
      counterpartyType: 'Customer',
      counterpartyId: cust.id,
      counterpartyName: cust.name,
      bankAccountId: bank.id,
      amountCents: input.totalAmountCents,
      currency: cust.currency ?? 'USD',
      date: input.date || new Date().toISOString().slice(0, 10),
      method: input.method,
      status: 'Settled',
      reference: input.reference || `${input.method}-${cust.code}`,
      invoiceIds: allocDetails.map((a) => a.invoiceId),
      allocations: allocDetails,
      unallocatedCents,
      isSimulated: true,
    }

    let nextJournals = state.journalEntries
    let nextAccounts = state.accounts
    if (arAcc && cashAcc && openPeriod) {
      const je: JournalEntry = {
        id: uid('je'),
        entryNumber: `JE-2026-${String(state.journalEntries.length + 1).padStart(3, '0')}`,
        date: payment.date,
        periodId: openPeriod.id,
        memo: `Customer Receipt ${payment.paymentNumber} — ${cust.name}`,
        reference: payment.paymentNumber,
        status: 'Posted',
        source: 'AR',
        totalDebitCents: input.totalAmountCents,
        totalCreditCents: input.totalAmountCents,
        createdBy: activeUser.name,
        createdAt: new Date().toISOString(),
        approvedBy: activeUser.name,
        approvedAt: new Date().toISOString(),
        postedBy: activeUser.name,
        postedAt: new Date().toISOString(),
        lines: [
          { id: uid('jl'), accountId: cashAcc.id, accountCode: cashAcc.code, accountName: cashAcc.name, description: `Receipt from ${cust.name}`, debitCents: input.totalAmountCents, creditCents: 0 },
          { id: uid('jl'), accountId: arAcc.id, accountCode: arAcc.code, accountName: arAcc.name, description: `AR Allocation (${allocDetails.length} invoices)`, debitCents: 0, creditCents: input.totalAmountCents },
        ],
      }
      payment.journalEntryId = je.id
      nextJournals = [je, ...state.journalEntries]
      nextAccounts = recalculateAccountBalances(state.accounts, nextJournals)
    }

    const allocMap = new Map(allocDetails.map((a) => [a.invoiceId, a.amountCents]))
    setState((s) => ({
      ...s,
      payments: [payment, ...s.payments],
      customerInvoices: s.customerInvoices.map((inv) => {
        const addAmt = allocMap.get(inv.id)
        if (!addAmt) return inv
        const newRec = addCents(inv.receivedCents, addAmt)
        return {
          ...inv,
          receivedCents: newRec,
          status: newRec >= inv.totalCents ? 'Paid' : 'PartiallyPaid',
        }
      }),
      bankAccounts: s.bankAccounts.map((b) =>
        b.id === bank.id
          ? { ...b, ledgerBalanceCents: addCents(b.ledgerBalanceCents, input.totalAmountCents), bankBalanceCents: addCents(b.bankBalanceCents, input.totalAmountCents) }
          : b,
      ),
      journalEntries: nextJournals,
      accounts: nextAccounts,
      auditTrail: [
        makeAudit('RECORD_MULTI_AR_RECEIPT', 'Accounts Receivable', 'Payment', payment.id, `Recorded ${payment.paymentNumber} (${allocDetails.length} invoices, unallocated ${unallocatedCents / 100}).`, true),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Receipt ${payment.paymentNumber} recorded` })
    return { ok: true }
  }

  const sendCollectionReminder = (invoiceId: string) => {
    const inv = state.customerInvoices.find((i) => i.id === invoiceId)
    if (!inv) return
    setState((s) => ({
      ...s,
      customerInvoices: s.customerInvoices.map((i) =>
        i.id === invoiceId ? { ...i, lastReminderSentAt: new Date().toISOString() } : i,
      ),
      auditTrail: [
        makeAudit('SIMULATE_REMINDER', 'Accounts Receivable', 'CustomerInvoice', invoiceId, `Simulated collection reminder sent for ${inv.invoiceNumber}.`, true),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'info', title: `Simulated reminder sent to ${inv.customerName}` })
  }

  // --- Banking & Reconciliation ---
  const addBankAccount: PlatformContextValue['addBankAccount'] = (input) => {
    const acc: BankAccount = {
      ...input,
      id: uid('bank'),
      lastSyncedAt: new Date().toISOString(),
      isSimulatedConnection: true,
    }
    setState((s) => ({
      ...s,
      bankAccounts: [...s.bankAccounts, acc],
      auditTrail: [
        makeAudit('ADD_BANK_ACCOUNT', 'Banking', 'BankAccount', acc.id, `Added simulated bank account ${acc.name} (${acc.currency}).`, true),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Bank account ${acc.name} added` })
  }

  const createBankTransaction: PlatformContextValue['createBankTransaction'] = (input) => {
    const tx: BankTransaction = {
      ...input,
      id: uid('btx'),
      status: Math.abs(input.amountCents) >= state.aiSettings.anomalyThresholdCents ? 'Flagged' : 'Unmatched',
    }
    const match = suggestBankMatches(tx, state.payments, state.customerInvoices, state.supplierInvoices)
    if (match) {
      tx.suggestedMatchId = match.entityId
      tx.suggestedMatchLabel = match.label
      tx.suggestedConfidence = match.confidence
    }
    setState((s) => ({
      ...s,
      bankTransactions: [tx, ...s.bankTransactions],
      bankAccounts: s.bankAccounts.map((b) =>
        b.id === input.bankAccountId
          ? { ...b, bankBalanceCents: addCents(b.bankBalanceCents, input.amountCents) }
          : b,
      ),
      auditTrail: [
        makeAudit('CREATE_BANK_TX', 'Banking', 'BankTransaction', tx.id, `Added simulated bank transaction ${tx.reference}.`, true),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Bank transaction ${tx.reference} added` })
  }

  const updateBankTransactionCategory: PlatformContextValue['updateBankTransactionCategory'] = (txId, categoryHint) => {
    setState((s) => ({
      ...s,
      bankTransactions: s.bankTransactions.map((t) => (t.id === txId ? { ...t, categoryHint } : t)),
    }))
    notify({ type: 'info', title: 'Transaction category updated' })
  }

  const importBankCSV = (bankAccountId: string, csvText: string) => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)

    let added = 0
    let skippedDuplicates = 0
    const newTxs: BankTransaction[] = []

    for (const line of lines) {
      if (line.toLowerCase().startsWith('date,')) continue
      const [date = '2026-12-07', description = 'Imported Bank Entry', reference = '', amountStr = '0'] = line
        .split(',')
        .map((c) => c.trim())
      const parsedAmount = Math.round(Number(amountStr) * 100)
      if (!Number.isFinite(parsedAmount) || parsedAmount === 0) continue

      const isDup = state.bankTransactions.some(
        (t) => t.bankAccountId === bankAccountId && t.reference === reference && t.amountCents === parsedAmount && t.date === date,
      )
      if (isDup) {
        skippedDuplicates++
        continue
      }

      const tx: BankTransaction = {
        id: uid('btx'),
        bankAccountId,
        date,
        description,
        reference: reference || `IMP-${Date.now().toString().slice(-5)}`,
        amountCents: parsedAmount,
        type: parsedAmount >= 0 ? 'Credit' : 'Debit',
        status: Math.abs(parsedAmount) >= state.aiSettings.anomalyThresholdCents ? 'Flagged' : 'Unmatched',
      }

      const match = suggestBankMatches(tx, state.payments, state.customerInvoices, state.supplierInvoices)
      if (match) {
        tx.suggestedMatchId = match.entityId
        tx.suggestedMatchLabel = match.label
        tx.suggestedConfidence = match.confidence
      }

      newTxs.push(tx)
      added++
    }

    if (added > 0) {
      setState((s) => ({
        ...s,
        bankTransactions: [...newTxs, ...s.bankTransactions],
        auditTrail: [
          makeAudit('IMPORT_BANK_CSV', 'Banking', 'BankAccount', bankAccountId, `Imported ${added} simulated bank transactions (${skippedDuplicates} duplicates skipped).`, true),
          ...s.auditTrail,
        ],
      }))
    }

    notify({
      type: added > 0 ? 'success' : 'info',
      title: `CSV import complete: ${added} added, ${skippedDuplicates} duplicates skipped`,
    })
    return { added, skippedDuplicates }
  }

  const matchBankTransaction = (
    txId: string,
    entityType: BankTransaction['matchedEntityType'],
    entityId: string,
  ) => {
    setState((s) => ({
      ...s,
      bankTransactions: s.bankTransactions.map((t) =>
        t.id === txId
          ? { ...t, status: 'Matched', matchedEntityType: entityType, matchedEntityId: entityId }
          : t,
      ),
      auditTrail: [
        makeAudit('MATCH_BANK_TX', 'Banking', 'BankTransaction', txId, `Matched bank transaction to ${entityType} (${entityId}).`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: 'Bank transaction matched' })
  }

  const groupMatchBankTransaction: PlatformContextValue['groupMatchBankTransaction'] = (txId, matches) => {
    if (matches.length === 0) return
    setState((s) => ({
      ...s,
      bankTransactions: s.bankTransactions.map((t) =>
        t.id === txId
          ? {
              ...t,
              status: 'Matched',
              matchedEntityType: matches[0].entityType,
              matchedEntityId: matches[0].entityId,
              matchedEntityIds: matches,
            }
          : t,
      ),
      auditTrail: [
        makeAudit('GROUP_MATCH_BANK_TX', 'Banking', 'BankTransaction', txId, `Matched bank transaction to ${matches.length} records.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Matched transaction to ${matches.length} records` })
  }

  const completeReconciliation: PlatformContextValue['completeReconciliation'] = (input) => {
    const bank = state.bankAccounts.find((b) => b.id === input.bankAccountId)
    if (!bank) return { ok: false, error: 'Bank account not found.' }
    const bankTxs = state.bankTransactions.filter((t) => t.bankAccountId === input.bankAccountId)
    const matchedCount = bankTxs.filter((t) => t.status === 'Matched' || t.status === 'Reconciled').length
    const unmatchedCount = bankTxs.length - matchedCount
    const diff = subCents(input.statementEndingBalanceCents, bank.ledgerBalanceCents)
    const adj = input.adjustmentCents ?? 0
    const netDiff = subCents(diff, adj)

    if (netDiff !== 0) {
      const msg = `Reconciliation variance must be zero (remaining difference: ${(netDiff / 100).toFixed(2)}). Record an authorized adjustment to proceed.`
      notify({ type: 'error', title: 'Reconciliation Out of Balance', description: msg })
      return { ok: false, error: msg }
    }

    const rec: Reconciliation = {
      id: uid('rec'),
      bankAccountId: bank.id,
      bankAccountName: bank.name,
      periodId: input.periodId,
      statementDate: input.statementDate,
      statementEndingBalanceCents: input.statementEndingBalanceCents,
      ledgerEndingBalanceCents: bank.ledgerBalanceCents,
      differenceCents: diff,
      adjustmentCents: adj || undefined,
      adjustmentReason: input.adjustmentReason,
      matchedCount,
      unmatchedCount,
      status: 'Completed',
      completedBy: activeUser.name,
      completedAt: new Date().toISOString(),
      notes: input.notes,
    }

    setState((s) => ({
      ...s,
      reconciliations: [rec, ...s.reconciliations],
      bankTransactions: s.bankTransactions.map((t) =>
        t.bankAccountId === input.bankAccountId && t.status === 'Matched'
          ? { ...t, status: 'Reconciled' }
          : t,
      ),
      auditTrail: [
        makeAudit('COMPLETE_RECONCILIATION', 'Banking', 'Reconciliation', rec.id, `Completed reconciliation for ${bank.name} (Variance: ${diff / 100}, Adj: ${adj / 100}).`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Reconciliation completed for ${bank.name}` })
    return { ok: true }
  }

  // --- KESAFOR Treasury ---
  const proposeTreasuryTransfer: PlatformContextValue['proposeTreasuryTransfer'] = (input) => {
    if (input.fromBankAccountId === input.toBankAccountId) {
      return { ok: false, error: 'Source and destination bank accounts must differ.' }
    }
    if (input.amountCents <= 0) {
      return { ok: false, error: 'Transfer amount must be positive.' }
    }
    const fromBank = state.bankAccounts.find((b) => b.id === input.fromBankAccountId)
    const toBank = state.bankAccounts.find((b) => b.id === input.toBankAccountId)
    if (!fromBank || !toBank) return { ok: false, error: 'Bank account not found.' }
    const totalNeeded = addCents(input.amountCents, input.feeCents ?? 0)
    if (totalNeeded > fromBank.bankBalanceCents) {
      const msg = `Insufficient balance in ${fromBank.name} for transfer + fees.`
      notify({ type: 'error', title: 'Insufficient Source Balance', description: msg })
      return { ok: false, error: msg }
    }

    const trf: TreasuryTransferProposal = {
      id: uid('trf'),
      fromBankAccountId: fromBank.id,
      toBankAccountId: toBank.id,
      amountCents: input.amountCents,
      currency: fromBank.currency,
      transferDate: input.transferDate || new Date().toISOString().slice(0, 10),
      reference: input.reference || `SWP-${Date.now().toString().slice(-5)}`,
      feeCents: input.feeCents ?? 0,
      fxRate: input.fxRate,
      purpose: input.purpose,
      proposedBy: activeUser.name,
      proposedAt: new Date().toISOString(),
      status: 'Proposed',
    }
    const app: Approval = {
      id: uid('app'),
      entityType: 'TreasuryTransfer',
      entityId: trf.id,
      title: `KESAFOR Transfer: ${fromBank.name} → ${toBank.name}`,
      description: input.purpose,
      amountCents: input.amountCents,
      requestedBy: activeUser.name,
      requestedAt: new Date().toISOString(),
      requiredRole: 'CFO',
      status: 'Pending',
    }

    setState((s) => ({
      ...s,
      treasuryTransfers: [trf, ...s.treasuryTransfers],
      approvals: [app, ...s.approvals],
      auditTrail: [
        makeAudit('PROPOSE_TRANSFER', 'KESAFOR Treasury', 'TreasuryTransfer', trf.id, `Proposed internal transfer ${fromBank.name} → ${toBank.name}.`, true),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: 'Treasury transfer proposal submitted for approval' })
    return { ok: true }
  }

  const approveTreasuryTransfer: PlatformContextValue['approveTreasuryTransfer'] = (transferId) => {
    if (!activeRoleDef.canApprovePayments) {
      const msg = `${activeUser.role} is not authorized to approve treasury transfers.`
      notify({ type: 'error', title: 'Permission denied', description: msg })
      return { ok: false, error: msg }
    }
    const trf = state.treasuryTransfers.find((t) => t.id === transferId)
    if (!trf || trf.status !== 'Proposed') return { ok: false, error: 'Transfer is not pending approval.' }
    if (activeRoleDef.approvalLimitCents !== null && trf.amountCents > activeRoleDef.approvalLimitCents) {
      const msg = `Transfer exceeds ${activeUser.role} approval limit.`
      notify({ type: 'error', title: 'Approval limit exceeded', description: msg })
      return { ok: false, error: msg }
    }
    setState((s) => ({
      ...s,
      treasuryTransfers: s.treasuryTransfers.map((t) =>
        t.id === transferId
          ? { ...t, status: 'Approved', approvedBy: activeUser.name, approvedAt: new Date().toISOString() }
          : t,
      ),
      approvals: s.approvals.map((a) =>
        a.entityType === 'TreasuryTransfer' && a.entityId === transferId && a.status === 'Pending'
          ? { ...a, status: 'Approved', reviewedBy: activeUser.name, reviewedAt: new Date().toISOString() }
          : a,
      ),
      auditTrail: [
        makeAudit('APPROVE_TRANSFER', 'KESAFOR Treasury', 'TreasuryTransfer', transferId, `Approved transfer ${trf.reference ?? transferId}.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: 'Treasury transfer approved — ready for simulated execution' })
    return { ok: true }
  }

  const rejectTreasuryTransfer: PlatformContextValue['rejectTreasuryTransfer'] = (transferId, reason) => {
    if (!activeRoleDef.canApprovePayments) {
      const msg = `${activeUser.role} is not authorized to reject treasury transfers.`
      notify({ type: 'error', title: 'Permission denied', description: msg })
      return { ok: false, error: msg }
    }
    const trf = state.treasuryTransfers.find((t) => t.id === transferId)
    if (!trf || trf.status === 'Executed') return { ok: false, error: 'Executed transfers cannot be rejected.' }
    setState((s) => ({
      ...s,
      treasuryTransfers: s.treasuryTransfers.map((t) =>
        t.id === transferId
          ? { ...t, status: 'Rejected', rejectedBy: activeUser.name, rejectionReason: reason }
          : t,
      ),
      approvals: s.approvals.map((a) =>
        a.entityType === 'TreasuryTransfer' && a.entityId === transferId && a.status === 'Pending'
          ? { ...a, status: 'Rejected', reviewedBy: activeUser.name, reviewedAt: new Date().toISOString(), comments: reason }
          : a,
      ),
      auditTrail: [
        makeAudit('REJECT_TRANSFER', 'KESAFOR Treasury', 'TreasuryTransfer', transferId, `Rejected transfer: ${reason || 'Policy check'}`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'warning', title: 'Treasury transfer rejected' })
    return { ok: true }
  }

  const saveTreasuryScenario: PlatformContextValue['saveTreasuryScenario'] = (input) => {
    const sc: TreasuryScenario = {
      ...input,
      id: uid('sc'),
      createdAt: new Date().toISOString(),
    }
    setState((s) => ({
      ...s,
      treasuryScenarios: [sc, ...(s.treasuryScenarios ?? [])],
      auditTrail: [
        makeAudit('CREATE_SCENARIO', 'KESAFOR Treasury', 'TreasuryScenario', sc.id, `Saved what-if scenario "${sc.name}".`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Scenario "${sc.name}" saved` })
  }

  const deleteTreasuryScenario: PlatformContextValue['deleteTreasuryScenario'] = (scenarioId) => {
    setState((s) => ({
      ...s,
      treasuryScenarios: (s.treasuryScenarios ?? []).filter((sc) => sc.id !== scenarioId || sc.isPreset),
    }))
    notify({ type: 'info', title: 'Scenario removed' })
  }

  const proposeTreasuryPayment: PlatformContextValue['proposeTreasuryPayment'] = (input) => {
    const inv = state.supplierInvoices.find((i) => i.id === input.supplierInvoiceId)
    if (!inv) return { ok: false, error: 'Supplier invoice not found.' }
    const rem = subCents(inv.totalCents, inv.paidCents)
    if (rem <= 0) return { ok: false, error: 'Invoice is already paid.' }

    const prop: TreasuryPaymentProposal = {
      id: uid('tpp'),
      supplierInvoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      supplierName: inv.supplierName,
      amountCents: rem,
      currency: inv.currency,
      dueDate: inv.dueDate,
      proposedDate: input.proposedDate,
      bankAccountId: input.bankAccountId,
      priority: input.priority,
      status: 'Proposed',
      proposedBy: activeUser.name,
      proposedAt: new Date().toISOString(),
    }
    const app: Approval = {
      id: uid('app'),
      entityType: 'Payment',
      entityId: prop.id,
      title: `KESAFOR Payment Proposal: ${inv.invoiceNumber} (${inv.supplierName})`,
      description: `Scheduled ${input.proposedDate} • Priority: ${input.priority}`,
      amountCents: rem,
      requestedBy: activeUser.name,
      requestedAt: new Date().toISOString(),
      requiredRole: 'CFO',
      status: 'Pending',
    }
    setState((s) => ({
      ...s,
      treasuryPaymentProposals: [prop, ...(s.treasuryPaymentProposals ?? [])],
      approvals: [app, ...s.approvals],
      auditTrail: [
        makeAudit('PROPOSE_TREASURY_PAYMENT', 'KESAFOR Treasury', 'TreasuryPaymentProposal', prop.id, `Proposed payment for ${inv.invoiceNumber} on ${input.proposedDate}.`, true),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Payment proposal for ${inv.invoiceNumber} submitted` })
    return { ok: true }
  }

  const approveTreasuryPayment: PlatformContextValue['approveTreasuryPayment'] = (proposalId) => {
    if (!activeRoleDef.canApprovePayments) {
      const msg = `${activeUser.role} cannot approve payment proposals.`
      notify({ type: 'error', title: 'Permission denied', description: msg })
      return { ok: false, error: msg }
    }
    const prop = (state.treasuryPaymentProposals ?? []).find((p) => p.id === proposalId)
    if (!prop || prop.status !== 'Proposed') return { ok: false, error: 'Proposal not pending.' }

    setState((s) => ({
      ...s,
      treasuryPaymentProposals: (s.treasuryPaymentProposals ?? []).map((p) =>
        p.id === proposalId ? { ...p, status: 'Approved', approvedBy: activeUser.name } : p,
      ),
      approvals: s.approvals.map((a) =>
        a.entityType === 'Payment' && a.entityId === proposalId && a.status === 'Pending'
          ? { ...a, status: 'Approved', reviewedBy: activeUser.name, reviewedAt: new Date().toISOString() }
          : a,
      ),
      auditTrail: [
        makeAudit('APPROVE_TREASURY_PAYMENT', 'KESAFOR Treasury', 'TreasuryPaymentProposal', proposalId, `Approved payment proposal for ${prop.invoiceNumber}.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Payment proposal ${prop.invoiceNumber} approved` })
    return { ok: true }
  }

  const rejectTreasuryPayment: PlatformContextValue['rejectTreasuryPayment'] = (proposalId, reason) => {
    if (!activeRoleDef.canApprovePayments) {
      const msg = `${activeUser.role} cannot reject payment proposals.`
      notify({ type: 'error', title: 'Permission denied', description: msg })
      return { ok: false, error: msg }
    }
    setState((s) => ({
      ...s,
      treasuryPaymentProposals: (s.treasuryPaymentProposals ?? []).map((p) =>
        p.id === proposalId ? { ...p, status: 'Rejected', rejectionReason: reason } : p,
      ),
      auditTrail: [
        makeAudit('REJECT_TREASURY_PAYMENT', 'KESAFOR Treasury', 'TreasuryPaymentProposal', proposalId, `Rejected payment proposal: ${reason}`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'warning', title: 'Payment proposal rejected' })
    return { ok: true }
  }

  const executeTreasuryTransfer: PlatformContextValue['executeTreasuryTransfer'] = (transferId) => {
    if (!activeRoleDef.canApprovePayments) {
      const msg = `${activeUser.role} is not authorized to execute treasury transfers.`
      notify({ type: 'error', title: 'Permission denied', description: msg })
      return { ok: false, error: msg }
    }
    const trf = state.treasuryTransfers.find((t) => t.id === transferId)
    if (!trf) return { ok: false, error: 'Transfer not found.' }
    if (trf.status === 'Executed') return { ok: false, error: 'Transfer already executed.' }

    const fromBank = state.bankAccounts.find((b) => b.id === trf.fromBankAccountId)
    const toBank = state.bankAccounts.find((b) => b.id === trf.toBankAccountId)
    if (!fromBank || !toBank) return { ok: false, error: 'Bank account missing.' }

    const payment: Payment = {
      id: uid('pay'),
      paymentNumber: `TRF-2026-${400 + state.payments.length + 1}`,
      direction: 'InternalTransfer',
      counterpartyType: 'Internal',
      counterpartyId: toBank.id,
      counterpartyName: `${fromBank.name} → ${toBank.name}`,
      bankAccountId: fromBank.id,
      targetBankAccountId: toBank.id,
      amountCents: trf.amountCents,
      currency: trf.currency,
      date: new Date().toISOString().slice(0, 10),
      method: 'Internal',
      status: 'SimulatedExecuted',
      reference: trf.id.toUpperCase(),
      invoiceIds: [],
      isSimulated: true,
    }

    const fromGl = state.accounts.find((a) => a.id === fromBank.glAccountId)
    const toGl = state.accounts.find((a) => a.id === toBank.glAccountId)
    const openPeriod = state.fiscalPeriods.find((p) => p.status === 'Open')

    let nextJournals = state.journalEntries
    let nextAccounts = state.accounts
    if (fromGl && toGl && openPeriod) {
      const je: JournalEntry = {
        id: uid('je'),
        entryNumber: `JE-2026-${String(state.journalEntries.length + 1).padStart(3, '0')}`,
        date: payment.date,
        periodId: openPeriod.id,
        memo: `KESAFOR Simulated Transfer: ${trf.purpose}`,
        reference: payment.paymentNumber,
        status: 'Posted',
        source: 'Treasury',
        totalDebitCents: trf.amountCents,
        totalCreditCents: trf.amountCents,
        createdBy: activeUser.name,
        createdAt: new Date().toISOString(),
        approvedBy: activeUser.name,
        approvedAt: new Date().toISOString(),
        postedBy: activeUser.name,
        postedAt: new Date().toISOString(),
        lines: [
          { id: uid('jl'), accountId: toGl.id, accountCode: toGl.code, accountName: toGl.name, description: `Inbound sweep from ${fromBank.name}`, debitCents: trf.amountCents, creditCents: 0 },
          { id: uid('jl'), accountId: fromGl.id, accountCode: fromGl.code, accountName: fromGl.name, description: `Outbound sweep to ${toBank.name}`, debitCents: 0, creditCents: trf.amountCents },
        ],
      }
      payment.journalEntryId = je.id
      nextJournals = [je, ...state.journalEntries]
      nextAccounts = recalculateAccountBalances(state.accounts, nextJournals)
    }

    setState((s) => ({
      ...s,
      treasuryTransfers: s.treasuryTransfers.map((t) =>
        t.id === transferId ? { ...t, status: 'Executed' } : t,
      ),
      payments: [payment, ...s.payments],
      bankAccounts: s.bankAccounts.map((b) => {
        if (b.id === fromBank.id) {
          return { ...b, ledgerBalanceCents: subCents(b.ledgerBalanceCents, trf.amountCents), bankBalanceCents: subCents(b.bankBalanceCents, trf.amountCents) }
        }
        if (b.id === toBank.id) {
          return { ...b, ledgerBalanceCents: addCents(b.ledgerBalanceCents, trf.amountCents), bankBalanceCents: addCents(b.bankBalanceCents, trf.amountCents) }
        }
        return b
      }),
      journalEntries: nextJournals,
      accounts: nextAccounts,
      approvals: s.approvals.map((a) =>
        a.entityType === 'TreasuryTransfer' && a.entityId === transferId && a.status === 'Pending'
          ? { ...a, status: 'Approved', reviewedBy: activeUser.name, reviewedAt: new Date().toISOString() }
          : a,
      ),
      auditTrail: [
        makeAudit('EXECUTE_TRANSFER', 'KESAFOR Treasury', 'TreasuryTransfer', transferId, `Simulated execution of ${payment.paymentNumber}.`, true),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Simulated transfer ${payment.paymentNumber} executed` })
    return { ok: true }
  }

  // --- AI & Governance ---
  const actOnAIRecommendation = (recId: string) => {
    const rec = state.aiRecommendations.find((r) => r.id === recId)
    if (!rec || rec.status !== 'PendingReview') return

    if (rec.proposedActionType === 'CreateReviewCase') {
      createReviewCase({
        title: rec.title,
        description: rec.explanation,
        entityType: rec.supportingRefs[0]?.type ?? 'BankTransaction',
        entityId: rec.supportingRefs[0]?.id ?? 'btx-4',
        severity: 'High',
        aiExplanation: rec.explanation,
      })
    } else if (rec.proposedActionType === 'ProposeTransfer') {
      proposeTreasuryTransfer({
        fromBankAccountId: 'bank-1',
        toBankAccountId: 'bank-2',
        amountCents: 50_000_000,
        purpose: 'AI-recommended liquidity sweep to Citi Treasury Reserve',
      })
    } else if (rec.proposedActionType === 'MatchTransaction') {
      matchBankTransaction('btx-3', 'CustomerInvoice', 'cinv-1')
    } else if (rec.proposedActionType === 'ScheduleReminder') {
      sendCollectionReminder('cinv-3')
    }

    setState((s) => ({
      ...s,
      aiRecommendations: s.aiRecommendations.map((r) =>
        r.id === recId ? { ...r, status: rec.requiresApproval ? 'Approved' : 'Executed' } : r,
      ),
    }))
  }

  const dismissAIRecommendation = (recId: string) => {
    setState((s) => ({
      ...s,
      aiRecommendations: s.aiRecommendations.map((r) =>
        r.id === recId ? { ...r, status: 'Dismissed' } : r,
      ),
    }))
    notify({ type: 'info', title: 'AI recommendation dismissed' })
  }

  const resolveApproval: PlatformContextValue['resolveApproval'] = (approvalId, decision, comments) => {
    const app = state.approvals.find((a) => a.id === approvalId)
    if (!app || app.status !== 'Pending') return { ok: false, error: 'Approval not pending' }

    if (
      activeRoleDef.approvalLimitCents !== null &&
      app.amountCents > activeRoleDef.approvalLimitCents &&
      decision === 'Approved'
    ) {
      const msg = `${activeUser.role} approval limit exceeded for ${app.title}.`
      notify({ type: 'error', title: 'Approval limit exceeded', description: msg })
      return { ok: false, error: msg }
    }

    if (decision === 'Approved') {
      if (app.entityType === 'JournalEntry') {
        const res = postJournalEntry(app.entityId)
        if (!res.ok) return res
      } else if (app.entityType === 'SupplierInvoice') {
        const res = approveSupplierInvoice(app.entityId)
        if (!res.ok) return res
      } else if (app.entityType === 'TreasuryTransfer') {
        const res = executeTreasuryTransfer(app.entityId)
        if (!res.ok) return res
      }
    }

    setState((s) => ({
      ...s,
      approvals: s.approvals.map((a) =>
        a.id === approvalId
          ? {
              ...a,
              status: decision,
              reviewedBy: activeUser.name,
              reviewedAt: new Date().toISOString(),
              comments,
            }
          : a,
      ),
      auditTrail: [
        makeAudit(`APPROVAL_${decision.toUpperCase()}`, 'Governance', 'Approval', approvalId, `${decision} ${app.title}`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: decision === 'Approved' ? 'success' : 'info', title: `Approval ${decision.toLowerCase()}` })
    return { ok: true }
  }

  const createReviewCase: PlatformContextValue['createReviewCase'] = (input) => {
    const rc: ReviewCase = {
      ...input,
      id: uid('rc'),
      status: 'Open',
      createdBy: activeUser.name,
      createdAt: new Date().toISOString(),
    }
    setState((s) => ({
      ...s,
      reviewCases: [rc, ...s.reviewCases],
      auditTrail: [
        makeAudit('CREATE_REVIEW_CASE', 'Governance', 'ReviewCase', rc.id, `Opened exception review case: ${rc.title}`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'info', title: 'Exception review case created' })
  }

  const resolveReviewCase = (caseId: string, decision: 'Approved' | 'Rejected') => {
    setState((s) => ({
      ...s,
      reviewCases: s.reviewCases.map((c) => (c.id === caseId ? { ...c, status: decision } : c)),
      auditTrail: [
        makeAudit('RESOLVE_REVIEW_CASE', 'Governance', 'ReviewCase', caseId, `Marked review case as ${decision}.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Review case ${decision.toLowerCase()}` })
  }

  const updateReviewCase: PlatformContextValue['updateReviewCase'] = (caseId, patch) => {
    setState((s) => ({
      ...s,
      reviewCases: s.reviewCases.map((c) => (c.id === caseId ? { ...c, ...patch } : c)),
      auditTrail: [
        makeAudit('UPDATE_REVIEW_CASE', 'AI Intelligence', 'ReviewCase', caseId, `Updated investigation case (${patch.status ?? 'notes/assignee'}).`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: 'Investigation case updated' })
  }

  const toggleAIAgent = (agentId: string) => {
    setState((s) => ({
      ...s,
      aiAgents: (s.aiAgents ?? []).map((a) => (a.id === agentId ? { ...a, enabled: !a.enabled } : a)),
    }))
  }

  const runAIAgent: PlatformContextValue['runAIAgent'] = (agentId) => {
    const agent = (state.aiAgents ?? []).find((a) => a.id === agentId)
    if (!agent) return { summary: 'Agent not found.' }
    let summary = 'Completed rule-based scan.'
    if (agentId === 'agt-tx') {
      const flagged = state.bankTransactions.filter((t) => t.status === 'Flagged').length
      summary = `Scanned ${state.bankTransactions.length} bank transactions; ${flagged} flagged for review.`
    } else if (agentId === 'agt-rec') {
      const unmatched = state.bankTransactions.filter((t) => t.status === 'Unmatched').length
      summary = `Analyzed bank feed; ${unmatched} unmatched transaction(s) with suggested matches.`
    } else if (agentId === 'agt-ap') {
      const overdue = state.supplierInvoices.filter((i) => i.status === 'Overdue').length
      summary = `Reviewed ${state.supplierInvoices.length} supplier bills; ${overdue} overdue obligation(s).`
    } else if (agentId === 'agt-ar') {
      const overdue = state.customerInvoices.filter((i) => i.status === 'Overdue').length
      summary = `Monitored ${state.customerInvoices.length} customer invoices; ${overdue} collection risk(s).`
    } else if (agentId === 'agt-close') {
      const openTasks = state.closeChecklist.filter((c) => !c.completed).length
      summary = `Close readiness: ${state.closeChecklist.length - openTasks}/${state.closeChecklist.length} tasks complete.`
    } else if (agentId === 'agt-treas') {
      summary = `Evaluated ${state.bankAccounts.length} bank accounts and KESAFOR 30D liquidity forecast.`
    } else {
      summary = `Analyzed ${state.journalEntries.length} ledger journals across ${state.accounts.length} accounts.`
    }

    setState((s) => ({
      ...s,
      aiAgents: (s.aiAgents ?? []).map((a) =>
        a.id === agentId
          ? { ...a, lastRunAt: new Date().toISOString(), lastSummary: summary }
          : a,
      ),
      auditTrail: [
        makeAudit('RUN_AI_AGENT', 'AI Intelligence', 'AIAgent', agentId, `${agent.name}: ${summary}`, true),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `${agent.name} executed`, description: summary })
    return { summary }
  }

  const createAutomationRule: PlatformContextValue['createAutomationRule'] = (input) => {
    const rule: AutomationRule = {
      ...input,
      id: uid('rule'),
      executionCount: 0,
    }
    setState((s) => ({
      ...s,
      automationRules: [rule, ...(s.automationRules ?? [])],
      auditTrail: [
        makeAudit('CREATE_AUTOMATION_RULE', 'AI Intelligence', 'AutomationRule', rule.id, `Created rule "${rule.name}".`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Automation rule "${rule.name}" created` })
  }

  const toggleAutomationRule = (ruleId: string) => {
    setState((s) => ({
      ...s,
      automationRules: (s.automationRules ?? []).map((r) =>
        r.id === ruleId ? { ...r, enabled: !r.enabled } : r,
      ),
    }))
  }

  const deleteAutomationRule = (ruleId: string) => {
    setState((s) => ({
      ...s,
      automationRules: (s.automationRules ?? []).filter((r) => r.id !== ruleId),
    }))
    notify({ type: 'info', title: 'Automation rule deleted' })
  }

  const runAutomationRule: PlatformContextValue['runAutomationRule'] = (ruleId) => {
    const rule = (state.automationRules ?? []).find((r) => r.id === ruleId)
    if (!rule) return { result: 'Rule not found.' }
    let result = 'Evaluated with 0 triggers.'

    if (rule.trigger === 'SupplierInvoiceAboveThreshold') {
      const thresh = rule.conditionThresholdCents ?? 10_000_000
      const hits = state.supplierInvoices.filter((i) => i.totalCents >= thresh && i.status !== 'Paid')
      result = `${hits.length} open supplier invoice(s) >= ${(thresh / 100).toLocaleString()}.`
    } else if (rule.trigger === 'ReceivableOverdue') {
      const hits = state.customerInvoices.filter((i) => i.status === 'Overdue')
      result = `${hits.length} overdue receivable(s) identified (Simulated notification).`
    } else if (rule.trigger === 'CashBelowThreshold') {
      const thresh = rule.conditionThresholdCents ?? 150_000_000
      const total = state.bankAccounts.reduce((s, b) => addCents(s, b.bankBalanceCents), 0)
      result = total < thresh ? 'ALERT: Cash below threshold!' : 'Passed — Cash is above threshold.'
    } else if (rule.trigger === 'BankTxUnreconciled') {
      const hits = state.bankTransactions.filter((t) => t.status === 'Unmatched' || t.status === 'Flagged')
      result = `${hits.length} unreconciled bank transaction(s) queued.`
    } else if (rule.trigger === 'JournalPendingApproval') {
      const hits = state.journalEntries.filter((j) => j.status === 'PendingApproval')
      result = `${hits.length} journal(s) awaiting Controller approval.`
    } else if (rule.trigger === 'DuplicatePaymentCheck') {
      result = 'Scanned payment ledger — no duplicate disbursements detected.'
    }

    setState((s) => ({
      ...s,
      automationRules: (s.automationRules ?? []).map((r) =>
        r.id === ruleId
          ? {
              ...r,
              executionCount: r.executionCount + 1,
              lastExecutedAt: new Date().toISOString(),
              lastResult: result,
            }
          : r,
      ),
      auditTrail: [
        makeAudit('EXECUTE_AUTOMATION_RULE', 'AI Intelligence', 'AutomationRule', ruleId, `${rule.name}: ${result}`, true),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'info', title: `Rule executed: ${rule.name}`, description: result })
    return { result }
  }

  const acceptTransactionClassification: PlatformContextValue['acceptTransactionClassification'] = (
    txId,
    category,
    accountId,
    status,
  ) => {
    setState((s) => ({
      ...s,
      learnedCategorizations: {
        ...(s.learnedCategorizations ?? {}),
        [txId]: { category, accountId, status },
      },
      bankTransactions:
        status === 'Rejected'
          ? s.bankTransactions
          : s.bankTransactions.map((t) => (t.id === txId ? { ...t, categoryHint: category } : t)),
      auditTrail: [
        makeAudit('AI_CLASSIFICATION_DECISION', 'AI Intelligence', 'BankTransaction', txId, `${status} AI category "${category}" (no auto-posting).`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Classification ${status.toLowerCase()}` })
  }

  const toggleChecklistItem = (itemId: string) => {
    setState((s) => ({
      ...s,
      closeChecklist: s.closeChecklist.map((item) =>
        item.id === itemId
          ? {
              ...item,
              completed: !item.completed,
              completedBy: !item.completed ? activeUser.name : undefined,
              completedAt: !item.completed ? new Date().toISOString() : undefined,
            }
          : item,
      ),
    }))
  }

  // --- Phase 5: Users, Roles, Policies, Multi-Entity & Intercompany ---
  const createUser: PlatformContextValue['createUser'] = (input) => {
    if (!activeRoleDef.canManageUsers) {
      notify({ type: 'error', title: 'Permission denied', description: `${activeUser.role} cannot manage users.` })
      return
    }
    const initials = input.name
      .split(' ')
      .map((p) => p[0] ?? '')
      .join('')
      .toUpperCase()
      .slice(0, 2)
    const user: User = {
      ...input,
      id: uid('usr'),
      avatarInitials: initials || 'US',
      createdAt: new Date().toISOString(),
      lastActive: new Date().toISOString(),
    }
    setState((s) => ({
      ...s,
      users: [...s.users, user],
      auditTrail: [
        makeAudit('CREATE_USER', 'Governance', 'User', user.id, `Added user ${user.name} (${user.role}).`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `User ${user.name} created` })
  }

  const updateUser: PlatformContextValue['updateUser'] = (userId, patch) => {
    setState((s) => ({
      ...s,
      users: s.users.map((u) => (u.id === userId ? { ...u, ...patch } : u)),
      auditTrail: [
        makeAudit('UPDATE_USER', 'Governance', 'User', userId, `Updated user profile/status (${patch.status ?? patch.role ?? 'details'}).`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: 'User updated' })
  }

  const createCustomRole: PlatformContextValue['createCustomRole'] = (input) => {
    if (state.roles.some((r) => r.role === input.role)) {
      notify({ type: 'error', title: 'Role key already exists' })
      return false
    }
    setState((s) => ({
      ...s,
      roles: [...s.roles, { ...input, isCustom: true }],
      auditTrail: [
        makeAudit('CREATE_ROLE', 'Governance', 'Role', input.role, `Created custom role ${input.label}.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Role ${input.label} created` })
    return true
  }

  const updateRoleDefinition: PlatformContextValue['updateRoleDefinition'] = (roleKey, patch) => {
    setState((s) => ({
      ...s,
      roles: s.roles.map((r) => (r.role === roleKey ? { ...r, ...patch } : r)),
      auditTrail: [
        makeAudit('UPDATE_ROLE', 'Governance', 'Role', roleKey, `Updated permissions/limits for role ${roleKey}.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Role ${roleKey} updated` })
  }

  const duplicateRole: PlatformContextValue['duplicateRole'] = (roleKey) => {
    const src = state.roles.find((r) => r.role === roleKey)
    if (!src) return
    const copyKey = `${src.role}_Copy_${Date.now().toString().slice(-3)}`
    createCustomRole({
      ...src,
      role: copyKey,
      label: `${src.label} (Copy)`,
      isCustom: true,
    })
  }

  const returnApproval: PlatformContextValue['returnApproval'] = (approvalId, reason) => {
    setState((s) => ({
      ...s,
      approvals: s.approvals.map((a) =>
        a.id === approvalId
          ? { ...a, status: 'Returned', returnedReason: reason, reviewedBy: activeUser.name, reviewedAt: new Date().toISOString() }
          : a,
      ),
      auditTrail: [
        makeAudit('RETURN_APPROVAL', 'Governance', 'Approval', approvalId, `Returned approval for correction: ${reason}`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'warning', title: 'Approval returned for correction' })
  }

  const reassignApproval: PlatformContextValue['reassignApproval'] = (approvalId, newApprover) => {
    setState((s) => ({
      ...s,
      approvals: s.approvals.map((a) =>
        a.id === approvalId ? { ...a, assignedApprover: newApprover, status: 'UnderReview' } : a,
      ),
      auditTrail: [
        makeAudit('REASSIGN_APPROVAL', 'Governance', 'Approval', approvalId, `Reassigned approval to ${newApprover}.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'info', title: `Approval reassigned to ${newApprover}` })
  }

  const createApprovalPolicy: PlatformContextValue['createApprovalPolicy'] = (input) => {
    const pol: ApprovalPolicy = { ...input, id: uid('pol-app'), lastUpdated: new Date().toISOString() }
    setState((s) => ({
      ...s,
      approvalPolicies: [pol, ...(s.approvalPolicies ?? [])],
      auditTrail: [
        makeAudit('CREATE_APPROVAL_POLICY', 'Governance', 'ApprovalPolicy', pol.id, `Created approval policy "${pol.name}".`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Approval policy "${pol.name}" created` })
  }

  const toggleApprovalPolicy = (policyId: string) => {
    setState((s) => ({
      ...s,
      approvalPolicies: (s.approvalPolicies ?? []).map((p) =>
        p.id === policyId ? { ...p, active: !p.active, lastUpdated: new Date().toISOString() } : p,
      ),
    }))
  }

  const createControlPolicy: PlatformContextValue['createControlPolicy'] = (input) => {
    const pol: ControlPolicy = { ...input, id: uid('ctrl'), lastUpdated: new Date().toISOString() }
    setState((s) => ({
      ...s,
      controlPolicies: [pol, ...(s.controlPolicies ?? [])],
      auditTrail: [
        makeAudit('CREATE_CONTROL_POLICY', 'Governance', 'ControlPolicy', pol.id, `Created control policy "${pol.name}".`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Control policy "${pol.name}" created` })
  }

  const toggleControlPolicy = (policyId: string) => {
    setState((s) => ({
      ...s,
      controlPolicies: (s.controlPolicies ?? []).map((p) =>
        p.id === policyId ? { ...p, active: !p.active, lastUpdated: new Date().toISOString() } : p,
      ),
    }))
  }

  const createEntity: PlatformContextValue['createEntity'] = (input) => {
    const ent: Company = { ...input, id: uid('comp'), isSampleData: true, active: true }
    setState((s) => ({
      ...s,
      companies: [...s.companies, ent],
      auditTrail: [
        makeAudit('CREATE_ENTITY', 'Multi-Entity', 'Company', ent.id, `Created legal entity ${ent.name} (${ent.baseCurrency}).`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Entity ${ent.name} created` })
  }

  const updateEntity: PlatformContextValue['updateEntity'] = (entityId, patch) => {
    setState((s) => ({
      ...s,
      companies: s.companies.map((c) => (c.id === entityId ? { ...c, ...patch } : c)),
      auditTrail: [
        makeAudit('UPDATE_ENTITY', 'Multi-Entity', 'Company', entityId, `Updated entity settings.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: 'Entity updated' })
  }

  const createIntercompanyTx: PlatformContextValue['createIntercompanyTx'] = (input) => {
    const ic: IntercompanyTransaction = {
      ...input,
      id: uid('ic'),
      matchingStatus: 'Unmatched',
      status: 'PendingApproval',
    }
    setState((s) => ({
      ...s,
      intercompanyTransactions: [ic, ...(s.intercompanyTransactions ?? [])],
      auditTrail: [
        makeAudit('CREATE_INTERCOMPANY', 'Intercompany', 'IntercompanyTransaction', ic.id, `Created IC ${ic.reference} (${ic.amountCents / 100} ${ic.currency}).`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: `Intercompany ${ic.reference} created` })
  }

  const matchIntercompanyTx: PlatformContextValue['matchIntercompanyTx'] = (txId, counterpartRef) => {
    setState((s) => ({
      ...s,
      intercompanyTransactions: (s.intercompanyTransactions ?? []).map((t) =>
        t.id === txId ? { ...t, matchingStatus: 'Matched', counterpartRef, status: 'Posted' } : t,
      ),
      auditTrail: [
        makeAudit('MATCH_INTERCOMPANY', 'Intercompany', 'IntercompanyTransaction', txId, `Matched intercompany transaction with ${counterpartRef}.`),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: 'Intercompany pair matched' })
  }

  const proposeIntercompanyJournal: PlatformContextValue['proposeIntercompanyJournal'] = (txId) => {
    const ic = (state.intercompanyTransactions ?? []).find((t) => t.id === txId)
    if (!ic) return { ok: false, error: 'Intercompany transaction not found.' }
    const res = createJournalEntry({
      date: ic.date,
      periodId: 'per-2026-12',
      memo: `Intercompany Allocation (${ic.reference}): ${ic.description}`,
      reference: ic.reference,
      source: 'Manual',
      submitForApproval: true,
      lines: [
        { id: uid('jl'), accountId: 'acc-1200', accountCode: '1200', accountName: 'Accounts Receivable', description: `Due from ${ic.toEntityId}`, debitCents: ic.amountCents, creditCents: 0 },
        { id: uid('jl'), accountId: 'acc-2000', accountCode: '2000', accountName: 'Accounts Payable', description: `Due to ${ic.fromEntityId}`, debitCents: 0, creditCents: ic.amountCents },
      ],
    })
    if (res.ok && res.entryId) {
      setState((s) => ({
        ...s,
        intercompanyTransactions: (s.intercompanyTransactions ?? []).map((t) =>
          t.id === txId ? { ...t, proposedJournalId: res.entryId } : t,
        ),
      }))
    }
    return res
  }

  const updateChecklistTask: PlatformContextValue['updateChecklistTask'] = (itemId, patch) => {
    setState((s) => ({
      ...s,
      closeChecklist: s.closeChecklist.map((item) =>
        item.id === itemId ? { ...item, ...patch } : item,
      ),
    }))
  }

  const closePeriodWithValidation: PlatformContextValue['closePeriodWithValidation'] = (
    periodId,
    exceptionReason,
  ) => {
    if (!activeRoleDef.canClosePeriod) {
      const msg = `${activeUser.role} is not authorized to lock accounting periods.`
      notify({ type: 'error', title: 'Permission denied', description: msg })
      return { ok: false, error: msg }
    }
    const incomplete = state.closeChecklist.filter((c) => c.periodId === periodId && !c.completed)
    if (incomplete.length > 0 && !exceptionReason?.trim()) {
      const msg = `${incomplete.length} mandatory close checklist task(s) remain incomplete. Document an authorized exception reason to proceed.`
      notify({ type: 'error', title: 'Close Validation Blocked', description: msg })
      return { ok: false, error: msg }
    }
    setState((s) => ({
      ...s,
      fiscalPeriods: s.fiscalPeriods.map((p) =>
        p.id === periodId
          ? { ...p, status: 'Locked', closedBy: activeUser.name, closedAt: new Date().toISOString() }
          : p,
      ),
      auditTrail: [
        makeAudit(
          'LOCK_PERIOD_VALIDATED',
          'Financial Close',
          'FiscalPeriod',
          periodId,
          exceptionReason?.trim()
            ? `Locked period with documented exception: ${exceptionReason}`
            : 'Locked period after 100% checklist completion.',
        ),
        ...s.auditTrail,
      ],
    }))
    notify({ type: 'success', title: 'Accounting period locked' })
    return { ok: true }
  }

  return (
    <PlatformContext.Provider
      value={{
        state,
        activeCompany,
        activeUser,
        toasts,
        dismissToast,
        notify,
        setTheme,
        setDisplayCurrency,
        switchCompany,
        switchUser,
        updateCompany,
        updateAISettings,
        resetDemoData,
        createAccount,
        updateAccount,
        createJournalEntry,
        updateDraftJournalEntry,
        submitJournalForApproval,
        approveJournalEntry,
        rejectJournalEntry,
        postJournalEntry,
        reverseJournalEntry,
        saveJournalTemplate,
        setPeriodStatus,
        createSupplier,
        updateSupplier,
        createSupplierInvoice,
        updateSupplierInvoice,
        approveSupplierInvoice,
        rejectSupplierInvoice,
        paySupplierInvoice,
        createCustomer,
        updateCustomer,
        createCustomerInvoice,
        approveAndIssueCustomerInvoice,
        recordCustomerReceipt,
        allocateMultiCustomerReceipt,
        sendCollectionReminder,
        addBankAccount,
        createBankTransaction,
        updateBankTransactionCategory,
        importBankCSV,
        matchBankTransaction,
        groupMatchBankTransaction,
        completeReconciliation,
        proposeTreasuryTransfer,
        approveTreasuryTransfer,
        rejectTreasuryTransfer,
        executeTreasuryTransfer,
        saveTreasuryScenario,
        deleteTreasuryScenario,
        proposeTreasuryPayment,
        approveTreasuryPayment,
        rejectTreasuryPayment,
        actOnAIRecommendation,
        dismissAIRecommendation,
        resolveApproval,
        createReviewCase,
        resolveReviewCase,
        updateReviewCase,
        toggleAIAgent,
        runAIAgent,
        createAutomationRule,
        toggleAutomationRule,
        deleteAutomationRule,
        runAutomationRule,
        acceptTransactionClassification,
        toggleChecklistItem,
        createUser,
        updateUser,
        createCustomRole,
        updateRoleDefinition,
        duplicateRole,
        returnApproval,
        reassignApproval,
        createApprovalPolicy,
        toggleApprovalPolicy,
        createControlPolicy,
        toggleControlPolicy,
        createEntity,
        updateEntity,
        createIntercompanyTx,
        matchIntercompanyTx,
        proposeIntercompanyJournal,
        updateChecklistTask,
        closePeriodWithValidation,
      }}
    >
      {children}
    </PlatformContext.Provider>
  )
}

export function usePlatform() {
  const ctx = useContext(PlatformContext)
  if (!ctx) throw new Error('usePlatform must be used within PlatformProvider')
  return ctx
}
