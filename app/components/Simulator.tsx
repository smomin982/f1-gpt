'use client'

import { useState } from 'react'
import { driverName, standingsRace, type Season } from '../../lib/season'
import { place, scoring, simulate, type Baseline, type Round } from '../../lib/simulation'

function Scenario({data}:{data:Season}) {
  const field = data.drivers.filter(d => data.grid.some(g => g.driver_number === d.driver_number && g.team_name))
  const makeRound = (kind:Round['kind']):Round => ({
    kind, order:field.slice(0,scoring[kind].length).map(d => d.driver_number),
  })
  const [base,setBase] = useState<Baseline>('replay')
  const [rounds,setRounds] = useState<Round[]>(() => [makeRound('Race')])
  const [index,setIndex] = useState(0)
  const [teams,setTeams] = useState(false)
  const round = rounds[index]
  const result = simulate(data,base,rounds)
  const rows = teams ? result.teams : result.drivers
  const add = (kind: Round['kind']) => {
    setIndex(rounds.length)
    setRounds([...rounds,makeRound(kind)])
  }
  return <>
    <div className="pit-row scenario">
      <label className="pit-select">Starting points
        <select value={base} onChange={e => setBase(e.target.value as Baseline)}>
          <option value="replay">Before {standingsRace(data)?.location} · replay</option>
          <option value="extra">Current standings · extra rounds</option>
          <option value="zero">Zero points · fresh season</option>
        </select>
      </label>
      <button onClick={() => { setRounds([makeRound('Race')]); setIndex(0); setBase('replay'); setTeams(false) }}>Reset scenario</button>
    </div>
    <p>Hypothetical results only. Each round starts in championship order. Selecting a driver already listed swaps positions.</p>
    <div className="boards simulator">
      <section className="board">
        <div className="pit-row"><h2>Finishing order</h2>
          {rounds.length>1 && <button onClick={() => {
            setRounds(rounds.filter((_,i) => i !== index))
            setIndex(Math.max(0,index-1))
          }}>Remove round</button>}
        </div>
        <div className="filters">
          {rounds.map((r,i) => <button key={i} aria-pressed={i===index} onClick={() => setIndex(i)}>{i+1} · {r.kind}</button>)}
        </div>
        {round.order.map((number,i) => <label className="pit-row finish" key={i}>
          P{i+1}
          <select aria-label={'Finisher P'+(i+1)} value={number} onChange={e => {
            const order = place(round.order,i,+e.target.value)
            setRounds(rounds.map((r,j) => j===index ? {...r,order} : r))
          }}>
            {field.map(d => <option key={d.driver_number} value={d.driver_number}>{driverName(data,d.driver_number)}</option>)}
          </select>
          <b>+{scoring[round.kind][i]}</b>
        </label>)}
        <div className="pit-row add-round">
          <button disabled={rounds.length>=30} onClick={() => add('Race')}>+ Race</button>
          <button disabled={rounds.length>=30} onClick={() => add('Sprint')}>+ Sprint</button>
        </div>
        <p>Full points only. No penalties or countback. Ties share a position. Team points use each driver’s listed team.</p>
      </section>
      <section className="board">
        <small>Projection · {rounds.length} {rounds.length===1?'round':'rounds'}</small>
        <h2>{rows[0].total===rows[1]?.total ? 'Tied for the lead' : rows[0].name + ' leads'}</h2>
        <div className="filters">
          <button aria-pressed={!teams} onClick={() => setTeams(false)}>Drivers</button>
          <button aria-pressed={teams} onClick={() => setTeams(true)}>Constructors</button>
        </div>
        <div className="projection">
          {rows.map(r => <div key={r.name} className="standing">
            <i>P{r.position}</i><span>{r.name}</span>
            <b><small>+{r.gain}</small> {r.total} pts</b>
          </div>)}
        </div>
      </section>
    </div>
  </>
}

export default function Simulator({data}:{data:Season}) {
  const eligible = data.drivers.filter(d => data.grid.some(g => g.driver_number === d.driver_number && g.team_name))
  if (eligible.length<10 || data.teams.length<2) return <p>Waiting for the first full standings.</p>
  const key = eligible.map(g => g.driver_number).sort().join(',')
  return <Scenario key={key} data={data}/>
}
