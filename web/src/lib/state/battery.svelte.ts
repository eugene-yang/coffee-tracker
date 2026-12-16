// The device's battery, where the page is allowed to see it: Fully Kiosk Browser's JavaScript
// interface (Settings → Advanced Web Settings → Enable JavaScript Interface), or the Battery Status
// API (Chrome / Android WebView, but only on https pages). Neither → level stays null and nothing shows.

interface FullyKiosk {
  getBatteryLevel(): number | string
  isPlugged(): boolean | string
}

interface BatteryManager extends EventTarget {
  level: number
  charging: boolean
  chargingTime: number
}

export const battery = $state<{ level: number | null; charging: boolean }>({ level: null, charging: false })

function readFully(f: FullyKiosk): void {
  try {
    const level = Number(f.getBatteryLevel())
    if (!Number.isFinite(level) || level < 0) return
    battery.level = Math.min(100, Math.round(level))
    battery.charging = String(f.isPlugged()) === 'true'
  } catch {
    // interface switched off mid-session: keep the last reading
  }
}

export function startBattery(): void {
  const fully = (window as Window & { fully?: FullyKiosk }).fully
  if (typeof fully?.getBatteryLevel === 'function') {
    readFully(fully)
    setInterval(() => readFully(fully), 60_000)
    return
  }
  const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManager> }
  nav
    .getBattery?.()
    .then((b) => {
      const read = () => {
        // A desktop without a battery reports "full, charging, done charging": nothing worth showing
        if (b.level === 1 && b.charging && b.chargingTime === 0) {
          battery.level = null
          return
        }
        battery.level = Math.round(b.level * 100)
        battery.charging = b.charging
      }
      read()
      b.addEventListener('levelchange', read)
      b.addEventListener('chargingchange', read)
      b.addEventListener('chargingtimechange', read)
    })
    .catch(() => {})
}
