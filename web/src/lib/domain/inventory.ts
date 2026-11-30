// Derived inventory: bag state, freshness and amount left are computed from synced rows, never stored.
import { familyOf } from './flavors'
import { countryOf, roastTypeOf } from './origin'
import { daysBetween } from './parse'
import { processOf } from './process'
import type { Bag, BagEvent, Coffee, Photo, Roaster } from './types'

export interface RestWindow {
  rest_days: number // resting before this many days off roast
  peak_days: number // peak until this many days, fading after
}

export const REST_WINDOW_SETTING = 'rest_window'
export const DEFAULT_REST_WINDOW: RestWindow = { rest_days: 7, peak_days: 35 }
export const DEFAULT_DOSE_G = 15

/** Where a newly added bag goes: straight into the freezer (the default) or on the shelf to rest. */
export const NEW_BAG_SETTING = 'new_bag_state'
export type NewBagState = 'frozen' | 'shelf'
export const DEFAULT_NEW_BAG_STATE: NewBagState = 'frozen'

export type BagState = 'open' | 'ready' | 'resting' | 'frozen' | 'finished'
export type Freshness = 'resting' | 'peak' | 'fading'

export interface BagView {
  id: string
  bag: Bag
  coffee: Coffee | undefined
  roaster: Roaster | undefined
  photoIds: string[]
  needsReview: boolean
  state: BagState
  title: string
  roasterName: string
  subtitle: string // "Kenya · Washed"
  country: string | null // one name per country, whatever the label's spelling
  roastType: string | null // Filter, Espresso, Omni, Light…
  process: string | null // one spelling: "WASHED" / "水洗" → "Washed"
  tags: string[] // the household's own labels ("Everyday", "Precious")
  flavorTags: string[]
  families: string[]
  ageDays: number | null // effective: days off roast minus time in the freezer
  freshness: Freshness | null
  readyInDays: number | null
  frozenDays: number | null
  gramsLeft: number | null
  cupsLeft: number | null
  lastCup: boolean // less than two doses left
  askFinished: boolean // less than one dose left: ask, never auto-finish
  addedAt: string
}

export interface InventoryRows {
  bags: Bag[]
  coffees: Coffee[]
  roasters: Roaster[]
  events: BagEvent[]
  photos: Photo[]
}

export interface InventoryOptions {
  now: Date
  rest: RestWindow
  doseG: number
  /** grams used per bag (sum of brew doses) */
  usedG?: Map<string, number>
  /** last dose per bag, for "cups left" (falls back to doseG) */
  lastDoseG?: Map<string, number>
}

function groupBy<T>(rows: T[], key: (r: T) => string | null): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const r of rows) {
    const k = key(r)
    if (k == null) continue
    const list = m.get(k)
    if (list) list.push(r)
    else m.set(k, [r])
  }
  return m
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export const country = countryOf

export function buildBagViews(rows: InventoryRows, opts: InventoryOptions): BagView[] {
  const coffees = new Map(rows.coffees.map((c) => [c.id, c]))
  const roasters = new Map(rows.roasters.map((r) => [r.id, r]))
  const eventsByBag = groupBy(rows.events, (e) => e.bag_id)
  const photosByBag = groupBy(rows.photos, (p) => p.bag_id)

  return rows.bags.map((bag) => {
    const coffee = bag.coffee_id ? coffees.get(bag.coffee_id) : undefined
    const roaster = coffee?.roaster_id ? roasters.get(coffee.roaster_id) : undefined
    const events = [...(eventsByBag.get(bag.id) ?? [])].sort((a, b) => a.at.localeCompare(b.at))

    let opened = false
    let frozen = false
    let finished = false
    let frozenSince: string | null = null
    let frozenMs = 0
    let adjustG = 0
    for (const e of events) {
      if (e.kind === 'opened') opened = true
      else if (e.kind === 'finished') finished = true
      else if (e.kind === 'frozen' && !frozen) {
        frozen = true
        frozenSince = e.at
      } else if (e.kind === 'thawed' && frozen) {
        frozen = false
        frozenMs += Date.parse(e.at) - Date.parse(frozenSince!)
        frozenSince = null
      } else if (e.kind === 'adjust') adjustG += e.grams_delta ?? 0
    }
    // Event times use the server-synced clock, which can be a moment ahead of `now`: never "-1d"
    const frozenDays = frozen && frozenSince ? Math.max(0, daysBetween(frozenSince, opts.now)) : null
    if (frozen && frozenSince) frozenMs += opts.now.getTime() - Date.parse(frozenSince)

    const ageDays = bag.roast_date ? daysBetween(bag.roast_date, opts.now) - Math.floor(frozenMs / 86_400_000) : null
    const freshness: Freshness | null =
      ageDays == null || frozen
        ? null
        : ageDays < opts.rest.rest_days
          ? 'resting'
          : ageDays < opts.rest.peak_days
            ? 'peak'
            : 'fading'
    const state: BagState = finished
      ? 'finished'
      : frozen
        ? 'frozen'
        : opened
          ? 'open'
          : freshness === 'resting'
            ? 'resting'
            : 'ready'

    const gramsLeft = bag.weight_g == null ? null : Math.max(0, bag.weight_g - (opts.usedG?.get(bag.id) ?? 0) + adjustG)
    const dose = opts.lastDoseG?.get(bag.id) ?? opts.doseG
    const cupsLeft = gramsLeft == null ? null : Math.floor(gramsLeft / dose)
    const needsReview = bag.review_state === 'needs_review' || bag.review_state === 'capturing'
    const flavorTags = coffee?.flavor_tags ?? []

    return {
      id: bag.id,
      bag,
      coffee,
      roaster,
      photoIds: (photosByBag.get(bag.id) ?? [])
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.created_at.localeCompare(b.created_at))
        .map((p) => p.id),
      needsReview,
      state,
      title: coffee?.name || (needsReview ? `Untitled · ${shortDate(bag.created_at)}` : 'Untitled'),
      roasterName: roaster?.name ?? '',
      subtitle: [countryOf(coffee?.origin), processOf(coffee?.process)].filter(Boolean).join(' · '),
      country: countryOf(coffee?.origin),
      roastType: roastTypeOf(coffee?.roast_level),
      process: processOf(coffee?.process) || null,
      tags: bag.tags ?? [],
      flavorTags,
      families: [...new Set(flavorTags.map(familyOf).filter((f): f is string => !!f))],
      ageDays,
      freshness,
      readyInDays: freshness === 'resting' && ageDays != null ? opts.rest.rest_days - ageDays : null,
      frozenDays,
      gramsLeft,
      cupsLeft,
      lastCup: gramsLeft != null && state !== 'finished' && gramsLeft < 2 * dose,
      askFinished: gramsLeft != null && state !== 'finished' && gramsLeft < dose,
      addedAt: bag.created_at,
    }
  })
}

// Frozen bags are regular stock (brewed straight from the freezer), so they sit with Ready
export type SectionId = 'needs_review' | 'open' | 'ready' | 'resting'

export const SECTION_LABELS: Record<SectionId, string> = {
  needs_review: 'Needs review',
  open: 'Open',
  ready: 'Ready',
  resting: 'Resting',
}

/** Which section a bag lives in; finished bags only appear in search results. */
export function sectionOf(v: BagView, layout: 'phone' | 'station'): SectionId | null {
  if (v.state === 'finished') return null
  // Once the label is read the bag is filled in and lives with the rest (with a badge); only bags
  // still waiting for the label, or whose label couldn't be read, keep their own section
  if (v.needsReview && !v.bag.coffee_id && layout === 'phone') return 'needs_review'
  return v.state === 'frozen' ? 'ready' : v.state
}

export type SortKey = 'smart' | 'recent' | 'roast_date' | 'roaster'

export const SORT_LABELS: Record<SortKey, string> = {
  smart: 'Brew next',
  recent: 'Recently added',
  roast_date: 'Roast date',
  roaster: 'Roaster A–Z',
}

const nullsLast = (a: number | null, b: number | null) => (a == null ? 1 : b == null ? -1 : a - b)

/** "Brew next" order within a section: finish open bags, then oldest ready, then soonest ready. */
export function compareSmart(section: SectionId, a: BagView, b: BagView): number {
  switch (section) {
    case 'open':
      return nullsLast(a.gramsLeft, b.gramsLeft)
    case 'ready': // frozen bags included; their age doesn't count time in the freezer
      return nullsLast(b.ageDays, a.ageDays)
    case 'resting':
      return nullsLast(a.readyInDays, b.readyInDays)
    default:
      return b.addedAt.localeCompare(a.addedAt)
  }
}

export function compareBy(sort: Exclude<SortKey, 'smart'>, a: BagView, b: BagView): number {
  switch (sort) {
    case 'recent':
      return b.addedAt.localeCompare(a.addedAt)
    case 'roast_date':
      return (b.bag.roast_date ?? '').localeCompare(a.bag.roast_date ?? '')
    case 'roaster':
      return a.roasterName.localeCompare(b.roasterName) || a.title.localeCompare(b.title)
  }
}

export type GroupKey = 'state' | 'country' | 'roaster' | 'roast' | 'none'

export const GROUP_LABELS: Record<GroupKey, string> = {
  state: 'Status',
  country: 'Origin',
  roaster: 'Roaster',
  roast: 'Roast type',
  none: 'None',
}

const UNKNOWN_LABELS: Record<Exclude<GroupKey, 'state' | 'none'>, string> = {
  country: 'Origin unknown',
  roaster: 'Roaster unknown',
  roast: 'Roast not given',
}

const STATE_RANK: Record<string, number> = { open: 0, ready: 1, resting: 2 }

export interface InventorySection {
  id: string
  label: string
  views: BagView[]
}

function groupValue(v: BagView, group: 'country' | 'roaster' | 'roast'): string | null {
  return group === 'country' ? v.country : group === 'roaster' ? v.roasterName || null : v.roastType
}

/**
 * Bags in sections: by status ("brew next" sections), origin country, roaster or roast type, or
 * one flat list. Bags still waiting for their label keep their own section on top (phone), and
 * finished bags only appear in search results.
 */
export function groupViews(views: BagView[], group: GroupKey, sort: SortKey, layout: 'phone' | 'station'): InventorySection[] {
  const order = (a: BagView, b: BagView): number => {
    if (sort !== 'smart') return compareBy(sort, a, b)
    const sa = sectionOf(a, layout)!
    const sb = sectionOf(b, layout)!
    return (STATE_RANK[sa] ?? -1) - (STATE_RANK[sb] ?? -1) || compareSmart(sa, a, b)
  }
  const waiting: BagView[] = []
  const groups = new Map<string, BagView[]>()
  const unknown: BagView[] = []
  for (const v of views) {
    const s = sectionOf(v, layout)
    if (!s) continue
    if (s === 'needs_review' && group !== 'state') {
      waiting.push(v)
      continue
    }
    const key = group === 'state' ? s : group === 'none' ? 'all' : groupValue(v, group)
    if (key == null) unknown.push(v)
    else groups.set(key, [...(groups.get(key) ?? []), v])
  }

  let sections: InventorySection[]
  if (group === 'state') {
    const sectionOrder: SectionId[] = ['needs_review', 'open', 'ready', 'resting']
    sections = sectionOrder
      .filter((s) => groups.has(s))
      .map((s) => ({
        id: s,
        label: SECTION_LABELS[s],
        views: groups.get(s)!.sort((a, b) => (sort === 'smart' ? compareSmart(s, a, b) : compareBy(sort, a, b))),
      }))
  } else if (group === 'none') {
    sections = groups.size ? [{ id: 'all', label: SORT_LABELS[sort], views: groups.get('all')!.sort(order) }] : []
  } else {
    // Biggest groups first; ties alphabetical
    sections = [...groups]
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .map(([key, list]) => ({ id: `${group}:${key}`, label: key, views: list.sort(order) }))
    if (unknown.length) sections.push({ id: `${group}:`, label: UNKNOWN_LABELS[group], views: unknown.sort(order) })
  }
  if (waiting.length) {
    sections.unshift({ id: 'needs_review', label: SECTION_LABELS.needs_review, views: waiting.sort((a, b) => compareSmart('needs_review', a, b)) })
  }
  return sections
}
