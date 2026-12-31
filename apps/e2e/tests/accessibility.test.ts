import { expectAccessible, test } from './fixtures'

test.describe('a guest', () => {
  test.use({ signedIn: false })

  test('finds every page accessible', async ({ page }) => {
    for (const path of [
      '/',
      '/login',
      '/register',
      '/forgot-password',
      '/reset-password?token=x',
      '/contact',
      '/terms',
      '/privacy',
    ]) {
      await page.goto(path)
      await expectAccessible(page)
    }
  })
})

test('a user finds every page accessible', async ({ page }) => {
  for (const path of ['/app', '/app/profile']) {
    await page.goto(path)
    await expectAccessible(page)
  }
})

test.describe('as an administrator', () => {
  test.use({ admin: true })

  test('the admin panel is accessible', async ({ page }) => {
    await page.goto('/admin')
    await expectAccessible(page)
    await page.getByRole('tab', { name: 'Metrics' }).click()
    await expectAccessible(page)
  })
})
