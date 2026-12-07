import { desc, eq } from 'drizzle-orm'
import type { OtzarDatabase } from '../db/client.js'
import { bankAccounts, bankTransactions, iso20022Messages } from '../db/schema.js'
import { ApiHttpError, type AuthContext } from '../middleware/authContext.js'
import { recordAuditEvent } from './auditService.js'

export type SupportedIsoMessageType = 'pain.001' | 'pain.002' | 'camt.052' | 'camt.053' | 'camt.054'

function extractTag(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'))
  return match ? match[1].trim() : null
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function validateIso20022Xml(messageType: SupportedIsoMessageType, xml: string): string[] {
  const errors: string[] = []
  if (!xml.includes('<Document')) errors.push('Missing root <Document> element.')
  const rootByType: Record<SupportedIsoMessageType, string> = {
    'pain.001': 'CstmrCdtTrfInitn',
    'pain.002': 'CstmrPmtStsRpt',
    'camt.052': 'BkToCstmrAcctRpt',
    'camt.053': 'BkToCstmrStmt',
    'camt.054': 'BkToCstmrDbtCdtNtfctn',
  }
  const expectedTag = rootByType[messageType]
  if (!xml.includes(`<${expectedTag}`)) {
    errors.push(`Expected <${expectedTag}> element for ${messageType}.`)
  }
  if (!extractTag(xml, 'MsgId')) {
    errors.push('Missing <MsgId> in Group Header.')
  }
  return errors
}

export async function importIso20022Message(
  db: OtzarDatabase,
  auth: AuthContext,
  input: {
    entityId: string
    messageType: SupportedIsoMessageType
    xmlPayload: string
    bankAccountId?: string
  },
) {
  const errors = validateIso20022Xml(input.messageType, input.xmlPayload)
  if (errors.length > 0) {
    throw new ApiHttpError(400, 'INVALID_ISO20022_XML', errors.join(' '))
  }

  const msgId = extractTag(input.xmlPayload, 'MsgId') ?? `ISO-${Date.now()}`
  const entries = [...input.xmlPayload.matchAll(/<Ntry>([\s\S]*?)<\/Ntry>/gi)]

  let importedTxCount = 0
  if (entries.length > 0 && input.bankAccountId) {
    const [bank] = await db
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.id, input.bankAccountId))
      .limit(1)

    if (bank) {
      for (let i = 0; i < entries.length; i++) {
        const block = entries[i][1]
        const amtStr = extractTag(block, 'Amt') ?? '0'
        const indicator = (extractTag(block, 'CdtDbtInd') ?? 'CRDT').toUpperCase()
        const cents = Math.round(Number.parseFloat(amtStr) * 100) * (indicator === 'DBIT' ? -1 : 1)
        const ref = extractTag(block, 'EndToEndId') ?? `${msgId}-${i + 1}`
        const date = (extractTag(block, 'Dt') ?? new Date().toISOString().slice(0, 10)).slice(0, 10)
        const descText = extractTag(block, 'AddtlNtryInf') ?? `ISO 20022 ${input.messageType} entry`

        await db
          .insert(bankTransactions)
          .values({
            organizationId: auth.organizationId,
            entityId: input.entityId,
            bankAccountId: bank.id,
            date,
            description: descText,
            reference: ref,
            amountCents: Number.isFinite(cents) ? cents : 0,
            type: indicator === 'DBIT' ? 'Debit' : 'Credit',
            status: 'Unmatched',
            categoryHint: `ISO20022:${input.messageType}`,
          })
          .onConflictDoNothing()
        importedTxCount += 1
      }
    }
  }

  const [saved] = await db
    .insert(iso20022Messages)
    .values({
      organizationId: auth.organizationId,
      entityId: input.entityId,
      messageType: input.messageType,
      direction: 'Inbound',
      messageId: msgId,
      status: 'Imported',
      xmlPayload: input.xmlPayload,
      parsedSummary: { entryCount: entries.length, importedTxCount },
      validationErrors: [],
    })
    .returning()

  await recordAuditEvent(db, {
    organizationId: auth.organizationId,
    entityId: input.entityId,
    actorUserId: auth.userId,
    actorName: auth.name,
    actorRole: auth.roleKey,
    action: 'ISO20022_IMPORTED',
    module: 'banking',
    recordType: 'Iso20022Message',
    recordId: saved.id,
    correlationId: auth.correlationId,
    summary: `Imported ISO 20022 ${input.messageType} (${msgId}) with ${entries.length} entry/entries.`,
  })

  return saved
}

export async function generatePain001Draft(
  db: OtzarDatabase,
  auth: AuthContext,
  input: {
    entityId: string
    debtorName: string
    creditorName: string
    creditorIban: string
    amountCents: number
    currency: string
    endToEndId: string
  },
) {
  const msgId = `PAIN001-${Date.now()}`
  const amountDecimal = (input.amountCents / 100).toFixed(2)
  const xmlPayload = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${escapeXml(msgId)}</MsgId>
      <CreDtTm>${new Date().toISOString()}</CreDtTm>
      <NbOfTxs>1</NbOfTxs>
      <InitgPty><Nm>${escapeXml(input.debtorName)}</Nm></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${escapeXml(msgId)}-PMT1</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <CdtTrfTxInf>
        <PmtId><EndToEndId>${escapeXml(input.endToEndId)}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="${escapeXml(input.currency)}">${amountDecimal}</InstdAmt></Amt>
        <Cdtr><Nm>${escapeXml(input.creditorName)}</Nm></Cdtr>
        <CdtrAcct><Id><IBAN>${escapeXml(input.creditorIban)}</IBAN></Id></CdtrAcct>
      </CdtTrfTxInf>
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>`

  const [saved] = await db
    .insert(iso20022Messages)
    .values({
      organizationId: auth.organizationId,
      entityId: input.entityId,
      messageType: 'pain.001',
      direction: 'OutboundDraft',
      messageId: msgId,
      status: 'DraftProposal',
      xmlPayload,
      parsedSummary: {
        creditorName: input.creditorName,
        amountCents: input.amountCents,
        currency: input.currency,
        notice: 'Draft proposal only — requires human approval before bank submission.',
      },
      validationErrors: [],
    })
    .returning()

  await recordAuditEvent(db, {
    organizationId: auth.organizationId,
    entityId: input.entityId,
    actorUserId: auth.userId,
    actorName: auth.name,
    actorRole: auth.roleKey,
    action: 'ISO20022_PAIN001_DRAFT_CREATED',
    module: 'kesafor',
    recordType: 'Iso20022Message',
    recordId: saved.id,
    correlationId: auth.correlationId,
    summary: `Generated pain.001 draft proposal ${msgId} for ${input.creditorName} (${amountDecimal} ${input.currency}).`,
  })

  return saved
}

export async function listIso20022Messages(db: OtzarDatabase, organizationId: string) {
  return db
    .select()
    .from(iso20022Messages)
    .where(eq(iso20022Messages.organizationId, organizationId))
    .orderBy(desc(iso20022Messages.createdAt))
}
