import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiClientError, apiRequest, loadApiSession, saveApiSession } from '../services/apiClient'
import { otzarApi } from '../services/api/otzarApi'

describe('Frontend API Client & Token Refresh Flow', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it('attaches Bearer token and entity header on authenticated requests', async () => {
    saveApiSession({
      accessToken: 'acc-tok-1',
      refreshToken: 'ref-tok-1',
      user: {
        id: 'u1',
        organizationId: 'org1',
        defaultEntityId: 'ent1',
        name: 'Marcus Thorne',
        email: 'marcus.thorne@aureliameridian.com',
        title: 'CFO',
        department: 'Finance',
      },
    })

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [] }), { status: 200 }),
    )

    await apiRequest('/api/v1/gl/accounts', { entityId: 'ent-us-1' })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0]
    const headers = init?.headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer acc-tok-1')
    expect(headers['X-Entity-Id']).toBe('ent-us-1')
  })

  it('rotates refresh token automatically on 401 and retries request', async () => {
    saveApiSession({
      accessToken: 'expired-token',
      refreshToken: 'valid-refresh',
      user: {
        id: 'u1',
        organizationId: 'org1',
        defaultEntityId: 'ent1',
        name: 'Marcus Thorne',
        email: 'marcus.thorne@aureliameridian.com',
        title: 'CFO',
        department: 'Finance',
      },
    })

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Expired' } }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: 'new-acc-2', refreshToken: 'new-ref-2' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ valid: true, checkedCount: 5 }), { status: 200 }))

    const result = await otzarApi.governance.verifyAuditChain()
    expect(result.valid).toBe(true)
    expect(result.checkedCount).toBe(5)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(loadApiSession()?.accessToken).toBe('new-acc-2')
    expect(loadApiSession()?.refreshToken).toBe('new-ref-2')
  })

  it('surfaces structured ApiClientError on server error responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 'FORBIDDEN',
            message: 'Role auditor lacks write permission.',
            correlationId: 'corr-123',
          },
        }),
        { status: 403 },
      ),
    )

    let caught: unknown
    try {
      await apiRequest('/api/v1/gl/accounts', { method: 'POST', body: {} })
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(ApiClientError)
    const apiErr = caught as ApiClientError
    expect(apiErr.status).toBe(403)
    expect(apiErr.code).toBe('FORBIDDEN')
    expect(apiErr.correlationId).toBe('corr-123')
  })
})
