import React from 'react'
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { INITIAL_PLATFORM_STATE } from '../data/seedData'
import {
  answerCopilotQuery,
  classifyBankTransaction,
  detectExtendedAnomalies,
  generateExecutiveSummaryReport,
  generatePredictiveProjections,
} from '../services/aiIntelligenceEngine'
import { computeTrialBalance } from '../services/accountingEngine'
import { PlatformProvider, usePlatform } from '../store/PlatformContext'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <PlatformProvider>{children}</PlatformProvider>
)

describe('Phase 4: AI Finance Intelligence & Automation', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('answers Copilot queries using live application data and states budget limitations', () => {
    const cashAns = answerCopilotQuery('How much cash do we have across all bank accounts?', INITIAL_PLATFORM_STATE)
    expect(cashAns.text).toContain('6,073,000.00')
    expect(cashAns.structuredRows?.length).toBe(4)

    const overdueAns = answerCopilotQuery('Which customers have overdue invoices?', INITIAL_PLATFORM_STATE)
    expect(overdueAns.text).toContain('Apex Freight')

    const budgetAns = answerCopilotQuery('Show budget versus actual variance', INITIAL_PLATFORM_STATE)
    expect(budgetAns.text.toLowerCase()).toContain('no departmental budget')
  })

  it('detects extended anomalies and generates predictive projections & executive summary', () => {
    const anomalies = detectExtendedAnomalies(INITIAL_PLATFORM_STATE)
    expect(anomalies.some((a) => a.transactionRef === 'WIRE-99812-X')).toBe(true)

    const proj = generatePredictiveProjections(INITIAL_PLATFORM_STATE)
    expect(proj.points.length).toBe(4)
    expect(proj.confidencePct).toBeGreaterThan(0)

    const summary = generateExecutiveSummaryReport(INITIAL_PLATFORM_STATE)
    expect(summary).toContain('OTZAR Ai — EXECUTIVE FINANCIAL SUMMARY')
    expect(summary).toContain('BALANCED')
  })

  it('learns transaction classifications without silently posting to General Ledger', () => {
    const { result } = renderHook(() => usePlatform(), { wrapper })
    const tbBefore = computeTrialBalance(result.current.state.accounts)
    const tx = result.current.state.bankTransactions[0]

    act(() => {
      result.current.acceptTransactionClassification(tx.id, 'Enterprise SaaS Receipts', 'acc-4000', 'Accepted')
    })

    const learned = classifyBankTransaction(tx, result.current.state.accounts, result.current.state.learnedCategorizations)
    expect(learned.status).toBe('Accepted')
    expect(learned.confidence).toBe(99)

    // Must not silently post to GL
    const tbAfter = computeTrialBalance(result.current.state.accounts)
    expect(tbAfter.totalDebitCents).toBe(tbBefore.totalDebitCents)
  })

  it('executes AI Agents, Automation Rules, and Investigation Case updates with Audit logging', () => {
    const { result } = renderHook(() => usePlatform(), { wrapper })

    act(() => {
      const scan = result.current.runAIAgent('agt-tx')
      expect(scan.summary).toContain('bank transactions')
    })

    act(() => {
      result.current.createAutomationRule({
        name: 'Test Unreconciled Bank Alert',
        trigger: 'BankTxUnreconciled',
        action: 'CreateAlert',
        enabled: true,
      })
    })

    const rule = result.current.state.automationRules![0]
    act(() => {
      const exec = result.current.runAutomationRule(rule.id)
      expect(exec.result).toContain('unreconciled')
    })
    expect(result.current.state.automationRules![0].executionCount).toBe(1)

    const rc = result.current.state.reviewCases[0]
    act(() => {
      result.current.updateReviewCase(rc.id, { assignedTo: 'Marcus Thorne', status: 'UnderReview', notes: 'Verifying wire' })
    })
    expect(result.current.state.reviewCases[0].assignedTo).toBe('Marcus Thorne')
    expect(result.current.state.auditTrail[0].action).toBe('UPDATE_REVIEW_CASE')
  })
})
