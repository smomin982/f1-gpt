import { calendar, fallback, type Season } from './season'

async function feed<T>(path: string): Promise<T[]> {
  const options = {
    next: { revalidate: 1800 }, signal: AbortSignal.timeout(6500),
  }
  const response = await fetch('https://api.openf1.org/v1/' + path, options)
  if (!response.ok) throw new Error('OpenF1 ' + path + ' ' + response.status)
  const rows = await response.json()
  if (!Array.isArray(rows)) throw new Error('Invalid feed')
  return rows
}

export async function loadSeason() {
  const year = new Date().getUTCFullYear()
  const schedule = (y: number) => feed<Season['races'][number]>(`sessions?year=${y}&session_name=Race`)
  try {
    const [current, next] = await Promise.all([schedule(year), schedule(year+1).catch(() => [])])
    const valid = (rows: Season['races'], y: number) => rows.filter(r =>
      r.year === y && r.location && Number.isInteger(r.session_key) && Date.parse(r.date_end) > Date.parse(r.date_start))
    const races = valid(current, year)
    if (!races.length) throw new Error('No current season')
    const following = valid(next, year+1)
    const savedNext = !following.length && fallback.next[0].year === year+1
    const data = { ...fallback, races, next: savedNext ? fallback.next : following }
    const last = calendar(data).filter(r => Date.parse(r.date_end) <= Date.now()).at(-1)
    if (!last) {
      return { data: { ...data, drivers: [], teams: [], grid: [] }, cached: savedNext }
    }
    // During practice and qualifying, "latest" can refer to a non-race session.
    const query = '?session_key=' + (last.session_key === fallback.drivers[0].session_key ? 'latest' : last.session_key)
    const [drivers, teams, grid] = await Promise.all([
      feed<Season['drivers'][number]>('championship_drivers' + query),
      feed<Season['teams'][number]>('championship_teams' + query),
      feed<Season['grid'][number]>('drivers' + query),
    ])
    for (const rows of [drivers,teams]) {
      if (!rows.length || rows.some(row => row.session_key !== last.session_key ||
          !Number.isFinite(row.points_current) || !Number.isInteger(row.position_current))) {
        throw new Error('Standings pending')
      }
      rows.sort((a,b) => a.position_current - b.position_current)
    }
    if (!grid.length || grid.some(g => !('session_key' in g) || g.session_key !== last.session_key) || teams.some(t => !t.team_name)) throw new Error('Missing grid')
    const extras = year === fallback.races[0].year ? fallback.grid.filter(g =>
      !grid.some(d => d.driver_number === g.driver_number) && drivers.some(d => d.driver_number === g.driver_number)) : []
    return { data: { ...data, drivers, teams, grid: [...grid, ...extras] }, cached: savedNext }
  } catch (error) {
    console.warn('Using saved F1 season', error instanceof Error ? error.message : 'Feed unavailable')
    return { data: fallback, cached: true }
  }
}
