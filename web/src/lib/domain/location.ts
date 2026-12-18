// Where a bag is kept ("Freezer drawer 2"): free text, one spelling per place.
import { sameAsExisting } from './process'
import type { Bag } from './types'

/** Trimmed, single spaces, and the spelling already in use if there is one ("kitchen shelf" → "Kitchen shelf"). */
export function tidyLocation(text: string, known: string[]): string | null {
  return sameAsExisting(text.trim().replace(/\s+/g, ' '), known) || null
}

/** Every location in use, most used first. */
export function knownLocations(bags: Pick<Bag, 'location' | 'deleted_at'>[]): string[] {
  const counts = new Map<string, number>()
  for (const b of bags) if (!b.deleted_at && b.location) counts.set(b.location, (counts.get(b.location) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([l]) => l)
}
