import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'

interface State {
  error: Error | null
}

/**
 * Renderer error boundary.
 *
 * Without this, an exception anywhere in the tree unmounts everything and the user is left with a
 * blank window and no way to tell me what happened. The boundary keeps the shell visible, shows the
 * message, and reports it to the main process log so it survives the session.
 */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    void window.factooooo?.system
      ?.reportError?.(`renderer: ${error.message}\n${info.componentStack ?? ''}`)
      .catch(() => undefined)
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children

    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="panel max-w-[560px] p-6">
          <div className="flex items-center gap-2.5">
            <AlertTriangle size={16} className="text-danger" aria-hidden="true" />
            <h1 className="text-[15px] font-semibold text-ink">Something broke in the interface</h1>
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-ink-dim">
            The maintenance data is safe — this is a display failure, not a database one. The error was
            written to the application log.
          </p>
          <pre className="num mt-3 max-h-[160px] overflow-auto rounded border border-line bg-void/50 p-2.5 text-[10.5px] text-danger/90">
            {this.state.error.message}
          </pre>
          <div className="mt-4 flex gap-2">
            <button
              onClick={() => this.setState({ error: null })}
              className="rounded border border-teal/30 bg-teal/[0.08] px-3 py-1.5 text-[11.5px] font-medium text-teal hover:bg-teal/15"
            >
              Try again
            </button>
            <button
              onClick={() => window.location.reload()}
              className="rounded border border-line px-3 py-1.5 text-[11.5px] text-ink-dim hover:border-line-strong hover:text-ink"
            >
              Reload window
            </button>
          </div>
        </div>
      </div>
    )
  }
}
