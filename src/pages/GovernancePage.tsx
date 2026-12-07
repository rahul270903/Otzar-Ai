import { useState } from 'react'
import { ShieldCheck, UserCog } from 'lucide-react'
import { usePlatform } from '../store/PlatformContext'
import { GovernanceOverviewTab } from '../components/governance/GovernanceOverviewTab'
import { GovernanceUsersRbacTab } from '../components/governance/GovernanceUsersRbacTab'
import { GovernanceApprovalsTab } from '../components/governance/GovernanceApprovalsTab'
import { GovernanceEntitiesTab } from '../components/governance/GovernanceEntitiesTab'
import {
  GovernanceAuditTab,
  GovernancePoliciesTab,
} from '../components/governance/GovernancePoliciesAuditTab'

type GovTab = 'overview' | 'approvals' | 'users' | 'entities' | 'policies' | 'audit'

export function GovernancePage() {
  const { state, activeUser, switchUser } = usePlatform()
  const [tab, setTab] = useState<GovTab>('overview')

  const pendingCount = state.approvals.filter((a) => a.status === 'Pending' || a.status === 'UnderReview').length

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <span>
            Acting as <strong>{activeUser.name}</strong> ({activeUser.role}) — Enterprise Governance, Multi-Entity &amp; Maker-Checker Controls.
          </span>
        </div>
        <div className="flex items-center gap-2">
          <UserCog className="h-3.5 w-3.5 text-slate-400" />
          <select
            value={state.activeUserId}
            onChange={(e) => switchUser(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
          >
            {state.users.map((u) => (
              <option key={u.id} value={u.id}>
                Switch Role: {u.name} ({u.role})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
        {(
          [
            { id: 'overview', label: 'Governance Overview' },
            { id: 'approvals', label: `Approvals & Policies (${pendingCount})` },
            { id: 'users', label: `Users & RBAC (${state.users.length})` },
            { id: 'entities', label: `Multi-Entity & IC (${state.companies.length})` },
            { id: 'policies', label: 'Control Policies' },
            { id: 'audit', label: `Audit Trail (${state.auditTrail.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === t.id
                ? 'bg-slate-900 text-white dark:bg-emerald-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && <GovernanceOverviewTab onSwitchTab={(t) => setTab(t)} />}
      {tab === 'approvals' && <GovernanceApprovalsTab />}
      {tab === 'users' && <GovernanceUsersRbacTab />}
      {tab === 'entities' && <GovernanceEntitiesTab />}
      {tab === 'policies' && <GovernancePoliciesTab />}
      {tab === 'audit' && <GovernanceAuditTab />}
    </div>
  )
}
