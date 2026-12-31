import { setTimeout } from 'node:timers/promises'
import type { Page } from '@playwright/test'
import { API_URL } from '../playwright.config'
import { expect, hydrated, test } from './fixtures'

// Holds back what the first page asks about the user, as poor coverage would,
// until the next page (`path`) is on its way.
async function answerUserLate(page: Page, path: string): Promise<void> {
  const leaving = page.waitForRequest((request) => request.url().endsWith(path))
  const answered = page.waitForResponse(
    (response) =>
      response.url().endsWith('/auth/me') &&
      response.request().method() === 'GET',
  )
  // Only the first page's: the next one's is answered as usual.
  await page.route(
    '**/auth/me',
    async (route) => {
      const response = await route.fetch()
      await leaving
      await route.fulfill({ response })
    },
    { times: 1 },
  )
  await page.route(`**${path}`, async (route) => {
    await answered
    // Long enough for the page still open to read it.
    await setTimeout(200)
    await route.continue()
  })
}

test.beforeEach(async ({ page }) => {
  await page.goto('/app/profile')
  await hydrated(page)
})

test('changes the password', async ({ page, request, account }) => {
  await page.getByLabel('Current password').fill(account.password)
  await page.getByLabel('New password', { exact: true }).fill('a-new-password')
  await page.getByLabel('Confirm new password').fill('a-new-password')
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('Password changed.')).toBeVisible()

  const login = await request.post(`${API_URL}/auth/login`, {
    data: { email: account.email, password: 'a-new-password' },
  })
  expect(login.ok()).toBe(true)
})

test('switches the language to Spanish', async ({ page }) => {
  await page.getByRole('button', { name: 'Español' }).click()
  await expect(page).toHaveURL(/\/es\/app\/profile\/?$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Tu perfil' }),
  ).toBeVisible()
})

test("a late answer doesn't undo the language just picked", async ({
  page,
}) => {
  await answerUserLate(page, '/es/app/profile')
  await page.reload()
  await page.getByRole('button', { name: 'Language' }).click()
  await page
    .getByRole('navigation')
    .getByRole('link', { name: 'Español' })
    .click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Tu perfil' }),
  ).toBeVisible()
  await expect(page).toHaveURL(/\/es\/app\/profile\/?$/)
})

test('deletes the account, confirmed with its password', async ({
  page,
  request,
  account,
}) => {
  await page.getByRole('button', { name: 'Delete account' }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' })
  await dialog.getByLabel('Password').fill(account.password)
  await dialog.getByRole('button', { name: 'Delete permanently' }).click()
  await expect(page).toHaveURL(/\/$/)

  const login = await request.post(`${API_URL}/auth/login`, { data: account })
  expect(login.ok()).toBe(false)
})
