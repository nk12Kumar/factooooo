import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, CornerDownLeft, Loader2, Search, X } from 'lucide-react'
import type { AssetRow, GuideAnswer } from '@shared/types'
import { useUi } from '@/store/ui'

/**
 * Guide assistant palette.
 *
 * Retrieval is local and deterministic: the question is matched against bundled guide sections
 * and every answer cites the guide document and section it came from. The panel says so, and
 * labels the guides as bundled examples — these are not manufacturer manuals.
 */
export default function GuidePalette() {
  const open = useUi((s) => s.paletteOpen)
  const scope = useUi((s) => s.paletteScope)
  const close = useUi((s) => s.closePalette)

  const [query, setQuery] = useState('')
  const [assetTag, setAssetTag] = useState<string | null>(scope)
  const [answer, setAnswer] = useState<GuideAnswer | null>(null)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [assets, setAssets] = useState<AssetRow[]>([])
  const [loading, setLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // reset when opened, honour an incoming machine scope
  useEffect(() => {
    if (!open) return
    setAssetTag(scope ?? null)
    setQuery('')
    setAnswer(null)
    setTimeout(() => inputRef.current?.focus(), 30)
  }, [open, scope])

  useEffect(() => {
    if (!open) return
    void window.factooooo.assistant.suggestions().then(setSuggestions)
    void window.factooooo.maintenance.assets().then(setAssets)
  }, [open])

  // debounced search
  useEffect(() => {
    if (!open) return
    if (query.trim().length < 3) {
      setAnswer(null)
      return
    }
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const res = await window.factooooo.assistant.search(query.trim(), assetTag ?? undefined)
        setAnswer(res)
      } finally {
        setLoading(false)
      }
    }, 180)
    return () => clearTimeout(t)
  }, [query, assetTag, open])

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') close()
      if (e.key === 'Enter' && suggestions.length && query.length < 3) {
        setQuery(suggestions[0])
      }
    },
    [close, query, suggestions]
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
            placeholder="Ask about a machine — e.g. how do I check spindle runout?"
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
          {!answer && query.trim().length < 3 && (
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

          {answer && answer.kind === 'no-match' && (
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
          <span className="shrink-0 whitespace-nowrap rounded border border-amber/25 bg-amber/10 px-1.5 py-[1px] font-semibold tracking-wide text-amber">
            BUNDLED EXAMPLES
          </span>
          <span className="min-w-0">
            Local keyword search over the built-in guides — not a cloud model, and not manufacturer
            documentation. Verify against your machine manual before use.
          </span>
        </div>
      </div>
    </div>
  )
}
