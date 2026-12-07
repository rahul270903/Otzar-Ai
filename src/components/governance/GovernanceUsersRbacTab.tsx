import { useMemo, useState } from 'react'
import { Copy, Plus, Search, ShieldAlert } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import type { RoleDefinition, User } from '../../types/financial'
import { formatMoney, toCents } from '../../utils/money'
import { Badge, statusVariant } from '../ui/Badge'
import { Card } from '../ui/Card'
import { Modal } from '../ui/Modal'

export function GovernanceUsersRbacTab() {
  const {
    state,
    createUser,
    updateUser,
    createCustomRole,
    duplicateRole,
    updateAISettings,
  } = usePlatform()

  const [userSearch, setUserSearch] = useState('')
  const [userModalOpen, setUserModalOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<User | null>(null)
  const [selectedUser, setSelectedUser] = useState<User | null>(null)
  const [uName, setUName] = useState('')
  const [uEmail, setUEmail] = useState('')
  const [uRole, setURole] = useState('Controller')
  const [uTitle, setUTitle] = useState('')
  const [uDept, setUDept] = useState('Finance')
  const [uEntityId, setUEntityId] = useState(state.activeCompanyId)

  // Custom Role Modal
  const [roleModalOpen, setRoleModalOpen] = useState(false)
  const [rKey, setRKey] = useState('')
  const [rLabel, setRLabel] = useState('')
  const [rDesc, setRDesc] = useState('')
  const [rLimit, setRLimit] = useState('100000.00')
  const [rCanPost, setRCanPost] = useState(false)
  const [rCanPay, setRCanPay] = useState(false)

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase()
    return state.users.filter(
      (u) =>
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q),
    )
  }, [state.users, userSearch])

  const openAddUser = () => {
    setEditingUser(null)
    setUName('')
    setUEmail('')
    setURole('Controller')
    setUTitle('')
    setUDept('Finance')
    setUEntityId(state.activeCompanyId)
    setUserModalOpen(true)
  }

  const openEditUser = (u: User, e: React.MouseEvent) => {
    e.stopPropagation()
    setEditingUser(u)
    setUName(u.name)
    setUEmail(u.email)
    setURole(u.role)
    setUTitle(u.title)
    setUDept(u.department)
    setUEntityId(u.assignedEntityId ?? state.activeCompanyId)
    setUserModalOpen(true)
  }

  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault()
    if (!uName.trim() || !uEmail.trim()) return
    if (editingUser) {
      updateUser(editingUser.id, {
        name: uName.trim(),
        email: uEmail.trim(),
        role: uRole,
        title: uTitle.trim(),
        department: uDept.trim(),
        assignedEntityId: uEntityId,
      })
      setUserModalOpen(false)
      return
    }
    createUser({
      name: uName.trim(),
      email: uEmail.trim(),
      role: uRole,
      title: uTitle.trim() || 'Finance Specialist',
      department: uDept.trim(),
      active: true,
      status: 'Active',
      assignedEntityId: uEntityId,
    })
    setUserModalOpen(false)
  }

  const handleCreateRole = (e: React.FormEvent) => {
    e.preventDefault()
    if (!rKey.trim() || !rLabel.trim()) return
    const def: RoleDefinition = {
      role: rKey.trim(),
      label: rLabel.trim(),
      description: rDesc.trim() || 'Custom enterprise finance role.',
      approvalLimitCents: toCents(rLimit),
      canPostJournal: rCanPost,
      canApprovePayments: rCanPay,
      canClosePeriod: false,
      canConfigureAI: false,
      canManageUsers: false,
      isCustom: true,
    }
    if (createCustomRole(def)) {
      setRKey('')
      setRLabel('')
      setRDesc('')
      setRoleModalOpen(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
        <span>
          <strong>Prototype RBAC Notice:</strong> Role-based UI controls are client-side demonstration checks. Server-side authorization enforcement is planned for Phase 6.
        </span>
      </div>

      {/* User Directory */}
      <Card
        title={`User Directory (${state.users.length})`}
        subtitle="Click a user to inspect profile, permissions, and audit activity"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search users..."
                className="rounded-lg border border-slate-200 py-1.5 pr-3 pl-8 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <button
              type="button"
              onClick={openAddUser}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-3.5 w-3.5" /> Add User
            </button>
          </div>
        }
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-5 py-3">User</th>
                <th className="px-4 py-3">Role &amp; Department</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredUsers.map((u) => {
                const ent = state.companies.find((c) => c.id === u.assignedEntityId)
                const st = u.status ?? (u.active ? 'Active' : 'Inactive')
                return (
                  <tr
                    key={u.id}
                    onClick={() => setSelectedUser(u)}
                    className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3">
                      <div className="font-semibold">{u.name}</div>
                      <div className="text-[11px] text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="navy">{u.role}</Badge>
                      <span className="ml-2 text-slate-500">{u.department}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{ent?.code ?? 'ALL'}</td>
                    <td className="px-4 py-3"><Badge variant={statusVariant(st)}>{st}</Badge></td>
                    <td className="px-5 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex gap-1.5">
                        <button type="button" onClick={(e) => openEditUser(u, e)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] dark:border-slate-700">
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => updateUser(u.id, { active: !u.active, status: u.active ? 'Inactive' : 'Active' })}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] dark:border-slate-700"
                        >
                          {u.active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Roles & AI Guardrails */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card
          title="Roles & Permissions Matrix"
          action={
            <button type="button" onClick={() => setRoleModalOpen(true)} className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Custom Role
            </button>
          }
        >
          <div className="space-y-3 text-xs">
            {state.roles.map((r) => (
              <div key={r.role} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{r.label} ({r.role})</span>
                    {r.isCustom && <Badge variant="violet">Custom</Badge>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="navy">
                      Limit: {r.approvalLimitCents === null ? 'Unlimited' : formatMoney(r.approvalLimitCents)}
                    </Badge>
                    <button type="button" onClick={() => duplicateRole(r.role)} className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 dark:border-slate-700" title="Duplicate role">
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">{r.description}</p>
                <div className="mt-2 flex flex-wrap gap-1 text-[10px]">
                  {r.canPostJournal && <Badge variant="emerald">Post GL</Badge>}
                  {r.canApprovePayments && <Badge variant="emerald">Approve Payments</Badge>}
                  {r.canClosePeriod && <Badge variant="sky">Close Periods</Badge>}
                  {r.canManageUsers && <Badge variant="amber">Manage Users</Badge>}
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card title="AI Autonomy & Guardrails" subtitle="Only CFO role can modify AI governance policies">
          <div className="space-y-4 text-xs">
            <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div>
                <div className="font-semibold">Require Human Approval for AI Journals</div>
                <div className="text-[11px] text-slate-500">Prevents AI from silently posting to General Ledger</div>
              </div>
              <input
                type="checkbox"
                checked={state.aiSettings.requireHumanApprovalForJournals}
                onChange={(e) => updateAISettings({ requireHumanApprovalForJournals: e.target.checked })}
                className="h-4 w-4"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div>
                <div className="font-semibold">Require Human Approval for Payments</div>
                <div className="text-[11px] text-slate-500">Enforces maker-checker on all AP &amp; KESAFOR disbursements</div>
              </div>
              <input
                type="checkbox"
                checked={state.aiSettings.requireHumanApprovalForPayments}
                onChange={(e) => updateAISettings({ requireHumanApprovalForPayments: e.target.checked })}
                className="h-4 w-4"
              />
            </label>
          </div>
        </Card>
      </div>

      {/* Add / Edit User Modal */}
      <Modal open={userModalOpen} onClose={() => setUserModalOpen(false)} title={editingUser ? `Edit ${editingUser.name}` : 'Add User'}>
        <form onSubmit={handleSaveUser} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Full Name</label>
              <input required value={uName} onChange={(e) => setUName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Email</label>
              <input required type="email" value={uEmail} onChange={(e) => setUEmail(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Role</label>
              <select value={uRole} onChange={(e) => setURole(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                {state.roles.map((r) => (
                  <option key={r.role} value={r.role}>{r.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Assigned Entity</label>
              <select value={uEntityId} onChange={(e) => setUEntityId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                {state.companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Title / Designation</label>
              <input value={uTitle} onChange={(e) => setUTitle(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Department</label>
              <input value={uDept} onChange={(e) => setUDept(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setUserModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 font-medium">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Save User</button>
          </div>
        </form>
      </Modal>

      {/* Custom Role Modal */}
      <Modal open={roleModalOpen} onClose={() => setRoleModalOpen(false)} title="Create Custom Role">
        <form onSubmit={handleCreateRole} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Role Key</label>
              <input required value={rKey} onChange={(e) => setRKey(e.target.value)} placeholder="e.g. FinanceManager" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Display Label</label>
              <input required value={rLabel} onChange={(e) => setRLabel(e.target.value)} placeholder="e.g. Finance Manager" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium">Approval Limit (USD)</label>
            <input type="number" step="0.01" value={rLimit} onChange={(e) => setRLimit(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Description</label>
            <input value={rDesc} onChange={(e) => setRDesc(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="flex gap-4">
            <label className="flex items-center gap-2"><input type="checkbox" checked={rCanPost} onChange={(e) => setRCanPost(e.target.checked)} /> Can Post GL</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={rCanPay} onChange={(e) => setRCanPay(e.target.checked)} /> Can Approve Payments</label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRoleModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 font-medium">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Create Role</button>
          </div>
        </form>
      </Modal>

      {/* User Detail Modal */}
      <Modal
        open={!!selectedUser}
        onClose={() => setSelectedUser(null)}
        title={selectedUser ? `${selectedUser.name} — User Profile` : ''}
        subtitle={selectedUser ? `${selectedUser.title} • ${selectedUser.department} • ${selectedUser.email}` : ''}
      >
        {selectedUser && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              <div>Role: <strong>{selectedUser.role}</strong></div>
              <div>Status: <Badge variant={statusVariant(selectedUser.status ?? 'Active')}>{selectedUser.status ?? 'Active'}</Badge></div>
              <div>Last Active: <strong>{selectedUser.lastActive.slice(0, 10)}</strong></div>
              <div>Entity: <strong>{state.companies.find((c) => c.id === selectedUser.assignedEntityId)?.name ?? 'All'}</strong></div>
            </div>
            <div>
              <h4 className="mb-1.5 font-semibold uppercase tracking-wider text-slate-500">Recent Audit Activity</h4>
              {state.auditTrail.filter((a) => a.actorId === selectedUser.id).slice(0, 5).map((ev) => (
                <div key={ev.id} className="border-l-2 border-emerald-500 py-1 pl-3">
                  <strong>{ev.action}</strong> — {ev.summary}
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
