import { expect, test, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const BAG_PHOTO = fileURLToPath(new URL('./fixtures/bag.jpg', import.meta.url))

async function syncNow(page: Page) {
  await page.getByRole('button', { name: /Synced|to sync|Syncing|unreachable|Saved/ }).first().click()
}

test('capture a bag, review the label, browse and search on phone and station', async ({ browser }) => {
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const page = await phone.newPage()
  await page.goto('/settings')
  await page.getByLabel("New person's name").fill('Ines')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  // An emoji avatar instead of the initial
  await page.locator('button.person', { hasText: 'Ines' }).click()
  await page.getByRole('radiogroup', { name: 'Avatar emoji' }).getByRole('radio', { name: '🦊' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('button.person', { hasText: 'Ines' }).locator('.avatar')).toHaveText('🦊')

  // One photo: the bag exists immediately; back to the inventory while the label is read, with the
  // next steps in the toast
  await page.getByRole('link', { name: 'Inventory', exact: true }).click()
  await page.getByLabel('Add bags from photos').setInputFiles(BAG_PHOTO)
  await expect(page).toHaveURL(/\/capture\//)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page).toHaveURL(/\/inventory$/)
  const toast = page.getByRole('status')
  await expect(toast).toContainText('Bag added · reading the label…')
  await expect(toast.getByLabel('Add another')).toBeAttached()
  // Filled in from the label, badged until someone confirms
  await page.locator('button.bag', { hasText: 'Kii AA' }).filter({ hasText: 'Review' }).first().click({ timeout: 30_000 })
  await page.getByRole('button', { name: /Filled in from the label/ }).click()

  // The label reader fills the form; fields read from the label are marked until checked
  await expect(page.getByRole('combobox', { name: /^Roaster Read/ })).toHaveValue('Onyx Coffee Lab', { timeout: 30_000 })
  await expect(page.getByLabel('Coffee')).toHaveValue('Kii AA')
  await expect(page.getByLabel('Roast date')).toHaveValue('2026-10-03')
  await expect(page.getByLabel('Weight (g)')).toHaveValue('250')
  await expect(page.getByTitle('Read from the label — check it')).toHaveCount(11) // every field the fake label fills
  await page.getByLabel('Coffee').fill('Kii AA Top Lot') // a correction
  await expect(page.getByLabel('Process')).toHaveValue('Washed') // alias → canonical
  // The form fits the phone: nothing scrolls sideways
  expect(await page.locator('main').evaluate((m) => m.scrollWidth - m.clientWidth)).toBeLessThanOrEqual(0)
  await page.getByRole('button', { name: 'Looks right' }).click()
  await expect(page.getByRole('heading', { name: 'Kii AA Top Lot' })).toBeVisible()
  await expect(page.getByText('~16 cups · 250 g left')).toBeVisible()

  // Tags: a suggested one, and a new one (one spelling per tag)
  const tags = page.getByRole('group', { name: 'Tags' })
  await tags.getByRole('button', { name: 'Everyday' }).click()
  await expect(tags.getByRole('button', { name: '✓ Everyday' })).toHaveAttribute('aria-pressed', 'true')
  await tags.getByRole('button', { name: '+ Tag' }).click()
  await tags.getByLabel('New tag').fill('  birthday   gift ')
  await tags.getByRole('button', { name: 'Add' }).click()
  await expect(tags.getByRole('button', { name: '✓ birthday gift' })).toBeVisible()
  await tags.getByRole('button', { name: '✓ birthday gift' }).click() // off again: no bag has it, so it's gone
  await expect(tags.getByRole('button', { name: /birthday gift/ })).toHaveCount(0)
  // New bags go straight into the freezer by default (Settings → Beans); take this one out
  await page.getByRole('button', { name: 'Thaw' }).click()
  await expect(page.getByRole('status')).toContainText('Out of the freezer')

  // Editing the details of a reviewed bag (it now has flavor tags) saves
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByLabel('Producer / farm').fill('Kii Factory')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Edit details' })).toHaveCount(0)
  await expect(page.getByText('Kii Factory')).toBeVisible()

  // Browse and search
  await page.getByRole('link', { name: 'Inventory', exact: true }).click()
  await expect(page.getByRole('button', { name: /Kii AA Top Lot/ })).toBeVisible()
  // Search hides behind a button until needed
  await expect(page.getByRole('searchbox')).toHaveCount(0)
  await page.getByRole('button', { name: 'Search beans' }).click()
  const search = page.getByRole('searchbox', { name: 'Search beans' })
  await search.fill('gesha')
  await expect(page.getByText('Nothing matches “gesha”.')).toBeVisible()
  await search.fill('sl28')
  await expect(page.getByText('variety: SL28')).toBeVisible()
  await search.fill('blackcurant') // one typo
  await expect(page.getByRole('button', { name: /Kii AA Top Lot/ })).toBeVisible()
  await search.fill('')
  await page.getByRole('button', { name: 'Floral', exact: true }).click()
  await expect(page.getByText('No bags match these filters.')).toBeVisible()
  await page.getByRole('button', { name: 'Fruity', exact: true }).click()
  await expect(page.getByRole('button', { name: /Kii AA Top Lot/ })).toBeVisible()
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await page.getByRole('button', { name: '#Everyday' }).click()
  await expect(page.getByRole('button', { name: /Kii AA Top Lot/ })).toContainText('Everyday')
  await page.getByRole('button', { name: 'Clear', exact: true }).click()

  // Origin filter, grouping and the plain list
  await page.getByRole('button', { name: 'Origin', exact: true }).click()
  await page.getByRole('dialog', { name: 'Origin' }).getByRole('button', { name: /Kenya/ }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: 'Kenya', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Kii AA Top Lot/ })).toBeVisible()
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await page.getByRole('button', { name: 'Group: Status' }).click()
  await page.getByRole('menuitemradio', { name: 'Origin' }).click()
  await expect(page.getByRole('heading', { name: /^Kenya \(\d+\)$/ })).toBeVisible()
  await expect(page.getByText(/^\d+ bags?$/)).toBeVisible()
  await page.getByRole('button', { name: 'Group: Origin' }).click()
  await page.getByRole('menuitemradio', { name: 'Status' }).click()
  await page.getByRole('button', { name: 'List', exact: true }).click()
  await expect(page.getByRole('button', { name: /Kii AA Top Lot/ }).locator('img')).toHaveCount(0)
  await page.getByRole('button', { name: 'Photos', exact: true }).click()

  // The label reader's corrections are recorded for the per-field correction rate
  await syncNow(page)
  await expect
    .poll(async () => {
      const pulled = await page.request.get('/api/sync/pull?since=0&limit=2000').then((r) => r.json())
      return pulled.rows.find((r: { table: string }) => r.table === 'extraction')?.row.corrected_fields
    })
    .toEqual(['name'])

  // Station: tile with freshness and amount; tap → side panel; a frozen bag stays under Ready (it's brewed straight from the freezer)
  const station = await browser.newContext({ viewport: { width: 1024, height: 600 } })
  const tablet = await station.newPage()
  await tablet.goto('/')
  const tile = tablet.getByRole('button', { name: /Kii AA Top Lot/ })
  await expect(tile).toBeVisible()
  await expect(tile).toContainText('Onyx Coffee Lab')
  await expect(tile).toContainText('Kenya · Washed')
  await tile.click()
  const panel = tablet.getByRole('complementary', { name: 'Bag details' })
  await panel.getByRole('button', { name: 'Freeze' }).click()
  await expect(tile).toContainText('Frozen 0d')
  await expect(tablet.locator('section', { has: tablet.getByRole('heading', { name: /^Ready \(\d+\)$/ }) }).getByRole('button', { name: /Kii AA Top Lot/ })).toBeVisible()
  await expect(tablet.getByRole('heading', { name: /^Frozen/ })).toHaveCount(0)
  await expect(tablet.getByRole('status')).toContainText('Moved to freezer')

  // Offline capture on the phone: saved locally, uploaded when back online
  await phone.setOffline(true)
  await page.getByLabel('Add bags from photos').setInputFiles(BAG_PHOTO)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page).toHaveURL(/\/inventory$/)
  await expect(page.getByRole('heading', { name: 'Needs review (1)' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Saved on this device/ })).toBeVisible()
  await phone.setOffline(false)
  await expect(page.getByRole('button', { name: 'Synced', exact: true })).toBeVisible({ timeout: 15_000 })
  const after = await page.request.get('/api/sync/pull?since=0&limit=2000').then((r) => r.json())
  const uploaded = after.rows.filter((r: { table: string; row: { uploaded: string | null } }) => r.table === 'photo' && r.row.uploaded)
  expect(uploaded).toHaveLength(2)
  // Once the label is read the bag is filled in on the shelf, badged until someone confirms it
  await expect(page.getByRole('heading', { name: /^Needs review/ })).toBeHidden({ timeout: 30_000 })
  const filled = page.locator('button.bag', { has: page.locator('.name', { hasText: /^Kii AA$/ }) })
  await expect(filled).toHaveCount(1)
  await expect(filled.locator('.roaster')).toHaveText('Onyx Coffee Lab')
  await expect(filled.getByText('Review', { exact: true })).toBeVisible()
  await filled.click()
  await expect(page.getByRole('button', { name: /Filled in from the label/ })).toBeVisible()
  await page.getByRole('button', { name: /Filled in from the label/ }).click()
  await expect(page.getByLabel('Coffee')).toHaveValue('Kii AA')
  await expect(page.getByLabel('Roast date')).toHaveValue('2026-10-03')
  await page.getByRole('button', { name: 'Looks right' }).click()
  await expect(page.getByRole('button', { name: /Filled in from the label/ })).toHaveCount(0)
  await page.getByRole('link', { name: 'Inventory', exact: true }).click()
  await expect(filled.getByText('Review', { exact: true })).toHaveCount(0)

  await phone.close()
  await station.close()
})

test('phone: add several bags in one pick onto the shelf; the page frame never scrolls', async ({ browser }) => {
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const page = await phone.newPage()
  await page.goto('/settings')
  await page.getByRole('radiogroup', { name: 'New bags go to' }).getByRole('radio', { name: 'Shelf' }).click()
  await expect(page.getByRole('radio', { name: 'Shelf' })).toHaveAttribute('aria-checked', 'true')

  await page.getByRole('link', { name: 'Inventory', exact: true }).click()
  // Several photos in one pick: one bag each, under Needs review until the label is read
  await expect(page.getByRole('button', { name: 'Synced', exact: true })).toBeVisible({ timeout: 15_000 })
  const badges = page.locator('button.bag .badge')
  const badgedBefore = await badges.count() // bags other tests left unconfirmed
  // The bags already there, by id: created_at carries the synced clock offset, so it can't be
  // compared with this process's clock
  const before = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const open = indexedDB.open('coffee')
        open.onsuccess = () => {
          const req = open.result.transaction('bag').objectStore('bag').getAllKeys()
          req.onsuccess = () => resolve(req.result as string[])
        }
      }),
  )
  await page.getByLabel('Add bags from photos').setInputFiles([BAG_PHOTO, BAG_PHOTO])
  await expect(page.getByRole('status')).toContainText('2 bags added')
  await expect(page).toHaveURL(/\/inventory$/)
  await expect(badges).toHaveCount(badgedBefore + 2)
  // ...then they're filled in on the shelf, still badged for review
  await expect(page.getByRole('heading', { name: /^Needs review/ })).toBeHidden({ timeout: 30_000 })
  await expect(badges).toHaveCount(badgedBefore + 2)

  // One photo: more of the same bag can follow, up to three
  await page.getByLabel('Add bags from photos').setInputFiles(BAG_PHOTO)
  await expect(page).toHaveURL(/\/capture\//)
  await page.getByLabel('Add from photos').setInputFiles([BAG_PHOTO, BAG_PHOTO, BAG_PHOTO]) // only two more fit
  await expect(page.locator('.shot')).toHaveCount(3)
  await expect(page.getByLabel('Add from photos')).toHaveCount(0)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page).toHaveURL(/\/inventory$/)
  await expect(page.getByRole('status').getByLabel('Add another')).toBeAttached()

  // On the shelf: no "frozen" event was recorded for any of the three
  const [added, events] = await page.evaluate(
    (before) =>
      new Promise<[number, string[]]>((resolve) => {
        const open = indexedDB.open('coffee')
        open.onsuccess = () => {
          const tx = open.result.transaction(['bag', 'bag_event'])
          const bags = tx.objectStore('bag').getAll()
          const all = tx.objectStore('bag_event').getAll()
          tx.oncomplete = () => {
            const ids = new Set(bags.result.filter((b) => !before.includes(b.id)).map((b) => b.id))
            resolve([ids.size, all.result.filter((e) => ids.has(e.bag_id)).map((e) => e.kind)])
          }
        }
      }),
    before,
  )
  expect(added).toBe(3)
  expect(events).toEqual([])
  // Let this phone fill in and sync all its bags, so the next test's fresh device has nothing to fill
  await page.getByRole('link', { name: 'Inventory', exact: true }).click()
  await expect(page.getByRole('heading', { name: /^Needs review/ })).toBeHidden({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Synced', exact: true })).toBeVisible({ timeout: 15_000 })

  // Only the content area scrolls, so iOS can't drag the bottom bars around on short pages
  for (const path of ['/', '/inventory', '/tastings', '/settings']) { // settings is taller than the screen
    await page.goto(path)
    await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true)
  }
  await phone.close()
})
