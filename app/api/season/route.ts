import { loadSeason } from '../../../lib/load-season'

export async function GET() {
  return Response.json(await loadSeason())
}
