// Fill in new bags from their label as soon as the server has read it (see applyExtraction).
import { applyExtraction } from './actions'
import { listRows, onChange } from './db/local'
import type { Alias, Bag, Coffee, Extraction, Roaster } from './domain/types'

/** Bags still waiting for details whose label has been read; fills each one in. Returns the ids filled. */
export async function fillFromLabels(): Promise<string[]> {
  const [bags, extractions] = (await Promise.all([listRows('bag'), listRows('extraction')])) as [Bag[], Extraction[]]
  const done = new Map(extractions.filter((x) => x.status === 'done').map((x) => [x.id, x]))
  const filled: string[] = []
  for (const bag of bags) {
    const ex = done.get(bag.id)
    if (bag.review_state !== 'needs_review' || bag.coffee_id || !ex) continue
    // Re-read each time: the previous bag may have added the roaster or coffee this one reuses
    const [roasters, coffees, aliases] = (await Promise.all([listRows('roaster'), listRows('coffee'), listRows('alias')])) as [
      Roaster[],
      Coffee[],
      Alias[],
    ]
    if (await applyExtraction(bag.id, ex, { roasters, coffees, aliases })) filled.push(bag.id)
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
