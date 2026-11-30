// The Live view inside the Android app (assets/live/live-embed.html). The app streams /ws/power itself and hands each
// message over with window.liveFeed.push(json); window.liveFeed.connected(false) when its connection drops. For a past
// period the page asks window.HeatingApp.past(range), and the app answers with window.livePast(range, use or null).
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import '@/index.css'
import type { EnergyUsed, LoadUsed, UsedRange } from '@/lib/energyUsed'
import type { LivePower } from '@/lib/livePower'
import { LiveView, type PowerSource } from '@/pages/Live'

declare global {
  interface Window {
    liveFeed?: { push(p: LivePower | string): void; connected(c: boolean): void }
    HeatingApp?: { past(range: string): void }
    livePast?: (range: UsedRange, used: EnergyUsed | null) => void
  }
}

const fromApp: PowerSource = (onPower, onConnected) => {
  window.liveFeed = {
    push: (p) => onPower(typeof p === 'string' ? (JSON.parse(p) as LivePower) : p),
    connected: onConnected,
  }
  return () => { window.liveFeed = undefined }
}

type Asked = { resolve: (u: EnergyUsed) => void; reject: (e: Error) => void }
const asked = new Map<UsedRange, Asked[]>()
window.livePast = (range, used) => {
  for (const a of asked.get(range) ?? []) {
    if (used) a.resolve(used)
    else a.reject(new Error('not loaded'))
  }
  asked.delete(range)
}
const pastFromApp: LoadUsed = (range) =>
  new Promise((resolve, reject) => {
    asked.set(range, [...(asked.get(range) ?? []), { resolve, reject }])
    window.HeatingApp!.past(range)
  })

// The app's colours follow the phone's light or dark setting, as in the web app.
const dark = window.matchMedia('(prefers-color-scheme: dark)')
const applyTheme = () => document.documentElement.classList.toggle('dark', dark.matches)
applyTheme()
dark.addEventListener('change', applyTheme)

createRoot(document.getElementById('root')!).render(<LiveView source={fromApp} loadPast={window.HeatingApp ? pastFromApp : undefined} />)
