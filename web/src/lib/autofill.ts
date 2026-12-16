// Fill in new bags from their label as soon as the server has read it, and bags whose label someone
// asked to read again (see applyExtraction).
import { applyExtraction } from './actions'
import { listRows, mutate, onChange } from './db/local'
import type { Alias, Bag, Coffee, Extraction, Roaster } from './domain/types'

/** Bags still waiting for details, or read again, whose label has been read; fills each one in. Returns the ids filled. */
export async function fillFromLabels(): Promise<string[]> {
  const [bags, extractions] = (await Promise.all([listRows('bag'), listRows('extraction')])) as [Bag[], Extraction[]]
  const done = new Map(extractions.filter((x) => x.status === 'done').map((x) => [x.id, x]))
  const filled: string[] = []
  for (const bag of bags) {
    const ex = done.get(bag.id)
    if (!ex) continue
    const reread = !!ex.reread_at
    if (!reread && (bag.review_state !== 'needs_review' || bag.coffee_id)) continue
    // Re-read each time: the previous bag may have added the roaster or coffee this one reuses
    const [roasters, coffees, aliases] = (await Promise.all([listRows('roaster'), listRows('coffee'), listRows('alias')])) as [
      Roaster[],
      Coffee[],
      Alias[],
    ]
    const coffee = reread ? coffees.find((c) => c.id === bag.coffee_id) : undefined
    const current = coffee && { bag, coffee, roaster: roasters.find((r) => r.id === coffee.roaster_id) }
    if (await applyExtraction(bag.id, ex, { roasters, coffees, aliases }, current)) filled.push(bag.id)
    if (reread) await mutate('extraction', bag.id, { reread_at: null })
  }
  return filled
}

let running = false
let again = false

async function run(): Promise<void> {
  if (running) {
    again = true
    return
  }
  running = true
  try {
    do {
      again = false
      await fillFromLabels()
    } while (again)
  } catch (e) {
    console.error('filling bags from labels failed', e)
  } finally {
    running = false
  }
}

export function startAutofill(): void {
  onChange((table) => {
    if (table === 'extraction' || table === 'bag') void run()
  })
  void run()
}
