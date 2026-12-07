import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bot, Copy, Send, ShieldAlert, Sparkles, X } from 'lucide-react'
import { usePlatform } from '../../store/PlatformContext'
import { usePos } from '../../store/PosContext'
import { answerCopilotQuery } from '../../services/aiIntelligenceEngine'
import { Badge } from '../ui/Badge'

interface ChatMessage {
  id: string
  role: 'assistant' | 'user'
  text: string
  refs?: string[]
  structuredRows?: Array<{ label: string; value: string }>
  actionPath?: string
  actionLabel?: string
  followUps?: string[]
}

const INITIAL_PROMPTS = [
  'What is our current financial position?',
  'How much cash do we have across all bank accounts?',
  'Which customers have overdue invoices?',
  'What payments are due in the next 30 days?',
  'Are there unusual transactions that require attention?',
]

export function AICopilotDrawer({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { state, notify } = usePlatform()
  const { posState } = usePos()
  const navigate = useNavigate()
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hello. I am OTZAR Copilot (Simulated Rule-Based AI). Ask about your cash position, P&L, overdue AR, upcoming AP, unreconciled bank transactions, or KESAFOR liquidity forecasts.',
      followUps: INITIAL_PROMPTS.slice(0, 3),
    },
  ])

  const handleSend = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text: trimmed }
    const res = answerCopilotQuery(trimmed, state, posState)
    const reply: ChatMessage = {
      id: `ai-${Date.now()}`,
      role: 'assistant',
      text: res.text,
      refs: res.refs,
      structuredRows: res.structuredRows,
      actionPath: res.actionPath,
      actionLabel: res.actionLabel,
      followUps: res.followUps,
    }
    setMessages((prev) => [...prev, userMsg, reply])
    setInput('')
  }

  const copyResponse = (m: ChatMessage) => {
    const lines = [m.text]
    if (m.structuredRows) {
      lines.push(...m.structuredRows.map((r) => `- ${r.label}: ${r.value}`))
    }
    navigator.clipboard?.writeText(lines.join('\n')).catch(() => {})
    notify({ type: 'info', title: 'Copilot response copied' })
  }

  if (!open) return null

  return (
    <aside className="no-print fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-100 bg-[#0A1628] px-5 py-4 text-white dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">OTZAR Copilot</span>
              <Badge variant="emerald" className="text-[10px]">Simulated AI</Badge>
            </div>
            <p className="text-[11px] text-slate-400">Grounded in live OTZAR &amp; KESAFOR data</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          aria-label="Close Copilot"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex items-center gap-2 border-b border-amber-200/70 bg-amber-50/70 px-4 py-2 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
        <span>Guardrail active: AI cannot silently post journals or execute payments.</span>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[92%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'bg-slate-900 text-white dark:bg-emerald-600'
                  : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100'
              }`}
            >
              {m.role === 'assistant' && (
                <div className="mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    <Bot className="h-3 w-3" /> OTZAR Intelligence
                  </span>
                  <button
                    type="button"
                    onClick={() => copyResponse(m)}
                    className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    title="Copy response"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                </div>
              )}
              <div className="whitespace-pre-line">{m.text}</div>

              {m.structuredRows && m.structuredRows.length > 0 && (
                <div className="mt-2.5 divide-y divide-slate-200/70 rounded-xl border border-slate-200 bg-white px-3 py-1.5 dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900">
                  {m.structuredRows.map((row, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 py-1.5 text-[11px]">
                      <span className="truncate text-slate-500">{row.label}</span>
                      <span className="shrink-0 font-mono-num font-semibold">{row.value}</span>
                    </div>
                  ))}
                </div>
              )}

              {m.refs && m.refs.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {m.refs.slice(0, 4).map((r) => (
                    <span
                      key={r}
                      className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 shadow-2xs dark:bg-slate-900 dark:text-slate-300"
                    >
                      {r}
                    </span>
                  ))}
                </div>
              )}

              {m.actionPath && m.actionLabel && (
                <button
                  type="button"
                  onClick={() => {
                    navigate(m.actionPath!)
                    onClose()
                  }}
                  className="mt-2.5 inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
                >
                  {m.actionLabel}
                </button>
              )}

              {m.followUps && m.followUps.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1">
                  {m.followUps.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => handleSend(f)}
                      className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-600 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      {f}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-slate-100 p-3 dark:border-slate-800">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleSend(input)
          }}
          className="flex items-center gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask OTZAR Copilot about cash, GL, AP/AR, close..."
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <button
            type="submit"
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-white hover:bg-emerald-700"
            aria-label="Send message"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </aside>
  )
}
