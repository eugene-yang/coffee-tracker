import { describe, expect, it } from 'vitest'
import { processOf, sameAsExisting } from './process'

const aliases = [
  { alias: 'fully washed', canonical: 'Washed', kind: 'process' as const },
  { alias: 'anaerobic washed', canonical: 'Anaerobic Washed', kind: 'process' as const },
]

describe('processOf', () => {
  // Spellings from real bags
  it.each([
    ['WASHED', 'Washed'],
    ['washed', 'Washed'],
    ['Washed', 'Washed'],
    ['NATURAL', 'Natural'],
    ['natural', 'Natural'],
    ['honey', 'Honey'],
    ['水洗', 'Washed'],
    ['日曬', 'Natural'],
    ['厭氧日曬', 'Anaerobic Natural'],
    ['ANAEROBIC  WASHED', 'Anaerobic Washed'],
    ['Fully Washed', 'Washed'],
    ['co-fermented', 'Co-fermented'],
    ['extended fermentation natural', 'Extended Fermentation Natural'],
    ['Co-fermented pineapple, washed', 'Co-fermented pineapple, washed'], // mixed case: written that way on purpose
    ['', ''],
  ])('%s → %s', (raw, want) => expect(processOf(raw, aliases)).toBe(want))
})

describe('sameAsExisting', () => {
  it('reuses the spelling already in the inventory, the most used one first', () => {
    expect(sameAsExisting('Natural - Adv Fermentation', ['Natural - Adv. Fermentation', 'Washed'])).toBe('Natural - Adv. Fermentation')
    expect(sameAsExisting('washed', ['WASHED', 'Washed', 'Washed', null])).toBe('Washed')
    expect(sameAsExisting('Honey', ['Washed'])).toBe('Honey')
    expect(sameAsExisting('', ['Washed'])).toBe('')
  })
})
