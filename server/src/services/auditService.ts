import { desc, eq } from 'drizzle-orm'
import type { OtzarDatabase } from '../db/client.js'
import { auditEvents } from '../db/schema.js'
import { sha256Hex } from './security.js'

export interface AuditRecordInput {
  organizationId: string
  entityId?: string
  actorUserId?: string
  actorName: string
  actorRole: string
  action: string
  module: string
  recordType: string
  recordId: string
  correlationId: string
  summary: string
  beforeState?: unknown
  afterState?: unknown
  outcome?: 'Success' | 'Denied' | 'Failed'
  isSimulated?: boolean
}

export async function recordAuditEvent(
  dbOrTx: OtzarDatabase,
  input: AuditRecordInput,
): Promise<typeof auditEvents.$inferSelect> {
  const [latest] = await dbOrTx
    .select({ eventHash: auditEvents.eventHash })
    .from(auditEvents)
    .where(eq(auditEvents.organizationId, input.organizationId))
    .orderBy(desc(auditEvents.createdAt))
    .limit(1)

  const prevHash = latest?.eventHash ?? 'GENESIS'
  const timestampIso = new Date().toISOString()
  const payload = JSON.stringify({
    prevHash,
    timestampIso,
    orgId: input.organizationId,
    entityId: input.entityId ?? null,
    actorUserId: input.actorUserId ?? null,
    action: input.action,
    recordType: input.recordType,
    recordId: input.recordId,
    summary: input.summary,
  })
  const eventHash = sha256Hex(payload)

  const [created] = await dbOrTx
    .insert(auditEvents)
    .values({
      organizationId: input.organizationId,
      entityId: input.entityId,
      actorUserId: input.actorUserId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      action: input.action,
      module: input.module,
      recordType: input.recordType,
      recordId: input.recordId,
      correlationId: input.correlationId,
      summary: input.summary,
      beforeState: input.beforeState ?? null,
      afterState: input.afterState ?? null,
      outcome: input.outcome ?? 'Success',
      prevHash,
      eventHash,
      isSimulated: input.isSimulated ?? false,
    })
    .returning()

  return created
}

export async function verifyAuditHashChain(
  db: OtzarDatabase,
  organizationId: string,
): Promise<{ valid: boolean; checkedCount: number; brokenEventId?: string }> {
  const events = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.organizationId, organizationId))
    .orderBy(auditEvents.createdAt)

  let expectedPrev = 'GENESIS'
  for (const ev of events) {
    if (ev.prevHash !== expectedPrev) {
      return { valid: false, checkedCount: events.length, brokenEventId: ev.id }
    }
    expectedPrev = ev.eventHash
  }
  return { valid: true, checkedCount: events.length }
}
