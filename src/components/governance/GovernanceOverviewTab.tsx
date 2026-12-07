import { AlertTriangle, Building2, ShieldCheck, Users } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import { formatMoney } from '../../utils/money'
import { Badge, statusVariant } from '../ui/Badge'
import { Card, KpiCard } from '../ui/Card'

export function GovernanceOverviewTab({
  onSwitchTab,
}: {
  onSwitchTab: (tab: 'approvals' | 'users' | 'entities' | 'policies' | 'audit') => void
}) {
  const { state } = usePlatform()

  const activeUsers = state.users.filter((u) => u.active && u.status !== 'Suspended').length
  const pendingApprovals = state.approvals.filter((a) => a.status === 'Pending' || a.status === 'UnderReview')
  const openCases = state.reviewCases.filter((c) => c.status === 'Open' || c.status === 'UnderReview' || c.status === 'Escalated').length
  const activePolicies = (state.controlPolicies ?? []).filter((p) => p.active).length

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          accent="navy"
          label="Users (Total / Active)"
          value={`${state.users.length} / ${activeUsers}`}
          subtext={`${state.roles.length} active roles`}
          icon={<Users className="h-4 w-4" />}
        />
        <KpiCard
          label="Pending Approvals"
          value={String(pendingApprovals.length)}
          subtext={`${pendingApprovals.filter((a) => a.priority === 'High').length} high-priority`}
          trend={pendingApprovals.length > 0 ? 'Action Required' : 'Clear'}
          trendPositive={pendingApprovals.length === 0}
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <KpiCard
          label="Open Audit / Exception Cases"
          value={String(openCases)}
          subtext="Awaiting investigation sign-off"
          icon={<AlertTriangle className="h-4 w-4" />}
        />
        <KpiCard
          accent="emerald"
          label="Active Control Policies"
          value={String(activePolicies)}
          subtext={`${state.companies.length} legal entities governed`}
          icon={<Building2 className="h-4 w-4" />}
        />
      </div>

      {/* Overview Panels */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card
          title="Pending Approval Requests"
          subtitle="Click Approvals tab to approve, reject, return, or reassign"
          action={
            <button type="button" onClick={() => onSwitchTab('approvals')} className="text-xs font-semibold text-emerald-600">
              Manage Queue →
            </button>
          }
        >
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {pendingApprovals.length === 0 ? (
              <p className="py-4 text-slate-500">All approvals are clear.</p>
            ) : (
              pendingApprovals.slice(0, 5).map((a) => (
                <div key={a.id} className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0">
                  <div>
                    <div className="font-semibold">{a.title}</div>
                    <div className="text-[11px] text-slate-500">Req: {a.requiredRole} • {a.requestedBy}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono-num font-bold">{formatMoney(a.amountCents)}</div>
                    <Badge variant={statusVariant(a.status)}>{a.status}</Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card
          title="Entity-Level Governance Status"
          subtitle="Organization hierarchy & reporting scope"
          action={
            <button type="button" onClick={() => onSwitchTab('entities')} className="text-xs font-semibold text-emerald-600">
              Multi-Entity →
            </button>
          }
        >
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {state.companies.map((c) => (
              <div key={c.id} className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0">
                <div>
                  <div className="font-semibold">{c.name}</div>
                  <div className="text-[11px] text-slate-500">{c.code ?? 'ENT'} • {c.country} • {c.baseCurrency}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="neutral">{c.entityType ?? 'Entity'}</Badge>
                  <Badge variant={c.active !== false ? 'emerald' : 'neutral'}>{c.reportingStatus ?? 'Consolidated'}</Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card
        title="Recent Governance & Control Activity"
        action={
          <button type="button" onClick={() => onSwitchTab('audit')} className="text-xs font-semibold text-emerald-600">
            Full Audit Trail →
          </button>
        }
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {state.auditTrail.slice(0, 6).map((ev) => (
            <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
              <div>
                <span className="font-semibold">{ev.actorName}</span> ({ev.actorRole}) — {ev.summary}
              </div>
              <Badge variant="neutral">{ev.action}</Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
