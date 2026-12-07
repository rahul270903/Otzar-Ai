import { and, desc, eq, inArray } from 'drizzle-orm'
import type { AppEnv } from '../config/env.js'
import type { OtzarDatabase } from '../db/client.js'
import {
  accounts,
  aiCopilotMessages,
  aiRecommendations,
  approvalRequests,
  bankAccounts,
  customerInvoices,
  legalEntities,
  supplierInvoices,
} from '../db/schema.js'
import { ApiHttpError, type AuthContext } from '../middleware/authContext.js'
import { recordAuditEvent } from './auditService.js'

export interface GroundedFinancialContext {
  organizationId: string
  asOfDate: string
  entityNames: string[]
  currency: string
  totalCashCents: number
  assetsCents: number
  liabilitiesCents: number
  revenueCents: number
  expenseCents: number
  netIncomeCents: number
  openPayablesCents: number
  openReceivablesCents: number
  overdueReceivables: Array<{ invoiceNumber: string; amountDueCents: number; dueDate: string }>
  topExpenses: Array<{ code: string; name: string; balanceCents: number }>
  pendingApprovalsCount: number
  flaggedAnomaliesCount: number
  sourceRefs: string[]
}

export interface CopilotResponse {
  answer: string
  providerMode: 'LiveLLM' | 'FallbackRuleEngine'
  model: string
  supportingFigures: Array<{ label: string; value: string }>
  sourceRefs: string[]
  followUpQuestions: string[]
  limitationNotice?: string
}

export async function retrieveAuthorizedFinancialContext(
  db: OtzarDatabase,
  auth: AuthContext,
  requestedEntityId?: string,
): Promise<GroundedFinancialContext> {
  const scope = requestedEntityId ? [requestedEntityId] : auth.allowedEntityIds
  if (requestedEntityId && !auth.allowedEntityIds.includes(requestedEntityId)) {
    throw new ApiHttpError(403, 'ENTITY_SCOPE_FORBIDDEN', 'Requested entity is outside your authorized scope.')
  }

  const entityConds = [eq(legalEntities.organizationId, auth.organizationId)]
  const accConds = [eq(accounts.organizationId, auth.organizationId)]
  const bankConds = [eq(bankAccounts.organizationId, auth.organizationId)]
  const apConds = [eq(supplierInvoices.organizationId, auth.organizationId)]
  const arConds = [eq(customerInvoices.organizationId, auth.organizationId)]
  const aiConds = [eq(aiRecommendations.organizationId, auth.organizationId)]
  const appConds = [eq(approvalRequests.organizationId, auth.organizationId)]

  if (scope.length > 0) {
    entityConds.push(inArray(legalEntities.id, scope))
    accConds.push(inArray(accounts.entityId, scope))
    bankConds.push(inArray(bankAccounts.entityId, scope))
    apConds.push(inArray(supplierInvoices.entityId, scope))
    arConds.push(inArray(customerInvoices.entityId, scope))
    aiConds.push(inArray(aiRecommendations.entityId, scope))
    appConds.push(inArray(approvalRequests.entityId, scope))
  }

  const [entities, accRows, bankRows, apRows, arRows, aiRows, appRows] = await Promise.all([
    db.select().from(legalEntities).where(and(...entityConds)),
    db.select().from(accounts).where(and(...accConds)),
    db.select().from(bankAccounts).where(and(...bankConds)),
    db.select().from(supplierInvoices).where(and(...apConds)),
    db.select().from(customerInvoices).where(and(...arConds)),
    db.select().from(aiRecommendations).where(and(...aiConds)),
    db.select().from(approvalRequests).where(and(...appConds)),
  ])

  const sumType = (t: string) => accRows.filter((a) => a.type === t).reduce((s, a) => s + a.balanceCents, 0)
  const revenueCents = sumType('Revenue')
  const expenseCents = sumType('Expense')
  const overdueAr = arRows
    .filter((i) => i.status === 'Overdue')
    .map((i) => ({
      invoiceNumber: i.invoiceNumber,
      amountDueCents: Math.max(0, i.totalCents - i.receivedCents),
      dueDate: i.dueDate,
    }))

  const topExpenses = accRows
    .filter((a) => a.type === 'Expense')
    .sort((a, b) => b.balanceCents - a.balanceCents)
    .slice(0, 3)
    .map((a) => ({ code: a.code, name: a.name, balanceCents: a.balanceCents }))

  return {
    organizationId: auth.organizationId,
    asOfDate: new Date().toISOString().slice(0, 10),
    entityNames: entities.map((e) => e.name),
    currency: entities[0]?.baseCurrency ?? 'USD',
    totalCashCents: bankRows.reduce((s, b) => s + b.bankBalanceCents, 0),
    assetsCents: sumType('Asset'),
    liabilitiesCents: sumType('Liability'),
    revenueCents,
    expenseCents,
    netIncomeCents: revenueCents - expenseCents,
    openPayablesCents: apRows
      .filter((i) => !['Paid', 'Rejected', 'Draft'].includes(i.status))
      .reduce((s, i) => s + Math.max(0, i.totalCents - i.paidCents), 0),
    openReceivablesCents: arRows
      .filter((i) => !['Paid', 'Draft'].includes(i.status))
      .reduce((s, i) => s + Math.max(0, i.totalCents - i.receivedCents), 0),
    overdueReceivables: overdueAr,
    topExpenses,
    pendingApprovalsCount: appRows.filter((a) => a.status === 'Pending').length,
    flaggedAnomaliesCount: aiRows.filter((r) => r.status === 'PendingReview').length,
    sourceRefs: [
      ...bankRows.map((b) => b.name),
      ...overdueAr.map((o) => o.invoiceNumber),
      ...topExpenses.map((e) => `GL-${e.code}`),
    ].slice(0, 8),
  }
}

function fmtUsd(cents: number, currency = 'USD'): string {
  return `${currency} ${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function buildFallbackResponse(prompt: string, ctx: GroundedFinancialContext): CopilotResponse {
  const q = prompt.toLowerCase()
  let answer = ''

  if (q.includes('overdue') || q.includes('receivable') || q.includes('customer')) {
    answer =
      ctx.overdueReceivables.length > 0
        ? `There are ${ctx.overdueReceivables.length} overdue customer invoice(s): ${ctx.overdueReceivables
            .map((o) => `${o.invoiceNumber} (${fmtUsd(o.amountDueCents, ctx.currency)}, due ${o.dueDate})`)
            .join('; ')}. Total open AR is ${fmtUsd(ctx.openReceivablesCents, ctx.currency)}.`
        : `No overdue customer invoices were found in your authorized scope (${ctx.entityNames.join(', ')}).`
  } else if (q.includes('expense') || q.includes('cost')) {
    answer =
      ctx.topExpenses.length > 0
        ? `Largest expense accounts as of ${ctx.asOfDate}: ${ctx.topExpenses
            .map((e) => `${e.code} ${e.name} (${fmtUsd(e.balanceCents, ctx.currency)})`)
            .join('; ')}. Total expenses: ${fmtUsd(ctx.expenseCents, ctx.currency)}.`
        : 'No expense account balances are available for the selected scope.'
  } else {
    answer = `Financial Position Summary (${ctx.entityNames.join(', ')}) as of ${ctx.asOfDate}: Total Cash ${fmtUsd(
      ctx.totalCashCents,
      ctx.currency,
    )}, Revenue ${fmtUsd(ctx.revenueCents, ctx.currency)}, Expenses ${fmtUsd(
      ctx.expenseCents,
      ctx.currency,
    )}, Net Income ${fmtUsd(ctx.netIncomeCents, ctx.currency)}. Open AP: ${fmtUsd(
      ctx.openPayablesCents,
      ctx.currency,
    )}, Open AR: ${fmtUsd(ctx.openReceivablesCents, ctx.currency)}. Pending approvals: ${ctx.pendingApprovalsCount}; flagged AI anomalies: ${ctx.flaggedAnomaliesCount}.`
  }

  return {
    answer,
    providerMode: 'FallbackRuleEngine',
    model: 'otzar-deterministic-fallback-v1',
    supportingFigures: [
      { label: 'Total Cash', value: fmtUsd(ctx.totalCashCents, ctx.currency) },
      { label: 'Net Income', value: fmtUsd(ctx.netIncomeCents, ctx.currency) },
      { label: 'Open AP', value: fmtUsd(ctx.openPayablesCents, ctx.currency) },
      { label: 'Open AR', value: fmtUsd(ctx.openReceivablesCents, ctx.currency) },
    ],
    sourceRefs: ctx.sourceRefs,
    followUpQuestions: [
      'Which customers have overdue invoices?',
      'Identify our largest expenses.',
      'Summarize pending governance approvals.',
    ],
    limitationNotice:
      'Generated by OTZAR deterministic fallback engine (no live LLM API key configured). All figures are grounded in authorized PostgreSQL records.',
  }
}

export async function askCopilot(
  db: OtzarDatabase,
  env: AppEnv,
  auth: AuthContext,
  input: { prompt: string; entityId?: string },
): Promise<CopilotResponse> {
  const ctx = await retrieveAuthorizedFinancialContext(db, auth, input.entityId)

  let response: CopilotResponse
  if (env.LLM_PROVIDER !== 'fallback' && env.LLM_API_KEY) {
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 12000)
      const apiRes = await fetch(`${env.LLM_BASE_URL.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.LLM_API_KEY}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: env.LLM_MODEL,
          max_tokens: env.LLM_MAX_TOKENS,
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content:
                'You are OTZAR Ai Copilot. Answer strictly using the provided JSON financial context. Never invent figures. Never claim to execute postings, payments, or permission changes.',
            },
            {
              role: 'user',
              content: `Authorized Context:\n${JSON.stringify(ctx)}\n\nQuestion: ${input.prompt}`,
            },
          ],
        }),
      })
      clearTimeout(timeout)
      if (!apiRes.ok) {
        throw new Error(`LLM HTTP ${apiRes.status}`)
      }
      const data = (await apiRes.json()) as {
        choices?: Array<{ message?: { content?: string } }>
      }
      const text = data.choices?.[0]?.message?.content?.trim()
      if (!text) throw new Error('Empty LLM response')
      response = {
        ...buildFallbackResponse(input.prompt, ctx),
        answer: text,
        providerMode: 'LiveLLM',
        model: env.LLM_MODEL,
        limitationNotice: undefined,
      }
    } catch {
      response = buildFallbackResponse(input.prompt, ctx)
      response.limitationNotice =
        'Live LLM provider was unavailable; fell back to OTZAR deterministic grounded engine.'
    }
  } else {
    response = buildFallbackResponse(input.prompt, ctx)
  }

  await db.insert(aiCopilotMessages).values([
    {
      organizationId: auth.organizationId,
      entityId: input.entityId ?? auth.entityId,
      userId: auth.userId,
      role: 'user',
      content: input.prompt,
      providerMode: response.providerMode,
      model: response.model,
      supportingRefs: [],
      followUpQuestions: [],
    },
    {
      organizationId: auth.organizationId,
      entityId: input.entityId ?? auth.entityId,
      userId: auth.userId,
      role: 'assistant',
      content: response.answer,
      providerMode: response.providerMode,
      model: response.model,
      supportingRefs: response.sourceRefs,
      followUpQuestions: response.followUpQuestions,
    },
  ])

  await recordAuditEvent(db, {
    organizationId: auth.organizationId,
    entityId: input.entityId ?? auth.entityId,
    actorUserId: auth.userId,
    actorName: auth.name,
    actorRole: auth.roleKey,
    action: 'COPILOT_QUERY_EXECUTED',
    module: 'ai',
    recordType: 'CopilotSession',
    recordId: auth.userId,
    correlationId: auth.correlationId,
    summary: `Copilot query processed via ${response.providerMode} (${response.model}).`,
    isSimulated: response.providerMode === 'FallbackRuleEngine',
  })

  return response
}

export async function getCopilotHistory(db: OtzarDatabase, auth: AuthContext) {
  return db
    .select()
    .from(aiCopilotMessages)
    .where(and(eq(aiCopilotMessages.organizationId, auth.organizationId), eq(aiCopilotMessages.userId, auth.userId)))
    .orderBy(desc(aiCopilotMessages.createdAt))
    .limit(40)
}
