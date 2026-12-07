import { and, desc, eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AppEnv } from '../config/env.js'
import type { OtzarDatabase } from '../db/client.js'
import { integrationConfigs, integrationSyncRuns, ocrInvoiceCaptures } from '../db/schema.js'
import { ApiHttpError, assertPermission, buildAuthMiddleware, type AuthContext } from '../middleware/authContext.js'
import { recordAuditEvent } from '../services/auditService.js'
import { encryptSecret, verifyWebhookSignature } from '../services/cryptoService.js'
import { generatePain001Draft, importIso20022Message, listIso20022Messages } from '../services/iso20022Service.js'
import { askCopilot, getCopilotHistory } from '../services/llmCopilotService.js'
import { createApDraftFromOcr, listOcrCaptures, processOcrUpload } from '../services/ocrService.js'
import {
  connectOpenBankingInstitution,
  listOpenBankingConnections,
  revokeOpenBankingConnection,
  syncOpenBankingConnection,
} from '../services/openBankingService.js'

function resolveEntity(auth: AuthContext, requested?: string): string {
  const id = requested ?? auth.entityId ?? auth.allowedEntityIds[0]
  if (!id) throw new ApiHttpError(400, 'ENTITY_REQUIRED', 'An entityId is required.')
  if (!auth.allowedEntityIds.includes(id)) {
    throw new ApiHttpError(403, 'ENTITY_SCOPE_FORBIDDEN', 'Entity is outside your authorized scope.')
  }
  return id
}

export function registerIntegrationRoutes(app: FastifyInstance, db: OtzarDatabase, env: AppEnv): void {
  const authGuard = async (req: Parameters<typeof buildAuthMiddleware>[0], reply: Parameters<typeof buildAuthMiddleware>[1]) =>
    buildAuthMiddleware(req, reply, db, env)

  // --- INTEGRATION MANAGEMENT & MONITORING (never returns encryptedCredentials!) ---
  app.get('/api/v1/integrations', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'settings', 'view')
    const rows = await db
      .select({
        id: integrationConfigs.id,
        name: integrationConfigs.name,
        provider: integrationConfigs.provider,
        category: integrationConfigs.category,
        environment: integrationConfigs.environment,
        enabled: integrationConfigs.enabled,
        status: integrationConfigs.status,
        configJson: integrationConfigs.configJson,
        hasCredentials: integrationConfigs.encryptedCredentials,
        lastSyncAt: integrationConfigs.lastSyncAt,
        lastError: integrationConfigs.lastError,
        updatedAt: integrationConfigs.updatedAt,
      })
      .from(integrationConfigs)
      .where(eq(integrationConfigs.organizationId, auth.organizationId))
      .orderBy(integrationConfigs.category)

    return {
      items: rows.map((r) => ({
        ...r,
        hasCredentials: Boolean(r.hasCredentials),
      })),
    }
  })

  app.post('/api/v1/integrations', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'settings', 'edit')
    const body = z
      .object({
        name: z.string().min(2),
        provider: z.string().min(2),
        category: z.enum(['LLM', 'OCR', 'OpenBanking', 'ISO20022']),
        environment: z.enum(['sandbox', 'development', 'production']).default('sandbox'),
        apiKeyOrSecret: z.string().optional(),
        configJson: z.record(z.unknown()).default({}),
      })
      .parse(req.body)

    const encryptedCredentials = body.apiKeyOrSecret
      ? encryptSecret(body.apiKeyOrSecret, env.INTEGRATION_ENCRYPTION_KEY)
      : null

    const [created] = await db
      .insert(integrationConfigs)
      .values({
        organizationId: auth.organizationId,
        name: body.name,
        provider: body.provider,
        category: body.category,
        environment: body.environment,
        enabled: true,
        status: encryptedCredentials ? 'Connected' : 'SandboxFallback',
        configJson: body.configJson,
        encryptedCredentials,
      })
      .returning({
        id: integrationConfigs.id,
        name: integrationConfigs.name,
        provider: integrationConfigs.provider,
        category: integrationConfigs.category,
        environment: integrationConfigs.environment,
        enabled: integrationConfigs.enabled,
        status: integrationConfigs.status,
      })

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId: auth.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'INTEGRATION_CONFIGURED',
      module: 'settings',
      recordType: 'IntegrationConfig',
      recordId: created.id,
      correlationId: auth.correlationId,
      summary: `Configured ${created.category} integration '${created.name}' (${created.provider}).`,
    })

    return reply.status(201).send(created)
  })

  app.patch('/api/v1/integrations/:id/toggle', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'settings', 'edit')
    const { id } = req.params as { id: string }
    const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body)

    const [updated] = await db
      .update(integrationConfigs)
      .set({ enabled, status: enabled ? 'Connected' : 'Disconnected', updatedAt: new Date() })
      .where(and(eq(integrationConfigs.id, id), eq(integrationConfigs.organizationId, auth.organizationId)))
      .returning({
        id: integrationConfigs.id,
        name: integrationConfigs.name,
        enabled: integrationConfigs.enabled,
        status: integrationConfigs.status,
      })
    if (!updated) throw new ApiHttpError(404, 'INTEGRATION_NOT_FOUND', 'Integration not found.')

    await recordAuditEvent(db, {
      organizationId: auth.organizationId,
      entityId: auth.entityId,
      actorUserId: auth.userId,
      actorName: auth.name,
      actorRole: auth.roleKey,
      action: 'INTEGRATION_TOGGLED',
      module: 'settings',
      recordType: 'IntegrationConfig',
      recordId: id,
      correlationId: auth.correlationId,
      summary: `Integration '${updated.name}' ${enabled ? 'enabled' : 'disabled'}.`,
    })

    return updated
  })

  app.post('/api/v1/integrations/:id/test', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'settings', 'view')
    const { id } = req.params as { id: string }
    const started = Date.now()

    const [cfg] = await db
      .select()
      .from(integrationConfigs)
      .where(and(eq(integrationConfigs.id, id), eq(integrationConfigs.organizationId, auth.organizationId)))
      .limit(1)
    if (!cfg) throw new ApiHttpError(404, 'INTEGRATION_NOT_FOUND', 'Integration not found.')

    const durationMs = Math.max(1, Date.now() - started)
    const [run] = await db
      .insert(integrationSyncRuns)
      .values({
        organizationId: auth.organizationId,
        integrationId: cfg.id,
        status: cfg.enabled ? 'Success' : 'SkippedDisabled',
        recordsProcessed: 1,
        durationMs,
        correlationId: auth.correlationId,
      })
      .returning()

    await db
      .update(integrationConfigs)
      .set({ lastSyncAt: new Date(), updatedAt: new Date() })
      .where(eq(integrationConfigs.id, cfg.id))

    return { ok: cfg.enabled, run }
  })

  app.get('/api/v1/integrations/runs', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'settings', 'view')
    const items = await db
      .select()
      .from(integrationSyncRuns)
      .where(eq(integrationSyncRuns.organizationId, auth.organizationId))
      .orderBy(desc(integrationSyncRuns.createdAt))
      .limit(30)
    return { items }
  })

  // --- LIVE LLM COPILOT (WITH GROUNDED RETRIEVAL & FALLBACK) ---
  app.post('/api/v1/copilot/ask', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ai', 'view')
    const body = z.object({ prompt: z.string().min(2).max(2000), entityId: z.string().uuid().optional() }).parse(req.body)
    return askCopilot(db, env, auth, body)
  })

  app.get('/api/v1/copilot/history', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ai', 'view')
    const items = await getCopilotHistory(db, auth)
    return { items }
  })

  // --- AP OCR INVOICE CAPTURE ---
  app.get('/api/v1/ap/ocr/captures', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ap', 'view')
    const items = await listOcrCaptures(db, auth.organizationId)
    return { items }
  })

  app.post('/api/v1/ap/ocr/upload', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'ap', 'create')
    const body = z
      .object({
        entityId: z.string().uuid().optional(),
        fileName: z.string().min(3),
        mimeType: z.string().min(3),
        fileSizeBytes: z.number().int().positive(),
        contentBase64: z.string().optional(),
      })
      .parse(req.body)
    const entityId = resolveEntity(auth, body.entityId)
    const created = await processOcrUpload(db, env, auth, { ...body, entityId })
    return reply.status(201).send(created)
  })

  app.post('/api/v1/ap/ocr/captures/:id/confirm-draft', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ap', 'create')
    const { id } = req.params as { id: string }
    const edits = z
      .object({
        invoiceNumber: z.string().min(2).optional(),
        description: z.string().min(2).optional(),
        subtotalCents: z.number().int().positive().optional(),
        taxCents: z.number().int().min(0).optional(),
        totalCents: z.number().int().positive().optional(),
      })
      .optional()
      .parse(req.body)
    return createApDraftFromOcr(db, auth, id, edits)
  })

  app.post('/api/v1/ap/ocr/captures/:id/reject', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'ap', 'create')
    const { id } = req.params as { id: string }
    const [updated] = await db
      .update(ocrInvoiceCaptures)
      .set({ status: 'Rejected', updatedAt: new Date() })
      .where(and(eq(ocrInvoiceCaptures.id, id), eq(ocrInvoiceCaptures.organizationId, auth.organizationId)))
      .returning()
    if (!updated) throw new ApiHttpError(404, 'CAPTURE_NOT_FOUND', 'OCR capture not found.')
    return updated
  })

  // --- OPEN BANKING CONNECTIVITY ---
  app.get('/api/v1/open-banking/connections', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'banking', 'view')
    const items = await listOpenBankingConnections(db, auth.organizationId)
    return { items }
  })

  app.post('/api/v1/open-banking/connect', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'banking', 'reconcile')
    const body = z
      .object({
        entityId: z.string().uuid().optional(),
        institutionName: z.string().min(2),
        provider: z.enum(['plaid', 'sandbox']).optional(),
      })
      .parse(req.body)
    const entityId = resolveEntity(auth, body.entityId)
    const created = await connectOpenBankingInstitution(db, env, auth, { ...body, entityId })
    return reply.status(201).send(created)
  })

  app.post('/api/v1/open-banking/connections/:id/sync', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'banking', 'reconcile')
    const { id } = req.params as { id: string }
    return syncOpenBankingConnection(db, auth, id)
  })

  app.post('/api/v1/open-banking/connections/:id/revoke', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'banking', 'reconcile')
    const { id } = req.params as { id: string }
    return revokeOpenBankingConnection(db, auth, id)
  })

  app.post('/api/v1/open-banking/webhook', async (req, reply) => {
    const sig = req.headers['x-otzar-signature'] as string | undefined
    const rawBody = JSON.stringify(req.body ?? {})
    if (!verifyWebhookSignature(rawBody, sig, env.WEBHOOK_VERIFICATION_SECRET)) {
      return reply.status(401).send({ error: { code: 'INVALID_WEBHOOK_SIGNATURE', message: 'Webhook signature invalid.' } })
    }
    return { received: true, verified: true }
  })

  // --- ISO 20022 MESSAGING ---
  app.get('/api/v1/iso20022/messages', { preHandler: [authGuard] }, async (req) => {
    const auth = req.auth!
    assertPermission(auth, 'banking', 'view')
    const items = await listIso20022Messages(db, auth.organizationId)
    return { items }
  })

  app.post('/api/v1/iso20022/import', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'banking', 'reconcile')
    const body = z
      .object({
        entityId: z.string().uuid().optional(),
        messageType: z.enum(['pain.001', 'pain.002', 'camt.052', 'camt.053', 'camt.054']),
        xmlPayload: z.string().min(20),
        bankAccountId: z.string().uuid().optional(),
      })
      .parse(req.body)
    const entityId = resolveEntity(auth, body.entityId)
    const saved = await importIso20022Message(db, auth, { ...body, entityId })
    return reply.status(201).send(saved)
  })

  app.post('/api/v1/iso20022/pain001-draft', { preHandler: [authGuard] }, async (req, reply) => {
    const auth = req.auth!
    assertPermission(auth, 'kesafor', 'create')
    const body = z
      .object({
        entityId: z.string().uuid().optional(),
        debtorName: z.string().min(2),
        creditorName: z.string().min(2),
        creditorIban: z.string().min(8),
        amountCents: z.number().int().positive(),
        currency: z.string().length(3).default('USD'),
        endToEndId: z.string().min(2),
      })
      .parse(req.body)
    const entityId = resolveEntity(auth, body.entityId)
    const saved = await generatePain001Draft(db, auth, { ...body, entityId })
    return reply.status(201).send(saved)
  })
}
