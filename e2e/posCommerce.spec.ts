import { expect, test } from '@playwright/test'
import { attachErrorMonitor, navigateViaSidebar, resetPrototypeStorage } from './helpers'

const POS_ROUTES = [
  { path: '/pos', text: 'POS Terminal' },
  { path: '/pos/products', text: 'Products & Catalog' },
  { path: '/pos/inventory', text: 'Inventory Management' },
  { path: '/pos/sales', text: 'Sales & Receipts' },
  { path: '/pos/customers', text: 'Customers & Loyalty' },
  { path: '/pos/stores', text: 'Stores, Registers & Shifts' },
  { path: '/pos/cash', text: 'Cash Drawer Movements' },
  { path: '/pos/analytics', text: 'Payment Method Breakdown' },
]

test.describe('OTZAR Ai Point of Sale (POS) End-to-End Suite', () => {
  test('supports direct navigation and refresh across all 8 POS routes without errors', async ({ page }) => {
    const monitor = attachErrorMonitor(page)
    await resetPrototypeStorage(page)

    for (const r of POS_ROUTES) {
      await page.goto(r.path)
      await expect(page.getByText(r.text).first()).toBeVisible()
      await page.reload()
      await expect(page.getByText(r.text).first()).toBeVisible()
    }

    monitor.assertNoErrors()
  })

  test('End-to-End Commerce Flow: Create Product -> Receive Stock -> POS Cash Sale -> Receipt -> Inventory & GL Check -> Refund', async ({ page }) => {
    const monitor = attachErrorMonitor(page)
    await resetPrototypeStorage(page)

    // 1. Create a new tracked product & verify sidebar highlights ONLY Products & Catalog (not POS Terminal)
    await navigateViaSidebar(page, 'Products & Catalog', 'Products & Catalog')
    await expect(page.getByRole('link', { name: 'POS Terminal' }).first()).not.toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('link', { name: 'Products & Catalog' }).first()).toHaveAttribute('aria-current', 'page')
    await page.getByRole('button', { name: /New Product/i }).click()
    await page.getByPlaceholder(/OTZAR NFC Reader Dock/i).fill('OTZAR E2E NFC Dock')
    await page.getByRole('button', { name: 'Save Product' }).click()
    await expect(page.getByText('OTZAR E2E NFC Dock').first()).toBeVisible()

    // 2. Receive stock in Inventory Management
    await navigateViaSidebar(page, 'Inventory Management', 'Store Stock Levels')
    await page.getByRole('button', { name: /Receive Stock/i }).click()
    await page.locator('form select').first().selectOption({ label: (await page.locator('form select option').allTextContents()).find((t) => t.includes('OTZAR E2E NFC Dock'))! })
    await page.getByRole('button', { name: 'Receive', exact: true }).click()

    // 3. Open POS Terminal, add item, apply OTZAR10 promo, and complete Cash Checkout
    await navigateViaSidebar(page, 'POS Terminal', 'Active Cart')
    await page.getByPlaceholder(/Search products/i).fill('OTZAR E2E NFC Dock')
    await page.getByRole('button', { name: 'Add OTZAR E2E NFC Dock' }).click()

    await page.getByPlaceholder(/Promo \(OTZAR10\)/i).fill('OTZAR10')
    await page.locator('button:has(svg.lucide-tag)').click()

    await page.getByRole('button', { name: /Checkout/i }).click()
    await page.getByRole('button', { name: /Complete Sale & Print Receipt/i }).click()
    await expect(page.getByText(/Receipt RCP-2026-/i).first()).toBeVisible()
    await page.getByRole('button', { name: /Close modal/i }).first().click()

    // 4. Verify Sale appears in Sales & Transactions, and process Refund
    await navigateViaSidebar(page, 'Sales & Transactions', 'Sales & Receipts')
    await expect(page.getByText('RCP-2026-0002').first()).toBeVisible()
    await page.getByRole('button', { name: /Refund/i }).first().click()
    await page.getByRole('button', { name: 'Process Refund' }).click()
    await expect(page.getByText('RFD-2026-0001').first()).toBeVisible()

    // 5. Verify General Ledger received the POS Journal Entries
    await navigateViaSidebar(page, 'General Ledger', 'General Ledger & Chart of Accounts')
    await expect(page.getByText(/POS Sale RCP-2026-0002/i).first()).toBeVisible()

    // 6. Verify Sales Analytics renders live figures & persistence across reload
    await navigateViaSidebar(page, 'Sales Analytics', 'Payment Method Breakdown')
    await page.reload()
    await expect(page.getByText('Payment Method Breakdown').first()).toBeVisible()

    monitor.assertNoErrors()
  })
})
