import type { Db } from './driver'
import { DEFER_REASONS, SKIP_REASONS } from '../../shared/reasons'

/**
 * Deterministic demonstration dataset for planned maintenance.
 *
 * Seeded with a fixed PRNG so every install shows the same believable plant: 10 assets,
 * 26 maintenance plans spread from overdue through to +75 days, and ~18 months of
 * completion history so compliance figures are derived from real rows rather than invented
 * in the UI. Every row is written with source='sim'.
 */

const MACHINES = [
  { code: 'MC-01', name: 'CNC lathe', line: 'Line A', location: 'Bay 1', criticality: 'high' },
  { code: 'MC-02', name: 'Vertical machining centre', line: 'Line A', location: 'Bay 2', criticality: 'high' },
  { code: 'MC-03', name: 'Hydraulic press 400 t', line: 'Line B', location: 'Bay 4', criticality: 'critical' },
  { code: 'MC-04', name: 'Screw compressor', line: 'Utilities', location: 'Plant room', criticality: 'critical' },
  { code: 'MC-05', name: 'Assembly conveyor', line: 'Line C', location: 'Bay 6', criticality: 'medium' },
  { code: 'MC-06', name: 'Packaging line', line: 'Line C', location: 'Bay 7', criticality: 'low' }
]

const PEOPLE = [
  { name: 'Anita Sharma', role: 'supervisor' },
  { name: 'Ravi Kumar', role: 'technician' },
  { name: 'Sunil Patel', role: 'technician' },
  { name: 'Maya Iyer', role: 'technician' },
  { name: 'Neeraj', role: 'technician' }
]

const CATEGORIES = [
  { name: 'Preventive', colour: '#0ea5e9' },
  { name: 'Corrective', colour: '#ef4444' },
  { name: 'Inspection', colour: '#8b5cf6' },
  { name: 'Lubrication', colour: '#f59e0b' },
  { name: 'Calibration', colour: '#10b981' }
]

const TASK_TEMPLATES: { title: string; category: string; description: string }[] = [
  { title: 'Monthly lubrication route', category: 'Lubrication', description: 'Grease all nipples, check oil levels, top up where needed.' },
  { title: 'Replace intake filter', category: 'Preventive', description: 'Swap the intake filter element and record the machine hours.' },
  { title: 'Inspect drive belts', category: 'Inspection', description: 'Check tension and wear on all drive belts.' },
  { title: 'Calibrate pressure sensor', category: 'Calibration', description: 'Calibrate against the reference gauge, log before and after.' },
  { title: 'Repair hydraulic leak', category: 'Corrective', description: 'Trace the leak, replace the seal, test under pressure.' },
  { title: 'Check spindle runout', category: 'Inspection', description: 'Measure runout with a dial gauge, record the reading.' },
  { title: 'Clean chip conveyor', category: 'Preventive', description: 'Clear swarf, check the belt and the drive.' },
  { title: 'Replace bearing set', category: 'Corrective', description: 'Replace the bearing set and re-grease.' },
  { title: 'Annual safety inspection', category: 'Inspection', description: 'Guards, interlocks, emergency stops, documentation.' },
  { title: 'Grease ram guides', category: 'Lubrication', description: 'Grease the ram guides and check for scoring.' }
]

const PARTS = [
  { code: 'FILT-100', name: 'Intake filter element', unit: 'pcs', onHand: 4, minQty: 2, location: 'Store A · shelf 1' },
  { code: 'FILT-220', name: 'Hydraulic return filter', unit: 'pcs', onHand: 1, minQty: 2, location: 'Store A · shelf 1' },
  { code: 'BELT-A42', name: 'Drive belt A42', unit: 'pcs', onHand: 6, minQty: 2, location: 'Store A · shelf 3' },
  { code: 'OIL-46', name: 'Hydraulic oil ISO 46', unit: 'L', onHand: 60, minQty: 20, location: 'Bunded store' },
  { code: 'GRS-EP2', name: 'Grease EP2 cartridge', unit: 'pcs', onHand: 12, minQty: 4, location: 'Store A · shelf 2' },
  { code: 'BRG-6205', name: 'Bearing 6205-2RS', unit: 'pcs', onHand: 3, minQty: 4, location: 'Store B · drawer 6' },
  { code: 'SEAL-32', name: 'Shaft seal 32 × 52 × 7', unit: 'pcs', onHand: 8, minQty: 2, location: 'Store B · drawer 2' },
  { code: 'CLN-5L', name: 'Chip conveyor cleaner 5 L', unit: 'pcs', onHand: 2, minQty: 1, location: 'Store A · floor' }
]

const PART_HINTS: { match: RegExp; code: string; qty: number }[] = [
  { match: /filter/i, code: 'FILT-100', qty: 1 },
  { match: /hydraulic/i, code: 'OIL-46', qty: 10 },
  { match: /belt|drive/i, code: 'BELT-A42', qty: 1 },
  { match: /grease|lubricat/i, code: 'GRS-EP2', qty: 2 },
  { match: /bearing|spindle/i, code: 'BRG-6205', qty: 2 },
  { match: /seal|leak/i, code: 'SEAL-32', qty: 1 },
  { match: /chip|conveyor/i, code: 'CLN-5L', qty: 1 }
]

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

import { addDays, todayIso } from '../lib/dates'

interface AssetSeed {
  tag: string
  name: string
  line: string
  criticality: 'critical' | 'high' | 'medium' | 'low'
  commissioned: string
  /** simulated runtime hours and cycle count — the meters usage-based plans measure against */
  hours: number
  cycles: number
}

const ASSETS: AssetSeed[] = [
  { tag: 'CNC-01', name: 'Vertical machining centre 1', line: 'Line A · Machining', criticality: 'critical', commissioned: '2018-04-11', hours: 4210, cycles: 184000 },
  { tag: 'CNC-02', name: 'Vertical machining centre 2', line: 'Line A · Machining', criticality: 'high', commissioned: '2019-09-02', hours: 3180, cycles: 96000 },
  { tag: 'CNC-03', name: 'CNC turning centre', line: 'Line A · Machining', criticality: 'high', commissioned: '2021-02-15', hours: 1960, cycles: 74000 },
  { tag: 'PRS-01', name: 'Hydraulic press 400 t', line: 'Line B · Forming', criticality: 'critical', commissioned: '2016-06-30', hours: 8940, cycles: 512000 },
  { tag: 'PRS-02', name: 'Hydraulic press 250 t', line: 'Line B · Forming', criticality: 'medium', commissioned: '2020-11-19', hours: 5120, cycles: 288000 },
  { tag: 'ASM-01', name: 'Assembly station 1', line: 'Line C · Assembly', criticality: 'medium', commissioned: '2022-03-07', hours: 2240, cycles: 0 },
  { tag: 'ASM-02', name: 'Assembly station 2', line: 'Line C · Assembly', criticality: 'low', commissioned: '2022-03-07', hours: 2180, cycles: 0 },
  { tag: 'HYD-01', name: 'Central hydraulic unit', line: 'Utilities', criticality: 'critical', commissioned: '2015-01-22', hours: 15200, cycles: 0 },
  { tag: 'CMP-01', name: 'Screw compressor', line: 'Utilities', criticality: 'high', commissioned: '2017-08-14', hours: 11400, cycles: 0 },
  { tag: 'CNV-01', name: 'Main conveyor', line: 'Line C · Assembly', criticality: 'medium', commissioned: '2019-05-05', hours: 6700, cycles: 0 }
]

const TECHS = ['M. Reuter', 'A. Kaur', 'T. Okonkwo', 'S. Ferrari', 'J. Novák', 'R. Chen']

interface PlanSeed {
  asset: string
  title: string
  code: string
  interval: number
  hours: number
  priority: 'critical' | 'high' | 'medium' | 'low'
  /** target days from today until the next due date (negative = overdue) */
  offset: number
  /** when present the plan is usage-based: due after this many units of runtime or cycles */
  meter?: { unit: 'hours' | 'cycles'; interval: number; last: number }
  notes?: string
}

const PLANS: PlanSeed[] = [
  // CNC-01 — the most critical machine, dense plan set
  { asset: 'CNC-01', title: 'Way lubrication & chip conveyor clean', code: 'PM-LUB-01', interval: 14, hours: 1.5, priority: 'high', offset: -4, notes: 'Check way lube reservoir level and top up with ISO VG 68.' },
  { asset: 'CNC-01', title: 'Coolant concentration & tank clean', code: 'PM-CLT-02', interval: 30, hours: 2, priority: 'medium', offset: 3 },
  { asset: 'CNC-01', title: 'Spindle runout and taper inspection', code: 'PM-SPD-03', interval: 90, hours: 3.5, priority: 'critical', offset: 21 },
  { asset: 'CNC-01', title: 'Ball screw backlash measurement', code: 'PM-BSC-04', interval: 180, hours: 4, priority: 'high', offset: 63, meter: { unit: 'hours', interval: 500, last: 4000 } },

  // CNC-02
  { asset: 'CNC-02', title: 'Way lubrication service', code: 'PM-LUB-01', interval: 14, hours: 1.5, priority: 'high', offset: 1 },
  { asset: 'CNC-02', title: 'Coolant concentration & tank clean', code: 'PM-CLT-02', interval: 30, hours: 2, priority: 'medium', offset: 11 },
  { asset: 'CNC-02', title: 'Tool changer alignment check', code: 'PM-ATC-05', interval: 90, hours: 2.5, priority: 'medium', offset: -9, meter: { unit: 'cycles', interval: 5000, last: 92500 }, notes: 'Two tool-change faults logged last week.' },

  // CNC-03
  { asset: 'CNC-03', title: 'Turret index repeatability check', code: 'PM-TRT-06', interval: 60, hours: 2, priority: 'high', offset: 6 },
  { asset: 'CNC-03', title: 'Hydraulic chuck pressure test', code: 'PM-CHK-07', interval: 30, hours: 1, priority: 'medium', offset: 17 },
  { asset: 'CNC-03', title: 'Annual geometry & level check', code: 'PM-GEO-08', interval: 365, hours: 8, priority: 'high', offset: 44 },

  // PRS-01
  { asset: 'PRS-01', title: 'Hydraulic oil analysis & filter change', code: 'PM-HYD-10', interval: 90, hours: 3, priority: 'critical', offset: -12, notes: 'Last oil sample showed rising particle count.' },
  { asset: 'PRS-01', title: 'Ram guide lubrication', code: 'PM-RAM-11', interval: 14, hours: 1, priority: 'high', offset: 2, meter: { unit: 'cycles', interval: 50000, last: 460000 } },
  { asset: 'PRS-01', title: 'Safety circuit & light curtain test', code: 'PM-SAF-12', interval: 30, hours: 1.5, priority: 'critical', offset: 9 },

  // PRS-02
  { asset: 'PRS-02', title: 'Hydraulic filter change', code: 'PM-HYD-10', interval: 90, hours: 2.5, priority: 'high', offset: 28 },
  { asset: 'PRS-02', title: 'Ram guide lubrication', code: 'PM-RAM-11', interval: 14, hours: 1, priority: 'medium', offset: -2 },

  // ASM-01
  { asset: 'ASM-01', title: 'Torque tool calibration', code: 'PM-TRQ-20', interval: 30, hours: 1.5, priority: 'high', offset: 4 },
  { asset: 'ASM-01', title: 'Fixture wear inspection', code: 'PM-FXT-21', interval: 90, hours: 2, priority: 'medium', offset: 34 },

  // ASM-02
  { asset: 'ASM-02', title: 'Torque tool calibration', code: 'PM-TRQ-20', interval: 30, hours: 1.5, priority: 'medium', offset: 15 },
  { asset: 'ASM-02', title: 'Label printer service', code: 'PM-LBL-22', interval: 180, hours: 1, priority: 'low', offset: 70 },

  // HYD-01
  { asset: 'HYD-01', title: 'Pump pressure & accumulator test', code: 'PM-ACC-30', interval: 30, hours: 2.5, priority: 'critical', offset: -6, meter: { unit: 'hours', interval: 1000, last: 14300 } },
  { asset: 'HYD-01', title: 'Oil level & temperature log', code: 'PM-OIL-31', interval: 7, hours: 0.5, priority: 'high', offset: 0, notes: 'Daily-adjacent check, keep first thing in the shift.' },
  { asset: 'HYD-01', title: 'Cooler cleaning', code: 'PM-CLR-32', interval: 180, hours: 3, priority: 'medium', offset: 55 },

  // CMP-01
  { asset: 'CMP-01', title: 'Air intake filter replacement', code: 'PM-AIR-40', interval: 60, hours: 1.5, priority: 'high', offset: -1, meter: { unit: 'hours', interval: 2000, last: 10200 } },
  { asset: 'CMP-01', title: 'Oil separator change', code: 'PM-SEP-41', interval: 180, hours: 3, priority: 'medium', offset: 40 },
  { asset: 'CMP-01', title: 'Pressure relief valve test', code: 'PM-PRV-42', interval: 365, hours: 2, priority: 'high', offset: 75 },

  // CNV-01
  { asset: 'CNV-01', title: 'Belt tension & tracking', code: 'PM-BLT-50', interval: 30, hours: 1, priority: 'medium', offset: 8 },
  { asset: 'CNV-01', title: 'Roller bearing lubrication', code: 'PM-RLR-51', interval: 60, hours: 1.5, priority: 'low', offset: 25 }
]

export function seedDemoData(db: Db): void {
  const rnd = mulberry32(20261112)
  const today = todayIso()

  db.exec('BEGIN')
  try {
    db.exec(
      'DELETE FROM part_usage; DELETE FROM plan_parts; DELETE FROM parts; DELETE FROM maintenance_events; DELETE FROM meter_readings; DELETE FROM maintenance_history; DELETE FROM pm_plans; DELETE FROM assets; DELETE FROM tasks; DELETE FROM machines; DELETE FROM technicians; DELETE FROM categories;'
    )

    const insertAsset = db.prepare(
      'INSERT INTO assets (tag, name, line, criticality, commissioned, runtime_hours, cycle_count, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    const assetIds = new Map<string, number>()
    for (const a of ASSETS) {
      const res = insertAsset.run(a.tag, a.name, a.line, a.criticality, a.commissioned, a.hours, a.cycles, 'sim')
      assetIds.set(a.tag, Number(res.lastInsertRowid))
    }

    const insertPlan = db.prepare(
      `INSERT INTO pm_plans
         (asset_id, title, task_code, trigger_type, interval_days, meter_unit, meter_interval, meter_last,
          est_hours, assigned_to, priority, last_done, next_due, notes, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    const insertHistory = db.prepare(
      `INSERT INTO maintenance_history
         (plan_id, asset_id, completed_at, due_at, completed_by, hours, on_time, notes, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )

    const insertEvent = db.prepare(
      `INSERT INTO maintenance_events (plan_id, asset_id, kind, at, by_user, reason, detail, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'sim')`
    )

    for (const p of PLANS) {
      const assetId = assetIds.get(p.asset)
      if (!assetId) continue

      const nextDue = addDays(today, p.offset)
      const lastDone = addDays(nextDue, -p.interval)
      const tech = TECHS[Math.floor(rnd() * TECHS.length)]

      const res = insertPlan.run(
        assetId,
        p.title,
        p.code,
        p.meter ? 'meter' : 'calendar',
        p.interval,
        p.meter?.unit ?? null,
        p.meter?.interval ?? null,
        p.meter?.last ?? null,
        p.hours,
        tech,
        p.priority,
        lastDone,
        nextDue,
        p.notes ?? null,
        'sim'
      )
      const planId = Number(res.lastInsertRowid)

      // Completion history: walk backwards in interval steps, ~88% on time.
      const historyCount = 3 + Math.floor(rnd() * 4)
      for (let i = 1; i <= historyCount; i++) {
        const dueAt = addDays(lastDone, -(i - 1) * p.interval)
        const slip = rnd() < 0.12 ? 1 + Math.floor(rnd() * 4) : 0
        const completedAt = addDays(dueAt, slip)
        const hours = Math.round(p.hours * (0.8 + rnd() * 0.5) * 10) / 10
        const tech = TECHS[Math.floor(rnd() * TECHS.length)]
        insertHistory.run(planId, assetId, completedAt, dueAt, tech, hours, slip === 0 ? 1 : 0, null, 'sim')
        insertEvent.run(planId, assetId, 'complete', completedAt, tech, null, slip === 0 ? 'on time' : 'late')
      }

      // A few planning decisions from the last quarter. A deferral trail with nothing in it would make
      // "why was this deferred?" look broken on the demo plant, so the demo plant has real answers.
      if (!p.meter && rnd() < 0.3) {
        const at = addDays(today, -Math.floor(rnd() * 80) - 5)
        const reason = DEFER_REASONS[Math.floor(rnd() * DEFER_REASONS.length)]
        const movedTo = addDays(at, 7 + Math.floor(rnd() * 14))
        insertEvent.run(
          planId,
          assetId,
          'defer',
          at,
          TECHS[Math.floor(rnd() * TECHS.length)],
          reason,
          `${addDays(movedTo, -7)} → ${movedTo}`
        )
      }
      if (rnd() < 0.1) {
        insertEvent.run(
          planId,
          assetId,
          'skip',
          addDays(today, -Math.floor(rnd() * 60) - 2),
          TECHS[Math.floor(rnd() * TECHS.length)],
          SKIP_REASONS[Math.floor(rnd() * SKIP_REASONS.length)],
          nextDue
        )
      }
    }

    // Spares. Enough to be plausible, with two deliberately below their reorder point so the
    // low-stock warning has something true to say on first launch.
    const insertPart = db.prepare(
      'INSERT INTO parts (code, name, unit, on_hand, min_qty, location, source) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    const partIds = new Map<string, number>()
    for (const part of PARTS) {
      const res = insertPart.run(part.code, part.name, part.unit, part.onHand, part.minQty, part.location, 'sim')
      partIds.set(part.code, Number(res.lastInsertRowid))
    }

    // Tie parts to the jobs that consume them, by keyword in the task title.
    const insertPlanPart = db.prepare('INSERT INTO plan_parts (plan_id, part_id, qty) VALUES (?, ?, ?)')
    const planRows = db.prepare('SELECT id, title FROM pm_plans').all() as { id: number; title: string }[]
    for (const plan of planRows) {
      for (const hint of PART_HINTS) {
        if (!hint.match.test(plan.title)) continue
        const partId = partIds.get(hint.code)
        if (partId) insertPlanPart.run(plan.id, partId, hint.qty)
      }
    }

    // ---------------------------------------------------------------- work orders
    const insertMachine = db.prepare(
      'INSERT INTO machines (code, name, line, location, criticality, source) VALUES (?, ?, ?, ?, ?, ?)'
    )
    const machineIds: number[] = []
    for (const m of MACHINES) {
      const res = insertMachine.run(m.code, m.name, m.line, m.location, m.criticality, 'sim')
      machineIds.push(Number(res.lastInsertRowid))
    }

    const insertPerson = db.prepare('INSERT INTO technicians (name, role, active, source) VALUES (?, ?, 1, ?)')
    const personIds: { id: number; role: string }[] = []
    for (const person of PEOPLE) {
      const res = insertPerson.run(person.name, person.role, 'sim')
      personIds.push({ id: Number(res.lastInsertRowid), role: person.role })
    }
    const technicianIds = personIds.filter((p) => p.role === 'technician').map((p) => p.id)

    const insertCategory = db.prepare('INSERT INTO categories (name, colour, source) VALUES (?, ?, ?)')
    const categoryIds = new Map<string, number>()
    for (const category of CATEGORIES) {
      const res = insertCategory.run(category.name, category.colour, 'sim')
      categoryIds.set(category.name, Number(res.lastInsertRowid))
    }

    const insertTask = db.prepare(
      `INSERT INTO tasks (machine_id, category_id, technician_id, title, description, planned_start,
        planned_end, actual_start, actual_end, priority, status, progress, remarks, delay_reason,
        created_at, updated_at, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'demo')`
    )

    // Twenty-four jobs spread across the last six weeks and the next three, with a believable mix of
    // finished, running, waiting and delayed work. Fixed PRNG, so every install shows the same plant.
    for (let i = 0; i < 24; i++) {
      const template = TASK_TEMPLATES[i % TASK_TEMPLATES.length]
      const machineId = machineIds[i % machineIds.length]
      const technicianId = technicianIds[i % technicianIds.length]
      const offset = -42 + i * 3
      const start = addDays(today, offset)
      const end = addDays(start, 1 + Math.floor(rnd() * 3))

      let status: 'not_started' | 'in_progress' | 'completed' | 'delayed' = 'not_started'
      let progress = 0
      let actualStart: string | null = null
      let actualEnd: string | null = null
      let delayReason: string | null = null
      const remarks: string | null = null

      if (end < today) {
        // Past its planned finish: mostly done, a few still open (which is what makes them overdue).
        const roll = rnd()
        if (roll < 0.68) {
          status = 'completed'
          progress = 100
          actualStart = start
          actualEnd = addDays(end, rnd() < 0.2 ? 1 : 0)
        } else if (roll < 0.88) {
          status = 'delayed'
          progress = 30 + Math.floor(rnd() * 40)
          actualStart = start
          delayReason = ['Waiting for spare part', 'Machine kept in production', 'Access blocked by other work'][
            Math.floor(rnd() * 3)
          ]
        } else {
          status = 'not_started'
        }
      } else if (start <= today && end >= today) {
        status = 'in_progress'
        progress = 20 + Math.floor(rnd() * 60)
        actualStart = start
      }

      const priority = rnd() < 0.25 ? 'high' : rnd() < 0.6 ? 'medium' : 'low'
      insertTask.run(
        machineId,
        categoryIds.get(template.category) ?? null,
        technicianId,
        template.title,
        template.description,
        start,
        end,
        actualStart,
        actualEnd,
        priority,
        status,
        progress,
        remarks,
        delayReason,
        `${start}T08:00:00.000Z`,
        `${addDays(start, Math.floor(rnd() * 3))}T${String(8 + Math.floor(rnd() * 8)).padStart(2, '0')}:30:00.000Z`
      )
    }

    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

export function resetDemoData(db: Db): void {
  db.exec(
    'DELETE FROM part_usage; DELETE FROM plan_parts; DELETE FROM parts; DELETE FROM maintenance_events; DELETE FROM meter_readings; DELETE FROM maintenance_history; DELETE FROM pm_plans; DELETE FROM assets; DELETE FROM tasks; DELETE FROM machines; DELETE FROM technicians; DELETE FROM categories;'
  )
  seedDemoData(db)
}
