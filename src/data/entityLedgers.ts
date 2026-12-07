import { recalculateAccountBalances } from '../services/accountingEngine'
import type { Company, PlatformState } from '../types/financial'
import { INITIAL_PLATFORM_STATE } from './seedData'

const ENTITY_STORAGE_KEY = 'otzar_ai_entity_ledgers_v1'

export type EntityLedgerSlice = Pick<
  PlatformState,
  | 'accounts'
  | 'journalEntries'
  | 'suppliers'
  | 'supplierInvoices'
  | 'customers'
  | 'customerInvoices'
  | 'bankAccounts'
  | 'bankTransactions'
  | 'payments'
  | 'reconciliations'
  | 'approvals'
  | 'aiRecommendations'
  | 'closeChecklist'
  | 'treasuryTransfers'
  | 'treasuryScenarios'
>

export function extractLedgerSlice(state: PlatformState): EntityLedgerSlice {
  return {
    accounts: state.accounts,
    journalEntries: state.journalEntries,
    suppliers: state.suppliers,
    supplierInvoices: state.supplierInvoices,
    customers: state.customers,
    customerInvoices: state.customerInvoices,
    bankAccounts: state.bankAccounts,
    bankTransactions: state.bankTransactions,
    payments: state.payments,
    reconciliations: state.reconciliations,
    approvals: state.approvals,
    aiRecommendations: state.aiRecommendations,
    closeChecklist: state.closeChecklist,
    treasuryTransfers: state.treasuryTransfers,
    treasuryScenarios: state.treasuryScenarios,
  }
}

function buildSubsidiaryLedger(company: Company): EntityLedgerSlice {
  const isEmea = company.id === 'cmp-meridian-eu' || company.baseCurrency === 'EUR'
  const scale = isEmea ? 0.35 : 0.25
  const scaleCents = (c: number) => Math.round(c * scale)

  const scaledJournals = INITIAL_PLATFORM_STATE.journalEntries
    .slice(0, 3)
    .map((je, idx) => ({
      ...je,
      id: `${company.id}-je-${idx + 1}`,
      entryNumber: `${company.code ?? 'SUB'}-JE-00${idx + 1}`,
      memo: `${company.name}: ${je.memo}`,
      totalDebitCents: scaleCents(je.totalDebitCents),
      totalCreditCents: scaleCents(je.totalCreditCents),
      lines: je.lines.map((l) => ({
        ...l,
        debitCents: scaleCents(l.debitCents),
        creditCents: scaleCents(l.creditCents),
      })),
    }))

  const accounts = recalculateAccountBalances(INITIAL_PLATFORM_STATE.accounts, scaledJournals)

  const bankAccounts = isEmea
    ? [
        {
          ...INITIAL_PLATFORM_STATE.bankAccounts[2],
          id: `${company.id}-bank-1`,
          name: 'HSBC Europe Operating EUR',
          bankName: 'HSBC Continental Europe',
          currency: 'EUR' as const,
          openingBalanceCents: 142_000_000,
          ledgerBalanceCents: 158_400_000,
          bankBalanceCents: 158_400_000,
        },
        {
          ...INITIAL_PLATFORM_STATE.bankAccounts[1],
          id: `${company.id}-bank-2`,
          name: 'Deutsche Bank Treasury EUR',
          bankName: 'Deutsche Bank AG',
          currency: 'EUR' as const,
          openingBalanceCents: 65_000_000,
          ledgerBalanceCents: 65_000_000,
          bankBalanceCents: 65_000_000,
        },
      ]
    : INITIAL_PLATFORM_STATE.bankAccounts.slice(0, 2).map((b, idx) => ({
        ...b,
        id: `${company.id}-bank-${idx + 1}`,
        name: `${company.name} Operating ${company.baseCurrency}`,
        currency: company.baseCurrency,
        openingBalanceCents: scaleCents(b.openingBalanceCents ?? 0),
        ledgerBalanceCents: scaleCents(b.ledgerBalanceCents),
        bankBalanceCents: scaleCents(b.bankBalanceCents),
      }))

  const suppliers = INITIAL_PLATFORM_STATE.suppliers.slice(0, 2).map((s, idx) => ({
    ...s,
    id: `${company.id}-sup-${idx + 1}`,
    name: isEmea ? (idx === 0 ? 'SAP Enterprise Europe GmbH' : 'KPMG Frankfurt LLP') : `${company.name} Vendor ${idx + 1}`,
    currency: company.baseCurrency,
    totalSpendCents: scaleCents(s.totalSpendCents ?? 0),
  }))

  const supplierInvoices = INITIAL_PLATFORM_STATE.supplierInvoices.slice(0, 2).map((inv, idx) => ({
    ...inv,
    id: `${company.id}-bill-${idx + 1}`,
    supplierId: suppliers[idx]?.id ?? inv.supplierId,
    supplierName: suppliers[idx]?.name ?? inv.supplierName,
    invoiceNumber: `${isEmea ? 'EU' : 'SUB'}-BILL-${801 + idx}`,
    currency: company.baseCurrency,
    subtotalCents: scaleCents(inv.subtotalCents),
    taxCents: scaleCents(inv.taxCents),
    totalCents: scaleCents(inv.totalCents),
    paidCents: scaleCents(inv.paidCents),
  }))

  const customers = INITIAL_PLATFORM_STATE.customers.slice(0, 2).map((c, idx) => ({
    ...c,
    id: `${company.id}-cust-${idx + 1}`,
    name: isEmea ? (idx === 0 ? 'Siemens Mobility GmbH' : 'Airbus Digital SAS') : `${company.name} Client ${idx + 1}`,
    currency: company.baseCurrency,
    creditLimitCents: scaleCents(c.creditLimitCents),
  }))

  const customerInvoices = INITIAL_PLATFORM_STATE.customerInvoices.slice(0, 2).map((inv, idx) => ({
    ...inv,
    id: `${company.id}-cinv-${idx + 1}`,
    customerId: customers[idx]?.id ?? inv.customerId,
    customerName: customers[idx]?.name ?? inv.customerName,
    invoiceNumber: `${isEmea ? 'EU' : 'SUB'}-INV-${401 + idx}`,
    currency: company.baseCurrency,
    subtotalCents: scaleCents(inv.subtotalCents),
    taxCents: scaleCents(inv.taxCents),
    totalCents: scaleCents(inv.totalCents),
    receivedCents: scaleCents(inv.receivedCents),
  }))

  return {
    accounts,
    journalEntries: scaledJournals,
    suppliers,
    supplierInvoices,
    customers,
    customerInvoices,
    bankAccounts,
    bankTransactions: INITIAL_PLATFORM_STATE.bankTransactions.slice(0, 2).map((tx, idx) => ({
      ...tx,
      id: `${company.id}-btx-${idx + 1}`,
      bankAccountId: bankAccounts[0]?.id ?? tx.bankAccountId,
      amountCents: scaleCents(tx.amountCents),
    })),
    payments: [],
    reconciliations: [],
    approvals: INITIAL_PLATFORM_STATE.approvals.slice(0, 1).map((a) => ({
      ...a,
      id: `${company.id}-app-1`,
      title: `${company.name}: ${a.title}`,
      amountCents: scaleCents(a.amountCents),
    })),
    aiRecommendations: INITIAL_PLATFORM_STATE.aiRecommendations.slice(0, 2).map((r, idx) => ({
      ...r,
      id: `${company.id}-rec-${idx + 1}`,
      impactCents: r.impactCents ? scaleCents(r.impactCents) : undefined,
    })),
    closeChecklist: INITIAL_PLATFORM_STATE.closeChecklist,
    treasuryTransfers: [],
    treasuryScenarios: INITIAL_PLATFORM_STATE.treasuryScenarios,
  }
}

export function loadEntitySlice(company: Company): EntityLedgerSlice {
  try {
    const raw = localStorage.getItem(ENTITY_STORAGE_KEY)
    const map = raw ? (JSON.parse(raw) as Record<string, EntityLedgerSlice>) : {}
    if (map[company.id]) return map[company.id]
  } catch {
    // Fallback to fresh generation
  }
  return buildSubsidiaryLedger(company)
}

export function saveEntitySlice(companyId: string, slice: EntityLedgerSlice): void {
  try {
    const raw = localStorage.getItem(ENTITY_STORAGE_KEY)
    const map = raw ? (JSON.parse(raw) as Record<string, EntityLedgerSlice>) : {}
    map[companyId] = slice
    localStorage.setItem(ENTITY_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Ignore quota errors
  }
}

export function clearEntitySlices(): void {
  try {
    localStorage.removeItem(ENTITY_STORAGE_KEY)
  } catch {
    // Ignore storage errors
  }
}
