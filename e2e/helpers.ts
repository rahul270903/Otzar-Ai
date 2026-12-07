import { expect, type Page } from '@playwright/test'

export interface ErrorMonitor {
  consoleErrors: string[]
  pageErrors: string[]
  assertNoErrors: () => void
}

export function attachErrorMonitor(page: Page): ErrorMonitor {
  const consoleErrors: string[] = []
  const pageErrors: string[] = []

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text())
    }
  })

  page.on('pageerror', (err) => {
    pageErrors.push(err.message)
  })

  return {
    consoleErrors,
    pageErrors,
    assertNoErrors: () => {
      expect(pageErrors, `Unexpected uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([])
      expect(consoleErrors, `Unexpected browser console errors: ${consoleErrors.join(' | ')}`).toEqual([])
    },
  }
}

export async function resetPrototypeStorage(page: Page): Promise<void> {
  await page.goto('/')
  await page.evaluate(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
  })
  await page.reload()
  await expect(page.getByText('Executive Finance Dashboard').first()).toBeVisible()
}

export async function navigateViaSidebar(page: Page, label: string, expectedHeading: string): Promise<void> {
  await page.getByRole('link', { name: label }).first().click()
  await expect(page.getByText(expectedHeading).first()).toBeVisible()
}

export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth + 2
  })
  expect(overflow, 'Detected horizontal overflow on viewport').toBe(false)
}
