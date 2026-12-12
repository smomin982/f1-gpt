import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import 'ts-node/register'

const load = createRequire(import.meta.url)
const { answerSeason, seasonIntent } = load('../lib/assistant')
const { fallback } = load('../lib/season')
function ask(...questions) {
  assert.ok(seasonIntent(questions.at(-1)))
  return answerSeason(questions,{data:fallback,cached:true},Date.parse('2026-12-11'),'America/New_York')
}

test('driver context, comparison and ambiguous pronouns', () => {
  assert.match(ask('Tell me about Hamilton','How many points does he have?'), /Lewis Hamilton.*283 points/)
  assert.match(ask('Tell me about Hamilton','Compare him with Verstappen'), /Gap.*58 points/)
  assert.match(ask('Compare Hamilton and Verstappen','What team does he drive for?'), /Which driver/)
  assert.match(ask('Who leads the standings?', 'Which team does he drive for?'), /Mercedes/)
  assert.match(ask('Tell me about Hamilton','How many points does Norris have?'), /Lando Norris/)
  assert.match(ask('How many points does he have?'), /Which driver/)
})

test('team standings and historical boundaries', () => {
  assert.match(ask('Top 5 constructors'), /Mercedes.*736 points/)
  assert.match(ask('Ferrari vs McLaren'), /Gap.*61 points/)
  assert.equal(ask('Who won the 2023 Constructors’ Championship?'), null)
  assert.match(ask('Who led in 2023, Hamilton or Norris?', 'What team does he drive for?'), /season and name/)
})

test('local dates cross the season boundary and support race follow-ups', () => {
  assert.match(ask('When is the next race?'), /Bahrain.*Mar 14, 2027.*11:00 AM EDT/)
  assert.match(ask('When is the next race?', 'And after that?'), /Jeddah/)
  assert.equal(ask('Show the next 3 races').match(/2027/g).length,3)
})

test('optional synthesis limits context and falls back on provider errors', async t => {
  const { synthesize } = load('../lib/synthesize')
  const old = process.env
  t.after(() => { process.env = old })
  process.env = { ...old, F1GPT_COMPLETIONS_URL:'https://example.test/completions', F1GPT_MODEL:'test' }
  let sent
  const mock = t.mock.method(globalThis, 'fetch', async (_, options) => {
    sent = JSON.parse(JSON.parse(options.body).messages[1].content)
    return Response.json({choices:[{message:{content:'Summary'}}]})
  })
  assert.equal(await synthesize(['old','a','b','c','d','e'],'Evidence'),'Summary')
  assert.deepEqual(sent.questions,['a','b','c','d','e'])
  mock.mock.mockImplementation(async () => new Response('',{status:503}))
  assert.equal(await synthesize(['question'],'Evidence'),'Evidence')
})
