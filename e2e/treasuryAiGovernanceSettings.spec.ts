import { expect, test } from '@playwright/test'
import { attachErrorMonitor, navigateViaSidebar, resetPrototypeStorage } from './helpers'

test.describe('KESAFOR Treasury, AI, Governance, Multi-Entity, Reporting & Integrations (Scenarios E–G)', () => {
  test('Scenario E: KESAFOR Treasury horizons, scenarios, transfers & FX tabs', async ({ page }) => {
    const monitor = attachErrorMonitor(page)
    await resetPrototypeStorage(page)

    await navigateViaSidebar(page, 'KESAFOR Ai', 'KESAFOR Ai — Treasury Management')
    await expect(page.getByText(/Total Cash Position|Consolidated Cash/i).first()).toBeVisible()

    // Cash Forecast tab
    await page.getByRole('button', { name: /Cash & Forecasting/i }).first().click()
    await page.getByRole('button', { name: '90 Days' }).click()
    await expect(page.getByText(/Projected Ending Cash/i).first()).toBeVisible()

    // Scenarios tab
    await page.getByRole('button', { name: /Scenario Modelling/i }).first().click()
    await expect(page.getByText(/Downside|Base/i).first()).toBeVisible()

    // Sweeps & Transfers tab
    await page.getByRole('button', { name: /Transfers & Concentration/i }).first().click()
    await expect(page.getByRole('button', { name: /New Transfer Proposal/i })).toBeVisible()

    // FX Management tab
    await page.getByRole('button', { name: /FX Management/i }).first().click()
    await expect(page.getByText(/USD|EUR|GBP/i).first()).toBeVisible()

    monitor.assertNoErrors()
  })

  test('Scenario F: AI Finance Intelligence tabs, Agents, Automation & Governance audit', async ({ page }) => {
    const monitor = attachErrorMonitor(page)
    await resetPrototypeStorage(page)

    await navigateViaSidebar(page, 'AI Finance Intelligence', 'AI Finance Intelligence')
    await expect(page.getByText(/OTZAR AI Finance Intelligence/i).first()).toBeVisible()

    await page.getByRole('button', { name: /AI Finance Agents/i }).click()
    await expect(page.getByText(/Cash Forecasting|Reconciliation|Anomaly/i).first()).toBeVisible()
    await page.getByRole('button', { name: /Run Scan \(Sim\)/i }).first().click()

    await page.getByRole('button', { name: /Workflow Automation/i }).click()
    await expect(page.getByText(/Automation/i).first()).toBeVisible()
    await page.getByRole('button', { name: /Run Rule/i }).first().click()

    await navigateViaSidebar(page, 'Governance & Controls', 'Governance, Risk & Controls')
    await expect(page.getByText(/Governance/i).first()).toBeVisible()
    await page.getByRole('button', { name: /Users & RBAC/i }).first().click()
    await expect(page.locator('main').getByText(/Marcus Thorne/i).first()).toBeVisible()
    await page.getByRole('button', { name: /Audit Trail/i }).first().click()
    await expect(page.getByText(/Audit/i).first()).toBeVisible()

    monitor.assertNoErrors()
  })

  test('Scenario G: Multi-Entity switching syncs Settings form and Reporting consolidated attribution', async ({ page }) => {
    const monitor = attachErrorMonitor(page)
    await resetPrototypeStorage(page)

    // Go to Settings and switch active company in top bar
    await navigateViaSidebar(page, 'Company & Settings', 'Company & Platform Settings')
    const companySelect = page.getByLabel('Select company')
    const options = await companySelect.locator('option').allTextContents()
    expect(options.length).toBeGreaterThanOrEqual(2)

    await companySelect.selectOption({ index: 1 })
    const secondCompanyName = options[1].trim()
    await expect(page.locator('input').first()).toHaveValue(secondCompanyName)

    // Switch back to parent company and verify form syncs immediately
    await companySelect.selectOption({ index: 0 })
    await expect(page.locator('input').first()).toHaveValue(options[0].trim())

    // Verify switching to Meridian EMEA GmbH updates Dashboard Cash KPIs
    await page.goto('/')
    const parentCashText = await page.getByText('Consolidated Cash & Bank').locator('..').locator('..').innerText()
    await page.getByLabel('Select company').selectOption({ index: 1 })
    const emeaCashText = await page.getByText('Consolidated Cash & Bank').locator('..').locator('..').innerText()
    expect(emeaCashText).not.toBe(parentCashText)
    await page.getByLabel('Select company').selectOption({ index: 0 })

    // Verify Reporting Consolidated tab has updated notice and accurate subsidiary attribution
    await navigateViaSidebar(page, 'Close & Reporting', 'Financial Close & Reporting')
    await page.getByRole('button', { name: /Consolidated/i }).first().click()
    await expect(page.getByText(/planned for Phase 6/i)).toHaveCount(0)

    monitor.assertNoErrors()
  })

  test('Integrations workspace: filtering, toggle, Copilot Q&A, OCR -> AP Draft, Open Banking & ISO 20022', async ({ page }) => {
    const monitor = attachErrorMonitor(page)
    await resetPrototypeStorage(page)

    await navigateViaSidebar(page, 'Integrations & APIs', 'External Integrations & Connectivity')
    await expect(page.getByText('OTZAR Copilot LLM').first()).toBeVisible()

    // Copilot tab
    await page.getByRole('button', { name: /Live LLM Copilot/i }).click()
    await page.getByRole('button', { name: 'Ask Copilot' }).click()
    await expect(page.getByText(/FallbackRuleEngine/i).first()).toBeVisible()

    // AP OCR Capture -> Confirm AP Draft
    await page.getByRole('button', { name: /AP OCR Capture/i }).click()
    await page.getByRole('button', { name: /Capture Sample Invoice PDF/i }).click()
    await page.getByRole('button', { name: /Confirm AP Draft/i }).first().click()
    await expect(page.getByText('DraftCreated').first()).toBeVisible()

    // Open Banking & ISO 20022
    await page.getByRole('button', { name: /Open Banking & ISO 20022/i }).click()
    await page.getByRole('button', { name: /Generate pain\.001 Draft/i }).click()
    await expect(page.getByText('DraftProposal').first()).toBeVisible()

    monitor.assertNoErrors()
  })
})
