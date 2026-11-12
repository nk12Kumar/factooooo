import type { Db } from './driver'
import type { GuideAnswer, GuideMatch } from '../../shared/types'

/**
 * Guide search.
 *
 * This is a local retrieval engine, not a language model: it tokenises the question, expands
 * maintenance synonyms, scores each bundled section (title > tags > step text), and returns the
 * best matches with their source reference. Every answer is therefore traceable to a row the
 * technician can read in full — which is what makes it safe to put in front of a shop floor.
 */

const STOPWORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'do', 'does', 'how', 'what', 'when', 'why', 'to', 'for', 'of',
  'on', 'in', 'at', 'and', 'or', 'i', 'we', 'my', 'should', 'can', 'it', 'this', 'that', 'with',
  'be', 'if', 'from', 'need', 'want', 'get', 'there', 'any', 'about', 'into', 'out', 'up'
])

/** Maintenance vocabulary: a query word expands to the terms a guide is likely to use. */
const SYNONYMS: Record<string, string[]> = {
  grease: ['lubrication', 'lube', 'grease'],
  greasing: ['lubrication', 'lube', 'grease'],
  lubricate: ['lubrication', 'lube', 'grease'],
  lube: ['lubrication', 'grease'],
  oil: ['oil', 'lubrication'],
  leak: ['leak', 'seal', 'pressure'],
  leaking: ['leak', 'seal', 'pressure'],
  noise: ['noise', 'bearing', 'squeal'],
  noisy: ['noise', 'bearing', 'squeal'],
  vibrate: ['vibration', 'runout', 'chatter'],
  vibration: ['vibration', 'runout', 'chatter'],
  shaking: ['vibration', 'runout'],
  hot: ['temperature', 'cooler', 'overheating'],
  overheating: ['temperature', 'cooler', 'overheating'],
  filter: ['filter', 'element', 'restriction'],
  filters: ['filter', 'element', 'restriction'],
  coolant: ['coolant', 'emulsion', 'concentration'],
  safety: ['safety', 'lockout', 'guard', 'interlock'],
  lock: ['lockout', 'LOTO', 'isolation'],
  brake: ['stopping', 'safety', 'guard'],
  calibration: ['calibration', 'torque', 'verification'],
  torque: ['torque', 'calibration'],
  alignment: ['alignment', 'runout', 'tool changer'],
  backlash: ['backlash', 'ball screw', 'accuracy'],
  belt: ['belt', 'tracking', 'tension'],
  bearing: ['bearing', 'grease', 'roller'],
  pressure: ['pressure', 'hydraulic', 'accumulator'],
  hydraulic: ['hydraulic', 'oil', 'pressure'],
  air: ['air', 'filter', 'compressor'],
  compressor: ['compressor', 'filter', 'separator'],
  clean: ['clean', 'cleaning', 'wipe'],
  change: ['replace', 'change', 'service'],
  replace: ['replace', 'change', 'service'],
  service: ['service', 'maintenance', 'replace'],
  interval: ['interval', 'cycle', 'hours'],
  spindle: ['spindle', 'runout', 'taper'],
  press: ['press', 'ram', 'hydraulic'],
  conveyor: ['conveyor', 'belt', 'roller']
}

function stem(word: string): string {
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3)
  if (word.length > 4 && word.endsWith('ed')) return word.slice(0, -2)
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1)
  return word
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map(stem)
}

function expand(terms: string[]): string[] {
  const out = new Set<string>()
  for (const t of terms) {
    out.add(t)
    for (const s of SYNONYMS[t] ?? []) out.add(stem(s.toLowerCase()))
  }
  return [...out]
}

interface SectionRow {
  id: number
  guide_id: number
  title: string
  tags: string
  spec: string | null
  steps: string
  doc_ref: string
  guide_title: string
  asset_tags: string
}

export function searchGuides(db: Db, query: string, assetTag?: string): GuideMatch[] {
  const terms = expand(tokenize(query))
  if (terms.length === 0) return []

  const rows = db
    .prepare(
      `SELECT s.id, s.guide_id, s.title, s.tags, s.spec, s.steps,
              g.doc_ref, g.title AS guide_title, g.asset_tags
       FROM guide_sections s
       JOIN guides g ON g.id = s.guide_id`
    )
    .all() as SectionRow[]

  const scored: GuideMatch[] = []

  for (const row of rows) {
    const assetTags = row.asset_tags ? row.asset_tags.split(',') : []

    // When the question is scoped to a machine, sections for other machines are penalised
    // rather than hidden — plant-wide guides (LOTO) must still answer.
    let scopeBonus = 0
    if (assetTag) {
      if (assetTags.length === 0) scopeBonus = 1
      else if (assetTags.includes(assetTag)) scopeBonus = 6
      else scopeBonus = -4
    }

    const titleText = row.title.toLowerCase()
    const tagText = row.tags.toLowerCase()
    const bodyText = row.steps.toLowerCase()
    const matched: string[] = []
    let score = 0

    for (const term of terms) {
      if (term.length < 3) continue
      let hit = 0
      if (titleText.includes(term)) hit += 3
      if (tagText.includes(term)) hit += 2
      const bodyHits = bodyText.split(term).length - 1
      if (bodyHits > 0) hit += Math.min(bodyHits, 3)
      if (hit > 0) {
        score += hit
        matched.push(term)
      }
    }

    // A direct mention of the machine tag in the question is a strong signal.
    if (assetTag && (titleText.includes(assetTag.toLowerCase()) || assetTags.includes(assetTag))) {
      score += 2
    }

    score += scopeBonus
    if (score <= 0 || matched.length === 0) continue

    scored.push({
      sectionId: row.id,
      guideTitle: row.guide_title,
      docRef: row.doc_ref,
      assetTags,
      title: row.title,
      spec: row.spec,
      steps: row.steps.split('\n'),
      score,
      matched: [...new Set(matched)]
    })
  }

  return scored.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, 5)
}

export function answerGuideQuery(db: Db, query: string, assetTag?: string): GuideAnswer {
  const q = query.trim()

  if (q.length < 3) {
    return { query, scope: assetTag ?? null, matches: [], kind: 'too-short' }
  }

  const matches = searchGuides(db, q, assetTag)
  return {
    query,
    scope: assetTag ?? null,
    matches,
    kind: matches.length > 0 ? 'answer' : 'no-match'
  }
}

/** Example questions offered when the panel first opens, so the feature is discoverable. */
export const GUIDE_SUGGESTIONS = [
  'How do I check spindle runout?',
  'Hydraulic oil is leaking, what do I check?',
  'How often should ram guides be greased?',
  'What is the coolant concentration?',
  'Belt keeps drifting off the conveyor',
  'What do I isolate before maintenance?'
]
