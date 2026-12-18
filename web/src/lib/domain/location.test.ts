import { describe, expect, it } from 'vitest'
import { knownLocations, tidyLocation } from './location'

const bag = (location: string | null | undefined, deleted_at: string | null = null) => ({ location, deleted_at })

describe('storage location', () => {
  it('lists locations in use, most used first', () => {
    expect(knownLocations([])).toEqual([])
    expect(knownLocations([bag('Shelf'), bag('Freezer'), bag('Freezer'), bag(null), bag(undefined), bag('Old', '2026-01-01')])).toEqual(['Freezer', 'Shelf'])
  })

  it('keeps one spelling per place; blank means none', () => {
    expect(tidyLocation('  kitchen   SHELF ', ['Kitchen shelf'])).toBe('Kitchen shelf')
    expect(tidyLocation('Freezer drawer 2', ['Freezer drawer 1'])).toBe('Freezer drawer 2')
    expect(tidyLocation('  ', ['Kitchen shelf'])).toBeNull()
  })
})
