import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { INITIAL_POS_STATE } from '../data/posSeedData'
import {
  buildPosSaleJournalLines,
  calculateWeightedAvgCost,
} from '../services/posEngine'
import type {
  CashMovement,
  LoyaltyAccount,
  POSAccountingMappings,
  POSSession,
  POSState,
  Product,
  Promotion,
  Refund,
  Register,
  ReturnItem,
  Sale,
  SaleItem,
  SalePayment,
  Store,
} from '../types/pos'
import { addCents, subCents } from '../utils/money'
import { usePlatform } from './PlatformContext'

const POS_STORAGE_KEY = 'otzar_pos_state_v2'

function posUid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function loadInitialPosState(): POSState {
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY)
    if (!raw) return INITIAL_POS_STATE
    const parsed = JSON.parse(raw) as POSState
    if (!parsed.stores || !parsed.products) return INITIAL_POS_STATE
    return parsed
  } catch {
    return INITIAL_POS_STATE
  }
}

interface PosContextValue {
  posState: POSState
  activeStore: Store
  activeRegister: Register
  activeSession: POSSession | undefined

  setActiveStore: (storeId: string) => void
  setActiveRegister: (registerId: string) => void
  toggleAllowNegativeStock: () => void
  updateAccountingMappings: (patch: Partial<POSAccountingMappings>) => void
  resetPosData: () => void

  // Products
  createProduct: (input: Omit<Product, 'id' | 'createdAt' | 'archived'>) => { ok: boolean; error?: string }
  updateProduct: (productId: string, patch: Partial<Product>) => { ok: boolean; error?: string }
  archiveProduct: (productId: string) => void

  // Inventory
  getProductStock: (storeId: string, productId: string) => { onHandQty: number; availableQty: number; weightedAvgCostCents: number }
  receiveStock: (input: { storeId: string; productId: string; quantity: number; unitCostCents: number; reference: string }) => { ok: boolean; error?: string }
  transferStock: (input: { fromStoreId: string; toStoreId: string; productId: string; quantity: number; reference: string }) => { ok: boolean; error?: string }
  adjustStock: (input: { storeId: string; productId: string; quantityDelta: number; reason: string }) => { ok: boolean; error?: string }

  // Stores, Registers & Cash Shifts
  createStore: (input: Omit<Store, 'id'>) => void
  createRegister: (input: Omit<Register, 'id' | 'status'>) => void
  openShift: (registerId: string, openingCashCents: number) => { ok: boolean; error?: string }
  recordCashDrop: (sessionId: string, amountCents: number, reason: string) => { ok: boolean; error?: string }
  recordPettyCash: (sessionId: string, amountCents: number, reason: string) => { ok: boolean; error?: string }
  closeShift: (sessionId: string, actualCashCountCents: number, notes?: string) => { ok: boolean; error?: string }

  // Promotions & Loyalty
  createPromotion: (input: Omit<Promotion, 'id'>) => { ok: boolean; error?: string }
  togglePromotion: (promoId: string) => void
  adjustLoyaltyPoints: (customerId: string, pointsDelta: number, reason: string) => void

  // Checkout, Sales & Refunds
  completeSale: (input: {
    items: SaleItem[]
    subtotalCents: number
    lineDiscountCents: number
    orderDiscountCents: number
    loyaltyDiscountCents: number
    taxCents: number
    totalCents: number
    cogsCents: number
    payments: SalePayment[]
    customerId?: string
    customerName: string
    promoCode?: string
    loyaltyPointsRedeemed?: number
    notes?: string
  }) => { ok: boolean; error?: string; sale?: Sale }
  holdSale: (saleDraft: Omit<Sale, 'id' | 'receiptNumber' | 'status' | 'timestamp' | 'date'>) => void
  resumeHeldSale: (heldId: string) => Sale | undefined
  voidSale: (saleId: string, reason: string) => { ok: boolean; error?: string }
  processRefund: (input: {
    saleId: string
    items: ReturnItem[]
    method: Refund['method']
    reason: string
  }) => { ok: boolean; error?: string; refund?: Refund }
}

const PosContext = createContext<PosContextValue | null>(null)

export function PosProvider({ children }: { children: React.ReactNode }) {
  const {
    state: platformState,
    activeUser,
    createJournalEntry,
    postJournalEntry,
    reverseJournalEntry,
    createCustomerInvoice,
    createBankTransaction,
    notify,
  } = usePlatform()

  const [posState, setPosState] = useState<POSState>(loadInitialPosState)

  useEffect(() => {
    try {
      localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(posState))
    } catch {
      // Ignore storage quota errors
    }
  }, [posState])

  const activeStore = useMemo(
    () => posState.stores.find((s) => s.id === posState.activeStoreId) ?? posState.stores[0],
    [posState.stores, posState.activeStoreId],
  )

  const activeRegister = useMemo(
    () =>
      posState.registers.find((r) => r.id === posState.activeRegisterId && r.storeId === activeStore.id) ??
      posState.registers.find((r) => r.storeId === activeStore.id) ??
      posState.registers[0],
    [posState.registers, posState.activeRegisterId, activeStore.id],
  )

  const activeSession = useMemo(
    () =>
      posState.sessions.find(
        (ses) => ses.registerId === activeRegister?.id && ses.status === 'Open',
      ),
    [posState.sessions, activeRegister?.id],
  )

  const getProductStock = (storeId: string, productId: string) => {
    const loc = posState.inventory.find((i) => i.storeId === storeId && i.productId === productId)
    const prod = posState.products.find((p) => p.id === productId)
    const onHandQty = loc?.onHandQty ?? 0
    const reservedQty = loc?.reservedQty ?? 0
    return {
      onHandQty,
      availableQty: onHandQty - reservedQty,
      weightedAvgCostCents: loc?.weightedAvgCostCents ?? prod?.costPriceCents ?? 0,
    }
  }

  const setActiveStore = (storeId: string) => {
    const firstReg = posState.registers.find((r) => r.storeId === storeId)
    setPosState((s) => ({
      ...s,
      activeStoreId: storeId,
      activeRegisterId: firstReg?.id ?? s.activeRegisterId,
    }))
  }

  const setActiveRegister = (registerId: string) => {
    setPosState((s) => ({ ...s, activeRegisterId: registerId }))
  }

  const toggleAllowNegativeStock = () => {
    setPosState((s) => ({ ...s, allowNegativeStock: !s.allowNegativeStock }))
  }

  const updateAccountingMappings = (patch: Partial<POSAccountingMappings>) => {
    setPosState((s) => ({
      ...s,
      accountingMappings: { ...s.accountingMappings, ...patch },
    }))
    notify({ type: 'success', title: 'POS GL accounting mappings updated' })
  }

  const resetPosData = () => {
    localStorage.removeItem(POS_STORAGE_KEY)
    setPosState(INITIAL_POS_STATE)
    notify({ type: 'info', title: 'POS commerce data reset to sample state' })
  }

  // --- Products ---
  const createProduct = (input: Omit<Product, 'id' | 'createdAt' | 'archived'>) => {
    const skuNorm = input.sku.trim().toUpperCase()
    const bcNorm = input.barcode.trim()
    if (posState.products.some((p) => p.sku.toUpperCase() === skuNorm)) {
      return { ok: false, error: `Duplicate SKU "${skuNorm}" already exists.` }
    }
    if (bcNorm && posState.products.some((p) => p.barcode === bcNorm)) {
      return { ok: false, error: `Duplicate barcode "${bcNorm}" already exists.` }
    }
    const created: Product = {
      ...input,
      sku: skuNorm,
      barcode: bcNorm,
      id: posUid('prod'),
      archived: false,
      createdAt: new Date().toISOString(),
    }
    setPosState((s) => ({
      ...s,
      products: [created, ...s.products],
      inventory: s.stores.map((st) => ({
        id: posUid('inv'),
        storeId: st.id,
        productId: created.id,
        onHandQty: 0,
        reservedQty: 0,
        weightedAvgCostCents: created.costPriceCents,
      })).concat(s.inventory),
    }))
    notify({ type: 'success', title: 'Product created', description: `${created.sku} — ${created.name}` })
    return { ok: true }
  }

  const updateProduct = (productId: string, patch: Partial<Product>) => {
    if (patch.sku) {
      const skuNorm = patch.sku.trim().toUpperCase()
      if (posState.products.some((p) => p.id !== productId && p.sku.toUpperCase() === skuNorm)) {
        return { ok: false, error: `Duplicate SKU "${skuNorm}" already exists.` }
      }
    }
    if (patch.barcode) {
      const bcNorm = patch.barcode.trim()
      if (posState.products.some((p) => p.id !== productId && p.barcode === bcNorm)) {
        return { ok: false, error: `Duplicate barcode "${bcNorm}" already exists.` }
      }
    }
    setPosState((s) => ({
      ...s,
      products: s.products.map((p) => (p.id === productId ? { ...p, ...patch } : p)),
    }))
    notify({ type: 'success', title: 'Product updated' })
    return { ok: true }
  }

  const archiveProduct = (productId: string) => {
    setPosState((s) => ({
      ...s,
      products: s.products.map((p) => (p.id === productId ? { ...p, archived: !p.archived, active: p.archived } : p)),
    }))
  }

  // --- Inventory ---
  const receiveStock = (input: { storeId: string; productId: string; quantity: number; unitCostCents: number; reference: string }) => {
    if (input.quantity <= 0) return { ok: false, error: 'Receipt quantity must be positive.' }
    setPosState((s) => {
      const existing = s.inventory.find((i) => i.storeId === input.storeId && i.productId === input.productId)
      const newWac = calculateWeightedAvgCost(
        existing?.onHandQty ?? 0,
        existing?.weightedAvgCostCents ?? input.unitCostCents,
        input.quantity,
        input.unitCostCents,
      )
      const nextInventory = existing
        ? s.inventory.map((i) =>
            i.id === existing.id
              ? { ...i, onHandQty: i.onHandQty + input.quantity, weightedAvgCostCents: newWac }
              : i,
          )
        : [
            ...s.inventory,
            {
              id: posUid('inv'),
              storeId: input.storeId,
              productId: input.productId,
              onHandQty: input.quantity,
              reservedQty: 0,
              weightedAvgCostCents: newWac,
            },
          ]
      return {
        ...s,
        inventory: nextInventory,
        stockMovements: [
          {
            id: posUid('sm'),
            storeId: input.storeId,
            productId: input.productId,
            type: 'PurchaseReceipt',
            quantityDelta: input.quantity,
            unitCostCents: input.unitCostCents,
            reference: input.reference || `RCV-${Date.now().toString().slice(-4)}`,
            reason: 'Inventory stock receipt',
            actorName: activeUser.name,
            timestamp: new Date().toISOString(),
          },
          ...s.stockMovements,
        ],
      }
    })
    notify({ type: 'success', title: 'Stock received', description: `Added +${input.quantity} units (WAC updated).` })
    return { ok: true }
  }

  const transferStock = (input: { fromStoreId: string; toStoreId: string; productId: string; quantity: number; reference: string }) => {
    if (input.fromStoreId === input.toStoreId) return { ok: false, error: 'Source and destination stores must differ.' }
    if (input.quantity <= 0) return { ok: false, error: 'Transfer quantity must be positive.' }
    const fromStock = getProductStock(input.fromStoreId, input.productId)
    if (!posState.allowNegativeStock && fromStock.availableQty < input.quantity) {
      return { ok: false, error: `Insufficient stock in source store (${fromStock.availableQty} available).` }
    }
    const now = new Date().toISOString()
    setPosState((s) => {
      const deduct = s.inventory.map((i) =>
        i.storeId === input.fromStoreId && i.productId === input.productId
          ? { ...i, onHandQty: i.onHandQty - input.quantity }
          : i,
      )
      const destExists = deduct.some((i) => i.storeId === input.toStoreId && i.productId === input.productId)
      const nextInventory = destExists
        ? deduct.map((i) =>
            i.storeId === input.toStoreId && i.productId === input.productId
              ? { ...i, onHandQty: i.onHandQty + input.quantity }
              : i,
          )
        : [
            ...deduct,
            {
              id: posUid('inv'),
              storeId: input.toStoreId,
              productId: input.productId,
              onHandQty: input.quantity,
              reservedQty: 0,
              weightedAvgCostCents: fromStock.weightedAvgCostCents,
            },
          ]
      return {
        ...s,
        inventory: nextInventory,
        stockMovements: [
          {
            id: posUid('sm'),
            storeId: input.fromStoreId,
            productId: input.productId,
            type: 'TransferOut',
            quantityDelta: -input.quantity,
            unitCostCents: fromStock.weightedAvgCostCents,
            reference: input.reference,
            reason: `Transfer out to ${input.toStoreId}`,
            actorName: activeUser.name,
            timestamp: now,
          },
          {
            id: posUid('sm'),
            storeId: input.toStoreId,
            productId: input.productId,
            type: 'TransferIn',
            quantityDelta: input.quantity,
            unitCostCents: fromStock.weightedAvgCostCents,
            reference: input.reference,
            reason: `Transfer in from ${input.fromStoreId}`,
            actorName: activeUser.name,
            timestamp: now,
          },
          ...s.stockMovements,
        ],
      }
    })
    notify({ type: 'success', title: 'Inter-store stock transfer completed' })
    return { ok: true }
  }

  const adjustStock = (input: { storeId: string; productId: string; quantityDelta: number; reason: string }) => {
    if (activeUser.role === 'Auditor') {
      return { ok: false, error: 'Auditor role has read-only permissions and cannot adjust inventory.' }
    }
    const cur = getProductStock(input.storeId, input.productId)
    if (!posState.allowNegativeStock && cur.onHandQty + input.quantityDelta < 0) {
      return { ok: false, error: 'Adjustment would result in negative stock.' }
    }
    setPosState((s) => ({
      ...s,
      inventory: s.inventory.map((i) =>
        i.storeId === input.storeId && i.productId === input.productId
          ? { ...i, onHandQty: i.onHandQty + input.quantityDelta }
          : i,
      ),
      stockMovements: [
        {
          id: posUid('sm'),
          storeId: input.storeId,
          productId: input.productId,
          type: 'Adjustment',
          quantityDelta: input.quantityDelta,
          unitCostCents: cur.weightedAvgCostCents,
          reference: `ADJ-${Date.now().toString().slice(-4)}`,
          reason: input.reason || 'Cycle count adjustment',
          actorName: activeUser.name,
          timestamp: new Date().toISOString(),
        },
        ...s.stockMovements,
      ],
    }))
    notify({ type: 'success', title: 'Inventory adjusted' })
    return { ok: true }
  }

  // --- Stores, Registers & Cash Shifts ---
  const createStore = (input: Omit<Store, 'id'>) => {
    const storeId = posUid('str')
    setPosState((s) => ({
      ...s,
      stores: [...s.stores, { ...input, id: storeId }],
    }))
    notify({ type: 'success', title: 'Store created', description: input.name })
  }

  const createRegister = (input: Omit<Register, 'id' | 'status'>) => {
    setPosState((s) => ({
      ...s,
      registers: [...s.registers, { ...input, id: posUid('reg'), status: 'Closed' }],
    }))
    notify({ type: 'success', title: 'Register added', description: input.name })
  }

  const openShift = (registerId: string, openingCashCents: number) => {
    if (activeUser.role === 'Auditor') return { ok: false, error: 'Auditor cannot open a cash register shift.' }
    const reg = posState.registers.find((r) => r.id === registerId)
    if (!reg) return { ok: false, error: 'Register not found.' }
    if (posState.sessions.some((ses) => ses.registerId === registerId && ses.status === 'Open')) {
      return { ok: false, error: 'Register already has an open shift.' }
    }
    const sesId = posUid('ses')
    const now = new Date().toISOString()
    const newSes: POSSession = {
      id: sesId,
      storeId: reg.storeId,
      registerId,
      cashierId: activeUser.id,
      cashierName: activeUser.name,
      openedAt: now,
      openingCashCents,
      cashSalesCents: 0,
      cashRefundsCents: 0,
      cashDropsCents: 0,
      pettyCashCents: 0,
      expectedCashCents: openingCashCents,
      status: 'Open',
    }
    setPosState((s) => ({
      ...s,
      activeStoreId: reg.storeId,
      activeRegisterId: registerId,
      registers: s.registers.map((r) => (r.id === registerId ? { ...r, status: 'Open', assignedCashierId: activeUser.id } : r)),
      sessions: [newSes, ...s.sessions],
      cashMovements: [
        {
          id: posUid('cm'),
          storeId: reg.storeId,
          registerId,
          sessionId: sesId,
          type: 'OpeningFloat',
          amountCents: openingCashCents,
          reason: 'Shift opened',
          actorName: activeUser.name,
          timestamp: now,
        },
        ...s.cashMovements,
      ],
    }))
    notify({ type: 'success', title: 'Register shift opened', description: `${reg.name} ready.` })
    return { ok: true }
  }

  const recordCashDrop = (sessionId: string, amountCents: number, reason: string) => {
    const ses = posState.sessions.find((s) => s.id === sessionId && s.status === 'Open')
    if (!ses) return { ok: false, error: 'Active open shift not found.' }
    if (amountCents <= 0 || amountCents > ses.expectedCashCents) {
      return { ok: false, error: 'Invalid cash drop amount.' }
    }
    const now = new Date().toISOString()
    setPosState((s) => ({
      ...s,
      sessions: s.sessions.map((x) =>
        x.id === sessionId
          ? {
              ...x,
              cashDropsCents: addCents(x.cashDropsCents, amountCents),
              expectedCashCents: subCents(x.expectedCashCents, amountCents),
            }
          : x,
      ),
      cashMovements: [
        {
          id: posUid('cm'),
          storeId: ses.storeId,
          registerId: ses.registerId,
          sessionId,
          type: 'CashDrop',
          amountCents: -amountCents,
          reason: reason || 'Safe cash drop / bank deposit',
          actorName: activeUser.name,
          timestamp: now,
        },
        ...s.cashMovements,
      ],
    }))
    const store = posState.stores.find((st) => st.id === ses.storeId)
    createBankTransaction({
      bankAccountId: store?.linkedBankAccountId ?? 'bnk-jpm',
      date: now.slice(0, 10),
      description: `POS Cash Drop (${ses.registerId}): ${reason || 'Safe deposit'}`,
      reference: `POS-DROP-${Date.now().toString().slice(-5)}`,
      amountCents,
      type: 'Credit',
      categoryHint: 'POS Cash Deposit',
    })
    notify({ type: 'success', title: 'Cash drop recorded & synced to Banking' })
    return { ok: true }
  }

  const recordPettyCash = (sessionId: string, amountCents: number, reason: string) => {
    const ses = posState.sessions.find((s) => s.id === sessionId && s.status === 'Open')
    if (!ses) return { ok: false, error: 'Active open shift not found.' }
    const now = new Date().toISOString()
    setPosState((s) => ({
      ...s,
      sessions: s.sessions.map((x) =>
        x.id === sessionId
          ? {
              ...x,
              pettyCashCents: addCents(x.pettyCashCents, amountCents),
              expectedCashCents: subCents(x.expectedCashCents, amountCents),
            }
          : x,
      ),
      cashMovements: [
        {
          id: posUid('cm'),
          storeId: ses.storeId,
          registerId: ses.registerId,
          sessionId,
          type: 'PettyCash',
          amountCents: -amountCents,
          reason: reason || 'Petty cash payout',
          actorName: activeUser.name,
          timestamp: now,
        },
        ...s.cashMovements,
      ],
    }))
    notify({ type: 'info', title: 'Petty cash movement recorded' })
    return { ok: true }
  }

  const closeShift = (sessionId: string, actualCashCountCents: number, notes?: string) => {
    const ses = posState.sessions.find((s) => s.id === sessionId && s.status === 'Open')
    if (!ses) return { ok: false, error: 'Shift is not open.' }
    const varianceCents = subCents(actualCashCountCents, ses.expectedCashCents)
    const now = new Date().toISOString()
    setPosState((s) => ({
      ...s,
      registers: s.registers.map((r) => (r.id === ses.registerId ? { ...r, status: 'Closed' } : r)),
      sessions: s.sessions.map((x) =>
        x.id === sessionId
          ? {
              ...x,
              status: 'Closed',
              closedAt: now,
              actualCashCountCents,
              varianceCents,
              notes,
            }
          : x,
      ),
      cashMovements:
        varianceCents !== 0
          ? [
              {
                id: posUid('cm'),
                storeId: ses.storeId,
                registerId: ses.registerId,
                sessionId,
                type: 'ShiftCloseVariance',
                amountCents: varianceCents,
                reason: notes || 'Shift close cash count variance',
                actorName: activeUser.name,
                timestamp: now,
              },
              ...s.cashMovements,
            ]
          : s.cashMovements,
    }))
    notify({
      type: varianceCents === 0 ? 'success' : 'warning',
      title: 'Shift closed & reconciled',
      description: varianceCents === 0 ? 'Zero cash variance.' : `Variance: ${(varianceCents / 100).toFixed(2)}`,
    })
    return { ok: true }
  }

  // --- Promotions & Loyalty ---
  const createPromotion = (input: Omit<Promotion, 'id'>) => {
    const codeNorm = input.code.trim().toUpperCase()
    if (posState.promotions.some((p) => p.code.toUpperCase() === codeNorm)) {
      return { ok: false, error: `Promo code "${codeNorm}" already exists.` }
    }
    setPosState((s) => ({
      ...s,
      promotions: [{ ...input, code: codeNorm, id: posUid('promo') }, ...s.promotions],
    }))
    notify({ type: 'success', title: 'Promotion created', description: codeNorm })
    return { ok: true }
  }

  const togglePromotion = (promoId: string) => {
    setPosState((s) => ({
      ...s,
      promotions: s.promotions.map((p) => (p.id === promoId ? { ...p, active: !p.active } : p)),
    }))
  }

  const adjustLoyaltyPoints = (customerId: string, pointsDelta: number, reason: string) => {
    setPosState((s) => {
      const existing = s.loyaltyAccounts.find((l) => l.customerId === customerId)
      const nextBal = Math.max(0, (existing?.pointsBalance ?? 0) + pointsDelta)
      const nextAccs: LoyaltyAccount[] = existing
        ? s.loyaltyAccounts.map((l) => (l.customerId === customerId ? { ...l, pointsBalance: nextBal } : l))
        : [...s.loyaltyAccounts, { customerId, pointsBalance: nextBal, lifetimeSpendCents: 0, tier: 'Standard' }]
      return {
        ...s,
        loyaltyAccounts: nextAccs,
        loyaltyTransactions: [
          {
            id: posUid('loy'),
            customerId,
            pointsDelta,
            type: 'Adjustment',
            reference: reason || 'Manual loyalty adjustment',
            timestamp: new Date().toISOString(),
          },
          ...s.loyaltyTransactions,
        ],
      }
    })
    notify({ type: 'success', title: 'Loyalty points updated' })
  }

  // --- Checkout, Sales & Refunds ---
  const completeSale: PosContextValue['completeSale'] = (input) => {
    if (activeUser.role === 'Auditor') {
      return { ok: false, error: 'Auditor role cannot process POS sales.' }
    }
    if (!activeSession) {
      return { ok: false, error: 'No open register shift. Open a shift in Stores & Registers first.' }
    }
    if (input.items.length === 0) {
      return { ok: false, error: 'Cart is empty.' }
    }

    // Validate stock availability
    for (const item of input.items) {
      const prod = posState.products.find((p) => p.id === item.productId)
      if (prod?.trackInventory && !posState.allowNegativeStock) {
        const stock = getProductStock(activeStore.id, item.productId)
        if (stock.availableQty < item.quantity) {
          return { ok: false, error: `Insufficient stock for ${prod.name} (${stock.availableQty} available).` }
        }
      }
    }

    // Validate tender sum === totalCents
    const tenderSum = addCents(...input.payments.map((p) => p.amountCents))
    if (tenderSum !== input.totalCents) {
      return { ok: false, error: `Payment total (${tenderSum}) must equal grand total (${input.totalCents}).` }
    }

    const receiptNumber = `RCP-2026-${String(posState.sales.length + 1).padStart(4, '0')}`
    const now = new Date()
    const dateStr = now.toISOString().slice(0, 10)
    const timestamp = now.toISOString()

    // Post to General Ledger
    const netSalesExclTaxCents = subCents(input.totalCents, input.taxCents)
    const journalLines = buildPosSaleJournalLines(platformState.accounts, posState.accountingMappings, {
      receiptNumber,
      payments: input.payments,
      netSalesExclTaxCents,
      taxCents: input.taxCents,
      cogsCents: input.cogsCents,
    })

    const openPeriod =
      platformState.fiscalPeriods.find((p) => p.status === 'Open') ?? platformState.fiscalPeriods[0]
    let journalEntryId: string | undefined
    if (openPeriod) {
      const jeRes = createJournalEntry({
        date: dateStr,
        periodId: openPeriod.id,
        memo: `POS Sale ${receiptNumber} — ${activeStore.name}`,
        reference: receiptNumber,
        lines: journalLines,
        currency: activeStore.currency,
        source: 'POS',
      })
      if (jeRes.ok && jeRes.entryId) {
        journalEntryId = jeRes.entryId
        postJournalEntry(jeRes.entryId)
      }
    }

    // CustomerCredit tender -> create AR Customer Invoice
    const creditPay = input.payments.find((p) => p.method === 'CustomerCredit')
    if (creditPay && input.customerId) {
      createCustomerInvoice({
        customerId: input.customerId,
        customerName: input.customerName,
        invoiceNumber: `AR-${receiptNumber}`,
        issueDate: dateStr,
        dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
        currency: activeStore.currency,
        subtotalCents: creditPay.amountCents,
        taxCents: 0,
        totalCents: creditPay.amountCents,
        revenueAccountId: posState.accountingMappings.salesRevenueAccountId,
        description: `POS Credit Sale (${receiptNumber})`,
        issueImmediately: true,
      })
    }

    // Card / Digital clearing -> Bank Feed transaction for reconciliation
    for (const pay of input.payments) {
      if (pay.method === 'Card' || pay.method === 'Digital') {
        createBankTransaction({
          bankAccountId: activeStore.linkedBankAccountId,
          date: dateStr,
          description: `POS ${pay.method} Clearing (${receiptNumber}) — Simulated`,
          reference: pay.reference,
          amountCents: pay.amountCents,
          type: 'Credit',
          categoryHint: `POS ${pay.method} Settlement`,
        })
      }
    }

    const cashPaidCents = addCents(
      ...input.payments.filter((p) => p.method === 'Cash').map((p) => p.amountCents),
    )
    const loyaltyPointsEarned = Math.floor(input.totalCents / 100)
    const redeemed = input.loyaltyPointsRedeemed ?? 0

    const newSale: Sale = {
      id: posUid('sale'),
      receiptNumber,
      storeId: activeStore.id,
      registerId: activeRegister.id,
      sessionId: activeSession.id,
      cashierId: activeUser.id,
      cashierName: activeUser.name,
      customerId: input.customerId,
      customerName: input.customerName,
      date: dateStr,
      timestamp,
      currency: activeStore.currency,
      items: input.items,
      subtotalCents: input.subtotalCents,
      lineDiscountCents: input.lineDiscountCents,
      orderDiscountCents: input.orderDiscountCents,
      loyaltyDiscountCents: input.loyaltyDiscountCents,
      taxCents: input.taxCents,
      totalCents: input.totalCents,
      cogsCents: input.cogsCents,
      payments: input.payments,
      promoCode: input.promoCode,
      loyaltyPointsEarned,
      loyaltyPointsRedeemed: redeemed,
      notes: input.notes,
      status: 'Completed',
      journalEntryId,
    }

    setPosState((s) => {
      // Deduct tracked inventory
      let nextInv = [...s.inventory]
      const newMovements = [...s.stockMovements]
      for (const item of input.items) {
        const prod = s.products.find((p) => p.id === item.productId)
        if (!prod?.trackInventory) continue
        nextInv = nextInv.map((loc) =>
          loc.storeId === activeStore.id && loc.productId === item.productId
            ? { ...loc, onHandQty: loc.onHandQty - item.quantity }
            : loc,
        )
        newMovements.unshift({
          id: posUid('sm'),
          storeId: activeStore.id,
          productId: item.productId,
          type: 'SaleDeduction',
          quantityDelta: -item.quantity,
          unitCostCents: item.unitCostCents,
          reference: receiptNumber,
          reason: 'POS sale completed',
          actorName: activeUser.name,
          timestamp,
        })
      }

      // Update cash drawer session if Cash tender
      const nextSessions =
        cashPaidCents > 0
          ? s.sessions.map((ses) =>
              ses.id === activeSession.id
                ? {
                    ...ses,
                    cashSalesCents: addCents(ses.cashSalesCents, cashPaidCents),
                    expectedCashCents: addCents(ses.expectedCashCents, cashPaidCents),
                  }
                : ses,
            )
          : s.sessions

      const nextCashMovements: CashMovement[] =
        cashPaidCents > 0
          ? [
              {
                id: posUid('cm'),
                storeId: activeStore.id,
                registerId: activeRegister.id,
                sessionId: activeSession.id,
                type: 'CashSale',
                amountCents: cashPaidCents,
                reason: `Receipt ${receiptNumber}`,
                actorName: activeUser.name,
                timestamp,
              },
              ...s.cashMovements,
            ]
          : s.cashMovements

      // Update loyalty if customer attached
      let nextLoyalty = s.loyaltyAccounts
      const nextLoyaltyTx = [...s.loyaltyTransactions]
      if (input.customerId) {
        const existing = s.loyaltyAccounts.find((l) => l.customerId === input.customerId)
        const netPts = (existing?.pointsBalance ?? 0) - redeemed + loyaltyPointsEarned
        const nextSpend = addCents(existing?.lifetimeSpendCents ?? 0, input.totalCents)
        const tier: LoyaltyAccount['tier'] =
          nextSpend >= 500000 ? 'Platinum' : nextSpend >= 200000 ? 'Gold' : nextSpend >= 50000 ? 'Silver' : 'Standard'
        nextLoyalty = existing
          ? s.loyaltyAccounts.map((l) =>
              l.customerId === input.customerId
                ? { ...l, pointsBalance: Math.max(0, netPts), lifetimeSpendCents: nextSpend, tier }
                : l,
            )
          : [
              ...s.loyaltyAccounts,
              { customerId: input.customerId, pointsBalance: Math.max(0, netPts), lifetimeSpendCents: nextSpend, tier },
            ]
        nextLoyaltyTx.unshift({
          id: posUid('loy'),
          customerId: input.customerId,
          pointsDelta: loyaltyPointsEarned - redeemed,
          type: 'Earn',
          reference: receiptNumber,
          timestamp,
        })
      }

      return {
        ...s,
        sales: [newSale, ...s.sales],
        inventory: nextInv,
        stockMovements: newMovements,
        sessions: nextSessions,
        cashMovements: nextCashMovements,
        loyaltyAccounts: nextLoyalty,
        loyaltyTransactions: nextLoyaltyTx,
      }
    })

    notify({
      type: 'success',
      title: `Sale Completed — ${receiptNumber}`,
      description: 'Updated Inventory, GL Journal, Banking & KESAFOR Treasury.',
    })
    return { ok: true, sale: newSale }
  }

  const holdSale: PosContextValue['holdSale'] = (draft) => {
    const held: Sale = {
      ...draft,
      id: posUid('held'),
      receiptNumber: `HOLD-${Date.now().toString().slice(-4)}`,
      status: 'Held',
      date: new Date().toISOString().slice(0, 10),
      timestamp: new Date().toISOString(),
    }
    setPosState((s) => ({ ...s, heldSales: [held, ...s.heldSales] }))
    notify({ type: 'info', title: 'Sale placed on hold', description: held.receiptNumber })
  }

  const resumeHeldSale = (heldId: string) => {
    const target = posState.heldSales.find((h) => h.id === heldId)
    if (!target) return undefined
    setPosState((s) => ({ ...s, heldSales: s.heldSales.filter((h) => h.id !== heldId) }))
    return target
  }

  const voidSale = (saleId: string, reason: string) => {
    if (!['CFO', 'Controller', 'TreasuryManager'].includes(activeUser.role)) {
      return { ok: false, error: 'Only CFO, Controller, or Treasury Manager can authorize a void.' }
    }
    const sale = posState.sales.find((s) => s.id === saleId)
    if (!sale) return { ok: false, error: 'Sale not found.' }
    if (sale.status === 'Voided') return { ok: false, error: 'Sale is already voided.' }

    if (sale.journalEntryId) {
      reverseJournalEntry(sale.journalEntryId, `POS Void ${sale.receiptNumber}: ${reason}`)
    }

    const now = new Date().toISOString()
    setPosState((s) => {
      let nextInv = [...s.inventory]
      const nextMovs = [...s.stockMovements]
      for (const item of sale.items) {
        const prod = s.products.find((p) => p.id === item.productId)
        if (!prod?.trackInventory) continue
        nextInv = nextInv.map((loc) =>
          loc.storeId === sale.storeId && loc.productId === item.productId
            ? { ...loc, onHandQty: loc.onHandQty + item.quantity }
            : loc,
        )
        nextMovs.unshift({
          id: posUid('sm'),
          storeId: sale.storeId,
          productId: item.productId,
          type: 'ReturnRestock',
          quantityDelta: item.quantity,
          unitCostCents: item.unitCostCents,
          reference: sale.receiptNumber,
          reason: `Void restock: ${reason}`,
          actorName: activeUser.name,
          timestamp: now,
        })
      }
      return {
        ...s,
        sales: s.sales.map((x) => (x.id === saleId ? { ...x, status: 'Voided', voidReason: reason } : x)),
        inventory: nextInv,
        stockMovements: nextMovs,
      }
    })
    notify({ type: 'warning', title: `Sale ${sale.receiptNumber} voided & GL reversed` })
    return { ok: true }
  }

  const processRefund: PosContextValue['processRefund'] = (input) => {
    if (activeUser.role === 'Auditor') {
      return { ok: false, error: 'Auditor role cannot process refunds.' }
    }
    const sale = posState.sales.find((s) => s.id === input.saleId)
    if (!sale) return { ok: false, error: 'Original sale not found.' }
    if (sale.status === 'Voided' || sale.status === 'Refunded') {
      return { ok: false, error: `Cannot refund a ${sale.status} sale.` }
    }
    const totalRefundCents = addCents(...input.items.map((i) => i.refundAmountCents))
    if (totalRefundCents <= 0 || totalRefundCents > sale.totalCents) {
      return { ok: false, error: 'Invalid refund amount.' }
    }

    const refundNumber = `RFD-2026-${String(posState.refunds.length + 1).padStart(4, '0')}`
    const now = new Date().toISOString()

    // Create offsetting GL journal
    const openPeriod =
      platformState.fiscalPeriods.find((p) => p.status === 'Open') ?? platformState.fiscalPeriods[0]
    let journalEntryId: string | undefined
    if (openPeriod) {
      const retAcc =
        platformState.accounts.find((a) => a.id === posState.accountingMappings.salesReturnsAccountId) ??
        platformState.accounts[0]
      const cashAcc =
        platformState.accounts.find((a) => a.id === posState.accountingMappings.cashAccountId) ??
        platformState.accounts[0]
      const jeRes = createJournalEntry({
        date: now.slice(0, 10),
        periodId: openPeriod.id,
        memo: `POS Refund ${refundNumber} (${sale.receiptNumber}): ${input.reason}`,
        reference: refundNumber,
        lines: [
          {
            id: 'rfd-jl-1',
            accountId: retAcc.id,
            accountCode: retAcc.code,
            accountName: retAcc.name,
            description: `Sales Return (${refundNumber})`,
            debitCents: totalRefundCents,
            creditCents: 0,
          },
          {
            id: 'rfd-jl-2',
            accountId: cashAcc.id,
            accountCode: cashAcc.code,
            accountName: cashAcc.name,
            description: `Refund payout via ${input.method}`,
            debitCents: 0,
            creditCents: totalRefundCents,
          },
        ],
        currency: sale.currency,
        source: 'POS',
      })
      if (jeRes.ok && jeRes.entryId) {
        journalEntryId = jeRes.entryId
        postJournalEntry(jeRes.entryId)
      }
    }

    const newRefund: Refund = {
      id: posUid('rfd'),
      refundNumber,
      saleId: sale.id,
      receiptNumber: sale.receiptNumber,
      storeId: sale.storeId,
      cashierName: activeUser.name,
      timestamp: now,
      method: input.method,
      reason: input.reason,
      items: input.items,
      totalRefundCents,
      journalEntryId,
    }

    setPosState((s) => {
      let nextInv = [...s.inventory]
      const nextMovs = [...s.stockMovements]
      for (const rItem of input.items) {
        if (!rItem.restock) continue
        const prod = s.products.find((p) => p.id === rItem.productId)
        if (!prod?.trackInventory) continue
        nextInv = nextInv.map((loc) =>
          loc.storeId === sale.storeId && loc.productId === rItem.productId
            ? { ...loc, onHandQty: loc.onHandQty + rItem.quantity }
            : loc,
        )
        nextMovs.unshift({
          id: posUid('sm'),
          storeId: sale.storeId,
          productId: rItem.productId,
          type: 'ReturnRestock',
          quantityDelta: rItem.quantity,
          unitCostCents: prod.costPriceCents,
          reference: refundNumber,
          reason: `Customer return (${input.reason})`,
          actorName: activeUser.name,
          timestamp: now,
        })
      }

      const nextSessions =
        input.method === 'Cash' && activeSession
          ? s.sessions.map((ses) =>
              ses.id === activeSession.id
                ? {
                    ...ses,
                    cashRefundsCents: addCents(ses.cashRefundsCents, totalRefundCents),
                    expectedCashCents: subCents(ses.expectedCashCents, totalRefundCents),
                  }
                : ses,
            )
          : s.sessions

      return {
        ...s,
        sales: s.sales.map((x) =>
          x.id === sale.id
            ? { ...x, status: totalRefundCents >= x.totalCents ? 'Refunded' : 'PartiallyRefunded' }
            : x,
        ),
        refunds: [newRefund, ...s.refunds],
        inventory: nextInv,
        stockMovements: nextMovs,
        sessions: nextSessions,
      }
    })

    notify({ type: 'success', title: `Refund ${refundNumber} processed` })
    return { ok: true, refund: newRefund }
  }

  return (
    <PosContext.Provider
      value={{
        posState,
        activeStore,
        activeRegister,
        activeSession,
        setActiveStore,
        setActiveRegister,
        toggleAllowNegativeStock,
        updateAccountingMappings,
        resetPosData,
        createProduct,
        updateProduct,
        archiveProduct,
        getProductStock,
        receiveStock,
        transferStock,
        adjustStock,
        createStore,
        createRegister,
        openShift,
        recordCashDrop,
        recordPettyCash,
        closeShift,
        createPromotion,
        togglePromotion,
        adjustLoyaltyPoints,
        completeSale,
        holdSale,
        resumeHeldSale,
        voidSale,
        processRefund,
      }}
    >
      {children}
    </PosContext.Provider>
  )
}

export function usePos() {
  const ctx = useContext(PosContext)
  if (!ctx) throw new Error('usePos must be used inside PosProvider')
  return ctx
}
