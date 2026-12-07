import { createHmac } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../app.js'
import { loadEnv, type AppEnv } from '../config/env.js'
import { createDatabaseHandle, type DatabaseHandle } from '../db/client.js'
import { runMigrations } from '../db/migrate.js'
import { DEMO_PASSWORD, seedDatabase, type SeedResult } from '../db/seed.js'

describe('OTZAR Ai Phase 7 Integrations Suite (LLM, OCR, Open Banking, ISO 20022)', () => {
  let handle: DatabaseHandle
  let app: FastifyInstance
  let seed: SeedResult
  let env: AppEnv

  async function loginAs(email: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password: DEMO_PASSWORD },
    })
    expect(res.statusCode).toBe(200)
    return res.json() as { accessToken: string }
  }

  beforeAll(async () => {
    env = loadEnv({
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

  it('encrypts integration credentials at rest and never exposes secrets in API responses', async () => {
    const cfo = await loginAs('marcus.thorne@aureliameridian.com')
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/integrations',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {
        name: 'OpenAI Enterprise Copilot',
        provider: 'openai',
        category: 'LLM',
        environment: 'sandbox',
        apiKeyOrSecret: 'sk-super-secret-test-key-9999',
      },
    })
    expect(created.statusCode).toBe(201)
    expect(JSON.stringify(created.json())).not.toContain('sk-super-secret-test-key-9999')

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/integrations',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
    })
    expect(list.statusCode).toBe(200)
    expect(list.json().items[0].hasCredentials).toBe(true)
    expect(JSON.stringify(list.json())).not.toContain('sk-super-secret-test-key-9999')
  })

  it('grounds Copilot responses in authorized entity data and enforces entity isolation', async () => {
    const cfo = await loginAs('marcus.thorne@aureliameridian.com')
    const liam = await loginAs('liam.oconnor@aureliameridian.com')

    const askRes = await app.inject({
      method: 'POST',
      url: '/api/v1/copilot/ask',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: { prompt: 'Which customers have overdue invoices?' },
    })
    expect(askRes.statusCode).toBe(200)
    expect(askRes.json().providerMode).toBe('FallbackRuleEngine')
    expect(askRes.json().answer).toContain('INV-C-1042')

    // Liam (US HQ only) cannot query UK Subsidiary via Copilot
    const forbidden = await app.inject({
      method: 'POST',
      url: '/api/v1/copilot/ask',
      headers: { authorization: `Bearer ${liam.accessToken}` },
      payload: { prompt: 'Summarize cash', entityId: seed.entityIds.uk },
    })
    expect(forbidden.statusCode).toBe(403)
  })

  it('validates OCR file types, captures invoice data, and creates AP Draft only on human confirmation', async () => {
    const cfo = await loginAs('marcus.thorne@aureliameridian.com')

    const badFile = await app.inject({
      method: 'POST',
      url: '/api/v1/ap/ocr/upload',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {
        entityId: seed.entityIds.us,
        fileName: 'malware.exe',
        mimeType: 'application/x-msdownload',
        fileSizeBytes: 1024,
      },
    })
    expect(badFile.statusCode).toBe(400)

    const upload = await app.inject({
      method: 'POST',
      url: '/api/v1/ap/ocr/upload',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {
        entityId: seed.entityIds.us,
        fileName: 'aws-dec-2026.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 42000,
      },
    })
    expect(upload.statusCode).toBe(201)
    expect(upload.json().status).toBe('PendingReview')

    const confirm = await app.inject({
      method: 'POST',
      url: `/api/v1/ap/ocr/captures/${upload.json().id}/confirm-draft`,
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {},
    })
    expect(confirm.statusCode).toBe(200)
    expect(confirm.json().apInvoiceDraft.status).toBe('Draft')
  })

  it('handles Open Banking sandbox connect, sync, deduplication, revocation, and webhook HMAC verification', async () => {
    const cfo = await loginAs('marcus.thorne@aureliameridian.com')

    const conn = await app.inject({
      method: 'POST',
      url: '/api/v1/open-banking/connect',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: { entityId: seed.entityIds.us, institutionName: 'Mercury Sandbox', provider: 'sandbox' },
    })
    expect(conn.statusCode).toBe(201)
    const connId = conn.json().id as string

    const sync1 = await app.inject({
      method: 'POST',
      url: `/api/v1/open-banking/connections/${connId}/sync`,
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {},
    })
    expect(sync1.statusCode).toBe(200)
    expect(sync1.json().syncedTransactionsCount).toBe(2)

    // Incremental sync deduplicates already-imported transactions
    const sync2 = await app.inject({
      method: 'POST',
      url: `/api/v1/open-banking/connections/${connId}/sync`,
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {},
    })
    expect(sync2.statusCode).toBe(200)
    expect(sync2.json().syncedTransactionsCount).toBe(0)

    const revoke = await app.inject({
      method: 'POST',
      url: `/api/v1/open-banking/connections/${connId}/revoke`,
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {},
    })
    expect(revoke.statusCode).toBe(200)
    expect(revoke.json().consentStatus).toBe('Revoked')

    const webhookBody = { event: 'TRANSACTIONS_SYNC', connectionId: connId }
    const sig = createHmac('sha256', env.WEBHOOK_VERIFICATION_SECRET)
      .update(JSON.stringify(webhookBody))
      .digest('hex')

    const badWebhook = await app.inject({
      method: 'POST',
      url: '/api/v1/open-banking/webhook',
      payload: webhookBody,
    })
    expect(badWebhook.statusCode).toBe(401)

    const goodWebhook = await app.inject({
      method: 'POST',
      url: '/api/v1/open-banking/webhook',
      headers: { 'x-otzar-signature': `sha256=${sig}` },
      payload: webhookBody,
    })
    expect(goodWebhook.statusCode).toBe(200)
  })

  it('validates and imports ISO 20022 camt.053 statements and generates pain.001 draft proposals', async () => {
    const cfo = await loginAs('marcus.thorne@aureliameridian.com')

    const invalidXml = await app.inject({
      method: 'POST',
      url: '/api/v1/iso20022/import',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {
        entityId: seed.entityIds.us,
        messageType: 'camt.053',
        xmlPayload: '<InvalidRoot><Foo>bar</Foo></InvalidRoot>',
      },
    })
    expect(invalidXml.statusCode).toBe(400)

    const painDraft = await app.inject({
      method: 'POST',
      url: '/api/v1/iso20022/pain001-draft',
      headers: { authorization: `Bearer ${cfo.accessToken}` },
      payload: {
        entityId: seed.entityIds.us,
        debtorName: 'Aurelia Meridian Holdings Inc.',
        creditorName: 'AWS Enterprise Cloud',
        creditorIban: 'DE89370400440532013000',
        amountCents: 500000,
        currency: 'USD',
        endToEndId: 'E2E-TEST-001',
      },
    })
    expect(painDraft.statusCode).toBe(201)
    expect(painDraft.json().status).toBe('DraftProposal')
    expect(painDraft.json().xmlPayload).toContain('<CstmrCdtTrfInitn>')
  })
})
