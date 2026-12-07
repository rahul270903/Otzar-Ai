import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { Badge } from '../components/ui/Badge'
import { AIOverviewTab } from '../components/ai/AIOverviewTab'
import { AICategorizationTab } from '../components/ai/AICategorizationTab'
import { AIAnomaliesTab } from '../components/ai/AIAnomaliesTab'
import { AIPredictiveTab } from '../components/ai/AIPredictiveTab'
import { AIAgentsTab } from '../components/ai/AIAgentsTab'
import { AIAutomationTab } from '../components/ai/AIAutomationTab'

type AITab =
  | 'overview'
  | 'categorization'
  | 'anomalies'
  | 'predictive'
  | 'agents'
  | 'automation'

const AI_TABS: Array<{ id: AITab; label: string }> = [
  { id: 'overview', label: 'Insights & Summaries' },
  { id: 'categorization', label: 'Categorization & Journal AI' },
  { id: 'anomalies', label: 'Anomalies & Close AI' },
  { id: 'predictive', label: 'Predictive & AP/AR AI' },
  { id: 'agents', label: 'AI Finance Agents (7)' },
  { id: 'automation', label: 'Workflow Automation' },
]

export function AIIntelligencePage() {
  const [tab, setTab] = useState<AITab>('overview')

  return (
    <div className="space-y-6">
      {/* AI Governance & Workspace Header */}
      <div className="no-print rounded-2xl border border-emerald-500/30 bg-[#0A1628] p-6 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold tracking-tight">OTZAR AI Finance Intelligence</h2>
                <Badge variant="emerald">Simulated Rule-Based AI</Badge>
                <Badge variant="amber">Human-in-the-Loop</Badge>
              </div>
              <p className="mt-1 text-xs text-slate-300">
                Explainable anomaly detection, transaction categorization, journal preparation, predictive analytics, 7 AI finance agents &amp; workflow automation.
                AI never silently posts journals, releases payments, or locks periods.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
          {AI_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-white/10 text-slate-200 hover:bg-white/15'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && <AIOverviewTab />}
      {tab === 'categorization' && <AICategorizationTab />}
      {tab === 'anomalies' && <AIAnomaliesTab />}
      {tab === 'predictive' && <AIPredictiveTab />}
      {tab === 'agents' && <AIAgentsTab />}
      {tab === 'automation' && <AIAutomationTab />}
    </div>
  )
}
