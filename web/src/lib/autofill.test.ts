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

  it('keeps the label’s own wording in the notes when it was translated', async () => {
    const raw = label({
      origin: 'Colombia',
      tasting_notes: ['Melon', 'Cream'],
      other_notes: 'Best before 29.09.2027',
      original: { origin: '哥倫比亞', tasting_notes: ['哈密瓜', '奶油'], other_notes: 'A SE CONSUMA ÎNAINTE DE 29.09.2027' },
    })
    await newBag('b1', { status: 'done', raw })
    await fillFromLabels()
    const coffee = await getRow('coffee', (await getRow('bag', 'b1'))!.coffee_id as string)
    expect(coffee).toMatchObject({
      origin: 'Colombia',
      notes: 'Best before 29.09.2027 | Original label — Origin: 哥倫比亞; Tasting notes: 哈密瓜, 奶油; Notes: A SE CONSUMA ÎNAINTE DE 29.09.2027',
    })
  })

  it('reading a reviewed bag again replaces its details but keeps the person’s own', async () => {
    await mutate('roaster', 'r1', { name: 'Casino Mocca' })
    await mutate('coffee', 'c1', {
      roaster_id: 'r1',
      name: 'Hamasho',
      origin: '衣索比亞',
      producer: 'Hamasho Station', // typed in by hand; the label doesn't have it
      process: 'Natural',
      tasting_notes: ['草莓'],
      flavor_tags: ['chocolate'],
      notes: 'Gift from Mia',
    })
    await mutate('bag', 'b1', { review_state: 'reviewed', coffee_id: 'c1', roast_date: '2026-10-01' })
    await mutate('extraction', 'b1', { status: 'queued', reread_at: '2026-12-14T10:00:00.000Z' })
    expect(await fillFromLabels()).toEqual([]) // not read yet

    await mutate('extraction', 'b1', {
      status: 'done',
      raw: label({ roast_date: '', tasting_notes: ['Strawberry'], original: { origin: '衣索比亞', tasting_notes: ['草莓'] } }),
    })
    expect(await fillFromLabels()).toEqual(['b1'])
    const bag = await getRow('bag', 'b1')
    expect(bag).toMatchObject({ coffee_id: 'c1', review_state: 'needs_review', roast_date: '2026-10-01' })
    const coffee = await getRow('coffee', 'c1')
    expect(coffee).toMatchObject({ origin: 'Ethiopia', producer: 'Hamasho Station', tasting_notes: ['Strawberry'] })
    expect(coffee!.notes).toBe('Original label — Origin: 衣索比亞; Tasting notes: 草莓 | Gift from Mia')
    expect(coffee!.flavor_tags).toEqual(expect.arrayContaining(['chocolate', 'strawberry']))
    expect((await getRow('extraction', 'b1'))!.reread_at).toBeNull()
    expect(await fillFromLabels()).toEqual([]) // applied once
    expect(await listRows('coffee')).toHaveLength(1)
  })
})
