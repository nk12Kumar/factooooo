import type { ComponentType } from 'react'
import { HelpCircle } from 'lucide-react'

/**
 * A KPI that can explain itself.
 *
 * `onExplain` opens the assistant pre-filled with the question that produces this number, so "why is
 * compliance 84 %?" is one click instead of a guess at phrasing. Cards whose number the engine cannot
 * reproduce on demand simply get no affordance — a "why" that answers something else is worse than none.
 */
export default function Kpi({
  label,
  value,
  unit,
  sub,
  tone = 'neutral',
  icon: Icon,
  onExplain
}: {
  label: string
  value: string | number
  unit?: string
  sub: string
  tone?: 'neutral' | 'danger' | 'amber' | 'teal'
  icon: ComponentType<{ size?: number; className?: string }>
  onExplain?: () => void
}) {
  const toneRing =
    tone === 'danger'
      ? 'border-danger/25'
      : tone === 'amber'
        ? 'border-amber/25'
        : tone === 'teal'
          ? 'border-teal/25'
          : 'border-line'
  const toneText =
    tone === 'danger' ? 'text-danger' : tone === 'amber' ? 'text-amber' : tone === 'teal' ? 'text-teal' : 'text-ink'

  return (
    <div className={`panel group ${toneRing} px-4 py-3.5`}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-[10.5px] font-medium uppercase leading-tight tracking-[0.11em] text-ink-mute">{label}</div>
        {onExplain ? (
          <button
            onClick={onExplain}
            data-testid="kpi-explain"
            title="Show the records behind this number"
            aria-label={`Explain ${label}`}
            className="mt-[1px] shrink-0 rounded p-[1px] text-ink-mute/60 opacity-0 transition-opacity hover:text-teal focus:opacity-100 group-hover:opacity-100"
          >
            <HelpCircle size={13} />
          </button>
        ) : (
          <Icon size={13} className="mt-[1px] shrink-0 opacity-50" />
        )}
      </div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className={`num text-[26px] font-semibold leading-none ${toneText}`}>{value}</span>
        {unit && <span className="num text-[11px] text-ink-mute">{unit}</span>}
      </div>
      <div className="mt-2 text-[10.5px] leading-snug text-ink-mute">{sub}</div>
    </div>
  )
}
