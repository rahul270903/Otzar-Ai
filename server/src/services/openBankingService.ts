import { and, desc, eq } from 'drizzle-orm'
import type { AppEnv } from '../config/env.js'
import type { OtzarDatabase } from '../db/client.js'
import { accounts, bankAccounts, bankTransactions, openBankingConnections } from '../db/schema.js'
import { ApiHttpError, type AuthContext } from '../middleware/authContext.js'
import { recordAuditEvent } from './auditService.js'
import { encryptSecret } from './cryptoService.js'

export async function connectOpenBankingInstitution(
  db: OtzarDatabase,
  env: AppEnv,
  auth: AuthContext,
  input: { entityId: string; institutionName: string; provider?: string },
) {
  const provider = input.provider ?? env.OPEN_BANKING_PROVIDER
  const isSimulated = provider === 'sandbox' || !env.OPEN_BANKING_CLIENT_ID || !env.OPEN_BANKING_SECRET
  const rawSandboxToken = `ob-tok-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  const encryptedAccessToken = encryptSecret(rawSandboxToken, env.INTEGRATION_ENCRYPTION_KEY)

  const [conn] = await db
    .insert(openBankingConnections)
    .values({
      organizationId: auth.organizationId,
      entityId: input.entityId,
      provider,
      institutionName: input.institutionName,
      consentStatus: 'Active',
      consentExpiresAt: new Date(Date.now() + 90 * 86400000),
      encryptedAccessToken,
      isSimulated,
    })
    .returning()

  await recordAuditEvent(db, {
    organizationId: auth.organizationId,
    entityId: input.entityId,
    actorUserId: auth.userId,
    actorName: auth.name,
    actorRole: auth.roleKey,
    action: 'OPEN_BANKING_CONNECTED',
    module: 'banking',
    recordType: 'OpenBankingConnection',
    recordId: conn.id,
    correlationId: auth.correlationId,
    summary: `Connected Open Banking institution '${input.institutionName}' via ${provider}.`,
    isSimulated,
  })

  return {
    id: conn.id,
    entityId: conn.entityId,
    provider: conn.provider,
    institutionName: conn.institutionName,
    consentStatus: conn.consentStatus,
    consentExpiresAt: conn.consentExpiresAt,
    isSimulated: conn.isSimulated,
    lastSyncAt: conn.lastSyncAt,
  }
}

export async function syncOpenBankingConnection(
  db: OtzarDatabase,
  auth: AuthContext,
  connectionId: string,
) {
  const [conn] = await db
    .select()
    .from(openBankingConnections)
    .where(and(eq(openBankingConnections.id, connectionId), eq(openBankingConnections.organizationId, auth.organizationId)))
    .limit(1)

  if (!conn) throw new ApiHttpError(404, 'CONNECTION_NOT_FOUND', 'Open Banking connection not found.')
  if (conn.consentStatus !== 'Active') {
    throw new ApiHttpError(403, 'CONSENT_INACTIVE', `Connection consent is ${conn.consentStatus}; reauthorization required.`)
  }

  let [bankAcc] = await db
    .select()
    .from(bankAccounts)
    .where(and(eq(bankAccounts.entityId, conn.entityId), eq(bankAccounts.bankName, conn.institutionName)))
    .limit(1)

  if (!bankAcc) {
    const [glCash] = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.entityId, conn.entityId), eq(accounts.type, 'Asset')))
      .limit(1)
    if (!glCash) {
      throw new ApiHttpError(400, 'NO_GL_CASH_ACCOUNT', 'Entity has no Asset GL account to link bank feed.')
    }
    const [createdBank] = await db
      .insert(bankAccounts)
      .values({
        organizationId: auth.organizationId,
        entityId: conn.entityId,
        glAccountId: glCash.id,
        name: `${conn.institutionName} Feed`,
        bankName: conn.institutionName,
        accountNumberMasked: '•••• 5502',
        routingOrSwift: 'OBSANDBOX',
        currency: 'USD',
        accountType: 'Operating',
        openingBalanceCents: 15000000,
        ledgerBalanceCents: 15000000,
        bankBalanceCents: 15000000,
        isSimulatedConnection: conn.isSimulated,
      })
      .returning()
    bankAcc = createdBank
  }

  const today = new Date().toISOString().slice(0, 10)
  const feedItems = [
    {
      date: today,
      description: `${conn.institutionName} Inbound Customer Settlement`,
      reference: `OB-${conn.id.slice(0, 6)}-CR1`,
      amountCents: 2450000,
      type: 'Credit',
    },
    {
      date: today,
      description: `${conn.institutionName} Cloud Infrastructure ACH`,
      reference: `OB-${conn.id.slice(0, 6)}-DR1`,
      amountCents: -680000,
      type: 'Debit',
    },
  ]

  let insertedCount = 0
  for (const item of feedItems) {
    const [dup] = await db
      .select({ id: bankTransactions.id })
      .from(bankTransactions)
      .where(
        and(
          eq(bankTransactions.bankAccountId, bankAcc.id),
          eq(bankTransactions.date, item.date),
          eq(bankTransactions.reference, item.reference),
          eq(bankTransactions.amountCents, item.amountCents),
        ),
      )
      .limit(1)

    if (!dup) {
      await db.insert(bankTransactions).values({
        organizationId: auth.organizationId,
        entityId: conn.entityId,
        bankAccountId: bankAcc.id,
        date: item.date,
        description: item.description,
        reference: item.reference,
        amountCents: item.amountCents,
        type: item.type,
        status: 'Unmatched',
        categoryHint: 'OpenBankingSync',
      })
      insertedCount += 1
    }
  }

  const now = new Date()
  await db
    .update(openBankingConnections)
    .set({ lastSyncAt: now, updatedAt: now })
    .where(eq(openBankingConnections.id, conn.id))

  await recordAuditEvent(db, {
    organizationId: auth.organizationId,
    entityId: conn.entityId,
    actorUserId: auth.userId,
    actorName: auth.name,
    actorRole: auth.roleKey,
    action: 'OPEN_BANKING_SYNCED',
    module: 'banking',
    recordType: 'OpenBankingConnection',
    recordId: conn.id,
    correlationId: auth.correlationId,
    summary: `Synced ${insertedCount} new transaction(s) from '${conn.institutionName}'.`,
    isSimulated: conn.isSimulated,
  })

  return {
    connectionId: conn.id,
    bankAccountId: bankAcc.id,
    syncedTransactionsCount: insertedCount,
    lastSyncAt: now.toISOString(),
    isSimulated: conn.isSimulated,
  }
}

export async function revokeOpenBankingConnection(
  db: OtzarDatabase,
  auth: AuthContext,
  connectionId: string,
) {
  const [updated] = await db
    .update(openBankingConnections)
    .set({
      consentStatus: 'Revoked',
      encryptedAccessToken: null,
      updatedAt: new Date(),
    })
    .where(and(eq(openBankingConnections.id, connectionId), eq(openBankingConnections.organizationId, auth.organizationId)))
    .returning()

  if (!updated) throw new ApiHttpError(404, 'CONNECTION_NOT_FOUND', 'Open Banking connection not found.')

  await recordAuditEvent(db, {
    organizationId: auth.organizationId,
    entityId: updated.entityId,
    actorUserId: auth.userId,
    actorName: auth.name,
    actorRole: auth.roleKey,
    action: 'OPEN_BANKING_REVOKED',
    module: 'banking',
    recordType: 'OpenBankingConnection',
    recordId: updated.id,
    correlationId: auth.correlationId,
    summary: `Revoked Open Banking consent for '${updated.institutionName}'.`,
  })

  return { id: updated.id, consentStatus: updated.consentStatus }
}

export async function listOpenBankingConnections(db: OtzarDatabase, organizationId: string) {
  const rows = await db
    .select({
      id: openBankingConnections.id,
      entityId: openBankingConnections.entityId,
      provider: openBankingConnections.provider,
      institutionName: openBankingConnections.institutionName,
      consentStatus: openBankingConnections.consentStatus,
      consentExpiresAt: openBankingConnections.consentExpiresAt,
      lastSyncAt: openBankingConnections.lastSyncAt,
      isSimulated: openBankingConnections.isSimulated,
    })
    .from(openBankingConnections)
    .where(eq(openBankingConnections.organizationId, organizationId))
    .orderBy(desc(openBankingConnections.createdAt))
  return rows
}
