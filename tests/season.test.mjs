import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import 'ts-node/register'

const { calendar, nextRace, fallback, countdown, driverName, standingsRace } = createRequire(import.meta.url)('../lib/season.ts')

test('countdown skips cancellations and rolls forward at race start', () => {
  const data = {races: [
    {date_start:'2026-04-01T00:00Z',is_cancelled:true},
    {date_start:'2026-04-03T00:00Z'},
  ], next:[{date_start:'2027-03-01T00:00Z'}]}
  assert.equal(calendar(data).length,2)
  assert.equal(nextRace(data, Date.parse('2026-03-01')).date_start, data.races[1].date_start)
  assert.equal(nextRace(data, Date.parse('2026-04-03')).date_start, data.next[0].date_start)
  assert.equal(nextRace(data, Date.parse('2027-03-02')), undefined)
  assert.equal(countdown('2026-04-03T01:02:03Z', Date.parse('2026-04-01')), '02d 01h 02m 03s')
})

test('saved season links every ranked driver to a team and a race', () => {
  const last = standingsRace(fallback)
  assert.ok(last)
  for (const row of fallback.drivers) {
    assert.equal(row.session_key,last.session_key)
    assert.doesNotMatch(driverName(fallback,row.driver_number), /^Driver #/)
    const driver = fallback.grid.find(d => d.driver_number === row.driver_number)
    assert.ok(fallback.teams.some(t => t.team_name === driver.team_name))
  }
  assert.equal(nextRace(fallback, Date.parse('2026-12-11')).year,2027)
})
