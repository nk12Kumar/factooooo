import { describe, expect, it } from 'vitest'
import { rankSections, tokenize, type SectionDoc } from './guides'
import { GUIDE_SEED } from './guides-seed'

/**
 * The ranker is a pure function over section documents, so it can be tested without a database or
 * an Electron window. Fixtures come from the real bundled guides, not invented text — a test that
 * passes against made-up documents proves nothing about what ships.
 */

let nextId = 0
const DOCS: SectionDoc[] = GUIDE_SEED.flatMap((guide) =>
  guide.sections.map((section) => ({
    id: ++nextId,
    guideTitle: guide.title,
    docRef: guide.docRef,
    assetTags: guide.assetTags,
    title: section.title,
    spec: section.spec ?? null,
    steps: section.steps,
    tags: section.tags
  }))
)

const top = (query: string, scope?: string) => rankSections(DOCS, query, scope)[0]

describe('tokenizer', () => {
  it('drops stopwords and stems plurals', () => {
    expect(tokenize('How do I check the bearings?')).toEqual(['check', 'bearing'])
  })

  it('splits hyphens and still drops stopwords', () => {
    expect(tokenize('lock-out tag-out')).toEqual(['lock', 'tag'])
  })
})

describe('ranking', () => {
  it('finds the exact procedure for a direct question', () => {
    expect(top('how do I check spindle runout')?.title).toBe('Spindle runout and taper inspection')
  })

  it('handles paraphrase, not just the words in the document', () => {
    const result = top('chatter marks on the finish and the part is out of round')
    expect(result?.title).toBe('Spindle runout and taper inspection')
  })

  it('handles a misspelled technical word through trigram fallback', () => {
    expect(top('spindel runout')?.title).toBe('Spindle runout and taper inspection')
  })

  it('maps "greasing" onto lubrication procedures', () => {
    expect(top('greasing the ram guides')?.title).toBe('Ram guide lubrication')
  })

  it('finds oil-related procedures for a symptom description', () => {
    const result = top('hydraulic oil is leaking everywhere')
    expect(result).toBeDefined()
    expect(['GD-PRS-01', 'GD-HYD-01']).toContain(result.docRef)
  })

  it('answers "how often" questions with interval guidance', () => {
    const result = top('how often do I need to grease the press ram')
    expect(result?.title).toBe('Ram guide lubrication')
    expect(result?.spec).toMatch(/cycles|monthly/i)
  })

  it('prefers the named machine when the question is scoped', () => {
    expect(top('filter replacement', 'CMP-01')?.docRef).toBe('GD-CMP-01')
  })

  it('returns nothing for a question the guides cannot cover', () => {
    expect(rankSections(DOCS, 'quarterly tax filing deadline')).toEqual([])
  })

  it('is deterministic: the same question always ranks identically', () => {
    const a = rankSections(DOCS, 'coolant smells bad', 'CNC-01').map((m) => m.sectionId)
    const b = rankSections(DOCS, 'coolant smells bad', 'CNC-01').map((m) => m.sectionId)
    expect(a).toEqual(b)
    expect(a.length).toBeGreaterThan(0)
  })

  it('never returns an empty title or missing steps for a match', () => {
    for (const match of rankSections(DOCS, 'safety isolation before maintenance')) {
      expect(match.title.length).toBeGreaterThan(3)
      expect(match.steps.length).toBeGreaterThan(2)
      expect(match.docRef).toMatch(/^GD-/)
    }
  })
})
