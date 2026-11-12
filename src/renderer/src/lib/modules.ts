import {
  Activity,
  BellRing,
  Boxes,
  BoxesIcon,
  FileBarChart,
  Gauge,
  LayoutDashboard,
  Package,
  Settings2,
  Sparkles,
  Wrench,
  Zap,
  type LucideIcon
} from 'lucide-react'

export type ModuleStatus = 'active' | 'later'

export interface ModuleDef {
  id: string
  title: string
  short: string
  icon: LucideIcon
  stage: number
  status: ModuleStatus
  /** tooltip copy on grayed-out entries so the reason is never a mystery */
  note?: string
}

/**
 * The product is deliberately scoped to planned maintenance. Everything else stays visible
 * but disabled, so the roadmap is legible without competing for attention.
 */
export const PRIMARY: ModuleDef = {
  id: 'maintenance',
  title: 'Planned Maintenance',
  short: 'Planned Maintenance',
  icon: Wrench,
  stage: 1,
  status: 'active'
}

export const LATER: ModuleDef[] = [
  { id: 'overview', title: 'Factory Overview', short: 'Factory Overview', icon: LayoutDashboard, stage: 4, status: 'later', note: 'Plant-wide KPIs — parked until the maintenance workflow is finished' },
  { id: 'scada', title: 'SCADA & Machine Monitoring', short: 'SCADA', icon: Gauge, stage: 5, status: 'later', note: 'Live tag monitoring — parked' },
  { id: 'alarms', title: 'Alarms & Events', short: 'Alarms', icon: BellRing, stage: 6, status: 'later', note: 'Alarm engine — parked' },
  { id: 'production', title: 'Production (MES)', short: 'Production', icon: Package, stage: 7, status: 'later', note: 'Orders and OEE — parked' },
  { id: 'inventory', title: 'Inventory & Spare Parts', short: 'Inventory', icon: Boxes, stage: 8, status: 'later', note: 'Stock and spare parts — parked' },
  { id: 'energy', title: 'Energy Management', short: 'Energy', icon: Zap, stage: 9, status: 'later', note: 'Consumption monitoring — parked' },
  { id: 'quality', title: 'Quality Management', short: 'Quality', icon: Activity, stage: 9, status: 'later', note: 'Inspections — parked' },
  { id: 'reports', title: 'Reports & Analytics', short: 'Reports', icon: FileBarChart, stage: 10, status: 'later', note: 'Reporting — parked' },
  { id: 'twin', title: 'Digital Twin', short: 'Digital Twin', icon: BoxesIcon, stage: 11, status: 'later', note: 'Plant layout twin — parked' },
  { id: 'assistant', title: 'AI Assistant', short: 'AI Assistant', icon: Sparkles, stage: 12, status: 'later', note: 'Assistant — parked' },
  { id: 'settings', title: 'Settings & Connectivity', short: 'Settings', icon: Settings2, stage: 13, status: 'later', note: 'Connectors and CSV import — parked' }
]

export const ALL_MODULES: ModuleDef[] = [PRIMARY, ...LATER]
