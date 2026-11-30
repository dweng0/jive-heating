import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { describe, reportError } from '@/lib/errorReports'

/** A page that fails to draw says so, and the failure reaches the service log; the rest of the app keeps working. */
export class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    const told = describe(error)
    reportError({ ...told, stack: `${told.stack ?? ''}\n${info.componentStack ?? ''}`, stage: 'drawing a page' })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="space-y-3 py-12 text-center">
        <p className="font-semibold">This page could not be shown.</p>
        <Button onClick={() => location.reload()}>Reload</Button>
      </div>
    )
  }
}
