import { calendar, driverName, standingsRace, type Season } from './season'

const schedule = /\b(next|upcoming|calendar|schedule|race dates?|when is|what time|when does|where is the next|after that)\b/i
const rankings = /\b(constructors?|drivers? standings|points?|standings?|ranking|rank(?:ed|s)?|position|leads?|leading|leader|first place|championship leader|top \d+|gap|behind|ahead|compare|versus|vs|teammates?|team mates?|which team|what team|drive for|drives for|lineup|team drivers|how is|how are|how did .* finish|current|this season|what about|how about)\b/i

export function seasonIntent(q: string) {
  return schedule.test(q) || rankings.test(q)
}

function clean(text: string) {
  return ' ' + text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim() + ' '
}

function subjects(text: string, data: Season) {
  const words = clean(text)
  const mentions = (name: string) => !!name && words.includes(clean(name))
  const drivers = data.grid.filter(g => mentions(g.last_name) || mentions(g.first_name) ||
    new RegExp('#' + g.driver_number + '\\b').test(text))
  const teams = data.teams.filter(t => mentions(t.team_name) ||
    (t.team_name === 'Red Bull Racing' && mentions('red bull')) ||
    (t.team_name === 'Haas F1 Team' && mentions('haas')))
  return { drivers, teams }
}

export function answerSeason(questions: string[], result: {data:Season, cached:boolean}, now:number, timeZone = 'UTC') {
  const { data, cached } = result
  const q = questions.at(-1)!
  const previous = questions.slice(0,-1).reverse()
  const year = q.match(/\b(?:19|20)\d{2}\b/)?.[0]
  const through = standingsRace(data)
  const source = '[OpenF1](https://openf1.org/)' + (cached ? ' · Saved data from 11 Dec 2026' : '')
  const races = calendar(data)
  const askRace = schedule.test(q) && /\b(races?|grand prix|gp|calendar|schedule|rounds?|after that)\b/i.test(q)
  if (askRace) {
    if (/after that/i.test(q) && !schedule.test(previous[0] ?? '')) return null
    if (/\b(practice|qualifying|sprint|testing)\b/i.test(q)) return 'I have race start times only. [View the race calendar](/season/races)'
    const requested = races.filter(r => !year || String(r.year) === year)
    const location = requested.find(r => [r.location,r.circuit_short_name].some(n => n && clean(q).includes(clean(n))))
    if (!location && !/next|upcoming|calendar|schedule|race dates?|after that/i.test(q)) {
      return 'Which race location do you mean? [Race calendar](/season/races)'
    }
    const future = requested.filter(r => Date.parse(r.date_start) > now)
    const skip = /after that/i.test(q) && previous[0] && schedule.test(previous[0]) ? 1 : 0
    const count = Math.min(10, Number(q.match(/next (\d+)/i)?.[1]) || (/calendar|schedule|races|rounds/i.test(q) ? 3 : 1))
    const selected = location ? [location] : (year && !future.length && !/next|upcoming/i.test(q) ? requested : future).slice(skip,skip+count)
    const format = new Intl.DateTimeFormat('en-US',{ timeZone, month:'short', day:'numeric', year:'numeric', hour:'numeric',minute:'2-digit',timeZoneName:'short' })
    const lines = selected.map(r => '**' + r.location + '** · ' + format.format(new Date(r.date_start)) +
      (r.circuit_short_name !== r.location ? ' · ' + r.circuit_short_name : ''))
    return (lines.join('\n\n') || 'No matching race is listed in the available schedule.') + '\n\n[Race calendar](/season/races) · ' + source
  }

  if (!rankings.test(q) || /\b(lap|fastest|pole|qualifying|career|history|all.time|rules?|scoring system|wins?|won|podiums?)\b/i.test(q)) return null
  if (year && Number(year) !== through?.year) return null
  if (!through) return 'Standings are pending the first race. [Race calendar](/season/races)'
  const subject = subjects(q,data)
  const compare = /\b(compare|versus|vs|against|between)\b/i.test(q)
  const contextual = /\b(he|she|him|her|his|their|they|them|it|its|that team|the gap|those two|teammate)\b/i.test(q) ||
    /^(and |how many points|what position|which team|what team)/i.test(q)
  if (contextual && (!subject.drivers.length && !subject.teams.length || compare)) {
    for (const prior of previous) {
      if (schedule.test(prior)) break
      const found = subjects(prior,data)
      if (found.drivers.length || found.teams.length) {
        if (prior.match(/\b(?:19|20)\d{2}\b/) && !prior.includes(String(through.year)) && !year && !/now|current|this season/i.test(q)) {
          return 'Do you mean the ' + through.year + ' standings? Please include the season and name.'
        }
        for (const d of found.drivers) if (!subject.drivers.includes(d)) subject.drivers.push(d)
        for (const t of found.teams) if (!subject.teams.includes(t)) subject.teams.push(t)
        break
      }
      if (/leading|leader|leads/i.test(prior)) {
        if (/team|constructor/i.test(prior)) subject.teams.push(data.teams[0])
        else {
          const leader = data.grid.find(g => g.driver_number === data.drivers[0]?.driver_number)
          if (leader) subject.drivers.push(leader)
        }
        break
      }
    }
  }
  const drivers = subject.drivers
  const teams = subject.teams
  const person = drivers[0]
  const teamMode = !drivers.length && (!!teams.length || /constructors?|teams?|which team leads/i.test(q))
  const footer = '\n\n' + through.year + ' · Through ' + through.location + ' · ' + source +
    (teamMode ? ' · [Team standings](/season/teams)' : ' · [Driver standings](/season/drivers)')
  if (!drivers.length && !teams.length && !/standings?|top \d+|leads?|leading|leader|first place|rankings?|constructors?/i.test(q) && !contextual && !compare) return null
  if (!drivers.length && !teams.length && (contextual || compare || /how many points|what about|how about/i.test(q))) {
    return 'Which driver or team do you mean? You can also ask “Compare Hamilton and Verstappen”.'
  }
  if (compare && teams.length && drivers.length) return 'Please compare two drivers or two constructors.'
  if (drivers.length > 1 && /\b(he|his|him)\b/i.test(q) && !compare) return 'Which driver do you mean?'
  if (person && /team ?mates?|which team|what team|drive for/i.test(q)) {
    const others = data.grid.filter(d => d.team_name === person.team_name && d !== person)
    return '**' + driverName(data,person.driver_number) + '** · ' + person.team_name +
      (others.length ? '\n\nOther listed drivers for this team: ' + others.map(d => driverName(data,d.driver_number)).join(', ') + '.' : '') + footer
  }
  const rows = teamMode ? data.teams.filter(t => !teams.length || teams.includes(t)) :
    data.drivers.filter(d => !drivers.length || drivers.some(g => g.driver_number === d.driver_number))
  const named = teams.length || drivers.length
  if (!rows.length || (compare && rows.length < 2)) return 'Please name two listed drivers or two constructors for a comparison.'
  const limit = named ? rows.length : Math.min(25,Number(q.match(/top (\d+)/i)?.[1]) || (/lead|first place/i.test(q) ? 1 : 5))
  const lines = rows.slice(0,limit).map(row => {
    const isDriver = 'driver_number' in row
    const name = isDriver ? driverName(data,row.driver_number) : row.team_name
    const team = isDriver && data.grid.find(g => g.driver_number === row.driver_number)?.team_name
    const points = row.points_current - row.points_start
    return '**P' + row.position_current + ' · ' + name + '**' + (team ? ' · ' + team : '') +
      ' · ' + row.points_current + ' points' + (named ? ' (' + (points >= 0 ? '+' : '') + points + ' last race)' : '')
  })
  if (rows.length === 2 && named) lines.push('**Gap** · ' + (rows[0].points_current - rows[1].points_current) + ' points')
  if (named && rows.length === 1) {
    const leader = teamMode ? data.teams[0] : data.drivers[0]
    const gap = leader.points_current - rows[0].points_current
    if (gap > 0) lines.push(gap + ' points behind the championship leader.')
    if (teamMode) lines.push('Listed drivers: ' + data.grid.filter(g => g.team_name === teams[0]?.team_name)
      .map(g => driverName(data,g.driver_number)).join(', '))
  }
  return lines.join('\n\n') + footer
}
