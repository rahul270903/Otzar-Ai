import { useNavigate } from 'react-router-dom'
import { ArrowRight, CheckCircle2, AlertTriangle, Clock, XCircle, MinusCircle } from 'lucide-react'
import type { UnifiedTransactionRecord, WorkflowStepStatus } from '../../types/unifiedTransaction'
import { formatMoney } from '../../utils/money'
import { Badge } from '../ui/Badge'
import { Modal } from '../ui/Modal'

function stepIcon(status: WorkflowStepStatus) {
  switch (status) {
    case 'Completed':
      return <CheckCircle2 className="h-4 w-4 text-emerald-600" />
    case 'Pending':
      return <Clock className="h-4 w-4 text-amber-500" />
    case 'Failed':
      return <XCircle className="h-4 w-4 text-rose-600" />
    case 'NotApplicable':
      return <MinusCircle className="h-4 w-4 text-slate-400" />
  }
}

export function TransactionExplorerModal({
  transaction,
  onClose,
}: {
  transaction: UnifiedTransactionRecord | null
  onClose: () => void
}) {
  const navigate = useNavigate()

  if (!transaction) return null

  return (
    <Modal
      open={Boolean(transaction)}
      onClose={onClose}
      title={`Transaction Traceability • ${transaction.referenceNumber}`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Header Summary */}
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <span className="text-slate-500">Store</span>
            <p className="font-semibold text-slate-900 dark:text-white">{transaction.storeName}</p>
          </div>
          <div>
            <span className="text-slate-500">Customer</span>
            <p className="font-semibold text-slate-900 dark:text-white">{transaction.customerName}</p>
          </div>
          <div>
            <span className="text-slate-500">Total Amount</span>
            <p className="font-semibold text-slate-900 dark:text-white">
              {formatMoney(transaction.amountCents, transaction.currency)}
            </p>
          </div>
          <div>
            <span className="text-slate-500">Lifecycle Status</span>
            <div className="mt-0.5">
              <Badge variant={transaction.hasMissingConnection ? 'amber' : 'emerald'}>
                {transaction.status}
              </Badge>
            </div>
          </div>
        </div>

        {/* Connected Workflow Pipeline */}
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Cross-Module Workflow Pipeline
          </h4>
          <div className="space-y-2">
            {transaction.workflowSteps.map((step, idx) => (
              <div
                key={step.step}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] font-mono text-slate-400">{idx + 1}.</span>
                  {stepIcon(step.status)}
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{step.step}</p>
                    {step.detail && <p className="text-slate-500">{step.detail}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {step.referenceId && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {step.referenceId}
                    </span>
                  )}
                  <Badge
                    variant={
                      step.status === 'Completed'
                        ? 'emerald'
                        : step.status === 'Failed'
                          ? 'rose'
                          : step.status === 'Pending'
                            ? 'amber'
                            : 'sky'
                    }
                  >
                    {step.status}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </div>

        {transaction.hasMissingConnection && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              One or more downstream connections are pending or failed. Use Integration Health to
              reconcile or post adjustment entries.
            </span>
          </div>
        )}

        {/* Linked Module Deep Links */}
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Linked Records & Module Navigation
          </h4>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                onClose()
                navigate('/gl')
              }}
              className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
            >
              <span>GL Journals ({transaction.journalEntryIds.length})</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                navigate('/pos/inventory')
              }}
              className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
            >
              <span>Stock Movements ({transaction.stockMovementIds.length})</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                navigate('/banking')
              }}
              className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
            >
              <span>Bank Feeds ({transaction.bankTransactionIds.length})</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                navigate('/ar')
              }}
              className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
            >
              <span>AR Invoices ({transaction.customerInvoiceIds.length})</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                navigate('/kesafor')
              }}
              className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
            >
              <span>KESAFOR Treasury</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                navigate('/governance')
              }}
              className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
            >
              <span>Audit Events ({transaction.auditEventIds.length})</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
