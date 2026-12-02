import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import 'ts-node/register'

const load = createRequire(import.meta.url)
const { F1RAGService } = load('../lib/rag-service')

process.env.ASTRA_DB_API_ENDPOINT = 'https://00000000-0000-4000-8000-000000000000-us-east1.apps.astra.datastax.com'
process.env.ASTRA_DB_APPLICATION_TOKEN = 'test-token'
process.env.ASTRA_DB_COLLECTION = 'f1_test'

test('concurrent queries share model initialization and a failed load can be retried', async t => {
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

test('retrieval rejects weak matches and ranks excerpts with matching question terms', async t => {
  const service = new F1RAGService(async () => async () => ({ data: [1, 0] }))
  const preferred = 'Silverstone qualifying rewards efficient aerodynamic grip through the high-speed corners'
  const weak = 'Silverstone qualifying can take place after an episode about unrelated rally racing history'
  t.mock.method(service, 'performSemanticSearch', async (embedding, limit) => {
    assert.deepEqual(embedding, [1, 0])
    assert.equal(limit, 8)
    return [
      { text: 'The championship was decided across a long and complex season with several new venues.', source: 'https://example.test/season', similarity: 0.8 },
      { text: `${preferred}.`, source: 'https://example.test/silverstone', similarity: 0.7 },
      { text: `${weak}.`, source: 'https://example.test/weak', similarity: 0.2 },
    ]
  })

  const response = await service.query('Silverstone qualifying')
  assert.ok(response.answer.includes(preferred))
  assert.ok(response.answer.indexOf(preferred) < response.answer.indexOf('The championship'))
  assert.ok(!response.answer.includes(weak))
  assert.ok(response.sources.includes('https://example.test/silverstone'))
})

test('ranking considers later chunks before truncation and cites only selected excerpts', async t => {
  const service = new F1RAGService(async () => async () => ({ data: [1, 0] }))
  const answer = 'The Copse apex can reward an early turn-in at qualifying speeds.'
  const filler = [
    'Stewards issue official decisions well after an incident is reported.',
    'A late rain shower leaves the circuit very wet.',
    'Drivers manage a different set of tires during practice.',
    'Teams adjust cooling approaches according to ambient temperature.',
    'A grandstand with a wide view attracts thousands of spectators.',
    'Race control deploys safety cars after serious incidents.',
    'A strong pit stop depends on rehearsed choreography.',
    'The competing garages wear different colors during each season.',
    'Most broadcast coverage includes a microphone near each vehicle.',
  ].join(' ')
  const sources = {
    relevant: 'https://example.test/circuits/silverstone#copse',
    background: 'https://example.test/f1/background',
    duplicate: 'https://example.test/duplicate',
    unused: 'https://example.test/unused',
  }
  t.mock.method(service, 'performSemanticSearch', async () => [
    { text: filler, similarity: 0.9, source: sources.background },
    { text: 'A separate article covers motorsport merchandise from around the globe.', similarity: 0.31, source: sources.unused },
    { text: 'A separate article describes the construction of a venue in another country.', similarity: 0.2, source: 'https://example.test/weak' },
    { text: answer, similarity: 0.61, source: sources.relevant },
    { text: answer, similarity: 0.6, source: sources.duplicate },
  ])

  const response = await service.query('Copse apex?')
  assert.equal(response.answer.split('\n\n')[1], answer)
  assert.equal(response.answer.split(answer).length, 2)
  assert.deepEqual(response.sources, [sources.relevant, sources.background])
})
