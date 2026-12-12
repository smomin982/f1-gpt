import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import 'ts-node/register'

const load = createRequire(import.meta.url)
const { POST } = load('../app/api/chat/route')
const { F1RAGService } = load('../lib/rag-service')
const { MAX_CHAT_BODY_BYTES, MAX_CHAT_QUESTION_LENGTH } = load('../lib/chat-limits')
delete process.env.F1GPT_GROQ_KEY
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

test('race questions and contextual points use dashboard data without Astra', async t => {
  const { fallback } = load('../lib/season')
  t.mock.method(load('../lib/load-season'), 'loadSeason', async () => ({data:fallback,cached:true}))
  const ask = async (...questions) => (await POST(request(JSON.stringify({
    messages: questions.map(content => ({role:'user',content})), timeZone:'Invalid/Zone',
  })))).text()
  const text = await ask('When is the next race?')
  assert.match(text, /Race calendar/)
  assert.match(text, /Saved data/)
  assert.doesNotMatch(text, /1950|Demo mode/)
  assert.match(await ask('Tell me about Hamilton','How many points does he have?'), /Lewis Hamilton.*283 points/)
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

test('Groq answers without Astra and falls back on rate limits', async t => {
  const original = process.env
  t.after(() => { process.env = original })
  process.env = { ...original, F1GPT_GROQ_KEY:'test-only' }
  const mock = t.mock.method(globalThis,'fetch', async () =>
    Response.json({choices:[{message:{content:'An undercut uses fresh tyres.'}}]}))
  const ask = async () => (await POST(request(JSON.stringify({messages:[
    {role:'user',content:'What is an undercut?'}
  ]})))).text()
  assert.match(await ask(), /An undercut uses fresh tyres/)
  const [url,options] = mock.mock.calls[0].arguments
  assert.equal(url.hostname,'api.groq.com')
  assert.equal(new Headers(options.headers).get('Authorization'),'Bearer test-only')
  mock.mock.mockImplementation(async () => new Response('',{status:429}))
  assert.match(await ask(), /rate limit reached/)
})

test('historical head-to-head and disputed claims use official results without model requests', async t => {
  const network = t.mock.method(globalThis, 'fetch', async () => { throw Error('Unexpected network request') })
  const messages = []
  async function ask(content) {
    messages.push({role:'user',content})
    return (await POST(request(JSON.stringify({messages})))).text()
  }
  const comparison = await ask('Compare Verstappen vs Hamilton head to head from 2021 to 2026')
  assert.match(comparison,/Grand Prix wins · 66–11/)
  assert.match(comparison,/Finished ahead · 91–26/)
  assert.match(comparison,/2623.5 vs 1523.5/)
  assert.match(comparison,/2026\/races/)
  const reply = await ask('Are you sure hamilton won 5 races in 2023?')
  assert.match(reply,/No\. \*\*Lewis Hamilton won 0 of 22/)
  assert.match(reply,/2023\/races/)
  assert.match(await ask('What about 2024?'),/Lewis Hamilton · 2 GP wins/)
  assert.match(await ask('How many races did Norris win in 2024?'),/Lando Norris won 4 of 24/)
  assert.equal(network.mock.calls.length,0)
})
