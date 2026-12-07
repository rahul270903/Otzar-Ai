import React from 'react'
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { INITIAL_PLATFORM_STATE } from '../data/seedData'
import {
  computeCashPosition,
  computeFXExposure,
  computeTreasuryAlerts,
  computeTrialBalance,
  generateTreasuryForecast,
} from '../services/accountingEngine'
import { PlatformProvider, usePlatform } from '../store/PlatformContext'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <PlatformProvider>{children}</PlatformProvider>
)

describe('Phase 3: KESAFOR Ai Treasury Management', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('generates 7D, 30D, 90D, and 12M forecasts from actual AP/AR records', () => {
    const cash = computeCashPosition(
      INITIAL_PLATFORM_STATE.bankAccounts,
      INITIAL_PLATFORM_STATE.customerInvoices,
      INITIAL_PLATFORM_STATE.supplierInvoices,
      'USD',
    )

    const fc7 = generateTreasuryForecast(cash, 7, 'Base', INITIAL_PLATFORM_STATE.customerInvoices, INITIAL_PLATFORM_STATE.supplierInvoices)
    const fc30 = generateTreasuryForecast(cash, 30, 'Base', INITIAL_PLATFORM_STATE.customerInvoices, INITIAL_PLATFORM_STATE.supplierInvoices)
    const fc90 = generateTreasuryForecast(cash, 90, 'Base', INITIAL_PLATFORM_STATE.customerInvoices, INITIAL_PLATFORM_STATE.supplierInvoices)
    const fc365 = generateTreasuryForecast(cash, 365, 'Base', INITIAL_PLATFORM_STATE.customerInvoices, INITIAL_PLATFORM_STATE.supplierInvoices)

    expect(fc7.points.length).toBe(7)
    expect(fc30.points.length).toBe(6)
    expect(fc90.points.length).toBe(9)
    expect(fc365.points.length).toBe(12)
  })

  it('computes FX exposure and treasury alerts from live OTZAR state', () => {
    const cash = computeCashPosition(
      INITIAL_PLATFORM_STATE.bankAccounts,
      INITIAL_PLATFORM_STATE.customerInvoices,
      INITIAL_PLATFORM_STATE.supplierInvoices,
      'USD',
    )
    const fc30 = generateTreasuryForecast(cash, 30, 'Base', INITIAL_PLATFORM_STATE.customerInvoices, INITIAL_PLATFORM_STATE.supplierInvoices)

    const alerts = computeTreasuryAlerts(
      cash,
      fc30,
      INITIAL_PLATFORM_STATE.bankAccounts,
      INITIAL_PLATFORM_STATE.supplierInvoices,
      INITIAL_PLATFORM_STATE.bankTransactions,
      'USD',
    )
    expect(alerts.length).toBeGreaterThan(0)
    expect(alerts.some((a) => a.category === 'Anomaly')).toBe(true)

    const fx = computeFXExposure(
      INITIAL_PLATFORM_STATE.bankAccounts,
      INITIAL_PLATFORM_STATE.customerInvoices,
      INITIAL_PLATFORM_STATE.supplierInvoices,
      'USD',
    )
    expect(fx.some((r) => r.currency === 'EUR')).toBe(true)
    expect(fx.some((r) => r.currency === 'GBP')).toBe(true)
  })

  it('validates bank balances and enforces Propose -> Approve -> Execute transfer lifecycle', () => {
    const { result } = renderHook(() => usePlatform(), { wrapper })

    // Exceeds source balance -> must fail
    act(() => {
      const bad = result.current.proposeTreasuryTransfer({
        fromBankAccountId: 'bank-1',
        toBankAccountId: 'bank-2',
        amountCents: 9_999_999_999,
        purpose: 'Overdraft test',
      })
      expect(bad.ok).toBe(false)
    })

    const b1Before = result.current.state.bankAccounts.find((b) => b.id === 'bank-1')!.bankBalanceCents
    const b2Before = result.current.state.bankAccounts.find((b) => b.id === 'bank-2')!.bankBalanceCents

    // Valid transfer proposal
    act(() => {
      const ok = result.current.proposeTreasuryTransfer({
        fromBankAccountId: 'bank-1',
        toBankAccountId: 'bank-2',
        amountCents: 10_000_000, // $100,000
        purpose: 'Reserve sweep test',
      })
      expect(ok.ok).toBe(true)
    })

    const trf = result.current.state.treasuryTransfers[0]
    expect(trf.status).toBe('Proposed')

    act(() => {
      expect(result.current.approveTreasuryTransfer(trf.id).ok).toBe(true)
    })
    expect(result.current.state.treasuryTransfers[0].status).toBe('Approved')

    act(() => {
      expect(result.current.executeTreasuryTransfer(trf.id).ok).toBe(true)
    })
    expect(result.current.state.treasuryTransfers[0].status).toBe('Executed')

    // Duplicate execution must fail
    act(() => {
      expect(result.current.executeTreasuryTransfer(trf.id).ok).toBe(false)
    })

    const b1After = result.current.state.bankAccounts.find((b) => b.id === 'bank-1')!.bankBalanceCents
    const b2After = result.current.state.bankAccounts.find((b) => b.id === 'bank-2')!.bankBalanceCents
    expect(b1After).toBe(b1Before - 10_000_000)
    expect(b2After).toBe(b2Before + 10_000_000)

    const tb = computeTrialBalance(result.current.state.accounts)
    expect(tb.isBalanced).toBe(true)
  })

  it('supports saving scenarios without altering ledger balances and approving payment proposals', () => {
    const { result } = renderHook(() => usePlatform(), { wrapper })
    const tbBefore = computeTrialBalance(result.current.state.accounts)

    act(() => {
      result.current.saveTreasuryScenario({
        name: 'Q1 Expansion Scenario',
        description: 'Custom scenario test',
        inflowMultiplierPct: 90,
        outflowMultiplierPct: 110,
        collectionDelayDays: 7,
        extraOpexCents: 10_000_000,
        capexCents: 20_000_000,
        extraFundingCents: 0,
      })
    })
    expect(result.current.state.treasuryScenarios?.some((s) => s.name === 'Q1 Expansion Scenario')).toBe(true)

    // Ledger must remain untouched by scenario modeling
    const tbAfter = computeTrialBalance(result.current.state.accounts)
    expect(tbAfter.totalDebitCents).toBe(tbBefore.totalDebitCents)

    // Payment proposal workflow
    act(() => {
      const res = result.current.proposeTreasuryPayment({
        supplierInvoiceId: 'sinv-1',
        bankAccountId: 'bank-1',
        proposedDate: '2026-12-16',
        priority: 'Critical',
      })
      expect(res.ok).toBe(true)
    })

    const prop = result.current.state.treasuryPaymentProposals![0]
    act(() => {
      expect(result.current.approveTreasuryPayment(prop.id).ok).toBe(true)
    })
    expect(result.current.state.treasuryPaymentProposals![0].status).toBe('Approved')
  })
})
