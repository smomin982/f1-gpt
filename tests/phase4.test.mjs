import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import 'ts-node/register'
const load = createRequire(import.meta.url)
const { fallback, calendar } = load('../lib/season')
const { place, simulate, scoring } = load('../lib/simulation')
const { circuit, sessionState, weekendSessions } = load('../lib/weekend')
const sessions = load('../lib/weekend-snapshot.json')
const order = fallback.drivers.slice(0,10).map(row => row.driver_number)
const race = {kind:'Race',order}
const sprint = {kind:'Sprint',order:order.slice(0,8)}

test('every map has three contiguous sectors covering the lap', () => {
  for (const location of Object.keys(load('../lib/circuits.json'))) {
    const { sectors } = circuit(location)
    assert.equal(new Set(sectors.map(s => s.color)).size, 3)
    assert.equal(sectors.length, 3)
    assert.equal(sectors[2].end, 100)
    sectors.forEach(({ start, end }, i) => {
      assert.equal(start, i ? sectors[i-1].end : 0)
      assert.ok(end > start)
    })
  }
  assert.equal(circuit('Bahrain').sectors[2].start, 73.7)
  assert.equal(circuit('Istanbul').estimated, false)
})

test('swapping positions never creates a duplicate finisher', () => {
  const copy = place(order,0,order[2])
  assert.equal(copy[2],order[0])
  assert.equal(copy[0],order[2])
  assert.equal(new Set(copy).size,10)
  assert.throws(() => simulate(fallback,'extra',[{...race,order:[12,12]}]),/Duplicate/)
})

test('race and sprint points agree across championships without mutating official data', () => {
  const original = JSON.stringify(fallback)
  const rows = simulate(fallback,'zero',[race,sprint])
  for(const list of [rows.drivers,rows.teams]) assert.equal(list.reduce((sum,r) => sum+r.total,0),137)
  assert.equal(rows.drivers[0].total,33)
  assert.equal(rows.drivers[10].position,11)
  assert.equal(rows.drivers[11].position,11)
  assert.equal(scoring.Race.length,10)
  assert.equal(JSON.stringify(fallback),original)
})

test('replay replaces the finale and extra rounds add to final points', () => {
  const leader = fallback.drivers[0]
  assert.equal(simulate(fallback,'replay',[race]).drivers[0].total,leader.points_start+25)
  assert.equal(simulate(fallback,'extra',[race]).drivers[0].total,leader.points_current+25)
})

test('all saved races have an outline and a matching schedule', () => {
  for (const r of calendar(fallback)) {
    const map = circuit(r.location)
    assert.ok(map.length > 0)
    assert.match(map.path,/^M[0-9,L]+$/)
    const weekend = sessions[r.session_key]
    assert.ok(weekend.some(s => s.session_name==='Race' && s.date_start===r.date_start))
  }
})

test('weekend excludes cancelled or unrelated sessions and handles exact boundaries', () => {
  const race = {session_name:'Race',session_key:1,meeting_key:2,date_start:'2027-01-02',date_end:'2027-01-03'}
  const rows = weekendSessions([race,{...race,meeting_key:3},{...race,is_cancelled:true}],1)
  assert.equal(rows.length,1)
  assert.equal(sessionState(race, Date.parse(race.date_start)), 'Scheduled now')
  assert.equal(sessionState(race, Date.parse(race.date_end)), 'Past')
})
