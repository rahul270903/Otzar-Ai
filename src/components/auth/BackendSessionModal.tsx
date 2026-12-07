import { useEffect, useState } from 'react'
import { CheckCircle2, Database, KeyRound, LogOut, RefreshCw, ShieldCheck, UploadCloud, X } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import {
  getApiBaseUrl,
  loadApiSession,
  type ApiSessionState,
} from '../../services/apiClient'
import {
  otzarApi,
  type BackendHealthStatus,
  type LegalEntityDto,
  type LocalStorageMigrationReport,
} from '../../services/api/otzarApi'
import { Badge } from '../ui/Badge'

interface Props {
  open: boolean
  onClose: () => void
  onSessionChanged?: (session: ApiSessionState | null) => void
}

const DEMO_CREDENTIAL_PRESETS = [
  { label: 'Marcus Thorne (CFO)', email: 'marcus.thorne@aureliameridian.com' },
  { label: 'Elena Rostova (Controller)', email: 'elena.rostova@aureliameridian.com' },
  { label: 'David Chen (Treasury)', email: 'david.chen@aureliameridian.com' },
  { label: 'Claire Dubois (Auditor)', email: 'claire.dubois@aureliameridian.com' },
]

export function BackendSessionModal({ open, onClose, onSessionChanged }: Props) {
  const { state, notify } = usePlatform()
  const [health, setHealth] = useState<BackendHealthStatus | null>(null)
  const [healthError, setHealthError] = useState<string | null>(null)
  const [checkingHealth, setCheckingHealth] = useState(false)

  const [session, setSession] = useState<ApiSessionState | null>(() => loadApiSession())
  const [email, setEmail] = useState('marcus.thorne@aureliameridian.com')
  const [password, setPassword] = useState('OtzarDemo!2026')
  const [authLoading, setAuthLoading] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  const [entities, setEntities] = useState<LegalEntityDto[]>([])
  const [targetEntityId, setTargetEntityId] = useState('')
  const [migrating, setMigrating] = useState(false)
  const [migrationReport, setMigrationReport] = useState<LocalStorageMigrationReport | null>(null)
  const [chainValid, setChainValid] = useState<{ valid: boolean; checkedCount: number } | null>(null)

  const checkHealth = async () => {
    setCheckingHealth(true)
    setHealthError(null)
    try {
      const h = await otzarApi.health()
      setHealth(h)
    } catch (err) {
      setHealth(null)
      setHealthError(err instanceof Error ? err.message : 'Backend API unreachable')
    } finally {
      setCheckingHealth(false)
    }
  }

  useEffect(() => {
    if (!open) return
    void checkHealth()
    const existing = loadApiSession()
    setSession(existing)
    if (existing) {
      void otzarApi.org
        .listEntities()
        .then((res: { items: LegalEntityDto[] }) => {
          setEntities(res.items)
          if (res.items[0]) setTargetEntityId(res.items[0].id)
        })
        .catch(() => {})
    }
  }, [open])

  if (!open) return null

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthLoading(true)
    setAuthError(null)
    try {
      const newSession = await otzarApi.auth.login(email, password)
      setSession(newSession)
      onSessionChanged?.(newSession)
      const entRes = await otzarApi.org.listEntities()
      setEntities(entRes.items)
      if (entRes.items[0]) setTargetEntityId(entRes.items[0].id)
      notify({
        type: 'success',
        title: 'Authenticated with OTZAR Backend',
        description: `Signed in as ${newSession.user.name} (${newSession.roleKey ?? 'user'}).`,
      })
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed')
    } finally {
      setAuthLoading(false)
    }
  }

  const handleLogout = async () => {
    await otzarApi.auth.logout()
    setSession(null)
    setEntities([])
    setMigrationReport(null)
    setChainValid(null)
    onSessionChanged?.(null)
    notify({ type: 'info', title: 'Signed out of Backend API' })
  }

  const handleMigrateLocalStorage = async () => {
    setMigrating(true)
    try {
      const payload = {
        entityId: targetEntityId || undefined,
        sourceVersion: 'otzar_ai_state_v1',
        accounts: state.accounts.map((a) => ({
          code: a.code,
          name: a.name,
          type: a.type,
          category: a.category,
          normalBalance: a.normalBalance,
          currency: a.currency,
          balance: Number((a.balanceCents / 100).toFixed(2)),
        })),
        suppliers: state.suppliers.map((s) => ({
          code: `SUP-${s.id.slice(-4).toUpperCase()}`,
          name: s.name,
          email: s.email,
          taxId: s.taxId || 'US-00-0000000',
          currency: s.currency ?? 'USD',
        })),
        customers: state.customers.map((c) => ({
          code: `CUST-${c.id.slice(-4).toUpperCase()}`,
          name: c.name,
          email: c.email,
          taxId: c.taxId || 'US-00-0000000',
          currency: c.currency ?? 'USD',
        })),
        closeTasks: state.closeChecklist.map((t) => ({
          title: t.title,
          category: t.category,
          completed: t.completed,
          linkedRoute: t.linkedRoute,
        })),
      }
      const report = await otzarApi.migration.migrateLocalStorage(payload)
      setMigrationReport(report)
      notify({
        type: 'success',
        title: 'LocalStorage Migrated to PostgreSQL',
        description: `Imported ${report.imported.accounts} accounts, ${report.imported.suppliers} suppliers, ${report.imported.customers} customers.`,
      })
    } catch (err) {
      notify({
        type: 'error',
        title: 'Migration failed',
        description: err instanceof Error ? err.message : 'Unable to migrate prototype state.',
      })
    } finally {
      setMigrating(false)
    }
  }

  const handleVerifyAudit = async () => {
    try {
      const res = await otzarApi.governance.verifyAuditChain()
      setChainValid(res)
    } catch (err) {
      notify({
        type: 'error',
        title: 'Audit verification failed',
        description: err instanceof Error ? err.message : 'Error',
      })
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                OTZAR Ai Backend API & PostgreSQL Connection
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Endpoint: <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">{getApiBaseUrl()}</code>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close backend modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Health Status */}
        <div className="mb-5 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center gap-2.5">
            {health ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <div>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    API Online ({health.database})
                  </span>
                  <span className="ml-2 text-slate-500">v{health.version}</span>
                </div>
              </>
            ) : (
              <div>
                <span className="font-semibold text-amber-700 dark:text-amber-400">
                  Backend Not Connected — Frontend Running in Local Prototype Mode
                </span>
                {healthError && <p className="text-[11px] text-slate-500">{healthError}</p>}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => void checkHealth()}
            disabled={checkingHealth}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3 w-3 ${checkingHealth ? 'animate-spin' : ''}`} /> Check
          </button>
        </div>

        {!session ? (
          <form onSubmit={handleLogin} className="space-y-4 text-xs">
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  JWT Sign-In (Server-Enforced RBAC)
                </span>
                <Badge variant="sky">Demo Seed Accounts</Badge>
              </div>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {DEMO_CREDENTIAL_PRESETS.map((p) => (
                  <button
                    key={p.email}
                    type="button"
                    onClick={() => {
                      setEmail(p.email)
                      setPassword('OtzarDemo!2026')
                    }}
                    className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium">Corporate Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Password</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
              {authError && (
                <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                  {authError}
                </p>
              )}
              <div className="mt-4 flex justify-end">
                <button
                  type="submit"
                  disabled={authLoading}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {authLoading ? 'Signing in...' : 'Sign In to Backend API'}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{session.user.name}</span>
                  <Badge variant="emerald">{session.roleKey ?? 'authenticated'}</Badge>
                </div>
                <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                  {session.user.email} • Scope: {session.allowedEntityIds?.length ?? 0} legal entity/entities
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleVerifyAudit()}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Verify Hash Chain
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-800 dark:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign Out
                </button>
              </div>
            </div>

            {chainValid && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                Audit Hash-Chain Integrity: <strong>{chainValid.valid ? 'VALID' : 'BROKEN'}</strong> (
                {chainValid.checkedCount} immutable events verified)
              </div>
            )}

            {/* Controlled localStorage -> PostgreSQL Migration */}
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Controlled LocalStorage → PostgreSQL Migration
                </span>
                <Badge variant="sky">Idempotent</Badge>
              </div>
              <p className="mb-3 text-slate-500">
                Validates and imports accounts ({state.accounts.length}), suppliers ({state.suppliers.length}), customers (
                {state.customers.length}), and close tasks ({state.closeChecklist.length}) from{' '}
                <code>otzar_ai_state_v1</code> while skipping duplicate codes.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={targetEntityId}
                  onChange={(e) => setTargetEntityId(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                >
                  {entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>
                      {ent.code} — {ent.name} ({ent.baseCurrency})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={migrating || !targetEntityId}
                  onClick={() => void handleMigrateLocalStorage()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-700"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  {migrating ? 'Migrating...' : 'Migrate Prototype Data'}
                </button>
              </div>
              {migrationReport && (
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-[11px] dark:border-emerald-900 dark:bg-emerald-950/20">
                  Imported: {migrationReport.imported.accounts} accounts, {migrationReport.imported.suppliers} suppliers,{' '}
                  {migrationReport.imported.customers} customers, {migrationReport.imported.closeTasks} close tasks. Skipped
                  duplicates: {migrationReport.skippedDuplicates.accounts} accounts,{' '}
                  {migrationReport.skippedDuplicates.suppliers} suppliers, {migrationReport.skippedDuplicates.customers}{' '}
                  customers.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
