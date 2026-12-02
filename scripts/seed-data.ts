import { createHash } from 'node:crypto'
import type { Db } from '@datastax/astra-db-ts'

interface SeedDocument {
  $vector: number[]
  text: string
  source: string
}

interface SeedOptions {
  db: Pick<Db, 'collection' | 'createCollection' | 'listCollections'>
  activeCollection: string
  replacementCollection?: string
  sources: readonly string[]
  readChunks: (source: string) => Promise<string[]>
  embed: (text: string) => Promise<number[]>
}

export async function seedData({ db, activeCollection, replacementCollection, sources, readChunks, embed }: SeedOptions) {
  const target = replacementCollection ?? activeCollection
  const rebuilding = replacementCollection !== undefined
  if (rebuilding && (!target || target === activeCollection)) {
    throw new Error('A rebuild needs a new collection name distinct from ASTRA_DB_COLLECTION.')
  }
  if (!sources.length) throw new Error('There are no sources to seed.')

  const existing = (await db.listCollections()).find(collection => collection.name === target)
  if (existing && rebuilding) {
    throw new Error(`Replacement collection ${target} already exists. Choose a new name.`)
  }
  if (existing && existing.definition.vector?.dimension !== 384) {
    throw new Error(`Collection ${target} does not accept 384-dimensional vectors. Use --rebuild with a new name.`)
  }

  const collection = existing
    ? db.collection<SeedDocument>(target)
    : await db.createCollection<SeedDocument>(target, { vector: { dimension: 384, metric: 'dot_product' } })

  let written = 0
  for (const source of sources) {
    const chunks = (await readChunks(source)).map(text => text.trim()).filter(Boolean)
    if (!chunks.length) throw new Error(`No usable text found at ${source}.`)

    let firstId = ''
    for (const [index, text] of chunks.entries()) {
      const id = createHash('sha256').update(`${source}\n${index}`).digest('hex')
      const vector = await embed(text)
      if (vector.length !== 384 || !vector.every(Number.isFinite)) {
        throw new Error(`Invalid embedding for ${source} at chunk ${index + 1}.`)
      }
      await collection.replaceOne({ _id: id }, { $vector: vector, text, source }, { upsert: true })
      if (index === 0) firstId = id
      written++
    }

    if (rebuilding) {
      const sample = await collection.findOne({ _id: firstId })
      if (sample?.source !== source || sample?.text !== chunks[0]) {
        throw new Error(`Could not verify the replacement collection for ${source}.`)
      }
    }
  }

  return { target, written }
}
