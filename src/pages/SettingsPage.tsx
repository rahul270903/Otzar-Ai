import { useState } from 'react'
import { RotateCcw, Save } from 'lucide-react'
import { usePlatform } from '../store/PlatformContext'
import type { Company, CurrencyCode } from '../types/financial'
import { Card } from '../components/ui/Card'

function CompanyProfileForm({
  activeCompany,
  updateCompany,
}: {
  activeCompany: Company
  updateCompany: (patch: Partial<Company>) => void
}) {
  const [name, setName] = useState(activeCompany.name)
  const [legalName, setLegalName] = useState(activeCompany.legalName)
  const [taxId, setTaxId] = useState(activeCompany.taxId)
  const [country, setCountry] = useState(activeCompany.country)
  const [industry, setIndustry] = useState(activeCompany.industry)
  const [address, setAddress] = useState(activeCompany.address)

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    updateCompany({ name, legalName, taxId, country, industry, address })
  }

  return (
    <Card title="Company Profile" subtitle="Active legal entity configuration" className="lg:col-span-2">
      <form onSubmit={handleSave} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-medium">Display Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Legal Entity Name</label>
            <input value={legalName} onChange={(e) => setLegalName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Tax / EIN / VAT ID</label>
            <input value={taxId} onChange={(e) => setTaxId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Country</label>
            <input value={country} onChange={(e) => setCountry(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Industry</label>
            <input value={industry} onChange={(e) => setIndustry(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          </div>
          <div>
            <label className="mb-1 block font-medium">Base Currency</label>
            <input disabled value={activeCompany.baseCurrency} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-500 dark:border-slate-700 dark:bg-slate-800/50" />
          </div>
        </div>
        <div>
          <label className="mb-1 block font-medium">Registered Address</label>
          <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700"
          >
            <Save className="h-3.5 w-3.5" /> Save Company Settings
          </button>
        </div>
      </form>
    </Card>
  )
}

export function SettingsPage() {
  const {
    state,
    activeCompany,
    updateCompany,
    setTheme,
    setDisplayCurrency,
    resetDemoData,
  } = usePlatform()

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <CompanyProfileForm
        key={activeCompany.id}
        activeCompany={activeCompany}
        updateCompany={updateCompany}
      />

      <div className="space-y-6">
        <Card title="Appearance & Localization">
          <div className="space-y-4 text-xs">
            <div>
              <label className="mb-1.5 block font-medium">Interface Theme</label>
              <div className="grid grid-cols-2 gap-2">
                {(['light', 'dark'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTheme(t)}
                    className={`rounded-xl border py-2 font-semibold capitalize ${
                      state.theme === t
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {t} Mode
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-1.5 block font-medium">Default Display Currency</label>
              <select
                value={state.displayCurrency}
                onChange={(e) => setDisplayCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                {activeCompany.supportedCurrencies.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>
        </Card>

        <Card title="Prototype Persistence" subtitle="Local storage sandbox controls">
          <p className="text-xs text-slate-500">
            All edits are saved automatically to browser local storage. You can restore the initial sample dataset at any time.
          </p>
          <button
            type="button"
            onClick={resetDemoData}
            className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Sample Prototype Data
          </button>
        </Card>
      </div>
    </div>
  )
}
