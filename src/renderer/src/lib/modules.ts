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

export type ModuleGroup = 'Operations' | 'Logistics' | 'Intelligence' | 'System'

export interface ModuleDef {
  id: string
  path: string
  index: number
  title: string
  short: string
  group: ModuleGroup
  icon: LucideIcon
  stage: number
  summary: string
  capabilities: string[]
}

export const MODULES: ModuleDef[] = [
  {
    id: 'overview',
    path: '/',
    index: 1,
    title: 'Factory Overview',
    short: 'Overview',
    group: 'Operations',
    icon: LayoutDashboard,
    stage: 1,
    summary: 'Plant-wide command view: OEE, throughput, availability and live asset health in one screen.',
    capabilities: [
      'Plant KPI ribbon (OEE, availability, performance, quality)',
      'Line status board with live state colouring',
      'Rolling production vs. target trend',
      'Active alarm and downtime ticker'
    ]
  },
  {
    id: 'scada',
    path: '/scada',
    index: 2,
    title: 'SCADA & Machine Monitoring',
    short: 'SCADA',
    group: 'Operations',
    icon: Gauge,
    stage: 2,
    summary: 'Live tag monitoring for every machine: states, setpoints, cycle counts and trend history.',
    capabilities: [
      'Machine state machine (run / idle / setup / fault / maintenance)',
      'Live tag table with engineering units and quality flags',
      'Multi-axis trend chart with cursor read-out',
      'Tag browser with search and pinning'
    ]
  },
  {
    id: 'production',
    path: '/production',
    index: 3,
    title: 'Production Management (MES)',
    short: 'Production',
    group: 'Operations',
    icon: Package,
    stage: 4,
    summary: 'Work orders, shift performance, downtime reason codes and OEE decomposition.',
    capabilities: [
      'Order scheduling and status lifecycle',
      'Good / scrap / rework counters per order',
      'Downtime capture with reason-code Pareto',
      'OEE waterfall: availability × performance × quality'
    ]
  },
  {
    id: 'maintenance',
    path: '/maintenance',
    index: 4,
    title: 'Predictive Maintenance',
    short: 'Maintenance',
    group: 'Operations',
    icon: Wrench,
    stage: 7,
    summary: 'Condition-based asset health scoring with trend-driven remaining-useful-life estimates.',
    capabilities: [
      'Asset registry with criticality ranking',
      'Health score from vibration, temperature and current trend',
      'RUL estimate with confidence band and method disclosure',
      'Work-order generation from condition alerts'
    ]
  },
  {
    id: 'energy',
    path: '/energy',
    index: 5,
    title: 'Energy Management',
    short: 'Energy',
    group: 'Operations',
    icon: Zap,
    stage: 5,
    summary: 'Consumption monitoring per line and machine, load profiles, peak demand and specific energy.',
    capabilities: [
      'kWh trends with tariff-band shading',
      'Peak demand tracking and load-factor analysis',
      'Specific energy per produced unit',
      'Base-load vs. process-load split'
    ]
  },
  {
    id: 'quality',
    path: '/quality',
    index: 6,
    title: 'Quality Management',
    short: 'Quality',
    group: 'Operations',
    icon: Activity,
    stage: 5,
    summary: 'Inspection records, first-pass yield, defect Pareto and SPC control charts.',
    capabilities: [
      'Inspection plan and sample records',
      'Defect Pareto with cost weighting',
      'X-bar / R control charts with limit violation flags',
      'First-pass yield by line and shift'
    ]
  },
  {
    id: 'inventory',
    path: '/inventory',
    index: 7,
    title: 'Inventory & Logistics',
    short: 'Inventory',
    group: 'Logistics',
    icon: Boxes,
    stage: 6,
    summary: 'Material stock, lot traceability, reorder points and inbound/outbound movements.',
    capabilities: [
      'Material master with min / max / reorder point',
      'Lot and batch traceability',
      'Stock movement ledger',
      'Low-stock and over-stock alerting'
    ]
  },
  {
    id: 'alarms',
    path: '/alarms',
    index: 8,
    title: 'Alarms & Events',
    short: 'Alarms',
    group: 'Logistics',
    icon: BellRing,
    stage: 3,
    summary: 'Central alarm engine with severity model, acknowledgement workflow and event audit trail.',
    capabilities: [
      'Rule-based alarm generation with hysteresis and deadband',
      'Severity model: critical / high / warning / info',
      'Acknowledge, shelve and comment workflow',
      'Full event journal with attribution'
    ]
  },
  {
    id: 'assistant',
    path: '/assistant',
    index: 9,
    title: 'AI Industrial Assistant',
    short: 'AI Assistant',
    group: 'Intelligence',
    icon: Sparkles,
    stage: 9,
    summary: 'Ask questions about the plant in plain language; answers are computed from the local database and cite their query.',
    capabilities: [
      'Local intent + aggregation engine (no cloud dependency)',
      'Cited answers: every figure shows the SQL it came from',
      'Anomaly explanation over alarms, downtime and energy',
      'Optional pluggable model provider, off by default'
    ]
  },
  {
    id: 'reports',
    path: '/reports',
    index: 10,
    title: 'Reports & Analytics',
    short: 'Reports',
    group: 'Intelligence',
    icon: FileBarChart,
    stage: 8,
    summary: 'Scheduled and ad-hoc reporting with export to CSV, Excel and PDF, stamped with data provenance.',
    capabilities: [
      'Shift, daily and monthly report templates',
      'Cross-module KPI comparison',
      'Export to CSV / XLSX / PDF with provenance stamp',
      'Saved report configurations'
    ]
  },
  {
    id: 'twin',
    path: '/twin',
    index: 11,
    title: 'Digital Twin',
    short: 'Digital Twin',
    group: 'Intelligence',
    icon: BoxesIcon,
    stage: 8,
    summary: 'Interactive 2D plant layout driven by live machine state and material flow.',
    capabilities: [
      'Editable plant layout with machine placement',
      'Live state colouring and flow animation',
      'Click-through from twin element to machine detail',
      'Bottleneck highlighting'
    ]
  },
  {
    id: 'settings',
    path: '/settings',
    index: 12,
    title: 'Settings & Connectivity',
    short: 'Settings',
    group: 'System',
    icon: Settings2,
    stage: 10,
    summary: 'Data source configuration, CSV/Excel import mapping, connector credentials and backup.',
    capabilities: [
      'Data source registry with connection test',
      'CSV / Excel import with column mapping',
      'OPC UA, MQTT and Siemens S7 connector configuration',
      'Database backup, restore and retention policy'
    ]
  }
]

export const MODULE_GROUPS: ModuleGroup[] = ['Operations', 'Logistics', 'Intelligence', 'System']

export function moduleById(id: string): ModuleDef | undefined {
  return MODULES.find((m) => m.id === id)
}
