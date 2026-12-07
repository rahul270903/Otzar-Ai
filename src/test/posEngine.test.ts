import { describe, expect, it } from 'vitest'
import { INITIAL_PLATFORM_STATE } from '../data/seedData'
import { INITIAL_POS_STATE } from '../data/posSeedData'
import {
  buildPosSaleJournalLines,
  calculateCartTotals,
  calculateWeightedAvgCost,
  evaluatePromotionDiscount,
} from '../services/posEngine'

describe('POS Commerce Engine & GL Accounting Calculations', () => {
  it('computes Weighted Average Cost accurately on stock receipts', () => {
    // 10 units @ $20.00 + 10 units @ $30.00 = 20 units @ $25.00
    expect(calculateWeightedAvgCost(10, 2000, 10, 3000)).toBe(2500)
  })

  it('calculates cart totals with line discount, order discount, loyalty redemption, and tax', () => {
    const res = calculateCartTotals(
      [
        {
          id: '1',
          productId: 'p1',
          sku: 'SKU-1',
          name: 'Terminal',
          quantity: 2,
          unitPriceCents: 10000, // $200 gross
          unitCostCents: 5000,
          discountCents: 1000, // -$10 line discount -> $190
          taxRatePct: 10,
        },
      ],
      2000, // -$20 order discount -> $170
      200, // 200 pts = -$10 loyalty -> $160 taxable -> $16 tax -> $176 total
    )
    expect(res.subtotalCents).toBe(20000)
    expect(res.lineDiscountCents).toBe(1000)
    expect(res.orderDiscountCents).toBe(2000)
    expect(res.loyaltyDiscountCents).toBe(1000)
    expect(res.taxCents).toBe(1600)
    expect(res.totalCents).toBe(17600)
    expect(res.cogsCents).toBe(10000)
  })

  it('validates promotion codes and minimum purchase thresholds', () => {
    const promo = INITIAL_POS_STATE.promotions[0] // OTZAR10, 10%, min $100
    expect(evaluatePromotionDiscount(promo, 5000).error).toBeTruthy()
    expect(evaluatePromotionDiscount(promo, 20000).discountCents).toBe(2000)
  })

  it('generates balanced double-entry GL journal lines for POS sales including COGS', () => {
    const lines = buildPosSaleJournalLines(
      INITIAL_PLATFORM_STATE.accounts,
      INITIAL_POS_STATE.accountingMappings,
      {
        receiptNumber: 'RCP-TEST-001',
        payments: [
          {
            id: 'p1',
            method: 'Cash',
            amountCents: 54329,
            reference: 'CASH-1',
            isSimulated: false,
            status: 'Authorized',
          },
        ],
        netSalesExclTaxCents: 49900,
        taxCents: 4429,
        cogsCents: 26500,
      },
    )
    const debits = lines.reduce((s, l) => s + l.debitCents, 0)
    const credits = lines.reduce((s, l) => s + l.creditCents, 0)
    expect(debits).toBe(credits)
    expect(debits).toBe(54329 + 26500)
  })
})
