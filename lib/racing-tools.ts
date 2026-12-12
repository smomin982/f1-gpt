import archive from './history-data.json'
import { loadSeason } from './load-season'
import { calendar, driverName, standingsRace } from './season'

type Cell = string | number
export type Evidence = {
  title:string
  headers:string[]
  rows:Cell[][]
  notes:string[]
  sources:Record<string,string>
}
const f1 = 'https://www.formula1.com'
const open = 'https://api.openf1.org/v1/'
const current = () => new Date().getUTCFullYear()
const clean = (s:string) => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'')
const yearOf = (n:unknown) => {
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1950 || n > current()) throw Error('Invalid season')
  return n
}
async function get(url:string) {
  const options = {redirect:'error' as const, next:{revalidate:1800}, signal:AbortSignal.timeout(5500)}
  const response = await fetch(url,options)
  if (!response.ok) throw Error('Results unavailable')
  return response
}

export function parseTable(html:string) {
  return Array.from(html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi),match => {
    const cells = Array.from(match[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi), c =>
      c[1].replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').trim().replace(/\s+/g,' '))
    const href = match[1].match(/href="(\/en\/results\/\d{4}\/(?:drivers|races)\/[a-z0-9/-]+)"/i)?.[1]
    return {cells,href}
  }).filter(r => r.cells.length)
}

type RecordRow = {name:string, rank:number, points:number, wins:number, podiums?:number, finishes?:Map<string,number>, url?:string}
function matches(name:string,query:string) {
  return clean(name)===clean(query) || clean(name.split(' ').at(-1)!)===clean(query)
}
async function seasonDrivers(year:number, names:string[]) {
  const path = '/en/results/'+year+'/drivers'
  const saved = archive[String(year) as keyof typeof archive]
  try {
    const table = parseTable(await (await get(f1+path)).text())
    const records = await Promise.all(names.map(async query => {
      const found = table.filter(r => matches(r.cells[1]?.replace(/ [A-Z]{3}$/,'') || '',query))
      if (found.length!==1) throw Error('Unknown driver')
      const {cells,href} = found[0]
      if (!href?.startsWith(path+'/')) throw Error('Unknown link')
      const races = parseTable(await (await get(f1+href)).text())
      const name = cells[1].replace(/ [A-Z]{3}$/,'')
      const finishes = new Map<string,number>()
      for (const race of races) {
        const key = race.href?.match(/\/races\/(\d+)\//)?.[1] ?? race.cells[0]
        if (!key || race.cells.length<5) throw Error('Incomplete results')
        finishes.set(key,Number(race.cells[3]))
      }
      const positions = [...finishes.values()].filter(p=>Number.isInteger(p) && p>0)
      const wins = positions.filter(p=>p===1).length
      const points = Number(cells.at(-1)), rank = Number(cells[0])
      const reference = saved?.drivers.find(d=>matches(d.name,name))
      if (!finishes.size || finishes.size!==races.length || !Number.isFinite(points) || !rank ||
          (reference && (reference.wins!==wins || reference.points!==points))) throw Error('Incomplete results')
      return {name,rank,points,wins,podiums:positions.filter(p=>p<=3).length,finishes,url:f1+href}
    }))
    return {records:records as RecordRow[],cached:false}
  } catch {
    const records = names.map(q=>saved?.drivers.find(d=>matches(d.name,q)))
    if (!saved || records.some(r=>!r)) return null
    return {records:records as RecordRow[],cached:true}
  }
}

async function compare(args:Args):Promise<Evidence> {
  const from=yearOf(args.start_year), to=yearOf(args.end_year ?? from)
  const names=args.drivers
  if (!Array.isArray(names) || !names.length || names.length>3 || names.some(n=>typeof n!=='string'||!n.trim()||n.length>60)
      || from>to || to-from>9) throw Error('Select one to three drivers and at most ten seasons')
  const result:Evidence={title:'Grand Prix results',headers:['Season','Driver','Wins','Podiums','Points','Rank'],rows:[],notes:[],sources:{}}
  const totals = new Map<string,number[]>()
  let completed=0, paired=0
  const ahead=[0,0]
  for(let first=from;first<=to;first+=2) {
    const group = await Promise.all([first,first+1].filter(y=>y<=to).map(async year=>({year,data:await seasonDrivers(year,names)})))
    for(const {year,data} of group) {
      if (!data || new Set(data.records.map(r=>r.name)).size!==names.length) {
        result.notes.push(year+' unavailable or driver not listed.');continue
      }
      completed++
      const {records,cached}=data
      const base=f1+'/en/results/'+year
      result.sources[year+' standings']=base+'/drivers'
      if(cached) {
        result.notes.push(year+' saved results (11 Dec 2026). Podiums unavailable.')
        result.sources[year+' winners']=base+'/races'
      }
      for(const row of records) {
        result.rows.push([year,row.name,row.wins,row.podiums??'N/A',row.points,'P'+row.rank])
        if(row.url) result.sources[year+' '+row.name.split(' ').at(-1)]=row.url
        const t=totals.get(row.name)??[0,0,0,0]
        t[0]+=row.wins;t[1]+=row.podiums??NaN;t[2]+=row.points;t[3]+=Number(row.rank===1)
        totals.set(row.name,t)
      }
      if(records.length===2) {
        const [a,b]=records
        if(a.finishes && b.finishes) {
          for(const [key,p] of a.finishes) {
            const other=b.finishes.get(key)
            if(p>0 && other && other>0 && p!==other) ahead[p<other?0:1]++
          }
          paired++
        } else {
          const counts:Record<string,number>=archive[String(year) as keyof typeof archive]?.ahead ?? {}
          if(records.every(r=>Object.hasOwn(counts,r.name))) {
            ahead[0]+=counts[a.name];ahead[1]+=counts[b.name];paired++
          }
        }
      }
    }
  }
  if(!completed) throw Error('No verified results')
  if(completed>1) for(const [name,[wins,podiums,points,firsts]] of totals) {
    result.rows.push(['Total',name,wins,Number.isFinite(podiums)?podiums:'N/A',points,firsts+' × P1'])
  }
  if(completed===paired && totals.size===2) {
    const [a,b]=[...totals.keys()]
    result.notes.push('Finished ahead where both had numeric GP positions: '+a+' '+ahead[0]+', '+b+' '+ahead[1]+'.')
    result.notes.push('Points gap: '+Math.abs(totals.get(a)![2]-totals.get(b)![2])+'.')
  }
  result.notes.push('Wins and podiums exclude sprints. Points and ranks are championship standings. Totals cover available seasons only.')
  return result
}

export type Args = Record<string,unknown>
export async function research(name:string,args:Args,zone:string):Promise<Evidence> {
  if(name==='driver_results') return compare(args)
  if(name==='standings') {
    const team=args.category==='teams'
    const year=yearOf(args.year??current())
    const kind=team?'team':'drivers'
    const url=f1+'/en/results/'+year+'/'+kind
    const limit=Math.min(30,Math.max(1,Number(args.limit)||10))
    const result:Evidence={title:year+' '+(team?'constructors':'drivers'),headers:['Rank',team?'Team':'Driver','Points'],rows:[],sources:{},notes:[]}
    if(year===current()) {
      const {data,cached}=await loadSeason()
      const race=standingsRace(data)
      if(race?.year===year) {
        const rows=team?data.teams:data.drivers
        result.rows=rows.map(r=>[r.position_current,'team_name' in r?r.team_name:driverName(data,r.driver_number),r.points_current])
        result.notes.push('Through '+race.location+(cached?' · Saved 11 Dec 2026':''))
        result.sources.OpenF1=open+(team?'championship_teams':'championship_drivers')+'?session_key='+race.session_key
      }
    }
    if(!result.rows.length) {
      const table=parseTable(await (await get(url)).text())
      result.rows=table.filter(r=>Number(r.cells[0])>0 && Number.isFinite(Number(r.cells.at(-1))))
        .map(({cells})=>[cells[0],team?cells[1]:cells[1].replace(/ [A-Z]{3}$/,''),Number(cells.at(-1))])
      result.sources['Formula 1']=url
    }
    const query=typeof args.competitor==='string'?clean(args.competitor):''
    result.rows=result.rows.filter(r=>clean(String(r[1])).includes(query)).slice(0,limit)
    if(!result.rows.length) throw Error('No standings')
    return result
  }
  if(name!=='calendar' && name!=='race_result') throw Error('Unknown tool')
  if (name==='race_result' && args.year && yearOf(args.year)<current()) {
    const year=yearOf(args.year)
    const url=f1+'/en/results/'+year+'/races'
    const races=parseTable(await (await get(url)).text())
    const key=typeof args.location==='string'?clean(args.location.replace(/grand prix|gp/gi,'')):''
    const match=key?races.find(r=>clean(r.cells[0]).includes(key)||clean(r.href??'').includes(key)):races.at(-1)
    if(!match?.href?.startsWith('/en/results/'+year+'/races/')) throw Error('No race')
    const page=f1+match.href
    const table=parseTable(await (await get(page)).text())
    const rows=table.filter(r=>r.cells.length>=7).map(({cells})=>[cells[0],cells[2].replace(/ [A-Z]{3}$/,''),cells.at(-1)!])
    if(!rows.length) throw Error('No classification')
    return {title:year+' '+match.cells[0].replace(/^Flag of /,''),headers:['Finish','Driver','Points'],rows,notes:[],sources:{'Formula 1':page}}
  }
  const {data,cached}=await loadSeason()
  const location=typeof args.location==='string'?clean(args.location):''
  const races=calendar(data).filter(r=>(!args.year || args.year===r.year) &&
    (!location || clean(r.location+' '+r.circuit_short_name).includes(location)))
  if(name==='calendar') {
    const next=races.filter(r=>args.include_past===true || Date.parse(r.date_start)>Date.now()).slice(0,Math.min(30,Number(args.limit)||3))
    if(!next.length) throw Error('No matching races')
    const format=new Intl.DateTimeFormat('en-US',{timeZone:zone,month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
    return {title:'Race calendar',headers:['Location','Circuit','Local start'],rows:next.map(r=>[r.location,r.circuit_short_name,format.format(new Date(r.date_start))]),
      notes:cached?['Saved schedule · 11 Dec 2026']:[],sources:{OpenF1:open+'sessions?year='+next[0].year+'&session_name=Race'}}
  }
  const race=races.filter(r=>Date.parse(r.date_end)<=Date.now()).at(-1)
  if(!race) throw Error('No completed race')
  const url=open+'session_result?session_key='+race.session_key
  const [positions,grid]=await Promise.all([url,open+'drivers?session_key='+race.session_key].map(async path=>(await get(path)).json()))
  const labels=new Map<number,string>(grid.map((g:{driver_number:number,full_name:string})=>[g.driver_number,g.full_name]))
  const rows:Cell[][]=[]
  for(const p of positions) if(p.session_key===race.session_key) rows.push([p.dsq?'DSQ':p.dnf?'DNF':p.dns?'DNS':p.position??'N/A',labels.get(p.driver_number)??'#'+p.driver_number,p.points??'N/A'])
  if(!rows.length) throw Error('Results pending')
  return {title:race.year+' '+race.location+' GP',headers:['Finish','Driver','Points'],rows,notes:[],sources:{OpenF1:url}}
}
