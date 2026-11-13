import type { Db } from './driver'
import type { GuideAnswer, GuideMatch } from '../../shared/types'

/**
 * Guide retrieval — vector-space ranking.
 *
 * Each guide section is turned into a sparse term vector (TF-IDF weighted by field: title > tags >
 * step text) and compared with the question vector by cosine similarity. That is what makes
 * paraphrased and misspelled questions work far better than plain keyword counting:
 *
 *   - rare technical terms carry more weight (IDF) than words every section contains
 *   - cosine ignores section length, so a five-step procedure does not outrank a precise one
 *   - query terms are expanded with a maintenance thesaurus, then fuzzy-matched against the
 *     vocabulary by trigram similarity, so "spindel runout" still lands on the spindle section
 *
 * It is a lexical vector model, not a neural embedding: no model file, no download, no native
 * dependency, works offline, and every ranking decision is inspectable. A neural embedder can be
 * dropped in behind `rankSections` later without touching the UI or the database.
 */

const STOPWORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'do', 'does', 'how', 'what', 'when', 'why', 'to', 'for', 'of',
  'on', 'in', 'at', 'and', 'or', 'i', 'we', 'my', 'should', 'can', 'it', 'this', 'that', 'with',
  'be', 'if', 'from', 'need', 'want', 'get', 'there', 'any', 'about', 'into', 'out', 'up', 'our'
])

/** Maintenance vocabulary: one word expands into the terms procedure text actually uses. */
const SYNONYMS: Record<string, string[]> = {
  grease: ['lubrication', 'lube', 'grease', 'greasing'],
  greasing: ['lubrication', 'lube', 'grease'],
  lubricate: ['lubrication', 'lube', 'grease'],
  lubrication: ['lubrication', 'lube', 'grease'],
  lube: ['lubrication', 'grease'],
  oil: ['oil', 'lubrication', 'hydraulic'],
  leak: ['leak', 'seal', 'pressure', 'leaking'],
  leaking: ['leak', 'seal', 'pressure'],
  drip: ['leak', 'seal'],
  noise: ['noise', 'bearing', 'squeal'],
  noisy: ['noise', 'bearing', 'squeal'],
  squeal: ['noise', 'bearing'],
  vibration: ['vibration', 'runout', 'chatter'],
  vibrate: ['vibration', 'runout'],
  shaking: ['vibration', 'runout'],
  chatter: ['chatter', 'runout', 'vibration'],
  hot: ['temperature', 'cooler', 'overheating'],
  overheating: ['temperature', 'cooler', 'overheating'],
  warm: ['temperature', 'cooler'],
  filter: ['filter', 'element', 'restriction'],
  filters: ['filter', 'element'],
  air: ['air', 'compressor', 'filter'],
  coolant: ['coolant', 'emulsion', 'concentration'],
  emulsion: ['coolant', 'emulsion'],
  safety: ['safety', 'lockout', 'guard', 'interlock'],
  lock: ['lockout', 'isolation', 'loto'],
  lockout: ['lockout', 'isolation', 'loto'],
  calibration: ['calibration', 'torque', 'verification'],
  torque: ['torque', 'calibration'],
  alignment: ['alignment', 'runout', 'tool'],
  backlash: ['backlash', 'screw', 'accuracy'],
  belt: ['belt', 'tracking', 'tension'],
  tracking: ['tracking', 'belt', 'drift'],
  bearing: ['bearing', 'grease', 'roller'],
  pressure: ['pressure', 'hydraulic', 'accumulator'],
  hydraulic: ['hydraulic', 'oil', 'pressure'],
  accumulator: ['accumulator', 'pressure', 'nitrogen'],
  compressor: ['compressor', 'filter', 'separator'],
  spindle: ['spindle', 'runout', 'taper'],
  press: ['press', 'ram', 'hydraulic'],
  ram: ['ram', 'guide', 'press'],
  conveyor: ['conveyor', 'belt', 'roller'],
  clean: ['clean', 'cleaning', 'wipe'],
  change: ['replace', 'change', 'service'],
  replace: ['replace', 'change'],
  service: ['service', 'maintenance', 'replace'],
  interval: ['interval', 'cycle', 'hours'],
  how_often: ['interval', 'every', 'hours', 'cycles'],
  check: ['check', 'inspect', 'verify'],
  inspect: ['inspect', 'check', 'measure']
}

function stem(word: string): string {
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3)
  if (word.length > 4 && word.endsWith('ed')) return word.slice(0, -2)
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1)
  return word
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .replace(/[-']/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map(stem)
}

function trigrams(word: string): Set<string> {
  const padded = ` ${word} `
  const out = new Set<string>()
  for (let i = 0; i < padded.length - 2; i++) out.add(padded.slice(i, i + 3))
  return out
}

function trigramSimilarity(a: string, b: string): number {
  const A = trigrams(a)
  const B = trigrams(b)
  let shared = 0
  for (const g of A) if (B.has(g)) shared++
  return shared / (A.size + B.size - shared)
}

/* ------------------------------------------------------------------ section documents */

export interface SectionDoc {
  id: number
  guideTitle: string
  docRef: string
  assetTags: string[]
  title: string
  spec: string | null
  steps: string[]
  tags: string
}

const FIELD_WEIGHTS = { title: 2.5, tags: 2.0, body: 1.0 }

function termWeights(doc: SectionDoc): Map<string, number> {
  const weights = new Map<string, number>()
  const addField = (text: string, fieldWeight: number) => {
    const counts = new Map<string, number>()
    for (const t of tokenize(text)) counts.set(t, (counts.get(t) ?? 0) + 1)
    for (const [term, count] of counts) {
      const tf = 1 + Math.log(count)
      weights.set(term, (weights.get(term) ?? 0) + tf * fieldWeight)
    }
  }
  addField(doc.title, FIELD_WEIGHTS.title)
  addField(doc.tags, FIELD_WEIGHTS.tags)
  addField(doc.steps.join(' '), FIELD_WEIGHTS.body)
  return weights
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0
  let na = 0
  let nb = 0
  for (const [term, w] of a) {
    na += w * w
    const other = b.get(term)
    if (other) dot += w * other
  }
  for (const w of b.values()) nb += w * w
  if (na === 0 || nb === 0) return 0
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

/**
 * Rank sections against a free-text question.
 * Pure function: no database, no I/O — which is what makes it unit-testable.
 */
export function rankSections(docs: SectionDoc[], query: string, assetTag?: string): GuideMatch[] {
  const queryTokens = tokenize(query)
  if (queryTokens.length === 0 || docs.length === 0) return []

  const vectors = docs.map((d) => termWeights(d))

  // document frequency per term, across sections
  const df = new Map<string, number>()
  for (const v of vectors) for (const term of v.keys()) df.set(term, (df.get(term) ?? 0) + 1)
  const idf = (term: string) => Math.log((docs.length + 1) / ((df.get(term) ?? 0) + 1)) + 1

  // vocabulary for fuzzy matching of unknown words (typos, inflections)
  const vocab = new Set<string>()
  for (const v of vectors) for (const term of v.keys()) vocab.add(term)

  const queryWeights = new Map<string, number>()
  const matchedTerms = new Set<string>()

  for (const token of queryTokens) {
    const expanded = [token, ...(SYNONYMS[token] ?? []).map((s) => stem(s.toLowerCase()))]

    for (const [i, term] of expanded.entries()) {
      // expansion terms count for less than the word the user actually typed
      const base = i === 0 ? 1 : 0.6
      if (df.has(term)) {
        queryWeights.set(term, Math.max(queryWeights.get(term) ?? 0, base * idf(term)))
        if (i === 0) matchedTerms.add(term)
        continue
      }
      // unknown word: forward the weight to the closest vocabulary term if it is close enough
      let best: { term: string; sim: number } | null = null
      for (const candidate of vocab) {
        const sim = trigramSimilarity(term, candidate)
        if (!best || sim > best.sim) best = { term: candidate, sim }
      }
      if (best && best.sim >= 0.55) {
        queryWeights.set(best.term, Math.max(queryWeights.get(best.term) ?? 0, base * 0.7 * idf(best.term)))
        if (i === 0) matchedTerms.add(best.term)
      }
    }
  }

  if (queryWeights.size === 0) return []

  const phrase = query.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
  const results: GuideMatch[] = []

  docs.forEach((doc, index) => {
    const vector = vectors[index]
    const similarity = cosine(queryWeights, vector)
    // Lexical evidence has to stand on its own: scoring boosts for scope or an exact phrase must
    // not promote a section that shares almost no vocabulary with the question.
    if (similarity < 0.08) return

    let score = similarity * 100

    // whole-phrase hit is a strong signal ("hydraulic oil analysis")
    if (phrase.length > 8) {
      const body = `${doc.title} ${doc.tags} ${doc.steps.join(' ')}`
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
      if (body.includes(phrase)) score += 8
    }

    // machine scoping: prefer the named asset, keep plant-wide guidance reachable, demote others
    if (assetTag) {
      if (doc.assetTags.length === 0) score += 2
      else if (doc.assetTags.includes(assetTag)) score += 12
      else score -= 15
    }

    if (score <= 0) return

    const hits = [...matchedTerms].filter((t) => vector.has(t))

    results.push({
      sectionId: doc.id,
      guideTitle: doc.guideTitle,
      docRef: doc.docRef,
      assetTags: doc.assetTags,
      title: doc.title,
      spec: doc.spec,
      steps: doc.steps,
      score: Math.round(score * 10) / 10,
      matched: hits.slice(0, 6)
    })
  })

  return results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, 5)
}

/* ------------------------------------------------------------------ database binding */

interface SectionRow {
  id: number
  title: string
  tags: string
  spec: string | null
  steps: string
  doc_ref: string
  guide_title: string
  asset_tags: string
}

function loadDocs(db: Db): SectionDoc[] {
  const rows = db
    .prepare(
      `SELECT s.id, s.title, s.tags, s.spec, s.steps,
              g.doc_ref, g.title AS guide_title, g.asset_tags
       FROM guide_sections s
       JOIN guides g ON g.id = s.guide_id`
    )
    .all() as SectionRow[]

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    tags: r.tags,
    spec: r.spec,
    steps: r.steps.split('\n'),
    docRef: r.doc_ref,
    guideTitle: r.guide_title,
    assetTags: r.asset_tags ? r.asset_tags.split(',') : []
  }))
}

export function searchGuides(db: Db, query: string, assetTag?: string): GuideMatch[] {
  return rankSections(loadDocs(db), query, assetTag)
}

export function answerGuideQuery(db: Db, query: string, assetTag?: string): GuideAnswer {
  const q = query.trim()
  if (q.length < 3) return { query, scope: assetTag ?? null, matches: [], kind: 'too-short' }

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
  'Which jobs are overdue?',
  'History for CNC-01 last month',
  'How many jobs did we complete this week?',
  'What is our on-time compliance?',
  'Hydraulic oil is leaking, what do I check?',
  'How do I check spindle runout?'
]
