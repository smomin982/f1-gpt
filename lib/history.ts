import archive from './history-data.json'

// Formula 1 season standings and Grand Prix winner lists, checked 11 Dec 2026.
// "ahead" counts only races with numeric finishing positions on both driver pages.
const seasons: Record<string, typeof archive['2021']> = archive
const names = [...new Set(Object.values(seasons).flatMap(s => s.drivers.map(d => d.name)))]
const yearsIn = (s:string):string[] => s.match(/\b(?:19|20)\d{2}\b/g) ?? []
const normalize = (s:string) => ' '+s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' '
function driversIn(text:string) {
  const words = normalize(text)
  const hits = names.map(name => {
    const last = name.split(' ').at(-1)!
    return {name,index:words.indexOf(normalize(last))}
  }).filter(d => d.index >= 0)
  return hits.sort((a,b) => a.index-b.index).map(d => d.name)
}

const stats = /\b(wins?|won|victories|head.to.head|h2h|compare|vs|versus|points?|standings|champion(ship)?s?|titles?|position|rank|finished|how many races)\b/i
const results = 'https://www.formula1.com/en/results'
const missing = 'I can verify Grand Prix wins, championship points and positions for 2021–2026. Please specify a driver and a season in that range.'

export function historyAnswer(questions:string[]):string|null {
  const q = questions.at(-1)!
  const previous = questions.slice(0,-1).reverse()
  const followUp = /\b(what about|how about|are you sure|and in|did he|he|his|really|double.check)\b/i.test(q)
  let years = yearsIn(q)
  let drivers = driversIn(q)
  if (!stats.test(q) && !(followUp && previous[0] && stats.test(previous[0]))) return null
  if (/\b(constructors?|teams?|fastest lap|pole|qualifying|sprints?|podiums?|first win|career)\b/i.test(q)) return null
  if (!years.length && (followUp || /\b(won|wins?|victories)\b/i.test(q)) && previous[0] && stats.test(previous[0])) {
    years = yearsIn(previous[0])
  }
  if (!years.length) return null
  if (!drivers.length && followUp && previous[0]) {
    drivers = driversIn(previous[0])
    if (drivers.length > 1 && /\b(he|his)\b/i.test(q)) return 'Which driver do you mean?'
  }
  if (!drivers.length) return null
  if (years.some(y => !seasons[y])) return missing
  if (years.length === 2 && /(?:\d{4}\s*(?:to|through|[-–—])\s*\d{4}|between \d{4} and \d{4})/i.test(q)) {
    const lo = Math.min(...years.map(Number)), hi = Math.max(...years.map(Number))
    years = Array.from({length:hi-lo+1},(_,i) => String(lo+i))
  }
  years = [...new Set(years)]
  const pair = drivers.length===2 && drivers.every(n => Object.hasOwn(archive['2021'].ahead,n))
  const totals = drivers.map(() => ({wins:0,points:0,ahead:0,titles:0}))
  const lines:string[] = []
  const links:string[] = []
  let complete = true
  for (const year of years) {
    const season = seasons[year]
    const ahead:Record<string,number> = season.ahead
    const rows = drivers.map((name,i) => {
      const row = season.drivers.find(d => d.name===name)
      if (!row) {
        complete = false
        return name+' · No standings entry'
      }
      const total = totals[i]
      total.points += row.points
      total.wins += row.wins
      total.titles += Number(row.rank===1)
      total.ahead += ahead[name] ?? 0
      return name+' · '+row.wins+' GP '+(row.wins===1?'win':'wins')+' · '+row.points+' points · P'+row.rank
    })
    const url = results+'/'+year
    if (years.length===1 && drivers.length===1 && complete && /\b(win|wins|won|victories|races)\b/i.test(q)) {
      const actual = totals[0].wins
      const claim = q.match(/\b(\d{1,2})\s+(?:grand prix|races?|wins?|victories)\b/i)
      const verdict = claim ? Number(claim[1])===actual ? 'Yes. ' : 'No. ' : ''
      lines.push(verdict+'**'+drivers[0]+' won '+actual+' of '+season.races+' Grands Prix in '+year+'.**')
    }
    lines.push('**'+year+'**  \n'+rows.join('  \n')+(pair?'  \nFinished ahead · '+drivers.map(n=>ahead[n]).join('–'):''))
    links.push('['+year+' races]('+url+'/races) · [Points]('+url+'/drivers)'+(pair?
      ' · [VER]('+url+'/drivers/MAXVER01/max-verstappen) · [HAM]('+url+'/drivers/LEWHAM01/lewis-hamilton)':''))
  }
  if (complete && drivers.length === 1 && years.length > 1) {
    const t = totals[0]
    lines.unshift('**'+drivers[0]+'** · '+t.wins+' GP wins · '+t.points+' points · '+t.titles+' titles')
  }
  if (complete && drivers.length>1) {
    const summary = ['**'+drivers.join(' vs ')+'**', 'Grand Prix wins · '+totals.map(t=>t.wins).join('–'),
      'Points · '+totals.map(t=>t.points).join(' vs '), 'Titles · '+totals.map(t=>t.titles).join('–')]
    if (pair) summary.push('Finished ahead · '+totals.map(t=>t.ahead).join('–'))
    lines.unshift(summary.join('  \n'))
  }
  if (pair) lines.push('Finished ahead counts only Grands Prix where both drivers had a numeric finishing position. Sprint wins are excluded.')
  else if (/head.to.head|h2h/i.test(q)) lines.push('Race-by-race finishes are unavailable for this pairing.')
  return lines.join('\n\n')+'\n\n**Formula 1 results**\n\n'+links.join('  \n')
}
