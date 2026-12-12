'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { SectorPaths } from './SectorPaths'
import { useRouter } from 'next/navigation'
import { calendar, countdown, nextRace, type Race, type Season } from '../../lib/season'
import { circuit, sessionState, type Session } from '../../lib/weekend'

function CircuitMap({location}:{location:string}) {
  const track = circuit(location)
  const line = useRef<SVGPathElement>(null)
  const [percent,setPercent] = useState(0)
  const [zoom,setZoom] = useState(false)
  const [point,setPoint] = useState({x:320,y:190})
  useEffect(() => {
    const path = line.current
    if (path) setPoint(path.getPointAtLength(path.getTotalLength()*percent/100))
  },[percent,track?.path])
  if (!track) return <p>Track outline unavailable for this venue.</p>
  const left = Math.max(0,Math.min(320,point.x-160))
  const top = Math.max(0,Math.min(190,point.y-95))
  return <section className="board track">
    <small>Circuit explorer</small>
    <h2>{track.name}</h2>
    <svg viewBox={zoom ? [left,top,320,190].join(' ') : '0 0 640 380'} role="img" aria-label={track.name + ' outline'}>
      <path ref={line} d={track.path} stroke="#394147" strokeWidth="15" fill="none" strokeLinejoin="round"/>
      <SectorPaths path={track.path} sectors={track.sectors}/>
      <circle cx={point.x} cy={point.y} r={zoom ? 6 : 10} fill="#ed3426" stroke="white" strokeWidth="3"/>
    </svg>
    <div className="sector-key">
      {track.sectors.map(({ start, end, color }, i) =>
        <span key={start} style={{ color }} aria-current={percent >= start && (percent < end || end === 100)}>
          S{i+1} <small>{Math.min(end, Math.max(start, percent))}%</small>
        </span>)}
    </div>
    <small>{track.estimated ? 'Lap progress · Approximate splits' : 'Illustrative sectors, timing splits unavailable'}</small>
    <div className="pit-row"><label htmlFor="lap">Lap distance · {percent}%</label>
      <button aria-pressed={zoom} onClick={() => setZoom(!zoom)}>{zoom ? 'Full track' : 'Zoom 2×'}</button></div>
    <input id="lap" type="range" min="0" max="100" step="0.1" value={percent} onChange={e => setPercent(+e.target.value)}/>
    <div className="pit-row"><small>≈ {(track.length*percent/100000).toFixed(2)} / {(track.length/1000).toFixed(3)} km</small>
      <a href="/circuits-license.txt" target="_blank" rel="noreferrer">Map © T. Bacinger</a></div>
  </section>
}

function Schedule({race,now}:{race:Race,now:number}) {
  const [feed,setFeed] = useState<{sessions:Session[],cached:boolean}>()
  useEffect(() => {
    const controller = new AbortController()
    const refresh = () => fetch('/api/weekend?year='+race.year+'&race='+race.session_key,{signal:controller.signal})
      .then(r => r.ok ? r.json() : Promise.reject()).then(setFeed)
      .catch(() => { if (!controller.signal.aborted) setFeed({sessions:[],cached:true}) })
    refresh()
    const interval = setInterval(refresh,1800000)
    return () => { controller.abort(); clearInterval(interval) }
  },[race.year,race.session_key])
  const sessions = feed?.sessions.length ? feed.sessions : [{...race,session_name:'Race'}]
  const next = sessions.find(s => Date.parse(s.date_start)>now)
  const time = new Intl.DateTimeFormat(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
  return <section className="board schedule">
    <small>{feed ? feed.cached ? feed.sessions.length ? 'Saved schedule · 11 Dec 2026' : 'Race start only' : 'OpenF1 · Local time' : 'Loading sessions…'}</small>
    <h2>{next ? 'Up next · ' + next.session_name : sessions.some(s => sessionState(s,now)==='Scheduled now') ? 'On the schedule now' : 'Weekend complete'}</h2>
    {next && <strong>{countdown(next.date_start,now)}</strong>}
    {sessions.map(s => <div className="pit-row session" key={s.date_start} aria-current={s === next}>
      <div>{s.session_name}<time dateTime={s.date_start}>{time.format(new Date(s.date_start))}</time></div>
      <small>{sessionState(s,now)}</small>
    </div>)}
  </section>
}

export default function Weekend({data,id}:{data:Season,id?:string}) {
  const router = useRouter()
  const [now,setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()),1000)
    return () => clearInterval(timer)
  },[])
  const races = calendar(data)
  const race = id ? races.find(r => String(r.session_key) === id) :
    races.find(r => Date.parse(r.date_start)<=now && Date.parse(r.date_end)>now) ?? nextRace(data,now) ?? races.at(-1)
  if (!race) return <Link href="/season/weekend">Return to the current schedule</Link>
  return <>
    <label className="pit-select">Race weekend
      <select value={race.session_key} onChange={e => router.push('/season/weekend/'+e.target.value)}>
        {races.map(r => <option key={r.session_key} value={r.session_key}>{r.year} · {r.location}</option>)}
      </select>
    </label>
    <div className="boards" key={race.session_key}>
      <CircuitMap location={race.location}/><Schedule race={race} now={now}/>
    </div>
  </>
}
