import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import 'ts-node/register'

const load = createRequire(import.meta.url)
const { POST } = load('../app/api/chat/route')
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
