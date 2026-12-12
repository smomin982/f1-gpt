import { driverName, type Season } from './season'

export const scoring = { Race:[25,18,15,12,10,8,6,4,2,1], Sprint:[8,7,6,5,4,3,2,1] }
export type Round = { kind:keyof typeof scoring, order:number[] }
export type Baseline = 'replay' | 'extra' | 'zero'

export function place(order:number[], index:number, number:number) {
  const copy = [...order]
  const existing = copy.indexOf(number)
  if (existing >= 0) copy[existing] = copy[index]
  copy[index] = number
  return copy
}

export function simulate(data:Season, baseline:Baseline, rounds:Round[]) {
  const points = new Map<number,number>()
  const constructors = new Map<string,number>()
  for (const round of rounds) {
    const scores = scoring[round.kind]
    if (new Set(round.order).size !== round.order.length) throw new Error('Duplicate finisher')
    round.order.slice(0,scores.length).forEach((number,index) => {
      const team = data.grid.find(g => g.driver_number === number)?.team_name
      if (!team) throw new Error('Missing driver')
      points.set(number,(points.get(number) ?? 0)+scores[index])
      constructors.set(team,(constructors.get(team) ?? 0)+scores[index])
    })
  }
  const entry = (name:string,row:{points_start:number,points_current:number},gain=0) => {
    const base = baseline === 'zero' ? 0 : baseline === 'replay' ? row.points_start : row.points_current
    return {name,gain,total:base+gain}
  }
  const rank = (rows:ReturnType<typeof entry>[]) => rows.sort((a,b) => b.total-a.total)
    .map((row,_,list) => ({...row,position:list.findIndex(other => other.total === row.total)+1}))
  return {
    drivers:rank(data.drivers.map(d => entry(driverName(data,d.driver_number),d,points.get(d.driver_number)))),
    teams:rank(data.teams.map(t => entry(t.team_name,t,constructors.get(t.team_name)))),
  }
}
