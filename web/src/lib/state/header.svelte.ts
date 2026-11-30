// Buttons a page puts in the phone header next to its title (Inventory: view toggle, Add bags)
import type { Snippet } from 'svelte'

export const header = $state<{ actions: Snippet | null }>({ actions: null })
