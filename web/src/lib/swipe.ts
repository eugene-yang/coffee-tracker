// Swipe sideways (either way) to go back: the station's kiosk browser has no back button or gesture.
// Touch events, not pointer events: the browser cancels those as soon as it considers a pan.
import { currentLayout } from './state/device.svelte'
import { goBack, route } from './state/router.svelte'

const MIN_PX = 70
const MAX_MS = 600
const EDGE_PX = 30

// iOS has its own back swipe from the screen's edges; ours would go back twice
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/** Dialogs, forms with unsaved input and a running timer ([data-no-swipe]) are never left by a swipe. */
const blocked = () => !!document.querySelector('[role="dialog"], [role="alertdialog"], [data-no-swipe]')

function scrollsSideways(el: Element | null): boolean {
  for (; el; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true
  }
  return false
}

function back(): void {
  // A screen with something open (the station's bag panel) closes that first
  if (!window.dispatchEvent(new CustomEvent('swipeback', { cancelable: true }))) return
  const path = route.path.replace(/\/$/, '') || '/'
  if (path === '/' || (path === '/inventory' && currentLayout() === 'station')) return // already home
  goBack()
}

export function startSwipeBack(): void {
  let start: { x: number; y: number; t: number } | null = null

  const opts = { passive: true }
  document.addEventListener(
    'touchstart',
    (e) => {
      start = null
      const el = e.target instanceof Element ? e.target : null
      if (e.touches.length !== 1 || el?.closest('input, textarea, select') || scrollsSideways(el)) return
      const { clientX: x, clientY: y } = e.touches[0]
      if (IOS && (x < EDGE_PX || x > window.innerWidth - EDGE_PX)) return
      start = { x, y, t: e.timeStamp }
    },
    opts,
  )
  document.addEventListener('touchcancel', () => (start = null), opts)
  document.addEventListener(
    'touchend',
    (e) => {
      const s = start
      start = null
      if (!s || e.timeStamp - s.t > MAX_MS || blocked()) return
      const dx = e.changedTouches[0].clientX - s.x
      const dy = e.changedTouches[0].clientY - s.y
      if (Math.abs(dx) >= MIN_PX && Math.abs(dx) > 2 * Math.abs(dy)) back()
    },
    opts,
  )
}
