import { and, desc, eq, inArray } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AppEnv } from '../config/env.js'
import type { OtzarDatabase } from '../db/client.js'
import {
  accounts,
  aiRecommendations,
  approvalHistory,
  approvalRequests,
  auditEvents,
  automationRules,
  bankAccounts,
  bankTransactions,
  closeTasks,
  customerInvoices,
  customers,
  financialPeriods,
  journalEntries,
  legalEntities,
  supplierInvoices,
  suppliers,
  treasuryForecasts,
  treasuryScenarios,
  treasuryTransfers,
} from '../db/schema.js'
import {
  ApiHttpError,
  assertPermission,
  buildAuthMiddleware,
  type AuthContext,
} from '../middleware/authContext.js'
import { recordAuditEvent, verifyAuditHashChain } from '../services/auditService.js'
import { executeTreasuryTransferTx } from '../services/financialService.js'

const ScopeQuerySchema = z.object({
  entityId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
})

function resolveScope(auth: AuthContext, entityId?: string): string[] {
  if (entityId) {
    if (auth.allowedEntityIds && !auth.allowedEntityIds.includes(entityId)) {
      throw new ApiHttpError(403, 'ENTITY_SCOPE_FORBIDDEN', 'You do not have access to this legal entity.')
    }
    return [entityId]
  }
  return auth.allowedEntityIds ?? []
}

function resolveWriteEntity(auth: AuthContext, entityId?: string): string {
  const target = entityId ?? auth.entityId ?? auth.allowedEntityIds?.[0]
  if (!target) throw new ApiHttpError(400, 'ENTITY_REQUIRED', 'An entityId is required.')
  if (auth.allowedEntityIds && !auth.allowedEntityIds.includes(target)) {
    throw new ApiHttpError(403, 'ENTITY_SCOPE_FORBIDDEN', 'Target entity outside allowed scope.')
  }
  return target
}

const CreateScenarioSchema = z.object({
  entityId: z.string().uuid().optional(),
  name: z.string().min(2),
  description: z.string().min(2),
  inflowMultiplierPct: z.number().int().min(10).max(300).default(100),
  outflowMultiplierPct: z.number().int().min(10).max(300).default(100),
  collectionDelayDays: z.number().int().min(0).max(180).default(0),
  extraOpexCents: z.number().int().default(0),
  capexCents: z.number().int().default(0),
  extraFundingCents: z.number().int().default(0),
})

const GenerateForecastSchema = z.object({
  entityId: z.string().uuid().optional(),
  horizonDays: z.enum(['30', '60', '90']).transform(Number).or(z.number().int().min(7).max(365)).default(90),
  scenarioName: z.string().default('Base Case'),
  inflowMultiplierPct: z.number().int().default(100),
  outflowMultiplierPct: z.number().int().default(100),
})

const ProposeTransferSchema = z.object({
  entityId: z.string().uuid().optional(),
  fromBankAccountId: z.string().uuid(),
  toBankAccountId: z.string().uuid(),
  amountCents: z.number().int().positive(),
  feeCents: z.number().int().min(0).default(0),
  currency: z.enum(['USD', 'EUR', 'GBP', 'SGD', 'AED']).default('USD'),
  transferDate: z.string().min(8),
  reference: z.string().min(2),
  purpose: z.string().min(3),
})

const LocalStorageMigrationSchema = z.object({
  sourceVersion: z.string().default('otzar_ai_state_v1'),
  accounts: z
    .array(
      z.object({
        id: z.string().optional(),
        code: z.string().min(2),
        name: z.string().min(2),
        type: z.enum(['Asset', 'Liability', 'Equity', 'Revenue', 'Expense']),
        category: z.string().min(2),
        normalBalance: z.enum(['Debit', 'Credit']),
        currency: z.enum(['USD', 'EUR', 'GBP', 'SGD', 'AED']).default('USD'),
        balance: z.number().finite(),
      }),
    )
    .default([]),
  suppliers: z
    .array(
      z.object({
        code: z.string().min(2),
        name: z.string().min(2),
        email: z.string().email(),
        taxId: z.string().min(2),
        currency: z.enum(['USD', 'EUR', 'GBP', 'SGD', 'AED']).default('USD'),
      }),
    )
    .default([]),
  customers: z
    .array(
      z.object({
        code: z.string().min(2),
        name: z.string().min(2),
        email: z.string().email(),
        taxId: z.string().min(2),
        currency: z.enum(['USD', 'EUR', 'GBP', 'SGD', 'AED']).default('USD'),
      }),
    )
    .default([]),
  closeTasks: z
    .array(
      z.object({
        title: z.string().min(2),
        category: z.string().min(2),
        completed: z.boolean().default(false),
        linkedRoute: z.string().default('/close'),
      }),
    )
    .default([]),
})

export function registerTreasuryAiGovRoutes(app: FastifyInstance, db: OtzarDatabase, env: AppEnv): void {
  const authGuard = async (req: Parameters<typeof buildAuthMiddleware>[0], reply: Parameters<typeof buildAuthMiddleware>[1]) =>
    buildAuthMiddleware(req, reply, db, env)

  // --- KESAFOR Ai TREASURY ---
  app.get('/api/v1/kesafor/overview', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'kesafor', 'view')
    const query = ScopeQuerySchema.parse(req.query)
    const scope = resolveScope(auth, query.entityId)

    const bankConds = [eq(bankAccounts.organizationId, auth.organizationId)]
    const apConds = [eq(supplierInvoices.organizationId, auth.organizationId)]
    const arConds = [eq(customerInvoices.organizationId, auth.organizationId)]
    const transferConds = [eq(treasuryTransfers.organizationId, auth.organizationId)]
    if (scope.length > 0) {
      bankConds.push(inArray(bankAccounts.entityId, scope))
      apConds.push(inArray(supplierInvoices.entityId, scope))
      arConds.push(inArray(customerInvoices.entityId, scope))
      transferConds.push(inArray(treasuryTransfers.entityId, scope))
    }

    const [banks, apList, arList, transfers, scenarios] = await Promise.all([
      db.select().from(bankAccounts).where(and(...bankConds)),
      db.select().from(supplierInvoices).where(and(...apConds)),
      db.select().from(customerInvoices).where(and(...arConds)),
      db.select().from(treasuryTransfers).where(and(...transferConds)).orderBy(desc(treasuryTransfers.transferDate)),
      db.select().from(treasuryScenarios).where(eq(treasuryScenarios.organizationId, auth.organizationId)),
    ])

    const totalCashCents = banks.reduce((sum, b) => sum + b.bankBalanceCents, 0)
    const restrictedCashCents = banks
      .filter((b) => b.accountType === 'Escrow')
      .reduce((sum, b) => sum + b.bankBalanceCents, 0)
    const availableCashCents = totalCashCents - restrictedCashCents
    const openPayablesCents = apList
      .filter((i) => !['Paid', 'Rejected', 'Draft'].includes(i.status))
      .reduce((sum, i) => sum + Math.max(0, i.totalCents - i.paidCents), 0)
    const openReceivablesCents = arList
      .filter((i) => !['Paid', 'Draft'].includes(i.status))
      .reduce((sum, i) => sum + Math.max(0, i.totalCents - i.receivedCents), 0)

    return {
      totalCashCents,
      availableCashCents,
      restrictedCashCents,
      openPayablesCents,
      openReceivablesCents,
      bankAccountCount: banks.length,
      bankAccounts: banks,
      transfers,
      scenarios,
      simulatedMarketDataNotice: 'Bank feeds, FX conversions, and money-market yields are simulated in Phase 6.',
    }
  })

  app.post('/api/v1/kesafor/scenarios', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'kesafor', 'create')
    const body = CreateScenarioSchema.parse(req.body)
    const entityId = resolveWriteEntity(auth, body.entityId)

    const [created] = await db
      .insert(treasuryScenarios)
      .values({ ...body, organizationId: auth.organizationId, entityId, isPreset: false })
      .returning()

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'TREASURY_SCENARIO_CREATED',
      module: 'kesafor',
      recordType: 'TreasuryScenario',
      recordId: created.id,
      correlationId: auth.correlationId,
      summary: `Created KESAFOR liquidity scenario '${created.name}'.`,
      afterState: created,
    })

    return reply.status(201).send(created)
  })

  app.post('/api/v1/kesafor/forecasts', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'kesafor', 'view')
    const body = GenerateForecastSchema.parse(req.body)
    const entityId = resolveWriteEntity(auth, body.entityId)

    const [banks, apList, arList] = await Promise.all([
      db.select().from(bankAccounts).where(and(eq(bankAccounts.organizationId, auth.organizationId), eq(bankAccounts.entityId, entityId))),
      db.select().from(supplierInvoices).where(and(eq(supplierInvoices.organizationId, auth.organizationId), eq(supplierInvoices.entityId, entityId))),
      db.select().from(customerInvoices).where(and(eq(customerInvoices.organizationId, auth.organizationId), eq(customerInvoices.entityId, entityId))),
    ])

    const startCash = banks.reduce((s, b) => s + b.bankBalanceCents, 0)
    const totalAr = arList.reduce((s, i) => s + Math.max(0, i.totalCents - i.receivedCents), 0)
    const totalAp = apList.reduce((s, i) => s + Math.max(0, i.totalCents - i.paidCents), 0)

    const buckets = Math.max(4, Math.ceil(body.horizonDays / 15))
    let running = startCash
    let minCash = startCash
    const points: Array<{ label: string; inflowsCents: number; outflowsCents: number; endingCashCents: number }> = []

    for (let i = 1; i <= buckets; i++) {
      const inflow = Math.round(((totalAr / buckets) * body.inflowMultiplierPct) / 100)
      const outflow = Math.round(((totalAp / buckets) * body.outflowMultiplierPct) / 100)
      running = running + inflow - outflow
      if (running < minCash) minCash = running
      points.push({
        label: `Day ${Math.round((i * body.horizonDays) / buckets)}`,
        inflowsCents: inflow,
        outflowsCents: outflow,
        endingCashCents: running,
      })
    }

    const [saved] = await db
      .insert(treasuryForecasts)
      .values({
        organizationId: auth.organizationId,
        entityId,
        horizonDays: body.horizonDays,
        scenarioName: body.scenarioName,
        endingCashCents: running,
        minCashCents: minCash,
        liquidityGapCents: minCash < 0 ? Math.abs(minCash) : 0,
        points,
      })
      .returning()

    return reply.status(201).send(saved)
  })

  app.post('/api/v1/kesafor/transfers', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'kesafor', 'create')
    const body = ProposeTransferSchema.parse(req.body)
    const entityId = resolveWriteEntity(auth, body.entityId)

    const [created] = await db
      .insert(treasuryTransfers)
      .values({
        organizationId: auth.organizationId,
        entityId,
        fromBankAccountId: body.fromBankAccountId,
        toBankAccountId: body.toBankAccountId,
        amountCents: body.amountCents,
        feeCents: body.feeCents,
        currency: body.currency,
        transferDate: body.transferDate,
        reference: body.reference,
        purpose: body.purpose,
        status: 'PendingApproval',
        proposedByUserId: auth.userId,
      })
      .returning()

    await db.insert(approvalRequests).values({
      organizationId: auth.organizationId,
      entityId,
      targetEntityType: 'TreasuryTransfer',
      targetEntityId: created.id,
      title: `Approve Treasury Transfer ${created.reference}`,
      description: created.purpose,
      amountCents: created.amountCents,
      currency: created.currency,
      requiredRoleKey: created.amountCents > 10000000 ? 'cfo' : 'treasury',
      priority: 'High',
      status: 'Pending',
      requestedByUserId: auth.userId,
    })

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'TREASURY_TRANSFER_PROPOSED',
      module: 'kesafor',
      recordType: 'TreasuryTransfer',
      recordId: created.id,
      correlationId: auth.correlationId,
      summary: `Proposed treasury transfer ${created.reference} (${created.amountCents} cents).`,
      afterState: created,
    })

    return reply.status(201).send(created)
  })

  app.post('/api/v1/kesafor/transfers/:id/execute', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'kesafor', 'pay')
    const { id } = req.params as { id: string }
    return executeTreasuryTransferTx(db, auth, id)
  })

  // --- AI FINANCE INTELLIGENCE (Rule-Based Deterministic Engine, No Live LLM) ---
  app.get('/api/v1/ai/recommendations', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ai', 'view')
    const query = ScopeQuerySchema.parse(req.query)
    const scope = resolveScope(auth, query.entityId)
    const conds = [eq(aiRecommendations.organizationId, auth.organizationId)]
    if (scope.length > 0) conds.push(inArray(aiRecommendations.entityId, scope))
    const items = await db.select().from(aiRecommendations).where(and(...conds)).orderBy(desc(aiRecommendations.confidence))
    return { items, mode: 'DeterministicRuleEngine' }
  })

  app.post('/api/v1/ai/recommendations/analyze', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ai', 'create')
    const entityId = resolveWriteEntity(auth, (req.body as { entityId?: string } | undefined)?.entityId)

    const [unmatchedTx, overdueAr] = await Promise.all([
      db
        .select()
        .from(bankTransactions)
        .where(and(eq(bankTransactions.entityId, entityId), eq(bankTransactions.status, 'Unmatched'))),
      db.select().from(customerInvoices).where(eq(customerInvoices.entityId, entityId)),
    ])

    const generated = []
    for (const tx of unmatchedTx.slice(0, 3)) {
      const [rec] = await db
        .insert(aiRecommendations)
        .values({
          organizationId: auth.organizationId,
          entityId,
          category: 'Anomaly',
          title: `Review unmatched bank wire ${tx.reference}`,
          explanation: `Bank feed transaction '${tx.description}' (${tx.amountCents} cents) remains unmatched to AP/AR or GL.`,
          confidence: 91,
          impactLabel: `$${(Math.abs(tx.amountCents) / 100).toLocaleString()} exposure`,
          impactCents: Math.abs(tx.amountCents),
          supportingRefs: [tx.reference],
          proposedActionLabel: 'Investigate & Reconcile',
          proposedActionType: 'CreateGovernanceCase',
          requiresApproval: true,
          status: 'PendingReview',
        })
        .returning()
      generated.push(rec)
    }

    const pastDue = overdueAr.filter((i) => i.status === 'Overdue')
    if (pastDue.length > 0) {
      const sumCents = pastDue.reduce((s, i) => s + (i.totalCents - i.receivedCents), 0)
      const [rec] = await db
        .insert(aiRecommendations)
        .values({
          organizationId: auth.organizationId,
          entityId,
          category: 'Receivables',
          title: `Follow up on ${pastDue.length} overdue customer invoice(s)`,
          explanation: `Open overdue AR totals ${(sumCents / 100).toFixed(2)}. Automated dunning recommended.`,
          confidence: 95,
          impactLabel: `$${(sumCents / 100).toLocaleString()} collections`,
          impactCents: sumCents,
          supportingRefs: pastDue.map((i) => i.invoiceNumber),
          proposedActionLabel: 'Trigger Collections Workflow',
          proposedActionType: 'CollectionsFollowUp',
          requiresApproval: false,
          status: 'PendingReview',
        })
        .returning()
      generated.push(rec)
    }

    return { generatedCount: generated.length, items: generated }
  })

  app.post('/api/v1/ai/recommendations/:id/review', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ai', 'approve')
    const { id } = req.params as { id: string }
    const { status } = z.object({ status: z.enum(['Approved', 'Dismissed', 'Deferred']) }).parse(req.body)

    const [updated] = await db
      .update(aiRecommendations)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(aiRecommendations.id, id), eq(aiRecommendations.organizationId, auth.organizationId)))
      .returning()
    if (!updated) throw new ApiHttpError(404, 'RECOMMENDATION_NOT_FOUND', 'AI recommendation not found.')

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId: updated.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'AI_RECOMMENDATION_REVIEWED',
      module: 'ai',
      recordType: 'AiRecommendation',
      recordId: id,
      correlationId: auth.correlationId,
      summary: `AI recommendation '${updated.title}' marked ${status}.`,
      afterState: updated,
    })

    return updated
  })

  app.get('/api/v1/ai/automation-rules', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ai', 'view')
    const items = await db.select().from(automationRules).where(eq(automationRules.organizationId, auth.organizationId))
    return { items }
  })

  app.patch('/api/v1/ai/automation-rules/:id/toggle', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ai', 'edit')
    const { id } = req.params as { id: string }
    const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body)
    const [updated] = await db
      .update(automationRules)
      .set({ enabled, updatedAt: new Date() })
      .where(and(eq(automationRules.id, id), eq(automationRules.organizationId, auth.organizationId)))
      .returning()
    if (!updated) throw new ApiHttpError(404, 'RULE_NOT_FOUND', 'Automation rule not found.')
    return updated
  })

  // --- APPROVALS & GOVERNANCE ---
  app.get('/api/v1/approvals', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'governance', 'view')
    const query = ScopeQuerySchema.parse(req.query)
    const scope = resolveScope(auth, query.entityId)
    const conds = [eq(approvalRequests.organizationId, auth.organizationId)]
    if (scope.length > 0) conds.push(inArray(approvalRequests.entityId, scope))

    const items = await db.select().from(approvalRequests).where(and(...conds)).orderBy(desc(approvalRequests.createdAt))
    const ids = items.map((i) => i.id)
    const history =
      ids.length > 0 ? await db.select().from(approvalHistory).where(inArray(approvalHistory.approvalRequestId, ids)) : []

    return {
      items: items.map((item) => ({
        ...item,
        history: history.filter((h) => h.approvalRequestId === item.id),
      })),
    }
  })

  app.post('/api/v1/approvals/:id/decide', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'governance', 'approve')
    const { id } = req.params as { id: string }
    const body = z
      .object({
        decision: z.enum(['Approved', 'Rejected', 'Returned']),
        comments: z.string().min(2).default('Reviewed via Governance Control Desk'),
      })
      .parse(req.body)

    const [request] = await db
      .select()
      .from(approvalRequests)
      .where(and(eq(approvalRequests.id, id), eq(approvalRequests.organizationId, auth.organizationId)))
      .limit(1)
    if (!request) throw new ApiHttpError(404, 'APPROVAL_NOT_FOUND', 'Approval request not found.')
    if (request.status !== 'Pending') {
      throw new ApiHttpError(409, 'APPROVAL_ALREADY_DECIDED', `Approval is already ${request.status}.`)
    }
    if (body.decision === 'Approved' && auth.approvalLimitCents !== null && request.amountCents > auth.approvalLimitCents) {
      throw new ApiHttpError(
        403,
        'APPROVAL_LIMIT_EXCEEDED',
        `Amount ${request.amountCents} cents exceeds your role limit of ${auth.approvalLimitCents} cents.`,
      )
    }

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(approvalRequests)
        .set({ status: body.decision, assignedApproverUserId: auth.userId, updatedAt: new Date() })
        .where(eq(approvalRequests.id, id))
        .returning()

      await tx.insert(approvalHistory).values({
        organizationId: auth.organizationId,
        approvalRequestId: id,
        actorUserId: auth.userId,
        decision: body.decision,
        comments: body.comments,
      })

      const targetStatus = body.decision === 'Approved' ? 'Approved' : 'Rejected'
      if (request.targetEntityType === 'JournalEntry') {
        await tx
          .update(journalEntries)
          .set({
            status: targetStatus,
            approvedByUserId: body.decision === 'Approved' ? auth.userId : null,
            rejectionReason: body.decision === 'Approved' ? null : body.comments,
            updatedAt: new Date(),
          })
          .where(eq(journalEntries.id, request.targetEntityId))
      } else if (request.targetEntityType === 'SupplierInvoice') {
        await tx
          .update(supplierInvoices)
          .set({
            status: targetStatus,
            rejectionReason: body.decision === 'Approved' ? null : body.comments,
            updatedAt: new Date(),
          })
          .where(eq(supplierInvoices.id, request.targetEntityId))
      } else if (request.targetEntityType === 'TreasuryTransfer') {
        await tx
          .update(treasuryTransfers)
          .set({
            status: targetStatus,
            approvedByUserId: body.decision === 'Approved' ? auth.userId : null,
            rejectionReason: body.decision === 'Approved' ? null : body.comments,
            updatedAt: new Date(),
          })
          .where(eq(treasuryTransfers.id, request.targetEntityId))
      }

      await recordAuditEvent(tx, {
        organizationId: auth.organizationId,
        entityId: request.entityId,
        actorUserId: auth.userId,
        actorName: auth.name,
        actorRole: auth.roleKey,
        action: `APPROVAL_${body.decision.toUpperCase()}`,
        module: 'governance',
        recordType: request.targetEntityType,
        recordId: request.targetEntityId,
        correlationId: auth.correlationId,
        summary: `${body.decision} approval '${request.title}': ${body.comments}`,
        beforeState: request,
        afterState: row,
      })

      return row
    })

    return updated
  })

  // --- IMMUTABLE AUDIT LOG & HASH CHAIN VERIFICATION ---
  app.get('/api/v1/audit/events', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'audit', 'view')
    const query = ScopeQuerySchema.parse(req.query)
    const scope = resolveScope(auth, query.entityId)
    const conds = [eq(auditEvents.organizationId, auth.organizationId)]
    if (scope.length > 0) conds.push(inArray(auditEvents.entityId, scope))

    const items = await db
      .select()
      .from(auditEvents)
      .where(and(...conds))
      .orderBy(desc(auditEvents.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize)
    return { items, page: query.page, pageSize: query.pageSize }
  })

  app.get('/api/v1/audit/verify', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'audit', 'view')
    return verifyAuditHashChain(db, auth.organizationId)
  })

  // --- FINANCIAL CLOSE & CONSOLIDATED REPORTING ---
  app.get('/api/v1/close/tasks', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'close', 'view')
    const query = ScopeQuerySchema.parse(req.query)
    const scope = resolveScope(auth, query.entityId)
    const conds = [eq(closeTasks.organizationId, auth.organizationId)]
    if (scope.length > 0) conds.push(inArray(closeTasks.entityId, scope))
    const items = await db.select().from(closeTasks).where(and(...conds)).orderBy(closeTasks.category)
    return { items }
  })

  app.patch('/api/v1/close/tasks/:id', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'close', 'edit')
    const { id } = req.params as { id: string }
    const body = z.object({ completed: z.boolean(), comments: z.string().optional() }).parse(req.body)

    const [updated] = await db
      .update(closeTasks)
      .set({
        completed: body.completed,
        completedByUserId: body.completed ? auth.userId : null,
        completedAt: body.completed ? new Date() : null,
        ...(body.comments !== undefined ? { comments: body.comments } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(closeTasks.id, id), eq(closeTasks.organizationId, auth.organizationId)))
      .returning()
    if (!updated) throw new ApiHttpError(404, 'CLOSE_TASK_NOT_FOUND', 'Close task not found.')

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId: updated.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'CLOSE_TASK_UPDATED',
      module: 'close',
      recordType: 'CloseTask',
      recordId: id,
      correlationId: auth.correlationId,
      summary: `Close checklist task '${updated.title}' marked ${body.completed ? 'Complete' : 'Open'}.`,
      afterState: updated,
    })

    return updated
  })

  app.get('/api/v1/reporting/statements', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'reporting', 'view')
    const query = ScopeQuerySchema.parse(req.query)
    const scope = resolveScope(auth, query.entityId)

    const accConds = [eq(accounts.organizationId, auth.organizationId)]
    if (scope.length > 0) accConds.push(inArray(accounts.entityId, scope))
    const rows = await db.select().from(accounts).where(and(...accConds))

    const sumByType = (type: string) => rows.filter((r) => r.type === type).reduce((s, r) => s + r.balanceCents, 0)
    const revenueCents = sumByType('Revenue')
    const expenseCents = sumByType('Expense')
    const netIncomeCents = revenueCents - expenseCents
    const assetsCents = sumByType('Asset')
    const liabilitiesCents = sumByType('Liability')
    const equityCents = sumByType('Equity') + netIncomeCents

    return {
      currency: 'USD',
      entityScopeCount: scope.length,
      profitAndLoss: {
        revenueCents,
        expenseCents,
        netIncomeCents,
      },
      balanceSheet: {
        assetsCents,
        liabilitiesCents,
        equityCents,
        balanced: assetsCents === liabilitiesCents + equityCents,
      },
    }
  })

  // --- CONTROLLED LOCALSTORAGE -> POSTGRESQL MIGRATION ---
  app.post('/api/v1/migrate/local-storage', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'settings', 'edit')
    const payload = LocalStorageMigrationSchema.parse(req.body)
    const targetEntityId = resolveWriteEntity(auth, (req.body as { entityId?: string }).entityId)

    const [entityExists] = await db
      .select()
      .from(legalEntities)
      .where(and(eq(legalEntities.id, targetEntityId), eq(legalEntities.organizationId, auth.organizationId)))
      .limit(1)
    if (!entityExists) throw new ApiHttpError(404, 'ENTITY_NOT_FOUND', 'Target entity not found.')

    const [defaultPeriod] = await db
      .select()
      .from(financialPeriods)
      .where(eq(financialPeriods.entityId, targetEntityId))
      .limit(1)

    const report = {
      sourceVersion: payload.sourceVersion,
      targetEntityId,
      imported: { accounts: 0, suppliers: 0, customers: 0, closeTasks: 0 },
      skippedDuplicates: { accounts: 0, suppliers: 0, customers: 0 },
      rejected: [] as Array<{ collection: string; key: string; reason: string }>,
    }

    await db.transaction(async (tx) => {
      for (const acc of payload.accounts) {
        const [existing] = await tx
          .select()
          .from(accounts)
          .where(and(eq(accounts.entityId, targetEntityId), eq(accounts.code, acc.code)))
          .limit(1)
        if (existing) {
          report.skippedDuplicates.accounts += 1
          continue
        }
        await tx.insert(accounts).values({
          organizationId: auth.organizationId,
          entityId: targetEntityId,
          code: acc.code,
          name: acc.name,
          type: acc.type,
          category: acc.category,
          normalBalance: acc.normalBalance,
          currency: acc.currency,
          balanceCents: Math.round(acc.balance * 100),
          active: true,
        })
        report.imported.accounts += 1
      }

      for (const sup of payload.suppliers) {
        const [existing] = await tx
          .select()
          .from(suppliers)
          .where(and(eq(suppliers.entityId, targetEntityId), eq(suppliers.code, sup.code)))
          .limit(1)
        if (existing) {
          report.skippedDuplicates.suppliers += 1
          continue
        }
        await tx.insert(suppliers).values({
          organizationId: auth.organizationId,
          entityId: targetEntityId,
          code: sup.code,
          name: sup.name,
          email: sup.email,
          phone: '',
          taxId: sup.taxId,
          currency: sup.currency,
          bankAccountHint: 'Migrated Prototype Record',
        })
        report.imported.suppliers += 1
      }

      for (const cust of payload.customers) {
        const [existing] = await tx
          .select()
          .from(customers)
          .where(and(eq(customers.entityId, targetEntityId), eq(customers.code, cust.code)))
          .limit(1)
        if (existing) {
          report.skippedDuplicates.customers += 1
          continue
        }
        await tx.insert(customers).values({
          organizationId: auth.organizationId,
          entityId: targetEntityId,
          code: cust.code,
          name: cust.name,
          email: cust.email,
          phone: '',
          taxId: cust.taxId,
          currency: cust.currency,
        })
        report.imported.customers += 1
      }

      if (defaultPeriod) {
        for (const task of payload.closeTasks) {
          await tx.insert(closeTasks).values({
            organizationId: auth.organizationId,
            entityId: targetEntityId,
            periodId: defaultPeriod.id,
            title: task.title,
            category: task.category,
            completed: task.completed,
            linkedRoute: task.linkedRoute,
          })
          report.imported.closeTasks += 1
        }
      } else if (payload.closeTasks.length > 0) {
        report.rejected.push({
          collection: 'closeTasks',
          key: 'all',
          reason: 'No financial period exists on target entity to bind close tasks.',
        })
      }

      await recordAuditEvent(tx, {
        organizationId: auth.organizationId,
        entityId: targetEntityId,
        actorUserId: auth.userId,
        actorName: auth.name,
        actorRole: auth.roleKey,
        action: 'LOCAL_STORAGE_MIGRATED',
        module: 'settings',
        recordType: 'MigrationReport',
        recordId: payload.sourceVersion,
        correlationId: auth.correlationId,
        summary: `Controlled migration from ${payload.sourceVersion}: ${report.imported.accounts} accounts, ${report.imported.suppliers} suppliers, ${report.imported.customers} customers imported.`,
        afterState: report,
      })
    })

    return reply.status(200).send(report)
  })
}
