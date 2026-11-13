/**
 * English baseline message catalogue.
 *
 * Every other locale is typed against `MessageKey`, so a missing or misspelled key is a compile
 * error rather than an English string leaking into a Japanese screen at runtime.
 */
export const en = {
  'nav.primary': 'Planned Maintenance',
  'nav.later': 'Later',
  'nav.laterBadge': 'LATER',
  'nav.notBuilt': '{title} — not built yet',
  'nav.collapse': 'Collapse',
  'nav.expand': 'Expand sidebar',
  'nav.tagline': 'Maintenance Suite',
  'nav.data': 'Data',
  'nav.simulated': 'SIMULATED',
  'nav.simulatedNote': 'Demonstration plant data. No machine connection.',

  'mod.overview': 'Factory Overview',
  'mod.scada': 'SCADA',
  'mod.alarms': 'Alarms',
  'mod.production': 'Production',
  'mod.inventory': 'Inventory',
  'mod.energy': 'Energy',
  'mod.quality': 'Quality',
  'mod.reports': 'Reports',
  'mod.twin': 'Digital Twin',
  'mod.assistant': 'AI Assistant',
  'mod.settings': 'Settings',

  'title.search': 'Search guides…',
  'title.guidesTitle': 'Search maintenance guides (Ctrl+K)',
  'title.minimize': 'Minimize',
  'title.maximize': 'Maximize',
  'title.restore': 'Restore',
  'title.close': 'Close',
  'title.language': 'Language',

  'status.sqliteReady': 'SQLite {version} ready',
  'status.sqliteUnavailable': 'SQLite unavailable',
  'status.connecting': 'connecting…',
  'status.simulatedData': 'SIMULATED DATA',
  'status.noHardware': 'no hardware connected',
  'status.ipcOk': 'IPC bridge ok',

  'page.title': 'Planned Maintenance',
  'page.simulatedBadge': 'SIMULATED DATA',
  'page.intro':
    'Every asset, maintenance plan and due date below is a real database row. Completing a job writes history and rolls the schedule forward by one interval, or re-baselines a usage counter.',
  'page.today': 'Today',

  'kpi.overdue': 'Overdue',
  'kpi.overdueSub': '{hours} h of work past due',
  'kpi.due7': 'Due next 7 days',
  'kpi.due7Sub': '{hours} h planned · {today} due today',
  'kpi.compliance': 'On-time compliance · 90 d',
  'kpi.complianceSub': '{count} scheduled jobs in window',
  'kpi.coverage': 'Plan coverage',
  'kpi.coverageSub': '{count} active maintenance plans',
  'unit.jobs': 'jobs',
  'unit.assets': 'assets',

  'tab.schedule': 'Schedule',
  'tab.assets': 'Assets',
  'tab.history': 'History',
  'filter.all': 'All',
  'filter.overdue': 'Overdue',
  'filter.week': 'Next 7 days',
  'filter.month': 'Next 30 days',

  'action.complete': 'Complete',
  'action.completeAria': 'Record {task} on {asset} as completed today',
  'action.resetDemo': 'Reset demo data',
  'action.resetDemoTitle': 'Restore the demonstration dataset to its original state',

  'common.loading': 'Loading maintenance data…',
  'toast.completed': 'Job recorded · next due {date}',
  'toast.completedLate': 'Job recorded · next due {date} · completed late',

  'section.overdue': 'Overdue',
  'section.week': 'Due this week',
  'section.upcoming': 'Upcoming',
  'empty.schedule': 'Nothing in this window. The schedule is clear.',
  'list.showMore': 'Show {count} more of {total}',

  'col.asset': 'Asset',
  'col.description': 'Description',
  'col.line': 'Line',
  'col.criticality': 'Criticality',
  'col.plans': 'Plans',
  'col.nextDue': 'Next due',
  'col.status': 'Status',
  'col.completed': 'Completed',
  'col.task': 'Task',
  'col.technician': 'Technician',
  'col.hours': 'Hours',
  'col.result': 'Result',

  'state.dueToday': 'due today',
  'state.dueTomorrow': 'due tomorrow',
  'state.dayLate': '1 day late',
  'state.daysLate': '{count} days late',
  'state.inDays': 'in {count} days',
  'state.meterOver': '{value} {unit} OVER',
  'state.meterLeft': '{value} {unit} LEFT',
  'unit.hoursShort': 'h',
  'unit.cyclesShort': 'cyc',
  'unit.meterRun': '{unit} run',
  'every.days': 'every {count} d',
  'every.meter': 'every {value} {unit}',
  'result.onTime': 'on time',
  'result.late': 'late',
  'status.overdue': 'overdue',
  'status.dueSoon': 'due soon',
  'status.ok': 'ok',
  'status.unscheduled': 'unscheduled',

  'prio.critical': 'critical',
  'prio.high': 'high',
  'prio.medium': 'medium',
  'prio.low': 'low',

  'footer.workspace': 'Planned maintenance workspace · focused build',

  'assistant.placeholder': 'Ask about a machine, or which jobs are overdue…',
  'assistant.allMachines': 'All machines',
  'assistant.tryThese': 'Try one of these',
  'assistant.noMatch': 'No guide section matches that question.',
  'assistant.noMatchHint':
    'Try naming the machine part (spindle, filter, belt, accumulator) or the symptom (leak, noise, vibration).',
  'assistant.bundled': 'BUNDLED EXAMPLES',
  'assistant.bundledNote':
    'Local keyword search over the built-in guides — not a cloud model, and not manufacturer documentation. Verify against your machine manual before use.',
  'assistant.localRecords': 'LOCAL RECORDS',
  'assistant.localRecordsNote':
    'Answered by querying the local database — simulated plant data, no cloud model, nothing leaves this PC. The filter and query are shown so the number can be reproduced.',
  'assistant.showQuery': 'show query',
  'assistant.filterLabel': 'Filter:',
  'assistant.englishOnly': 'Questions are understood in English.',
  'assistant.couldNotAnswer': 'Could not answer that: {message}',

  'error.title': 'Something broke in the interface',
  'error.body':
    'The maintenance data is safe — this is a display failure, not a database one. The error was written to the application log.',
  'error.retry': 'Try again',
  'error.reload': 'Reload window'
} as const

export type MessageKey = keyof typeof en
export type Messages = Record<MessageKey, string>
