import type { CurrencyCode } from './financial'

export type TaxCategory = 'Standard' | 'Reduced' | 'ZeroRated' | 'Exempt'
export type UnitOfMeasure = 'Unit' | 'Box' | 'License' | 'Hour' | 'Kg'

export interface ProductVariant {
  id: string
  name: string
  skuSuffix: string
  priceDeltaCents: number
}

export interface Product {
  id: string
  sku: string
  barcode: string
  name: string
  description: string
  imageUrl: string
  category: string
  subcategory: string
  variants: ProductVariant[]
  unitOfMeasure: UnitOfMeasure
  sellingPriceCents: number
  costPriceCents: number
  taxCategory: TaxCategory
  taxRatePct: number
  trackInventory: boolean
  reorderThreshold: number
  active: boolean
  archived: boolean
  createdAt: string
}

export interface Store {
  id: string
  code: string
  name: string
  address: string
  city: string
  currency: CurrencyCode
  defaultTaxRatePct: number
  linkedBankAccountId: string
  active: boolean
}

export interface Register {
  id: string
  storeId: string
  code: string
  name: string
  assignedCashierId?: string
  status: 'Open' | 'Closed'
}

export interface POSSession {
  id: string
  storeId: string
  registerId: string
  cashierId: string
  cashierName: string
  openedAt: string
  closedAt?: string
  openingCashCents: number
  cashSalesCents: number
  cashRefundsCents: number
  cashDropsCents: number
  pettyCashCents: number
  expectedCashCents: number
  actualCashCountCents?: number
  varianceCents?: number
  status: 'Open' | 'Closed'
  notes?: string
}

export interface InventoryLocation {
  id: string
  storeId: string
  productId: string
  onHandQty: number
  reservedQty: number
  weightedAvgCostCents: number
}

export type StockMovementType =
  | 'PurchaseReceipt'
  | 'SaleDeduction'
  | 'ReturnRestock'
  | 'TransferIn'
  | 'TransferOut'
  | 'Adjustment'

export interface StockMovement {
  id: string
  storeId: string
  productId: string
  type: StockMovementType
  quantityDelta: number
  unitCostCents: number
  reference: string
  reason: string
  actorName: string
  timestamp: string
}

export type PromotionType = 'Percentage' | 'FixedAmount' | 'BOGO'

export interface Promotion {
  id: string
  name: string
  code: string
  type: PromotionType
  valuePctOrCents: number
  scope: 'Order' | 'Category' | 'Product'
  targetCategoryOrProduct?: string
  minPurchaseCents: number
  maxDiscountCents: number
  startDate: string
  endDate: string
  active: boolean
}

export interface LoyaltyAccount {
  customerId: string
  pointsBalance: number
  lifetimeSpendCents: number
  tier: 'Standard' | 'Silver' | 'Gold' | 'Platinum'
}

export interface LoyaltyTransaction {
  id: string
  customerId: string
  pointsDelta: number
  type: 'Earn' | 'Redeem' | 'Adjustment'
  reference: string
  timestamp: string
}

export type POSTenderMethod = 'Cash' | 'Card' | 'Digital' | 'CustomerCredit'

export interface SaleItem {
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
  taxCents: number
  lineTotalCents: number
}

export interface SalePayment {
  id: string
  method: POSTenderMethod
  amountCents: number
  tenderedCents?: number
  changeCents?: number
  reference: string
  isSimulated: boolean
  status: 'Authorized' | 'PendingAR'
}

export type SaleStatus = 'Completed' | 'Held' | 'Voided' | 'PartiallyRefunded' | 'Refunded'

export interface Sale {
  id: string
  receiptNumber: string
  storeId: string
  registerId: string
  sessionId?: string
  cashierId: string
  cashierName: string
  customerId?: string
  customerName: string
  date: string
  timestamp: string
  currency: CurrencyCode
  items: SaleItem[]
  subtotalCents: number
  lineDiscountCents: number
  orderDiscountCents: number
  loyaltyDiscountCents: number
  taxCents: number
  totalCents: number
  cogsCents: number
  payments: SalePayment[]
  promoCode?: string
  loyaltyPointsEarned: number
  loyaltyPointsRedeemed: number
  notes?: string
  status: SaleStatus
  journalEntryId?: string
  arInvoiceId?: string
  voidReason?: string
}

export interface ReturnItem {
  saleItemId: string
  productId: string
  name: string
  quantity: number
  refundAmountCents: number
  restock: boolean
}

export interface Refund {
  id: string
  refundNumber: string
  saleId: string
  receiptNumber: string
  storeId: string
  cashierName: string
  timestamp: string
  method: 'Cash' | 'Card' | 'Digital' | 'ARCredit'
  reason: string
  items: ReturnItem[]
  totalRefundCents: number
  journalEntryId?: string
}

export interface CashMovement {
  id: string
  storeId: string
  registerId: string
  sessionId: string
  type: 'OpeningFloat' | 'CashSale' | 'CashRefund' | 'CashDrop' | 'PettyCash' | 'ShiftCloseVariance'
  amountCents: number
  reason: string
  actorName: string
  timestamp: string
}

export interface POSAccountingMappings {
  salesRevenueAccountId: string
  salesDiscountAccountId: string
  taxPayableAccountId: string
  cashAccountId: string
  cardClearingAccountId: string
  digitalClearingAccountId: string
  arAccountId: string
  inventoryAccountId: string
  cogsAccountId: string
  salesReturnsAccountId: string
}

export interface POSState {
  activeStoreId: string
  activeRegisterId: string
  allowNegativeStock: boolean
  stores: Store[]
  registers: Register[]
  sessions: POSSession[]
  products: Product[]
  inventory: InventoryLocation[]
  stockMovements: StockMovement[]
  promotions: Promotion[]
  loyaltyAccounts: LoyaltyAccount[]
  loyaltyTransactions: LoyaltyTransaction[]
  sales: Sale[]
  heldSales: Sale[]
  refunds: Refund[]
  cashMovements: CashMovement[]
  accountingMappings: POSAccountingMappings
}
