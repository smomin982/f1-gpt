import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { after, before, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import puppeteer from 'puppeteer'
import 'ts-node/register'

const load = createRequire(import.meta.url)
const { extractSourceText } = load('../scripts/source-text')
const inputSelector = '.chat-input input'
let server
let browser
let url

before(async () => {
  const listener = createServer()
  await new Promise((resolve, reject) => {
    listener.once('error', reject)
    listener.listen(0, '127.0.0.1', resolve)
  })
  const { port } = listener.address()
  await new Promise((resolve, reject) => {
    listener.close(error => error ? reject(error) : resolve())
  })
  url = `http://127.0.0.1:${port}`

  const nextCommand = process.env.F1GPT_TEST_PRODUCTION === '1' ? 'start' : 'dev'
  server = spawn(process.execPath, [load.resolve('next/dist/bin/next'), nextCommand, '--hostname', '127.0.0.1', '--port', String(port)], {
    env: {
      ...process.env,
      F1GPT_GROQ_KEY: '',
      ASTRA_DB_API_ENDPOINT: '',
      ASTRA_DB_APPLICATION_TOKEN: '',
      ASTRA_DB_COLLECTION: '',
      NEXT_TELEMETRY_DISABLED: '1',
    },
    windowsHide: true,
  })

  let output = ''
  server.stdout.on('data', chunk => { output += chunk })
  server.stderr.on('data', chunk => { output += chunk })
  server.on('error', error => { output += error.message })
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline && server.exitCode === null) {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) }).catch(() => null)
    if (response?.ok) {
      await response.body?.cancel()
      break
    }
    await response?.body?.cancel()
    await delay(250)
  }
  assert.ok(Date.now() < deadline && server.exitCode === null, `Next.js did not start:\n${output}`)

  browser = await puppeteer.launch({
    args: process.env.CI ? ['--no-sandbox'] : [],
  })
})

after(async () => {
  try {
    await browser?.close()
  } finally {
    server?.kill()
  }
})

async function openChat(t) {
  const context = await browser.createBrowserContext()
  t.after(() => context.close())
  const page = await context.newPage()
  await page.goto(url)
  await page.waitForSelector(inputSelector)
  return page
}

async function ask(page, question) {
  await page.waitForSelector(`${inputSelector}:not([disabled])`)
  await page.type(inputSelector, question)
  await page.click('.chat-input button[type="submit"]')
}

async function expectAnswer(page, answer) {
  await page.waitForFunction(text => Array.from(document.querySelectorAll('.message.assistant .content'))
    .some(message => message.textContent.includes(text)), {}, answer)
}

test('Next.js serves the App Router page with its metadata and loading shell', async () => {
  const response = await fetch(url)
  assert.equal(response.status, 200)
  const html = await response.text()
  assert.match(html, /<title>F1GPT<\/title>/)
  assert.match(html, /<h1 class="loading">Ask F1GPT<\/h1>/)
})

test('a typed question displays the plain-text demo response', async t => {
  const page = await openChat(t)
  await ask(page, 'Tell me about Lewis Hamilton')
  await expectAnswer(page, 'Lewis Hamilton')
})

test('a prompt suggestion submits and displays its response', async t => {
  const page = await openChat(t)
  await page.locator('button ::-p-text(Rules)').click()
  await page.locator('button[aria-label="Ask: How did DRS work in the 2024 F1 season?"]').click()
  await expectAnswer(page, 'F1 Technical Information')
})

test('an API failure keeps the question visible and retries it once', async t => {
  const page = await openChat(t)
  let requests = 0
  await page.setRequestInterception(true)
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/chat' && requests++ === 0) {
      return request.respond({ status: 500, body: 'Simulated failure' })
    }
    return request.continue()
  })

  const question = 'Tell me about Lewis Hamilton'
  await ask(page, question)
  await page.waitForSelector('[role="alert"]')
  assert.equal(await page.$eval('.message.user .content', element => element.textContent), question)
  await page.click('.chat-error button')
  await expectAnswer(page, 'Lewis Hamilton')
  assert.equal(await page.$$eval('.message.user', elements => elements.length), 1)
  assert.equal(await page.$('.chat-error'), null)
  assert.equal(requests, 2)
})

test('a follow-up sends recent user questions and keeps both replies visible', async t => {
  const page = await openChat(t)
  const requests = []
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/chat') {
      requests.push(JSON.parse(request.postData()))
    }
  })

  await ask(page, 'Tell me about Lewis Hamilton')
  await expectAnswer(page, 'Lewis Hamilton')
  await ask(page, 'When is the next race?')
  await expectAnswer(page, 'Race calendar')
  assert.equal(requests.length, 2)
  assert.equal(requests[1].messages.length, 2)
  assert.equal(requests[1].messages[0].content, 'Tell me about Lewis Hamilton')
  assert.equal(requests[1].messages[1].content, 'When is the next race?')
  assert.equal(await page.$$eval('.message.assistant .content', elements => elements.length), 2)
})

test('source extraction keeps article paragraphs and table cells while removing boilerplate', async t => {
  const page = await browser.newPage()
  t.after(() => page.close())
  await page.setContent(`
    <header>Site header</header>
    <main>
      <h1>British Grand Prix</h1>
      <nav>Main menu</nav>
      <article>
        <p>The race took place at <strong>Silverstone</strong>.</p>
        <table><tr><th>Year</th><td>1950</td></tr></table>
        <p hidden>Hidden promotion</p>
        <aside>Newsletter sign-up</aside>
      </article>
    </main>
    <footer>Site footer</footer>
  `)
  const extracted = await page.evaluate(extractSourceText)
  assert.match(extracted, /British Grand Prix\n+The race took place at Silverstone\./)
  assert.match(extracted, /Year 1950/)
  assert.doesNotMatch(extracted, /Main menu|Newsletter|Site header|Site footer|Hidden promotion/)
})

test('assistant Markdown displays emphasis and a clickable source URL', async t => {
  const page = await openChat(t)
  await ask(page, 'Tell me about Lewis Hamilton')
  await page.waitForSelector('.message.assistant .content a')
  const content = await page.$eval('.message.assistant .content', element => ({
    headings: Array.from(element.querySelectorAll('strong'), node => node.textContent),
    source: element.querySelector('a').href,
  }))
  assert.ok(content.headings.includes('Lewis Hamilton'))
  assert.match(content.source, /^https:\/\/www\.formula1\.com\/en\/information\/drivers-hall-of-fame-lewis-hamilton/)
})

test('in-progress replies announce loading and render Markdown without raw HTML or images', async t => {
  const page = await openChat(t)
  let sendReply
  const pending = new Promise(resolve => { sendReply = resolve })
  await page.setRequestInterception(true)
  page.on('request', request => {
    if (new URL(request.url()).pathname !== '/api/chat') return request.continue()
    return pending.then(() => request.respond({
      status: 200,
      contentType: 'text/plain',
      body: '**Race information**\n\n<span data-untrusted-html>Source content</span>\n\n![Embedded image](/example.png)',
    }))
  })

  try {
    await ask(page, 'Tell me about a race')
    await page.waitForFunction(() => document.querySelector('[role="status"]').textContent.includes('preparing a response'))
  } finally {
    sendReply()
  }
  await expectAnswer(page, 'Race information')
  await page.waitForFunction(() => document.querySelector('[role="status"]').textContent.trim() === '')
  assert.equal(await page.$('.message.assistant [data-untrusted-html]'), null)
  assert.equal(await page.$('.message.assistant .content img'), null)
})

test('the mobile composer fits within the viewport and shows keyboard focus', async t => {
  const page = await browser.newPage()
  t.after(() => page.close())
  await page.setViewport({ width: 360, height: 720, isMobile: true, hasTouch: true })
  await page.goto(url)
  await page.waitForSelector(inputSelector)

  const layout = await page.evaluate(selector => {
    const input = document.querySelector(selector)
    return {
      pageWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      inputBottom: input.getBoundingClientRect().bottom,
      viewportHeight: window.innerHeight,
      direction: getComputedStyle(document.querySelector('.chat-page')).flexDirection,
    }
  }, inputSelector)
  assert.equal(layout.direction, 'column')
  assert.ok(layout.pageWidth <= layout.viewportWidth)
  assert.ok(layout.inputBottom <= layout.viewportHeight)

  await page.keyboard.press('Tab')
  await page.focus(inputSelector)
  assert.equal(await page.$eval(inputSelector, element => getComputedStyle(element).outlineStyle), 'solid')
  assert.equal(await page.$eval(inputSelector, element => element.getAttribute('aria-label')), 'Ask a Formula 1 question')
  await ask(page, 'Tell me about Lewis Hamilton')
  await expectAnswer(page, 'Lewis Hamilton')
  assert.equal(await page.$eval('[role="log"]', element => element.getAttribute('aria-label')), 'Chat conversation')
})

test('saved chats and local ratings survive switching and reloading', async t => {
  const page = await openChat(t)
  await ask(page, 'Tell me about Lewis Hamilton')
  await expectAnswer(page, 'Lewis Hamilton')
  await page.click('[aria-label="Like message"]')
  await page.waitForSelector('[aria-label="Like message"][aria-pressed=true]')
  await page.click('.new')
  await page.waitForSelector('.starters')
  await page.click('.history-toggle')
  await page.click('.recent button:first-child')
  await expectAnswer(page, 'Lewis Hamilton')
  await page.reload()
  await page.waitForSelector('[aria-label="Like message"][aria-pressed=true]')
  await expectAnswer(page, 'Lewis Hamilton')
})
