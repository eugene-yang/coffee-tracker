// The household's own labels on a bag ("Everyday", "Precious"): free text, one spelling per tag.
import { sameAsExisting, sameKey } from './process'
import type { Bag } from './types'

/** Offered before any bag has a tag, so the idea is visible. */
export const SUGGESTED_TAGS = ['Everyday', 'Precious']

/** Trimmed, single spaces, and the spelling already in use if there is one ("everyday" → "Everyday"). */
export function tidyTag(tag: string, known: string[]): string {
  return sameAsExisting(tag.trim().replace(/\s+/g, ' '), known)
}

/** Every tag in use, most used first, then the suggestions nobody has used yet. */
export function knownTags(bags: Pick<Bag, 'tags' | 'deleted_at'>[]): string[] {
  const counts = new Map<string, number>()
  for (const b of bags) if (!b.deleted_at) for (const t of b.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1)
  const used = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t)
  const usedKeys = new Set(used.map(sameKey))
  return [...used, ...SUGGESTED_TAGS.filter((t) => !usedKeys.has(sameKey(t)))]
}

/** The bag's tags with this one added or removed. */
export function toggleBagTag(tags: string[] | null | undefined, tag: string): string[] {
  const list = tags ?? []
  return list.some((t) => sameKey(t) === sameKey(tag)) ? list.filter((t) => sameKey(t) !== sameKey(tag)) : [...list, tag]
}
