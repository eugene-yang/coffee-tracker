// Labels write the process as "WASHED", "washed", "Washed" or "水洗"; save one spelling, and reuse
// the spelling already in the inventory so filters and groups don't split.
import { canonicalize, normalize } from './search'
import type { Alias } from './types'

const SCRIPT = /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u

// Whole-value translations (Traditional/Simplified Chinese, Japanese); longest first
const CJK: [RegExp, string][] = [
  [/^(厭氧|厌氧)\s*(日曬|日晒)$/, 'Anaerobic Natural'],
  [/^(厭氧|厌氧)\s*水洗$/, 'Anaerobic Washed'],
  [/^(厭氧|厌氧)\s*(蜜處理|蜜处理)$/, 'Anaerobic Honey'],
  [/^半水洗$/, 'Semi-washed'],
  [/^(濕剝|湿刨|湿剥)(處理|处理)?$/, 'Wet-hulled'],
  [/^(水洗|水洗處理|水洗处理|ウォッシュト|ウォッシュド)$/, 'Washed'],
  [/^(日曬|日晒|日曬處理|日晒处理|自然處理|ナチュラル)$/, 'Natural'],
  [/^(蜜處理|蜜处理|ハニー|ハニープロセス)$/, 'Honey'],
]

/** "WASHED" → "Washed", "extended fermentation natural" → "Extended Fermentation Natural"; mixed case is kept. */
function tidyCase(s: string): string {
  if (SCRIPT.test(s) || (s !== s.toUpperCase() && s !== s.toLowerCase())) return s
  return s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase())
}

/** Key for "the same value": case, accents, spaces and punctuation don't count. */
export function sameKey(s: string): string {
  return normalize(s).replace(/[^\p{L}\p{N}]+/gu, '')
}

/**
 * The spelling already used in the inventory for this value, if any; otherwise the value itself.
 * The most used spelling wins when the inventory has several.
 */
export function sameAsExisting(value: string, existing: (string | null | undefined)[]): string {
  const key = sameKey(value)
  if (!key) return value
  const counts = new Map<string, number>()
  for (const e of existing) if (e && sameKey(e) === key) counts.set(e, (counts.get(e) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? value
}

/** One spelling per process: aliases first ("fully washed" → "Washed"), then 水洗 → Washed, then tidy case. */
export function processOf(value: string | null | undefined, aliases: Pick<Alias, 'alias' | 'canonical' | 'kind'>[] = []): string {
  const v = (value ?? '').trim().replace(/\s+/g, ' ')
  if (!v) return ''
  const canonical = canonicalize(v, aliases, 'process')
  if (canonical !== v) return canonical
  for (const [re, name] of CJK) if (re.test(v)) return name
  return tidyCase(v)
}
