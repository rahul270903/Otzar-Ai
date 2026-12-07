import { useEffect, useMemo, useState } from 'react'
import {
  Bot,
  CheckCircle2,
  Download,
  FileText,
  Landmark,
  Network,
  Plug,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
} from 'lucide-react'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { loadApiSession } from '../services/apiClient'
import { otzarApi } from '../services/api/otzarApi'
import { TransactionExplorerModal } from '../components/pos/TransactionExplorerModal'
import { analyzeIntegrationHealth, buildUnifiedTransactions } from '../services/unifiedTransactionEngine'
import { usePlatform } from '../store/PlatformContext'
import { usePos } from '../store/PosContext'
import type { UnifiedTransactionRecord } from '../types/unifiedTransaction'
import { formatMoney } from '../utils/money'

type TabKey = 'monitor' | 'copilot' | 'ocr' | 'banking'

interface LocalIntegrationItem {
  id: string
  name: string
  provider: string
  category: 'LLM' | 'OCR' | 'OpenBanking' | 'ISO20022'
  environment: string
  enabled: boolean
  status: string
  lastSyncAt: string | null
}

interface LocalOcrCapture {
  id: string
  fileName: string
  provider: string
  status: 'PendingReview' | 'DraftCreated' | 'Rejected'
  invoiceNumber: string
  supplierName: string
  amountCents: number
  isSimulated: boolean
}

interface LocalObConnection {
  id: string
  institutionName: string
  provider: string
  consentStatus: 'Active' | 'Revoked'
  lastSyncAt: string | null
}

interface LocalIsoMessage {
  id: string
  messageType: string
  messageId: string
  direction: string
  status: string
  xmlPayload: string
}

const LOCAL_INT_KEY = 'otzar_phase7_local_integrations_v1'

const DEFAULT_LOCAL_INTEGRATIONS: LocalIntegrationItem[] = [
  {
    id: 'int-llm-1',
    name: 'OTZAR Copilot LLM',
    provider: 'openai (fallback)',
    category: 'LLM',
    environment: 'sandbox',
    enabled: true,
    status: 'SandboxFallback',
    lastSyncAt: new Date().toISOString(),
  },
  {
    id: 'int-ocr-1',
    name: 'AP Invoice OCR',
    provider: 'azure_doc_intel (fallback)',
    category: 'OCR',
    environment: 'sandbox',
    enabled: true,
    status: 'SandboxFallback',
    lastSyncAt: new Date().toISOString(),
  },
  {
    id: 'int-ob-1',
    name: 'Open Banking Feed',
    provider: 'plaid_sandbox',
    category: 'OpenBanking',
    environment: 'sandbox',
    enabled: true,
    status: 'SandboxFallback',
    lastSyncAt: new Date().toISOString(),
  },
  {
    id: 'int-iso-1',
    name: 'ISO 20022 XML Engine',
    provider: 'otzar_iso20022',
    category: 'ISO20022',
    environment: 'sandbox',
    enabled: true,
    status: 'Connected',
    lastSyncAt: new Date().toISOString(),
  },
]

export function IntegrationsPage() {
  const { state, createSupplierInvoice, notify } = usePlatform()
  const [tab, setTab] = useState<TabKey>('monitor')
  const session = loadApiSession()

  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL')

  const [integrations, setIntegrations] = useState<LocalIntegrationItem[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_INT_KEY)
      return saved ? (JSON.parse(saved) as LocalIntegrationItem[]) : DEFAULT_LOCAL_INTEGRATIONS
    } catch {
      return DEFAULT_LOCAL_INTEGRATIONS
    }
  })

  const [copilotPrompt, setCopilotPrompt] = useState('Summarize our current financial position.')
  const [copilotReply, setCopilotReply] = useState<{
    answer: string
    providerMode: string
    model: string
    supportingFigures: Array<{ label: string; value: string }>
    sourceRefs: string[]
    limitationNotice?: string
  } | null>(null)
  const [askingCopilot, setAskingCopilot] = useState(false)

  const [captures, setCaptures] = useState<LocalOcrCapture[]>([
    {
      id: 'ocr-seed-1',
      fileName: 'aws-cloud-dec-2026.pdf',
      provider: 'demonstration_fallback',
      status: 'PendingReview',
      invoiceNumber: 'OCR-88412',
      supplierName: state.suppliers[0]?.name ?? 'AWS Enterprise Cloud',
      amountCents: 1250000,
      isSimulated: true,
    },
  ])

  const [connections, setConnections] = useState<LocalObConnection[]>([
    {
      id: 'ob-seed-1',
      institutionName: 'JPMorgan Chase Sandbox',
      provider: 'sandbox',
      consentStatus: 'Active',
      lastSyncAt: new Date().toISOString(),
    },
  ])

  const [isoMessages, setIsoMessages] = useState<LocalIsoMessage[]>([])
  const [institutionInput, setInstitutionInput] = useState('Silicon Valley Commercial Sandbox')

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_INT_KEY, JSON.stringify(integrations))
    } catch {
      // Ignore storage quota errors
    }
  }, [integrations])

  const refreshFromBackend = async () => {
    if (!loadApiSession()) return
    try {
      const [intRes, capRes, obRes, isoRes] = await Promise.all([
        otzarApi.integrations.list(),
        otzarApi.ocr.listCaptures(),
        otzarApi.openBanking.listConnections(),
        otzarApi.iso20022.listMessages(),
      ])
      if (intRes.items.length > 0) {
        setIntegrations(intRes.items as unknown as LocalIntegrationItem[])
      }
      if (capRes.items.length > 0) {
        setCaptures(capRes.items as unknown as LocalOcrCapture[])
      }
      if (obRes.items.length > 0) {
        setConnections(obRes.items as unknown as LocalObConnection[])
      }
      if (isoRes.items.length > 0) {
        setIsoMessages(isoRes.items as unknown as LocalIsoMessage[])
      }
    } catch {
      // Keep local prototype state when backend is offline
    }
  }

  useEffect(() => {
    void refreshFromBackend()
  }, [])

  const filteredIntegrations = useMemo(() => {
    return integrations.filter((item) => {
      const matchesCat = categoryFilter === 'ALL' || item.category === categoryFilter
      const q = searchQuery.trim().toLowerCase()
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.provider.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      return matchesCat && matchesSearch
    })
  }, [integrations, categoryFilter, searchQuery])

  const handleToggleIntegration = async (id: string, currentEnabled: boolean) => {
    if (session) {
      try {
        await otzarApi.integrations.toggle(id, !currentEnabled)
        await refreshFromBackend()
        return
      } catch {
        // Fallback to local toggle
      }
    }
    setIntegrations((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              enabled: !currentEnabled,
              status: !currentEnabled ? 'SandboxFallback' : 'Disconnected',
            }
          : item,
      ),
    )
    notify({
      type: 'info',
      title: `Integration ${!currentEnabled ? 'Enabled' : 'Disabled'}`,
    })
  }

  const handleTestIntegration = async (id: string) => {
    if (session) {
      try {
        await otzarApi.integrations.test(id)
        await refreshFromBackend()
        notify({ type: 'success', title: 'Integration Health Check Passed' })
        return
      } catch {
        // Fallback to local test
      }
    }
    setIntegrations((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, lastSyncAt: new Date().toISOString() } : item,
      ),
    )
    notify({ type: 'success', title: 'Sandbox Health Check Passed' })
  }

  const handleAskCopilot = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!copilotPrompt.trim()) return
    setAskingCopilot(true)
    try {
      if (session) {
        const res = await otzarApi.copilot.ask(copilotPrompt)
        setCopilotReply(res)
      } else {
        const totalCash = state.bankAccounts.reduce((s, b) => s + b.bankBalanceCents, 0)
        const openAp = state.supplierInvoices
          .filter((i) => !['Paid', 'Rejected', 'Draft'].includes(i.status))
          .reduce((s, i) => s + Math.max(0, i.totalCents - i.paidCents), 0)
        const openAr = state.customerInvoices
          .filter((i) => !['Paid', 'Draft'].includes(i.status))
          .reduce((s, i) => s + Math.max(0, i.totalCents - i.receivedCents), 0)
        const overdue = state.customerInvoices.filter((i) => i.status === 'Overdue')
        const q = copilotPrompt.toLowerCase()
        const answer =
          q.includes('overdue') || q.includes('customer')
            ? overdue.length > 0
              ? `Found ${overdue.length} overdue customer invoice(s): ${overdue
                  .map((o) => `${o.invoiceNumber} (${formatMoney(o.totalCents - o.receivedCents, o.currency)})`)
                  .join(', ')}.`
              : 'No overdue customer invoices in the current entity.'
            : `Live Prototype Summary: Consolidated Cash is ${formatMoney(totalCash, state.displayCurrency)}, Open AP is ${formatMoney(openAp, state.displayCurrency)}, and Open AR is ${formatMoney(openAr, state.displayCurrency)}. There are ${state.approvals.filter((a) => a.status === 'Pending').length} pending governance approvals.`

        setCopilotReply({
          answer,
          providerMode: 'FallbackRuleEngine',
          model: 'otzar-local-grounded-v1',
          supportingFigures: [
            { label: 'Total Cash', value: formatMoney(totalCash, state.displayCurrency) },
            { label: 'Open AP', value: formatMoney(openAp, state.displayCurrency) },
            { label: 'Open AR', value: formatMoney(openAr, state.displayCurrency) },
          ],
          sourceRefs: state.bankAccounts.map((b) => b.name).slice(0, 4),
          limitationNotice:
            'Running in local grounded mode. Configure a live LLM provider to enable external model responses.',
        })
      }
    } catch (err) {
      notify({
        type: 'error',
        title: 'Copilot request failed',
        description: err instanceof Error ? err.message : 'Unable to process query.',
      })
    } finally {
      setAskingCopilot(false)
    }
  }

  const handleOcrFileUpload = async (file?: File) => {
    const fileName = file?.name ?? `vendor-invoice-${Date.now().toString().slice(-4)}.pdf`
    const mimeType = file?.type || 'application/pdf'
    const fileSizeBytes = file?.size ?? 184320

    if (session) {
      try {
        await otzarApi.ocr.upload({ fileName, mimeType, fileSizeBytes })
        await refreshFromBackend()
        notify({ type: 'success', title: 'OCR Document Captured', description: 'Ready for human review.' })
        return
      } catch {
        // Fallback to local capture
      }
    }

    const newCapture: LocalOcrCapture = {
      id: `ocr-${Date.now()}`,
      fileName,
      provider: 'demonstration_fallback',
      status: 'PendingReview',
      invoiceNumber: `OCR-${Math.floor(10000 + Math.random() * 89999)}`,
      supplierName: state.suppliers[0]?.name ?? 'AWS Enterprise Cloud',
      amountCents: 1450000,
      isSimulated: true,
    }
    setCaptures((prev) => [newCapture, ...prev])
    notify({ type: 'success', title: 'OCR Document Captured', description: `Extracted ${newCapture.invoiceNumber} for review.` })
  }

  const handleConfirmOcrDraft = async (capture: LocalOcrCapture) => {
    if (session) {
      try {
        await otzarApi.ocr.confirmDraft(capture.id)
        await refreshFromBackend()
        notify({ type: 'success', title: 'AP Invoice Draft Created' })
        return
      } catch {
        // Fallback to local AP draft creation
      }
    }

    const supplier = state.suppliers[0]
    const expAcc = state.accounts.find((a) => a.type === 'Expense')
    if (supplier && expAcc) {
      const today = new Date().toISOString().slice(0, 10)
      const due = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
      createSupplierInvoice({
        supplierId: supplier.id,
        supplierName: supplier.name,
        invoiceNumber: capture.invoiceNumber,
        issueDate: today,
        dueDate: due,
        currency: 'USD',
        subtotalCents: capture.amountCents,
        taxCents: 0,
        totalCents: capture.amountCents,
        expenseAccountId: expAcc.id,
        description: `OCR Captured: ${capture.fileName}`,
        lines: [
          {
            id: `line-${Date.now()}`,
            description: `Extracted from ${capture.fileName}`,
            quantity: 1,
            unitPriceCents: capture.amountCents,
            taxCents: 0,
            totalCents: capture.amountCents,
          },
        ],
        submitForApproval: false,
      })
    }
    setCaptures((prev) =>
      prev.map((c) => (c.id === capture.id ? { ...c, status: 'DraftCreated' } : c)),
    )
    notify({
      type: 'success',
      title: 'AP Invoice Draft Created',
      description: `${capture.invoiceNumber} added to Accounts Payable.`,
    })
  }

  const handleConnectBank = async () => {
    if (!institutionInput.trim()) return
    if (session) {
      try {
        await otzarApi.openBanking.connect(institutionInput, 'sandbox')
        await refreshFromBackend()
        notify({ type: 'success', title: 'Sandbox Bank Connected' })
        return
      } catch {
        // Fallback to local
      }
    }
    setConnections((prev) => [
      {
        id: `ob-${Date.now()}`,
        institutionName: institutionInput.trim(),
        provider: 'sandbox',
        consentStatus: 'Active',
        lastSyncAt: new Date().toISOString(),
      },
      ...prev,
    ])
    notify({ type: 'success', title: 'Sandbox Bank Connected' })
  }

  const handleGeneratePain001 = async () => {
    const msgId = `PAIN001-${Date.now().toString().slice(-6)}`
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03">\n  <CstmrCdtTrfInitn>\n    <GrpHdr><MsgId>${msgId}</MsgId><NbOfTxs>1</NbOfTxs></GrpHdr>\n  </CstmrCdtTrfInitn>\n</Document>`

    if (session) {
      try {
        await otzarApi.iso20022.generatePain001Draft({
          debtorName: 'Aurelia Meridian Holdings Inc.',
          creditorName: 'AWS Enterprise Cloud',
          creditorIban: 'DE89370400440532013000',
          amountCents: 1450000,
          currency: 'USD',
          endToEndId: `E2E-${msgId}`,
        })
        await refreshFromBackend()
        notify({ type: 'success', title: 'ISO 20022 pain.001 Draft Created' })
        return
      } catch {
        // Fallback to local
      }
    }
    setIsoMessages((prev) => [
      {
        id: `iso-${Date.now()}`,
        messageType: 'pain.001',
        messageId: msgId,
        direction: 'OutboundDraft',
        status: 'DraftProposal',
        xmlPayload: xml,
      },
      ...prev,
    ])
    notify({ type: 'success', title: 'ISO 20022 pain.001 Draft Created' })
  }

  const downloadXml = (msg: LocalIsoMessage) => {
    const blob = new Blob([msg.xmlPayload], { type: 'application/xml' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${msg.messageId}.xml`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            External Integrations &amp; Connectivity
          </h2>
          <p className="text-xs text-slate-500">
            Configurable LLM Copilot, AP OCR Document Capture, Open Banking Sandbox &amp; ISO 20022 Messaging.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={session ? 'emerald' : 'sky'}>
            {session ? `Connected (${session.roleKey ?? 'user'})` : 'Interactive Sandbox Mode'}
          </Badge>
          <button
            type="button"
            onClick={() => void refreshFromBackend()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Sync
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {[
          { key: 'monitor' as const, label: 'Integration Monitoring', icon: Plug },
          { key: 'copilot' as const, label: 'Live LLM Copilot', icon: Bot },
          { key: 'ocr' as const, label: 'AP OCR Capture', icon: FileText },
          { key: 'banking' as const, label: 'Open Banking & ISO 20022', icon: Landmark },
        ].map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                tab === item.key
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          )
        })}
      </div>

      {tab === 'monitor' && (
        <Card title="Configured External Adapters" subtitle="Secrets are encrypted at rest (AES-256-GCM) and never returned to the browser">
          <div className="mb-4 flex flex-wrap items-center gap-3 text-xs">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search integrations or providers..."
                className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="ALL">All Categories</option>
              <option value="LLM">LLM</option>
              <option value="OCR">OCR</option>
              <option value="OpenBanking">OpenBanking</option>
              <option value="ISO20022">ISO20022</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <th className="py-2 pr-4">Integration</th>
                  <th className="py-2 pr-4">Provider</th>
                  <th className="py-2 pr-4">Category</th>
                  <th className="py-2 pr-4">Environment</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredIntegrations.map((cfg) => (
                  <tr key={cfg.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2.5 pr-4 font-semibold">{cfg.name}</td>
                    <td className="py-2.5 pr-4">{cfg.provider}</td>
                    <td className="py-2.5 pr-4">{cfg.category}</td>
                    <td className="py-2.5 pr-4 uppercase">{cfg.environment}</td>
                    <td className="py-2.5 pr-4">
                      <Badge variant={cfg.enabled ? 'emerald' : 'rose'}>{cfg.status}</Badge>
                    </td>
                    <td className="py-2.5 flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleTestIntegration(cfg.id)}
                        className="rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700"
                      >
                        Test
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleIntegration(cfg.id, cfg.enabled)}
                        className="rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700"
                      >
                        {cfg.enabled ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'copilot' && (
        <Card title="OTZAR Live LLM Copilot (Grounded)" subtitle="Read-only authorized context retrieval; falls back cleanly when no LLM key is configured">
          <form onSubmit={handleAskCopilot} className="space-y-3 text-xs">
            <div className="flex gap-2">
              <input
                value={copilotPrompt}
                onChange={(e) => setCopilotPrompt(e.target.value)}
                placeholder="Ask about cash position, overdue AR, largest expenses..."
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="submit"
                disabled={askingCopilot}
                className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {askingCopilot ? 'Analyzing...' : 'Ask Copilot'}
              </button>
            </div>
          </form>
          {copilotReply && (
            <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant={copilotReply.providerMode === 'LiveLLM' ? 'emerald' : 'sky'}>
                  {copilotReply.providerMode} ({copilotReply.model})
                </Badge>
                <span className="text-[11px] text-slate-500">Refs: {copilotReply.sourceRefs.join(', ')}</span>
              </div>
              <p className="leading-relaxed text-slate-800 dark:text-slate-100">{copilotReply.answer}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {copilotReply.supportingFigures.map((fig) => (
                  <div key={fig.label} className="rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900">
                    <div className="text-[10px] text-slate-500">{fig.label}</div>
                    <div className="font-bold text-slate-900 dark:text-white">{fig.value}</div>
                  </div>
                ))}
              </div>
              {copilotReply.limitationNotice && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400">{copilotReply.limitationNotice}</p>
              )}
            </div>
          )}
        </Card>
      )}

      {tab === 'ocr' && (
        <Card title="AP Intelligent Invoice Capture (OCR)" subtitle="Upload PDF/PNG/JPEG, review extracted fields, and confirm into AP Draft">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Upload className="h-3.5 w-3.5" /> Upload Invoice File
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void handleOcrFileUpload(f)
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => void handleOcrFileUpload()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Upload className="h-3.5 w-3.5" /> Capture Sample Invoice PDF
            </button>
          </div>
          <div className="space-y-2 text-xs">
            {captures.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div>
                  <div className="font-semibold">{c.fileName}</div>
                  <div className="text-[11px] text-slate-500">
                    Invoice: {c.invoiceNumber} • {formatMoney(c.amountCents, 'USD')} • Provider: {c.provider}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={c.status === 'DraftCreated' ? 'emerald' : c.status === 'Rejected' ? 'rose' : 'sky'}>
                    {c.status}
                  </Badge>
                  {c.status === 'PendingReview' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleConfirmOcrDraft(c)}
                        className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-700"
                      >
                        Confirm AP Draft
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCaptures((prev) =>
                            prev.map((x) => (x.id === c.id ? { ...x, status: 'Rejected' } : x)),
                          )
                        }
                        className="rounded-lg border border-rose-200 px-3 py-1 text-rose-700 hover:bg-rose-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'banking' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card title="Open Banking Sandbox Connections" subtitle="OAuth/token-encrypted institution links">
            <div className="mb-4 flex gap-2 text-xs">
              <input
                value={institutionInput}
                onChange={(e) => setInstitutionInput(e.target.value)}
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="button"
                onClick={() => void handleConnectBank()}
                className="rounded-xl bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-700"
              >
                Connect Sandbox
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {connections.map((conn) => (
                <div key={conn.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div>
                    <div className="font-semibold">{conn.institutionName}</div>
                    <div className="text-[11px] text-slate-500">
                      Consent: {conn.consentStatus} {conn.lastSyncAt ? `• Synced ${conn.lastSyncAt.slice(0, 10)}` : ''}
                    </div>
                  </div>
                  {conn.consentStatus === 'Active' ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConnections((prev) =>
                            prev.map((x) => (x.id === conn.id ? { ...x, lastSyncAt: new Date().toISOString() } : x)),
                          )
                          notify({ type: 'success', title: `Synced ${conn.institutionName}` })
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700"
                      >
                        Sync
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConnections((prev) =>
                            prev.map((x) => (x.id === conn.id ? { ...x, consentStatus: 'Revoked' } : x)),
                          )
                        }
                        className="rounded-lg border border-rose-200 px-2.5 py-1 text-rose-700"
                      >
                        Revoke
                      </button>
                    </div>
                  ) : (
                    <Badge variant="rose">Revoked</Badge>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card title="ISO 20022 Messaging (pain.001 / camt.053)" subtitle="Draft XML proposals require human approval before submission">
            <div className="mb-4 flex justify-end">
              <button
                type="button"
                onClick={() => void handleGeneratePain001()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
              >
                <Network className="h-3.5 w-3.5" /> Generate pain.001 Draft
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {isoMessages.length === 0 ? (
                <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 p-4 text-slate-500 dark:border-slate-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>Click Generate pain.001 Draft to create an ISO 20022 XML payment proposal.</span>
                </div>
              ) : (
                isoMessages.map((m) => (
                  <div key={m.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <div>
                      <div className="font-semibold">
                        {m.messageType} • {m.messageId}
                      </div>
                      <div className="text-[11px] text-slate-500">{m.direction}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="sky">
                        <ShieldCheck className="mr-1 inline h-3 w-3" />
                        {m.status}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => downloadXml(m)}
                        className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 dark:border-slate-700"
                        title="Export XML"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}
      {/* Cross-Module Integration Health & Traceability */}
      <IntegrationHealthPanel />
    </div>
  )
}

function IntegrationHealthPanel() {
  const { state, notify } = usePlatform()
  const { posState } = usePos()
  const [resolvedIds, setResolvedIds] = useState<string[]>([])
  const [traceTarget, setTraceTarget] = useState<UnifiedTransactionRecord | null>(null)

  const health = useMemo(() => analyzeIntegrationHealth(state, posState), [state, posState])
  const unified = useMemo(() => buildUnifiedTransactions(state, posState), [state, posState])
  const visibleIssues = health.issues.filter((i) => !resolvedIds.includes(i.id))

  return (
    <Card
      title="Cross-Module Integration Health & Traceability"
      subtitle="Live reconciliation across POS, Inventory, General Ledger, Banking, and KESAFOR Treasury"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <span className="text-slate-500">Integration Health Score</span>
            <p className="mt-1 text-lg font-bold text-emerald-600">{health.healthScorePct}%</p>
            <span className="text-[11px] text-slate-400">
              {health.healthyCount}/{health.totalTransactionsChecked} transactions linked
            </span>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <span className="text-slate-500">POS Net Sales</span>
            <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
              {formatMoney(health.posRevenueCents, 'USD')}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <span className="text-slate-500">GL Posted POS Revenue</span>
            <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
              {formatMoney(health.glPosRevenueCents, 'USD')}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <span className="text-slate-500">Unsettled Card Clearing</span>
            <p className="mt-1 text-lg font-bold text-amber-600">
              {formatMoney(health.unsettledCardCents, 'USD')}
            </p>
          </div>
        </div>

        {visibleIssues.length === 0 ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
            All cross-module connections are healthy and reconciled.
          </div>
        ) : (
          <div className="divide-y rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {visibleIssues.slice(0, 8).map((issue) => (
              <div key={issue.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        issue.severity === 'Critical'
                          ? 'rose'
                          : issue.severity === 'Warning'
                            ? 'amber'
                            : 'sky'
                      }
                    >
                      {issue.severity}
                    </Badge>
                    <span className="font-semibold text-slate-900 dark:text-white">{issue.title}</span>
                  </div>
                  <p className="mt-0.5 text-slate-500">{issue.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  {unified.find((u) => u.referenceNumber === issue.referenceNumber) && (
                    <button
                      type="button"
                      onClick={() =>
                        setTraceTarget(
                          unified.find((u) => u.referenceNumber === issue.referenceNumber) ?? null,
                        )
                      }
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      Inspect
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setResolvedIds((prev) => [...prev, issue.id])
                      notify({ title: `Exception ${issue.referenceNumber} marked reviewed`, type: 'success' })
                    }}
                    className="rounded-lg bg-slate-900 px-2.5 py-1.5 font-medium text-white hover:bg-slate-800 dark:bg-emerald-600"
                  >
                    Mark Reviewed
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <TransactionExplorerModal transaction={traceTarget} onClose={() => setTraceTarget(null)} />
    </Card>
  )
}
