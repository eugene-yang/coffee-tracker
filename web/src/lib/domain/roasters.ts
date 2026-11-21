// Match a roaster name read from a label to one already in the inventory, so "LEAVES COFFEE",
// "Leaves Coffee Roasters" and "Leaves" all land on the same roaster.
import { editDistance, normalize } from './search'
import type { Roaster } from './types'

// Words that say "this is a coffee roaster" rather than which one
const FILLER = new Set([
  'the', 'coffee', 'coffees', 'roaster', 'roasters', 'roastery', 'roasteries', 'roasting', 'roast', 'company', 'cafe',
  'caffe', 'kaffee', 'kaffe', 'koffie', 'kafe',
])
// Legal suffixes at the end: s.r.o., GmbH, Ltd., LLC, Inc., Co., B.V., AB
const LEGAL = /[\s,]+(s\.?\s?r\.?\s?o|gmbh|ltd|llc|inc|co|b\.?\s?v|ab)\.?$/
const CJK_FILLER = /咖啡|烘焙|烘豆/g

/** The distinctive part of a roaster name: "The Naughty Dog s.r.o." → "naughty dog", "DAK COFFEE ROASTERS" → "dak". */
export function roasterCore(name: string): string {
  const n = normalize(name).trim().replace(LEGAL, '')
  const words = n.replace(CJK_FILLER, ' ').split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const core = words.filter((w) => !FILLER.has(w)).join(' ')
  return core || words.join(' ')
}

/**
 * The existing roaster this name most likely means, or undefined. Cores must match exactly when
 * short (so "DAK" ≠ "DOK"), with one typo allowed from 5 characters and two from 10.
 */
export function matchRoaster(name: string, roasters: Roaster[]): Roaster | undefined {
  const core = roasterCore(name)
  if (!core) return undefined
  const allowed = core.length < 5 ? 0 : core.length < 10 ? 1 : 2
  let best: { roaster: Roaster; d: number } | undefined
  for (const r of roasters) {
    for (const candidate of [r.name, ...(r.aliases ?? [])]) {
      if (!candidate) continue
      if (normalize(candidate).trim() === normalize(name).trim()) return r
      const d = editDistance(core, roasterCore(candidate), allowed)
      if (d <= allowed && (!best || d < best.d)) best = { roaster: r, d }
    }
  }
  return best?.roaster
}
