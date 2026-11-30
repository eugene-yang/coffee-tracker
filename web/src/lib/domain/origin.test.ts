import { describe, expect, it } from 'vitest'
import { countryOf, roastTypeOf } from './origin'

describe('countryOf', () => {
  // Spellings from real bags
  it.each([
    ['Ethiopia', 'Ethiopia'],
    ['ETHIOPIA GUJI', 'Ethiopia'],
    ['Ethiopia (Yirgacheffe)', 'Ethiopia'],
    ['ETHIOPIA YIRGACHEFFE, GEDEO, GEDEB', 'Ethiopia'],
    ['ethiopia', 'Ethiopia'],
    ['衣索比亞', 'Ethiopia'],
    ['Colombia, Pitalito, Huila', 'Colombia'],
    ['colombia | huila', 'Colombia'],
    ['哥倫比亞', 'Colombia'],
    ['Kenya - Nyeri', 'Kenya'],
    ['KENYA NYERI', 'Kenya'],
    ['Costa Rica', 'Costa Rica'],
    ['Indonesia, West Java', 'Indonesia'],
    ['台灣', 'Taiwan'],
    ['Papua New Guinea', 'Papua New Guinea'],
    ['Brasil', 'Brazil'],
  ])('%s → %s', (origin, country) => expect(countryOf(origin)).toBe(country))

  it('keeps unknown origins, tidied', () => {
    expect(countryOf('ATLANTIS, North')).toBe('Atlantis')
    expect(countryOf('')).toBeNull()
    expect(countryOf(null)).toBeNull()
  })

  it('matches whole words only', () => expect(countryOf('Perugia blend')).toBe('Perugia Blend'))
})

describe('roastTypeOf', () => {
  it.each([
    ['filter', 'Filter'],
    ['FOR FILTER', 'Filter'],
    ['Filter Coffee', 'Filter'],
    ['espresso', 'Espresso'],
    ['omni', 'Omni'],
    ['Light', 'Light'],
    ['medium', 'Medium'],
    ['淺烘焙', 'Light'],
    ['中淺焙', 'Medium-light'],
  ])('%s → %s', (level, type) => expect(roastTypeOf(level)).toBe(type))
})
