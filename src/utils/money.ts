import type { CurrencyCode } from '../types/financial'

/**
 * Simulated FX rates relative to 1 USD.
 * Clearly labeled in the UI as simulated demonstration rates.
 */
export const SIMULATED_FX_RATES_FROM_USD: Record<CurrencyCode, number> = {
  USD: 1.0,
  EUR: 0.92,
  GBP: 0.79,
  SGD: 1.34,
  AED: 3.67,
}

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  SGD: 'S$',
  AED: 'AED ',
}

/**
 * Converts a decimal number or numeric string to integer minor units (cents)
 * using string-based decimal shifting to avoid IEEE-754 floating-point drift.
 */
export function toCents(amount: number | string): number {
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount)) return 0
    const str = amount.toFixed(4)
    return parseDecimalStringToCents(str)
  }
  const cleaned = amount.replace(/[^0-9.-]/g, '').trim()
  if (!cleaned || cleaned === '-' || cleaned === '.') return 0
  return parseDecimalStringToCents(cleaned)
}

function parseDecimalStringToCents(str: string): number {
  const negative = str.startsWith('-')
  const unsigned = negative ? str.slice(1) : str
  const [wholePart = '0', fracPart = ''] = unsigned.split('.')
  const paddedFrac = (fracPart + '000').slice(0, 3)
  const twoDigits = Number(paddedFrac.slice(0, 2))
  const thirdDigit = Number(paddedFrac[2] ?? '0')
  const roundedFrac = thirdDigit >= 5 ? twoDigits + 1 : twoDigits
  const wholeCents = Number(wholePart || '0') * 100
  const total = wholeCents + roundedFrac
  return negative ? -total : total
}

/**
 * Converts integer cents back to major currency units for form inputs.
 */
export function fromCents(cents: number): number {
  return Math.round(cents) / 100
}

/**
 * Adds any number of integer cent values safely.
 */
export function addCents(...values: number[]): number {
  return values.reduce((acc, v) => acc + Math.trunc(v), 0)
}

/**
 * Subtracts integer cent values safely (a - b).
 */
export function subCents(a: number, b: number): number {
  return Math.trunc(a) - Math.trunc(b)
}

/**
 * Computes percentage of cents using integer rounding (e.g., 10% -> pct = 10).
 */
export function pctOfCents(cents: number, pct: number): number {
  return Math.round((Math.trunc(cents) * pct) / 100)
}

/**
 * Converts cents from one currency to another using simulated FX rates.
 */
export function convertCents(
  cents: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rates: Record<CurrencyCode, number> = SIMULATED_FX_RATES_FROM_USD,
): number {
  if (from === to) return Math.trunc(cents)
  const usdCents = Math.trunc(cents) / rates[from]
  return Math.round(usdCents * rates[to])
}

/**
 * Formats integer cents as a localized enterprise currency string.
 */
export function formatMoney(
  cents: number,
  currency: CurrencyCode = 'USD',
  options?: { compact?: boolean; showSign?: boolean },
): string {
  const value = fromCents(cents)
  const absValue = Math.abs(value)
  const sign = cents < 0 ? '-' : options?.showSign && cents > 0 ? '+' : ''

  if (options?.compact && absValue >= 1_000_000) {
    return `${sign}${CURRENCY_SYMBOLS[currency]}${(absValue / 1_000_000).toFixed(2)}M`
  }
  if (options?.compact && absValue >= 10_000) {
    return `${sign}${CURRENCY_SYMBOLS[currency]}${(absValue / 1_000).toFixed(1)}K`
  }

  try {
    const formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(absValue)
    return `${sign}${formatted}`
  } catch {
    return `${sign}${CURRENCY_SYMBOLS[currency]}${absValue.toFixed(2)}`
  }
}
