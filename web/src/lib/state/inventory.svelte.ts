// Inventory view-model: derived bag views, search index and the current query (per device).
import {
  DEFAULT_DOSE_G,
  DEFAULT_REST_WINDOW,
  DEFAULT_SORT,
  REST_WINDOW_SETTING,
  buildBagViews,
  type GroupKey,
  type RestWindow,
  type SortKey,
} from '../domain/inventory'
import { AliasIndex, EMPTY_FILTER, buildIndex, search, type InventoryFilter } from '../domain/search'
import { gramsUsedByBag, lastDoseByBag } from '../domain/brew'
import { aliases, bagEvents, bags, brews, coffees, photos, roasters, settingValue } from './live.svelte'

export const DOSE_SETTING = 'default_dose_g'

export type Display = 'photos' | 'list'

// How this device shows the inventory (photos or a plain list, and the grouping) is remembered here
function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return allowed.includes(v as T) ? (v as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // blocked storage: the choice lasts for this session
  }
}

class InventoryState {
  // Ages and freshness move with the clock; refresh every 10 minutes
  now = $state(new Date())

  rest = $derived(settingValue<RestWindow>(REST_WINDOW_SETTING, DEFAULT_REST_WINDOW))
  doseG = $derived(settingValue<number>(DOSE_SETTING, DEFAULT_DOSE_G))

  views = $derived(
    buildBagViews(
      { bags: bags.rows, coffees: coffees.rows, roasters: roasters.rows, events: bagEvents.rows, photos: photos.rows },
      { now: this.now, rest: this.rest, doseG: this.doseG, usedG: gramsUsedByBag(brews.rows), lastDoseG: lastDoseByBag(brews.rows) },
    ),
  )
  byId = $derived(new Map(this.views.map((v) => [v.id, v])))
  aliasIndex = $derived(new AliasIndex(aliases.rows))
  index = $derived(buildIndex(this.views, this.aliasIndex))

  // Query state (not synced): search text, chips, sort
  text = $state('')
  filter = $state<InventoryFilter>({ ...EMPTY_FILTER })
  sort = $state<SortKey>(DEFAULT_SORT)
  #display = $state<Display>(read('coffee.inventory.display', ['photos', 'list'], 'photos'))
  #group = $state<GroupKey>(read('coffee.inventory.group', ['state', 'country', 'roaster', 'roast', 'none'], 'state'))

  get display(): Display {
    return this.#display
  }
  set display(v: Display) {
    this.#display = v
    write('coffee.inventory.display', v)
  }
  get group(): GroupKey {
    return this.#group
  }
  set group(v: GroupKey) {
    this.#group = v
    write('coffee.inventory.group', v)
  }

  hits = $derived(search(this.index, this.text))

  constructor() {
    setInterval(() => (this.now = new Date()), 10 * 60_000)
  }

  clear() {
    this.text = ''
    this.filter = { ...EMPTY_FILTER }
  }
}

export const inventory = new InventoryState()
