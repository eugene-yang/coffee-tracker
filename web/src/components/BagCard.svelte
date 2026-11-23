<script lang="ts">
  // One bag in the inventory: a grid tile on the station, a list row on the phone
  import FreshnessBar from './FreshnessBar.svelte'
  import Photo from './Photo.svelte'
  import type { BagView, RestWindow } from '../lib/domain/inventory'
  import type { SearchHit } from '../lib/domain/search'

  let {
    view,
    rest,
    layout,
    display = 'photos',
    why = null,
    selected = false,
    onselect,
  }: {
    view: BagView
    rest: RestWindow
    layout: 'phone' | 'station'
    display?: 'photos' | 'list'
    why?: SearchHit['why']
    selected?: boolean
    onselect: (id: string) => void
  } = $props()

  const WHY_LABELS: Record<string, string> = { producer: 'producer', variety: 'variety', flavor: 'notes', notes: 'notes' }
  // List rows fit everything on two lines: name, then roaster · origin · state · amount
  const status = $derived(
    view.state === 'frozen'
      ? '❄ Frozen'
      : view.state === 'finished'
        ? 'Finished'
        : view.freshness === 'resting'
          ? `Ready in ${view.readyInDays}d`
          : view.ageDays != null
            ? `Day ${view.ageDays}`
            : null,
  )
  const amount = $derived(
    view.gramsLeft == null ? null : view.lastCup ? 'Last cup' : view.cupsLeft === 1 ? '~1 cup' : `~${view.cupsLeft} cups`,
  )
</script>

{#if display === 'list'}
  <button class="bag row" class:selected class:finished={view.state === 'finished'} onclick={() => onselect(view.id)}>
    <span class="info">
      <span class="top">
        <span class="name">{view.title}</span>
        {#each view.tags as t (t)}<span class="tag">{t}</span>{/each}
        {#if view.needsReview}<span class="badge" title="Details read from the label — open to confirm">Review</span>{/if}
      </span>
      <span class="sub">
        {#if view.roasterName}<span class="roaster">{view.roasterName}</span>{/if}
        {[view.country, status].filter(Boolean).join(' · ')}
      </span>
      {#if why}<span class="why">{WHY_LABELS[why.field] ?? why.field}: {why.text}</span>{/if}
    </span>
    {#if amount}<span class="amount side" class:low={view.lastCup}>{amount}</span>{/if}
  </button>
{:else}
<button class="bag {layout}" class:selected class:finished={view.state === 'finished'} onclick={() => onselect(view.id)}>
  <span class="thumb"><Photo id={view.photoIds[0]} alt="" /></span>
  <span class="info">
    {#if view.roasterName || view.needsReview}
      <span class="top">
        {#if view.roasterName}<span class="roaster">{view.roasterName}</span>{/if}
        {#if view.needsReview}<span class="badge" title="Details read from the label — open to confirm">Review</span>{/if}
      </span>
    {/if}
    <span class="name">{view.title}</span>
    {#if view.subtitle}<span class="sub">{view.subtitle}</span>{/if}
    {#if view.tags.length}<span class="tags">{#each view.tags as t (t)}<span class="tag">{t}</span>{/each}</span>{/if}
    {#if why}<span class="why">{WHY_LABELS[why.field] ?? why.field}: {why.text}</span>{/if}
    <FreshnessBar {view} {rest} />
    {#if amount}
      <span class="amount" class:low={view.lastCup}
        >{amount}{#if view.gramsLeft != null}<small> · {Math.round(view.gramsLeft)} g</small>{/if}</span
      >
    {/if}
  </span>
</button>
{/if}

<style>
  .bag {
    display: flex;
    gap: 12px;
    width: 100%;
    padding: 0;
    text-align: left;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    overflow: hidden;
    content-visibility: auto;
  }
  .bag.selected {
    border-color: var(--accent);
  }
  .bag.finished {
    opacity: 0.55;
  }
  .phone {
    align-items: center;
    min-height: 80px;
    padding: 8px;
    contain-intrinsic-size: auto 96px;
  }
  .phone .thumb {
    width: 64px;
    height: 64px;
    border-radius: 8px;
    overflow: hidden;
    flex: none;
  }
  /* Plain list: no photo, one line for the name */
  .row {
    align-items: center;
    padding: 8px 12px;
    contain-intrinsic-size: auto 60px;
  }
  .row .name {
    min-width: 0;
    font-size: 16px;
    -webkit-line-clamp: 1;
    line-clamp: 1;
  }
  .row .roaster {
    font-size: 11px;
  }
  .row .roaster::after {
    content: ' · ';
  }
  .amount.side {
    flex: none;
    font-size: 13px;
    color: var(--text-muted);
  }
  .station {
    flex-direction: column;
    gap: 0;
    contain-intrinsic-size: auto 250px;
  }
  /* Short crop so two rows fit on a 600px-tall tablet */
  .station .thumb {
    height: 112px;
    width: 100%;
    overflow: hidden;
  }
  .station .info {
    padding: 8px 12px 10px;
  }
  .info {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    flex: 1;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .badge {
    flex: none;
    margin-left: auto;
    padding: 1px 7px;
    border: 1px solid var(--accent);
    border-radius: 999px;
    color: var(--accent);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .tag {
    flex: none;
    padding: 0 7px;
    border-radius: 999px;
    background: var(--border);
    font-size: 12px;
    font-weight: 600;
    line-height: 20px;
    white-space: nowrap;
  }
  .roaster {
    min-width: 0;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .name {
    font-size: 17px;
    font-weight: 600;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .sub,
  .why {
    font-size: 14px;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .why {
    color: var(--accent);
  }
  .amount {
    font-size: 14px;
    font-weight: 600;
  }
  .amount small {
    font-weight: 400;
    color: var(--text-muted);
  }
  .amount.low {
    color: var(--warn);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    font-size: 13px;
  }
</style>
