import type { HistoryRow } from '@shared/types'
import { fmtDate } from '@/lib/format'
import { ImageIcon } from 'lucide-react'

/** Completion log, newest first. */
export default function HistoryTable({ history }: { history: HistoryRow[] }) {
  return (
    <div className="panel mt-4 overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Completion history, most recent first</caption>
        <thead>
          <tr className="border-b border-line/70 bg-void/30">
            {['Completed', 'Asset', 'Task', 'Technician', 'Hours', 'Result', 'Evidence'].map((h) => (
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
          {history.map((h) => (
            <tr
              key={h.id}
              data-testid="history-row"
              className="border-b border-line/50 last:border-b-0 hover:bg-white/[0.018]"
            >
              <td className="num px-4 py-2.5 text-[11px] text-ink-dim">{fmtDate(h.completedAt)}</td>
              <td className="num px-4 py-2.5 text-[11px] font-semibold tracking-wide text-teal/90">{h.assetTag}</td>
              <td className="px-4 py-2.5 text-[12px] text-ink">
                <span className="truncate">{h.title}</span>{' '}
                <span className="num text-[10px] text-ink-mute">{h.taskCode}</span>
              </td>
              <td className="truncate px-4 py-2.5 text-[11px] text-ink-dim">{h.completedBy}</td>
              <td className="num px-4 py-2.5 text-[11px] text-ink-dim">{h.hours}</td>
              <td className="px-4 py-2.5">
                <span
                  className={`num rounded px-1.5 py-[2px] text-[9.5px] font-semibold uppercase tracking-wide ${
                    h.onTime ? 'bg-ok/10 text-ok' : 'bg-amber/10 text-amber'
                  }`}
                >
                  {h.onTime ? 'on time' : 'late'}
                </span>
              </td>
              <td className="px-4 py-2.5">
                {h.photoPath || h.note ? (
                  <div className="flex items-center gap-1.5">
                    {h.photoPath && (
                      <button
                        onClick={() => void window.factooooo.photos.open(h.photoPath!)}
                        data-testid="history-photo"
                        title="Open the photo attached to this job"
                        className="rounded border border-line p-1 text-ink-mute hover:border-line-strong hover:text-ink"
                      >
                        <ImageIcon size={11} aria-hidden="true" />
                      </button>
                    )}
                    {h.note && (
                      <span className="max-w-[220px] truncate text-[10.5px] text-ink-mute" title={h.note}>
                        {h.note}
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-[10.5px] text-ink-mute/50">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
