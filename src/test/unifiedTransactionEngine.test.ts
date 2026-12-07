import { describe, expect, it } from 'vitest'
import { INITIAL_PLATFORM_STATE } from '../data/seedData'
import { INITIAL_POS_STATE } from '../data/posSeedData'
import { answerCopilotQuery, detectExtendedAnomalies } from '../services/aiIntelligenceEngine'
import { analyzeIntegrationHealth, buildUnifiedTransactions } from '../services/unifiedTransactionEngine'

describe('Unified Transaction Engine & POS AI Intelligence', () => {
  it('builds unified transaction records with 5-step workflow pipelines', () => {
    const unified = buildUnifiedTransactions(INITIAL_PLATFORM_STATE, INITIAL_POS_STATE)
    expect(unified.length).toBeGreaterThan(0)
    expect(unified[0].workflowSteps).toHaveLength(5)
    expect(unified[0].workflowSteps.map((s) => s.step)).toEqual([
      'POS Sale',
      'Inventory Updated',
      'Accounting Posted',
      'Payment Reconciled',
      'Treasury Updated',
    ])
  })

  it('computes cross-module integration health report', () => {
    const report = analyzeIntegrationHealth(INITIAL_PLATFORM_STATE, INITIAL_POS_STATE)
    expect(report.totalTransactionsChecked).toBeGreaterThan(0)
    expect(report.healthScorePct).toBeGreaterThanOrEqual(0)
    expect(report.healthScorePct).toBeLessThanOrEqual(100)
  })

  it('answers retail POS Copilot queries using live POS state', () => {
    const storeRes = answerCopilotQuery(
      'Which store generated the most revenue?',
      INITIAL_PLATFORM_STATE,
      INITIAL_POS_STATE,
    )
    expect(storeRes.text).toContain('POS revenue')
    expect(storeRes.actionPath).toBe('/pos/analytics')

    const gpRes = answerCopilotQuery(
      'What is our gross profit?',
      INITIAL_PLATFORM_STATE,
      INITIAL_POS_STATE,
    )
    expect(gpRes.text).toContain('Gross Profit')
  })

  it('detects POS anomalies alongside core finance anomalies', () => {
    const anomalies = detectExtendedAnomalies(INITIAL_PLATFORM_STATE, INITIAL_POS_STATE)
    expect(Array.isArray(anomalies)).toBe(true)
    expect(anomalies.length).toBeGreaterThan(0)
  })
})
