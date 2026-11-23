<script lang="ts">
  import { addBags } from '../lib/addBags'

  // compact: the header version, next to the page title
  let { compact = false }: { compact?: boolean } = $props()
  let busy = $state(false)

  // One button: iOS offers Photo Library · Take Photo · Choose Files from the same picker.
  // One photo per bag; back and sticker photos are added from the toast that follows (+ Photo).
  async function onchange(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const files = [...(input.files ?? [])]
    input.value = ''
    if (!files.length) return
    busy = true
    try {
      await addBags(files)
    } finally {
      busy = false
    }
  }
</script>

<label class="capture" class:compact aria-busy={busy}>
  <input type="file" accept="image/*" multiple {onchange} aria-label="Add bags from photos" />
  {busy ? 'Saving…' : compact ? '+ Add' : '+ Add bags'}
</label>

<style>
  .capture {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: var(--tap);
    padding: 0 16px;
    border-radius: var(--radius);
    font-weight: 600;
    cursor: pointer;
    background: var(--accent);
    color: var(--accent-text);
  }
  .compact {
    min-height: 38px;
    padding: 0 12px;
    white-space: nowrap;
  }
  input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }
</style>
