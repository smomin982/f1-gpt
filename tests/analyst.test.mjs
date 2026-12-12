import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import 'ts-node/register'
const load = createRequire(import.meta.url)
const { analyze } = load('../lib/analyst')
const { research } = load('../lib/racing-tools')
const { fallback } = load('../lib/season')

function chat(content, name, args) {
  const tool_calls = name ? [{type:'function',id:'call'+name,function:{name,arguments:JSON.stringify(args)}}] : undefined
  return Response.json({choices:[{message:{content,tool_calls}}]})
}

function setup(t,fn) {
  const env=process.env
  t.after(()=>{process.env=env})
  process.env={...env,F1GPT_GROQ_KEY:'fake',F1GPT_GROQ_MODEL:''}
  const calls=[]
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(new URL(url).hostname==='api.groq.com') {
      const body=JSON.parse(options.body)
      calls.push(body)
      return fn(calls.length,body)
    }
    throw Error('offline')
  })
  return calls
}

test('Qwen can chain standings and driver lookups before answering',async t=>{
  t.mock.method(load('../lib/load-season'),'loadSeason',async()=>({data:fallback,cached:true}))
  const calls=setup(t,n=> n===1?chat(null,'standings',{category:'drivers',limit:2}):
    n===2?chat(null,'driver_results',{drivers:['Antonelli','Verstappen'],start_year:2026}):
    chat('Antonelli finished ahead. He scored 99999 points.'))
  const result=await analyze(['Who are the top two and how many wins did they have?'],'UTC')
  assert.equal(calls.length,3)
  assert.equal(calls[0].model,'qwen/qwen3.8-27b')
  assert.equal(calls[2].messages.filter(m=>m.role==='tool').length,2)
  assert.match(result,/Antonelli finished ahead/)
  assert.doesNotMatch(result,/99999/)
  assert.match(result,/Saved|saved/)
  assert.match(result,/f1-table/)
  assert.match(result,/formula1.com/)
})

test('explicit season and subject override a stale comparison',async t=>{
  setup(t,n=>n===1?chat(null,'driver_results',{drivers:['Norris','Hamilton'],start_year:2021,end_year:2026}):chat('Yes, five wins.'))
  const answer=await analyze(['Compare Norris and Hamilton','Are you sure Hamilton won 5 races in 2023?'],'UTC')
  assert.match(answer,/No. \*\*Lewis Hamilton won 0/)
  assert.doesNotMatch(answer,/Norris|2021\/drivers|five wins/)
})

test('unknown tools and unsupported statistics cannot fabricate a response',async t=>{
  const calls=setup(t,n=>n===1?chat(null,'arbitrary_url',{url:'https://example.invalid'}):chat('He won 30 races.'))
  assert.equal(await analyze(['How many wins in 2020?'],'UTC'),'')
  assert.equal(calls.length,2)
  assert.equal(calls[1].messages.at(-1).role,'tool')
})

test('unseen historical driver pairing is calculated from individual official finishing records',async t=>{
  const tr=(...values)=>'<tr>'+values.map(v=>'<td>'+v+'</td>').join('')+'</tr>'
  const link=(slug,name)=>'<a href="/en/results/2018/drivers/'+slug+'/'+slug+'">'+name+'</a>'
  const standings=tr(1,link('vettel','Sebastian Vettel VET'),'GER','Ferrari',50)+tr(2,link('ricciardo','Daniel Ricciardo RIC'),'AUS','Red Bull',35)
  t.mock.method(globalThis,'fetch',async url=>new Response(url.endsWith('/drivers')?standings:
    tr('Australia','Mar','Team',url.endsWith('vettel')?1:2,0)+tr('Monaco','May','Team',url.endsWith('vettel')?'DNF':1,0)))
  const item=await research('driver_results',{drivers:['Ricciardo','Vettel'],start_year:2018},'UTC')
  assert.deepEqual(item.rows[0],[2018,'Daniel Ricciardo',1,2,35,'P2'])
  assert.match(item.notes[0],/Daniel Ricciardo 0, Sebastian Vettel 1/)
})

test('model cannot request an unbounded range',async()=>{
  await assert.rejects(research('driver_results',{drivers:['Norris'],start_year:1950,end_year:2026},'UTC'))
})

test('a number from another driver cannot justify a false win count',async t=>{
  setup(t,n=>n===1?chat(null,'driver_results',{drivers:['Hamilton','Verstappen'],start_year:2023}):
    chat('Hamilton took nineteen wins. Verstappen took nineteen wins.'))
  const answer=await analyze(['Compare Hamilton with Verstappen in 2023'],'UTC')
  assert.doesNotMatch(answer,/Hamilton took nineteen/)
  assert.match(answer,/Verstappen took nineteen/)
})

test('simplification preserves prior facts without requiring a new tool call',async t=>{
  const calls=setup(t,()=>chat('Hamilton won zero races in 2023.'))
  const prior='Lewis Hamilton won 0 Grands Prix in 2023.'
  const result=await analyze(['Hamilton wins in 2023?', 'Explain that more simply'],'UTC',prior)
  assert.equal(result,'Hamilton won zero races in 2023.')
  assert.equal(calls.length,1)
  assert.equal(calls[0].tools,undefined)
  assert.ok(calls[0].messages.at(-1).content.includes(prior))
})

test('simplification requests missing context and retries unsupported numbers',async t=>{
  const calls=setup(t,n=>chat(n===1?'He won 5 races.':'He did not win a race.'))
  const simple=['Explain that more simply']
  assert.match(await analyze(simple,'UTC'), /Which F1 topic/)
  assert.equal(calls.length,0)
  assert.equal(await analyze(simple,'UTC','Hamilton won 0 races.'),'He did not win a race.')
  assert.equal(calls.length,2)
})
