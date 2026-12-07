import { Bot, Play, Power } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'

export function AIAgentsTab() {
  const { state, toggleAIAgent, runAIAgent } = usePlatform()
  const agents = state.aiAgents ?? []

  return (
    <div className="space-y-6">
      <Card
        title="OTZAR Ai Finance Agents (7 Specialized Agents)"
        subtitle="Simulated rule-based agents that analyze live OTZAR & KESAFOR records — human approval is required for material actions"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {agents.map((agent) => (
            <div key={agent.id} className="flex flex-col justify-between rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
                      <Bot className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold">{agent.name}</h3>
                      <Badge variant={agent.enabled ? 'emerald' : 'neutral'}>
                        {agent.enabled ? 'Enabled' : 'Disabled'}
                      </Badge>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleAIAgent(agent.id)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 dark:border-slate-700"
                    title={agent.enabled ? 'Disable agent' : 'Enable agent'}
                  >
                    <Power className="h-3.5 w-3.5" />
                  </button>
                </div>

                <p className="mt-2.5 text-slate-600 dark:text-slate-400">{agent.description}</p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {agent.capabilities.map((cap) => (
                    <span key={cap} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium dark:bg-slate-800">
                      {cap}
                    </span>
                  ))}
                </div>
                {agent.lastSummary && (
                  <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                    <strong>Last Run:</strong> {agent.lastSummary}
                  </div>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="text-[11px] text-slate-400">
                  {agent.lastRunAt ? `Updated ${agent.lastRunAt.slice(0, 16).replace('T', ' ')}` : 'Not run yet'}
                </span>
                <button
                  type="button"
                  disabled={!agent.enabled}
                  onClick={() => runAIAgent(agent.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  <Play className="h-3 w-3" /> Run Scan (Sim)
                </button>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
