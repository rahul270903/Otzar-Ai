import { useMemo, useState } from 'react'
import { Download, Plus, Power, Search } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import type { AuditEvent } from '../../types/financial'
import { Badge, statusVariant } from '../ui/Badge'
import { Card } from '../ui/Card'
import { Modal } from '../ui/Modal'

export function GovernancePoliciesTab() {
  const { state, createControlPolicy, toggleControlPolicy } = usePlatform()
  const [modalOpen, setModalOpen] = useState(false)
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [module, setModule] = useState('General Ledger')
  const [condition, setCondition] = useState('Amount > $50,000')
  const [severity, setSeverity] = useState<'High' | 'Medium' | 'Low'>('High')

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    createControlPolicy({
      name: name.trim(),
      description: desc.trim() || 'Configurable enterprise control rule.',
      module,
      condition,
      responsibleRole: 'Controller',
      severity,
      active: true,
    })
    setName('')
    setDesc('')
    setModalOpen(false)
  }

  return (
    <div className="space-y-6">
      <Card
        title="Financial Control Policies"
        subtitle="Prototype control rules — not a substitute for certified statutory compliance"
        action={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Add Control Policy
          </button>
        }
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {(state.controlPolicies ?? []).map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
              <div className="max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{p.name}</span>
                  <Badge variant={p.active ? 'emerald' : 'neutral'}>{p.active ? 'Enforced' : 'Inactive'}</Badge>
                  <Badge variant={statusVariant(p.severity)}>{p.severity}</Badge>
                  <Badge variant="sky">{p.module}</Badge>
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-400">{p.description}</p>
                <div className="mt-0.5 font-mono-num text-[11px] text-slate-400">
                  Condition: {p.condition} • Owner: {p.responsibleRole}
                </div>
              </div>
              <button type="button" onClick={() => toggleControlPolicy(p.id)} className="rounded-lg border border-slate-200 p-2 dark:border-slate-700">
                <Power className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Financial Control Policy">
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div>
            <label className="mb-1 block font-medium">Policy Name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Description</label>
            <input value={desc} onChange={(e) => setDesc(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Module</label>
              <select value={module} onChange={(e) => setModule(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <option value="General Ledger">General Ledger</option>
                <option value="Accounts Payable">Accounts Payable</option>
                <option value="Banking & Recon">Banking &amp; Recon</option>
                <option value="KESAFOR Treasury">KESAFOR Treasury</option>
                <option value="AI Intelligence">AI Intelligence</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Severity</label>
              <select value={severity} onChange={(e) => setSeverity(e.target.value as 'High' | 'Medium' | 'Low')} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium">Condition</label>
            <input value={condition} onChange={(e) => setCondition(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border px-4 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Create Policy</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export function GovernanceAuditTab() {
  const { state } = usePlatform()
  const [search, setSearch] = useState('')
  const [moduleFilter, setModuleFilter] = useState('ALL')
  const [selectedEvent, setSelectedEvent] = useState<AuditEvent | null>(null)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return state.auditTrail.filter((ev) => {
      if (moduleFilter !== 'ALL' && ev.module !== moduleFilter) return false
      if (!q) return true
      return (
        ev.actorName.toLowerCase().includes(q) ||
        ev.action.toLowerCase().includes(q) ||
        ev.summary.toLowerCase().includes(q)
      )
    })
  }, [state.auditTrail, search, moduleFilter])

  const exportAuditCSV = () => {
    const header = 'ID,Timestamp,Actor,Role,Module,Action,Entity,Summary\n'
    const body = filtered
      .map(
        (e) =>
          `${e.id},${e.timestamp},"${e.actorName}",${e.actorRole},"${e.module}",${e.action},${e.entityId},"${e.summary.replace(/"/g, '""')}"`,
      )
      .join('\n')
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'otzar-audit-trail.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search audit logs..." className="rounded-xl border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs dark:border-slate-800 dark:bg-slate-900" />
          </div>
          <select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900">
            <option value="ALL">All Modules</option>
            <option value="General Ledger">General Ledger</option>
            <option value="Accounts Payable">Accounts Payable</option>
            <option value="Accounts Receivable">Accounts Receivable</option>
            <option value="Banking">Banking</option>
            <option value="KESAFOR Treasury">KESAFOR Treasury</option>
            <option value="AI Intelligence">AI Intelligence</option>
            <option value="Governance">Governance</option>
          </select>
        </div>

        <button type="button" onClick={exportAuditCSV} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold dark:border-slate-800 dark:bg-slate-900">
          <Download className="h-3.5 w-3.5" /> Export Audit CSV
        </button>
      </div>

      <Card title="Append-Only Audit Trail" subtitle="Client-side append-only log (Immutable server-side audit storage planned for Phase 6)" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Module</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-5 py-3">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((ev) => (
                <tr key={ev.id} onClick={() => setSelectedEvent(ev)} className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3 whitespace-nowrap font-mono-num text-[11px] text-slate-500">
                    {ev.timestamp.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="px-4 py-3 font-medium">{ev.actorName} ({ev.actorRole})</td>
                  <td className="px-4 py-3">{ev.module}</td>
                  <td className="px-4 py-3"><Badge variant={ev.isSimulated ? 'sky' : 'neutral'}>{ev.action}</Badge></td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{ev.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={!!selectedEvent} onClose={() => setSelectedEvent(null)} title={`Audit Event ${selectedEvent?.id ?? ''}`}>
        {selectedEvent && (
          <div className="space-y-3 text-xs">
            <div>Timestamp: <strong className="font-mono-num">{selectedEvent.timestamp}</strong></div>
            <div>Actor: <strong>{selectedEvent.actorName}</strong> ({selectedEvent.actorRole})</div>
            <div>Module / Entity: <strong>{selectedEvent.module}</strong> • {selectedEvent.entityType} ({selectedEvent.entityId})</div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">{selectedEvent.summary}</div>
          </div>
        )}
      </Modal>
    </div>
  )
}
