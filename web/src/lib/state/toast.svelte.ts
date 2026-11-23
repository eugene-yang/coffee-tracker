// One toast at a time; actions offer Undo instead of asking for confirmation, plus shortcuts to what
// people usually do next (rate in detail, add another bag).
export interface ToastAction {
  label: string
  /** a plain button */
  run?: () => void
  /** a file picker (the tap must open it directly, or iOS ignores it) */
  files?: { multiple?: boolean; onfiles: (files: File[]) => void }
}

export const toast = $state({ message: '', actions: [] as ToastAction[], key: 0 })

let timer: ReturnType<typeof setTimeout> | undefined

export function showToast(message: string, undo: (() => void) | null = null, ms = 5000, actions: ToastAction[] = []): void {
  clearTimeout(timer)
  toast.message = message
  toast.actions = [...actions, ...(undo ? [{ label: 'Undo', run: undo }] : [])]
  toast.key++
  timer = setTimeout(dismissToast, ms)
}

export function dismissToast(): void {
  clearTimeout(timer)
  toast.message = ''
  toast.actions = []
}
