import { expect, test } from '@playwright/test'

const op = (table: string, id: string, patch: Record<string, unknown>) => ({ op_id: `${table}-${id}-${Math.random()}`, table, id, kind: 'upsert', patch })

test('grind −/+: a tap moves 1, holding moves 10 at a time', async ({ browser, request }) => {
  await request.post('/api/sync/push', {
    data: {
      ops: [
        op('user', 'u-gh', { name: 'Gil', color: '#e39aa8' }),
        op('coffee', 'c-gh', { name: 'Hold Test' }),
        op('bag', 'b-gh', { coffee_id: 'c-gh', roast_date: '2026-10-01', weight_g: 250, review_state: 'reviewed' }),
      ],
    },
  })
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(() => localStorage.setItem('coffee.userId', 'u-gh'))
  const page = await ctx.newPage()
  await page.goto('/brew/b-gh')
  await page.getByRole('button', { name: 'Adjust' }).click()

  const value = page.getByLabel('Grind setting')
  const plus = page.getByRole('button', { name: 'Grind coarser' })
  const minus = page.getByRole('button', { name: 'Grind finer' })
  await value.fill('90')
  await plus.tap()
  await expect(value).toHaveValue('91')

  await plus.click({ delay: 750 }) // one jump, and the release adds nothing
  await expect(value).toHaveValue('101')
  await plus.click({ delay: 1250 }) // keeps going while held
  await expect(value).toHaveValue('121')
  await minus.click({ delay: 750 })
  await expect(value).toHaveValue('111')
  await minus.click()
  await expect(value).toHaveValue('110')
  await page.waitForTimeout(700) // nothing keeps running after release
  await expect(value).toHaveValue('110')
  await ctx.close()
})
