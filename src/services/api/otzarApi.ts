import {
  apiRequest,
  loadApiSession,
  saveApiSession,
  type ApiSessionState,
  type ApiSessionUser,
} from '../apiClient'

export interface BackendHealthStatus {
  status: string
  service: string
  version: string
  database: string
  timestamp: string
}

export interface AuthMeResponse {
  userId: string
  organizationId: string
  email: string
  name: string
  roleKey: string
  approvalLimitCents: number | null
  entityId: string
  allowedEntityIds: string[]
  permissions: string[]
}

export interface LegalEntityDto {
  id: string
  code: string
  name: string
  legalName: string
  taxId: string
  entityType: string
  baseCurrency: string
  country: string
  active: boolean
}

export interface LocalStorageMigrationReport {
  sourceVersion: string
  targetEntityId: string
  imported: { accounts: number; suppliers: number; customers: number; closeTasks: number }
  skippedDuplicates: { accounts: number; suppliers: number; customers: number }
  rejected: Array<{ collection: string; key: string; reason: string }>
}

export const otzarApi = {
  health: () => apiRequest<BackendHealthStatus>('/health', { skipAuth: true }),

  auth: {
    login: async (email: string, password: string): Promise<ApiSessionState> => {
      const res = await apiRequest<{
        accessToken: string
        refreshToken: string
        user: ApiSessionUser
      }>('/api/v1/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: { email, password },
      })
      const initial: ApiSessionState = {
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        user: res.user,
      }
      saveApiSession(initial)
      const me = await apiRequest<AuthMeResponse>('/api/v1/auth/me')
      const enriched: ApiSessionState = {
        ...initial,
        roleKey: me.roleKey,
        allowedEntityIds: me.allowedEntityIds,
        permissions: me.permissions,
      }
      saveApiSession(enriched)
      return enriched
    },

    me: () => apiRequest<AuthMeResponse>('/api/v1/auth/me'),

    logout: async () => {
      const current = loadApiSession()
      try {
        await apiRequest('/api/v1/auth/logout', {
          method: 'POST',
          body: current?.refreshToken ? { refreshToken: current.refreshToken } : {},
        })
      } finally {
        saveApiSession(null)
      }
    },
  },

  org: {
    listEntities: () => apiRequest<{ items: LegalEntityDto[] }>('/api/v1/entities'),
  },

  gl: {
    listAccounts: (entityId?: string) =>
      apiRequest<{ items: Array<Record<string, unknown>> }>(
        `/api/v1/gl/accounts${entityId ? `?entityId=${encodeURIComponent(entityId)}` : ''}`,
      ),
    listJournals: (entityId?: string) =>
      apiRequest<{ items: Array<Record<string, unknown>> }>(
        `/api/v1/gl/journals${entityId ? `?entityId=${encodeURIComponent(entityId)}` : ''}`,
      ),
    getTrialBalance: (entityId?: string) =>
      apiRequest<{ totalDebitCents: number; totalCreditCents: number; balanced: boolean }>(
        `/api/v1/gl/trial-balance${entityId ? `?entityId=${encodeURIComponent(entityId)}` : ''}`,
      ),
  },

  ap: {
    listInvoices: (entityId?: string) =>
      apiRequest<{ items: Array<Record<string, unknown>> }>(
        `/api/v1/ap/invoices${entityId ? `?entityId=${encodeURIComponent(entityId)}` : ''}`,
      ),
  },

  ar: {
    listInvoices: (entityId?: string) =>
      apiRequest<{ items: Array<Record<string, unknown>> }>(
        `/api/v1/ar/invoices${entityId ? `?entityId=${encodeURIComponent(entityId)}` : ''}`,
      ),
  },

  banking: {
    listAccounts: (entityId?: string) =>
      apiRequest<{ items: Array<Record<string, unknown>> }>(
        `/api/v1/banking/accounts${entityId ? `?entityId=${encodeURIComponent(entityId)}` : ''}`,
      ),
  },

  kesafor: {
    getOverview: (entityId?: string) =>
      apiRequest<Record<string, unknown>>(
        `/api/v1/kesafor/overview${entityId ? `?entityId=${encodeURIComponent(entityId)}` : ''}`,
      ),
  },

  ai: {
    listRecommendations: (entityId?: string) =>
      apiRequest<{ items: Array<Record<string, unknown>>; mode: string }>(
        `/api/v1/ai/recommendations${entityId ? `?entityId=${encodeURIComponent(entityId)}` : ''}`,
      ),
  },

  governance: {
    listApprovals: (entityId?: string) =>
      apiRequest<{ items: Array<Record<string, unknown>> }>(
        `/api/v1/approvals${entityId ? `?entityId=${encodeURIComponent(entityId)}` : ''}`,
      ),
    verifyAuditChain: () =>
      apiRequest<{ valid: boolean; checkedCount: number }>('/api/v1/audit/verify'),
  },

  close: {
    listTasks: (entityId?: string) =>
      apiRequest<{ items: Array<Record<string, unknown>> }>(
        `/api/v1/close/tasks${entityId ? `?entityId=${encodeURIComponent(entityId)}` : ''}`,
      ),
  },

  reporting: {
    getStatements: (entityId?: string) =>
      apiRequest<Record<string, unknown>>(
        `/api/v1/reporting/statements${entityId ? `?entityId=${encodeURIComponent(entityId)}` : ''}`,
      ),
  },

  migration: {
    migrateLocalStorage: (payload: {
      entityId?: string
      sourceVersion: string
      accounts: Array<{
        code: string
        name: string
        type: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense'
        category: string
        normalBalance: 'Debit' | 'Credit'
        currency: string
        balance: number
      }>
      suppliers: Array<{ code: string; name: string; email: string; taxId: string; currency: string }>
      customers: Array<{ code: string; name: string; email: string; taxId: string; currency: string }>
      closeTasks: Array<{ title: string; category: string; completed: boolean; linkedRoute: string }>
    }) =>
      apiRequest<LocalStorageMigrationReport>('/api/v1/migrate/local-storage', {
        method: 'POST',
        body: payload,
      }),
  },

  integrations: {
    list: () => apiRequest<{ items: Array<Record<string, unknown>> }>('/api/v1/integrations'),
    create: (body: {
      name: string
      provider: string
      category: 'LLM' | 'OCR' | 'OpenBanking' | 'ISO20022'
      environment: 'sandbox' | 'development' | 'production'
      apiKeyOrSecret?: string
    }) => apiRequest<Record<string, unknown>>('/api/v1/integrations', { method: 'POST', body }),
    toggle: (id: string, enabled: boolean) =>
      apiRequest<Record<string, unknown>>(`/api/v1/integrations/${id}/toggle`, {
        method: 'PATCH',
        body: { enabled },
      }),
    test: (id: string) =>
      apiRequest<{ ok: boolean; run: Record<string, unknown> }>(`/api/v1/integrations/${id}/test`, {
        method: 'POST',
        body: {},
      }),
    runs: () => apiRequest<{ items: Array<Record<string, unknown>> }>('/api/v1/integrations/runs'),
  },

  copilot: {
    ask: (prompt: string, entityId?: string) =>
      apiRequest<{
        answer: string
        providerMode: 'LiveLLM' | 'FallbackRuleEngine'
        model: string
        supportingFigures: Array<{ label: string; value: string }>
        sourceRefs: string[]
        followUpQuestions: string[]
        limitationNotice?: string
      }>('/api/v1/copilot/ask', { method: 'POST', body: { prompt, entityId } }),
  },

  ocr: {
    listCaptures: () => apiRequest<{ items: Array<Record<string, unknown>> }>('/api/v1/ap/ocr/captures'),
    upload: (body: { fileName: string; mimeType: string; fileSizeBytes: number; entityId?: string }) =>
      apiRequest<Record<string, unknown>>('/api/v1/ap/ocr/upload', { method: 'POST', body }),
    confirmDraft: (id: string) =>
      apiRequest<Record<string, unknown>>(`/api/v1/ap/ocr/captures/${id}/confirm-draft`, { method: 'POST', body: {} }),
    reject: (id: string) =>
      apiRequest<Record<string, unknown>>(`/api/v1/ap/ocr/captures/${id}/reject`, { method: 'POST', body: {} }),
  },

  openBanking: {
    listConnections: () => apiRequest<{ items: Array<Record<string, unknown>> }>('/api/v1/open-banking/connections'),
    connect: (institutionName: string, provider: 'plaid' | 'sandbox' = 'sandbox') =>
      apiRequest<Record<string, unknown>>('/api/v1/open-banking/connect', {
        method: 'POST',
        body: { institutionName, provider },
      }),
    sync: (id: string) =>
      apiRequest<Record<string, unknown>>(`/api/v1/open-banking/connections/${id}/sync`, { method: 'POST', body: {} }),
    revoke: (id: string) =>
      apiRequest<Record<string, unknown>>(`/api/v1/open-banking/connections/${id}/revoke`, { method: 'POST', body: {} }),
  },

  iso20022: {
    listMessages: () => apiRequest<{ items: Array<Record<string, unknown>> }>('/api/v1/iso20022/messages'),
    generatePain001Draft: (body: {
      debtorName: string
      creditorName: string
      creditorIban: string
      amountCents: number
      currency: string
      endToEndId: string
    }) => apiRequest<Record<string, unknown>>('/api/v1/iso20022/pain001-draft', { method: 'POST', body }),
  },
}
