<script lang="ts">
  import BagCard from '../components/BagCard.svelte'
  import BagPanel from '../components/BagPanel.svelte'
  import CaptureButton from '../components/CaptureButton.svelte'
  import FilterSheet from '../components/FilterSheet.svelte'
  import BrewShortcut from '../components/BrewShortcut.svelte'
  import { shortcutsFor } from '../lib/state/shortcuts.svelte'
  import { FLAVOR_FAMILIES } from '../lib/domain/flavors'
  import { GROUP_LABELS, SORT_LABELS, groupViews, type BagView, type GroupKey, type SortKey } from '../lib/domain/inventory'
  import { isFilterActive, matchesFilter, type Facet, type StateChip } from '../lib/domain/search'
  import { header } from '../lib/state/header.svelte'
  import { tick } from 'svelte'
  import { currentLayout } from '../lib/state/device.svelte'
  import { inventory } from '../lib/state/inventory.svelte'
  import { bags } from '../lib/state/live.svelte'
  import { navigate } from '../lib/state/router.svelte'

  const layout = $derived(currentLayout())
  const shortcuts = $derived(shortcutsFor())
  const STATE_CHIPS: { key: StateChip; label: string }[] = [
    { key: 'low', label: 'Low' },
    { key: 'frozen', label: 'Frozen' },
  ]

  // The filter sheet: every facet (More) or just one (Location, Roaster and Origin chips)
  let sheet = $state<Facet[] | null | false>(false)
  let menu = $state<'sort' | 'group' | null>(null)
  let searchOpen = $state(inventory.text !== '')
  let searchInput = $state<HTMLInputElement>()
  let selectedId = $state<string | null>(null)

  const live = $derived(inventory.views)
  const searching = $derived(inventory.hits !== null)
  const filtering = $derived(isFilterActive(inventory.filter))
  const visible = $derived(
    new Set(live.filter((v) => matchesFilter(v, inventory.filter) && (!inventory.hits || inventory.hits.has(v.id))).map((v) => v.id)),
  )

  // Search results: one list by relevance, finished bags included (greyed)
  const results = $derived(
    searching
      ? live.filter((v) => visible.has(v.id)).sort((a, b) => inventory.hits!.get(b.id)!.score - inventory.hits!.get(a.id)!.score)
      : [],
  )

  // Browsing: sections by status, origin, roaster or roast; or one flat list
  const sections = $derived(groupViews(live, inventory.group, inventory.sort, layout))

  // Bags on hand (finished ones don't count), and how many the filters leave
  const stock = $derived(live.filter((v) => v.state !== 'finished').length)
  const shownStock = $derived(live.filter((v) => v.state !== 'finished' && visible.has(v.id)).length)

  // These have their own chips; More counts the rest
  const TOP_FACETS: { key: Facet; label: string }[] = [
    { key: 'location', label: 'Location' },
    { key: 'roaster', label: 'Roaster' },
    { key: 'country', label: 'Origin' },
  ]
  const activeChips = $derived([...inventory.filter.process, ...inventory.filter.roast_level])

  function toggleState(key: StateChip) {
    const s = inventory.filter.states
    inventory.filter = { ...inventory.filter, states: s.includes(key) ? s.filter((x) => x !== key) : [...s, key] }
  }

  // Tags in use get their own chips; suggestions nobody used yet don't
  const usedTags = $derived([...new Set(live.filter((v) => v.state !== 'finished').flatMap((v) => v.tags))].sort())

  function toggleTagFilter(tag: string) {
    const t = inventory.filter.tags
    inventory.filter = { ...inventory.filter, tags: t.includes(tag) ? t.filter((x) => x !== tag) : [...t, tag] }
  }

  function toggleFamily(id: string) {
    const f = inventory.filter.families
    inventory.filter = { ...inventory.filter, families: f.includes(id) ? f.filter((x) => x !== id) : [...f, id] }
  }

  function select(id: string) {
    if (layout === 'station') selectedId = selectedId === id ? null : id
    else navigate(`/bag/${id}`)
  }

  function setSort(key: SortKey) {
    inventory.sort = key
    menu = null
  }

  function setGroup(key: GroupKey) {
    inventory.group = key
    menu = null
  }

  // Swiping back on the station closes the open bag first
  $effect(() => {
    const onback = (e: Event) => {
      if (layout !== 'station' || !selectedId) return
      e.preventDefault()
      selectedId = null
    }
    window.addEventListener('swipeback', onback)
    return () => window.removeEventListener('swipeback', onback)
  })

  async function openSearch() {
    searchOpen = true
    await tick()
    searchInput?.focus()
  }

  function closeSearch() {
    inventory.text = ''
    searchOpen = false
  }

  // Phone header: photo/list toggle and Add bags, next to the title
  $effect(() => {
    if (layout !== 'phone') return
    header.actions = headerActions
    return () => {
      if (header.actions === headerActions) header.actions = null
    }
  })
</script>

{#snippet displayToggle()}
  <div class="toggle" role="group" aria-label="Show bags as">
    <button class="icon" aria-label="Photos" aria-pressed={inventory.display === 'photos'} onclick={() => (inventory.display = 'photos')}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
        ><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></svg
      >
    </button>
    <button class="icon" aria-label="List" aria-pressed={inventory.display === 'list'} onclick={() => (inventory.display = 'list')}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"
        ><path d="M4 6h16M4 12h16M4 18h16" /></svg
      >
    </button>
  </div>
{/snippet}

{#snippet headerActions()}
  {@render displayToggle()}
  <CaptureButton compact />
{/snippet}

{#snippet controls()}
  <div class="chips" role="toolbar" aria-label="Filters">
    {#if layout === 'phone' && !searchOpen}
      <button class="chip icon-chip" aria-label="Search beans" onclick={openSearch}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"
          ><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5 5" /></svg
        >
      </button>
    {/if}
    {#if layout === 'station'}{@render displayToggle()}{/if}
    {#each TOP_FACETS as f (f.key)}
      {@const on = inventory.filter[f.key]}
      <button class="chip" class:on={on.length > 0} onclick={() => (sheet = [f.key])}
        >{on.length === 1 ? on[0] : on.length ? `${f.label} · ${on.length}` : f.label}</button
      >
    {/each}
    <button class="chip" class:on={inventory.group !== 'state'} aria-expanded={menu === 'group'} onclick={() => (menu = menu === 'group' ? null : 'group')}
      >Group: {GROUP_LABELS[inventory.group]}</button
    >
    <button class="chip" aria-expanded={menu === 'sort'} onclick={() => (menu = menu === 'sort' ? null : 'sort')}>Sort: {SORT_LABELS[inventory.sort]}</button>
    {#each usedTags as t (t)}
      <button class="chip" class:on={inventory.filter.tags.includes(t)} aria-pressed={inventory.filter.tags.includes(t)} onclick={() => toggleTagFilter(t)}
        >#{t}</button
      >
    {/each}
    {#each STATE_CHIPS as c (c.key)}
      <button
        class="chip"
        class:on={inventory.filter.states.includes(c.key)}
        aria-pressed={inventory.filter.states.includes(c.key)}
        onclick={() => toggleState(c.key)}>{c.label}</button
      >
    {/each}
    {#each FLAVOR_FAMILIES as f (f.id)}
      <button
        class="chip"
        class:on={inventory.filter.families.includes(f.id)}
        aria-pressed={inventory.filter.families.includes(f.id)}
        onclick={() => toggleFamily(f.id)}>{f.label}</button
      >
    {/each}
    <button class="chip" class:on={activeChips.length > 0} onclick={() => (sheet = null)}
      >More{activeChips.length ? ` · ${activeChips.length}` : ''}</button
    >
    {#if filtering || searching}
      <button class="chip clear" onclick={() => inventory.clear()}>Clear</button>
    {/if}
  </div>
  {#if menu === 'sort'}
    <div class="sort-menu" role="menu" aria-label="Sort">
      {#each Object.entries(SORT_LABELS) as [key, label] (key)}
        <button role="menuitemradio" aria-checked={inventory.sort === key} class:on={inventory.sort === key} onclick={() => setSort(key as SortKey)}
          >{label}</button
        >
      {/each}
    </div>
  {:else if menu === 'group'}
    <div class="sort-menu" role="menu" aria-label="Group by">
      {#each Object.entries(GROUP_LABELS) as [key, label] (key)}
        <button role="menuitemradio" aria-checked={inventory.group === key} class:on={inventory.group === key} onclick={() => setGroup(key as GroupKey)}
          >{label}</button
        >
      {/each}
    </div>
  {/if}
{/snippet}

{#snippet list(views: BagView[])}
  <div class="list {inventory.display === 'list' ? 'rows' : layout}">
    {#each views as v (v.id)}
      <div class="cell" hidden={!visible.has(v.id)}>
        <BagCard
          view={v}
          rest={inventory.rest}
          {layout}
          display={inventory.display}
          why={inventory.hits?.get(v.id)?.why ?? null}
          selected={selectedId === v.id}
          onselect={select}
        />
      </div>
    {/each}
  </div>
{/snippet}

<div class="inventory {layout}" class:search-open={searchOpen} class:with-panel={layout === 'station' && selectedId}>
  <div class="main">
    {#if layout === 'station'}
      {@render controls()}
      {#if shortcuts.length}
        <div class="shortcuts" aria-label="Brew again">
          {#each shortcuts as s (s.brew.id)}<BrewShortcut shortcut={s} compact />{/each}
        </div>
      {/if}
    {/if}

    {#if bags.loaded && inventory.views.length === 0}
      <div class="empty card">
        <strong>No beans yet</strong>
        <p class="muted">{layout === 'station' ? 'Add bags from your phone.' : 'Photograph the front of each bag to add it.'}</p>
      </div>
    {:else if searching}
      <section>
        <h2>{results.length} result{results.length === 1 ? '' : 's'}</h2>
        {#if results.length}{@render list(results)}{:else}<p class="muted">Nothing matches “{inventory.text}”.</p>{/if}
      </section>
    {:else}
      {#if stock > 0}
        <p class="total muted">{filtering && shownStock !== stock ? `${shownStock} of ${stock} bags` : `${stock} bag${stock === 1 ? '' : 's'}`}</p>
      {/if}
      {#each sections as s (s.id)}
        {@const shown = s.views.filter((v) => visible.has(v.id)).length}
        <section hidden={shown === 0}>
          <h2>{s.label} ({shown})</h2>
          {@render list(s.views)}
        </section>
      {/each}
      {#if filtering && visible.size === 0}
        <p class="muted">No bags match these filters.</p>
      {/if}
    {/if}
  </div>

  {#if layout === 'station' && selectedId && inventory.byId.get(selectedId)}
    <BagPanel view={inventory.byId.get(selectedId)!} onclose={() => (selectedId = null)} />
  {/if}
</div>

{#if layout === 'phone'}
  <div class="dock">
    {#if searchOpen}
      <div class="search-row">
        <input
          type="search"
          class="search"
          placeholder="Search beans"
          bind:this={searchInput}
          bind:value={inventory.text}
          aria-label="Search beans"
          onkeydown={(e) => e.key === 'Escape' && closeSearch()}
        />
        <button class="icon" aria-label="Close search" onclick={closeSearch}>✕</button>
      </div>
    {/if}
    {@render controls()}
  </div>
{/if}

{#if sheet !== false}
  <FilterSheet only={sheet} onclose={() => (sheet = false)} />
{/if}

<style>
  .inventory.phone {
    padding-bottom: 72px; /* room for the docked chips */
  }
  .inventory.phone.search-open {
    padding-bottom: 128px; /* + the search box */
  }
  .inventory.station {
    display: flex;
    gap: 16px;
    align-items: flex-start;
  }
  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .total {
    margin: 0 0 -8px;
    font-size: 14px;
  }
  .shortcuts {
    display: flex;
    gap: 12px;
  }
  .shortcuts :global(button) {
    min-height: 72px;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .list.phone {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .list.rows {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .list.station {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
    gap: 12px;
  }
  .cell[hidden],
  section[hidden] {
    display: none;
  }
  .chips {
    display: flex;
    gap: 8px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .chip {
    flex: none;
    white-space: nowrap;
  }
  .station .chip {
    min-height: 56px;
  }
  .chip.on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .chip.clear {
    border-style: dashed;
  }
  .sort-menu {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .sort-menu .on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .empty {
    text-align: center;
    padding: 32px 16px;
  }
  .empty p {
    margin: 8px 0 0;
  }
  .dock {
    position: fixed;
    left: 0;
    right: 0;
    bottom: calc(57px + var(--bottom-inset));
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 16px;
    background: var(--bg);
    border-top: 1px solid var(--border);
  }
  .dock .chip {
    min-height: 40px;
  }
  .toggle {
    flex: none;
    display: flex;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    overflow: hidden;
  }
  .toggle .icon {
    min-height: 38px;
    min-width: 38px;
    padding: 0 7px;
    border: none;
    border-radius: 0;
    background: var(--surface);
    color: var(--text-muted);
  }
  .station .toggle .icon {
    min-height: 56px;
    min-width: 56px;
  }
  .toggle .icon[aria-pressed='true'] {
    background: var(--accent);
    color: var(--accent-text);
  }
  .icon-chip {
    display: inline-flex;
    align-items: center;
    padding: 0 12px;
  }
  .search-row {
    display: flex;
    gap: 8px;
  }
  .search-row .icon {
    flex: none;
    min-width: var(--tap);
  }
  .search {
    min-height: var(--tap);
    padding: 0 14px;
    border-radius: var(--radius);
    border: 1px solid var(--border);
    background: var(--surface);
    width: 100%;
  }
</style>
