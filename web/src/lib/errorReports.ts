// Sends errors the web app did not expect to the service, which writes them to its log (POST /api/client-errors).
// Reporting must never cause trouble of its own: nothing here throws, shows anything or reports its own failures.

import { ApiError } from './api'

declare const __APP_VERSION__: string

export interface ErrorReport {
  message: string
  stack?: string
  /** Where something staged, such as showing the house, had got to */
  stage?: string
  uploadId?: string
  fileSize?: number
  webgl?: string
}

/** The same error is sent at most once in this long. */
const REPEAT_MS = 60_000
const sentAt = new Map<string, number>()

export function reportError(report: ErrorReport) {
  try {
    const key = `${report.stage ?? ''}|${report.uploadId ?? ''}|${report.message}`
    const now = Date.now()
    if (now - (sentAt.get(key) ?? -Infinity) < REPEAT_MS) return
    sentAt.set(key, now)
    const body = JSON.stringify({
      ...report,
      message: report.message.slice(0, 1000),
      stack: report.stack?.slice(0, 5000),
      page: location.pathname,
      appVersion: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : undefined,
    })
    void fetch('/api/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Heat-Client': 'web' },
      credentials: 'same-origin',
      keepalive: true,
      body,
    }).catch(() => undefined)
  } catch {
    /* give up quietly */
  }
}

export function describe(error: unknown): { message: string; stack?: string } {
  return error instanceof Error ? { message: `${error.name}: ${error.message}`, stack: error.stack } : { message: String(error) }
}

/** Report anything nothing else caught. Refusals from the service are expected, and the service logs them itself. */
export function reportUncaughtErrors() {
  window.addEventListener('error', (event) => reportError(describe(event.error ?? event.message)))
  window.addEventListener('unhandledrejection', (event) => {
    if (!(event.reason instanceof ApiError)) reportError(describe(event.reason))
  })
}
