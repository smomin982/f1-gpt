import { weekendSessions } from '../../../lib/weekend'
import saved from '../../../lib/weekend-snapshot.json'

export async function GET(request:Request) {
  const params = new URL(request.url).searchParams
  const year = Number(params.get('year'))
  const id = Number(params.get('race'))
  if (!Number.isInteger(year) || year < 2026 || year > new Date().getUTCFullYear()+1 || !Number.isSafeInteger(id) || id < 1) {
    return Response.json({error:'Invalid race'}, {status:400})
  }
  try {
    const res = await fetch('https://api.openf1.org/v1/sessions?year=' + year, {
      next:{revalidate:1800}, signal:AbortSignal.timeout(6500),
    })
    if (res.ok) {
      const sessions = weekendSessions(await res.json(),id)
      if (sessions.length) return Response.json({sessions,cached:false})
    }
  } catch { /* Retain the dated schedule when the feed is unavailable. */ }
  return Response.json({sessions:saved[String(id) as keyof typeof saved] ?? [],cached:true})
}
