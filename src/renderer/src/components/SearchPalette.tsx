import { useEffect, useMemo, useRef, useState } from 'react'
import { CornerDownLeft, Loader2, Search, Wrench, ClipboardList } from 'lucide-react'
import type { SearchAnswer, SearchHit } from '@shared/types'

/**
 * Ctrl+K — one box over the whole plant.
 *
 * It answers in two ways and says which one it used: a lookup (a tag, a person, part of a title) or a
 * question ("what is overdue"). Under the results it prints the filter and the count it read, because an
 * answer nobody can check is a guess with better formatting.
 */

export default function SearchPalette({
  onClose,
  onPick
}: {
  onClose: () => void
  onPick: (hit: SearchHit) => void
}) {
  const [query, setQuery] = useState('')
  const [answer, setAnswer] = useState<SearchAnswer | null>(null)
  const [busy, setBusy] = useState(false)
  const [cursor, setCursor] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    const q = query.trim()
    if (q.length === 0) {
      setAnswer(null)
      setBusy(false)
      return
    }
    let alive = true
    setBusy(true)
    const timer = setTimeout(() => {
      void window.factooooo.search
        .query(q)
        .then((res) => {
          if (!alive) return
          setAnswer(res)
          setCursor(0)
          setError(null)
        })
        .catch((err: unknown) => {
          if (alive) setError(err instanceof Error ? err.message : String(err))
        })
        .finally(() => {
          if (alive) setBusy(false)
        })
    }, 120)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [query])

  const hits = useMemo(() => answer?.hits ?? [], [answer])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setCursor((c) => Math.min(c + 1, Math.max(hits.length - 1, 0)))
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCursor((c) => Math.max(c - 1, 0))
      return
    }
    if (e.key === 'Enter' && hits[cursor]) {
      e.preventDefault()
      onPick(hits[cursor])
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/30 px-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        data-testid="search-palette"
        className="w-full max-w-[680px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2.5">
          <Search size={15} className="shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            data-testid="search-input"
            placeholder="Machine tag, person, task — or ask: what is overdue"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {busy && <Loader2 size={14} className="animate-spin text-slate-400" />}
          <kbd className="rounded border border-slate-200 px-1 text-[10px] text-slate-500">Esc</kbd>
        </div>

        <div className="max-h-[54vh] overflow-y-auto">
          {error && <p className="px-4 py-3 text-[12px] text-red-700">{error}</p>}

          {!answer && !error && (
            <p className="px-4 py-6 text-[12px] text-slate-500">
              Type a machine tag (<span className="num">MC-03</span>), a technician's name, or a question like
              <span className="font-medium text-slate-700"> what is overdue</span>.
            </p>
          )}

          {answer && hits.length === 0 && (
            <p className="px-4 py-6 text-[12px] text-slate-500" data-testid="search-empty">
              Nothing matches. The search reads machine codes, names, lines, task titles, technicians,
              categories and remarks.
            </p>
          )}

          {hits.length > 0 && (
            <ul data-testid="search-results">
              {hits.map((hit, i) => (
                <li key={`${hit.kind}-${hit.id}`}>
                  <button
                    onMouseEnter={() => setCursor(i)}
                    onClick={() => onPick(hit)}
                    data-testid="search-hit"
                    className={`flex w-full items-start gap-2.5 px-3 py-2 text-left ${
                      i === cursor ? 'bg-sky-50' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 rounded p-1 ${hit.kind === 'machine' ? 'bg-slate-100 text-slate-600' : 'bg-slate-100 text-slate-500'}`}
                    >
                      {hit.kind === 'machine' ? <Wrench size={11} /> : <ClipboardList size={11} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-slate-900">{hit.label}</span>
                      <span className="block truncate text-[11px] text-slate-500">{hit.sub}</span>
                    </span>
                    <span className="mt-0.5 shrink-0 text-[10px] text-slate-400">{hit.reason}</span>
                    {i === cursor && <CornerDownLeft size={12} className="mt-1 shrink-0 text-slate-400" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* the honesty strip: what was searched, and what was read */}
        {answer && (
          <div className="border-t border-slate-200 bg-slate-50 px-3 py-1.5" data-testid="search-reading">
            <p className="text-[10.5px] leading-snug text-slate-600">
              <span className="font-semibold text-slate-700">{answer.answered ? 'Answered by filter' : 'Searched'}:</span>{' '}
              {answer.filter}
              {answer.reading ? ` · ${answer.reading}` : ''}
            </p>
            <p className="text-[9.5px] text-slate-400">
              Read from this computer's database. No language model, no internet.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
