import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, CornerDownLeft, Database, Loader2, Search, X, ArrowRight } from 'lucide-react'
import type { AssetRow, AskAnswer, GuideAnswer, LookupHit } from '@shared/types'
import { useUi } from '@/store/ui'

/**
 * Guide assistant palette.
 *
 * Retrieval is local and deterministic: the question is matched against bundled guide sections
 * and every answer cites the guide document and section it came from. The panel says so, and
 * labels the guides as bundled examples — these are not manufacturer manuals.
 */
/* ------------------------------------------------------------------------------- */

function DataCard({ data }: { data: AskAnswer }) {
  return (
    <section data-testid="ask-answer" className="mb-4 rounded-lg border border-teal/25 bg-teal/[0.04] p-3.5">
      <div className="flex items-start gap-2">
        <Database size={13} className="mt-[2px] shrink-0 text-teal" />
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-ink">{data.title}</div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-dim">{data.summary}</p>
        </div>
      </div>

      {data.rows.length > 0 && (
        <div className="mt-2.5 overflow-x-auto rounded border border-line/70 bg-void/30">
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr>
                {data.columns.map((c) => (
                  <th
                    key={c}
                    className="border-b border-line/70 px-2 py-1.5 text-left text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-mute"
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row, i) => (
                <tr key={i} className="border-b border-line/40 last:border-b-0">
                  {row.map((cell, j) => (
                    <td key={j} className="num whitespace-nowrap px-2 py-1.5 text-ink-dim">
                      {String(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[10px] text-ink-mute">
        <span>Filter: {data.filter}</span>
        <details>
          <summary className="cursor-pointer text-ink-mute/80 hover:text-ink-dim">show query</summary>
          <code className="num mt-1 block whitespace-pre-wrap break-all text-[9.5px] leading-relaxed text-ink-mute/70">
            {data.sql}
          </code>
        </details>
      </div>
    </section>
  )
}

export default function GuidePalette() {
  const open = useUi((s) => s.paletteOpen)
  const scope = useUi((s) => s.paletteScope)
  const seed = useUi((s) => s.paletteSeed)
  const close = useUi((s) => s.closePalette)
  const focusOn = useUi((s) => s.focusOn)

  const [query, setQuery] = useState('')
  const [assetTag, setAssetTag] = useState<string | null>(scope)
  const [answer, setAnswer] = useState<GuideAnswer | null>(null)
  const [data, setData] = useState<AskAnswer | null>(null)
  const [hits, setHits] = useState<LookupHit[]>([])
  const [failure, setFailure] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [assets, setAssets] = useState<AssetRow[]>([])
  const [loading, setLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // reset when opened, honour an incoming machine scope and a seeded question
  useEffect(() => {
    if (!open) return
    setAssetTag(scope ?? null)
    setQuery(seed ?? '')
    setAnswer(null)
    setData(null)
    setHits([])
    setFailure(null)
    setTimeout(() => inputRef.current?.focus(), 30)
  }, [open, scope, seed])

  useEffect(() => {
    if (!open) return
    void window.factooooo.assistant.suggestions().then(setSuggestions)
    void window.factooooo.maintenance.assets().then(setAssets)
  }, [open])

  // debounced search: navigation, records and guidance all answer the same keystrokes
  useEffect(() => {
    if (!open) return
    if (query.trim().length < 2) {
      setAnswer(null)
      setData(null)
      setHits([])
      setFailure(null)
      return
    }
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        // All three run on every question: a name should take you somewhere, a number should be
        // counted, and a symptom should return the procedure.
        const [found, guides, facts] = await Promise.all([
          window.factooooo.assistant.lookup(query.trim()),
          window.factooooo.assistant.search(query.trim(), assetTag ?? undefined),
          window.factooooo.assistant.ask(query.trim(), assetTag ?? undefined)
        ])
        setHits(found)
        setAnswer(guides)
        setData(facts.kind === 'data' ? facts : null)
        setFailure(null)
      } catch (err) {
        // Never leave a previous answer on screen as if it were the new one.
        setAnswer(null)
        setData(null)
        setHits([])
        setFailure(err instanceof Error ? err.message : String(err))
      } finally {
        setLoading(false)
      }
    }, 180)
    return () => clearTimeout(t)
  }, [query, assetTag, open])

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') close()
      // Enter opens the first thing the query names, so Ctrl+K → "CNC-02" → Enter is a jump.
      if (e.key === 'Enter' && hits.length > 0) {
        const first = hits[0]
        focusOn(first.kind, first.id)
        return
      }
      if (e.key === 'Enter' && suggestions.length && query.length < 3) {
        setQuery(suggestions[0])
      }
    },
    [close, query, suggestions, hits, focusOn]
  )

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-void/70 px-4 pt-[8vh] backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div
        data-testid="guide-palette"
        className="flex max-h-[78vh] w-full max-w-[760px] flex-col overflow-hidden rounded-xl border border-line-strong bg-panel shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]"
      >
        {/* search row */}
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Search size={15} className="shrink-0 text-ink-mute" />
          <input
            ref={inputRef}
            data-testid="guide-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Ask about a machine, or which jobs are overdue…"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink placeholder:text-ink-mute/70 focus:outline-none"
          />
          {loading && <Loader2 size={13} className="animate-spin text-ink-mute" />}
          <select
            data-testid="guide-scope"
            value={assetTag ?? ''}
            onChange={(e) => setAssetTag(e.target.value || null)}
            className="shrink-0 rounded border border-line bg-elevated px-1.5 py-1 text-[10.5px] text-ink-dim focus:outline-none"
            title="Limit the answer to one machine"
          >
            <option value="">All machines</option>
            {assets.map((a) => (
              <option key={a.tag} value={a.tag}>
                {a.tag}
              </option>
            ))}
          </select>
          <button onClick={close} className="shrink-0 text-ink-mute hover:text-ink" title="Close (Esc)">
            <X size={14} />
          </button>
        </div>

        {/* body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {hits.length > 0 && (
            <section data-testid="lookup-hits" className="mb-3">
              <div className="eyebrow pb-1.5">Jump to</div>
              <ul className="m-0 list-none space-y-0.5 p-0">
                {hits.map((h) => (
                  <li key={`${h.kind}-${h.id}`}>
                    <button
                      onClick={() => focusOn(h.kind, h.id)}
                      data-testid="lookup-hit"
                      className="flex w-full items-center gap-2.5 rounded border border-transparent px-2 py-1.5 text-left transition-colors hover:border-line hover:bg-white/[0.03]"
                    >
                      <span className="num shrink-0 rounded border border-line/70 px-1 text-[8.5px] uppercase tracking-wide text-ink-mute">
                        {h.kind}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">{h.label}</span>
                      <span className="num shrink-0 text-[10px] text-ink-mute">{h.detail}</span>
                      <ArrowRight size={11} className="shrink-0 text-ink-mute" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data && <DataCard data={data} />}

          {failure && (
            <div
              data-testid="ask-error"
              className="mb-4 rounded border border-danger/30 bg-danger/[0.07] px-3 py-2 text-[11.5px] text-danger/90"
            >
              Could not answer that: {failure}
            </div>
          )}

          {!answer && !data && !failure && query.trim().length < 3 && (
            <div>
              <div className="eyebrow">Try one of these</div>
              <div className="mt-2 space-y-1">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    onClick={() => setQuery(s)}
                    className="flex w-full items-center gap-2 rounded border border-transparent px-2 py-1.5 text-left text-[12.5px] text-ink-dim transition-colors hover:border-line hover:bg-white/[0.03] hover:text-ink"
                  >
                    <CornerDownLeft size={11} className="shrink-0 text-ink-mute" />
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {answer && answer.kind === 'no-match' && !data && (
            <div className="py-8 text-center">
              <div className="text-[13px] text-ink-dim">No guide section matches that question.</div>
              <div className="mt-1 text-[11.5px] text-ink-mute">
                Try naming the machine part (spindle, filter, belt, accumulator) or the symptom
                (leak, noise, vibration).
              </div>
            </div>
          )}

          {answer?.matches.map((m, i) => (
            <article
              key={m.sectionId}
              data-testid="guide-result"
              className={`border-line/70 pb-4 ${i > 0 ? 'mt-4 border-t pt-4' : ''}`}
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-[13.5px] font-semibold text-ink">{m.title}</h3>
                <span className="num shrink-0 rounded border border-line bg-white/[0.03] px-1.5 py-[1px] text-[9px] uppercase tracking-wide text-ink-mute">
                  {m.assetTags.length ? m.assetTags.join(' · ') : 'plant-wide'}
                </span>
              </div>

              {m.spec && (
                <div className="mt-2 rounded border border-teal/20 bg-teal/[0.06] px-2.5 py-1.5">
                  <span className="text-[11.5px] leading-snug text-teal-soft/90">{m.spec}</span>
                </div>
              )}

              <ol className="mt-2.5 space-y-1.5">
                {m.steps.map((step, n) => (
                  <li key={n} className="flex gap-2.5">
                    <span className="num mt-[3px] w-3.5 shrink-0 text-[10px] text-teal/70">{n + 1}</span>
                    <span className="text-[12px] leading-relaxed text-ink-dim">{step}</span>
                  </li>
                ))}
              </ol>

              <div className="mt-2.5 flex items-center gap-1.5 text-[10px] text-ink-mute">
                <BookOpen size={10} />
                <span>
                  {m.guideTitle} · <span className="num">{m.docRef}</span> · matched{' '}
                  <span className="num text-ink-mute/80">{m.matched.slice(0, 4).join(', ')}</span>
                </span>
              </div>
            </article>
          ))}
        </div>

        {/* footer: honesty about what this is */}
        <div className="flex items-start gap-2 border-t border-line bg-void/40 px-4 py-2.5 text-[10px] leading-snug text-ink-mute">
          {data && !(answer?.matches.length ?? 0) ? (
            <>
              <span className="shrink-0 whitespace-nowrap rounded border border-teal/25 bg-teal/10 px-1.5 py-[1px] font-semibold tracking-wide text-teal">
                LOCAL RECORDS
              </span>
              <span className="min-w-0">
                Answered by querying the local database — simulated plant data, no cloud model, nothing
                leaves this PC. The filter and query are shown so the number can be reproduced.
              </span>
            </>
          ) : (
            <>
              <span className="shrink-0 whitespace-nowrap rounded border border-amber/25 bg-amber/10 px-1.5 py-[1px] font-semibold tracking-wide text-amber">
                BUNDLED EXAMPLES
              </span>
              <span className="min-w-0">
                Local keyword search over the built-in guides — not a cloud model, and not manufacturer
                documentation. Verify against your machine manual before use.
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
