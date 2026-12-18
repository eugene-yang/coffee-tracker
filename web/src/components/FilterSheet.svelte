<script lang="ts">
  import { facetCounts, type Facet } from '../lib/domain/search'
  import { inventory } from '../lib/state/inventory.svelte'

  // `only`: show just these facets (the Location, Roaster and Origin chips each open the sheet on their own)
  let { onclose, only = null }: { onclose: () => void; only?: Facet[] | null } = $props()

  const ALL_FACETS: { key: Facet; label: string }[] = [
    { key: 'location', label: 'Location' },
    { key: 'country', label: 'Origin' },
    { key: 'roaster', label: 'Roaster' },
    { key: 'roast_level', label: 'Roast type' },
    { key: 'process', label: 'Process' },
  ]
  const facets = $derived(
    ALL_FACETS.filter((f) => !only || only.includes(f.key))
      .map((f) => ({ f, values: facetCounts(inventory.views, inventory.filter, f.key) }))
      .filter((x) => x.values.length),
  )

  function toggle(facet: Facet, value: string) {
    const list = inventory.filter[facet]
    inventory.filter = {
      ...inventory.filter,
      [facet]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value],
    }
  }
</script>

<div class="backdrop" role="presentation" onclick={onclose}></div>
<div class="sheet" role="dialog" aria-label={only?.length === 1 ? (ALL_FACETS.find((f) => f.key === only[0])?.label ?? 'Filters') : 'Filters'}>
  {#each facets as { f, values } (f.key)}
      <section>
        <h2>{f.label}</h2>
        <div class="chips">
          {#each values as [value, count] (value)}
            <button
              class="chip"
              class:on={inventory.filter[f.key].includes(value)}
              aria-pressed={inventory.filter[f.key].includes(value)}
              onclick={() => toggle(f.key, value)}>{value} <span class="count">{count}</span></button
            >
          {/each}
        </div>
      </section>
  {:else}
    <p class="muted">{only?.[0] === 'location' ? 'No locations yet. Set one on a bag: open it and tap + Location.' : 'Nothing to filter yet.'}</p>
  {/each}
  <div class="actions">
    <button
      onclick={() => {
        if (only) inventory.filter = { ...inventory.filter, ...Object.fromEntries(only.map((k) => [k, []])) }
        else inventory.clear()
      }}>Clear</button
    >
    <button class="primary" onclick={onclose}>Done</button>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    background: rgb(0 0 0 / 0.5);
    z-index: 30;
  }
  .sheet {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 31;
    max-height: 80dvh;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 20px 16px calc(16px + var(--bottom-inset));
    background: var(--surface);
    border-radius: 16px 16px 0 0;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .chip.on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .count {
    color: var(--text-muted);
    font-size: 13px;
    margin-left: 4px;
  }
  .actions {
    display: grid;
    grid-template-columns: 1fr 2fr;
    gap: 12px;
  }
</style>
