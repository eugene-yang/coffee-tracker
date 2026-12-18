<script lang="ts">
  // Where the bag is kept: tap a place already in use (again to clear it), or type a new one
  import { setLocation } from '../lib/actions'
  import type { BagView } from '../lib/domain/inventory'
  import { knownLocations, tidyLocation } from '../lib/domain/location'
  import { bags } from '../lib/state/live.svelte'

  let { view }: { view: BagView } = $props()

  const known = $derived(knownLocations(bags.rows))
  let adding = $state(false)
  let text = $state('')

  async function add(e: SubmitEvent) {
    e.preventDefault()
    const location = tidyLocation(text, known)
    text = ''
    adding = false
    if (location) await setLocation(view.id, location)
  }
</script>

<div class="location" role="group" aria-label="Storage location">
  <span class="muted label">Stored in</span>
  {#each known as l (l)}
    {@const on = view.location === l}
    <button class="chip" class:on aria-pressed={on} onclick={() => setLocation(view.id, on ? null : l)}>{on ? '✓ ' : ''}{l}</button>
  {/each}
  {#if adding}
    <form onsubmit={add}>
      <!-- svelte-ignore a11y_autofocus -->
      <input type="text" bind:value={text} placeholder="e.g. Freezer drawer 2" aria-label="New location" autofocus onblur={() => !text.trim() && (adding = false)} />
      <button class="primary" type="submit" disabled={!text.trim()}>Save</button>
    </form>
  {:else}
    <button class="chip new" onclick={() => (adding = true)}>+ Location</button>
  {/if}
</div>

<style>
  .location {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .label {
    flex: 1 1 100%;
    font-size: 14px;
  }
  .chip {
    min-height: 40px;
    padding: 0 14px;
  }
  .chip.on {
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }
  .chip.new {
    border-style: dashed;
    color: var(--text-muted);
  }
  form {
    display: flex;
    gap: 8px;
    flex: 1 1 100%;
  }
  form input {
    flex: 1;
    min-width: 0;
    min-height: 40px;
  }
  form button {
    min-height: 40px;
  }
</style>
