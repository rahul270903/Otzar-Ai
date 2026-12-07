import { useMemo, useState } from 'react'
import { CheckCircle2, Plus, Power, RotateCcw, UserCheck, XCircle } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import { formatMoney, toCents } from '../../utils/money'
import { Badge, statusVariant } from '../ui/Badge'
import { Card } from '../ui/Card'
import { Modal } from '../ui/Modal'

export function GovernanceApprovalsTab() {
  const {
    state,
    resolveApproval,
    returnApproval,
    reassignApproval,
    createApprovalPolicy,
    toggleApprovalPolicy,
  } = usePlatform()

  const [statusFilter, setStatusFilter] = useState('ALL')
  const [returnTarget, setReturnTarget] = useState<string | null>(null)
  const [returnReason, setReturnReason] = useState('')
  const [reassignTarget, setReassignTarget] = useState<string | null>(null)
  const [newApprover, setNewApprover] = useState(state.users[0]?.name ?? '')

  // Policy Builder Modal
  const [polModalOpen, setPolModalOpen] = useState(false)
  const [pName, setPName] = useState('')
  const [pModule, setPModule] = useState('General Ledger')
  const [pTxType, setPTxType] = useState('Journal Entry')
  const [pThreshold, setPThreshold] = useState('25000.00')
  const [pLevels, setPLevels] = useState<'1' | '2'>('1')

  const filteredApprovals = useMemo(
    () => state.approvals.filter((a) => statusFilter === 'ALL' || a.status === statusFilter),
    [state.approvals, statusFilter],
  )

  const handleCreatePolicy = (e: React.FormEvent) => {
    e.preventDefault()
    if (!pName.trim()) return
    createApprovalPolicy({
      name: pName.trim(),
      module: pModule,
      transactionType: pTxType,
      conditionSummary: `Amount >= $${Number(pThreshold).toLocaleString()} requires ${pLevels}-level approval`,
      thresholdCents: toCents(pThreshold),
      requiredLevels: Number(pLevels) as 1 | 2,
      approverRoles: pLevels === '2' ? ['Controller', 'CFO'] : ['Controller'],
      active: true,
    })
    setPName('')
    setPolModalOpen(false)
  }

  return (
    <div className="space-y-6">
      {/* Centralized Approval Queue */}
      <Card
        title="Centralized Approval Workflow Queue"
        subtitle="Maker-checker controls across GL, AP, Banking, KESAFOR Treasury, and AI"
        action={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="ALL">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="UnderReview">Under Review</option>
            <option value="Approved">Approved</option>
            <option value="Returned">Returned</option>
            <option value="Rejected">Rejected</option>
          </select>
        }
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {filteredApprovals.map((app) => (
            <div key={app.id} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{app.title}</span>
                  <Badge variant={statusVariant(app.status)}>{app.status}</Badge>
                  <Badge variant="neutral">Req: {app.requiredRole}</Badge>
                  {app.priority && <Badge variant={app.priority === 'High' ? 'rose' : 'sky'}>{app.priority}</Badge>}
                </div>
                <p className="mt-0.5 text-slate-500">
                  {app.description} • Initiated by {app.requestedBy}
                  {app.assignedApprover ? ` • Assigned: ${app.assignedApprover}` : ''}
                </p>
                {app.returnedReason && (
                  <p className="mt-1 text-amber-700">Returned: {app.returnedReason}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-num text-sm font-bold">{formatMoney(app.amountCents)}</span>
                {(app.status === 'Pending' || app.status === 'UnderReview') && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setReassignTarget(app.id)
                      }}
                      className="rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] dark:border-slate-700"
                      title="Reassign"
                    >
                      <UserCheck className="inline h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReturnTarget(app.id)
                        setReturnReason('')
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] font-medium text-amber-800"
                    >
                      <RotateCcw className="h-3 w-3" /> Return
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveApproval(app.id, 'Rejected')}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-[11px] font-medium text-rose-600"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveApproval(app.id, 'Approved')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Maker-Checker Approval Policies */}
      <Card
        title="Maker-Checker & Approval Policies"
        subtitle="Configurable thresholds and multi-level approval rules"
        action={
          <button
            type="button"
            onClick={() => setPolModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> New Policy
          </button>
        }
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {(state.approvalPolicies ?? []).map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{p.name}</span>
                  <Badge variant={p.active ? 'emerald' : 'neutral'}>{p.active ? 'Active' : 'Inactive'}</Badge>
                  <Badge variant="sky">{p.module}</Badge>
                  <Badge variant="neutral">{p.requiredLevels}-Level</Badge>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {p.conditionSummary} • Approvers: {p.approverRoles.join(', ')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => toggleApprovalPolicy(p.id)}
                className="rounded-lg border border-slate-200 p-1.5 dark:border-slate-700"
              >
                <Power className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </Card>

      {/* Return Modal */}
      <Modal open={!!returnTarget} onClose={() => setReturnTarget(null)} title="Return Approval for Correction">
        <div className="space-y-4 text-xs">
          <input value={returnReason} onChange={(e) => setReturnReason(e.target.value)} placeholder="Specify required corrections..." className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReturnTarget(null)} className="rounded-xl border px-4 py-2">Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (returnTarget) {
                  returnApproval(returnTarget, returnReason || 'Returned for supporting docs')
                  setReturnTarget(null)
                }
              }}
              className="rounded-xl bg-amber-600 px-4 py-2 font-semibold text-white"
            >
              Confirm Return
            </button>
          </div>
        </div>
      </Modal>

      {/* Reassign Modal */}
      <Modal open={!!reassignTarget} onClose={() => setReassignTarget(null)} title="Reassign Approver">
        <div className="space-y-4 text-xs">
          <select value={newApprover} onChange={(e) => setNewApprover(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
            {state.users.map((u) => (
              <option key={u.id} value={u.name}>{u.name} ({u.role})</option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReassignTarget(null)} className="rounded-xl border px-4 py-2">Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (reassignTarget) {
                  reassignApproval(reassignTarget, newApprover)
                  setReassignTarget(null)
                }
              }}
              className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white"
            >
              Reassign
            </button>
          </div>
        </div>
      </Modal>

      {/* Policy Builder Modal */}
      <Modal open={polModalOpen} onClose={() => setPolModalOpen(false)} title="Create Approval Policy">
        <form onSubmit={handleCreatePolicy} className="space-y-4 text-xs">
          <div>
            <label className="mb-1 block font-medium">Policy Name</label>
            <input required value={pName} onChange={(e) => setPName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Module</label>
              <select value={pModule} onChange={(e) => setPModule(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <option value="General Ledger">General Ledger</option>
                <option value="Accounts Payable">Accounts Payable</option>
                <option value="KESAFOR Treasury">KESAFOR Treasury</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Transaction Type</label>
              <input value={pTxType} onChange={(e) => setPTxType(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Threshold (USD)</label>
              <input type="number" step="0.01" value={pThreshold} onChange={(e) => setPThreshold(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Approval Levels</label>
              <select value={pLevels} onChange={(e) => setPLevels(e.target.value as '1' | '2')} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <option value="1">1-Level (Single Approver)</option>
                <option value="2">2-Level (Controller + CFO)</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPolModalOpen(false)} className="rounded-xl border px-4 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Save Policy</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
