import { useState } from 'react'
import { Building, Lock, Play, Plus, Tag } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { usePlatform } from '../../store/PlatformContext'
import { usePos } from '../../store/PosContext'
import type { PromotionType } from '../../types/pos'
import { formatMoney, toCents } from '../../utils/money'

export function PosStoresPage() {
  const { state: platformState, notify } = usePlatform()
  const {
    posState,
    activeStore,
    activeRegister,
    setActiveStore,
    setActiveRegister,
    createStore,
    openShift,
    closeShift,
    createPromotion,
    togglePromotion,
    updateAccountingMappings,
  } = usePos()

  const [tab, setTab] = useState<'stores' | 'promotions' | 'mappings'>('stores')

  // Open/Close Shift Modals
  const [openRegId, setOpenRegId] = useState<string | null>(null)
  const [openingFloat, setOpeningFloat] = useState('500.00')
  const [closeSesId, setCloseSesId] = useState<string | null>(null)
  const [actualCount, setActualCount] = useState('1043.29')
  const [closeNotes, setCloseNotes] = useState('')

  // New Store Modal
  const [storeModal, setStoreModal] = useState(false)
  const [stCode, setStCode] = useState('STR-LON')
  const [stName, setStName] = useState('')
  const [stCity, setStCity] = useState('')

  // New Promo Modal
  const [promoModal, setPromoModal] = useState(false)
  const [pName, setPName] = useState('')
  const [pCode, setPCode] = useState('')
  const [pType, setPType] = useState<PromotionType>('Percentage')
  const [pVal, setPVal] = useState('15')

  const handleOpenShift = (e: React.FormEvent) => {
    e.preventDefault()
    if (!openRegId) return
    const res = openShift(openRegId, toCents(openingFloat))
    if (!res.ok) notify({ type: 'error', title: 'Cannot open shift', description: res.error })
    else setOpenRegId(null)
  }

  const handleCloseShift = (e: React.FormEvent) => {
    e.preventDefault()
    if (!closeSesId) return
    const res = closeShift(closeSesId, toCents(actualCount), closeNotes)
    if (!res.ok) notify({ type: 'error', title: 'Cannot close shift', description: res.error })
    else setCloseSesId(null)
  }

  const handleCreateStore = (e: React.FormEvent) => {
    e.preventDefault()
    if (!stName.trim()) return
    createStore({
      code: stCode.trim().toUpperCase(),
      name: stName.trim(),
      address: 'Commercial District',
      city: stCity.trim() || 'London, UK',
      currency: 'USD',
      defaultTaxRatePct: 8.5,
      linkedBankAccountId: 'bnk-jpm',
      active: true,
    })
    setStoreModal(false)
    setStName('')
  }

  const handleCreatePromo = (e: React.FormEvent) => {
    e.preventDefault()
    if (!pName.trim() || !pCode.trim()) return
    const res = createPromotion({
      name: pName.trim(),
      code: pCode.trim().toUpperCase(),
      type: pType,
      valuePctOrCents: pType === 'Percentage' ? Number(pVal) || 10 : toCents(pVal),
      scope: 'Order',
      minPurchaseCents: 0,
      maxDiscountCents: 50000,
      startDate: '2026-01-01',
      endDate: '2027-12-31',
      active: true,
    })
    if (!res.ok) notify({ type: 'error', title: 'Promo error', description: res.error })
    else {
      setPromoModal(false)
      setPName('')
      setPCode('')
    }
  }

  return (
    <div className="space-y-6">
      <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
        {(
          [
            { id: 'stores', label: 'Stores, Registers & Shifts' },
            { id: 'promotions', label: `Promotions & Discounts (${posState.promotions.length})` },
            { id: 'mappings', label: 'GL Accounting Mappings' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === t.id
                ? 'bg-slate-900 text-white dark:bg-emerald-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'stores' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold">Active Store:</span>
              <select value={activeStore.id} onChange={(e) => setActiveStore(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold dark:border-slate-800 dark:bg-slate-900">
                {posState.stores.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
              </select>
              <span className="font-semibold">Active Register:</span>
              <select value={activeRegister?.id} onChange={(e) => setActiveRegister(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold dark:border-slate-800 dark:bg-slate-900">
                {posState.registers.filter((r) => r.storeId === activeStore.id).map((r) => <option key={r.id} value={r.id}>{r.name} ({r.code})</option>)}
              </select>
            </div>
            <button type="button" onClick={() => setStoreModal(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Add Store
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {posState.registers.map((reg) => {
              const store = posState.stores.find((s) => s.id === reg.storeId)
              const openSes = posState.sessions.find((ses) => ses.registerId === reg.id && ses.status === 'Open')
              return (
                <Card
                  key={reg.id}
                  title={
                    <span className="flex items-center gap-2">
                      <Building className="h-4 w-4 text-emerald-600" />
                      {reg.name}
                    </span>
                  }
                  subtitle={`${store?.name ?? ''} • ${reg.code}`}
                >
                  <div className="space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span>Status:</span>
                      <Badge variant={openSes ? 'emerald' : 'neutral'}>{openSes ? 'Shift Open' : 'Closed'}</Badge>
                    </div>
                    {openSes ? (
                      <>
                        <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800">
                          <div>Cashier: <strong>{openSes.cashierName}</strong></div>
                          <div>Expected Drawer: <strong className="font-mono-num">{formatMoney(openSes.expectedCashCents)}</strong></div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setCloseSesId(openSes.id)
                            setActualCount((openSes.expectedCashCents / 100).toFixed(2))
                          }}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 font-semibold text-white dark:bg-rose-600"
                        >
                          <Lock className="h-3.5 w-3.5" /> Close &amp; Reconcile Shift
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setOpenRegId(reg.id)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 font-semibold text-white hover:bg-emerald-700"
                      >
                        <Play className="h-3.5 w-3.5" /> Open Register Shift
                      </button>
                    )}
                  </div>
                </Card>
              )
            })}
          </div>
        </div>
      )}

      {tab === 'promotions' && (
        <Card
          title="Promotions & Discount Rules"
          action={
            <button type="button" onClick={() => setPromoModal(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> New Promotion
            </button>
          }
          noPadding
        >
          <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {posState.promotions.map((p) => (
              <div key={p.id} className="flex items-center justify-between px-5 py-3.5">
                <div>
                  <div className="flex items-center gap-2 font-semibold">
                    <Tag className="h-3.5 w-3.5 text-emerald-600" />
                    {p.name}
                    <Badge variant="sky">{p.code}</Badge>
                    <Badge variant={p.active ? 'emerald' : 'neutral'}>{p.active ? 'Active' : 'Paused'}</Badge>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {p.type === 'Percentage' ? `${p.valuePctOrCents}% off` : `${formatMoney(p.valuePctOrCents)} off`} • Valid {p.startDate} to {p.endDate}
                  </div>
                </div>
                <button type="button" onClick={() => togglePromotion(p.id)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                  {p.active ? 'Disable' : 'Enable'}
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'mappings' && (
        <Card title="POS General Ledger Account Mappings" subtitle="Controls automatic double-entry posting on POS checkout, COGS & refunds">
          <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
            {(
              [
                ['salesRevenueAccountId', 'Sales Revenue Account'],
                ['taxPayableAccountId', 'Output Tax Payable Account'],
                ['cashAccountId', 'Cash Drawer / Operating Bank'],
                ['cardClearingAccountId', 'Card Settlement Clearing Account'],
                ['arAccountId', 'Accounts Receivable Control'],
                ['inventoryAccountId', 'Inventory Asset Account'],
                ['cogsAccountId', 'Cost of Goods Sold (COGS)'],
                ['salesReturnsAccountId', 'Sales Returns & Allowances'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="mb-1 block font-medium">{label}</label>
                <select
                  value={posState.accountingMappings[key]}
                  onChange={(e) => updateAccountingMappings({ [key]: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                >
                  {platformState.accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal open={!!openRegId} onClose={() => setOpenRegId(null)} title="Open Cash Register Shift">
        <form onSubmit={handleOpenShift} className="space-y-3 text-xs">
          <label className="block font-medium">Opening Cash Float ($)</label>
          <input type="number" step="0.01" required value={openingFloat} onChange={(e) => setOpeningFloat(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpenRegId(null)} className="rounded-xl border px-3 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Open Shift</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!closeSesId} onClose={() => setCloseSesId(null)} title="Close & Reconcile Cash Shift">
        <form onSubmit={handleCloseShift} className="space-y-3 text-xs">
          <label className="block font-medium">Actual Counted Cash ($)</label>
          <input type="number" step="0.01" required value={actualCount} onChange={(e) => setActualCount(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
          <input value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} placeholder="Shift close notes / variance explanation" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCloseSesId(null)} className="rounded-xl border px-3 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white dark:bg-emerald-600">Submit Reconciliation</button>
          </div>
        </form>
      </Modal>

      <Modal open={storeModal} onClose={() => setStoreModal(false)} title="Create Commerce Store">
        <form onSubmit={handleCreateStore} className="space-y-3 text-xs">
          <input required value={stCode} onChange={(e) => setStCode(e.target.value)} placeholder="Store Code" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <input required value={stName} onChange={(e) => setStName(e.target.value)} placeholder="Store Name" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <input value={stCity} onChange={(e) => setStCity(e.target.value)} placeholder="City" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setStoreModal(false)} className="rounded-xl border px-3 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Save Store</button>
          </div>
        </form>
      </Modal>

      <Modal open={promoModal} onClose={() => setPromoModal(false)} title="Create Promotion">
        <form onSubmit={handleCreatePromo} className="space-y-3 text-xs">
          <input required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Promotion Name" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <input required value={pCode} onChange={(e) => setPCode(e.target.value)} placeholder="Coupon Code (e.g. WINTER15)" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <div className="grid grid-cols-2 gap-3">
            <select value={pType} onChange={(e) => setPType(e.target.value as PromotionType)} className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
              <option value="Percentage">Percentage (%)</option>
              <option value="FixedAmount">Fixed Amount ($)</option>
            </select>
            <input type="number" required value={pVal} onChange={(e) => setPVal(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPromoModal(false)} className="rounded-xl border px-3 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Create Promotion</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
