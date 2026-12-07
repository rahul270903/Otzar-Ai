import { and, eq, inArray } from 'drizzle-orm'
import type { OtzarDatabase } from '../db/client.js'
import {
  accounts,
  approvalRequests,
  bankAccounts,
  customerInvoices,
  financialPeriods,
  journalEntries,
  journalLines,
  payments,
  reconciliations,
  supplierInvoices,
  treasuryTransfers,
} from '../db/schema.js'
import { ApiHttpError, type AuthContext } from '../middleware/authContext.js'
import { recordAuditEvent } from './auditService.js'

export interface JournalLineInput {
  accountId: string
  description: string
  debitCents: number
  creditCents: number
}

export function validateJournalLinesOrThrow(lines: JournalLineInput[]): {
  totalDebitCents: number
  totalCreditCents: number
} {
  if (lines.length < 2) {
    throw new ApiHttpError(400, 'JOURNAL_MIN_LINES', 'Journal entry requires at least 2 lines.')
  }
  let totalDebitCents = 0
  let totalCreditCents = 0
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (!Number.isInteger(l.debitCents) || !Number.isInteger(l.creditCents)) {
      throw new ApiHttpError(400, 'NON_INTEGER_CENTS', `Line ${i + 1}: Monetary amounts must be integer cents.`)
    }
    if (l.debitCents < 0 || l.creditCents < 0) {
      throw new ApiHttpError(400, 'NEGATIVE_AMOUNT', `Line ${i + 1}: Amounts cannot be negative.`)
    }
    if (l.debitCents > 0 && l.creditCents > 0) {
      throw new ApiHttpError(400, 'BOTH_SIDES_NONZERO', `Line ${i + 1}: Cannot have both debit and credit.`)
    }
    if (l.debitCents === 0 && l.creditCents === 0) {
      throw new ApiHttpError(400, 'ZERO_LINE', `Line ${i + 1}: Either debit or credit must be positive.`)
    }
    totalDebitCents += l.debitCents
    totalCreditCents += l.creditCents
  }
  if (totalDebitCents <= 0 || totalDebitCents !== totalCreditCents) {
    throw new ApiHttpError(
      400,
      'JOURNAL_OUT_OF_BALANCE',
      `Journal entry is out of balance (Dr ${totalDebitCents} != Cr ${totalCreditCents}).`,
    )
  }
  return { totalDebitCents, totalCreditCents }
}

export async function createJournalEntryTx(
  db: OtzarDatabase,
  auth: AuthContext,
  input: {
    periodId: string
    date: string
    memo: string
    reference: string
    currency?: string
    source?: string
    submitForApproval?: boolean
    lines: JournalLineInput[]
  },
) {
  const { totalDebitCents, totalCreditCents } = validateJournalLinesOrThrow(input.lines)

  return db.transaction(async (tx) => {
    const [period] = await tx
      .select()
      .from(financialPeriods)
      .where(
        and(
          eq(financialPeriods.id, input.periodId),
          eq(financialPeriods.organizationId, auth.organizationId),
          eq(financialPeriods.entityId, auth.entityId),
        ),
      )
      .limit(1)

    if (!period) {
      throw new ApiHttpError(404, 'PERIOD_NOT_FOUND', 'Fiscal period not found in active entity.')
    }
    if (period.status !== 'Open') {
      throw new ApiHttpError(409, 'PERIOD_CLOSED', `Fiscal period "${period.name}" is ${period.status}.`)
    }

    const accountIds = Array.from(new Set(input.lines.map((l) => l.accountId)))
    const foundAccounts = await tx
      .select()
      .from(accounts)
      .where(
        and(
          inArray(accounts.id, accountIds),
          eq(accounts.organizationId, auth.organizationId),
          eq(accounts.entityId, auth.entityId),
        ),
      )

    if (foundAccounts.length !== accountIds.length) {
      throw new ApiHttpError(400, 'INVALID_ENTITY_ACCOUNT', 'One or more accounts do not belong to the active entity.')
    }

    const existingEntries = await tx
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(eq(journalEntries.entityId, auth.entityId))

    const entryNumber = `JE-${new Date().getUTCFullYear()}-${String(existingEntries.length + 1).padStart(4, '0')}`
    const status = input.submitForApproval ? 'PendingApproval' : 'Draft'

    const [created] = await tx
      .insert(journalEntries)
      .values({
        organizationId: auth.organizationId,
        entityId: auth.entityId,
        periodId: period.id,
        entryNumber,
        date: input.date,
        memo: input.memo,
        reference: input.reference || entryNumber,
        status,
        source: input.source ?? 'Manual',
        currency: input.currency ?? 'USD',
        totalDebitCents,
        totalCreditCents,
        createdByUserId: auth.userId,
      })
      .returning()

    await tx.insert(journalLines).values(
      input.lines.map((l) => ({
        organizationId: auth.organizationId,
        entityId: auth.entityId,
        journalEntryId: created.id,
        accountId: l.accountId,
        description: l.description,
        debitCents: l.debitCents,
        creditCents: l.creditCents,
      })),
    )

    if (input.submitForApproval) {
      await tx.insert(approvalRequests).values({
        organizationId: auth.organizationId,
        entityId: auth.entityId,
        targetEntityType: 'JournalEntry',
        targetEntityId: created.id,
        title: `Post ${created.entryNumber}`,
        description: created.memo,
        amountCents: totalDebitCents,
        currency: created.currency,
        requiredRoleKey: 'Controller',
        priority: 'Normal',
        status: 'Pending',
        requestedByUserId: auth.userId,
      })
    }

    await recordAuditEvent(tx as unknown as OtzarDatabase, {
      organizationId: auth.organizationId,
      entityId: auth.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'CREATE_JOURNAL',
      module: 'General Ledger',
      recordType: 'JournalEntry',
      recordId: created.id,
      correlationId: auth.correlationId,
      summary: `Created ${created.entryNumber} (${status}) for ${totalDebitCents} cents.`,
      afterState: { entryNumber: created.entryNumber, status, totalDebitCents },
    })

    return created
  })
}

export async function postJournalEntryTx(
  db: OtzarDatabase,
  auth: AuthContext,
  journalEntryId: string,
) {
  return db.transaction(async (tx) => {
    const [entry] = await tx
      .select()
      .from(journalEntries)
      .where(
        and(
          eq(journalEntries.id, journalEntryId),
          eq(journalEntries.organizationId, auth.organizationId),
          eq(journalEntries.entityId, auth.entityId),
        ),
      )
      .limit(1)

    if (!entry) {
      throw new ApiHttpError(404, 'JOURNAL_NOT_FOUND', 'Journal entry not found in active entity.')
    }
    if (entry.status === 'Posted' || entry.status === 'Reversed') {
      throw new ApiHttpError(409, 'ALREADY_POSTED', 'Posted journal entries cannot be re-posted or modified.')
    }
    if (entry.totalDebitCents !== entry.totalCreditCents || entry.totalDebitCents <= 0) {
      throw new ApiHttpError(400, 'JOURNAL_OUT_OF_BALANCE', 'Journal entry totals do not balance.')
    }

    const [period] = await tx
      .select()
      .from(financialPeriods)
      .where(eq(financialPeriods.id, entry.periodId))
      .limit(1)
    if (!period || period.status !== 'Open') {
      throw new ApiHttpError(409, 'PERIOD_CLOSED', 'Cannot post into a closed or locked fiscal period.')
    }

    const lines = await tx
      .select()
      .from(journalLines)
      .where(eq(journalLines.journalEntryId, entry.id))

    for (const line of lines) {
      const [acc] = await tx.select().from(accounts).where(eq(accounts.id, line.accountId)).limit(1)
      if (!acc) throw new ApiHttpError(400, 'ACCOUNT_MISSING', 'Account referenced by line not found.')
      const delta =
        acc.normalBalance === 'Debit'
          ? line.debitCents - line.creditCents
          : line.creditCents - line.debitCents
      await tx
        .update(accounts)
        .set({ balanceCents: acc.balanceCents + delta, updatedAt: new Date() })
        .where(eq(accounts.id, acc.id))
    }

    const [posted] = await tx
      .update(journalEntries)
      .set({
        status: 'Posted',
        approvedByUserId: entry.approvedByUserId ?? auth.userId,
        postedByUserId: auth.userId,
        postedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(journalEntries.id, entry.id))
      .returning()

    await recordAuditEvent(tx as unknown as OtzarDatabase, {
      organizationId: auth.organizationId,
      entityId: auth.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'POST_JOURNAL',
      module: 'General Ledger',
      recordType: 'JournalEntry',
      recordId: posted.id,
      correlationId: auth.correlationId,
      summary: `Posted ${posted.entryNumber} to General Ledger.`,
      beforeState: { status: entry.status },
      afterState: { status: 'Posted' },
    })

    return posted
  })
}

export async function reverseJournalEntryTx(
  db: OtzarDatabase,
  auth: AuthContext,
  journalEntryId: string,
  reason: string,
) {
  return db.transaction(async (tx) => {
    const [original] = await tx
      .select()
      .from(journalEntries)
      .where(
        and(
          eq(journalEntries.id, journalEntryId),
          eq(journalEntries.organizationId, auth.organizationId),
          eq(journalEntries.entityId, auth.entityId),
        ),
      )
      .limit(1)

    if (!original) {
      throw new ApiHttpError(404, 'JOURNAL_NOT_FOUND', 'Journal entry not found.')
    }
    if (original.status !== 'Posted') {
      throw new ApiHttpError(409, 'NOT_POSTED', 'Only posted journal entries can be reversed.')
    }

    const [openPeriod] = await tx
      .select()
      .from(financialPeriods)
      .where(
        and(
          eq(financialPeriods.organizationId, auth.organizationId),
          eq(financialPeriods.entityId, auth.entityId),
          eq(financialPeriods.status, 'Open'),
        ),
      )
      .limit(1)

    if (!openPeriod) {
      throw new ApiHttpError(409, 'NO_OPEN_PERIOD', 'No open fiscal period available for reversal.')
    }

    const origLines = await tx
      .select()
      .from(journalLines)
      .where(eq(journalLines.journalEntryId, original.id))

    const existingEntries = await tx
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(eq(journalEntries.entityId, auth.entityId))

    const revNumber = `JE-${new Date().getUTCFullYear()}-${String(existingEntries.length + 1).padStart(4, '0')}`

    const [reversal] = await tx
      .insert(journalEntries)
      .values({
        organizationId: auth.organizationId,
        entityId: auth.entityId,
        periodId: openPeriod.id,
        entryNumber: revNumber,
        date: new Date().toISOString().slice(0, 10),
        memo: `Reversal of ${original.entryNumber}: ${reason || 'Accounting adjustment'}`,
        reference: `REV-${original.entryNumber}`,
        status: 'Posted',
        source: 'Reversal',
        currency: original.currency,
        totalDebitCents: original.totalCreditCents,
        totalCreditCents: original.totalDebitCents,
        createdByUserId: auth.userId,
        approvedByUserId: auth.userId,
        postedByUserId: auth.userId,
        postedAt: new Date(),
        reversesEntryId: original.id,
      })
      .returning()

    await tx.insert(journalLines).values(
      origLines.map((l) => ({
        organizationId: auth.organizationId,
        entityId: auth.entityId,
        journalEntryId: reversal.id,
        accountId: l.accountId,
        description: `Reversal: ${l.description}`,
        debitCents: l.creditCents,
        creditCents: l.debitCents,
      })),
    )

    // Reverse account balance effects
    for (const l of origLines) {
      const [acc] = await tx.select().from(accounts).where(eq(accounts.id, l.accountId)).limit(1)
      if (!acc) continue
      const delta =
        acc.normalBalance === 'Debit'
          ? l.creditCents - l.debitCents
          : l.debitCents - l.creditCents
      await tx
        .update(accounts)
        .set({ balanceCents: acc.balanceCents + delta, updatedAt: new Date() })
        .where(eq(accounts.id, acc.id))
    }

    await tx
      .update(journalEntries)
      .set({ status: 'Reversed', reversedByEntryId: reversal.id, updatedAt: new Date() })
      .where(eq(journalEntries.id, original.id))

    await recordAuditEvent(tx as unknown as OtzarDatabase, {
      organizationId: auth.organizationId,
      entityId: auth.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'REVERSE_JOURNAL',
      module: 'General Ledger',
      recordType: 'JournalEntry',
      recordId: original.id,
      correlationId: auth.correlationId,
      summary: `Reversed ${original.entryNumber} via ${reversal.entryNumber}.`,
      beforeState: { status: 'Posted' },
      afterState: { status: 'Reversed', reversalEntryId: reversal.id },
    })

    return reversal
  })
}

export async function paySupplierInvoiceTx(
  db: OtzarDatabase,
  auth: AuthContext,
  input: {
    invoiceId: string
    bankAccountId: string
    amountCents: number
    method: string
    reference: string
    date: string
  },
) {
  if (auth.approvalLimitCents !== null && input.amountCents > auth.approvalLimitCents) {
    throw new ApiHttpError(
      403,
      'APPROVAL_LIMIT_EXCEEDED',
      `Payment ${input.amountCents} exceeds ${auth.roleKey} approval limit.`,
    )
  }

  return db.transaction(async (tx) => {
    const [inv] = await tx
      .select()
      .from(supplierInvoices)
      .where(
        and(
          eq(supplierInvoices.id, input.invoiceId),
          eq(supplierInvoices.organizationId, auth.organizationId),
          eq(supplierInvoices.entityId, auth.entityId),
        ),
      )
      .limit(1)

    if (!inv) throw new ApiHttpError(404, 'INVOICE_NOT_FOUND', 'Supplier invoice not found.')
    if (inv.status !== 'Approved' && inv.status !== 'Overdue' && inv.status !== 'PartiallyPaid') {
      throw new ApiHttpError(409, 'INVOICE_NOT_PAYABLE', `Invoice status ${inv.status} cannot be paid.`)
    }

    const remaining = inv.totalCents - inv.paidCents
    if (input.amountCents <= 0 || input.amountCents > remaining) {
      throw new ApiHttpError(400, 'INVALID_PAYMENT_AMOUNT', 'Payment amount exceeds remaining invoice balance.')
    }

    const [bank] = await tx
      .select()
      .from(bankAccounts)
      .where(
        and(
          eq(bankAccounts.id, input.bankAccountId),
          eq(bankAccounts.organizationId, auth.organizationId),
          eq(bankAccounts.entityId, auth.entityId),
        ),
      )
      .limit(1)

    if (!bank) throw new ApiHttpError(404, 'BANK_NOT_FOUND', 'Disbursement bank account not found.')
    if (bank.currency !== inv.currency) {
      throw new ApiHttpError(400, 'CURRENCY_MISMATCH', `Bank currency ${bank.currency} does not match invoice currency ${inv.currency}.`)
    }
    if (bank.bankBalanceCents < input.amountCents) {
      throw new ApiHttpError(409, 'INSUFFICIENT_FUNDS', 'Insufficient bank balance for disbursement.')
    }

    const [apAcc] = await tx
      .select()
      .from(accounts)
      .where(and(eq(accounts.entityId, auth.entityId), eq(accounts.code, '2000')))
      .limit(1)
    const [cashAcc] = await tx
      .select()
      .from(accounts)
      .where(eq(accounts.id, bank.glAccountId))
      .limit(1)

    const newPaid = inv.paidCents + input.amountCents
    const nextStatus = newPaid >= inv.totalCents ? 'Paid' : 'PartiallyPaid'

    await tx
      .update(supplierInvoices)
      .set({ paidCents: newPaid, status: nextStatus, updatedAt: new Date() })
      .where(eq(supplierInvoices.id, inv.id))

    await tx
      .update(bankAccounts)
      .set({
        bankBalanceCents: bank.bankBalanceCents - input.amountCents,
        ledgerBalanceCents: bank.ledgerBalanceCents - input.amountCents,
        updatedAt: new Date(),
      })
      .where(eq(bankAccounts.id, bank.id))

    if (apAcc && cashAcc) {
      await tx
        .update(accounts)
        .set({ balanceCents: apAcc.balanceCents - input.amountCents, updatedAt: new Date() })
        .where(eq(accounts.id, apAcc.id))
      await tx
        .update(accounts)
        .set({ balanceCents: cashAcc.balanceCents - input.amountCents, updatedAt: new Date() })
        .where(eq(accounts.id, cashAcc.id))
    }

    const existingPayments = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.entityId, auth.entityId))

    const paymentNumber = `PAY-${new Date().getUTCFullYear()}-${400 + existingPayments.length + 1}`

    const [payment] = await tx
      .insert(payments)
      .values({
        organizationId: auth.organizationId,
        entityId: auth.entityId,
        bankAccountId: bank.id,
        paymentNumber,
        direction: 'Outbound',
        counterpartyType: 'Supplier',
        counterpartyId: inv.supplierId,
        counterpartyName: inv.invoiceNumber,
        amountCents: input.amountCents,
        currency: inv.currency,
        date: input.date,
        method: input.method,
        status: 'SimulatedExecuted',
        reference: input.reference || `${input.method}-${inv.invoiceNumber}-${Date.now()}`,
        allocations: [{ invoiceId: inv.id, invoiceNumber: inv.invoiceNumber, amountCents: input.amountCents }],
        isSimulated: true,
      })
      .returning()

    await recordAuditEvent(tx as unknown as OtzarDatabase, {
      organizationId: auth.organizationId,
      entityId: auth.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'EXECUTE_AP_PAYMENT',
      module: 'Accounts Payable',
      recordType: 'Payment',
      recordId: payment.id,
      correlationId: auth.correlationId,
      summary: `Simulated ${input.method} payment ${payment.paymentNumber} (${input.amountCents} cents) for ${inv.invoiceNumber}.`,
      isSimulated: true,
    })

    return payment
  })
}

export async function recordCustomerReceiptTx(
  db: OtzarDatabase,
  auth: AuthContext,
  input: {
    customerId: string
    bankAccountId: string
    totalAmountCents: number
    method: string
    reference: string
    date: string
    allocations: Array<{ invoiceId: string; amountCents: number }>
  },
) {
  return db.transaction(async (tx) => {
    const [bank] = await tx
      .select()
      .from(bankAccounts)
      .where(
        and(
          eq(bankAccounts.id, input.bankAccountId),
          eq(bankAccounts.organizationId, auth.organizationId),
          eq(bankAccounts.entityId, auth.entityId),
        ),
      )
      .limit(1)
    if (!bank) throw new ApiHttpError(404, 'BANK_NOT_FOUND', 'Deposit bank account not found.')

    const allocSum = input.allocations.reduce((s, a) => s + a.amountCents, 0)
    if (input.totalAmountCents <= 0 || allocSum > input.totalAmountCents) {
      throw new ApiHttpError(400, 'INVALID_ALLOCATION', 'Allocations cannot exceed total receipt amount.')
    }

    for (const alloc of input.allocations) {
      const [inv] = await tx
        .select()
        .from(customerInvoices)
        .where(
          and(
            eq(customerInvoices.id, alloc.invoiceId),
            eq(customerInvoices.organizationId, auth.organizationId),
            eq(customerInvoices.entityId, auth.entityId),
          ),
        )
        .limit(1)
      if (!inv) throw new ApiHttpError(404, 'INVOICE_NOT_FOUND', 'Customer invoice not found.')
      const remaining = inv.totalCents - inv.receivedCents
      if (alloc.amountCents > remaining) {
        throw new ApiHttpError(400, 'OVER_ALLOCATION', `Allocation exceeds remaining balance on ${inv.invoiceNumber}.`)
      }
      const newReceived = inv.receivedCents + alloc.amountCents
      await tx
        .update(customerInvoices)
        .set({
          receivedCents: newReceived,
          status: newReceived >= inv.totalCents ? 'Paid' : 'PartiallyPaid',
          updatedAt: new Date(),
        })
        .where(eq(customerInvoices.id, inv.id))
    }

    await tx
      .update(bankAccounts)
      .set({
        bankBalanceCents: bank.bankBalanceCents + input.totalAmountCents,
        ledgerBalanceCents: bank.ledgerBalanceCents + input.totalAmountCents,
        updatedAt: new Date(),
      })
      .where(eq(bankAccounts.id, bank.id))

    const existingPayments = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.entityId, auth.entityId))

    const paymentNumber = `RCP-${new Date().getUTCFullYear()}-${400 + existingPayments.length + 1}`

    const [payment] = await tx
      .insert(payments)
      .values({
        organizationId: auth.organizationId,
        entityId: auth.entityId,
        bankAccountId: bank.id,
        paymentNumber,
        direction: 'Inbound',
        counterpartyType: 'Customer',
        counterpartyId: input.customerId,
        counterpartyName: input.customerId,
        amountCents: input.totalAmountCents,
        unallocatedCents: input.totalAmountCents - allocSum,
        currency: bank.currency,
        date: input.date,
        method: input.method,
        status: 'Settled',
        reference: input.reference || `${input.method}-RCP-${Date.now()}`,
        allocations: input.allocations,
        isSimulated: true,
      })
      .returning()

    await recordAuditEvent(tx as unknown as OtzarDatabase, {
      organizationId: auth.organizationId,
      entityId: auth.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'RECORD_AR_RECEIPT',
      module: 'Accounts Receivable',
      recordType: 'Payment',
      recordId: payment.id,
      correlationId: auth.correlationId,
      summary: `Recorded customer receipt ${payment.paymentNumber} (${input.totalAmountCents} cents).`,
      isSimulated: true,
    })

    return payment
  })
}

export async function completeReconciliationTx(
  db: OtzarDatabase,
  auth: AuthContext,
  input: {
    bankAccountId: string
    periodId: string
    statementDate: string
    statementEndingBalanceCents: number
    adjustmentCents?: number
    adjustmentReason?: string
    notes?: string
  },
) {
  return db.transaction(async (tx) => {
    const [bank] = await tx
      .select()
      .from(bankAccounts)
      .where(
        and(
          eq(bankAccounts.id, input.bankAccountId),
          eq(bankAccounts.organizationId, auth.organizationId),
          eq(bankAccounts.entityId, auth.entityId),
        ),
      )
      .limit(1)
    if (!bank) throw new ApiHttpError(404, 'BANK_NOT_FOUND', 'Bank account not found.')

    const diff = input.statementEndingBalanceCents - bank.ledgerBalanceCents
    const adj = input.adjustmentCents ?? 0
    if (diff - adj !== 0) {
      throw new ApiHttpError(
        400,
        'RECONCILIATION_VARIANCE',
        `Net variance must be 0 (remaining ${diff - adj} cents).`,
      )
    }

    const [rec] = await tx
      .insert(reconciliations)
      .values({
        organizationId: auth.organizationId,
        entityId: auth.entityId,
        bankAccountId: bank.id,
        periodId: input.periodId,
        statementDate: input.statementDate,
        statementEndingBalanceCents: input.statementEndingBalanceCents,
        ledgerEndingBalanceCents: bank.ledgerBalanceCents,
        differenceCents: diff,
        adjustmentCents: adj,
        adjustmentReason: input.adjustmentReason,
        status: 'Completed',
        completedByUserId: auth.userId,
        notes: input.notes,
      })
      .returning()

    await recordAuditEvent(tx as unknown as OtzarDatabase, {
      organizationId: auth.organizationId,
      entityId: auth.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'COMPLETE_RECONCILIATION',
      module: 'Banking',
      recordType: 'Reconciliation',
      recordId: rec.id,
      correlationId: auth.correlationId,
      summary: `Completed reconciliation for ${bank.name} (Variance: ${diff}, Adj: ${adj}).`,
    })

    return rec
  })
}

export async function executeTreasuryTransferTx(
  db: OtzarDatabase,
  auth: AuthContext,
  transferId: string,
) {
  return db.transaction(async (tx) => {
    const [trf] = await tx
      .select()
      .from(treasuryTransfers)
      .where(
        and(
          eq(treasuryTransfers.id, transferId),
          eq(treasuryTransfers.organizationId, auth.organizationId),
          eq(treasuryTransfers.entityId, auth.entityId),
        ),
      )
      .limit(1)

    if (!trf) throw new ApiHttpError(404, 'TRANSFER_NOT_FOUND', 'Treasury transfer not found.')
    if (trf.status === 'Executed') {
      throw new ApiHttpError(409, 'DUPLICATE_EXECUTION', 'Treasury transfer has already been executed.')
    }
    if (trf.status !== 'Approved') {
      throw new ApiHttpError(409, 'TRANSFER_NOT_APPROVED', 'Treasury transfer must be approved before execution.')
    }

    const [fromBank] = await tx.select().from(bankAccounts).where(eq(bankAccounts.id, trf.fromBankAccountId)).limit(1)
    const [toBank] = await tx.select().from(bankAccounts).where(eq(bankAccounts.id, trf.toBankAccountId)).limit(1)
    if (!fromBank || !toBank) throw new ApiHttpError(404, 'BANK_NOT_FOUND', 'Source or target bank account missing.')

    const totalOut = trf.amountCents + trf.feeCents
    if (fromBank.bankBalanceCents < totalOut) {
      throw new ApiHttpError(409, 'INSUFFICIENT_FUNDS', 'Insufficient funds in source bank account.')
    }

    await tx
      .update(bankAccounts)
      .set({
        bankBalanceCents: fromBank.bankBalanceCents - totalOut,
        ledgerBalanceCents: fromBank.ledgerBalanceCents - totalOut,
        updatedAt: new Date(),
      })
      .where(eq(bankAccounts.id, fromBank.id))

    await tx
      .update(bankAccounts)
      .set({
        bankBalanceCents: toBank.bankBalanceCents + trf.amountCents,
        ledgerBalanceCents: toBank.ledgerBalanceCents + trf.amountCents,
        updatedAt: new Date(),
      })
      .where(eq(bankAccounts.id, toBank.id))

    const [updated] = await tx
      .update(treasuryTransfers)
      .set({ status: 'Executed', updatedAt: new Date() })
      .where(eq(treasuryTransfers.id, trf.id))
      .returning()

    await recordAuditEvent(tx as unknown as OtzarDatabase, {
      organizationId: auth.organizationId,
      entityId: auth.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'EXECUTE_TREASURY_TRANSFER',
      module: 'KESAFOR Treasury',
      recordType: 'TreasuryTransfer',
      recordId: updated.id,
      correlationId: auth.correlationId,
      summary: `Simulated execution of treasury transfer ${updated.reference} (${updated.amountCents} cents).`,
      isSimulated: true,
    })

    return updated
  })
}
