// What used the electricity over a past period, for the league table: GET /api/energy/used.

import { request } from './api'

export type UsedRange = '24h' | '3d' | '7d' | '30d' | '1y'

/** The league table's choices: "now" is the live table. */
export type LeagueRange = 'now' | UsedRange

export const LEAGUE_RANGES: { value: LeagueRange; label: string; title: string }[] = [
  { value: 'now', label: 'Now', title: 'Using power now' },
  { value: '24h', label: '24 h', title: 'Used in the past 24 hours' },
  { value: '3d', label: '3 days', title: 'Used in the past 3 days' },
  { value: '7d', label: 'Week', title: 'Used in the past week' },
  { value: '30d', label: 'Month', title: 'Used in the past month' },
  { value: '1y', label: 'Year', title: 'Used in the past year' },
]

export interface UsedRow {
  key: string
  name: string
  kwh: number
  /** Minor units at today's price */
  cost: number
  /** Of the house's use (0..1); absent with no house meter */
  share?: number | null
  /** The room or area an item is in now */
  where?: string | null
  /** The "Everything else" row */
  rest?: boolean
}

export interface EnergyUsed {
  range: UsedRange
  from: string
  to: string
  /** When the records start, if part way through the period */
  recordsFrom?: string | null
  missingMinutes?: number
  currency: string
  houseKwh?: number | null
  cost?: number | null
  items: UsedRow[]
  rooms: UsedRow[]
}

export type LoadUsed = (range: UsedRange) => Promise<EnergyUsed>

export const loadUsed: LoadUsed = (range) => request<EnergyUsed>('GET', `/api/energy/used?range=${range}`)
