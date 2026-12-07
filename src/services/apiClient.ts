export class ApiClientError extends Error {
  status: number
  code: string
  correlationId?: string

  constructor(status: number, code: string, message: string, correlationId?: string) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.code = code
    this.correlationId = correlationId
  }
}

export interface ApiSessionUser {
  id: string
  organizationId: string
  defaultEntityId: string | null
  name: string
  email: string
  title: string
  department: string
}

export interface ApiSessionState {
  accessToken: string
  refreshToken: string
  user: ApiSessionUser
  roleKey?: string
  allowedEntityIds?: string[]
  permissions?: string[]
}

const SESSION_STORAGE_KEY = 'otzar_api_session_v1'

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL as string | undefined
  if (configured && configured.trim().length > 0) {
    return configured.replace(/\/+$/, '')
  }
  return 'http://localhost:4000'
}

export function loadApiSession(): ApiSessionState | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as ApiSessionState) : null
  } catch {
    return null
  }
}

export function saveApiSession(session: ApiSessionState | null): void {
  try {
    if (!session) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY)
    } else {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session))
    }
  } catch {
    // Ignore storage quota / SSR errors
  }
}

let refreshInFlight: Promise<string | null> | null = null

async function attemptTokenRefresh(baseUrl: string): Promise<string | null> {
  const session = loadApiSession()
  if (!session?.refreshToken) return null

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ refreshToken: session.refreshToken }),
        })
        if (!res.ok) {
          saveApiSession(null)
          return null
        }
        const data = (await res.json()) as { accessToken: string; refreshToken: string }
        saveApiSession({
          ...session,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
        })
        return data.accessToken
      } catch {
        return null
      } finally {
        refreshInFlight = null
      }
    })()
  }

  return refreshInFlight
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  entityId?: string
  skipAuth?: boolean
  signal?: AbortSignal
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const baseUrl = getApiBaseUrl()
  const session = loadApiSession()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }

  if (!options.skipAuth && session?.accessToken) {
    headers.Authorization = `Bearer ${session.accessToken}`
  }
  if (options.entityId) {
    headers['X-Entity-Id'] = options.entityId
  }

  const doFetch = (tokenOverride?: string) => {
    const reqHeaders = tokenOverride
      ? { ...headers, Authorization: `Bearer ${tokenOverride}` }
      : headers
    return fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers: reqHeaders,
      credentials: 'include',
      signal: options.signal,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    })
  }

  let response = await doFetch()

  if (response.status === 401 && !options.skipAuth && session?.refreshToken) {
    const refreshed = await attemptTokenRefresh(baseUrl)
    if (refreshed) {
      response = await doFetch(refreshed)
    }
  }

  const text = await response.text()
  const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {}

  if (!response.ok) {
    const errObj = parsed.error as
      | { code?: string; message?: string; correlationId?: string }
      | undefined
    throw new ApiClientError(
      response.status,
      errObj?.code ?? `HTTP_${response.status}`,
      errObj?.message ?? response.statusText ?? 'API request failed.',
      errObj?.correlationId,
    )
  }

  return parsed as T
}
