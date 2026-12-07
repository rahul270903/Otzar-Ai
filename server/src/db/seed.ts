import { eq } from 'drizzle-orm'
import { createDatabaseHandle, type OtzarDatabase } from './client.js'
import { runMigrations } from './migrate.js'
import {
  accounts,
  aiRecommendations,
  approvalHistory,
  approvalRequests,
  automationRules,
  bankAccounts,
  bankTransactions,
  closeTasks,
  customerInvoices,
  customers,
  financialPeriods,
  journalEntries,
  journalLines,
  legalEntities,
  notifications,
  organizations,
  permissions,
  roles,
  supplierInvoices,
  suppliers,
  treasuryScenarios,
  userRoleAssignments,
  users,
} from './schema.js'
import { loadEnv } from '../config/env.js'
import { recordAuditEvent } from '../services/auditService.js'
import { hashPassword } from '../services/security.js'

export interface SeedResult {
  organizationId: string
  entityIds: { us: string; uk: string; sg: string }
  periodIds: { usQ4: string; usQ3Locked: string }
  alreadySeeded: boolean
}

export const DEMO_PASSWORD = 'OtzarDemo!2026'

export async function seedDatabase(db: OtzarDatabase): Promise<SeedResult> {
  const [existingOrg] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.code, 'ORG-AURELIA'))
    .limit(1)

  if (existingOrg) {
    const existingEntities = await db
      .select()
      .from(legalEntities)
      .where(eq(legalEntities.organizationId, existingOrg.id))
    const us = existingEntities.find((e) => e.code === 'ENT-US-HQ')!
    const uk = existingEntities.find((e) => e.code === 'ENT-UK-SUB')!
    const sg = existingEntities.find((e) => e.code === 'ENT-SG-SUB')!
    const periods = await db.select().from(financialPeriods).where(eq(financialPeriods.entityId, us.id))
    const usQ4 = periods.find((p) => p.name === 'FY2026-Q4')!
    const usQ3Locked = periods.find((p) => p.name === 'FY2026-Q3')!
    return {
      organizationId: existingOrg.id,
      entityIds: { us: us.id, uk: uk.id, sg: sg.id },
      periodIds: { usQ4: usQ4.id, usQ3Locked: usQ3Locked.id },
      alreadySeeded: true,
    }
  }

  return db.transaction(async (tx) => {
    const [org] = await tx
      .insert(organizations)
      .values({
        code: 'ORG-AURELIA',
        name: 'Aurelia Meridian Group',
        status: 'Active',
      })
      .returning()

    const [usEntity] = await tx
      .insert(legalEntities)
      .values({
        organizationId: org.id,
        code: 'ENT-US-HQ',
        name: 'Aurelia Meridian Holdings Inc.',
        legalName: 'Aurelia Meridian Holdings Inc.',
        taxId: 'US-EIN-84-2910482',
        entityType: 'Parent',
        baseCurrency: 'USD',
        country: 'United States',
        industry: 'Enterprise FinTech & SaaS',
        address: '450 Lexington Ave, New York, NY',
      })
      .returning()

    const [ukEntity] = await tx
      .insert(legalEntities)
      .values({
        organizationId: org.id,
        code: 'ENT-UK-SUB',
        name: 'Aurelia Meridian Europe Ltd',
        legalName: 'Aurelia Meridian Europe Limited',
        taxId: 'GB-VAT-394810221',
        entityType: 'Subsidiary',
        parentEntityId: usEntity.id,
        baseCurrency: 'GBP',
        country: 'United Kingdom',
        industry: 'Enterprise Software',
        address: '22 Bishopsgate, London',
      })
      .returning()

    const [sgEntity] = await tx
      .insert(legalEntities)
      .values({
        organizationId: org.id,
        code: 'ENT-SG-SUB',
        name: 'Aurelia Meridian APAC Pte Ltd',
        legalName: 'Aurelia Meridian APAC Pte. Ltd.',
        taxId: 'SG-UEN-202291844K',
        entityType: 'Subsidiary',
        parentEntityId: usEntity.id,
        baseCurrency: 'SGD',
        country: 'Singapore',
        industry: 'Treasury & APAC Ops',
        address: '8 Marina View, Singapore',
      })
      .returning()

    const roleDefs = [
      {
        key: 'cfo',
        label: 'Chief Financial Officer',
        description: 'Full enterprise financial authority & unlimited approval ceiling.',
        approvalLimitCents: null,
        perms: [{ module: '*', action: 'manage' }],
      },
      {
        key: 'controller',
        label: 'Group Controller',
        description: 'Ledger close, journal posting, governance approvals up to $100k.',
        approvalLimitCents: 10000000,
        perms: [
          ...['gl', 'ap', 'ar', 'banking', 'kesafor', 'ai', 'governance', 'audit', 'close', 'reporting', 'multi-entity'].map(
            (m) => ({ module: m, action: 'view' }),
          ),
          { module: 'gl', action: 'create' },
          { module: 'gl', action: 'edit' },
          { module: 'gl', action: 'post' },
          { module: 'ap', action: 'create' },
          { module: 'ap', action: 'approve' },
          { module: 'ap', action: 'pay' },
          { module: 'ar', action: 'create' },
          { module: 'ar', action: 'pay' },
          { module: 'banking', action: 'reconcile' },
          { module: 'governance', action: 'approve' },
          { module: 'close', action: 'edit' },
          { module: 'ai', action: 'approve' },
        ],
      },
      {
        key: 'treasury',
        label: 'Head of Treasury',
        description: 'KESAFOR liquidity forecasting, sweeps & bank account management.',
        approvalLimitCents: 25000000,
        perms: [
          { module: 'kesafor', action: 'view' },
          { module: 'kesafor', action: 'create' },
          { module: 'kesafor', action: 'pay' },
          { module: 'banking', action: 'view' },
          { module: 'banking', action: 'reconcile' },
          { module: 'gl', action: 'view' },
          { module: 'governance', action: 'view' },
          { module: 'governance', action: 'approve' },
          { module: 'reporting', action: 'view' },
        ],
      },
      {
        key: 'accountant',
        label: 'Senior Accountant',
        description: 'Draft journals, AP/AR coding & bank reconciliation (no posting/approval).',
        approvalLimitCents: 0,
        perms: [
          { module: 'gl', action: 'view' },
          { module: 'gl', action: 'create' },
          { module: 'gl', action: 'edit' },
          { module: 'ap', action: 'view' },
          { module: 'ap', action: 'create' },
          { module: 'ar', action: 'view' },
          { module: 'ar', action: 'create' },
          { module: 'banking', action: 'view' },
          { module: 'banking', action: 'reconcile' },
          { module: 'close', action: 'view' },
          { module: 'close', action: 'edit' },
          { module: 'reporting', action: 'view' },
        ],
      },
      {
        key: 'ap_ar',
        label: 'AP / AR Specialist',
        description: 'Vendor bill entry, billing & customer collections up to $5k.',
        approvalLimitCents: 500000,
        perms: [
          { module: 'ap', action: 'view' },
          { module: 'ap', action: 'create' },
          { module: 'ap', action: 'pay' },
          { module: 'ar', action: 'view' },
          { module: 'ar', action: 'create' },
          { module: 'ar', action: 'pay' },
          { module: 'banking', action: 'view' },
        ],
      },
      {
        key: 'auditor',
        label: 'Internal Auditor',
        description: 'Strictly read-only access to ledger, subledgers, reports & hash-chained audit logs.',
        approvalLimitCents: 0,
        perms: ['gl', 'ap', 'ar', 'banking', 'kesafor', 'ai', 'governance', 'audit', 'close', 'reporting'].map((m) => ({
          module: m,
          action: 'view',
        })),
      },
    ]

    const roleByKey = new Map<string, string>()
    for (const r of roleDefs) {
      const [insertedRole] = await tx
        .insert(roles)
        .values({
          organizationId: org.id,
          key: r.key,
          label: r.label,
          description: r.description,
          approvalLimitCents: r.approvalLimitCents,
          isCustom: false,
        })
        .returning()
      roleByKey.set(r.key, insertedRole.id)
      await tx.insert(permissions).values(
        r.perms.map((p) => ({
          roleId: insertedRole.id,
          module: p.module,
          action: p.action,
        })),
      )
    }

    const demoPasswordHash = hashPassword(DEMO_PASSWORD)
    const userSeeds = [
      {
        name: 'Marcus Thorne',
        email: 'marcus.thorne@aureliameridian.com',
        title: 'Chief Financial Officer',
        department: 'Executive Finance',
        roleKey: 'cfo',
        defaultEntityId: usEntity.id,
        scopedEntities: [null] as Array<string | null>,
      },
      {
        name: 'Elena Rostova',
        email: 'elena.rostova@aureliameridian.com',
        title: 'Group Controller',
        department: 'Controllership',
        roleKey: 'controller',
        defaultEntityId: usEntity.id,
        scopedEntities: [null],
      },
      {
        name: 'David Chen',
        email: 'david.chen@aureliameridian.com',
        title: 'Head of Treasury',
        department: 'KESAFOR Treasury',
        roleKey: 'treasury',
        defaultEntityId: usEntity.id,
        scopedEntities: [null],
      },
      {
        name: 'Priya Nair',
        email: 'priya.nair@aureliameridian.com',
        title: 'Senior Accountant',
        department: 'General Accounting',
        roleKey: 'accountant',
        defaultEntityId: usEntity.id,
        scopedEntities: [usEntity.id, ukEntity.id],
      },
      {
        name: "Liam O'Connor",
        email: 'liam.oconnor@aureliameridian.com',
        title: 'AP / AR Specialist',
        department: 'Finance Operations',
        roleKey: 'ap_ar',
        defaultEntityId: usEntity.id,
        scopedEntities: [usEntity.id],
      },
      {
        name: 'Claire Dubois',
        email: 'claire.dubois@aureliameridian.com',
        title: 'Internal Auditor',
        department: 'Risk & Compliance',
        roleKey: 'auditor',
        defaultEntityId: usEntity.id,
        scopedEntities: [null],
      },
    ]

    const userIdsByRole = new Map<string, string>()
    for (const u of userSeeds) {
      const [insertedUser] = await tx
        .insert(users)
        .values({
          organizationId: org.id,
          defaultEntityId: u.defaultEntityId,
          name: u.name,
          email: u.email,
          passwordHash: demoPasswordHash,
          title: u.title,
          department: u.department,
          status: 'Active',
          active: true,
        })
        .returning()
      userIdsByRole.set(u.roleKey, insertedUser.id)

      const roleId = roleByKey.get(u.roleKey)!
      for (const scopedEntityId of u.scopedEntities) {
        await tx.insert(userRoleAssignments).values({
          organizationId: org.id,
          userId: insertedUser.id,
          roleId,
          entityId: scopedEntityId,
        })
      }
    }

    const cfoUserId = userIdsByRole.get('cfo')!
    const controllerUserId = userIdsByRole.get('controller')!

    // Periods
    const [usQ3Locked] = await tx
      .insert(financialPeriods)
      .values({
        organizationId: org.id,
        entityId: usEntity.id,
        name: 'FY2026-Q3',
        startDate: '2026-07-01',
        endDate: '2026-09-30',
        status: 'Locked',
        closedByUserId: cfoUserId,
        closedAt: new Date('2026-10-05T16:00:00Z'),
      })
      .returning()

    const [usQ4Open] = await tx
      .insert(financialPeriods)
      .values({
        organizationId: org.id,
        entityId: usEntity.id,
        name: 'FY2026-Q4',
        startDate: '2026-10-01',
        endDate: '2026-12-31',
        status: 'Open',
      })
      .returning()

    await tx.insert(financialPeriods).values([
      {
        organizationId: org.id,
        entityId: ukEntity.id,
        name: 'FY2026-Q4',
        startDate: '2026-10-01',
        endDate: '2026-12-31',
        status: 'Open',
      },
      {
        organizationId: org.id,
        entityId: sgEntity.id,
        name: 'FY2026-Q4',
        startDate: '2026-10-01',
        endDate: '2026-12-31',
        status: 'Open',
      },
    ])

    // Balanced US HQ Chart of Accounts (Assets = 6,553,000; Liab = 1,480,000; Equity = 4,669,000; Rev = 1,584,000; Exp = 1,180,000 -> NI = 404,000; Liab + Eq + NI = 6,553,000)
    const usAccountsSeed = [
      { code: '1010', name: 'JPMorgan Operating Cash', type: 'Asset', category: 'Cash & Cash Equivalents', normalBalance: 'Debit', balanceCents: 326000000, isSystemAccount: true },
      { code: '1020', name: 'Citi Treasury Reserve', type: 'Asset', category: 'Cash & Short-Term Reserves', normalBalance: 'Debit', balanceCents: 185000000, isSystemAccount: true },
      { code: '1200', name: 'Accounts Receivable Control', type: 'Asset', category: 'Current Assets', normalBalance: 'Debit', balanceCents: 94300000, isSystemAccount: true },
      { code: '1500', name: 'Cloud Infrastructure & Equipment', type: 'Asset', category: 'Fixed Assets', normalBalance: 'Debit', balanceCents: 50000000, isSystemAccount: false },
      { code: '2010', name: 'Accounts Payable Control', type: 'Liability', category: 'Current Liabilities', normalBalance: 'Credit', balanceCents: 78000000, isSystemAccount: true },
      { code: '2100', name: 'Accrued Payroll & Tax Liabilities', type: 'Liability', category: 'Current Liabilities', normalBalance: 'Credit', balanceCents: 70000000, isSystemAccount: false },
      { code: '3010', name: 'Common Stock & Paid-In Capital', type: 'Equity', category: 'Shareholders Equity', normalBalance: 'Credit', balanceCents: 350000000, isSystemAccount: false },
      { code: '3200', name: 'Retained Earnings', type: 'Equity', category: 'Shareholders Equity', normalBalance: 'Credit', balanceCents: 116900000, isSystemAccount: true },
      { code: '4010', name: 'Enterprise SaaS Subscriptions', type: 'Revenue', category: 'Operating Revenue', normalBalance: 'Credit', balanceCents: 142400000, isSystemAccount: false },
      { code: '4020', name: 'Treasury Advisory Revenue', type: 'Revenue', category: 'Operating Revenue', normalBalance: 'Credit', balanceCents: 16000000, isSystemAccount: false },
      { code: '5010', name: 'Cloud Hosting & AWS COGS', type: 'Expense', category: 'Cost of Revenue', normalBalance: 'Debit', balanceCents: 44000000, isSystemAccount: false },
      { code: '6010', name: 'Payroll & Benefits Expense', type: 'Expense', category: 'Operating Expenses', normalBalance: 'Debit', balanceCents: 52000000, isSystemAccount: false },
      { code: '6020', name: 'Legal, Audit & Advisory OpEx', type: 'Expense', category: 'Operating Expenses', normalBalance: 'Debit', balanceCents: 22000000, isSystemAccount: false },
    ]

    const insertedUsAccounts = await tx
      .insert(accounts)
      .values(
        usAccountsSeed.map((a) => ({
          ...a,
          organizationId: org.id,
          entityId: usEntity.id,
          currency: 'USD',
          active: true,
        })),
      )
      .returning()

    const accByCode = new Map(insertedUsAccounts.map((a) => [a.code, a]))

    // UK & SG cash + equity balanced starter accounts
    const [ukCash] = await tx
      .insert(accounts)
      .values([
        {
          organizationId: org.id,
          entityId: ukEntity.id,
          code: '1010',
          name: 'HSBC London Operating GBP',
          type: 'Asset',
          category: 'Cash & Cash Equivalents',
          normalBalance: 'Debit',
          currency: 'GBP',
          balanceCents: 54000000,
          isSystemAccount: true,
        },
        {
          organizationId: org.id,
          entityId: ukEntity.id,
          code: '3010',
          name: 'UK Subsidiary Capital',
          type: 'Equity',
          category: 'Shareholders Equity',
          normalBalance: 'Credit',
          currency: 'GBP',
          balanceCents: 54000000,
          isSystemAccount: false,
        },
      ])
      .returning()

    const [sgCash] = await tx
      .insert(accounts)
      .values([
        {
          organizationId: org.id,
          entityId: sgEntity.id,
          code: '1010',
          name: 'DBS APAC Operating SGD',
          type: 'Asset',
          category: 'Cash & Cash Equivalents',
          normalBalance: 'Debit',
          currency: 'SGD',
          balanceCents: 42300000,
          isSystemAccount: true,
        },
        {
          organizationId: org.id,
          entityId: sgEntity.id,
          code: '3010',
          name: 'APAC Subsidiary Capital',
          type: 'Equity',
          category: 'Shareholders Equity',
          normalBalance: 'Credit',
          currency: 'SGD',
          balanceCents: 42300000,
          isSystemAccount: false,
        },
      ])
      .returning()

    // Posted Journal Entries
    const [je1] = await tx
      .insert(journalEntries)
      .values({
        organizationId: org.id,
        entityId: usEntity.id,
        periodId: usQ4Open.id,
        entryNumber: 'JE-2026-001',
        date: '2026-10-01',
        memo: 'Q4 opening balance sheet carry-forward',
        reference: 'OPEN-Q4-2026',
        status: 'Posted',
        source: 'SystemSeed',
        currency: 'USD',
        totalDebitCents: 511000000,
        totalCreditCents: 511000000,
        createdByUserId: controllerUserId,
        approvedByUserId: cfoUserId,
        postedByUserId: controllerUserId,
        postedAt: new Date('2026-10-01T09:00:00Z'),
      })
      .returning()

    await tx.insert(journalLines).values([
      {
        organizationId: org.id,
        entityId: usEntity.id,
        journalEntryId: je1.id,
        accountId: accByCode.get('1010')!.id,
        description: 'Operating Cash Carry-Forward',
        debitCents: 326000000,
        creditCents: 0,
      },
      {
        organizationId: org.id,
        entityId: usEntity.id,
        journalEntryId: je1.id,
        accountId: accByCode.get('1020')!.id,
        description: 'Treasury Reserve Carry-Forward',
        debitCents: 185000000,
        creditCents: 0,
      },
      {
        organizationId: org.id,
        entityId: usEntity.id,
        journalEntryId: je1.id,
        accountId: accByCode.get('3010')!.id,
        description: 'Paid-In Capital Opening Balance',
        debitCents: 0,
        creditCents: 350000000,
      },
      {
        organizationId: org.id,
        entityId: usEntity.id,
        journalEntryId: je1.id,
        accountId: accByCode.get('3200')!.id,
        description: 'Retained Earnings Opening Balance',
        debitCents: 0,
        creditCents: 161000000,
      },
    ])

    // Bank Accounts (Simulated Open Banking / SWIFT Connections)
    const [jpmBank, citiBank] = await tx
      .insert(bankAccounts)
      .values([
        {
          organizationId: org.id,
          entityId: usEntity.id,
          glAccountId: accByCode.get('1010')!.id,
          name: 'JPMorgan Operating USD',
          bankName: 'JPMorgan Chase',
          accountNumberMasked: '•••• 4821',
          routingOrSwift: 'CHASUS33',
          currency: 'USD',
          accountType: 'Operating',
          openingBalanceCents: 300000000,
          ledgerBalanceCents: 326000000,
          bankBalanceCents: 326000000,
          isSimulatedConnection: true,
        },
        {
          organizationId: org.id,
          entityId: usEntity.id,
          glAccountId: accByCode.get('1020')!.id,
          name: 'Citi Treasury Reserve USD',
          bankName: 'Citibank Institutional',
          accountNumberMasked: '•••• 9910',
          routingOrSwift: 'CITIUS33',
          currency: 'USD',
          accountType: 'TreasuryReserve',
          openingBalanceCents: 185000000,
          ledgerBalanceCents: 185000000,
          bankBalanceCents: 185000000,
          isSimulatedConnection: true,
        },
        {
          organizationId: org.id,
          entityId: ukEntity.id,
          glAccountId: ukCash.id,
          name: 'HSBC London Clearing GBP',
          bankName: 'HSBC UK',
          accountNumberMasked: '•••• 3104',
          routingOrSwift: 'MIDLGB22',
          currency: 'GBP',
          accountType: 'Operating',
          openingBalanceCents: 54000000,
          ledgerBalanceCents: 54000000,
          bankBalanceCents: 54000000,
          isSimulatedConnection: true,
        },
        {
          organizationId: org.id,
          entityId: sgEntity.id,
          glAccountId: sgCash.id,
          name: 'DBS APAC Cash Hub SGD',
          bankName: 'DBS Bank Ltd',
          accountNumberMasked: '•••• 7729',
          routingOrSwift: 'DBSSSGSG',
          currency: 'SGD',
          accountType: 'Escrow',
          openingBalanceCents: 42300000,
          ledgerBalanceCents: 42300000,
          bankBalanceCents: 42300000,
          isSimulatedConnection: true,
        },
      ])
      .returning()

    // Suppliers & Customers
    const [awsSup, bakerSup] = await tx
      .insert(suppliers)
      .values([
        {
          organizationId: org.id,
          entityId: usEntity.id,
          code: 'SUP-AWS',
          name: 'AWS Enterprise Cloud',
          email: 'billing@aws-enterprise.example.com',
          phone: '+1-206-555-0190',
          taxId: 'US-91-1646860',
          currency: 'USD',
          paymentTermsDays: 30,
          defaultExpenseAccountId: accByCode.get('5010')!.id,
          bankAccountHint: 'ACH •••• 1140 (Simulated)',
        },
        {
          organizationId: org.id,
          entityId: usEntity.id,
          code: 'SUP-BSL',
          name: 'Baker & Sterling LLP',
          email: 'ar@bakersterling.example.com',
          phone: '+1-212-555-0144',
          taxId: 'US-13-4029182',
          currency: 'USD',
          paymentTermsDays: 30,
          defaultExpenseAccountId: accByCode.get('6020')!.id,
          bankAccountHint: 'FedWire •••• 8821 (Simulated)',
        },
      ])
      .returning()

    const [northstarCust, meridianBioCust] = await tx
      .insert(customers)
      .values([
        {
          organizationId: org.id,
          entityId: usEntity.id,
          code: 'CUST-NSTR',
          name: 'Northstar Logistics Group',
          email: 'ap@northstar.example.com',
          phone: '+1-312-555-0181',
          taxId: 'US-36-4810294',
          currency: 'USD',
          paymentTermsDays: 30,
          creditLimitCents: 100000000,
        },
        {
          organizationId: org.id,
          entityId: usEntity.id,
          code: 'CUST-MBIO',
          name: 'Meridian BioLabs Inc.',
          email: 'finance@meridianbiolabs.example.com',
          phone: '+1-617-555-0128',
          taxId: 'US-04-3918472',
          currency: 'USD',
          paymentTermsDays: 30,
          creditLimitCents: 75000000,
        },
      ])
      .returning()

    // Invoices
    const [, pendingBill] = await tx
      .insert(supplierInvoices)
      .values([
        {
          organizationId: org.id,
          entityId: usEntity.id,
          supplierId: awsSup.id,
          expenseAccountId: accByCode.get('5010')!.id,
          invoiceNumber: 'BILL-8801',
          issueDate: '2026-11-18',
          dueDate: '2026-12-18',
          currency: 'USD',
          subtotalCents: 14800000,
          taxCents: 0,
          totalCents: 14800000,
          paidCents: 0,
          status: 'Approved',
          description: 'November Production Kubernetes & Postgres Cluster Hosting',
        },
        {
          organizationId: org.id,
          entityId: usEntity.id,
          supplierId: bakerSup.id,
          expenseAccountId: accByCode.get('6020')!.id,
          invoiceNumber: 'BILL-8802',
          issueDate: '2026-11-22',
          dueDate: '2026-12-22',
          currency: 'USD',
          subtotalCents: 9200000,
          taxCents: 0,
          totalCents: 9200000,
          paidCents: 0,
          status: 'PendingApproval',
          description: 'Cross-border M&A Treasury & SOC2 Legal Retainer',
        },
      ])
      .returning()

    await tx.insert(customerInvoices).values([
      {
        organizationId: org.id,
        entityId: usEntity.id,
        customerId: northstarCust.id,
        revenueAccountId: accByCode.get('4010')!.id,
        invoiceNumber: 'INV-C-1041',
        issueDate: '2026-11-05',
        dueDate: '2026-12-05',
        currency: 'USD',
        subtotalCents: 18500000,
        taxCents: 0,
        totalCents: 18500000,
        receivedCents: 0,
        status: 'Issued',
        description: 'Annual Enterprise Treasury & ERP Platform License',
      },
      {
        organizationId: org.id,
        entityId: usEntity.id,
        customerId: meridianBioCust.id,
        revenueAccountId: accByCode.get('4020')!.id,
        invoiceNumber: 'INV-C-1042',
        issueDate: '2026-10-15',
        dueDate: '2026-11-14',
        currency: 'USD',
        subtotalCents: 7400000,
        taxCents: 0,
        totalCents: 7400000,
        receivedCents: 0,
        status: 'Overdue',
        description: 'Q4 Multi-Entity Consolidation & FX Advisory',
      },
    ])

    // Bank Transactions (Simulated feed)
    await tx.insert(bankTransactions).values([
      {
        organizationId: org.id,
        entityId: usEntity.id,
        bankAccountId: jpmBank.id,
        date: '2026-12-06',
        description: 'OUTBOUND WIRE UNVERIFIED BENEFICIARY X-99',
        reference: 'WIRE-99812-X',
        amountCents: -12500000,
        type: 'Debit',
        status: 'Unmatched',
        categoryHint: 'Anomaly Review',
      },
      {
        organizationId: org.id,
        entityId: usEntity.id,
        bankAccountId: jpmBank.id,
        date: '2026-12-05',
        description: 'INCOMING WIRE NORTHSTAR LOGISTICS GROUP',
        reference: 'WIRE-NSL-091',
        amountCents: 18500000,
        type: 'Credit',
        status: 'Unmatched',
        categoryHint: 'AR Receipt Candidate',
      },
    ])

    // Treasury Scenarios
    await tx.insert(treasuryScenarios).values([
      {
        organizationId: org.id,
        entityId: usEntity.id,
        name: 'Base Case',
        description: 'Expected AR collections and scheduled AP disbursements.',
        inflowMultiplierPct: 100,
        outflowMultiplierPct: 100,
        collectionDelayDays: 0,
        isPreset: true,
      },
      {
        organizationId: org.id,
        entityId: usEntity.id,
        name: 'Downside Stress (-20% Inflows)',
        description: 'Delayed customer collections +15 days and 10% OpEx pressure.',
        inflowMultiplierPct: 80,
        outflowMultiplierPct: 110,
        collectionDelayDays: 15,
        isPreset: true,
      },
    ])

    // AI Recommendations & Automation Rules
    await tx.insert(aiRecommendations).values([
      {
        organizationId: org.id,
        entityId: usEntity.id,
        category: 'Anomaly',
        title: 'Flagged Outbound Wire: $125,000.00 to Unverified Counterparty',
        explanation:
          'Bank transaction WIRE-99812-X ($125,000.00 debit on 2026-12-06) does not match any approved supplier invoice or treasury sweep.',
        confidence: 95,
        impactLabel: '$125,000 unverified cash outflow',
        impactCents: 12500000,
        supportingRefs: ['WIRE-99812-X'],
        proposedActionLabel: 'Open Governance Review Case',
        proposedActionType: 'CreateGovernanceCase',
        requiresApproval: true,
        status: 'PendingReview',
      },
      {
        organizationId: org.id,
        entityId: usEntity.id,
        category: 'Liquidity',
        title: 'KESAFOR Yield Optimization: Sweep $500K to Citi Reserve',
        explanation:
          'JPMorgan Operating USD holds $3.26M against $240K near-term AP obligations. Sweeping $500,000 to Citi Treasury Reserve yields +$24,250/yr (simulated).',
        confidence: 92,
        impactLabel: '+$24,250/yr projected yield',
        impactCents: 2425000,
        supportingRefs: [jpmBank.id, citiBank.id],
        proposedActionLabel: 'Propose $500K Treasury Sweep',
        proposedActionType: 'ProposeTransfer',
        requiresApproval: true,
        status: 'PendingReview',
      },
    ])

    await tx.insert(automationRules).values([
      {
        organizationId: org.id,
        entityId: usEntity.id,
        name: 'Escalate High-Value Vendor Bills (>$25,000)',
        trigger: 'APInvoiceSubmitted',
        conditionThresholdCents: 2500000,
        action: 'RouteToCFOApproval',
        enabled: true,
        executionCount: 4,
      },
      {
        organizationId: org.id,
        entityId: usEntity.id,
        name: 'Flag Unmatched Bank Wires Within 24h',
        trigger: 'BankFeedIngested',
        conditionDays: 1,
        action: 'CreateAnomalyRecommendation',
        enabled: true,
        executionCount: 12,
      },
    ])

    // Pending Approval Request for BILL-8802
    const [approvalRow] = await tx
      .insert(approvalRequests)
      .values({
        organizationId: org.id,
        entityId: usEntity.id,
        targetEntityType: 'SupplierInvoice',
        targetEntityId: pendingBill.id,
        title: 'Approve Vendor Bill BILL-8802 ($92,000.00)',
        description: 'Baker & Sterling LLP — Cross-border M&A Treasury & SOC2 Legal Retainer',
        amountCents: 9200000,
        currency: 'USD',
        requiredRoleKey: 'cfo',
        priority: 'High',
        status: 'Pending',
        requestedByUserId: controllerUserId,
      })
      .returning()

    await tx.insert(approvalHistory).values({
      organizationId: org.id,
      approvalRequestId: approvalRow.id,
      actorUserId: controllerUserId,
      decision: 'Submitted',
      comments: 'Submitted above $25,000 policy ceiling for executive review.',
    })

    // Close Checklist Tasks
    await tx.insert(closeTasks).values([
      {
        organizationId: org.id,
        entityId: usEntity.id,
        periodId: usQ4Open.id,
        title: 'Complete JPMorgan & Citi December Bank Reconciliations',
        category: 'Reconciliation',
        completed: false,
        assignedToName: 'Priya Nair',
        linkedRoute: '/banking',
      },
      {
        organizationId: org.id,
        entityId: usEntity.id,
        periodId: usQ4Open.id,
        title: 'Clear Pending High-Value AP Approvals',
        category: 'SubledgerClose',
        completed: false,
        assignedToName: 'Marcus Thorne',
        linkedRoute: '/governance',
      },
    ])

    await tx.insert(notifications).values({
      organizationId: org.id,
      entityId: usEntity.id,
      userId: cfoUserId,
      category: 'Approval',
      severity: 'Warning',
      title: 'High-Value Vendor Bill Pending CFO Approval',
      message: 'BILL-8802 ($92,000.00) from Baker & Sterling LLP exceeds $25,000 dual-control limit.',
    })

    await recordAuditEvent(tx, {
      organizationId: org.id,
      entityId: usEntity.id,
      actorUserId: cfoUserId,
      actorName: 'Marcus Thorne',
      actorRole: 'cfo',
      action: 'SYSTEM_DATABASE_SEEDED',
      module: 'Governance',
      recordType: 'Organization',
      recordId: org.id,
      correlationId: 'seed-init-001',
      summary: 'Initialized Aurelia Meridian Group enterprise dataset across US, UK, and SG entities.',
      afterState: { orgCode: org.code, entities: 3 },
      isSimulated: true,
    })

    return {
      organizationId: org.id,
      entityIds: { us: usEntity.id, uk: ukEntity.id, sg: sgEntity.id },
      periodIds: { usQ4: usQ4Open.id, usQ3Locked: usQ3Locked.id },
      alreadySeeded: false,
    }
  })
}

async function runCliSeed() {
  const env = loadEnv()
  const handle = await createDatabaseHandle(env)
  try {
    await runMigrations(handle)
    const result = await seedDatabase(handle.db)
    console.log(
      JSON.stringify(
        {
          status: result.alreadySeeded ? 'already_seeded' : 'seeded',
          organizationId: result.organizationId,
          entityIds: result.entityIds,
          demoPasswordNote: `Demo user accounts seeded with password "${DEMO_PASSWORD}"`,
        },
        null,
        2,
      ),
    )
  } finally {
    await handle.close()
  }
}

// Execute when invoked directly (`tsx src/db/seed.ts` or `node dist/db/seed.js`)
const invokedDirectly = process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')
if (invokedDirectly) {
  runCliSeed().catch((err) => {
    console.error('Seed failed:', err)
    process.exit(1)
  })
}
