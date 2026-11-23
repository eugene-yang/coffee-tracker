<script lang="ts">
  import { dismissToast, toast, type ToastAction } from '../lib/state/toast.svelte'

  function pick(a: ToastAction, e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const files = [...(input.files ?? [])]
    input.value = ''
    dismissToast()
    if (files.length) a.files!.onfiles(files)
  }
</script>

{#if toast.message}
  <div class="toast" role="status">
    <span class="msg">{toast.message}</span>
    {#each toast.actions as a (a.label)}
      {#if a.files}
        <label class="action">
          <input type="file" accept="image/*" multiple={a.files.multiple ?? false} onchange={(e) => pick(a, e)} aria-label={a.label} />
          {a.label}
        </label>
      {:else}
        <button
          class="action"
          onclick={() => {
            dismissToast()
            a.run?.()
          }}>{a.label}</button
        >
      {/if}
    {/each}
  </div>
{/if}

<style>
  .toast {
    position: fixed;
    left: 50%;
    bottom: calc(80px + var(--bottom-inset));
    transform: translateX(-50%);
    width: max-content; /* centered with left: 50%, it would otherwise wrap at half the screen */
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 8px 8px 8px 20px;
    border-radius: var(--radius);
    background: var(--text);
    color: var(--bg);
    max-width: calc(100vw - 32px);
  }
  .msg {
    margin-right: 8px;
  }
  .action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    min-width: var(--tap);
    min-height: var(--tap);
    padding: 0 10px;
    background: transparent;
    color: var(--accent);
    border: none;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
  }
  .action input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }
</style>
