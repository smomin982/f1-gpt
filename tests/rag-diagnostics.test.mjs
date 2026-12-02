import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { promisify } from 'node:util'
import 'ts-node/register'

const load = createRequire(import.meta.url)
const { hasRetrievedAnswer } = load('../scripts/rag-diagnostics')
const run = promisify(execFile)

test('diagnostics require an answer with retrieved evidence and sources', () => {
  const response = { answer: 'Answer', retrievedDocs: [{}], sources: ['https://example.test'], confidence: 0.5 }
  assert.equal(hasRetrievedAnswer(response), true)
  assert.equal(hasRetrievedAnswer({ ...response, answer: '' }), false)
  assert.equal(hasRetrievedAnswer({ ...response, retrievedDocs: [] }), false)
  assert.equal(hasRetrievedAnswer({ ...response, sources: [] }), false)
  assert.equal(hasRetrievedAnswer({ ...response, confidence: 0.1 }), false)
})

for (const script of ['test-rag', 'validate-rag']) {
  test(`${script} exits nonzero when Astra configuration is absent`, async () => {
    await assert.rejects(run(process.execPath, [load.resolve('ts-node/dist/bin.js'), `scripts/${script}.ts`], {
      env: {
        ...process.env,
        ASTRA_DB_API_ENDPOINT: '',
        ASTRA_DB_APPLICATION_TOKEN: '',
        ASTRA_DB_COLLECTION: '',
      },
      windowsHide: true,
    }), error => {
      assert.equal(error.code, 1)
      assert.match(`${error.stdout}\n${error.stderr}`, /Missing.*(?:ASTRA_DB_|environment variables)/)
      return true
    })
  })
}
