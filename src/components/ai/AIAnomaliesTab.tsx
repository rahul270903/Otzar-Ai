import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertOctagon, ArrowRight, ShieldAlert } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import { usePos } from '../../store/PosContext'
import { detectExtendedAnomalies } from '../../services/aiIntelligenceEngine'
import type { ReviewCase } from '../../types/financial'
import { formatMoney } from '../../utils/money'
import { Badge, statusVariant } from '../ui/Badge'
import { Card } from '../ui/Card'
import { Modal } from '../ui/Modal'

export function AIAnomaliesTab() {
  const { state, createReviewCase, updateReviewCase } = usePlatform()
  const { posState } = usePos()
  const navigate = useNavigate()

  const anomalies = useMemo(() => detectExtendedAnomalies(state, posState), [state, posState])
  const [selectedCase, setSelectedCase] = useState<ReviewCase | null>(null)
  const [assignee, setAssignee] = useState('David Lindqvist')
  const [notes, setNotes] = useState('')

  const completedClose = state.closeChecklist.filter((c) => c.completed).length
  const totalClose = state.closeChecklist.length
  const closePct = Math.round((completedClose / Math.max(1, totalClose)) * 100)

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
        <span>
          <strong>Risk Pattern Notice:</strong> Detected anomalies highlight statistical or policy outliers for human investigation — they do not represent confirmed fraud.
        </span>
      </div>

      {/* Extended Anomaly Detection Results */}
      <Card title={`Detected Financial Anomalies (${anomalies.length})`} subtitle="Live pattern scan across Banking, AP, and AR">
        <div className="space-y-3 text-xs">
          {anomalies.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="max-w-2xl space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={a.severity === 'Critical' || a.severity === 'High' ? 'rose' : 'amber'}>{a.severity}</Badge>
                  <Badge variant="neutral">{a.category}</Badge>
                  <span className="font-mono-num text-[11px] text-slate-500">{a.caseId} • {a.confidence}% conf</span>
                </div>
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <AlertOctagon className="h-4 w-4 text-rose-500" />
                  <span>{a.title}</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">{a.explanation}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {a.evidence.map((ev) => (
                    <span key={ev} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] dark:bg-slate-800">{ev}</span>
                  ))}
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <span className="font-mono-num text-sm font-bold text-rose-600">
                  Exposure: {formatMoney(a.estimatedExposureCents)}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(a.linkedRoute)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium dark:border-slate-700"
                  >
                    Open Source <ArrowRight className="inline h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      createReviewCase({
                        title: a.title,
                        description: a.explanation,
                        entityType: a.category,
                        entityId: a.transactionRef,
                        severity: a.severity,
                        aiExplanation: a.explanation,
                        category: a.category,
                        confidence: a.confidence,
                        estimatedExposureCents: a.estimatedExposureCents,
                      })
                    }
                    className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
                  >
                    Open Investigation
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Investigation Cases */}
      <Card title={`Investigation Cases (${state.reviewCases.length})`} subtitle="Click any case to assign reviewer, add notes, or resolve">
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {state.reviewCases.map((rc) => (
            <div
              key={rc.id}
              onClick={() => {
                setSelectedCase(rc)
                setAssignee(rc.assignedTo ?? 'David Lindqvist')
                setNotes(rc.notes ?? '')
              }}
              className="flex cursor-pointer flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{rc.title}</span>
                  <Badge variant={statusVariant(rc.severity)}>{rc.severity}</Badge>
                  <Badge variant={statusVariant(rc.status)}>{rc.status}</Badge>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  Assigned: {rc.assignedTo ?? 'Unassigned'} • Created by {rc.createdBy}
                </div>
              </div>
              <span className="text-emerald-600 font-semibold">Inspect Case →</span>
            </div>
          ))}
        </div>
      </Card>

      {/* AI Financial Close Assistant */}
      <Card
        title="AI Financial Close Assistant (Dec 2026)"
        subtitle="Guided close readiness — never automatically closes or locks fiscal periods"
        action={<Badge variant={closePct === 100 ? 'emerald' : 'amber'}>Readiness: {closePct}%</Badge>}
      >
        <div className="space-y-2 text-xs">
          {state.closeChecklist
            .filter((c) => !c.completed)
            .map((item) => (
              <div key={item.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                <div>
                  <div className="font-semibold">{item.title}</div>
                  <div className="text-[11px] text-slate-500">
                    {item.category} • AI Note: Incomplete close task prevents final Controller period lock.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(item.linkedRoute)}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                >
                  Resolve in Module
                </button>
              </div>
            ))}
        </div>
      </Card>

      {/* Investigation Detail Modal */}
      <Modal
        open={!!selectedCase}
        onClose={() => setSelectedCase(null)}
        title={selectedCase?.title ?? 'Investigation Case'}
        subtitle={selectedCase ? `Status: ${selectedCase.status} • Severity: ${selectedCase.severity}` : ''}
      >
        {selectedCase && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              <div className="font-semibold">AI Detection Explanation</div>
              <p className="mt-1 text-slate-600 dark:text-slate-300">{selectedCase.aiExplanation}</p>
            </div>
            <div>
              <label className="mb-1 block font-medium">Assign Reviewer</label>
              <select value={assignee} onChange={(e) => setAssignee(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                {state.users.map((u) => (
                  <option key={u.id} value={u.name}>{u.name} ({u.role})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Investigation Notes</label>
              <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Record evidence, vendor confirmation, or escalation notes..." className="w-full rounded-xl border border-slate-200 p-3 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  updateReviewCase(selectedCase.id, { assignedTo: assignee, notes, status: 'Dismissed', resolutionDecision: 'Marked Legitimate / Dismissed' })
                  setSelectedCase(null)
                }}
                className="rounded-xl border border-slate-200 px-3 py-2 font-medium"
              >
                Mark Legitimate
              </button>
              <button
                type="button"
                onClick={() => {
                  updateReviewCase(selectedCase.id, { assignedTo: assignee, notes, status: 'Escalated', resolutionDecision: 'Escalated to CFO' })
                  setSelectedCase(null)
                }}
                className="rounded-xl bg-rose-600 px-3 py-2 font-semibold text-white"
              >
                Escalate
              </button>
              <button
                type="button"
                onClick={() => {
                  updateReviewCase(selectedCase.id, { assignedTo: assignee, notes, status: 'Approved', resolutionDecision: 'Resolved' })
                  setSelectedCase(null)
                }}
                className="rounded-xl bg-emerald-600 px-3 py-2 font-semibold text-white"
              >
                Resolve Case
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
