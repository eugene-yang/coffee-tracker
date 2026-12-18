// Long press on a button: `onhold` fires after HOLD_MS and keeps firing while the finger stays down.
// The click that follows the release is swallowed, so a hold never also counts as a tap.
import type { Action } from 'svelte/action'

const HOLD_MS = 500
const REPEAT_MS = 500

export const hold: Action<HTMLElement, () => void> = (node, onhold) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  let held = false

  function fire() {
    held = true
    onhold()
    timer = setTimeout(fire, REPEAT_MS)
  }
  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0) return
    clearTimeout(timer)
    held = false
    timer = setTimeout(fire, HOLD_MS)
  }
  function stop() {
    clearTimeout(timer)
    // The click arrives right after pointerup; don't swallow a later (keyboard) one
    if (held) setTimeout(() => (held = false), 50)
  }
  function click(e: MouseEvent) {
    if (!held) return
    held = false
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  // Android opens a context menu on long press, which would cancel the hold
  const menu = (e: Event) => e.preventDefault()

  const ends = ['pointerup', 'pointercancel', 'pointerleave'] as const
  node.addEventListener('pointerdown', down)
  for (const type of ends) node.addEventListener(type, stop)
  node.addEventListener('click', click, true)
  node.addEventListener('contextmenu', menu)

  return {
    update(next) {
      onhold = next
    },
    destroy() {
      clearTimeout(timer)
      node.removeEventListener('pointerdown', down)
      for (const type of ends) node.removeEventListener(type, stop)
      node.removeEventListener('click', click, true)
      node.removeEventListener('contextmenu', menu)
    },
  }
}
