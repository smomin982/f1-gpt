import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import 'ts-node/register'

const load = createRequire(import.meta.url)
const { seedData } = load('../scripts/seed-data')

const source = 'https://example.test/f1'
const vector = Array(384).fill(0.25)

function fixture() {
  const active = new Map([['legacy', { text: 'Previously indexed text' }]])
  const collections = new Map([['active', active]])
  const verified = []
  const options = {
    activeCollection: 'active',
    sources: [source],
    readChunks: async () => ['First chunk', 'Second chunk'],
    embed: async () => vector,
    db: {
      listCollections: async () => [...collections.keys()].map(name => ({
        name,
        definition: { vector: { dimension: 384, metric: 'cosine' } },
      })),
      collection(name) {
        const documents = collections.get(name)
        return {
          async replaceOne({ _id }, document, options) {
            assert.deepEqual(options, { upsert: true })
            documents.set(_id, document)
          },
          async findOne({ _id }) {
            verified.push(name)
            return documents.get(_id) ?? null
          },
        }
      },
      async createCollection(name, settings) {
        assert.deepEqual(settings.vector, { dimension: 384, metric: 'dot_product' })
        assert.equal(collections.has(name), false)
        collections.set(name, new Map())
        return this.collection(name)
      },
    },
  }
  return { options, active, collections, verified }
}

test('regular seeds reuse IDs and update matching chunks while preserving existing data', async () => {
  const { options, active } = fixture()
  assert.deepEqual(await seedData(options), { target: 'active', written: 2 })
  const originalIds = [...active.keys()]
  await seedData({ ...options, readChunks: async () => [' Updated chunk ', 'Second chunk'] })
  assert.deepEqual([...active.keys()], originalIds)
  assert.deepEqual(active.get(originalIds[1]), { text: 'Updated chunk', source, $vector: vector })
  assert.equal(active.get('legacy').text, 'Previously indexed text')
})

test('a rebuild verifies the separate collection and never changes the active index', async () => {
  const { options, active, collections, verified } = fixture()
  assert.deepEqual(await seedData({ ...options, replacementCollection: 'next' }), { target: 'next', written: 2 })
  assert.equal(collections.get('next').size, 2)
  assert.deepEqual(verified, ['next'])
  assert.deepEqual([...active.keys()], ['legacy'])
  await assert.rejects(seedData({ ...options, replacementCollection: 'active' }), /distinct from/)
  await assert.rejects(seedData({ ...options, replacementCollection: 'next' }), /already exists/)
})

test('an incomplete rebuild fails and the active index remains readable', async () => {
  const { options, active } = fixture()
  await assert.rejects(seedData({
    ...options,
    replacementCollection: 'next',
    embed: async text => text === 'Second chunk' ? [] : vector,
  }), /Invalid embedding/)
  assert.deepEqual([...active.keys()], ['legacy'])
})

test('empty source content fails instead of publishing a successful rebuild', async () => {
  const { options, active } = fixture()
  await assert.rejects(seedData({ ...options, replacementCollection: 'next', readChunks: async () => ['  '] }), /No usable text/)
  assert.deepEqual([...active.keys()], ['legacy'])
})

test('a rebuild fails if Astra cannot read back the written sample', async () => {
  const { options, active } = fixture()
  const createCollection = options.db.createCollection.bind(options.db)
  options.db.createCollection = async (...args) => ({
    ...await createCollection(...args),
    findOne: async () => null,
  })
  await assert.rejects(seedData({ ...options, replacementCollection: 'next' }), /Could not verify/)
  assert.deepEqual([...active.keys()], ['legacy'])
})
