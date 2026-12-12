import snapshot from './season-snapshot.json'

export type Season = typeof snapshot
export type Race = Season['races'][number]
export const fallback = snapshot

export function calendar(data: Season) {
  return [...data.races, ...data.next].filter(r => !r.is_cancelled && Number.isFinite(Date.parse(r.date_start)))
    .sort((a,b) => Date.parse(a.date_start) - Date.parse(b.date_start))
}

export function nextRace(data: Season, now: number) {
  return calendar(data).find(r => Date.parse(r.date_start) > now)
}

export function countdown(start: string, now: number) {
  const total = Math.max(0, Math.ceil((Date.parse(start) - now) / 1000))
  return [Math.floor(total / 86400), Math.floor(total / 3600) % 24, Math.floor(total / 60) % 60, total % 60]
    .map((value, i) => String(value).padStart(2, '0') + ['d','h','m','s'][i]).join(' ')
}

export function driverName(data: Season, number: number) {
  const person = data.grid.find(d => d.driver_number === number)
  return person ? person.first_name + ' ' + person.last_name : 'Driver #' + number
}

export function standingsRace(data: Season) {
  return data.races.find(r => r.session_key === data.drivers[0]?.session_key)
}
