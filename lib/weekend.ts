import tracks from './circuits.json'

export type Session = { session_name: string, date_start: string, date_end: string }
export type FeedSession = Session & { meeting_key:number, session_key:number, is_cancelled:boolean }

export function weekendSessions(rows: FeedSession[], raceId:number): Session[] {
  const race = rows.find(s => s.session_key === raceId && s.session_name === 'Race')
  if (!race?.meeting_key || race.is_cancelled) return []
  return rows.filter(s => s.meeting_key === race.meeting_key && !s.is_cancelled &&
    typeof s.session_name === 'string' && Date.parse(s.date_end) > Date.parse(s.date_start))
    .sort((a,b) => Date.parse(a.date_start) - Date.parse(b.date_start))
    .map(({session_name,date_start,date_end}) => ({session_name,date_start,date_end}))
}

// Median cumulative distance (%) from integrating OpenF1 car_data speed
// through sector times on five fast qualifying laps. 2025 except Baku
// (2024) and Madrid (2026). The simplified SVGs approximate lap distance.
const splits: Partial<Record<keyof typeof tracks, [number, number]>> = {
  Melbourne: [33.2,60], Shanghai: [26.2,54.8], Suzuka: [37.7,81.3],
  'Miami Gardens': [33.6,68.4], Montréal: [24.8,57.1], 'Monte Carlo': [31.6,74.1],
  Barcelona: [34.8,72.7], Spielberg: [28.2,67.4], Silverstone: [31.1,72.8],
  'Spa-Francorchamps': [32.3,72.4], Budapest: [39.8,74.9], Zandvoort: [35,69.2],
  Monza: [32.9,64.4], Madrid: [34,71.8], Baku: [33.7,67.3],
  'Marina Bay': [33.3,70.1], Austin: [30.1,71.2], 'Mexico City': [44.8,79.3],
  'São Paulo': [28.9,73.8], 'Las Vegas': [27.1,54.6], Lusail: [38.6,68],
  'Yas Marina': [22.9,67.5], Bahrain: [33,73.7], Jeddah: [34,67.3],
}

export function circuit(location:string) {
  if (!Object.hasOwn(tracks,location)) return undefined
  const key = location as keyof typeof tracks
  const track = tracks[key]
  const [s2,s3] = splits[key] ?? [33.3,66.7]
  // Singapore's stored polyline runs opposite to the racing direction.
  const path = key === 'Marina Bay' ? 'M' + track.path.slice(1).split('L').reverse().join('L') : track.path
  return { ...track, path, estimated: !!splits[key], sectors: [
    { start: 0, end: s2, color: '#ff6953' },
    { start: s2, end: s3, color: '#61caff' },
    { start: s3, end: 100, color: '#ffda57' },
  ] }
}

export function sessionState(s:Session, now:number) {
  if (now >= Date.parse(s.date_end)) return 'Past'
  return now >= Date.parse(s.date_start) ? 'Scheduled now' : 'Upcoming'
}
