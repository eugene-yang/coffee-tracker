<script lang="ts">
  // Battery level beside the sync dot (and on the station's idle screen), when the browser exposes it
  import { battery } from '../lib/state/battery.svelte'

  let { size = 'small' }: { size?: 'small' | 'large' } = $props()

  const low = $derived(battery.level != null && battery.level <= 20 && !battery.charging)
  const label = $derived(battery.level == null ? '' : `Battery ${battery.level}%${battery.charging ? ', charging' : ''}`)
</script>

{#if battery.level != null}
  <span class="battery {size}" class:low role="img" aria-label={label} title={label}>
    <svg viewBox="0 0 26 14" aria-hidden="true">
      <rect class="shell" x="0.75" y="0.75" width="21.5" height="12.5" rx="3" />
      <rect class="cap" x="23.25" y="4.5" width="2" height="5" rx="1" />
      <rect class="fill" x="2.75" y="2.75" width={Math.max(1.5, (17.5 * battery.level) / 100)} height="8.5" rx="1.5" />
      {#if battery.charging}
        <path class="bolt" d="M12.8 1.6 7.6 7.6h3.6l-1 4.8 5.2-6h-3.6z" />
      {/if}
    </svg>
    <span class="pct">{battery.level}%</span>
  </span>
{/if}

<style>
  .battery {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--text-muted);
    font-size: 14px;
    font-variant-numeric: tabular-nums;
  }
  svg {
    width: 26px;
    height: 14px;
    overflow: visible;
  }
  .shell {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
  }
  .cap,
  .fill {
    fill: currentColor;
  }
  .bolt {
    fill: var(--bg);
    stroke: currentColor;
    stroke-width: 0.9;
    stroke-linejoin: round;
  }
  .low {
    color: var(--danger);
  }
  .large {
    font-size: 28px;
    gap: 10px;
  }
  .large svg {
    width: 52px;
    height: 28px;
  }
</style>
