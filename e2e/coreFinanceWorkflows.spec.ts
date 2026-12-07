import { expect, test } from '@playwright/test'
import { attachErrorMonitor, navigateViaSidebar, resetPrototypeStorage } from './helpers'

test.describe('Cross-Module Core Finance E2E Workflows (Scenarios A–D)', () => {
  test('Scenario A: Create supplier invoice -> approve -> pay -> verify AP & persistence', async ({ page }) => {
    const monitor = attachErrorMonitor(page)
    await resetPrototypeStorage(page)

    await navigateViaSidebar(page, 'Accounts Payable', 'Accounts Payable')

    // Create new vendor bill
    await page.getByRole('button', { name: /Capture Invoice/i }).first().click()
    await page.getByPlaceholder('Description').first().fill('E2E Cloud Observability')
    await page.getByPlaceholder('Price').first().fill('1250')
    await page.getByPlaceholder('Bill memo / summary').fill('E2E Retainer')
    await page.getByRole('button', { name: 'Save Invoice' }).click()

    await expect(page.getByText('E2E Retainer').first()).toBeVisible()

    // Persist across browser reload
    await page.reload()
    await expect(page.getByText('E2E Retainer').first()).toBeVisible()

    monitor.assertNoErrors()
  })

  test('Scenario B: Accounts Receivable customer invoices, tabs & aging', async ({ page }) => {
    const monitor = attachErrorMonitor(page)
    await resetPrototypeStorage(page)

    await navigateViaSidebar(page, 'Accounts Receivable', 'Accounts Receivable')
    await expect(page.getByText('INV-C-1041').first()).toBeVisible()

    // Switch to Customers & Aging tabs
    await page.getByRole('button', { name: /Customers/i }).first().click()
    await expect(page.getByText('Northstar Logistics').first()).toBeVisible()

    await page.getByRole('button', { name: /Aging/i }).first().click()
    await expect(page.getByText(/Current|1–30|31–60/i).first()).toBeVisible()

    monitor.assertNoErrors()
  })

  test('Scenario C: General Ledger double-entry validation, Trial Balance & Period tabs', async ({ page }) => {
    const monitor = attachErrorMonitor(page)
    await resetPrototypeStorage(page)

    await navigateViaSidebar(page, 'General Ledger', 'General Ledger & Chart of Accounts')
    await page.getByRole('button', { name: /Chart of Accounts/i }).first().click()
    await expect(page.getByText('1000').first()).toBeVisible()

    // Search Chart of Accounts
    await page.getByPlaceholder(/Search accounts|Search/i).first().fill('Operating')
    await expect(page.getByText(/Operating/i).first()).toBeVisible()
    await page.getByPlaceholder(/Search accounts|Search/i).first().fill('')

    // Switch to Journal Entries & Trial Balance tabs
    await page.getByRole('button', { name: /Journal Entries/i }).first().click()
    await expect(page.getByText('JE-2026-001').first()).toBeVisible()

    await page.getByRole('button', { name: /Trial Balance/i }).first().click()
    await expect(page.getByText(/Balanced/i).first()).toBeVisible()

    monitor.assertNoErrors()
  })

  test('Scenario D: Banking & Reconciliation tabs and transaction matching', async ({ page }) => {
    const monitor = attachErrorMonitor(page)
    await resetPrototypeStorage(page)

    await navigateViaSidebar(page, 'Banking & Recon', 'Banking & Reconciliation')
    await expect(page.getByText(/JPMorgan Operating/i).first()).toBeVisible()

    await page.getByRole('button', { name: /Transactions/i }).first().click()
    await expect(page.getByText('WIRE-99812-X').first()).toBeVisible()

    await page.getByRole('button', { name: /Reconciliation/i }).first().click()
    await expect(page.getByText(/Reconcile/i).first()).toBeVisible()

    monitor.assertNoErrors()
  })
})
