import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { fillFromLabels } from './autofill'
import { getRow, initDb, listRows, mutate } from './db/local'
import { stableId } from './db/uuid'

let n = 0
beforeEach(async () => {
  await initDb(`autofill-${++n}`)
})

const label = (over: Record<string, unknown> = {}) => ({
  roaster: 'Casino Mocca',
  coffee_name: 'Hamasho',
  origin: 'Ethiopia',
  producer: '',
  variety: '',
  process: 'natural',
  roast_level: 'filter',
  altitude: '2300-2400 m',
  tasting_notes: ['Strawberry', 'Jasmine'],
  roast_date: '19. 10. 2026',
  weight: '250g',
  other_notes: '',
  ...over,
})

async function newBag(id: string, extraction: Record<string, unknown> | null) {
  await mutate('bag', id, { review_state: 'needs_review' })
  if (extraction) await mutate('extraction', id, extraction)
}

describe('fillFromLabels', () => {
  it('fills a new bag from its label but keeps it flagged for review', async () => {
    await newBag('b1', { status: 'done', raw: label() })
    expect(await fillFromLabels()).toEqual(['b1'])

    const bag = await getRow('bag', 'b1')
    expect(bag).toMatchObject({ review_state: 'needs_review', roast_date: '2026-10-19', weight_g: 250, coffee_id: stableId('coffee:b1') })
    const coffee = await getRow('coffee', bag!.coffee_id as string)
    expect(coffee).toMatchObject({ name: 'Hamasho', origin: 'Ethiopia', process: 'Natural', tasting_notes: ['Strawberry', 'Jasmine'] })
    const roaster = await getRow('roaster', coffee!.roaster_id as string)
    expect(roaster).toMatchObject({ name: 'Casino Mocca' })
    // Not a person's correction: the per-field correction rate is only recorded on confirm
    expect((await getRow('extraction', 'b1'))!.corrected_fields).toBeUndefined()
  })

  it('runs once per bag and shares the roaster and coffee between re-buys', async () => {
    await newBag('b1', { status: 'done', raw: label() })
    await newBag('b2', { status: 'done', raw: label({ roast_level: 'espresso' }) })
    expect(await fillFromLabels()).toEqual(['b1', 'b2'])
    expect(await fillFromLabels()).toEqual([])
    expect(await listRows('roaster')).toHaveLength(1)
    expect(await listRows('coffee')).toHaveLength(1)
  })

  it('files the bag under an existing roaster with a close name', async () => {
    await mutate('roaster', 'r-leaves', { name: 'LEAVES COFFEE ROASTERS' })
    await newBag('b1', { status: 'done', raw: label({ roaster: 'LEAVES COFFEE', coffee_name: 'Guji Uraga' }) })
    await fillFromLabels()
    const bag = await getRow('bag', 'b1')
    expect((await getRow('coffee', bag!.coffee_id as string))!.roaster_id).toBe('r-leaves')
    expect(await listRows('roaster')).toHaveLength(1)
  })

  it('saves one spelling of the process, reusing the one already in the inventory', async () => {
    await mutate('coffee', 'c-old', { name: 'Old', process: 'Natural - Adv. Fermentation', origin: 'Ethiopia, Guji' })
    await newBag('b1', { status: 'done', raw: label({ process: 'NATURAL' }) })
    await newBag('b2', { status: 'done', raw: label({ coffee_name: 'Other', process: 'natural - adv fermentation', origin: 'ETHIOPIA, GUJI' }) })
    await fillFromLabels()
    const coffeeOf = async (id: string) => getRow('coffee', (await getRow('bag', id))!.coffee_id as string)
    expect((await coffeeOf('b1'))!.process).toBe('Natural')
    expect(await coffeeOf('b2')).toMatchObject({ process: 'Natural - Adv. Fermentation', origin: 'Ethiopia, Guji' })
  })

  it('leaves bags alone that are reviewed, still being read, failed, or unreadable', async () => {
    await mutate('bag', 'reviewed', { review_state: 'reviewed' })
    await mutate('extraction', 'reviewed', { status: 'done', raw: label() })
    await newBag('queued', { status: 'queued' })
    await newBag('failed', { status: 'error', error: 'Ollama HTTP 400' })
    await newBag('blank', { status: 'done', raw: label(Object.fromEntries(Object.keys(label()).map((k) => [k, k === 'tasting_notes' ? [] : '']))) })
    await newBag('none', null)
    expect(await fillFromLabels()).toEqual([])
    expect(await listRows('coffee')).toHaveLength(0)
  })
})
