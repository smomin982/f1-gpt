'use client'

import Masthead from './Masthead'
import { SectorPaths } from './SectorPaths'
import { circuit } from '../../lib/weekend'
import { useHydrated } from './useHydrated'
import Weekend from './Weekend'
import Simulator from './Simulator'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { calendar, countdown, driverName, fallback, nextRace, standingsRace, type Season } from '../../lib/season'

const route = (section: string) => '/season/' + section.toLowerCase()
const driverLink = (n: number) => route('Drivers') + '/' + n
const teamSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
const teamLink = (name: string) => route('Teams') + '/' + teamSlug(name)
const localTime = (value: string) => new Date(value).toLocaleString(undefined, {
  month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit', timeZoneName:'short',
})

function useSeason() {
  const [result, setResult] = useState<{data: Season, cached: boolean}>({data:fallback, cached:true})
  useEffect(() => {
    const controller = new AbortController()
    const refresh = () => fetch('/api/season', { signal:controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(setResult).catch(() => setResult(old => ({ ...old, cached:true })))
    refresh()
    const timer = setInterval(refresh, 1800000)
    return () => { controller.abort(); clearInterval(timer) }
  }, [])
  return result
}

function NextEvent({ data }: { data: Season }) {
  return useHydrated() ? <RaceClock data={data}/> : null
}

function useClock() {
  const [now,setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()),1000)
    return () => clearInterval(timer)
  }, [])
  return now
}

function RaceClock({data}:{data:Season}) {
  const now = useClock()
  const race = nextRace(data,now)
  if (!race) return <Link className="event" href={route('Races')}>View race calendar ↗</Link>
  const track = circuit(race.location)
  const clock = countdown(race.date_start,now).split(' ')
  const round = calendar(data).filter(r=>r.year===race.year).indexOf(race)+1
  return <Link className="event" href={route('Weekend')+'/'+race.session_key}>
    <div className="event-top"><span>Next race</span><span>Round {String(round).padStart(2,'0')} / {race.year}</span></div>
    <div className="event-main">
      <div><strong>{race.location}</strong><span>{track?.name || race.circuit_short_name}</span></div>
      {track && <svg className="mini-track" viewBox="0 0 640 380" aria-hidden="true">
        <SectorPaths path={track.path} sectors={track.sectors} width={16}/>
      </svg>}
    </div>
    <div className="clock">{clock.map((part,i)=><div key={i}>{part.slice(0,-1)}<small>{['Days','Hrs','Min','Sec'][i]}</small></div>)}</div>
    <div className="event-base"><time dateTime={race.date_start}>{localTime(race.date_start)}</time><ArrowUpRight size={19}/></div>
  </Link>
}

export function Highlights() {
  const {data,cached} = useSeason()
  const [teams,setTeams]=useState(false)
  return <aside className="highlights" aria-label="Season at a glance">
    <NextEvent data={data}/>
    <div className="rail-heading">
      <h2>Standings</h2>
      <span>{standingsRace(data)?.year}{cached?' · Saved':''}</span>
    </div>
    <div className="filters">
      <button aria-pressed={!teams} onClick={()=>setTeams(false)}>Drivers</button>
      <button aria-pressed={teams} onClick={()=>setTeams(true)}>Teams</button>
      <Link href={route(teams?'Teams':'Drivers')}>View all ↗</Link>
    </div>
    <Standings data={data} teams={teams} limit={5} compact/>
  </aside>
}

function Standings({data, teams=false, limit, compact}: {data:Season, teams?:boolean, limit?:number, compact?:boolean}) {
  const rows = teams ? data.teams : data.drivers
  return <section className="board">
    {!compact && <h2><Link href={route(teams ? 'Teams' : 'Drivers')}>{teams ? 'Constructors' : 'Drivers'} <ArrowUpRight size={17}/></Link></h2>}
    {!rows.length && <p>Standings will appear after the opening race.</p>}
    {rows.slice(0,limit).map(row => {
      const driver = 'driver_number' in row
      const team = driver ? data.grid.find(g => g.driver_number === row.driver_number)?.team_name : row.team_name
      const color = data.grid.find(g => g.team_name === team)?.team_colour
      const title = driver ? driverName(data,row.driver_number) : row.team_name
      const href = driver ? driverLink(row.driver_number) : teamLink(row.team_name)
      return <Link className="standing" href={href} key={href}>
        <i>{String(row.position_current).padStart(2,'0')}</i>
        <div style={{borderColor:color && '#' + color}}>{title}{driver && <small>{team}</small>}</div>
        <b>{row.points_current} <small>pts</small></b>
      </Link>
    })}
  </section>
}

function Profile({data,section,id}: {data:Season,section:string,id:string}) {
  const driver = section === 'drivers' ? data.drivers.find(d => String(d.driver_number) === id) : undefined
  const team = driver ? data.grid.find(g => g.driver_number === driver.driver_number)?.team_name : data.teams.find(t => teamSlug(t.team_name) === id || encodeURIComponent(t.team_name) === id || t.team_name === id)?.team_name
  const row = driver ?? (section === 'teams' && data.teams.find(t => t.team_name === team))
  if (!row) return <p>No profile in these standings.</p>
  const change = row.points_current - row.points_start
  return <section className="profile">
    <Link href={route(section)}>← All {section}</Link>
    <h2>{driver ? '#' + id + ' ' + driverName(data,driver.driver_number) : team}</h2>
    {driver && team && <Link href={teamLink(team)}>{team} ↗</Link>}
    <div className="metrics">
      <div>Position<strong>P{row.position_current}</strong></div>
      <div>Season points<strong>{row.points_current}</strong></div>
      <div>Last race points<strong>{change > 0 && '+'}{change}</strong></div>
    </div>
    {!driver && <><h3>Drivers</h3>
      {data.grid.filter(g => g.team_name === team && data.drivers.some(d => d.driver_number === g.driver_number))
        .map(g => <Link className="standing" href={driverLink(g.driver_number)} key={g.driver_number}>
          <i>#{g.driver_number}</i>{driverName(data,g.driver_number)} <ArrowUpRight size={16}/>
        </Link>)}</>}
  </section>
}

function Calendar({data}: {data:Season}) {
  const races = calendar(data)
  const upcoming = nextRace(data,useClock())
  const [year,setYear] = useState<number>()
  const selected = year ?? upcoming?.year ?? races.at(-1)?.year
  return <section className="board">
    <div className="filters">{Array.from(new Set(races.map(r => r.year))).map(y =>
      <button key={y} aria-pressed={y === selected} onClick={() => setYear(y)}>{y}</button>)}
      <small>Race starts in your local time</small></div>
    {races.filter(r => r.year === selected).map((r,i) =>
      <Link className="race" href={'/season/weekend/'+r.session_key} key={r.session_key} aria-current={r === upcoming}>
        <i>{String(i+1).padStart(2,'0')}</i>
        <div>{r.location}{r === upcoming && ' · Next race'}<small>{r.circuit_short_name}</small></div>
        <time dateTime={r.date_start}>{localTime(r.date_start)} ↗</time>
      </Link>)}
  </section>
}

export default function Dashboard({section,id}: {section:string,id?:string}) {
  const {data,cached} = useSeason()
  const ready = useHydrated()
  const race = standingsRace(data)
  return <><Masthead/><main className={'season '+section}>
    <div className="eyebrow">Formula 1 / {section==='simulator'?'Scenarios':section==='weekend'?'Session guide':section==='races'?'Schedule':'Championship'}</div>
    <h1>{section === 'overview' ? 'Standings' : section === 'races' ? 'Race calendar' : section === 'weekend' ? 'Race weekend' : section === 'simulator' ? 'Simulate a season' : section === 'drivers' ? 'Drivers' : 'Teams'}</h1>
    <p><a href="https://openf1.org/" target="_blank" rel="noreferrer">OpenF1 ↗</a>
      {cached && ' · Saved 11 Dec 2026'}{race && !['races','weekend'].includes(section) && ' · Results through ' + race.location + ' ' + race.year}</p>
    {section === 'weekend' ? ready && <Weekend data={data} id={id}/> :
      section === 'simulator' ? <Simulator data={data}/> :
      id ? <Profile data={data} section={section} id={id}/> : <>
      {section === 'races' && <NextEvent data={data}/>}
      {section === 'overview' && <div className="boards"><Standings data={data} limit={5}/><Standings data={data} teams limit={5}/></div>}
      {section === 'overview' && <div className="pit-links">
        <Link href="/season/weekend">Circuit & session times ↗</Link>
        <Link href="/season/simulator">Simulate the championship ↗</Link>
      </div>}
      {section === 'overview' && <NextEvent data={data}/>}
      {section === 'drivers' && <Standings data={data}/>}
      {section === 'teams' && <Standings data={data} teams/>}
      {section === 'races' && ready && <Calendar data={data}/>}
    </>}
  </main></>
}
