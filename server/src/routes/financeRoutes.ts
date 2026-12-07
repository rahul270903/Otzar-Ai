import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AppEnv } from '../config/env.js'
import type { OtzarDatabase } from '../db/client.js'
import {
  accounts,
  approvalHistory,
  approvalRequests,
  bankAccounts,
  bankTransactions,
  customerInvoices,
  customers,
  financialPeriods,
  journalEntries,
  journalLines,
  payments,
  reconciliations,
  supplierInvoices,
  suppliers,
} from '../db/schema.js'
import {
  ApiHttpError,
  assertPermission,
  buildAuthMiddleware,
  type AuthContext,
} from '../middleware/authContext.js'
import { recordAuditEvent } from '../services/auditService.js'
import {
  completeReconciliationTx,
  createJournalEntryTx,
  paySupplierInvoiceTx,
  postJournalEntryTx,
  recordCustomerReceiptTx,
  reverseJournalEntryTx,
} from '../services/financialService.js'

const PaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  entityId: z.string().uuid().optional(),
  status: z.string().optional(),
  search: z.string().optional(),
})

function resolveEntityScope(auth: AuthContext, requestedEntityId?: string): string[] {
  if (requestedEntityId) {
    if (auth.allowedEntityIds && !auth.allowedEntityIds.includes(requestedEntityId)) {
      throw new ApiHttpError(403, 'ENTITY_SCOPE_FORBIDDEN', 'You do not have access to this entity.')
    }
    return [requestedEntityId]
  }
  if (auth.allowedEntityIds && auth.allowedEntityIds.length > 0) {
    return auth.allowedEntityIds
  }
  return []
}

function resolveWriteEntityId(auth: AuthContext, requestedEntityId?: string): string {
  const target = requestedEntityId ?? auth.entityId ?? auth.allowedEntityIds?.[0]
  if (!target) {
    throw new ApiHttpError(400, 'ENTITY_REQUIRED', 'An entityId is required for write operations.')
  }
  if (auth.allowedEntityIds && !auth.allowedEntityIds.includes(target)) {
    throw new ApiHttpError(403, 'ENTITY_SCOPE_FORBIDDEN', 'You cannot write to an entity outside your scope.')
  }
  return target
}

const CreateAccountSchema = z.object({
  entityId: z.string().uuid().optional(),
  code: z.string().min(2),
  name: z.string().min(2),
  type: z.enum(['Asset', 'Liability', 'Equity', 'Revenue', 'Expense']),
  category: z.string().min(2),
  normalBalance: z.enum(['Debit', 'Credit']),
  currency: z.enum(['USD', 'EUR', 'GBP', 'SGD', 'AED']).default('USD'),
  balanceCents: z.number().int().default(0),
})

const UpdateAccountSchema = z.object({
  name: z.string().min(2).optional(),
  category: z.string().min(2).optional(),
  active: z.boolean().optional(),
})

const CreateJournalSchema = z.object({
  entityId: z.string().uuid().optional(),
  periodId: z.string().uuid(),
  date: z.string().min(8),
  memo: z.string().min(2),
  reference: z.string().min(2),
  currency: z.enum(['USD', 'EUR', 'GBP', 'SGD', 'AED']).optional(),
  source: z.string().optional(),
  submitForApproval: z.boolean().optional(),
  lines: z
    .array(
      z.object({
        accountId: z.string().uuid(),
        description: z.string().min(1),
        debitCents: z.number().int().min(0),
        creditCents: z.number().int().min(0),
      }),
    )
    .min(2),
})

const CreateSupplierSchema = z.object({
  entityId: z.string().uuid().optional(),
  code: z.string().min(2),
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().default(''),
  address: z.string().optional(),
  taxId: z.string().min(2),
  currency: z.enum(['USD', 'EUR', 'GBP', 'SGD', 'AED']).default('USD'),
  paymentTermsDays: z.number().int().min(0).default(30),
  defaultExpenseAccountId: z.string().uuid().optional(),
  bankAccountHint: z.string().default('ACH Simulated'),
})

const CreateSupplierInvoiceSchema = z.object({
  entityId: z.string().uuid().optional(),
  supplierId: z.string().uuid(),
  expenseAccountId: z.string().uuid(),
  invoiceNumber: z.string().min(2),
  issueDate: z.string().min(8),
  dueDate: z.string().min(8),
  currency: z.enum(['USD', 'EUR', 'GBP', 'SGD', 'AED']).default('USD'),
  subtotalCents: z.number().int().positive(),
  taxCents: z.number().int().min(0).default(0),
  description: z.string().min(2),
  submitForApproval: z.boolean().default(true),
})

const PaySupplierInvoiceSchema = z.object({
  bankAccountId: z.string().uuid(),
  amountCents: z.number().int().positive(),
  method: z.enum(['ACH', 'Wire', 'SEPA', 'Internal']).default('ACH'),
  reference: z.string().min(2),
  date: z.string().min(8),
})

const CreateCustomerSchema = z.object({
  entityId: z.string().uuid().optional(),
  code: z.string().min(2),
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().default(''),
  billingAddress: z.string().optional(),
  taxId: z.string().min(2),
  currency: z.enum(['USD', 'EUR', 'GBP', 'SGD', 'AED']).default('USD'),
  paymentTermsDays: z.number().int().min(0).default(30),
  creditLimitCents: z.number().int().min(0).default(10000000),
})

const CreateCustomerInvoiceSchema = z.object({
  entityId: z.string().uuid().optional(),
  customerId: z.string().uuid(),
  revenueAccountId: z.string().uuid(),
  invoiceNumber: z.string().min(2),
  issueDate: z.string().min(8),
  dueDate: z.string().min(8),
  currency: z.enum(['USD', 'EUR', 'GBP', 'SGD', 'AED']).default('USD'),
  subtotalCents: z.number().int().positive(),
  taxCents: z.number().int().min(0).default(0),
  description: z.string().min(2),
  issueImmediately: z.boolean().default(true),
})

const RecordCustomerReceiptSchema = z.object({
  customerId: z.string().uuid(),
  bankAccountId: z.string().uuid(),
  totalAmountCents: z.number().int().positive(),
  method: z.enum(['ACH', 'Wire', 'SEPA', 'Check']).default('Wire'),
  reference: z.string().min(2),
  date: z.string().min(8),
  allocations: z
    .array(
      z.object({
        invoiceId: z.string().uuid(),
        amountCents: z.number().int().positive(),
      }),
    )
    .min(1),
})

const CompleteReconciliationSchema = z.object({
  bankAccountId: z.string().uuid(),
  periodId: z.string().uuid(),
  statementDate: z.string().min(8),
  statementEndingBalanceCents: z.number().int(),
  adjustmentCents: z.number().int().default(0),
  adjustmentReason: z.string().optional(),
  notes: z.string().optional(),
})

export function registerFinanceRoutes(app: FastifyInstance, db: OtzarDatabase, env: AppEnv): void {
  const authGuard = async (req: Parameters<typeof buildAuthMiddleware>[0], reply: Parameters<typeof buildAuthMiddleware>[1]) =>
    buildAuthMiddleware(req, reply, db, env)

  // --- GENERAL LEDGER ---
  app.get('/api/v1/gl/accounts', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'gl', 'view')
    const query = PaginationSchema.parse(req.query)
    const entityScope = resolveEntityScope(auth, query.entityId)

    const conditions = [eq(accounts.organizationId, auth.organizationId)]
    if (entityScope.length > 0) conditions.push(inArray(accounts.entityId, entityScope))
    if (query.search) {
      const pattern = `%${query.search.toLowerCase()}%`
      conditions.push(sql`(lower(${accounts.code}) like ${pattern} or lower(${accounts.name}) like ${pattern})`)
    }

    const rows = await db
      .select()
      .from(accounts)
      .where(and(...conditions))
      .orderBy(accounts.code)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize)

    return { items: rows, page: query.page, pageSize: query.pageSize }
  })

  app.post('/api/v1/gl/accounts', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'gl', 'create')
    const body = CreateAccountSchema.parse(req.body)
    const entityId = resolveWriteEntityId(auth, body.entityId)

    const [created] = await db
      .insert(accounts)
      .values({
        organizationId: auth.organizationId,
        entityId,
        code: body.code,
        name: body.name,
        type: body.type,
        category: body.category,
        normalBalance: body.normalBalance,
        currency: body.currency,
        balanceCents: body.balanceCents,
        active: true,
      })
      .returning()

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'ACCOUNT_CREATED',
      module: 'gl',
      recordType: 'Account',
      recordId: created.id,
      correlationId: auth.correlationId,
      summary: `Created GL account ${created.code} (${created.name}).`,
      afterState: created,
    })

    return reply.status(201).send(created)
  })

  app.patch('/api/v1/gl/accounts/:id', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'gl', 'edit')
    const { id } = req.params as { id: string }
    const body = UpdateAccountSchema.parse(req.body)

    const [existing] = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, id), eq(accounts.organizationId, auth.organizationId)))
      .limit(1)
    if (!existing) throw new ApiHttpError(404, 'ACCOUNT_NOT_FOUND', 'GL account not found.')
    if (auth.allowedEntityIds && !auth.allowedEntityIds.includes(existing.entityId)) {
      throw new ApiHttpError(403, 'ENTITY_SCOPE_FORBIDDEN', 'Account is outside your entity scope.')
    }

    const [updated] = await db
      .update(accounts)
      .set({
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.category !== undefined ? { category: body.category } : {}),
        ...(body.active !== undefined ? { active: body.active } : {}),
        updatedAt: new Date(),
      })
      .where(eq(accounts.id, id))
      .returning()

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId: existing.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'ACCOUNT_UPDATED',
      module: 'gl',
      recordType: 'Account',
      recordId: id,
      correlationId: auth.correlationId,
      summary: `Updated GL account ${updated.code}.`,
      beforeState: existing,
      afterState: updated,
    })

    return updated
  })

  app.get('/api/v1/gl/periods', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'gl', 'view')
    const query = PaginationSchema.parse(req.query)
    const entityScope = resolveEntityScope(auth, query.entityId)

    const conditions = [eq(financialPeriods.organizationId, auth.organizationId)]
    if (entityScope.length > 0) conditions.push(inArray(financialPeriods.entityId, entityScope))

    const rows = await db.select().from(financialPeriods).where(and(...conditions)).orderBy(financialPeriods.startDate)
    return { items: rows }
  })

  app.patch('/api/v1/gl/periods/:id/status', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'close', 'edit')
    const { id } = req.params as { id: string }
    const { status } = z.object({ status: z.enum(['Open', 'SoftClosed', 'Locked']) }).parse(req.body)

    const [existing] = await db
      .select()
      .from(financialPeriods)
      .where(and(eq(financialPeriods.id, id), eq(financialPeriods.organizationId, auth.organizationId)))
      .limit(1)
    if (!existing) throw new ApiHttpError(404, 'PERIOD_NOT_FOUND', 'Financial period not found.')

    const [updated] = await db
      .update(financialPeriods)
      .set({
        status,
        closedByUserId: status === 'Open' ? null : auth.userId,
        closedAt: status === 'Open' ? null : new Date(),
        updatedAt: new Date(),
      })
      .where(eq(financialPeriods.id, id))
      .returning()

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId: existing.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'PERIOD_STATUS_CHANGED',
      module: 'close',
      recordType: 'FinancialPeriod',
      recordId: id,
      correlationId: auth.correlationId,
      summary: `Period ${existing.name} transitioned ${existing.status} -> ${status}.`,
      beforeState: existing,
      afterState: updated,
    })

    return updated
  })

  app.get('/api/v1/gl/journals', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'gl', 'view')
    const query = PaginationSchema.parse(req.query)
    const entityScope = resolveEntityScope(auth, query.entityId)

    const conditions = [eq(journalEntries.organizationId, auth.organizationId)]
    if (entityScope.length > 0) conditions.push(inArray(journalEntries.entityId, entityScope))
    if (query.status) conditions.push(eq(journalEntries.status, query.status))

    const entries = await db
      .select()
      .from(journalEntries)
      .where(and(...conditions))
      .orderBy(desc(journalEntries.date), desc(journalEntries.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize)

    const entryIds = entries.map((e) => e.id)
    const lines =
      entryIds.length > 0
        ? await db.select().from(journalLines).where(inArray(journalLines.journalEntryId, entryIds))
        : []

    return {
      items: entries.map((e) => ({
        ...e,
        lines: lines.filter((l) => l.journalEntryId === e.id),
      })),
      page: query.page,
      pageSize: query.pageSize,
    }
  })

  app.post('/api/v1/gl/journals', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'gl', 'create')
    const body = CreateJournalSchema.parse(req.body)
    const entityId = resolveWriteEntityId(auth, body.entityId)

    const created = await createJournalEntryTx(db, { ...auth, entityId }, body)
    return reply.status(201).send(created)
  })

  app.post('/api/v1/gl/journals/:id/post', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'gl', 'post')
    const { id } = req.params as { id: string }
    return postJournalEntryTx(db, auth, id)
  })

  app.post('/api/v1/gl/journals/:id/reverse', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'gl', 'post')
    const { id } = req.params as { id: string }
    const { reason } = z.object({ reason: z.string().min(3) }).parse(req.body)
    return reverseJournalEntryTx(db, auth, id, reason)
  })

  app.get('/api/v1/gl/trial-balance', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'gl', 'view')
    const query = PaginationSchema.parse(req.query)
    const entityScope = resolveEntityScope(auth, query.entityId)

    const conditions = [eq(accounts.organizationId, auth.organizationId)]
    if (entityScope.length > 0) conditions.push(inArray(accounts.entityId, entityScope))
    const rows = await db.select().from(accounts).where(and(...conditions)).orderBy(accounts.code)

    let totalDebitCents = 0
    let totalCreditCents = 0
    const lines = rows.map((acc) => {
      const debitCents = acc.normalBalance === 'Debit' ? Math.max(0, acc.balanceCents) : Math.max(0, -acc.balanceCents)
      const creditCents = acc.normalBalance === 'Credit' ? Math.max(0, acc.balanceCents) : Math.max(0, -acc.balanceCents)
      totalDebitCents += debitCents
      totalCreditCents += creditCents
      return {
        accountId: acc.id,
        entityId: acc.entityId,
        code: acc.code,
        name: acc.name,
        type: acc.type,
        currency: acc.currency,
        debitCents,
        creditCents,
      }
    })

    return {
      lines,
      totalDebitCents,
      totalCreditCents,
      balanced: totalDebitCents === totalCreditCents,
    }
  })

  // --- ACCOUNTS PAYABLE ---
  app.get('/api/v1/ap/suppliers', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ap', 'view')
    const query = PaginationSchema.parse(req.query)
    const entityScope = resolveEntityScope(auth, query.entityId)
    const conditions = [eq(suppliers.organizationId, auth.organizationId)]
    if (entityScope.length > 0) conditions.push(inArray(suppliers.entityId, entityScope))
    const items = await db.select().from(suppliers).where(and(...conditions)).orderBy(suppliers.name)
    return { items }
  })

  app.post('/api/v1/ap/suppliers', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'ap', 'create')
    const body = CreateSupplierSchema.parse(req.body)
    const entityId = resolveWriteEntityId(auth, body.entityId)
    const [created] = await db
      .insert(suppliers)
      .values({ ...body, organizationId: auth.organizationId, entityId })
      .returning()
    return reply.status(201).send(created)
  })

  app.get('/api/v1/ap/invoices', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ap', 'view')
    const query = PaginationSchema.parse(req.query)
    const entityScope = resolveEntityScope(auth, query.entityId)
    const conditions = [eq(supplierInvoices.organizationId, auth.organizationId)]
    if (entityScope.length > 0) conditions.push(inArray(supplierInvoices.entityId, entityScope))
    if (query.status) conditions.push(eq(supplierInvoices.status, query.status))

    const items = await db
      .select()
      .from(supplierInvoices)
      .where(and(...conditions))
      .orderBy(desc(supplierInvoices.issueDate))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize)
    return { items, page: query.page, pageSize: query.pageSize }
  })

  app.post('/api/v1/ap/invoices', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'ap', 'create')
    const body = CreateSupplierInvoiceSchema.parse(req.body)
    const entityId = resolveWriteEntityId(auth, body.entityId)
    const totalCents = body.subtotalCents + body.taxCents

    // Duplicate invoice check per supplier & invoice number
    const [duplicate] = await db
      .select()
      .from(supplierInvoices)
      .where(
        and(
          eq(supplierInvoices.entityId, entityId),
          eq(supplierInvoices.supplierId, body.supplierId),
          eq(supplierInvoices.invoiceNumber, body.invoiceNumber),
        ),
      )
      .limit(1)
    if (duplicate) {
      throw new ApiHttpError(409, 'DUPLICATE_SUPPLIER_INVOICE', `Invoice ${body.invoiceNumber} already exists for this supplier.`)
    }

    const status = body.submitForApproval ? 'PendingApproval' : 'Draft'
    const [created] = await db
      .insert(supplierInvoices)
      .values({
        organizationId: auth.organizationId,
        entityId,
        supplierId: body.supplierId,
        expenseAccountId: body.expenseAccountId,
        invoiceNumber: body.invoiceNumber,
        issueDate: body.issueDate,
        dueDate: body.dueDate,
        currency: body.currency,
        subtotalCents: body.subtotalCents,
        taxCents: body.taxCents,
        totalCents,
        paidCents: 0,
        status,
        description: body.description,
      })
      .returning()

    if (body.submitForApproval) {
      const [reqRow] = await db
        .insert(approvalRequests)
        .values({
          organizationId: auth.organizationId,
          entityId,
          targetEntityType: 'SupplierInvoice',
          targetEntityId: created.id,
          title: `Approve Vendor Bill ${created.invoiceNumber}`,
          description: body.description,
          amountCents: totalCents,
          currency: created.currency,
          requiredRoleKey: totalCents > 2500000 ? 'cfo' : 'controller',
          priority: totalCents > 5000000 ? 'High' : 'Normal',
          status: 'Pending',
          requestedByUserId: auth.userId,
        })
        .returning()

      await db.insert(approvalHistory).values({
        organizationId: auth.organizationId,
        approvalRequestId: reqRow.id,
        actorUserId: auth.userId,
        decision: 'Submitted',
        comments: 'Submitted AP invoice for control approval.',
      })
    }

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'AP_INVOICE_CREATED',
      module: 'ap',
      recordType: 'SupplierInvoice',
      recordId: created.id,
      correlationId: auth.correlationId,
      summary: `Created vendor invoice ${created.invoiceNumber} (${totalCents} cents).`,
      afterState: created,
    })

    return reply.status(201).send(created)
  })

  app.post('/api/v1/ap/invoices/:id/approve', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ap', 'approve')
    const { id } = req.params as { id: string }

    const [invoice] = await db
      .select()
      .from(supplierInvoices)
      .where(and(eq(supplierInvoices.id, id), eq(supplierInvoices.organizationId, auth.organizationId)))
      .limit(1)
    if (!invoice) throw new ApiHttpError(404, 'INVOICE_NOT_FOUND', 'Supplier invoice not found.')
    if (auth.approvalLimitCents !== null && invoice.totalCents > auth.approvalLimitCents) {
      throw new ApiHttpError(
        403,
        'APPROVAL_LIMIT_EXCEEDED',
        `Invoice amount (${invoice.totalCents} cents) exceeds your role limit (${auth.approvalLimitCents} cents).`,
      )
    }

    const [updated] = await db
      .update(supplierInvoices)
      .set({ status: 'Approved', updatedAt: new Date() })
      .where(eq(supplierInvoices.id, id))
      .returning()

    await db
      .update(approvalRequests)
      .set({ status: 'Approved', assignedApproverUserId: auth.userId, updatedAt: new Date() })
      .where(and(eq(approvalRequests.targetEntityId, id), eq(approvalRequests.targetEntityType, 'SupplierInvoice')))

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId: invoice.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'AP_INVOICE_APPROVED',
      module: 'ap',
      recordType: 'SupplierInvoice',
      recordId: id,
      correlationId: auth.correlationId,
      summary: `Approved vendor invoice ${invoice.invoiceNumber}.`,
      beforeState: invoice,
      afterState: updated,
    })

    return updated
  })

  app.post('/api/v1/ap/invoices/:id/pay', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ap', 'pay')
    const { id } = req.params as { id: string }
    const body = PaySupplierInvoiceSchema.parse(req.body)
    return paySupplierInvoiceTx(db, auth, { invoiceId: id, ...body })
  })

  // --- ACCOUNTS RECEIVABLE ---
  app.get('/api/v1/ar/customers', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ar', 'view')
    const query = PaginationSchema.parse(req.query)
    const entityScope = resolveEntityScope(auth, query.entityId)
    const conditions = [eq(customers.organizationId, auth.organizationId)]
    if (entityScope.length > 0) conditions.push(inArray(customers.entityId, entityScope))
    const items = await db.select().from(customers).where(and(...conditions)).orderBy(customers.name)
    return { items }
  })

  app.post('/api/v1/ar/customers', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'ar', 'create')
    const body = CreateCustomerSchema.parse(req.body)
    const entityId = resolveWriteEntityId(auth, body.entityId)
    const [created] = await db
      .insert(customers)
      .values({ ...body, organizationId: auth.organizationId, entityId })
      .returning()
    return reply.status(201).send(created)
  })

  app.get('/api/v1/ar/invoices', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ar', 'view')
    const query = PaginationSchema.parse(req.query)
    const entityScope = resolveEntityScope(auth, query.entityId)
    const conditions = [eq(customerInvoices.organizationId, auth.organizationId)]
    if (entityScope.length > 0) conditions.push(inArray(customerInvoices.entityId, entityScope))
    if (query.status) conditions.push(eq(customerInvoices.status, query.status))
    const items = await db
      .select()
      .from(customerInvoices)
      .where(and(...conditions))
      .orderBy(desc(customerInvoices.issueDate))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize)
    return { items, page: query.page, pageSize: query.pageSize }
  })

  app.post('/api/v1/ar/invoices', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'ar', 'create')
    const body = CreateCustomerInvoiceSchema.parse(req.body)
    const entityId = resolveWriteEntityId(auth, body.entityId)
    const totalCents = body.subtotalCents + body.taxCents

    const [created] = await db
      .insert(customerInvoices)
      .values({
        organizationId: auth.organizationId,
        entityId,
        customerId: body.customerId,
        revenueAccountId: body.revenueAccountId,
        invoiceNumber: body.invoiceNumber,
        issueDate: body.issueDate,
        dueDate: body.dueDate,
        currency: body.currency,
        subtotalCents: body.subtotalCents,
        taxCents: body.taxCents,
        totalCents,
        receivedCents: 0,
        status: body.issueImmediately ? 'Issued' : 'Draft',
        description: body.description,
      })
      .returning()

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'AR_INVOICE_CREATED',
      module: 'ar',
      recordType: 'CustomerInvoice',
      recordId: created.id,
      correlationId: auth.correlationId,
      summary: `Created customer invoice ${created.invoiceNumber} (${totalCents} cents).`,
      afterState: created,
    })

    return reply.status(201).send(created)
  })

  app.post('/api/v1/ar/receipts', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'ar', 'pay')
    const body = RecordCustomerReceiptSchema.parse(req.body)
    const result = await recordCustomerReceiptTx(db, auth, body)
    return reply.status(201).send(result)
  })

  // --- BANKING & RECONCILIATION ---
  app.get('/api/v1/banking/accounts', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'banking', 'view')
    const query = PaginationSchema.parse(req.query)
    const entityScope = resolveEntityScope(auth, query.entityId)
    const conditions = [eq(bankAccounts.organizationId, auth.organizationId)]
    if (entityScope.length > 0) conditions.push(inArray(bankAccounts.entityId, entityScope))
    const items = await db.select().from(bankAccounts).where(and(...conditions)).orderBy(bankAccounts.name)
    return { items }
  })

  app.get('/api/v1/banking/transactions', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'banking', 'view')
    const query = PaginationSchema.parse(req.query)
    const entityScope = resolveEntityScope(auth, query.entityId)
    const conditions = [eq(bankTransactions.organizationId, auth.organizationId)]
    if (entityScope.length > 0) conditions.push(inArray(bankTransactions.entityId, entityScope))
    if (query.status) conditions.push(eq(bankTransactions.status, query.status))

    const items = await db
      .select()
      .from(bankTransactions)
      .where(and(...conditions))
      .orderBy(desc(bankTransactions.date))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize)
    return { items, page: query.page, pageSize: query.pageSize }
  })

  app.post('/api/v1/banking/transactions/:id/match', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'banking', 'reconcile')
    const { id } = req.params as { id: string }
    const body = z
      .object({
        matchedEntityType: z.enum(['Payment', 'CustomerInvoice', 'SupplierInvoice', 'JournalEntry']),
        matchedEntityId: z.string().min(1),
      })
      .parse(req.body)

    const [tx] = await db
      .select()
      .from(bankTransactions)
      .where(and(eq(bankTransactions.id, id), eq(bankTransactions.organizationId, auth.organizationId)))
      .limit(1)
    if (!tx) throw new ApiHttpError(404, 'BANK_TX_NOT_FOUND', 'Bank transaction not found.')

    const [updated] = await db
      .update(bankTransactions)
      .set({
        status: 'Matched',
        matchedEntityType: body.matchedEntityType,
        matchedEntityId: body.matchedEntityId,
        updatedAt: new Date(),
      })
      .where(eq(bankTransactions.id, id))
      .returning()

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId: tx.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'BANK_TX_MATCHED',
      module: 'banking',
      recordType: 'BankTransaction',
      recordId: id,
      correlationId: auth.correlationId,
      summary: `Matched bank transaction ${tx.reference} to ${body.matchedEntityType}:${body.matchedEntityId}.`,
      beforeState: tx,
      afterState: updated,
    })

    return updated
  })

  app.get('/api/v1/banking/payments', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'banking', 'view')
    const query = PaginationSchema.parse(req.query)
    const entityScope = resolveEntityScope(auth, query.entityId)
    const conditions = [eq(payments.organizationId, auth.organizationId)]
    if (entityScope.length > 0) conditions.push(inArray(payments.entityId, entityScope))
    const items = await db.select().from(payments).where(and(...conditions)).orderBy(desc(payments.date))
    return { items }
  })

  app.get('/api/v1/banking/reconciliations', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'banking', 'view')
    const query = PaginationSchema.parse(req.query)
    const entityScope = resolveEntityScope(auth, query.entityId)
    const conditions = [eq(reconciliations.organizationId, auth.organizationId)]
    if (entityScope.length > 0) conditions.push(inArray(reconciliations.entityId, entityScope))
    const items = await db.select().from(reconciliations).where(and(...conditions)).orderBy(desc(reconciliations.statementDate))
    return { items }
  })

  app.post('/api/v1/banking/reconciliations', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'banking', 'reconcile')
    const body = CompleteReconciliationSchema.parse(req.body)
    const created = await completeReconciliationTx(db, auth, body)
    return reply.status(201).send(created)
  })
}
