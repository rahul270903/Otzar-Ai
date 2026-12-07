import { useMemo, useState } from 'react'
import { Archive, Edit3, Plus, Search } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { usePlatform } from '../../store/PlatformContext'
import { usePos } from '../../store/PosContext'
import type { Product, TaxCategory, UnitOfMeasure } from '../../types/pos'
import { formatMoney, fromCents, toCents } from '../../utils/money'

const PAGE_SIZE = 6

export function PosProductsPage() {
  const { notify } = usePlatform()
  const { posState, activeStore, getProductStock, createProduct, updateProduct, archiveProduct } = usePos()

  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ARCHIVED' | 'ALL'>('ACTIVE')
  const [sortKey, setSortKey] = useState<'name' | 'price' | 'sku'>('name')
  const [page, setPage] = useState(1)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingProd, setEditingProd] = useState<Product | null>(null)
  const [detailProd, setDetailProd] = useState<Product | null>(null)

  const [sku, setSku] = useState('')
  const [barcode, setBarcode] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('Hardware')
  const [subcategory, setSubcategory] = useState('Terminals')
  const [uom, setUom] = useState<UnitOfMeasure>('Unit')
  const [sellingPrice, setSellingPrice] = useState('99.00')
  const [costPrice, setCostPrice] = useState('45.00')
  const [taxCategory, setTaxCategory] = useState<TaxCategory>('Standard')
  const [taxRate, setTaxRate] = useState('8.875')
  const [trackInventory, setTrackInventory] = useState(true)
  const [reorderThreshold, setReorderThreshold] = useState('5')

  const categories = ['ALL', ...Array.from(new Set(posState.products.map((p) => p.category)))]

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return posState.products
      .filter((p) => {
        if (statusFilter === 'ACTIVE' && p.archived) return false
        if (statusFilter === 'ARCHIVED' && !p.archived) return false
        if (catFilter !== 'ALL' && p.category !== catFilter) return false
        if (!q) return true
        return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode.includes(q)
      })
      .sort((a, b) =>
        sortKey === 'price'
          ? b.sellingPriceCents - a.sellingPriceCents
          : sortKey === 'sku'
            ? a.sku.localeCompare(b.sku)
            : a.name.localeCompare(b.name),
      )
  }, [posState.products, statusFilter, catFilter, search, sortKey])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  const openCreate = () => {
    setEditingProd(null)
    setSku(`OTZ-SKU-${100 + posState.products.length}`)
    setBarcode(`89010010${100 + posState.products.length}`)
    setName('')
    setDescription('')
    setCategory('Hardware')
    setSubcategory('General')
    setUom('Unit')
    setSellingPrice('149.00')
    setCostPrice('75.00')
    setTaxCategory('Standard')
    setTaxRate('8.875')
    setTrackInventory(true)
    setReorderThreshold('5')
    setModalOpen(true)
  }

  const openEdit = (p: Product) => {
    setEditingProd(p)
    setSku(p.sku)
    setBarcode(p.barcode)
    setName(p.name)
    setDescription(p.description)
    setCategory(p.category)
    setSubcategory(p.subcategory)
    setUom(p.unitOfMeasure)
    setSellingPrice(fromCents(p.sellingPriceCents).toFixed(2))
    setCostPrice(fromCents(p.costPriceCents).toFixed(2))
    setTaxCategory(p.taxCategory)
    setTaxRate(String(p.taxRatePct))
    setTrackInventory(p.trackInventory)
    setReorderThreshold(String(p.reorderThreshold))
    setModalOpen(true)
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !sku.trim()) return
    const payload = {
      sku: sku.trim(),
      barcode: barcode.trim(),
      name: name.trim(),
      description: description.trim() || name.trim(),
      imageUrl: editingProd?.imageUrl ?? posState.products[0].imageUrl,
      category: category.trim(),
      subcategory: subcategory.trim(),
      variants: editingProd?.variants ?? [{ id: `var-${Date.now()}`, name: 'Standard', skuSuffix: 'STD', priceDeltaCents: 0 }],
      unitOfMeasure: uom,
      sellingPriceCents: toCents(sellingPrice),
      costPriceCents: toCents(costPrice),
      taxCategory,
      taxRatePct: Number(taxRate) || 0,
      trackInventory,
      reorderThreshold: Number(reorderThreshold) || 0,
      active: true,
    }
    const res = editingProd ? updateProduct(editingProd.id, payload) : createProduct(payload)
    if (!res.ok) {
      notify({ type: 'error', title: 'Validation error', description: res.error })
      return
    }
    setModalOpen(false)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative min-w-[220px]">
            <Search className="absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder="Search SKU, barcode, or product..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-8 dark:border-slate-800 dark:bg-slate-900"
            />
          </div>
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'ACTIVE' | 'ARCHIVED' | 'ALL')} className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
            <option value="ACTIVE">Active Catalog</option>
            <option value="ARCHIVED">Archived</option>
            <option value="ALL">All Products</option>
          </select>
          <select value={sortKey} onChange={(e) => setSortKey(e.target.value as 'name' | 'price' | 'sku')} className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
            <option value="name">Sort: Name</option>
            <option value="price">Sort: Price</option>
            <option value="sku">Sort: SKU</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
        >
          <Plus className="h-3.5 w-3.5" /> New Product
        </button>
      </div>

      <Card title={`Products & Catalog (${filtered.length})`} subtitle={`Store stock shown for ${activeStore.name}`} noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-5 py-3">SKU / Barcode</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">Selling Price</th>
                <th className="px-4 py-3 text-right">Cost (WAC)</th>
                <th className="px-4 py-3 text-right">Stock</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginated.map((p) => {
                const stock = getProductStock(activeStore.id, p.id)
                return (
                  <tr
                    key={p.id}
                    onClick={() => setDetailProd(p)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-5 py-3">
                      <div className="font-mono-num font-semibold">{p.sku}</div>
                      <div className="text-[11px] text-slate-400">{p.barcode}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold">{p.name}</td>
                    <td className="px-4 py-3">{p.category}</td>
                    <td className="px-4 py-3 text-right font-mono-num font-bold">{formatMoney(p.sellingPriceCents)}</td>
                    <td className="px-4 py-3 text-right font-mono-num text-slate-500">{formatMoney(p.costPriceCents)}</td>
                    <td className="px-4 py-3 text-right font-mono-num">{p.trackInventory ? stock.onHandQty : '∞'}</td>
                    <td className="px-4 py-3">
                      <Badge variant={p.archived ? 'neutral' : 'emerald'}>{p.archived ? 'Archived' : 'Active'}</Badge>
                    </td>
                    <td className="px-5 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex gap-1.5">
                        <button type="button" onClick={() => openEdit(p)} className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800" title="Edit product">
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => archiveProduct(p.id)} className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800" title="Archive/Restore">
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs dark:border-slate-800">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700">Prev</button>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700">Next</button>
            </div>
          </div>
        )}
      </Card>

      {/* Create/Edit Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingProd ? `Edit ${editingProd.sku}` : 'Create Catalog Product'} maxWidth="max-w-xl">
        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium">SKU *</label>
              <input required value={sku} onChange={(e) => setSku(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Barcode</label>
              <input value={barcode} onChange={(e) => setBarcode(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-medium">Product Name *</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. OTZAR NFC Reader Dock" className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Category</label>
              <input value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Unit of Measure</label>
              <select value={uom} onChange={(e) => setUom(e.target.value as UnitOfMeasure)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <option value="Unit">Unit</option>
                <option value="Box">Box</option>
                <option value="License">License</option>
                <option value="Hour">Hour</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Selling Price ($)</label>
              <input type="number" step="0.01" required value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Cost Price ($)</label>
              <input type="number" step="0.01" required value={costPrice} onChange={(e) => setCostPrice(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Tax Rate (%)</label>
              <input type="number" step="0.001" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block font-medium">Reorder Threshold</label>
              <input type="number" value={reorderThreshold} onChange={(e) => setReorderThreshold(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono-num dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>
          <label className="flex items-center gap-2 pt-1 font-medium">
            <input type="checkbox" checked={trackInventory} onChange={(e) => setTrackInventory(e.target.checked)} />
            Track Inventory &amp; COGS at Store Locations
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Save Product</button>
          </div>
        </form>
      </Modal>

      {/* Product Detail Modal */}
      <Modal open={!!detailProd} onClose={() => setDetailProd(null)} title={detailProd?.name ?? ''} subtitle={detailProd ? `${detailProd.sku} • ${detailProd.category}` : ''}>
        {detailProd && (
          <div className="space-y-3 text-xs">
            <p className="text-slate-600 dark:text-slate-300">{detailProd.description}</p>
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              <div>Selling Price: <strong>{formatMoney(detailProd.sellingPriceCents)}</strong></div>
              <div>Cost Price: <strong>{formatMoney(detailProd.costPriceCents)}</strong></div>
              <div>Tax: <strong>{detailProd.taxCategory} ({detailProd.taxRatePct}%)</strong></div>
              <div>Reorder Level: <strong>{detailProd.reorderThreshold}</strong></div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
