import type { Account, JournalLine } from '../types/financial'
import type { POSAccountingMappings, Promotion, SaleItem, SalePayment } from '../types/pos'
import { addCents, pctOfCents, subCents } from '../utils/money'

export interface CartComputationResult {
  items: SaleItem[]
  subtotalCents: number
  lineDiscountCents: number
  orderDiscountCents: number
  loyaltyDiscountCents: number
  taxCents: number
  totalCents: number
  cogsCents: number
}

export function calculateWeightedAvgCost(
  currentQty: number,
  currentWacCents: number,
  receivedQty: number,
  receivedUnitCostCents: number,
): number {
  const totalQty = currentQty + receivedQty
  if (totalQty <= 0) return receivedUnitCostCents
  const totalValue = currentQty * currentWacCents + receivedQty * receivedUnitCostCents
  return Math.round(totalValue / totalQty)
}

export function evaluatePromotionDiscount(
  promo: Promotion | undefined,
  subtotalAfterLinesCents: number,
): { discountCents: number; error?: string } {
  if (!promo) return { discountCents: 0, error: 'Promotion code not found.' }
  if (!promo.active) return { discountCents: 0, error: 'Promotion is inactive.' }
  const today = new Date().toISOString().slice(0, 10)
  if (today < promo.startDate || today > promo.endDate) {
    return { discountCents: 0, error: 'Promotion is outside valid date window.' }
  }
  if (subtotalAfterLinesCents < promo.minPurchaseCents) {
    return { discountCents: 0, error: 'Order does not meet minimum purchase amount.' }
  }
  let raw =
    promo.type === 'Percentage'
      ? pctOfCents(subtotalAfterLinesCents, promo.valuePctOrCents)
      : promo.valuePctOrCents
  if (promo.maxDiscountCents > 0) {
    raw = Math.min(raw, promo.maxDiscountCents)
  }
  return { discountCents: Math.min(raw, subtotalAfterLinesCents) }
}

export function calculateCartTotals(
  rawItems: Array<{
    id: string
    productId: string
    variantId?: string
    variantName?: string
    sku: string
    name: string
    quantity: number
    unitPriceCents: number
    unitCostCents: number
    discountCents: number
    taxRatePct: number
  }>,
  orderDiscountCents: number,
  loyaltyPointsToRedeem = 0,
): CartComputationResult {
  let subtotalCents = 0
  let lineDiscountCents = 0
  let cogsCents = 0

  const prelim = rawItems.map((item) => {
    const gross = item.quantity * item.unitPriceCents
    const lineDisc = Math.min(item.discountCents, gross)
    const netBeforeOrder = subCents(gross, lineDisc)
    subtotalCents = addCents(subtotalCents, gross)
    lineDiscountCents = addCents(lineDiscountCents, lineDisc)
    cogsCents = addCents(cogsCents, item.quantity * item.unitCostCents)
    return { ...item, netBeforeOrder }
  })

  const netBeforeOrderTotal = subCents(subtotalCents, lineDiscountCents)
  const boundedOrderDiscount = Math.min(Math.max(0, orderDiscountCents), netBeforeOrderTotal)
  // 100 points = $5.00 (500 cents)
  const rawLoyaltyCents = Math.floor(Math.max(0, loyaltyPointsToRedeem) / 100) * 500
  const boundedLoyaltyDiscount = Math.min(
    rawLoyaltyCents,
    subCents(netBeforeOrderTotal, boundedOrderDiscount),
  )
  const totalOrderLevelDiscount = addCents(boundedOrderDiscount, boundedLoyaltyDiscount)

  let taxCents = 0
  const items: SaleItem[] = prelim.map((item, idx) => {
    const share =
      netBeforeOrderTotal > 0
        ? idx === prelim.length - 1
          ? totalOrderLevelDiscount -
            prelim
              .slice(0, idx)
              .reduce(
                (s, p) => s + Math.round((p.netBeforeOrder / netBeforeOrderTotal) * totalOrderLevelDiscount),
                0,
              )
          : Math.round((item.netBeforeOrder / netBeforeOrderTotal) * totalOrderLevelDiscount)
        : 0
    const taxableBase = Math.max(0, subCents(item.netBeforeOrder, share))
    const itemTax = Math.round((taxableBase * item.taxRatePct) / 100)
    taxCents = addCents(taxCents, itemTax)
    return {
      id: item.id,
      productId: item.productId,
      variantId: item.variantId,
      variantName: item.variantName,
      sku: item.sku,
      name: item.name,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      unitCostCents: item.unitCostCents,
      discountCents: item.discountCents,
      taxRatePct: item.taxRatePct,
      taxCents: itemTax,
      lineTotalCents: addCents(taxableBase, itemTax),
    }
  })

  const totalCents = addCents(
    subCents(netBeforeOrderTotal, totalOrderLevelDiscount),
    taxCents,
  )

  return {
    items,
    subtotalCents,
    lineDiscountCents,
    orderDiscountCents: boundedOrderDiscount,
    loyaltyDiscountCents: boundedLoyaltyDiscount,
    taxCents,
    totalCents,
    cogsCents,
  }
}

export function buildPosSaleJournalLines(
  accounts: Account[],
  mappings: POSAccountingMappings,
  params: {
    receiptNumber: string
    payments: SalePayment[]
    netSalesExclTaxCents: number
    taxCents: number
    cogsCents: number
  },
): JournalLine[] {
  const findAcc = (id: string, fallbackCode: string) =>
    accounts.find((a) => a.id === id) ?? accounts.find((a) => a.code === fallbackCode) ?? accounts[0]

  const lines: JournalLine[] = []
  let idx = 1

  for (const pay of params.payments) {
    if (pay.amountCents <= 0) continue
    const acc =
      pay.method === 'Cash'
        ? findAcc(mappings.cashAccountId, '1010')
        : pay.method === 'CustomerCredit'
          ? findAcc(mappings.arAccountId, '1200')
          : findAcc(
              pay.method === 'Card' ? mappings.cardClearingAccountId : mappings.digitalClearingAccountId,
              '1020',
            )
    lines.push({
      id: `pos-jl-${idx++}`,
      accountId: acc.id,
      accountCode: acc.code,
      accountName: acc.name,
      description: `POS ${pay.method} tender (${params.receiptNumber})`,
      debitCents: pay.amountCents,
      creditCents: 0,
    })
  }

  if (params.netSalesExclTaxCents > 0) {
    const revAcc = findAcc(mappings.salesRevenueAccountId, '4000')
    lines.push({
      id: `pos-jl-${idx++}`,
      accountId: revAcc.id,
      accountCode: revAcc.code,
      accountName: revAcc.name,
      description: `POS Commerce Sales Revenue (${params.receiptNumber})`,
      debitCents: 0,
      creditCents: params.netSalesExclTaxCents,
    })
  }

  if (params.taxCents > 0) {
    const taxAcc = findAcc(mappings.taxPayableAccountId, '2200')
    lines.push({
      id: `pos-jl-${idx++}`,
      accountId: taxAcc.id,
      accountCode: taxAcc.code,
      accountName: taxAcc.name,
      description: `POS Output Sales Tax (${params.receiptNumber})`,
      debitCents: 0,
      creditCents: params.taxCents,
    })
  }

  if (params.cogsCents > 0) {
    const cogsAcc = findAcc(mappings.cogsAccountId, '5000')
    const invAcc = findAcc(mappings.inventoryAccountId, '1300')
    lines.push(
      {
        id: `pos-jl-${idx++}`,
        accountId: cogsAcc.id,
        accountCode: cogsAcc.code,
        accountName: cogsAcc.name,
        description: `POS Cost of Goods Sold (${params.receiptNumber})`,
        debitCents: params.cogsCents,
        creditCents: 0,
      },
      {
        id: `pos-jl-${idx++}`,
        accountId: invAcc.id,
        accountCode: invAcc.code,
        accountName: invAcc.name,
        description: `POS Inventory Deduction (${params.receiptNumber})`,
        debitCents: 0,
        creditCents: params.cogsCents,
      },
    )
  }

  return lines
}
