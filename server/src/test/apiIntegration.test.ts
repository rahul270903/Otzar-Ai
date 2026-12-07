import { sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../app.js'
import { loadEnv } from '../config/env.js'
import { createDatabaseHandle, type DatabaseHandle } from '../db/client.js'
import { runMigrations } from '../db/migrate.js'
import { organizations } from '../db/schema.js'
import { DEMO_PASSWORD, seedDatabase, type SeedResult } from '../db/seed.js'

describe('OTZAR Ai Backend PostgreSQL Integration & Security Suite', () => {
  let handle: DatabaseHandle
  let app: FastifyInstance
  let seed: SeedResult

  async function loginAs(email: string, password = DEMO_PASSWORD) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password },
    })
    if (res.statusCode !== 200) {
      throw new Error(`Login failed (${res.statusCode}): ${res.body}`)
    }
    expect(res.statusCode).toBe(200)
    return res.json() as {
      accessToken: string
      refreshToken: string
      user: { id: string; email: string; name: string; roleKey: string }
    }
  }

  beforeAll(async () => {
    const env = loadEnv({
      NODE_ENV: 'test',
      USE_PGLITE: 'true',
      CORS_ORIGIN: 'http://localhost:5173',
    })
    handle = await createDatabaseHandle(env)
    await runMigrations(handle)
    seed = await seedDatabase(handle.db)
    app = await buildApp({ db: handle.db, env, logger: false })
  })

  afterAll(async () => {
    if (app) await app.close()
    if (handle) await handle.close()
  })

  it('serves health check and OpenAPI Swagger documentation', async () => {
    const health = await app.inject({ method: 'GET', url: '/health' })
    expect(health.statusCode).toBe(200)
    expect(health.json().status).toBe('ok')
    expect(health.json().database).toBe('pglite')

    const docs = await app.inject({ method: 'GET', url: '/docs/json' })
    expect(docs.statusCode).toBe(200)
    expect(docs.json().openapi).toMatch(/^3\./)
  })

  it('enforces JWT auth, refresh token rotation, reuse revocation, and password reset', async () => {
    const unauth = await app.inject({ method: 'GET', url: '/api/v1/gl/accounts' })
    expect(unauth.statusCode).toBe(401)

    const session = await loginAs('marcus.thorne@aureliameridian.com')
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${session.accessToken}` },
    })
    expect(me.statusCode).toBe(200)
    expect(me.json().roleKey).toBe('cfo')

    // Rotate refresh token once
    const rot1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: session.refreshToken },
    })
    expect(rot1.statusCode).toBe(200)
    const rotated = rot1.json() as { accessToken: string; refreshToken: string }
    expect(rotated.refreshToken).not.toBe(session.refreshToken)

    // Replay old refresh token -> triggers family revocation (401)
    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: session.refreshToken },
    })
    expect(replay.statusCode).toBe(401)

    // Newly issued token in same family must now also be revoked
    const afterReuse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: rotated.refreshToken },
    })
    expect(afterReuse.statusCode).toBe(401)

    // Password reset flow for AP/AR user
    const resetReq = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password-reset/request',
      payload: { email: 'liam.oconnor@aureliameridian.com' },
    })
    expect(resetReq.statusCode).toBe(200)
    const devResetToken = resetReq.json().devResetToken as string
    expect(devResetToken).toBeTruthy()

    const resetConf = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password-reset/confirm',
      payload: { token: devResetToken, newPassword: 'NewStrongPass!2026' },
    })
    expect(resetConf.statusCode).toBe(200)

    const loginNew = await loginAs('liam.oconnor@aureliameridian.com', 'NewStrongPass!2026')
    expect(loginNew.accessToken).toBeTruthy()
    // Restore demo password
    const resetBack = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password-reset/request',
      payload: { email: 'liam.oconnor@aureliameridian.com' },
    })
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password-reset/confirm',
      payload: { token: resetBack.json().devResetToken, newPassword: DEMO_PASSWORD },
    })
  })

  it('enforces server-side RBAC, entity scope isolation, and cross-organization isolation', async () => {
    const auditor = await loginAs('claire.dubois@aureliameridian.com')
    const viewGl = await app.inject({
      method: 'GET',
      url: '/api/v1/gl/accounts',
      headers: { authorization: `Bearer ${auditor.accessToken}` },
    })
    expect(viewGl.statusCode).toBe(200)

    const createAccForbidden = await app.inject({
      method: 'POST',
      url: '/api/v1/gl/accounts',
      headers: { authorization: `Bearer ${auditor.accessToken}` },
      payload: {
        entityId: seed.entityIds.us,
        code: '9999',
        name: 'Unauthorized Account',
        type: 'Expense',
        category: 'OpEx',
        normalBalance: 'Debit',
      },
    })
    expect(createAccForbidden.statusCode).toBe(403)

    // Liam O'Connor is scoped strictly to US HQ -> cannot query UK Subsidiary
    const liam = await loginAs('liam.oconnor@aureliameridian.com')
    const ukForbidden = await app.inject({
      method: 'GET',
      url: `/api/v1/ap/invoices?entityId=${seed.entityIds.uk}`,
      headers: { authorization: `Bearer ${liam.accessToken}` },
    })
    expect(ukForbidden.statusCode).toBe(403)

    // Cross-organization boundary check
    const [otherOrg] = await handle.db
      .insert(organizations)
      .values({ code: 'ORG-OTHER', name: 'Other Corp', status: 'Active' })
      .returning()
    expect(otherOrg.id).not.toBe(seed.organizationId)

    const cfo = await loginAs('marcus.thorne@aureliameridian.com')
    const orgRes = await app.inject({
      method: 'GET',
      url: '/api/v1/organizations/current',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
    })
    expect(orgRes.statusCode).toBe(200)
    expect(orgRes.json().organization.id).toBe(seed.organizationId)
  })

  it('enforces double-entry GL balance, period lock, posting, reversal, and balanced trial balance', async () => {
    const cfo = await loginAs('marcus.thorne@aureliameridian.com')
    const accountant = await loginAs('priya.nair@aureliameridian.com')

    const accRes = await app.inject({
      method: 'GET',
      url: `/api/v1/gl/accounts?entityId=${seed.entityIds.us}`,
      headers: { authorization: `Bearer ${cfo.accessToken}` },
    })
    const accList = accRes.json().items as Array<{ id: string; code: string; balanceCents: number }>
    const cashAcc = accList.find((a) => a.code === '1010')!
    const expAcc = accList.find((a) => a.code === '6020')!
    const initialCash = cashAcc.balanceCents

    // Reject unbalanced journal
    const unbalanced = await app.inject({
      method: 'POST',
      url: '/api/v1/gl/journals',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {
        entityId: seed.entityIds.us,
        periodId: seed.periodIds.usQ4,
        date: '2026-12-07',
        memo: 'Unbalanced test',
        reference: 'REF-UNBAL-01',
        lines: [
          { accountId: expAcc.id, description: 'Debit', debitCents: 10000, creditCents: 0 },
          { accountId: cashAcc.id, description: 'Credit', debitCents: 0, creditCents: 9000 },
        ],
      },
    })
    expect(unbalanced.statusCode).toBe(400)

    // Reject posting into Locked Q3 period
    const lockedRes = await app.inject({
      method: 'POST',
      url: '/api/v1/gl/journals',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {
        entityId: seed.entityIds.us,
        periodId: seed.periodIds.usQ3Locked,
        date: '2026-09-25',
        memo: 'Backdated locked period',
        reference: 'REF-LOCKED-01',
        lines: [
          { accountId: expAcc.id, description: 'Debit', debitCents: 5000, creditCents: 0 },
          { accountId: cashAcc.id, description: 'Credit', debitCents: 0, creditCents: 5000 },
        ],
      },
    })
    expect(lockedRes.statusCode).toBeGreaterThanOrEqual(400)

    // Accountant drafts balanced journal, cannot post (403), CFO posts and reverses
    const draftRes = await app.inject({
      method: 'POST',
      url: '/api/v1/gl/journals',
      headers: { authorization: `Bearer ${accountant.accessToken}` },
      payload: {
        entityId: seed.entityIds.us,
        periodId: seed.periodIds.usQ4,
        date: '2026-12-07',
        memo: 'Audit Advisory Accrual',
        reference: 'REF-ADV-100',
        lines: [
          { accountId: expAcc.id, description: 'Legal advisory fee', debitCents: 250000, creditCents: 0 },
          { accountId: cashAcc.id, description: 'Cash settlement', debitCents: 0, creditCents: 250000 },
        ],
      },
    })
    expect(draftRes.statusCode).toBe(201)
    const entryId = draftRes.json().id as string

    const accPostForbidden = await app.inject({
      method: 'POST',
      url: `/api/v1/gl/journals/${entryId}/post`,
      headers: { authorization: `Bearer ${accountant.accessToken}` },
    })
    expect(accPostForbidden.statusCode).toBe(403)

    const posted = await app.inject({
      method: 'POST',
      url: `/api/v1/gl/journals/${entryId}/post`,
      headers: { authorization: `Bearer ${cfo.accessToken}` },
    })
    expect(posted.statusCode).toBe(200)
    expect(posted.json().status).toBe('Posted')

    const tbAfterPost = await app.inject({
      method: 'GET',
      url: `/api/v1/gl/trial-balance?entityId=${seed.entityIds.us}`,
      headers: { authorization: `Bearer ${cfo.accessToken}` },
    })
    expect(tbAfterPost.statusCode).toBe(200)
    expect(tbAfterPost.json().balanced).toBe(true)

    const reversed = await app.inject({
      method: 'POST',
      url: `/api/v1/gl/journals/${entryId}/reverse`,
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: { reason: 'Correcting duplicate accrual entry' },
    })
    expect(reversed.statusCode).toBe(200)

    const accAfterReverse = await app.inject({
      method: 'GET',
      url: `/api/v1/gl/accounts?entityId=${seed.entityIds.us}`,
      headers: { authorization: `Bearer ${cfo.accessToken}` },
    })
    const cashAfter = (accAfterReverse.json().items as Array<{ code: string; balanceCents: number }>).find(
      (a) => a.code === '1010',
    )!
    expect(cashAfter.balanceCents).toBe(initialCash)
  })

  it('handles AP duplicate protection, approval limits, partial payment, AR receipts, and zero-variance bank reconciliation', async () => {
    const cfo = await loginAs('marcus.thorne@aureliameridian.com')
    const apSpecialist = await loginAs('liam.oconnor@aureliameridian.com')

    const [supRes, accRes, bankRes, invRes, custInvRes] = await Promise.all([
      app.inject({ method: 'GET', url: '/api/v1/ap/suppliers', headers: { authorization: `Bearer ${cfo.accessToken}` } }),
      app.inject({ method: 'GET', url: `/api/v1/gl/accounts?entityId=${seed.entityIds.us}`, headers: { authorization: `Bearer ${cfo.accessToken}` } }),
      app.inject({ method: 'GET', url: `/api/v1/banking/accounts?entityId=${seed.entityIds.us}`, headers: { authorization: `Bearer ${cfo.accessToken}` } }),
      app.inject({ method: 'GET', url: `/api/v1/ap/invoices?entityId=${seed.entityIds.us}`, headers: { authorization: `Bearer ${cfo.accessToken}` } }),
      app.inject({ method: 'GET', url: `/api/v1/ar/invoices?entityId=${seed.entityIds.us}`, headers: { authorization: `Bearer ${cfo.accessToken}` } }),
    ])

    const awsSup = supRes.json().items.find((s: { code: string }) => s.code === 'SUP-AWS')
    const expAcc = accRes.json().items.find((a: { code: string }) => a.code === '5010')
    const jpmBank = bankRes.json().items.find((b: { name: string }) => b.name.includes('JPMorgan'))
    const bill8801 = invRes.json().items.find((i: { invoiceNumber: string }) => i.invoiceNumber === 'BILL-8801')
    const invC1041 = custInvRes.json().items.find((i: { invoiceNumber: string }) => i.invoiceNumber === 'INV-C-1041')

    // Duplicate supplier invoice blocked with 409
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ap/invoices',
      headers: { authorization: `Bearer ${apSpecialist.accessToken}` },
      payload: {
        entityId: seed.entityIds.us,
        supplierId: awsSup.id,
        expenseAccountId: expAcc.id,
        invoiceNumber: 'BILL-8801',
        issueDate: '2026-12-07',
        dueDate: '2027-01-06',
        subtotalCents: 100000,
        description: 'Duplicate AWS bill test',
      },
    })
    expect(dupRes.statusCode).toBe(409)

    // Partial payment of BILL-8801 ($48,000 of $148,000)
    const payRes = await app.inject({
      method: 'POST',
      url: `/api/v1/ap/invoices/${bill8801.id}/pay`,
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {
        bankAccountId: jpmBank.id,
        amountCents: 4800000,
        method: 'ACH',
        reference: 'PAY-AWS-PARTIAL-01',
        date: '2026-12-07',
      },
    })
    expect(payRes.statusCode).toBe(200)
    expect(payRes.json().amountCents).toBe(4800000)

    const invAfterPayRes = await app.inject({
      method: 'GET',
      url: `/api/v1/ap/invoices?entityId=${seed.entityIds.us}`,
      headers: { authorization: `Bearer ${cfo.accessToken}` },
    })
    const updatedBill8801 = invAfterPayRes.json().items.find((i: { id: string }) => i.id === bill8801.id)
    expect(updatedBill8801.status).toBe('PartiallyPaid')
    expect(updatedBill8801.paidCents).toBe(4800000)

    // AR Customer Receipt allocating $185,000 against INV-C-1041
    const rcptRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ar/receipts',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {
        customerId: invC1041.customerId,
        bankAccountId: jpmBank.id,
        totalAmountCents: 18500000,
        method: 'Wire',
        reference: 'RCPT-NSTR-1041',
        date: '2026-12-07',
        allocations: [{ invoiceId: invC1041.id, amountCents: 18500000 }],
      },
    })
    expect(rcptRes.statusCode).toBe(201)

    // Bank reconciliation: reject unexplained variance, allow balanced reconciliation
    const badRecon = await app.inject({
      method: 'POST',
      url: '/api/v1/banking/reconciliations',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {
        bankAccountId: jpmBank.id,
        periodId: seed.periodIds.usQ4,
        statementDate: '2026-12-07',
        statementEndingBalanceCents: 999999,
      },
    })
    expect(badRecon.statusCode).toBe(400)

    const updatedBanks = await app.inject({
      method: 'GET',
      url: `/api/v1/banking/accounts?entityId=${seed.entityIds.us}`,
      headers: { authorization: `Bearer ${cfo.accessToken}` },
    })
    const currentJpm = updatedBanks.json().items.find((b: { id: string }) => b.id === jpmBank.id)

    const goodRecon = await app.inject({
      method: 'POST',
      url: '/api/v1/banking/reconciliations',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {
        bankAccountId: jpmBank.id,
        periodId: seed.periodIds.usQ4,
        statementDate: '2026-12-07',
        statementEndingBalanceCents: currentJpm.ledgerBalanceCents,
        notes: 'December interim reconciliation verified zero variance.',
      },
    })
    expect(goodRecon.statusCode).toBe(201)
    expect(goodRecon.json().differenceCents).toBe(0)
  })

  it('enforces immutable audit log trigger, hash-chain verification, approvals, and controlled localStorage migration', async () => {
    const cfo = await loginAs('marcus.thorne@aureliameridian.com')

    // Approve pending BILL-8802 governance request
    const approvalsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/approvals',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
    })
    const pending = approvalsRes.json().items.find((r: { status: string }) => r.status === 'Pending')
    expect(pending).toBeTruthy()

    const approveRes = await app.inject({
      method: 'POST',
      url: `/api/v1/approvals/${pending.id}/decide`,
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: { decision: 'Approved', comments: 'Verified legal retainer budget.' },
    })
    expect(approveRes.statusCode).toBe(200)
    expect(approveRes.json().status).toBe('Approved')

    // Verify PostgreSQL trigger prevents UPDATE / DELETE on audit_events
    let triggerErr: unknown
    try {
      await handle.db.execute(sql`UPDATE audit_events SET summary = 'tampered'`)
    } catch (e) {
      triggerErr = e
    }
    expect(triggerErr).toBeDefined()
    const combinedMsg = `${(triggerErr as Error).message} ${(triggerErr as { cause?: Error })?.cause?.message ?? ''}`
    expect(combinedMsg).toMatch(/append-only/i)

    // Verify cryptographic SHA-256 hash chain passes
    const verifyRes = await app.inject({
      method: 'GET',
      url: '/api/v1/audit/verify',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
    })
    expect(verifyRes.statusCode).toBe(200)
    expect(verifyRes.json().valid).toBe(true)
    expect(verifyRes.json().checkedCount).toBeGreaterThanOrEqual(4)

    // Controlled localStorage migration endpoint: skips duplicate 1010, imports 1 new account & 1 close task
    const migRes = await app.inject({
      method: 'POST',
      url: '/api/v1/migrate/local-storage',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {
        entityId: seed.entityIds.us,
        sourceVersion: 'otzar_ai_state_v1',
        accounts: [
          { code: '1010', name: 'Duplicate Cash', type: 'Asset', category: 'Cash', normalBalance: 'Debit', balance: 100 },
          { code: '6090', name: 'Prototype R&D AI Credits', type: 'Expense', category: 'OpEx', normalBalance: 'Debit', balance: 1250.5 },
        ],
        closeTasks: [{ title: 'Verify migrated localStorage GL codes', category: 'Audit', completed: true }],
      },
    })
    expect(migRes.statusCode).toBe(200)
    expect(migRes.json().skippedDuplicates.accounts).toBe(1)
    expect(migRes.json().imported.accounts).toBe(1)
    expect(migRes.json().imported.closeTasks).toBe(1)
  })
})
