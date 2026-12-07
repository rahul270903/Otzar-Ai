import { expect, test } from '@playwright/test'
import { assertNoHorizontalOverflow, attachErrorMonitor, resetPrototypeStorage } from './helpers'

const ALL_ROUTES: Array<{ path: string; expectedText: string }> = [
  { path: '/', expectedText: 'Executive Finance Dashboard' },
  { path: '/gl', expectedText: 'General Ledger & Chart of Accounts' },
  { path: '/ap', expectedText: 'Accounts Payable' },
  { path: '/ar', expectedText: 'Accounts Receivable' },
  { path: '/banking', expectedText: 'Banking & Reconciliation' },
  { path: '/kesafor', expectedText: 'KESAFOR Ai — Treasury Management' },
  { path: '/ai', expectedText: 'AI Finance Intelligence' },
  { path: '/reporting', expectedText: 'Financial Close & Reporting' },
  { path: '/governance', expectedText: 'Governance, Risk & Controls' },
  { path: '/integrations', expectedText: 'External Integrations & Connectivity' },
  { path: '/settings', expectedText: 'Company & Platform Settings' },
]

test.describe('Routing, Refresh, Shell Controls & Responsive Layout', () => {
  test('supports direct navigation and browser refresh on all 11 routes without errors', async ({ page }) => {
    const monitor = attachErrorMonitor(page)
    await resetPrototypeStorage(page)

    for (const route of ALL_ROUTES) {
      await page.goto(route.path)
      await expect(page.getByText(route.expectedText).first()).toBeVisible()
      await page.reload()
      await expect(page.getByText(route.expectedText).first()).toBeVisible()
    }

    monitor.assertNoErrors()
  })

  test('verifies top navigation: Command Search, Notifications, Theme Toggle, Role Switch, KPI Click, and OTZAR Copilot Drawer', async ({ page }) => {
    const monitor = attachErrorMonitor(page)
    await resetPrototypeStorage(page)

    // Sample Data badge must be removed
    await expect(page.getByText('Sample Data')).toHaveCount(0)

    // Role switch visibly updates Dashboard role perspective banner
    const roleSelect = page.getByLabel('Switch active user role')
    await roleSelect.selectOption({ index: 1 })
    await expect(page.getByText(/Controllership & Period Close Workspace/i)).toBeVisible()
    await roleSelect.selectOption({ index: 0 })
    await expect(page.getByText(/Executive CFO Financial Overview/i)).toBeVisible()

    // KPI Card click drills down to KESAFOR Treasury
    await page.getByText('Consolidated Cash & Bank').first().click()
    await expect(page.getByText('KESAFOR Ai — Treasury Management').first()).toBeVisible()
    await page.goto('/')

    // Command Search
    await page.getByRole('button', { name: /Search/i }).click()
    await page.getByPlaceholder(/Search modules, GL accounts/i).fill('KESAFOR')
    await page.getByRole('button', { name: /KESAFOR Ai — Treasury Management/i }).first().click()
    await expect(page.getByText('KESAFOR Ai — Treasury Management').first()).toBeVisible()

    // Notifications popover
    await page.getByRole('button', { name: 'Notifications' }).click()
    await expect(page.getByText('Notifications').first()).toBeVisible()
    await page.getByRole('button', { name: 'Notifications' }).click()

    // Theme toggle
    await page.getByRole('button', { name: 'Toggle theme' }).click()
    await expect(page.locator('html')).toHaveClass(/dark/)
    await page.getByRole('button', { name: 'Toggle theme' }).click()

    // OTZAR Copilot Drawer
    await page.getByRole('button', { name: /OTZAR Copilot/i }).click()
    await expect(page.getByText(/Grounded in live OTZAR/i)).toBeVisible()
    await page.getByRole('button', { name: /Which customers have overdue invoices/i }).click()
    await expect(page.getByText(/Meridian BioLabs|overdue/i).first()).toBeVisible()

    monitor.assertNoErrors()
  })

  const VIEWPORTS = [
    { name: 'Desktop', width: 1440, height: 900 },
    { name: 'Laptop', width: 1280, height: 800 },
    { name: 'Tablet', width: 768, height: 1024 },
    { name: 'Mobile', width: 390, height: 844 },
  ]

  for (const vp of VIEWPORTS) {
    test(`renders cleanly without horizontal overflow at ${vp.name} (${vp.width}x${vp.height})`, async ({ page }) => {
      const monitor = attachErrorMonitor(page)
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('/')
      await page.evaluate(() => {
        window.localStorage.clear()
        window.sessionStorage.clear()
      })
      await page.reload()
      await expect(page.getByRole('heading', { name: 'Executive Finance Dashboard' })).toBeVisible()

      for (const path of ['/', '/gl', '/kesafor', '/governance', '/integrations']) {
        await page.goto(path)
        await expect(page.locator('main')).toBeVisible()
        await assertNoHorizontalOverflow(page)
      }

      if (vp.width < 1024) {
        await page.getByRole('button', { name: 'Open menu' }).click()
        await expect(page.getByRole('link', { name: 'General Ledger' }).first()).toBeVisible()
        await page.getByRole('button', { name: 'Close navigation' }).click()
      }

      monitor.assertNoErrors()
    })
  }
})
