import { useEffect, useState } from 'react'
import { formatCost, formatKwh } from '@/lib/energy'
import type { EnergyUsed, LoadUsed, UsedRange, UsedRow } from '@/lib/energyUsed'
import type { LeagueView } from '@/lib/league'
import { cn } from '@/lib/utils'

/** Use is recorded every five minutes; there is no point asking more often. */
const REFRESH_MS = 5 * 60_000
/** Shorter gaps than this are not worth a warning. */
const MISSING_TOLERANCE_MIN = 15

/** Two decimals for small figures, so a fridge's day is not rounded to "0.0 kWh". */
const usedKwh = (kwh: number) => (kwh < 10 ? `${kwh.toFixed(2)} kWh` : formatKwh(kwh))

const day = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })

/** The use over [range], fetched when chosen and again every five minutes. */
function useUsed(range: UsedRange, load: LoadUsed) {
  const [state, setState] = useState<{ range: UsedRange; used?: EnergyUsed; failed?: boolean } | null>(null)
  useEffect(() => {
    let cancelled = false
    const fetchUsed = () =>
      load(range).then(
        (used) => !cancelled && setState({ range, used }),
        // A failed refresh keeps the figures already shown.
        () => !cancelled && setState((s) => (s?.range === range && s.used ? s : { range, failed: true })),
      )
    fetchUsed()
    const timer = window.setInterval(fetchUsed, REFRESH_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [range, load])
  return state?.range === range ? state : null
}

/** The league table over a past period: each row's kWh, cost and share of the house, biggest first. */
export function UsedRows({ range, view, load, wide }: { range: UsedRange; view: LeagueView; load: LoadUsed; wide: boolean }) {
  const state = useUsed(range, load)
  const used = state?.used
  if (!used) {
    return <p className="py-2 text-sm text-muted-foreground">{state?.failed ? "Couldn't load the use" : 'Loading…'}</p>
  }
  const rows = view === 'rooms' ? used.rooms : used.items
  return (
    <>
      {used.houseKwh != null && (
        <p data-testid="used-total" className="text-sm text-muted-foreground">
          The house used {usedKwh(used.houseKwh)}, {formatCost(used.cost, used.currency)}
        </p>
      )}
      {used.recordsFrom && <p className="text-sm text-muted-foreground">Records start {day(used.recordsFrom)}</p>}
      {(used.missingMinutes ?? 0) > MISSING_TOLERANCE_MIN && (
        <p className="text-sm text-muted-foreground">Some readings are missing, so figures may be low</p>
      )}
      {rows.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">Nothing recorded in this period</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {rows.map((r, i) => (
            <UsedRowView key={r.key} row={r} place={wide ? i + 1 : null} currency={used.currency} />
          ))}
        </ul>
      )}
    </>
  )
}

function UsedRowView({ row: r, place, currency }: { row: UsedRow; place: number | null; currency: string }) {
  const pct = r.share == null ? null : r.share * 100
  return (
    <li data-testid="used-row" className="relative overflow-hidden rounded-md px-3 py-2">
      <div
        data-testid="used-bar"
        aria-hidden
        className={cn('absolute inset-y-0 left-0', r.rest ? 'bg-foreground/10' : 'bg-primary/35')}
        style={{ width: `${pct ?? 0}%` }}
      />
      <div className="relative flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-3">
          {place != null && <span className="w-6 shrink-0 text-sm tabular-nums text-muted-foreground">{place}</span>}
          <span className="flex min-w-0 flex-col">
            <span data-testid="used-name" className={cn('truncate font-medium', r.rest && 'text-muted-foreground')}>
              {r.name}
            </span>
            {r.where && <span className="truncate text-xs text-muted-foreground">{r.where}</span>}
          </span>
        </span>
        <span className="flex shrink-0 items-baseline gap-3 tabular-nums">
          <span data-testid="used-kwh">{usedKwh(r.kwh)}</span>
          <span data-testid="used-cost" className="w-16 text-right">
            {formatCost(r.cost, currency)}
          </span>
          <span data-testid="used-share" className="w-10 text-right text-sm text-muted-foreground">
            {pct == null ? '' : `${Math.round(pct)}%`}
          </span>
        </span>
      </div>
    </li>
  )
}
