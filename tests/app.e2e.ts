import { chromium, expect, test, type Page } from '@playwright/test'

const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')

async function startDemo(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore the demo' }).click()
  await expect(page.getByRole('heading', { name: /Ananya/ })).toBeVisible()
}

async function expectNoHorizontalScroll(page: Page) {
  const sizes = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }))
  expect(sizes.content).toBeLessThanOrEqual(sizes.viewport + 1)
}

test('daily review splits the funded ₹760 and persists only after approval', async ({ page }) => {
  await startDemo(page)
  const allowance = page.getByRole('region', { name: 'Safe to spend today' })
  await expect(allowance).toContainText(/₹\s*760\.00/)
  await page.getByRole('button', { name: 'Review today' }).click()
  await expect(dialog(page)).toContainText(/₹\s*532\.00/)
  await expect(dialog(page)).toContainText(/₹\s*228\.00/)
  await dialog(page).getByRole('button', { name: 'Close dialog' }).click()
  await expect(allowance).toContainText(/₹\s*760\.00/)
  await page.getByRole('button', { name: 'Review today' }).click()
  await dialog(page).getByRole('button', { name: 'Approve daily review' }).click()
  await expect(page.getByText('Your review is complete.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Your review is complete.')).toBeVisible()
  await expect(allowance).toContainText(/₹\s*0\.00/)
  await page.getByRole('button', { name: 'View daily review' }).click()
  await expect(dialog(page)).toContainText(/₹\s*532\.00/)
})

test('onboards a blank workspace, requires the UPI account and records a partial repayment', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Start a blank local workspace' }).click()
  await page.getByLabel('Your name').fill('Nila')
  await page.getByLabel('Account name').fill('Test bank')
  await page.getByLabel('Current balance').fill('4000')
  await page.getByRole('button', { name: 'Open Pocko' }).click()
  await expect(page.getByRole('heading', { name: /Nila/ })).toBeVisible()

  await page.getByRole('button', { name: 'Quick add', exact: true }).click()
  await dialog(page).getByLabel('Amount', { exact: true }).fill('80.50')
  await dialog(page).getByLabel('Note (optional)').fill('Test chai')
  await expect(dialog(page).getByLabel('Payment method')).toHaveValue('upi')
  await dialog(page).getByRole('button', { name: 'Save expense' }).click()
  await expect(dialog(page)).toBeVisible()
  await dialog(page).getByLabel('From account').selectOption({ label: 'Test bank' })
  await dialog(page).getByRole('button', { name: 'Save expense' }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByText('Test chai')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Safe to spend today' })).toContainText(/₹\s*1,119\.50/)

  await nav(page, 'Activity').click()
  await page.getByRole('button', { name: 'Money owed' }).click()
  await page.getByRole('button', { name: 'Add a record' }).click()
  await dialog(page).getByLabel('Person').fill('Sam')
  await dialog(page).getByLabel('Amount', { exact: true }).fill('500')
  await dialog(page).getByLabel('Paid from').selectOption({ label: 'Test bank' })
  await dialog(page).getByRole('button', { name: 'Save record' }).click()
  const row = page.getByRole('listitem').filter({ hasText: 'Sam' })
  await expect(row).toContainText(/₹\s*500\.00/)
  await row.getByRole('button', { name: 'Record repayment' }).click()
  await dialog(page).getByLabel('Amount', { exact: true }).fill('230')
  await dialog(page).getByLabel('Received into').selectOption({ label: 'Test bank' })
  await dialog(page).getByRole('button', { name: 'Save repayment' }).click()
  await expect(row).toContainText(/₹\s*270\.00/)
})

test('Milo prepares an editable draft and all tabs fit the viewport', async ({ page }) => {
  await startDemo(page)
  await page.getByRole('button', { name: 'Ask Milo', exact: true }).last().click()
  await dialog(page).getByRole('textbox', { name: 'Message Milo' }).fill('I spent ₹120 on lunch via UPI')
  await dialog(page).getByRole('button', { name: 'Send message' }).click()
  await dialog(page).getByRole('button', { name: 'Review draft' }).click()
  await expect(dialog(page).getByLabel('Amount', { exact: true })).toHaveValue(/^120(?:\.00)?$/)
  await expect(dialog(page).getByLabel('Note (optional)')).toHaveValue('lunch')
  await expect(dialog(page).getByLabel('From account')).toHaveValue('')
  await dialog(page).getByRole('button', { name: 'Close dialog' }).click()
  for (const tab of ['Today', 'Activity', 'Plan', 'Grow', 'You']) {
    await nav(page, tab).click()
    await expect(nav(page, tab)).toHaveAttribute('aria-current', 'page')
    await expectNoHorizontalScroll(page)
  }
})

test('Flex spending, card repayments and private reminders stay distinct', async ({ page }) => {
  await startDemo(page)
  await page.getByRole('button', { name: 'Review today' }).click()
  await dialog(page).getByRole('button', { name: 'Approve daily review' }).click()
  await page.getByRole('button', { name: 'Quick add', exact: true }).click()
  await dialog(page).getByLabel('Amount', { exact: true }).fill('100')
  await dialog(page).getByLabel('Use', { exact: true }).selectOption('flex')
  await dialog(page).getByLabel('From account').selectOption({ label: 'HDFC Savings' })
  await dialog(page).getByLabel('Note (optional)').fill('Flex coffee')
  await dialog(page).getByRole('button', { name: 'Save expense' }).click()
  await expect(page.getByRole('link', { name: /Flex Wallet/ })).toContainText(/₹\s*1,493\.00/)

  await nav(page, 'Activity').click()
  await page.getByRole('button', { name: 'Accounts & cards' }).click()
  const card = page.locator('article').filter({ hasText: 'ICICI Credit Card' })
  await expect(card).toContainText(/₹\s*1,650\.00/)
  await card.getByRole('button', { name: 'Record payment' }).click()
  await dialog(page).getByLabel('Amount', { exact: true }).fill('150')
  await dialog(page).getByLabel('From account').selectOption({ label: 'HDFC Savings' })
  await dialog(page).getByRole('button', { name: 'Save card payment' }).click()
  await expect(card).toContainText(/₹\s*1,500\.00/)

  await page.getByRole('button', { name: 'Reminders', exact: true }).click()
  await dialog(page).getByRole('button', { name: 'Add reminder' }).click()
  await dialog(page).getByLabel('Reminder', { exact: true }).fill('Review card statement')
  await dialog(page).getByRole('button', { name: 'Save reminder' }).click()
  const reminder = dialog(page).getByRole('listitem').filter({ hasText: 'Review card statement' })
  await reminder.getByRole('button', { name: 'Mark done' }).click()
  await expect(reminder).toContainText('Done')
})

test('manifest is installable in Chromium and the app shell reloads offline', async ({ page, context, request }) => {
  await startDemo(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBeTruthy()
  const manifest = await (await request.get('/manifest.webmanifest')).json()
  expect(manifest).toMatchObject({ short_name: 'Pocko', start_url: '/', display: 'standalone' })
  expect(manifest.icons.map((icon: { sizes: string; purpose: string }) => [icon.sizes, icon.purpose])).toEqual(expect.arrayContaining([['192x192', 'any'], ['512x512', 'maskable']]))
  const cdp = await context.newCDPSession(page)
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  expect(installabilityErrors.filter((item: { errorId: string }) => item.errorId !== 'in-incognito')).toEqual([])
  await nav(page, 'Plan').click()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Plan', exact: true })).toBeVisible()
  await nav(page, 'Today').click()
  await expect(page.getByRole('region', { name: 'Safe to spend today' })).toContainText(/₹\s*760\.00/)
  await context.setOffline(false)
})

test('a normal desktop Chrome profile accepts the Pocko install', async ({ baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Desktop Chromium install runs once in a normal profile.')
  const profile = await chromium.launchPersistentContext('', {
    headless: true,
    executablePath: process.env.POCKO_BROWSER,
  })
  const manifestId = new URL('/', baseURL).href
  const page = profile.pages()[0]
  const cdp = await profile.newCDPSession(page)
  let installed = false
  try {
    await page.goto(baseURL!)
    await page.evaluate(async () => { await navigator.serviceWorker.ready })
    await expect.poll(async () => (await cdp.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([])
    await cdp.send('PWA.install', { manifestId, installUrlOrBundleUrl: baseURL })
    installed = true
  } finally {
    if (installed) await cdp.send('PWA.uninstall', { manifestId }).catch(() => {})
    await profile.close()
  }
})
