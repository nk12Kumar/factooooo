import { NavLink } from 'react-router-dom'
import { ChevronsLeft, ChevronsRight, Lock } from 'lucide-react'
import { PRIMARY, LATER } from '@/lib/modules'
import { useUi } from '@/store/ui'

function Logo({ collapsed }: { collapsed: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0">
        <defs>
          <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2DD4BF" />
            <stop offset="100%" stopColor="#0D9488" />
          </linearGradient>
        </defs>
        <path d="M16 2.2 27.6 8.9v14.2L16 29.8 4.4 23.1V8.9z" fill="none" stroke="url(#lg)" strokeWidth="1.6" />
        <path d="M12.4 21.5V10.9h7.6M12.4 16.4h5.9" stroke="#5EEAD4" strokeWidth="1.9" fill="none" strokeLinecap="square" />
      </svg>
      {!collapsed && (
        <div className="min-w-0">
          <div className="text-[13px] font-semibold leading-none tracking-[0.16em] text-ink">FACTOOOOO</div>
          <div className="mt-1 text-[9.5px] font-medium uppercase leading-none tracking-[0.18em] text-ink-mute">
            Maintenance Suite
          </div>
        </div>
      )}
    </div>
  )
}

export default function Sidebar() {
  const collapsed = useUi((s) => s.sidebarCollapsed)
  const toggle = useUi((s) => s.toggleSidebar)
  const Primary = PRIMARY.icon

  return (
    <aside
      style={{ width: collapsed ? 68 : 258 }}
      className="relative z-20 flex h-full shrink-0 flex-col border-r border-line bg-panel/70 backdrop-blur-xl transition-[width] duration-200 ease-out"
    >
      <div className={`flex h-14 items-center border-b border-line/70 ${collapsed ? 'justify-center px-0' : 'px-4'}`}>
        <Logo collapsed={collapsed} />
      </div>

      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-3">
        <NavLink
          to="/"
          end
          title={collapsed ? PRIMARY.title : undefined}
          className={({ isActive }) =>
            [
              'group relative flex items-center rounded-md text-[12.5px] font-medium transition-colors',
              collapsed ? 'h-10 justify-center' : 'h-9 gap-2.5 px-2.5',
              isActive ? 'bg-teal/10 text-teal-soft' : 'text-ink-dim hover:bg-white/[0.035] hover:text-ink'
            ].join(' ')
          }
        >
          {({ isActive }) => (
            <>
              <span
                className={`absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-r bg-teal transition-opacity ${
                  isActive ? 'opacity-100' : 'opacity-0'
                }`}
              />
              <Primary size={15.5} strokeWidth={1.9} className="shrink-0" />
              {!collapsed && <span className="truncate">Planned Maintenance</span>}
            </>
          )}
        </NavLink>

        <div className="mt-5">
          {!collapsed ? (
            <div className="flex items-center justify-between px-2.5 pb-1.5">
              <span className="eyebrow">Later</span>
              <Lock size={9.5} className="text-ink-mute/60" />
            </div>
          ) : (
            <div className="mx-auto mb-2 h-px w-6 bg-line" />
          )}

          <ul className="space-y-0.5">
            {LATER.map((m) => {
              const Icon = m.icon
              return (
                <li key={m.id}>
                  <div
                    title={collapsed ? `${m.title} — not built yet` : m.note}
                    aria-disabled="true"
                    data-module-later={m.id}
                    className={[
                      'flex cursor-not-allowed select-none items-center rounded-md text-[12.5px] text-ink-mute/45',
                      collapsed ? 'h-9 justify-center' : 'h-8 gap-2.5 px-2.5'
                    ].join(' ')}
                  >
                    <Icon size={14.5} strokeWidth={1.7} className="shrink-0 opacity-70" />
                    {!collapsed && <span className="truncate">{m.short}</span>}
                    {!collapsed && (
                      <span className="num ml-auto shrink-0 rounded border border-line/70 px-1 text-[8.5px] tracking-wide text-ink-mute/50">
                        LATER
                      </span>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      </nav>

      <div className="border-t border-line/70 p-2">
        {!collapsed ? (
          <div className="rounded-md border border-line bg-void/40 px-2.5 py-2">
            <div className="flex items-center justify-between">
              <span className="eyebrow">Data</span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-teal shadow-[0_0_6px_#2dd4bf]" />
                <span className="text-[10px] font-semibold tracking-wide text-teal">SIMULATED</span>
              </span>
            </div>
            <p className="mt-1 text-[10.5px] leading-snug text-ink-mute">
              Demonstration plant data. No machine connection.
            </p>
          </div>
        ) : (
          <div
            className="mx-auto grid h-8 w-8 place-items-center rounded-md border border-teal/30 bg-teal/10"
            title="Simulated data — no hardware connected"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-teal" />
          </div>
        )}

        <button
          onClick={toggle}
          data-testid="sidebar-toggle"
          className={`mt-2 flex h-8 w-full items-center rounded-md text-[11px] text-ink-mute transition-colors hover:bg-white/[0.04] hover:text-ink-dim ${
            collapsed ? 'justify-center' : 'gap-2 px-2.5'
          }`}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronsRight size={14} /> : <ChevronsLeft size={14} />}
          {!collapsed && <span>Collapse</span>}
        </button>
      </div>
    </aside>
  )
}
