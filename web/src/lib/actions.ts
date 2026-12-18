// Inventory write actions. All writes go through mutate(): local first, synced later.
import { getRow, mutate, nowIso, remove, savePhotoBlob } from './db/local'
import { stableId, uuidv7 } from './db/uuid'
import { tagsFromNotes } from './domain/flavors'
import { processOf, sameAsExisting } from './domain/process'
import { toggleBagTag } from './domain/tags'
import { canonicalize, normalize } from './domain/search'
import type { Alias, Bag, BagEventKind, Coffee, Extraction, Roaster } from './domain/types'
import { parseRoastDate, parseWeightGrams } from './domain/parse'
import { matchRoaster } from './domain/roasters'
import { resizeImage } from './photo'

export const MAX_PHOTOS_PER_BAG = 3

/**
 * Capture: each photo creates one bag immediately as "needs review" (several bags can be added in
 * one pick; the back or sticker is added afterwards). A bag that goes straight into the freezer
 * gets its "frozen" event now, so freezer time doesn't age it. Returns the new bag ids in order.
 */
export async function createBags(
  files: Blob[],
  opts: { frozen: boolean; userId: string | null; capturing?: boolean },
): Promise<string[]> {
  const ids: string[] = []
  for (const file of files) {
    const bagId = uuidv7()
    await mutate('bag', bagId, { review_state: opts.capturing ? 'capturing' : 'needs_review' })
    await addPhoto(bagId, file, 0)
    if (opts.frozen) await addBagEvent(bagId, 'frozen', opts.userId)
    ids.push(bagId)
  }
  return ids
}

export async function addPhoto(bagId: string, file: Blob, position: number): Promise<string> {
  const id = uuidv7()
  const blob = await resizeImage(file)
  await savePhotoBlob(id, blob)
  await mutate('photo', id, { bag_id: bagId, position })
  return id
}

export async function addBagEvent(bagId: string, kind: BagEventKind, userId: string | null, gramsDelta?: number): Promise<string> {
  const id = uuidv7()
  await mutate('bag_event', id, { bag_id: bagId, kind, at: nowIso(), user_id: userId, grams_delta: gramsDelta ?? null })
  return id
}

/** Put a tag on a bag or take it off; reads the stored row so quick taps don't overwrite each other. */
export async function toggleTag(bagId: string, tag: string): Promise<void> {
  const row = (await getRow('bag', bagId)) as Bag | undefined
  await mutate('bag', bagId, { tags: toggleBagTag(row?.tags, tag) })
}

/** Where the bag is kept; null clears it. */
export function setLocation(bagId: string, location: string | null): Promise<unknown> {
  return mutate('bag', bagId, { location })
}

export function undoBagEvent(eventId: string): Promise<unknown> {
  return remove('bag_event', eventId)
}

/** Off the extra-photos page: the server may read the label now (a no-op for any other bag). */
export async function readLabelNow(bagId: string): Promise<void> {
  const row = (await getRow('bag', bagId)) as Bag | undefined
  if (row?.review_state === 'capturing') await mutate('bag', bagId, { review_state: 'needs_review' })
}

export function retryExtraction(bagId: string): Promise<unknown> {
  return mutate('extraction', bagId, { status: 'queued', queued_at: nowIso() })
}

/** Read the label again (e.g. to translate it); the new reading replaces the details when it's done (see autofill). */
export function rereadLabel(bagId: string): Promise<unknown> {
  return mutate('extraction', bagId, { status: 'queued', queued_at: nowIso(), reread_at: nowIso() })
}

// ---- Review ---------------------------------------------------------------

export const REVIEW_FIELDS = [
  'roaster',
  'name',
  'roast_date',
  'weight_g',
  'origin',
  'producer',
  'variety',
  'process',
  'roast_level',
  'altitude',
  'tasting_notes',
  'notes',
] as const
export type ReviewField = (typeof REVIEW_FIELDS)[number]
export type ReviewForm = Record<ReviewField, string>

export function emptyForm(): ReviewForm {
  return Object.fromEntries(REVIEW_FIELDS.map((f) => [f, ''])) as ReviewForm
}

/** The roaster name exactly as the label reader read it ('' if none). */
export function labelRoaster(ex: Extraction | undefined): string {
  const v = ex?.status === 'done' ? ex.raw?.roaster : null
  return typeof v === 'string' ? v.trim() : ''
}

const ORIGINAL_LABELS = {
  coffee_name: 'Name',
  origin: 'Origin',
  producer: 'Producer',
  variety: 'Variety',
  process: 'Process',
  roast_level: 'Roast',
  altitude: 'Altitude',
  tasting_notes: 'Tasting notes',
  other_notes: 'Notes',
} as const

/** The label's own wording of the fields the reader translated, for the notes ('' if none). */
export function originalText(raw: Extraction['raw']): string {
  const o = raw?.original
  if (!o || typeof o !== 'object') return ''
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const parts = Object.entries(ORIGINAL_LABELS).flatMap(([k, label]) => {
    const v = o[k as keyof typeof ORIGINAL_LABELS]
    const text = Array.isArray(v) ? v.map(s).filter(Boolean).join(', ') : s(v)
    return text ? [`${label}: ${text}`] : []
  })
  // One line: the notes field is a single-line input
  return parts.length ? `Original label — ${parts.join('; ')}` : ''
}

/**
 * Form values suggested by the label reader; unknown stays blank, never guessed. The roaster is
 * unified with one already in the inventory when the names are close (see matchRoaster).
 */
export function suggestionsFrom(
  ex: Extraction | undefined,
  aliases: Alias[],
  roasters: Roaster[] = [],
  coffees: Coffee[] = [],
): Partial<ReviewForm> {
  const raw = ex?.status === 'done' ? ex.raw : null
  if (!raw) return {}
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const roaster = s(raw.roaster) && canonicalize(s(raw.roaster), aliases, 'roaster')
  const out: Partial<ReviewForm> = {
    roaster: roaster && (matchRoaster(roaster, roasters)?.name ?? roaster),
    name: s(raw.coffee_name),
    roast_date: parseRoastDate(s(raw.roast_date)) ?? '',
    weight_g: String(parseWeightGrams(s(raw.weight)) ?? ''),
    origin: s(raw.origin) && canonicalize(s(raw.origin), aliases, 'origin'),
    producer: s(raw.producer),
    variety: s(raw.variety) && canonicalize(s(raw.variety), aliases, 'variety'),
    process: s(raw.process) && sameAsExisting(processOf(s(raw.process), aliases), coffees.map((c) => c.process)),
    roast_level: s(raw.roast_level) && canonicalize(s(raw.roast_level), aliases, 'roast_level'),
    altitude: s(raw.altitude),
    tasting_notes: Array.isArray(raw.tasting_notes) ? raw.tasting_notes.map(s).filter(Boolean).join(', ') : '',
    // Translated labels keep their own wording in the notes
    notes: [s(raw.other_notes), originalText(raw)].filter(Boolean).join(' | '),
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v)) as Partial<ReviewForm>
}

export function formFromCoffee(coffee: Coffee | undefined, roaster: Roaster | undefined, bag: { roast_date: string | null; weight_g: number | null }): ReviewForm {
  return {
    roaster: roaster?.name ?? '',
    name: coffee?.name ?? '',
    roast_date: bag.roast_date ?? '',
    weight_g: bag.weight_g != null ? String(bag.weight_g) : '',
    origin: coffee?.origin ?? '',
    producer: coffee?.producer ?? '',
    variety: coffee?.variety ?? '',
    process: coffee?.process ?? '',
    roast_level: coffee?.roast_level ?? '',
    altitude: coffee?.altitude ?? '',
    tasting_notes: (coffee?.tasting_notes ?? []).join(', '),
    notes: coffee?.notes ?? '',
  }
}

const orNull = (v: string) => v.trim() || null

export interface SaveReviewInput {
  bagId: string
  form: ReviewForm
  flavorTags: string[] | null // null: derive from tasting notes
  roasters: Roaster[]
  coffees: Coffee[]
  aliases: Alias[]
  currentCoffeeId: string | null
  suggestions: Partial<ReviewForm>
  hasExtraction: boolean
  /**
   * Filled in automatically from the label, not confirmed by a person: the bag stays "needs review",
   * and new roaster/coffee ids are derived from the data so devices doing this at once agree.
   */
  auto?: boolean
}

/** "Looks right" / Save: link or create roaster and coffee (re-buys reuse the coffee), mark the bag reviewed. */
export async function saveReview(input: SaveReviewInput): Promise<void> {
  const { form, aliases } = input
  const roasterName = canonicalize(form.roaster, aliases, 'roaster')
  let roasterId: string | null = null
  if (roasterName) {
    const existing = input.roasters.find(
      (r) => normalize(r.name ?? '') === normalize(roasterName) || (r.aliases ?? []).some((a) => normalize(a) === normalize(roasterName)),
    )
    roasterId = existing?.id ?? (input.auto ? stableId(`roaster:${normalize(roasterName)}`) : uuidv7())
    if (!existing) await mutate('roaster', roasterId, { name: roasterName })
  }

  const name = orNull(form.name)
  const rebuy = name
    ? input.coffees.find((c) => c.roaster_id === roasterId && normalize(c.name ?? '') === normalize(name))
    : undefined
  const coffeeId = rebuy?.id ?? input.currentCoffeeId ?? (input.auto ? stableId(`coffee:${input.bagId}`) : uuidv7())
  const tastingNotes = form.tasting_notes.split(',').map((t) => t.trim()).filter(Boolean)
  // A value already in the inventory up to case and punctuation is saved with that spelling
  const existing = (field: 'origin' | 'producer' | 'variety' | 'process' | 'roast_level', value: string) =>
    orNull(sameAsExisting(value.trim(), input.coffees.map((c) => c[field])))
  await mutate('coffee', coffeeId, {
    roaster_id: roasterId,
    name,
    origin: existing('origin', canonicalize(form.origin, aliases, 'origin')),
    producer: existing('producer', form.producer),
    variety: existing('variety', canonicalize(form.variety, aliases, 'variety')),
    process: existing('process', processOf(form.process, aliases)),
    roast_level: existing('roast_level', canonicalize(form.roast_level, aliases, 'roast_level')),
    altitude: orNull(form.altitude),
    tasting_notes: tastingNotes,
    flavor_tags: input.flavorTags ?? tagsFromNotes(tastingNotes),
    notes: orNull(form.notes),
  })

  const grams = parseFloat(form.weight_g)
  await mutate('bag', input.bagId, {
    coffee_id: coffeeId,
    roast_date: orNull(form.roast_date),
    weight_g: Number.isFinite(grams) ? grams : null,
    review_state: input.auto ? 'needs_review' : 'reviewed',
  })

  if (input.hasExtraction) {
    // Per-field correction rate of the label reader (scope pitfall #3)
    const corrected = REVIEW_FIELDS.filter((f) => input.suggestions[f] !== undefined && normalize(input.suggestions[f]!) !== normalize(form[f]))
    await mutate('extraction', input.bagId, { corrected_fields: corrected })
  }
}

/**
 * The label reader is trusted by default: as soon as a new bag's label is read, its details are saved
 * as if confirmed, but the bag keeps "needs review" (a badge) until someone presses "Looks right".
 * Returns false when there is nothing to fill in (label unreadable), leaving the bag untitled.
 */
export async function applyExtraction(
  bagId: string,
  ex: Extraction,
  data: { roasters: Roaster[]; coffees: Coffee[]; aliases: Alias[] },
  current?: { bag: Bag; coffee: Coffee; roaster: Roaster | undefined },
): Promise<boolean> {
  const suggestions = suggestionsFrom(ex, data.aliases, data.roasters, data.coffees)
  if (Object.keys(suggestions).length === 0) return false
  let form = { ...emptyForm(), ...suggestions }
  let flavorTags: string[] | null = null
  if (current) {
    // Read again: the new reading replaces what it has; details it lacks, the person's own notes
    // and flavor tags stay
    const before = formFromCoffee(current.coffee, current.roaster, current.bag)
    form = { ...before, ...suggestions }
    const old = before.notes.trim()
    if (old && suggestions.notes && !normalize(suggestions.notes).includes(normalize(old))) form.notes = `${suggestions.notes} | ${old}`
    const notes = form.tasting_notes.split(',').map((t) => t.trim()).filter(Boolean)
    flavorTags = [...new Set([...(current.coffee.flavor_tags ?? []), ...tagsFromNotes(notes)])]
  }
  await saveReview({
    bagId,
    form,
    flavorTags,
    ...data,
    currentCoffeeId: current?.bag.coffee_id ?? null,
    suggestions,
    hasExtraction: false, // corrections are counted when a person confirms
    auto: true,
  })
  return true
}
