import { create } from 'zustand'

interface UiState {
  sidebarCollapsed: boolean
  toggleSidebar: () => void
  paletteOpen: boolean
  paletteScope: string | null
  openPalette: (scope?: string | null) => void
  closePalette: () => void
}

export const useUi = create<UiState>((set) => ({
  sidebarCollapsed: false,
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  paletteOpen: false,
  paletteScope: null,
  openPalette: (scope = null) => set({ paletteOpen: true, paletteScope: scope }),
  closePalette: () => set({ paletteOpen: false, paletteScope: null })
}))
