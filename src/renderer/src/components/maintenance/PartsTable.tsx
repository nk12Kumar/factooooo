import type { PartRow } from '@shared/types'
import { AlertTriangle, Package } from 'lucide-react'

/**
 * The store, as a list.
 *
 * Not a warehouse module: a code, a name, how many, where, and a red mark when it is at or below the
 * reorder point. That is enough to answer "can I start this job?" without leaving the desk.
 */
export default function PartsTable({ parts }: { parts: PartRow[] }) {
  const low = parts.filter((p) => p.low)

  return (
    <div className="mt-4">
      {low.length > 0 && (
        <div
          data-testid="low-stock-banner"
          className="mb-3 flex items-start gap-2 rounded border border-amber/30 bg-amber/[0.07] px-3 py-2.5"
        >
          <AlertTriangle size={13} className="mt-[1px] shrink-0 text-amber" aria-hidden="true" />
          <span className="text-[11.5px] leading-snug text-amber/90">
            <b>
              {low.length} part{low.length === 1 ? '' : 's'} at or below the reorder point:
            </b>{' '}
            {low.map((p) => `${p.code} (${p.onHand} ${p.unit})`).join(', ')}. Jobs that need these will stall.
          </span>
        </div>
      )}

      {parts.length === 0 ? (
        <div className="panel flex flex-col items-center gap-2 py-12 text-ink-mute">
          <Package size={18} aria-hidden="true" />
          <span className="text-[12px]">The store list is empty.</span>
        </div>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">Spare parts with stock levels and reorder points</caption>
            <thead>
              <tr className="border-b border-line/70 bg-void/30">
                {['Code', 'Part', 'On hand', 'Reorder at', 'Location', 'Status'].map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className="px-4 py-2 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-ink-mute"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {parts.map((p) => (
                <tr
                  key={p.id}
                  data-testid="part-row"
                  className="border-b border-line/50 last:border-b-0 hover:bg-white/[0.018]"
                >
                  <td className="num px-4 py-2.5 text-[11.5px] font-semibold tracking-wide text-teal/90">{p.code}</td>
                  <td className="px-4 py-2.5 text-[12px] text-ink">{p.name}</td>
                  <td className="num px-4 py-2.5 text-[11.5px] text-ink-dim">
                    {p.onHand} <span className="text-ink-mute">{p.unit}</span>
                  </td>
                  <td className="num px-4 py-2.5 text-[11px] text-ink-mute">{p.minQty}</td>
                  <td className="px-4 py-2.5 text-[11px] text-ink-mute">{p.location ?? '—'}</td>
                  <td className={`num px-4 py-2.5 text-[10.5px] uppercase tracking-wide ${p.low ? 'text-amber' : 'text-teal'}`}>
                    {p.low ? 'reorder' : 'ok'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-2 text-[10.5px] text-ink-mute/80">
        Stock is deducted when you tick a part under a completed job, and never allowed to go below zero —
        a shelf count that drifts into negative numbers is worse than no count at all.
      </p>
    </div>
  )
}
