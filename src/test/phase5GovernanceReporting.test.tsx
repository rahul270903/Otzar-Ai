import React from 'react'
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { PlatformProvider, usePlatform } from '../store/PlatformContext'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <PlatformProvider>{children}</PlatformProvider>
)

describe('Phase 5: Enterprise Governance, Multi-Entity & Financial Close', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('supports user creation, role duplication, and custom role creation with audit events', () => {
    const { result } = renderHook(() => usePlatform(), { wrapper })
    const initialUsers = result.current.state.users.length

    act(() => {
      result.current.createUser({
        name: 'Clara Jensen',
        email: 'c.jensen@aureliameridian.example',
        role: 'Controller',
        title: 'Assistant Controller',
        department: 'Accounting',
        active: true,
        status: 'Active',
        assignedEntityId: 'comp-emea',
      })
    })
    expect(result.current.state.users.length).toBe(initialUsers + 1)
    expect(result.current.state.auditTrail[0].action).toBe('CREATE_USER')

    const initialRoles = result.current.state.roles.length
    act(() => {
      result.current.duplicateRole('Controller')
    })
    expect(result.current.state.roles.length).toBe(initialRoles + 1)
  })

  it('enforces approval return/reassign, approval policies, and control policies', () => {
    const { result } = renderHook(() => usePlatform(), { wrapper })
    const app = result.current.state.approvals[0]

    act(() => {
      result.current.reassignApproval(app.id, 'Marcus Thorne')
    })
    expect(result.current.state.approvals[0].assignedApprover).toBe('Marcus Thorne')
    expect(result.current.state.approvals[0].status).toBe('UnderReview')

    act(() => {
      result.current.returnApproval(app.id, 'Attach supporting invoice')
    })
    expect(result.current.state.approvals[0].status).toBe('Returned')

    act(() => {
      result.current.createApprovalPolicy({
        name: 'CapEx Dual Sign-Off',
        module: 'Accounts Payable',
        transactionType: 'CapEx Bill',
        conditionSummary: 'Amount >= $50,000',
        thresholdCents: 5_000_000,
        requiredLevels: 2,
        approverRoles: ['Controller', 'CFO'],
        active: true,
      })
    })
    expect(result.current.state.approvalPolicies?.some((p) => p.name === 'CapEx Dual Sign-Off')).toBe(true)

    act(() => {
      result.current.createControlPolicy({
        name: 'FX Exposure Cap',
        description: 'Alert when non-USD cash exceeds 25%',
        module: 'KESAFOR Treasury',
        condition: 'FXShare > 25%',
        responsibleRole: 'TreasuryManager',
        severity: 'Medium',
        active: true,
      })
    })
    expect(result.current.state.controlPolicies?.some((c) => c.name === 'FX Exposure Cap')).toBe(true)
  })

  it('supports Multi-Entity creation, Intercompany matching, and IC journal proposal', () => {
    const { result } = renderHook(() => usePlatform(), { wrapper })

    act(() => {
      result.current.createEntity({
        code: 'ENT-UK-01',
        name: 'Meridian UK Ltd.',
        legalName: 'Meridian UK Limited',
        taxId: 'GB-991029384',
        fiscalYearStartMonth: 1,
        baseCurrency: 'GBP',
        supportedCurrencies: ['GBP', 'USD'],
        country: 'United Kingdom',
        industry: 'UK Operations',
        address: 'London EC2N',
        taxRatePct: 20,
        entityType: 'Subsidiary',
        parentEntityId: 'comp-aurelia',
        active: true,
        reportingStatus: 'Consolidated',
      })
    })
    expect(result.current.state.companies.some((c) => c.code === 'ENT-UK-01')).toBe(true)

    const unmatchedIC = result.current.state.intercompanyTransactions!.find(
      (ic) => ic.matchingStatus === 'Unmatched',
    )!
    act(() => {
      result.current.matchIntercompanyTx(unmatchedIC.id, 'CP-APAC-202')
    })
    expect(
      result.current.state.intercompanyTransactions!.find((ic) => ic.id === unmatchedIC.id)?.matchingStatus,
    ).toBe('Matched')

    act(() => {
      const res = result.current.proposeIntercompanyJournal(unmatchedIC.id)
      expect(res.ok).toBe(true)
    })
  })

  it('blocks locking a fiscal period with incomplete checklist items unless an exception is documented', () => {
    const { result } = renderHook(() => usePlatform(), { wrapper })

    // Dec 2026 has incomplete checklist items -> must fail without exceptionReason
    act(() => {
      const res = result.current.closePeriodWithValidation('per-2026-12')
      expect(res.ok).toBe(false)
    })
    expect(result.current.state.fiscalPeriods.find((p) => p.id === 'per-2026-12')?.status).toBe('Open')

    // With documented exception -> must lock and log audit event
    act(() => {
      const res = result.current.closePeriodWithValidation('per-2026-12', 'CFO approved early soft-lock')
      expect(res.ok).toBe(true)
    })
    expect(result.current.state.fiscalPeriods.find((p) => p.id === 'per-2026-12')?.status).toBe('Locked')
  })
})
