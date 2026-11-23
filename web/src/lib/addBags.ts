// Adding bags from photos: save, go back to the inventory while the server reads the labels, and
// offer the usual next steps in the toast: another photo of this bag (back, roast-date sticker) or
// another bag.
import { MAX_PHOTOS_PER_BAG, addPhoto, createBags } from './actions'
import { listRows } from './db/local'
import { DEFAULT_NEW_BAG_STATE, NEW_BAG_SETTING, type NewBagState } from './domain/inventory'
import type { Photo } from './domain/types'
import { device } from './state/device.svelte'
import { settingValue } from './state/live.svelte'
import { navigate, route } from './state/router.svelte'
import { showToast, type ToastAction } from './state/toast.svelte'

// Long enough to find the back of the bag; the label is read ~10 s after the last photo uploads
const TOAST_MS = 12_000

const anotherBag: ToastAction = { label: 'Add another', files: { multiple: true, onfiles: (files) => void addBags(files) } }

function morePhotos(bagId: string): ToastAction {
  return { label: '+ Photo', files: { multiple: true, onfiles: (files) => void addPhotos(bagId, files) } }
}

/** One bag per photo. Returns the new bag ids. */
export async function addBags(files: File[]): Promise<string[]> {
  const frozen = settingValue<NewBagState>(NEW_BAG_SETTING, DEFAULT_NEW_BAG_STATE) === 'frozen'
  const ids = await createBags(files, { frozen, userId: device.userId })
  if (route.path.replace(/\/$/, '') !== '/inventory') navigate('/inventory')
  if (ids.length === 1) showToast('Bag added · reading the label…', null, TOAST_MS, [morePhotos(ids[0]), anotherBag])
  else showToast(`${ids.length} bags added · reading the labels…`, null, TOAST_MS, [anotherBag])
  return ids
}

/** More photos of the same bag (back, sticker), up to the per-bag limit. */
export async function addPhotos(bagId: string, files: File[]): Promise<void> {
  const have = ((await listRows('photo')) as Photo[]).filter((p) => p.bag_id === bagId && !p.deleted_at).length
  for (const [i, file] of files.slice(0, Math.max(0, MAX_PHOTOS_PER_BAG - have)).entries()) await addPhoto(bagId, file, have + i)
  const full = have + files.length >= MAX_PHOTOS_PER_BAG
  showToast(`Photo added · reading the label…`, null, TOAST_MS, full ? [anotherBag] : [morePhotos(bagId), anotherBag])
}
