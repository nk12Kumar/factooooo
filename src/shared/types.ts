/**
 * Types shared between the Electron main process, the preload bridge and the React renderer.
 * Single source of truth — never duplicate these shapes on either side of the IPC boundary.
 */

export interface SqliteProbe {
  available: boolean
  engine?: string
  version?: string
  testTable?: string
  dbFile?: string
  error?: string
}

export type DriverState = 'active' | 'planned'

export interface DataDriver {
  id: string
  label: string
  state: DriverState
}

export interface SystemInfo {
  app: {
    name: string
    version: string
    stage: string
    isDev: boolean
    bootedAt: string
  }
  runtime: {
    electron: string
    node: string
    chrome: string
    v8: string
    platform: string
    osRelease: string
  }
  storage: {
    dataDir: string
    sqlite: SqliteProbe
  }
  connectivity: {
    drivers: DataDriver[]
  }
}

export interface FactoooooApi {
  system: {
    info: () => Promise<SystemInfo>
    reprobe: () => Promise<SystemInfo>
    firstPaint: () => Promise<{ ok: boolean }>
    reportError: (message: string) => Promise<{ ok: boolean }>
  }
  settings: {
    get: () => Promise<AppSettings>
    setTechnician: (name: string) => Promise<AppSettings>
    setUser: (id: number) => Promise<AppSettings>
    setUi: (prefs: UiPrefs) => Promise<AppSettings>
  }
  search: {
    query: (query: string) => Promise<SearchAnswer>
  }
  data: {
    backup: () => Promise<FileResult>
    restore: () => Promise<FileResult>
    location: () => Promise<{ dir: string; db: string; bytes: number }>
  }
  report: {
    month: (year: number, month: number) => Promise<MonthlyReport>
    export: (kind: 'pdf' | 'excel', targetPath?: string) => Promise<FileResult>
    workOrder: (taskId: number, targetPath?: string) => Promise<FileResult>
  }
  parts: {
    list: () => Promise<PartRow[]>
  }
  master: {
    save: (entity: 'machine' | 'person' | 'category', input: unknown) => Promise<{ ok: boolean; value?: unknown; error?: string }>
    remove: (entity: 'machine' | 'person' | 'category', id: number) => Promise<{ ok: boolean; error?: string }>
  }
  tasks: {
    dashboard: () => Promise<DashboardData>
    list: (filter?: unknown) => Promise<TaskRow[]>
    get: (id: number) => Promise<TaskRow | null>
    save: (
      input: TaskInput
    ) => Promise<{ ok: boolean; task?: TaskRow; error?: string; warnings?: string[]; nextDue?: string | null }>
    remove: (id: number) => Promise<{ ok: boolean; error?: string }>
    machines: () => Promise<Machine[]>
    technicians: () => Promise<Technician[]>
    machineHistory: (machineId: number) => Promise<MachineRecord | null>
    demoCount: () => Promise<number>
    clearDemo: () => Promise<{ ok: boolean; removed: number; error?: string }>
    categories: () => Promise<Category[]>
    byMachine: () => Promise<{ code: string; name: string; total: number; completed: number; overdue: number }[]>
  }
  photos: {
    pick: () => Promise<FileResult>
    open: (path: string) => Promise<{ ok: boolean; error?: string }>
  }
  win: {
    minimize: () => Promise<void>
    toggleMaximize: () => Promise<boolean>
    close: () => Promise<void>
    isMaximized: () => Promise<boolean>
    onStateChange: (cb: (maximized: boolean) => void) => () => void
  }
  platform: string
}

/* ---------------------------------------------------------------- maintenance domain */

export type PlanState = 'overdue' | 'due-soon' | 'scheduled'
export type PlanTrigger = 'calendar' | 'meter'
export type MeterUnit = 'hours' | 'cycles'

export interface MaintenanceSummary {
  overdue: number
  overdueHours: number
  dueToday: number
  due7: number
  due30: number
  plannedHours7: number
  /** on-time completion rate over the last 90 days of scheduled work, percent */
  compliance90: number
  /** number of scheduled occurrences that the compliance figure is based on */
  scheduledSampled: number
  assets: number
  assetsCovered: number
  totalPlans: number
  today: string
}

export interface ScheduleRow {
  planId: number
  assetId: number
  assetTag: string
  assetName: string
  line: string
  criticality: string
  title: string
  taskCode: string
  /** calendar = due by date, meter = due by asset runtime hours / cycles */
  trigger: PlanTrigger
  intervalDays: number
  meterUnit: MeterUnit | null
  meterInterval: number | null
  /** current reading of the asset meter at the time of the query */
  meterCurrent: number | null
  /** units left until the plan is due; negative when overdue */
  meterRemaining: number | null
  /** remaining fraction of the interval, 0..1 */
  meterPct: number | null
  estHours: number
  assignedTo: string
  priority: string
  lastDone: string
  nextDue: string
  notes: string | null
  daysUntil: number
  state: PlanState
  source: string
}

export interface AssetRow {
  id: number
  tag: string
  name: string
  line: string
  criticality: string
  commissioned: string
  planCount: number
  runtimeHours: number
  cycleCount: number
  nextDue: string | null
  lastDone: string | null
  daysUntil: number | null
  state: 'overdue' | 'due-soon' | 'ok' | 'unscheduled'
}

export interface HistoryRow {
  id: number
  completedAt: string
  dueAt: string
  completedBy: string
  hours: number
  onTime: boolean
  assetTag: string
  assetName: string
  title: string
  taskCode: string
  /** absolute path to a stored photo, or null */
  photoPath: string | null
  /** the technician's own words, if they left any */
  note: string | null
}

/* -------------------------------------------------------------------- work orders */

export type TaskStatus = 'not_started' | 'in_progress' | 'completed' | 'delayed'
export type TaskPriority = 'low' | 'medium' | 'high'

export interface Machine {
  id: number
  code: string
  name: string
  line: string
  location: string | null
  criticality: string
}

export interface Technician {
  id: number
  name: string
  role: 'supervisor' | 'technician'
  active: boolean
}

export interface Category {
  id: number
  name: string
  colour: string
}

export type SearchKind = 'machine' | 'task'

export interface SearchHit {
  kind: SearchKind
  id: number
  label: string
  sub: string
  score: number
  /** why this row matched */
  reason: string
  task?: TaskRow
}

export interface SearchAnswer {
  hits: SearchHit[]
  filter: string
  reading: string
  answered: boolean
}

export interface MachineHistoryStats {
  total: number
  completed: number
  inProgress: number
  notStarted: number
  delayed: number
  overdue: number
  open: number
  completionRate: number
  lastCompletedAt: string | null
  /** days between planned finish and actual finish, averaged over completed work */
  averageSlipDays: number | null
}

export interface MachineHistoryPart {
  code: string
  name: string
  unit: string
  qty: number
  lastAt: string
}

export interface MachineRecord {
  machine: Machine
  tasks: TaskRow[]
  stats: MachineHistoryStats
  parts: MachineHistoryPart[]
}

export interface TaskPartRow {
  partId: number
  code: string
  name: string
  unit: string
  qty: number
  onHand: number
  enough: boolean
}

export type Recurrence = 'none' | 'days' | 'weekly' | 'monthly' | 'quarterly' | 'yearly'

export interface TaskRow {
  id: number
  machineId: number
  machineCode: string
  machineName: string
  line: string
  categoryId: number | null
  categoryName: string | null
  categoryColour: string | null
  technicianId: number | null
  technicianName: string | null
  title: string
  description: string | null
  plannedStart: string
  plannedEnd: string
  actualStart: string | null
  actualEnd: string | null
  priority: TaskPriority
  status: TaskStatus
  progress: number
  remarks: string | null
  delayReason: string | null
  updatedAt: string
  /** path inside the app's photo folder, or null */
  photoPath: string | null
  /** how this job repeats, if it does */
  recurrence: Recurrence
  /** only for ('days'): the gap between occurrences */
  recurrenceDays: number | null
  /** the job that spawned this one, when it was created by a repeat */
  recurrenceOf: number | null
  /** parts this task is expected to consume */
  parts: TaskPartRow[]
  /** derived: planned finish has passed and the task is not completed */
  overdue: boolean
}

export interface TaskInput {
  id?: number
  machineId: number
  categoryId?: number | null
  technicianId?: number | null
  title: string
  description?: string | null
  plannedStart: string
  plannedEnd: string
  actualStart?: string | null
  actualEnd?: string | null
  priority: TaskPriority
  status: TaskStatus
  progress: number
  remarks?: string | null
  delayReason?: string | null
  parts?: { partId: number; qty: number }[]
  /** a photo the app stored, as returned by photos.pick */
  photoPath?: string | null
  recurrence?: Recurrence
  recurrenceDays?: number | null
}

export interface MachineLine {
  code: string
  name: string
  total: number
  completed: number
  overdue: number
  completionPct: number
}

export interface TechnicianLine {
  name: string
  /** jobs on their list this month */
  total: number
  completed: number
  onTime: number
  overdue: number
  open: number
  completionPct: number
}

export interface MonthlyReport {
  year: number
  month: number
  label: string
  from: string
  to: string
  total: number
  completed: number
  inProgress: number
  delayed: number
  notStarted: number
  overdue: number
  completionPct: number
  onTime: number
  late: number
  avgSlipDays: number
  machines: MachineLine[]
  /** the same month, grouped by the person who has to do it */
  technicians: TechnicianLine[]
  tasks: TaskRow[]
}

export interface DashboardData {
  total: number
  notStarted: number
  inProgress: number
  completed: number
  delayed: number
  overdue: number
  completionPct: number
  dueThisWeek: number
  machines: number
  technicians: number
  recent: TaskRow[]
}

/* -------------------------------------------------------------------- spares */

export interface PartRow {
  id: number
  code: string
  name: string
  unit: string
  onHand: number
  minQty: number
  location: string | null
  /** on hand at or below the reorder point */
  low: boolean
}

export interface PlanPartRow {
  partId: number
  code: string
  name: string
  unit: string
  /** quantity the plan expects to use */
  qty: number
  onHand: number
  enough: boolean
}

export interface StockAnswer {
  parts: PartRow[]
  lowCount: number
  totalCount: number
  /** "FILT-01 → replace intake filter" style lines, when a machine was named */
  neededBy: string[]
}

export interface CompletionResult {
  ok: boolean
  planId: number
  completedAt: string
  nextDue: string
  onTime: boolean
  error?: string
}

export interface PlanActionResult {
  ok: boolean
  planId: number
  error?: string
  /** set by a deferral: the new due date */
  nextDue?: string
}

export interface MeterReadingResult {
  ok: boolean
  assetTag: string
  hours: number
  cycles: number
  /** usage plans that changed due state as a result of the new reading */
  plansAffected: number
  error?: string
}

/* -------------------------------------------------------------------- settings and data files */

export interface CurrentUser {
  id: number
  name: string
  role: 'supervisor' | 'technician'
}

export type ThemeChoice = 'light' | 'dark' | 'system'
export type AccentChoice = 'teal' | 'blue' | 'violet' | 'amber'
export type DensityChoice = 'comfortable' | 'compact'

export interface UiPrefs {
  theme: ThemeChoice
  accent: AccentChoice
  density: DensityChoice
}

export interface AppSettings {
  /** the name that signs every completion, deferral, skip and reading */
  technician: string
  /** who is using the app; decides what the sidebar offers and whose tasks are shown */
  user?: CurrentUser | null
  /** appearance: theme, accent, density */
  ui?: UiPrefs
}

export interface CompletionExtras {
  note?: string | null
  /** path inside the app's photos folder, as returned by photos.pick */
  photoPath?: string | null
  parts?: { partId: number; qty: number }[]
}

export interface FileResult {
  ok: boolean
  /** where the file was written, or the copy kept before a restore */
  path?: string
  bytes?: number
  error?: string
  /** true when the user cancelled the file dialog */
  cancelled?: boolean
}

/* -------------------------------------------------------------------- guide assistant */

export interface LookupHit {
  kind: 'asset' | 'plan'
  /** asset id for an asset hit, plan id for a plan hit */
  id: number
  assetTag: string
  label: string
  detail: string
}

export interface GuideMatch {
  sectionId: number
  guideTitle: string
  docRef: string
  /** asset tags this guide covers; empty = plant-wide */
  assetTags: string[]
  title: string
  spec: string | null
  steps: string[]
  /** retrieval score, exposed so the UI can show ordering honestly */
  score: number
  matched: string[]
}

export interface GuideAnswer {
  query: string
  scope: string | null
  matches: GuideMatch[]
  kind: 'answer' | 'no-match' | 'too-short'
}

/* ------------------------------------------------------- ask-the-database answers */

export interface AskAnswer {
  kind: 'data' | 'none'
  /** headline, e.g. "2 jobs overdue — 5 h of work" */
  title: string
  /** one or two sentences of explanation, always including the time basis */
  summary: string
  /** human description of the filter applied, shown to the user */
  filter: string
  /** the query that produced the numbers, shown so it can be reproduced */
  sql: string
  columns: string[]
  rows: (string | number)[][]
}
