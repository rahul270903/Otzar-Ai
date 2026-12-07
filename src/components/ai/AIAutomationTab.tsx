import { useState } from 'react'
import { Play, Plus, Power, Trash2 } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import type { AutomationAction, AutomationTrigger } from '../../types/financial'
import { toCents } from '../../utils/money'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'
import { Modal } from '../ui/Modal'

export function AIAutomationTab() {
  const {
    state,
    createAutomationRule,
    toggleAutomationRule,
    deleteAutomationRule,
    runAutomationRule,
  } = usePlatform()

  const rules = state.automationRules ?? []
  const [modalOpen, setModalOpen] = useState(false)
  const [name, setName] = useState('')
  const [trigger, setTrigger] = useState<AutomationTrigger>('SupplierInvoiceAboveThreshold')
  const [threshold, setThreshold] = useState('100000.00')
  const [action, setAction] = useState<AutomationAction>('CreateAlert')

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    createAutomationRule({
      name: name.trim(),
      trigger,
      conditionThresholdCents: toCents(threshold),
      action,
      enabled: true,
    })
    setName('')
    setModalOpen(false)
  }

  return (
    <div className="space-y-6">
      <Card
        title="Intelligent Workflow Automation Rules"
        subtitle="Notifications and alerts are simulated locally within OTZAR Ai"
        action={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-3.5 w-3.5" /> New Automation Rule
          </button>
        }
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {rules.length === 0 ? (
            <p className="py-6 text-center text-slate-500">No automation rules configured.</p>
          ) : (
            rules.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{r.name}</span>
                    <Badge variant={r.enabled ? 'emerald' : 'neutral'}>{r.enabled ? 'Active' : 'Paused'}</Badge>
                    <Badge variant="sky">{r.trigger}</Badge>
                    <Badge variant="neutral">{r.action}</Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Executions: {r.executionCount} {r.lastResult ? `• Last result: ${r.lastResult}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!r.enabled}
                    onClick={() => runAutomationRule(r.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 font-semibold text-white disabled:opacity-40"
                  >
                    <Play className="h-3 w-3" /> Run Rule
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleAutomationRule(r.id)}
                    className="rounded-lg border border-slate-200 p-1.5 dark:border-slate-700"
                    title="Enable/Disable"
                  >
                    <Power className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteAutomationRule(r.id)}
                    className="rounded-lg border border-rose-200 p-1.5 text-rose-600"
                    title="Delete rule"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Workflow Automation Rule">
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div>
            <label className="mb-1 block font-medium">Rule Name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Alert on Unreconciled Bank Transactions" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Trigger</label>
            <select value={trigger} onChange={(e) => setTrigger(e.target.value as AutomationTrigger)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
              <option value="SupplierInvoiceAboveThreshold">Supplier Invoice Above Threshold</option>
              <option value="ReceivableOverdue">Customer Receivable Overdue</option>
              <option value="CashBelowThreshold">Consolidated Cash Below Threshold</option>
              <option value="BankTxUnreconciled">Bank Transaction Unreconciled</option>
              <option value="JournalPendingApproval">Journal Pending Approval</option>
              <option value="DuplicatePaymentCheck">Duplicate Payment Check</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">Threshold Amount (USD)</label>
              <input type="number" step="0.01" value={threshold} onChange={(e) => setThreshold(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Action (Simulated)</label>
              <select value={action} onChange={(e) => setAction(e.target.value as AutomationAction)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <option value="CreateAlert">Create Platform Alert</option>
                <option value="CreateReviewCase">Open Review Case</option>
                <option value="SimulateNotification">Simulate Team Notification</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 font-medium">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Save Rule</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
