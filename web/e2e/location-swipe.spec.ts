import { expect, test, type Page } from '@playwright/test'

const op = (table: string, id: string, patch: Record<string, unknown>) => ({ op_id: `${table}-${id}-${Math.random()}`, table, id, kind: 'upsert', patch })

async function swipe(page: Page, from: [number, number], to: [number, number]) {
  const cdp = await page.context().newCDPSession(page)
  const at = ([x, y]: [number, number]) => [{ x, y }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) })
  for (const f of [0.25, 0.5, 0.75, 1]) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at([from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f]) })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

test('storage location, roaster filter, swipe back and full-width settings', async ({ browser, request }) => {
  await request.post('/api/sync/push', {
    data: {
      ops: [
        op('user', 'u-ls', { name: 'Lou', color: '#e39aa8' }),
        op('roaster', 'r-ls1', { name: 'Swipe Roasters' }),
        op('roaster', 'r-ls2', { name: 'Other Roasters' }),
        op('coffee', 'c-ls1', { name: 'Shelf Bean', roaster_id: 'r-ls1' }),
        op('coffee', 'c-ls2', { name: 'Freezer Bean', roaster_id: 'r-ls2' }),
        op('bag', 'b-ls1', { coffee_id: 'c-ls1', roast_date: '2026-10-01', weight_g: 250, review_state: 'reviewed' }),
        op('bag', 'b-ls2', { coffee_id: 'c-ls2', roast_date: '2026-10-01', weight_g: 250, review_state: 'reviewed', location: 'Freezer drawer 2' }),
      ],
    },
  })
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await phone.addInitScript(() => localStorage.setItem('coffee.userId', 'u-ls'))
  const page = await phone.newPage()
  await page.goto('/inventory')
  await page.getByRole('button', { name: /Shelf Bean/ }).click()

  // Type a new place, then pick an existing one, then clear it
  const loc = page.getByRole('group', { name: 'Storage location' })
  await loc.getByRole('button', { name: '+ Location' }).click()
  await loc.getByLabel('New location').fill('Kitchen shelf')
  await loc.getByRole('button', { name: 'Save' }).click()
  await expect(loc.getByRole('button', { name: '✓ Kitchen shelf' })).toBeVisible()
  await loc.getByRole('button', { name: 'Freezer drawer 2' }).click()
  await expect(loc.getByRole('button', { name: '✓ Freezer drawer 2' })).toBeVisible()
  await expect(loc.getByRole('button', { name: 'Kitchen shelf' })).toHaveCount(0) // nothing is stored there now
  await loc.getByRole('button', { name: '+ Location' }).click()
  await loc.getByLabel('New location').fill('kitchen shelf')
  await loc.getByRole('button', { name: 'Save' }).click()
  await expect(loc.getByRole('button', { name: '✓ kitchen shelf' })).toBeVisible()

  // Editing isn't left by a swipe; the page is, either way, and scrolling doesn't count
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await swipe(page, [300, 100], [120, 105])
  await expect(page.getByRole('heading', { name: 'Edit details' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await swipe(page, [200, 500], [120, 250])
  await expect(page).toHaveURL(/\/bag\/b-ls1$/)
  await swipe(page, [300, 100], [120, 105])
  await expect(page).toHaveURL(/\/inventory$/)

  // Location and Roaster are top-level filters; Ready is gone
  const filters = page.getByRole('toolbar', { name: 'Filters' })
  await expect(filters.getByRole('button', { name: 'Ready' })).toHaveCount(0)
  const card = (name: RegExp) => page.locator('.cell').filter({ hasText: name })
  await filters.getByRole('button', { name: 'Location', exact: true }).click()
  await page.getByRole('dialog', { name: 'Location' }).getByRole('button', { name: /Freezer drawer 2/ }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(card(/Freezer Bean/)).toBeVisible()
  await expect(card(/Shelf Bean/)).toBeHidden()
  await filters.getByRole('button', { name: 'Clear' }).click()
  await filters.getByRole('button', { name: 'Roaster', exact: true }).click()
  await page.getByRole('dialog', { name: 'Roaster' }).getByRole('button', { name: /Swipe Roasters/ }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(card(/Shelf Bean/)).toBeVisible()
  await expect(card(/Freezer Bean/)).toBeHidden()
  // Swiping the filter row scrolls it, nothing else
  const row = (await filters.boundingBox())!
  await swipe(page, [300, row.y + 20], [100, row.y + 20])
  await expect(page).toHaveURL(/\/inventory$/)

  // Phone settings fit the screen
  for (const path of ['/settings', '/settings/equipment']) {
    await page.goto(path)
    await expect(page.locator('main .stack').first()).toBeVisible()
    expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth)).toBe(0)
  }
  await page.goto('/settings')
  await page.screenshot({ path: 'test-results/settings-phone.png' })
  await phone.close()

  const tablet = await browser.newContext({ viewport: { width: 1024, height: 600 }, hasTouch: true })
  await tablet.addInitScript(() => localStorage.setItem('coffee.userId', 'u-ls'))
  const st = await tablet.newPage()
  await st.goto('/')
  await st.getByRole('button', { name: /Shelf Bean/ }).first().click()
  const panel = st.getByRole('complementary', { name: 'Bag details' })
  await expect(panel.getByRole('button', { name: '✓ kitchen shelf' })).toBeVisible()
  await st.screenshot({ path: 'test-results/station-panel.png' })
  await swipe(st, [900, 300], [700, 300]) // closes the panel, stays home
  await expect(panel).toHaveCount(0)
  await swipe(st, [600, 500], [300, 500])
  await expect(st.getByRole('toolbar', { name: 'Filters' })).toBeVisible()
  await st.getByRole('link', { name: 'Settings' }).click()
  const box = (await st.locator('main .card').first().boundingBox())!
  expect(box.width).toBe(1024 - 32)
  await st.screenshot({ path: 'test-results/settings-station.png' })
  await swipe(st, [200, 300], [500, 300])
  await expect(st.getByRole('toolbar', { name: 'Filters' })).toBeVisible()

  // Never out of a running timer
  await st.getByRole('button', { name: /Shelf Bean/ }).first().click()
  await panel.getByRole('button', { name: /^Brew/ }).click()
  await st.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(st.locator('.timer')).toBeVisible()
  await swipe(st, [700, 300], [300, 300])
  await expect(st.locator('.timer')).toBeVisible()
  await tablet.close()
})
