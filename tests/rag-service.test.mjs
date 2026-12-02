import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import 'ts-node/register'

const load = createRequire(import.meta.url)
const { F1RAGService } = load('../lib/rag-service')

test('concurrent queries share model initialization and a failed load can be retried', async t => {
  process.env.ASTRA_DB_API_ENDPOINT = 'https://00000000-0000-4000-8000-000000000000-us-east1.apps.astra.datastax.com'
  process.env.ASTRA_DB_APPLICATION_TOKEN = 'test-token'
  process.env.ASTRA_DB_COLLECTION = 'f1_test'
  t.mock.method(console, 'error', () => {})

  let loads = 0
  let embeds = 0
  let failFirstLoad
  const firstLoad = new Promise((resolve, reject) => { failFirstLoad = reject })
  const service = new F1RAGService(async () => {
    loads++
    if (loads === 1) return firstLoad
    return async () => {
      embeds++
      throw new Error('Stop before database access')
    }
  })

  const first = assert.rejects(service.query('First prompt'), /Failed to process F1 query/)
  const second = assert.rejects(service.query('Second prompt'), /Failed to process F1 query/)
  assert.equal(loads, 1)
  failFirstLoad(new Error('Model unavailable'))
  await Promise.all([first, second])

  await assert.rejects(service.query('Third prompt'), /Failed to process F1 query/)
  await assert.rejects(service.query('Fourth prompt'), /Failed to process F1 query/)
  assert.equal(loads, 2)
  assert.equal(embeds, 2)
})
