// Minimal history router: the current app path plus in-app link interception.
// App paths always start with "/"; BASE is prepended for hosting under a subpath (preview build).
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')

function toAppPath(pathname: string): string {
  return pathname.startsWith(BASE) ? pathname.slice(BASE.length) || '/' : pathname
}

/** URL for an app path, e.g. href('/settings'). */
export function href(path: string): string {
  return BASE + path
}

export const route = $state({ path: toAppPath(window.location.pathname) })

/** How many in-app pages are behind this one (kept in the history entry, so it survives a reload). */
function depth(): number {
  return (history.state as { depth?: number } | null)?.depth ?? 0
}

export function navigate(path: string): void {
  if (path === route.path) return
  history.pushState({ depth: depth() + 1 }, '', href(path))
  route.path = path
  window.scrollTo(0, 0)
  document.querySelector('[data-scroll]')?.scrollTo(0, 0) // the phone layout scrolls inside <main>
}

/** Change the URL without a new history entry (e.g. once a screen's record has an id). */
export function replace(path: string): void {
  history.replaceState(history.state, '', href(path))
  route.path = path
}

/** The page before this one; opened directly (nothing behind it), the page it belongs to. */
export function goBack(): void {
  if (depth() > 0) return history.back()
  const [section, id] = route.path.split('/').slice(1)
  if (section === 'settings' && id) replace('/settings')
  else replace(section === 'bag' || section === 'capture' ? '/inventory' : '/')
}

export function startRouter(): void {
  window.addEventListener('popstate', () => (route.path = toAppPath(window.location.pathname)))
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest?.('a')
    if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    const url = new URL(a.href, window.location.href)
    if (url.origin !== window.location.origin || !url.pathname.startsWith(BASE)) return
    const path = toAppPath(url.pathname)
    if (path.startsWith('/api/')) return
    e.preventDefault()
    navigate(path)
  })
}
