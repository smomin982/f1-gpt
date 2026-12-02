import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import 'ts-node/register'

const load = createRequire(import.meta.url)
const { POST } = load('../app/api/chat/route')
const { F1RAGService } = load('../lib/rag-service')
const { MAX_CHAT_BODY_BYTES, MAX_CHAT_QUESTION_LENGTH } = load('../lib/chat-limits')
const astraVariables = ['ASTRA_DB_API_ENDPOINT', 'ASTRA_DB_APPLICATION_TOKEN', 'ASTRA_DB_COLLECTION']
for (const name of astraVariables) delete process.env[name]

function request(body) {
  return new Request('http://localhost/api/chat', { method: 'POST', body })
}

test('invalid JSON, message shapes, roles and blank questions return 400', async () => {
  const invalid = [
    '{',
    JSON.stringify(null),
    JSON.stringify({}),
    JSON.stringify({ messages: [] }),
    JSON.stringify({ messages: [{ role: 'user', content: 42 }] }),
    JSON.stringify({ messages: [{ role: 'assistant', content: 'What is DRS?' }] }),
    JSON.stringify({ messages: [{ role: 'user', content: ' \t ' }] }),
  ]
  for (const body of invalid) {
    assert.equal((await POST(request(body))).status, 400, body)
  }
})

test('questions beyond the character limit return 400', async () => {
  const body = JSON.stringify({ messages: [{ role: 'user', content: 'q'.repeat(MAX_CHAT_QUESTION_LENGTH + 1) }] })
  const response = await POST(request(body))
  assert.equal(response.status, 400)
  assert.match(await response.text(), /characters or fewer/)
})

test('requests beyond the byte limit return 413 without relying on Content-Length', async () => {
  const body = JSON.stringify({ messages: [{ role: 'user', content: '🏁'.repeat(MAX_CHAT_BODY_BYTES / 4) }] })
  const req = request(body)
  assert.equal(req.headers.has('content-length'), false)
  assert.equal((await POST(req)).status, 413)
})

test('a valid latest user question still returns a plain-text demo answer', async t => {
  const log = t.mock.method(console, 'log', () => {})
  const prompt = '  Tell me about Lewis Hamilton 🏁  '
  const response = await POST(request(JSON.stringify({ messages: [
    { role: 'assistant', content: 'A previous answer' },
    { role: 'user', content: prompt },
  ] })))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'text/plain')
  assert.match(await response.text(), /Lewis Hamilton/)
  assert.ok(log.mock.calls.every(({ arguments: args }) => !args.join(' ').includes(prompt.trim())))
})

test('demo answers label historical examples and disavow live schedules', async () => {
  const body = JSON.stringify({ messages: [{ role: 'user', content: 'When is the next race?' }] })
  const text = await (await POST(request(body))).text()
  assert.match(text, /\*\*Demo mode\*\*/)
  assert.match(text, /Live standings and schedules are unavailable/)
  assert.match(text, /May 13, 1950/)
  assert.match(text, /https:\/\/www\.formula1\.com\//)
})

test('retrieval replies include full evidence URLs', async t => {
  process.env.ASTRA_DB_API_ENDPOINT = 'https://00000000-0000-4000-8000-000000000000-us-east1.apps.astra.datastax.com'
  process.env.ASTRA_DB_APPLICATION_TOKEN = 'test-token'
  process.env.ASTRA_DB_COLLECTION = 'f1_test'
  t.after(() => { for (const name of astraVariables) delete process.env[name] })
  const source = 'https://example.test/racing/2024/silverstone?view=results#race'
  t.mock.method(F1RAGService.prototype, 'query', async () => ({
    answer: 'The race took place at Silverstone.', sources: [source], retrievedDocs: [{}], confidence: 0.8,
  }))
  const body = JSON.stringify({ messages: [{ role: 'user', content: 'Where was the race?' }] })
  const response = await POST(request(body))
  assert.equal(response.status, 200)
  assert.ok((await response.text()).includes(`1. <${source}>`))
})
