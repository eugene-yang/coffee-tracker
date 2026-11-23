// Adding bags from photos. One photo: on to the extra-photos page (back, roast-date sticker), so every
// photo of the bag goes into the one label read; Done there returns to the inventory. Several
// photos: one bag each, straight back to the inventory. Either way the toast offers another bag.
import { createBags, readLabelNow } from './actions'
import { DEFAULT_NEW_BAG_STATE, NEW_BAG_SETTING, type NewBagState } from './domain/inventory'
import { device } from './state/device.svelte'
import { settingValue } from './state/live.svelte'
import { navigate, route } from './state/router.svelte'
import { showToast, type ToastAction } from './state/toast.svelte'

const TOAST_MS = 10_000

const anotherBag: ToastAction = { label: 'Add another', files: { multiple: true, onfiles: (files) => void addBags(files) } }

/** One bag per photo. Returns the new bag ids. */
export async function addBags(files: File[]): Promise<string[]> {
  const frozen = settingValue<NewBagState>(NEW_BAG_SETTING, DEFAULT_NEW_BAG_STATE) === 'frozen'
  const single = files.length === 1
  const ids = await createBags(files, { frozen, userId: device.userId, capturing: single })
  if (single) {
    navigate(`/capture/${ids[0]}`)
  } else {
    if (route.path.replace(/\/$/, '') !== '/inventory') navigate('/inventory')
    showToast(`${ids.length} bags added · reading the labels…`, null, TOAST_MS, [anotherBag])
  }
  return ids
}

/** Done on the extra-photos page: read the label now, back to the inventory. */
export async function finishCapture(bagId: string): Promise<void> {
  await readLabelNow(bagId)
  navigate('/inventory')
  showToast('Bag added · reading the label…', null, TOAST_MS, [anotherBag])
}
