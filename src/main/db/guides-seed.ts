import type { Db } from './driver'

/**
 * Bundled maintenance guides.
 *
 * These are authored example procedures shipped with the app, not manufacturer documentation.
 * The UI states this on every answer. A `source` column exists so imported manuals (csv/pdf
 * extraction later) can be distinguished from the bundled content.
 *
 * Deliberately stored as data, not hardcoded in the renderer: guides are searchable rows, and a
 * future import path can add to them without touching the UI.
 */

export interface GuideSeed {
  docRef: string
  title: string
  /** asset tags this guide applies to; empty = plant-wide */
  assetTags: string[]
  sections: {
    title: string
    tags: string
    spec?: string
    steps: string[]
  }[]
}

export const GUIDE_SEED: GuideSeed[] = [
  {
    docRef: 'GD-CNC-01',
    title: 'CNC machining centre — maintenance guide',
    assetTags: ['CNC-01', 'CNC-02', 'CNC-03'],
    sections: [
      {
        title: 'Spindle runout and taper inspection',
        tags: 'spindle runout vibration chatter finish taper accuracy',
        spec: 'Radial runout at 100 mm from gauge line: ≤ 0.005 mm. Taper contact ≥ 85 %.',
        steps: [
          'Isolate the machine and lock out the main disconnect; wait for the spindle to come to a full stop.',
          'Clean the taper bore with a lint-free cloth and inspect for fretting, scoring or coolant residue.',
          'Mount a dial indicator on the table, preload it against the gauge line and rotate the spindle by hand through 360°.',
          'Record the total indicator reading. Repeat at 100 mm and 300 mm from the gauge line.',
          'If runout exceeds 0.005 mm, stop production and raise a corrective work order — do not compensate with tool offsets.'
        ]
      },
      {
        title: 'Way lubrication service',
        tags: 'lube lubrication grease ways reservoir oil metering ISO VG 68 slideway',
        spec: 'Reservoir topped to the upper mark with ISO VG 68 way oil. Metering units delivering on every cycle.',
        steps: [
          'Wipe the reservoir cap and surrounding surfaces before opening — swarf ingress damages the pump.',
          'Check the level against the sight glass and top up with the specified ISO VG 68 way oil only; never mix viscosities.',
          'Run a manual lube cycle and confirm oil appears at each metering unit on the X, Y and Z axes.',
          'Inspect for a blocked line: a dry metering unit with a full reservoir means a failed distributor, not an empty tank.',
          'Log the quantity added — a sudden increase indicates a leak or a failing seal.'
        ]
      },
      {
        title: 'Coolant concentration and tank cleaning',
        tags: 'coolant emulsion concentration bacteria smell tramp oil tank sump',
        spec: 'Refractometer reading 7–9 % for the standard emulsion. Tramp oil layer under 2 mm.',
        steps: [
          'Measure concentration with a refractometer at the nozzle, not at the tank surface.',
          'Skim tramp oil from the surface before adjusting concentration; oil carry-over reads as a false dilution.',
          'If concentration is high, add water in measured steps and re-check after 10 minutes of circulation.',
          'If the coolant smells rancid or the sump has heavy sludge, drain, clean and refill rather than dosing biocide repeatedly.',
          'Record the refractometer reading and any top-up volumes on the shift log.'
        ]
      },
      {
        title: 'Ball screw backlash measurement',
        tags: 'backlash ball screw accuracy positioning repeatability',
        spec: 'Backlash ≤ 0.010 mm on each linear axis. Repeatability ≤ 0.005 mm over 20 reversals.',
        steps: [
          'Reference the machine to its home position and warm the axes with a 15-minute traverse cycle.',
          'Mount a dial indicator against the table in the direction of travel, on a rigid magnetic base.',
          'Command incremental moves of 0.050 mm in one direction, then reverse, and record the lost motion.',
          'Repeat three times per axis; a consistent value is wear, an inconsistent value suggests a loose thrust bearing.',
          'Report values to the maintenance planner — backlash compensation is a stop-gap, not a repair.'
        ]
      },
      {
        title: 'Tool changer alignment and faults',
        tags: 'ATC tool changer alignment fault jam spindle orientation',
        spec: 'Tool taper centre offset ≤ 0.020 mm. No audible knock during index.',
        steps: [
          'With the machine in maintenance mode, command a single slow tool change and observe the arm sweep.',
          'Check spindle orientation before the arm engages — a shifted orientation is the usual cause of jams.',
          'Measure the alignment of the change arm against the spindle taper with a test mandrel.',
          'Inspect the cam follower and the geneva mechanism for wear and dried grease.',
          'Clear any fault log entries only after the mechanical cause is corrected; clearing first hides the trend.'
        ]
      }
    ]
  },
  {
    docRef: 'GD-PRS-01',
    title: 'Hydraulic press — maintenance guide',
    assetTags: ['PRS-01', 'PRS-02'],
    sections: [
      {
        title: 'Hydraulic oil analysis and filter change',
        tags: 'hydraulic oil filter contamination particle water leak pressure',
        spec: 'ISO cleanliness 18/16/13 or better. Water content < 0.05 %. Filter differential < 1.5 bar.',
        steps: [
          'Depressurise the circuit and lock out; verify zero pressure at the gauge before opening anything.',
          'Draw the oil sample from the return line mid-stroke, never from the tank bottom.',
          'Send the sample for particle count, water content and viscosity; keep the report with the asset record.',
          'Replace the return filter element and record the differential pressure before and after.',
          'If particle count is rising, check breather condition and cylinder rod seals before changing oil again.'
        ]
      },
      {
        title: 'Ram guide lubrication',
        tags: 'ram guide lubrication grease cycles wear scoring',
        spec: 'Grease every 50,000 press cycles or monthly, whichever comes first. No visible scoring on guide faces.',
        steps: [
          'Lower the ram to bottom dead centre and isolate the press.',
          'Clean old grease and debris from the guide faces and the grease nipples.',
          'Apply the specified grease at each nipple until clean grease appears at the guide edge.',
          'Run ten dry strokes and inspect the guide faces for even film — a dry patch means a blocked gallery.',
          'Record the cycle count at service so the next interval starts from the counter, not from the calendar.'
        ]
      },
      {
        title: 'Safety circuit and light curtain test',
        tags: 'safety light curtain guard interlock LOTO emergency stop',
        spec: 'Stopping performance ≤ 200 ms. All guard interlocks prevent a stroke. Test every shift start.',
        steps: [
          'Test the emergency stop first — confirm the press cannot be re-started until it is reset deliberately.',
          'Interrupt the light curtain with a test rod at three heights and confirm the ram stops before the danger zone.',
          'Open each guard and confirm the press will not stroke; do not rely on a single interlock.',
          'Check that muting, if fitted, only activates during the non-hazardous part of the cycle.',
          'Record the test in the safety log and stop production on any failure — no exceptions.'
        ]
      }
    ]
  },
  {
    docRef: 'GD-CMP-01',
    title: 'Screw compressor — maintenance guide',
    assetTags: ['CMP-01'],
    sections: [
      {
        title: 'Air intake filter replacement',
        tags: 'filter intake air restriction element dust pressure drop',
        spec: 'Replace at 2,000 running hours or when the restriction indicator shows red. Differential < 0.05 bar new.',
        steps: [
          'Isolate and depressurise the compressor; allow the enclosure to cool before opening.',
          'Remove the housing cover and wipe the sealing face — a poor seal bypasses unfiltered air.',
          'Fit the new element, seating it fully, and check the restriction indicator resets.',
          'Run under load and compare discharge temperature and pressure with the previous log.',
          'Reset the service-hour counter and record the reading at replacement.'
        ]
      },
      {
        title: 'Oil separator and carry-over check',
        tags: 'oil separator carryover pressure drop oil in air downstream',
        spec: 'Separator differential < 1 bar. No visible oil mist at the dryer inlet.',
        steps: [
          'Check the separator differential while running at full load.',
          'Inspect downstream filters and dryer inlet for oil mist — carry-over damages dryers expensively.',
          'Replace the separator element when differential exceeds 1 bar, not on hours alone.',
          'After replacement, run 30 minutes and re-check differential and oil level.',
          'Investigate rising carry-over as a sign of overfilling or a failing scavenge line.'
        ]
      }
    ]
  },
  {
    docRef: 'GD-HYD-01',
    title: 'Central hydraulic unit — maintenance guide',
    assetTags: ['HYD-01'],
    sections: [
      {
        title: 'Accumulator pressure and pre-charge test',
        tags: 'accumulator pressure nitrogen precharge bladder hydraulic',
        spec: 'Pre-charge 60–70 % of working pressure. Pressure decay < 5 % over 10 minutes with the pump off.',
        steps: [
          'Record working pressure, then stop the pump and isolate the unit.',
          'Bleed the circuit slowly and watch for a pressure drop that is too fast — a failed bladder shows as immediate loss.',
          'Check pre-charge at the charging valve with a nitrogen gauge; top up with nitrogen only, never oxygen or air.',
          'With the pump off, log pressure after 10 minutes to confirm the decay rate.',
          'If pre-charge cannot be held, replace the bladder or the gas valve and re-test before returning to service.'
        ]
      },
      {
        title: 'Oil level and temperature log',
        tags: 'temperature level cooler overheating oil tank thermal',
        spec: 'Tank temperature 35–55 °C in operation. Level between the min and max marks with the unit running.',
        steps: [
          'Read the level with the unit running at normal temperature — a cold reading misleads.',
          'Log tank temperature and ambient temperature together; a rising delta points at the cooler, not the oil.',
          'Check cooler airflow and clean the fins if the delta exceeds 15 °C above ambient.',
          'Inspect for leaks at the pump flange and cylinder connections while the unit is warm.',
          'Escalate a persistent temperature rise before it becomes a varnish and seal-failure problem.'
        ]
      }
    ]
  },
  {
    docRef: 'GD-CNV-01',
    title: 'Conveyor — maintenance guide',
    assetTags: ['CNV-01'],
    sections: [
      {
        title: 'Belt tension and tracking',
        tags: 'belt tracking tension drift misalignment slip conveyor',
        spec: 'Sag at mid-span 1–2 % of the centre distance. Belt centred within ±5 mm of the frame.',
        steps: [
          'Isolate the conveyor and lock out before touching the belt or rollers.',
          'Measure belt sag at the longest unsupported span; adjust the take-up in equal increments on both sides.',
          'Track the belt by adjusting the tail pulley a quarter turn at a time, running briefly between adjustments.',
          'Check for a crowned or seized roller — tracking faults are usually a roller, not the belt.',
          'Confirm no belt edge rubbing after a 10-minute run under load.'
        ]
      },
      {
        title: 'Roller bearing lubrication',
        tags: 'bearing grease noise roller squeal vibration',
        spec: 'Grease every 60 days. No audible squeal at walking pace. Bearing temperature rise < 20 °C.',
        steps: [
          'Identify noisy or warm rollers while the conveyor runs, then isolate before servicing.',
          'Clean each nipple and apply two strokes of the specified grease; over-greasing blows seals.',
          'Rotate each roller by hand and feel for roughness or play.',
          'Replace a rough bearing rather than re-greasing it — a seized roller will cut the belt.',
          'Log which rollers were serviced so replacements are traceable.'
        ]
      }
    ]
  },
  {
    docRef: 'GD-ASM-01',
    title: 'Assembly stations — maintenance guide',
    assetTags: ['ASM-01', 'ASM-02'],
    sections: [
      {
        title: 'Torque tool calibration',
        tags: 'torque calibration verification tool accuracy audit',
        spec: 'Deviation ≤ ±3 % of setpoint across three readings. Recalibrate quarterly.',
        steps: [
          'Mount the tool in the calibration rig at the same angle it is used on the line.',
          'Take three readings at the production setpoint and record each value.',
          'Compare against the tolerance; a drift in one direction suggests wear, scatter suggests a faulty transducer.',
          'Adjust or remove the tool from service; never compensate in the controller without documenting it.',
          'Attach the calibration label with the date and the technician initials.'
        ]
      }
    ]
  },
  {
    docRef: 'GD-SAFE-00',
    title: 'Plant-wide safety — before any maintenance',
    assetTags: [],
    sections: [
      {
        title: 'Lock-out / tag-out before maintenance',
        tags: 'safety LOTO lockout isolation energy zero energy PPE permit',
        spec: 'Every energy source isolated and proved dead before work starts. One lock per person.',
        steps: [
          'Identify every energy source: electrical, pneumatic, hydraulic, gravity and stored pressure.',
          'Isolate each source and apply your own lock and tag — never rely on another person’s lock.',
          'Prove the isolation: test for voltage, bleed pressure to zero, block or lower suspended loads.',
          'Confirm the machine cannot start from the control panel before beginning work.',
          'Remove locks only when the work is finished, the guards are refitted and the area is clear.'
        ]
      },
      {
        title: 'Handling oils, grease and coolant',
        tags: 'PPE gloves oil skin grease coolant spill disposal',
        spec: 'Nitrile gloves and eye protection. Skin contact avoided. Waste to the oil container, never the drain.',
        steps: [
          'Wear nitrile gloves and eye protection; repeated skin contact with oils causes dermatitis.',
          'Use a drip tray under any opened connection and absorbent granules for spills.',
          'Never mix different oil grades in the waste container — it prevents recycling.',
          'Clean skin with hand cleaner, not solvent, and change contaminated clothing.',
          'Report any spill to the area supervisor and record it in the environmental log.'
        ]
      }
    ]
  }
]

export function seedGuides(db: Db): void {
  const existing = db.prepare('SELECT COUNT(*) AS n FROM guides').get() as { n: number }
  if (existing.n > 0) return

  db.exec('BEGIN')
  try {
    const insertGuide = db.prepare(
      'INSERT INTO guides (doc_ref, title, asset_tags, source) VALUES (?, ?, ?, ?)'
    )
    const insertSection = db.prepare(
      'INSERT INTO guide_sections (guide_id, title, tags, spec, steps, source) VALUES (?, ?, ?, ?, ?, ?)'
    )

    for (const g of GUIDE_SEED) {
      const res = insertGuide.run(g.docRef, g.title, g.assetTags.join(','), 'sim')
      const guideId = Number(res.lastInsertRowid)
      for (const s of g.sections) {
        insertSection.run(guideId, s.title, s.tags, s.spec ?? null, s.steps.join('\n'), 'sim')
      }
    }

    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}
