<script lang="ts">
  // The household's own labels on a bag: tap a tag to put it on or take it off, or add a new one
  import { toggleTag } from '../lib/actions'
  import type { BagView } from '../lib/domain/inventory'
  import { knownTags, tidyTag } from '../lib/domain/tags'
  import { bags } from '../lib/state/live.svelte'

  let { view }: { view: BagView } = $props()

  const known = $derived(knownTags(bags.rows))
  // This bag's tags first (in the order they were added), then the rest
  const all = $derived([...view.tags, ...known.filter((t) => !view.tags.includes(t))])
  let adding = $state(false)
  let text = $state('')

  async function add(e: SubmitEvent) {
    e.preventDefault()
    const tag = tidyTag(text, known)
    text = ''
    adding = false
    if (tag && !view.tags.includes(tag)) await toggleTag(view.id, tag)
  }
</script>

<div class="tags" role="group" aria-label="Tags">
  {#each all as t (t)}
    <button class="chip" class:on={view.tags.includes(t)} aria-pressed={view.tags.includes(t)} onclick={() => toggleTag(view.id, t)}
      >{view.tags.includes(t) ? '✓ ' : ''}{t}</button
    >
  {/each}
  {#if adding}
    <form onsubmit={add}>
      <!-- svelte-ignore a11y_autofocus -->
      <input type="text" bind:value={text} placeholder="New tag" aria-label="New tag" autofocus onblur={() => !text.trim() && (adding = false)} />
      <button class="primary" type="submit" disabled={!text.trim()}>Add</button>
    </form>
  {:else}
    <button class="chip new" onclick={() => (adding = true)}>+ Tag</button>
  {/if}
</div>

<style>
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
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
    min-height: 40px;
  }
  form button {
    min-height: 40px;
  }
</style>
