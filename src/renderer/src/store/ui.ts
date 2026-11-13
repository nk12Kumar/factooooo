import { create } from 'zustand'

export interface FocusTarget {
  kind: 'asset' | 'plan'
  id: number
  /** a nonce, so choosing the same row twice still re-triggers the highlight */
  at: number
}

interface UiState {
  sidebarCollapsed: boolean
  toggleSidebar: () => void
  paletteOpen: boolean
  paletteScope: string | null
  openPalette: (scope?: string | null) => void
  closePalette: () => void
  /** set by the palette when a result is chosen, consumed by the workspace */
  focus: FocusTarget | null
  focusOn: (kind: 'asset' | 'plan', id: number) => void
  clearFocus: () => void
}

export const useUi = create<UiState>((set) => ({
  sidebarCollapsed: false,
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  paletteOpen: false,
  paletteScope: null,
  openPalette: (scope = null) => set({ paletteOpen: true, paletteScope: scope }),
  closePalette: () => set({ paletteOpen: false, paletteScope: null }),
  focus: null,
  focusOn: (kind, id) => set({ focus: { kind, id, at: Date.now() }, paletteOpen: false, paletteScope: null }),
  clearFocus: () => set({ focus: null })
}))
