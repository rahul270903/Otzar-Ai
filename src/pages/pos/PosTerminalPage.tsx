import { useMemo, useState } from 'react'
import {
  Barcode,
  CheckCircle2,
  CreditCard,
  Download,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingCart,
  Smartphone,
  Tag,
  Trash2,
  UserCheck,
  Wallet,
} from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { calculateCartTotals, evaluatePromotionDiscount } from '../../services/posEngine'
import { usePlatform } from '../../store/PlatformContext'
import { usePos } from '../../store/PosContext'
import type { POSTenderMethod, Product, Sale, SalePayment } from '../../types/pos'
import { formatMoney, toCents } from '../../utils/money'

interface CartLine {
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
}

export function PosTerminalPage() {
  const { state: platformState, notify } = usePlatform()
  const {
    posState,
    activeStore,
    activeRegister,
    activeSession,
    setActiveStore,
    getProductStock,
    completeSale,
    holdSale,
    resumeHeldSale,
  } = usePos()

  const [search, setSearch] = useState('')
  const [barcodeInput, setBarcodeInput] = useState('')
  const [category, setCategory] = useState('ALL')
  const [selectedVariantByProd, setSelectedVariantByProd] = useState<Record<string, string>>({})

  const [cart, setCart] = useState<CartLine[]>([])
  const [orderDiscountInput, setOrderDiscountInput] = useState('0.00')
  const [promoCodeInput, setPromoCodeInput] = useState('')
  const [appliedPromoCode, setAppliedPromoCode] = useState<string | undefined>(undefined)
  const [promoDiscountCents, setPromoDiscountCents] = useState(0)
  const [customerId, setCustomerId] = useState<string>('')
  const [redeemPoints, setRedeemPoints] = useState(false)
  const [notes, setNotes] = useState('')

  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const [heldModalOpen, setHeldModalOpen] = useState(false)

  // Checkout Modal State
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [tenderMode, setTenderMode] = useState<'Cash' | 'Card' | 'Digital' | 'CustomerCredit' | 'Split'>('Cash')
  const [cashTenderedInput, setCashTenderedInput] = useState('')
  const [splitCashInput, setSplitCashInput] = useState('0.00')
  const [splitCardInput, setSplitCardInput] = useState('0.00')
  const [splitDigitalInput, setSplitDigitalInput] = useState('0.00')
  const [cardAuthState, setCardAuthState] = useState<'Idle' | 'Authorizing' | 'Declined'>('Idle')
  const [completedReceipt, setCompletedReceipt] = useState<Sale | null>(null)

  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(posState.products.filter((p) => !p.archived).map((p) => p.category)))],
    [posState.products],
  )

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return posState.products.filter((p) => {
      if (p.archived || !p.active) return false
      if (category !== 'ALL' && p.category !== category) return false
      if (!q) return true
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      )
    })
  }, [posState.products, category, search])

  const selectedCustomer = platformState.customers.find((c) => c.id === customerId)
  const loyaltyAcc = posState.loyaltyAccounts.find((l) => l.customerId === customerId)
  const redeemablePoints = redeemPoints && loyaltyAcc ? Math.floor(loyaltyAcc.pointsBalance / 100) * 100 : 0

  const manualOrderDiscountCents = toCents(orderDiscountInput)
  const effectiveOrderDiscountCents = promoDiscountCents > 0 ? promoDiscountCents : manualOrderDiscountCents

  const totals = useMemo(
    () => calculateCartTotals(cart, effectiveOrderDiscountCents, redeemablePoints),
    [cart, effectiveOrderDiscountCents, redeemablePoints],
  )

  const addProductToCart = (prod: Product) => {
    const chosenVarId = selectedVariantByProd[prod.id] ?? prod.variants[0]?.id
    const variant = prod.variants.find((v) => v.id === chosenVarId)
    const unitPriceCents = prod.sellingPriceCents + (variant?.priceDeltaCents ?? 0)
    const stock = getProductStock(activeStore.id, prod.id)

    if (prod.trackInventory && !posState.allowNegativeStock && stock.availableQty <= 0) {
      notify({ type: 'error', title: 'Out of stock', description: `${prod.name} has 0 available at ${activeStore.code}.` })
      return
    }

    const sku = variant ? `${prod.sku}-${variant.skuSuffix}` : prod.sku
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === prod.id && c.variantId === variant?.id)
      if (existing) {
        if (prod.trackInventory && !posState.allowNegativeStock && existing.quantity + 1 > stock.availableQty) {
          notify({ type: 'warning', title: 'Stock limit reached', description: `Only ${stock.availableQty} available.` })
          return prev
        }
        return prev.map((c) => (c.id === existing.id ? { ...c, quantity: c.quantity + 1 } : c))
      }
      return [
        ...prev,
        {
          id: `cl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          productId: prod.id,
          variantId: variant?.id,
          variantName: variant?.name,
          sku,
          name: prod.name,
          quantity: 1,
          unitPriceCents,
          unitCostCents: stock.weightedAvgCostCents || prod.costPriceCents,
          discountCents: 0,
          taxRatePct: prod.taxRatePct,
        },
      ]
    })
  }

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const code = barcodeInput.trim().toLowerCase()
    if (!code) return
    const match = posState.products.find(
      (p) => !p.archived && p.active && (p.barcode.toLowerCase() === code || p.sku.toLowerCase() === code),
    )
    if (!match) {
      notify({ type: 'error', title: 'Barcode / SKU not found', description: barcodeInput })
      return
    }
    addProductToCart(match)
    setBarcodeInput('')
  }

  const handleApplyPromo = () => {
    const code = promoCodeInput.trim().toUpperCase()
    if (!code) return
    const promo = posState.promotions.find((p) => p.code.toUpperCase() === code)
    const res = evaluatePromotionDiscount(promo, totals.subtotalCents - totals.lineDiscountCents)
    if (res.error) {
      notify({ type: 'error', title: 'Promo invalid', description: res.error })
      return
    }
    setAppliedPromoCode(code)
    setPromoDiscountCents(res.discountCents)
    notify({ type: 'success', title: `Promo ${code} applied`, description: `Discount: ${formatMoney(res.discountCents, activeStore.currency)}` })
  }

  const handleHoldCurrentSale = () => {
    if (cart.length === 0) return
    holdSale({
      storeId: activeStore.id,
      registerId: activeRegister.id,
      sessionId: activeSession?.id,
      cashierId: 'active',
      cashierName: 'Operator',
      customerId: customerId || undefined,
      customerName: selectedCustomer?.name ?? 'Walk-In Customer',
      currency: activeStore.currency,
      items: totals.items,
      subtotalCents: totals.subtotalCents,
      lineDiscountCents: totals.lineDiscountCents,
      orderDiscountCents: totals.orderDiscountCents,
      loyaltyDiscountCents: totals.loyaltyDiscountCents,
      taxCents: totals.taxCents,
      totalCents: totals.totalCents,
      cogsCents: totals.cogsCents,
      payments: [],
      promoCode: appliedPromoCode,
      loyaltyPointsEarned: 0,
      loyaltyPointsRedeemed: redeemablePoints,
      notes,
    })
    setCart([])
    setNotes('')
    setAppliedPromoCode(undefined)
    setPromoDiscountCents(0)
  }

  const handleResumeHeld = (heldId: string) => {
    const held = resumeHeldSale(heldId)
    if (!held) return
    setCart(
      held.items.map((i) => ({
        id: i.id,
        productId: i.productId,
        variantId: i.variantId,
        variantName: i.variantName,
        sku: i.sku,
        name: i.name,
        quantity: i.quantity,
        unitPriceCents: i.unitPriceCents,
        unitCostCents: i.unitCostCents,
        discountCents: i.discountCents,
        taxRatePct: i.taxRatePct,
      })),
    )
    setCustomerId(held.customerId ?? '')
    setNotes(held.notes ?? '')
    setHeldModalOpen(false)
  }

  const openCheckoutModal = () => {
    setTenderMode('Cash')
    setCashTenderedInput((totals.totalCents / 100).toFixed(2))
    setSplitCashInput((totals.totalCents / 100).toFixed(2))
    setSplitCardInput('0.00')
    setSplitDigitalInput('0.00')
    setCardAuthState('Idle')
    setCheckoutOpen(true)
  }

  const cashTenderedCents = toCents(cashTenderedInput)
  const cashChangeCents = Math.max(0, cashTenderedCents - totals.totalCents)

  const handleFinalizeCheckout = (simulateDecline = false) => {
    if (simulateDecline) {
      setCardAuthState('Declined')
      notify({ type: 'error', title: 'Simulated Card Declined', description: 'Issuer declined simulated authorization.' })
      return
    }

    const payments: SalePayment[] = []
    if (tenderMode === 'Cash') {
      if (cashTenderedCents < totals.totalCents) {
        notify({ type: 'error', title: 'Underpayment', description: 'Cash tendered must cover the grand total.' })
        return
      }
      payments.push({
        id: `pay-${Date.now()}`,
        method: 'Cash',
        amountCents: totals.totalCents,
        tenderedCents: cashTenderedCents,
        changeCents: cashChangeCents,
        reference: `CASH-${Date.now().toString().slice(-5)}`,
        isSimulated: false,
        status: 'Authorized',
      })
    } else if (tenderMode === 'Card' || tenderMode === 'Digital') {
      payments.push({
        id: `pay-${Date.now()}`,
        method: tenderMode,
        amountCents: totals.totalCents,
        reference: `SIM-${tenderMode.toUpperCase()}-${Date.now().toString().slice(-5)}`,
        isSimulated: true,
        status: 'Authorized',
      })
    } else if (tenderMode === 'CustomerCredit') {
      if (!selectedCustomer) {
        notify({ type: 'error', title: 'Customer Required', description: 'Select an AR customer for credit sales.' })
        return
      }
      payments.push({
        id: `pay-${Date.now()}`,
        method: 'CustomerCredit',
        amountCents: totals.totalCents,
        reference: `AR-POS-${Date.now().toString().slice(-5)}`,
        isSimulated: false,
        status: 'PendingAR',
      })
    } else {
      const c = toCents(splitCashInput)
      const k = toCents(splitCardInput)
      const d = toCents(splitDigitalInput)
      if (c + k + d !== totals.totalCents) {
        notify({ type: 'error', title: 'Split Mismatch', description: 'Split tenders must sum exactly to grand total.' })
        return
      }
      const addSplit = (method: POSTenderMethod, amt: number) => {
        if (amt > 0) {
          payments.push({
            id: `pay-${method}-${Date.now()}`,
            method,
            amountCents: amt,
            reference: `SPL-${method.toUpperCase()}-${Date.now().toString().slice(-4)}`,
            isSimulated: method !== 'Cash',
            status: 'Authorized',
          })
        }
      }
      addSplit('Cash', c)
      addSplit('Card', k)
      addSplit('Digital', d)
    }

    const res = completeSale({
      items: totals.items,
      subtotalCents: totals.subtotalCents,
      lineDiscountCents: totals.lineDiscountCents,
      orderDiscountCents: totals.orderDiscountCents,
      loyaltyDiscountCents: totals.loyaltyDiscountCents,
      taxCents: totals.taxCents,
      totalCents: totals.totalCents,
      cogsCents: totals.cogsCents,
      payments,
      customerId: customerId || undefined,
      customerName: selectedCustomer?.name ?? 'Walk-In Customer',
      promoCode: appliedPromoCode,
      loyaltyPointsRedeemed: redeemablePoints,
      notes,
    })

    if (!res.ok || !res.sale) {
      notify({ type: 'error', title: 'Checkout blocked', description: res.error })
      return
    }

    setCompletedReceipt(res.sale)
    setCheckoutOpen(false)
    setCart([])
    setNotes('')
    setOrderDiscountInput('0.00')
    setAppliedPromoCode(undefined)
    setPromoDiscountCents(0)
    setRedeemPoints(false)
  }

  const downloadReceiptTxt = (sale: Sale) => {
    const lines = [
      `OTZAR Ai COMMERCE RECEIPT`,
      `Receipt: ${sale.receiptNumber}`,
      `Store: ${activeStore.name} (${activeStore.code})`,
      `Date: ${sale.timestamp.slice(0, 19).replace('T', ' ')}`,
      `Customer: ${sale.customerName}`,
      `----------------------------------------`,
      ...sale.items.map(
        (i) => `${i.quantity}x ${i.name} (${i.sku})  ${formatMoney(i.lineTotalCents, sale.currency)}`,
      ),
      `----------------------------------------`,
      `Subtotal: ${formatMoney(sale.subtotalCents, sale.currency)}`,
      `Discounts: -${formatMoney(sale.lineDiscountCents + sale.orderDiscountCents + sale.loyaltyDiscountCents, sale.currency)}`,
      `Tax: ${formatMoney(sale.taxCents, sale.currency)}`,
      `GRAND TOTAL: ${formatMoney(sale.totalCents, sale.currency)}`,
      `Tenders: ${sale.payments.map((p) => `${p.method} ${formatMoney(p.amountCents, sale.currency)}`).join(', ')}`,
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${sale.receiptNumber}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      {/* Top Register Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant={activeSession ? 'emerald' : 'rose'}>
            {activeSession ? `Shift Open • ${activeRegister?.code}` : 'Register Closed'}
          </Badge>
          <select
            value={activeStore.id}
            onChange={(e) => setActiveStore(e.target.value)}
            aria-label="Select retail store"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {posState.stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.currency})
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          {posState.heldSales.length > 0 && (
            <button
              type="button"
              onClick={() => setHeldModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
            >
              <PlayCircle className="h-3.5 w-3.5" /> Held Sales ({posState.heldSales.length})
            </button>
          )}
        </div>
      </div>

      {/* Main Split POS Layout */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* LEFT: Product Grid & Barcode */}
        <div className="space-y-4 xl:col-span-7">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="relative">
              <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products by name, SKU..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-800 dark:bg-slate-900"
              />
            </div>
            <form onSubmit={handleBarcodeSubmit} className="relative flex gap-2">
              <div className="relative flex-1">
                <Barcode className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  placeholder="Scan barcode / SKU + Enter"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-800 dark:bg-slate-900"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
              >
                Add
              </button>
            </form>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  category === cat
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleProducts.map((prod) => {
              const stock = getProductStock(activeStore.id, prod.id)
              const selectedVarId = selectedVariantByProd[prod.id] ?? prod.variants[0]?.id
              const variant = prod.variants.find((v) => v.id === selectedVarId)
              const priceCents = prod.sellingPriceCents + (variant?.priceDeltaCents ?? 0)
              const lowStock = prod.trackInventory && stock.availableQty <= prod.reorderThreshold

              return (
                <div
                  key={prod.id}
                  className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs transition-all hover:border-emerald-400/60 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <img
                      src={prod.imageUrl}
                      alt={prod.name}
                      className="h-28 w-full object-cover"
                    />
                    <div className="p-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          {prod.sku}
                        </span>
                        <Badge variant={!prod.trackInventory ? 'sky' : lowStock ? 'amber' : 'emerald'}>
                          {prod.trackInventory ? `${stock.availableQty} in stock` : 'Unlimited'}
                        </Badge>
                      </div>
                      <h3 className="mt-1 line-clamp-1 text-xs font-bold text-slate-900 dark:text-white">
                        {prod.name}
                      </h3>
                      {prod.variants.length > 1 && (
                        <select
                          value={selectedVarId}
                          onChange={(e) =>
                            setSelectedVariantByProd((prev) => ({ ...prev, [prod.id]: e.target.value }))
                          }
                          aria-label={`Variant for ${prod.name}`}
                          className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                        >
                          {prod.variants.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name} {v.priceDeltaCents > 0 ? `(+${formatMoney(v.priceDeltaCents)})` : ''}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2.5 dark:border-slate-800">
                    <span className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                      {formatMoney(priceCents, activeStore.currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => addProductToCart(prod)}
                      aria-label={`Add ${prod.name}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 active:scale-95"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* RIGHT: Shopping Cart & Checkout */}
        <div className="xl:col-span-5">
          <Card
            title={
              <span className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-emerald-600" />
                Active Cart ({cart.reduce((s, c) => s + c.quantity, 0)} items)
              </span>
            }
            action={
              cart.length > 0 && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={handleHoldCurrentSale}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <PauseCircle className="h-3.5 w-3.5" /> Hold
                  </button>
                  <button
                    type="button"
                    onClick={() => setClearConfirmOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Clear
                  </button>
                </div>
              )
            }
          >
            <div className="space-y-4 text-xs">
              {/* Customer & Loyalty */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="flex items-center gap-2">
                  <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                  <select
                    value={customerId}
                    onChange={(e) => {
                      setCustomerId(e.target.value)
                      setRedeemPoints(false)
                    }}
                    aria-label="Select POS customer"
                    className="flex-1 bg-transparent font-medium focus:outline-none"
                  >
                    <option value="" className="dark:bg-slate-900">Walk-In Customer</option>
                    {platformState.customers.map((c) => (
                      <option key={c.id} value={c.id} className="dark:bg-slate-900">
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>
                {loyaltyAcc && (
                  <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-2 text-[11px] dark:border-slate-700">
                    <span>
                      Loyalty: <strong>{loyaltyAcc.pointsBalance} pts</strong> ({loyaltyAcc.tier})
                    </span>
                    {loyaltyAcc.pointsBalance >= 100 && (
                      <label className="flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                        <input
                          type="checkbox"
                          checked={redeemPoints}
                          onChange={(e) => setRedeemPoints(e.target.checked)}
                        />
                        Redeem pts
                      </label>
                    )}
                  </div>
                )}
              </div>

              {/* Cart Items */}
              {cart.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-slate-400 dark:border-slate-800">
                  Select products or scan a barcode to start a sale.
                </div>
              ) : (
                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {cart.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-2.5 dark:border-slate-800"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-slate-900 dark:text-white">{item.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {item.sku} • {formatMoney(item.unitPriceCents, activeStore.currency)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev
                                .map((c) => (c.id === item.id ? { ...c, quantity: c.quantity - 1 } : c))
                                .filter((c) => c.quantity > 0),
                            )
                          }
                          className="h-7 w-7 rounded-lg border border-slate-200 font-bold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          -
                        </button>
                        <span className="w-6 text-center font-mono-num font-bold">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((c) => (c.id === item.id ? { ...c, quantity: c.quantity + 1 } : c)),
                            )
                          }
                          className="h-7 w-7 rounded-lg border border-slate-200 font-bold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCart((prev) => prev.filter((c) => c.id !== item.id))}
                        className="text-slate-400 hover:text-rose-500"
                        aria-label={`Remove ${item.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Promo & Order Discount */}
              <div className="grid grid-cols-2 gap-2">
                <div className="flex gap-1">
                  <input
                    value={promoCodeInput}
                    onChange={(e) => setPromoCodeInput(e.target.value)}
                    placeholder="Promo (OTZAR10)"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <Tag className="h-3.5 w-3.5" />
                  </button>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={orderDiscountInput}
                  onChange={(e) => {
                    setOrderDiscountInput(e.target.value)
                    setAppliedPromoCode(undefined)
                    setPromoDiscountCents(0)
                  }}
                  placeholder="Order Discount $"
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-right font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Order notes / delivery memo..."
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />

              {/* Totals Summary */}
              <div className="space-y-1.5 rounded-xl bg-[#0A1628] p-4 text-slate-200">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Subtotal</span>
                  <span className="font-mono-num">{formatMoney(totals.subtotalCents, activeStore.currency)}</span>
                </div>
                {(totals.lineDiscountCents + totals.orderDiscountCents + totals.loyaltyDiscountCents) > 0 && (
                  <div className="flex justify-between text-[11px] text-emerald-400">
                    <span>Discounts {appliedPromoCode ? `(${appliedPromoCode})` : ''}</span>
                    <span className="font-mono-num">
                      -{formatMoney(totals.lineDiscountCents + totals.orderDiscountCents + totals.loyaltyDiscountCents, activeStore.currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Tax</span>
                  <span className="font-mono-num">{formatMoney(totals.taxCents, activeStore.currency)}</span>
                </div>
                <div className="flex justify-between border-t border-white/10 pt-2 text-base font-bold text-white">
                  <span>Grand Total</span>
                  <span className="font-mono-num">{formatMoney(totals.totalCents, activeStore.currency)}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={cart.length === 0 || !activeSession}
                onClick={openCheckoutModal}
                className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40"
              >
                {activeSession ? `Checkout • ${formatMoney(totals.totalCents, activeStore.currency)}` : 'Open Register Shift to Checkout'}
              </button>
            </div>
          </Card>
        </div>
      </div>

      {/* Checkout Modal */}
      <Modal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title="POS Checkout & Settlement"
        subtitle={`Grand Total: ${formatMoney(totals.totalCents, activeStore.currency)} • Card & Digital rails are simulated`}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-5 gap-1.5">
            {(
              [
                { key: 'Cash', label: 'Cash', icon: Wallet },
                { key: 'Card', label: 'Card (Sim)', icon: CreditCard },
                { key: 'Digital', label: 'Digital (Sim)', icon: Smartphone },
                { key: 'Split', label: 'Split', icon: RotateCcw },
                { key: 'CustomerCredit', label: 'AR Credit', icon: UserCheck },
              ] as const
            ).map((m) => {
              const Icon = m.icon
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => {
                    setTenderMode(m.key)
                    setCardAuthState('Idle')
                  }}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] font-semibold ${
                    tenderMode === m.key
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {m.label}
                </button>
              )
            })}
          </div>

          {tenderMode === 'Cash' && (
            <div className="space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
              <div className="flex items-center justify-between">
                <label className="font-medium">Cash Tendered ({activeStore.currency})</label>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setCashTenderedInput((totals.totalCents / 100).toFixed(2))}
                    className="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    Exact
                  </button>
                  {[50, 100, 200, 500].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCashTenderedInput(amt.toFixed(2))}
                      className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-700"
                    >
                      ${amt}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="number"
                step="0.01"
                value={cashTenderedInput}
                onChange={(e) => setCashTenderedInput(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm font-bold dark:border-slate-700 dark:bg-slate-900"
              />
              <div className="flex justify-between pt-1">
                <span>Change Due:</span>
                <strong className="font-mono-num text-emerald-600">{formatMoney(cashChangeCents, activeStore.currency)}</strong>
              </div>
            </div>
          )}

          {(tenderMode === 'Card' || tenderMode === 'Digital') && (
            <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-900 dark:bg-sky-950/30">
              <div className="font-semibold">Simulated {tenderMode} Terminal Authorization</div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                No real payment gateway is connected. Choose an authorization outcome below:
              </p>
              {cardAuthState === 'Declined' && (
                <Badge variant="rose">Last attempt declined by simulated issuer</Badge>
              )}
            </div>
          )}

          {tenderMode === 'Split' && (
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
              <div>
                <label className="mb-1 block font-medium">Cash</label>
                <input type="number" step="0.01" value={splitCashInput} onChange={(e) => setSplitCashInput(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono-num dark:border-slate-700 dark:bg-slate-900" />
              </div>
              <div>
                <label className="mb-1 block font-medium">Card (Sim)</label>
                <input type="number" step="0.01" value={splitCardInput} onChange={(e) => setSplitCardInput(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono-num dark:border-slate-700 dark:bg-slate-900" />
              </div>
              <div>
                <label className="mb-1 block font-medium">Digital (Sim)</label>
                <input type="number" step="0.01" value={splitDigitalInput} onChange={(e) => setSplitDigitalInput(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono-num dark:border-slate-700 dark:bg-slate-900" />
              </div>
            </div>
          )}

          {tenderMode === 'CustomerCredit' && (
            <div className="rounded-xl bg-amber-50 p-4 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              {selectedCustomer
                ? `Posts an Accounts Receivable invoice to ${selectedCustomer.name} (${selectedCustomer.code}).`
                : 'Please select a customer in the cart before using AR Credit.'}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            {(tenderMode === 'Card' || tenderMode === 'Digital') && (
              <button
                type="button"
                onClick={() => handleFinalizeCheckout(true)}
                className="rounded-xl border border-rose-200 px-3 py-2 font-semibold text-rose-600 hover:bg-rose-50"
              >
                Simulate Decline
              </button>
            )}
            <button
              type="button"
              onClick={() => handleFinalizeCheckout(false)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-4 w-4" /> Complete Sale &amp; Print Receipt
            </button>
          </div>
        </div>
      </Modal>

      {/* Receipt Modal */}
      <Modal
        open={!!completedReceipt}
        onClose={() => setCompletedReceipt(null)}
        title={`Receipt ${completedReceipt?.receiptNumber ?? ''}`}
        subtitle="Posted to General Ledger, Inventory & KESAFOR Treasury"
      >
        {completedReceipt && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono-num dark:border-slate-800 dark:bg-slate-800/50">
              <div className="text-center font-bold">{activeStore.name}</div>
              <div className="text-center text-[11px] text-slate-500">{completedReceipt.receiptNumber} • {completedReceipt.date}</div>
              <div className="my-3 divide-y divide-slate-200 border-y border-slate-200 py-2 dark:divide-slate-700 dark:border-slate-700">
                {completedReceipt.items.map((i) => (
                  <div key={i.id} className="flex justify-between py-1">
                    <span>{i.quantity}x {i.name}</span>
                    <span>{formatMoney(i.lineTotalCents, completedReceipt.currency)}</span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between font-bold text-sm">
                <span>Total Paid</span>
                <span>{formatMoney(completedReceipt.totalCents, completedReceipt.currency)}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => downloadReceiptTxt(completedReceipt)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" /> Download Receipt
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 font-semibold text-white dark:bg-emerald-600"
              >
                <Printer className="h-3.5 w-3.5" /> Print
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Clear Cart Confirmation */}
      <Modal open={clearConfirmOpen} onClose={() => setClearConfirmOpen(false)} title="Clear Active Cart?">
        <div className="space-y-4 text-xs">
          <p className="text-slate-600 dark:text-slate-300">Remove all items and discounts from the current cart?</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setClearConfirmOpen(false)} className="rounded-xl border border-slate-200 px-3 py-2">Cancel</button>
            <button
              type="button"
              onClick={() => {
                setCart([])
                setClearConfirmOpen(false)
              }}
              className="rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white"
            >
              Clear Cart
            </button>
          </div>
        </div>
      </Modal>

      {/* Held Sales Modal */}
      <Modal open={heldModalOpen} onClose={() => setHeldModalOpen(false)} title="Resume Held Sale">
        <div className="space-y-2 text-xs">
          {posState.heldSales.map((h) => (
            <div key={h.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <div>
                <div className="font-semibold">{h.receiptNumber} • {h.customerName}</div>
                <div className="text-[11px] text-slate-500">{h.items.length} item(s) • {formatMoney(h.totalCents, h.currency)}</div>
              </div>
              <button
                type="button"
                onClick={() => handleResumeHeld(h.id)}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"
              >
                Resume
              </button>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  )
}
