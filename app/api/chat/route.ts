import type { NextRequest } from 'next/server'
import { MAX_CHAT_BODY_BYTES, MAX_CHAT_QUESTION_LENGTH } from '../../../lib/chat-limits'
import { getF1DemoAnswer } from '../../../lib/demo-response'

import { answerSeason, seasonIntent } from '../../../lib/assistant'
import { analyze } from '../../../lib/analyst'
import { synthesize } from '../../../lib/synthesize'
import { historyAnswer } from '../../../lib/history'
import { loadSeason } from '../../../lib/load-season'

async function fallbackReply(questions: string[], limited=false) {
  const answer = getF1DemoAnswer(questions.at(-1)!)
  const note = limited ? 'Groq rate limit reached · Try again shortly' : process.env.F1GPT_GROQ_KEY?.trim() ? 'Using built-in answers. No verified AI response was available.' : 'Built-in answers'
  return new Response(answer + '\n\n*' + note + '*', { headers: { 'Content-Type': 'text/plain' } })
}

async function readUserMessage(request: NextRequest): Promise<{ questions: string[], timeZone: string, priorAnswer:string } | Response> {
  const invalidQuestion = 'Please provide a question about Formula 1.'
  if (!request.body) return new Response(invalidQuestion, { status: 400 })

  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let body = ''
  let bytes = 0
  let payload: unknown
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > MAX_CHAT_BODY_BYTES) {
        void reader.cancel().catch(() => {})
        return new Response('Chat request is too large.', { status: 413 })
      }
      body += decoder.decode(value, { stream: true })
    }
    payload = JSON.parse(body + decoder.decode())
  } catch {
    return new Response('Expected a JSON chat request.', { status: 400 })
  } finally {
    reader.releaseLock()
  }

  if (!payload || typeof payload !== 'object' || !('messages' in payload) || !Array.isArray(payload.messages)) {
    return new Response(invalidQuestion, { status: 400 })
  }
  const message: unknown = payload.messages.at(-1)
  if (!message || typeof message !== 'object' || !('role' in message) || message.role !== 'user'
      || !('content' in message) || typeof message.content !== 'string' || !message.content.trim()) {
    return new Response(invalidQuestion, { status: 400 })
  }
  if (message.content.length > MAX_CHAT_QUESTION_LENGTH) {
    return new Response(`Questions must be ${MAX_CHAT_QUESTION_LENGTH} characters or fewer.`, { status: 400 })
  }
  const questions = payload.messages.slice(-5)
    .filter(m => m?.role === 'user' && typeof m.content === 'string' && m.content.length <= MAX_CHAT_QUESTION_LENGTH)
    .map(m => m.content.trim())
  let timeZone = 'UTC'
  if ('timeZone' in payload && typeof payload.timeZone === 'string') {
    try { timeZone = Intl.DateTimeFormat('en', { timeZone: payload.timeZone }).resolvedOptions().timeZone }
    catch { /* Keep UTC for unknown zones. */ }
  }
  const priorAnswer = 'priorAnswer' in payload && typeof payload.priorAnswer === 'string' ? payload.priorAnswer.slice(0,900) : ''
  return { questions, timeZone, priorAnswer }
}

export async function POST(request: NextRequest) {
  try {
    const input = await readUserMessage(request)
    if (input instanceof Response) return input
    const userMessage = input.questions.at(-1)!
    const analysis = await analyze(input.questions, input.timeZone, input.priorAnswer)
    const limited = analysis === 'RATE_LIMIT'
    if (analysis && !limited) return new Response(analysis, {headers:{'Content-Type':'text/plain'}})
    const history = historyAnswer(input.questions)
    if (history) return new Response(history+'\n\n*Saved Formula 1 results · 11 Dec 2026*', { headers: { 'Content-Type': 'text/plain' } })
    if (seasonIntent(userMessage)) {
      const result = await loadSeason()
      const answer = answerSeason(input.questions, result, Date.now(), input.timeZone)
      if (answer) return new Response(answer, { headers: { 'Content-Type': 'text/plain' } })
    }

    // Check if environment variables are configured
    const requiredEnvVars = [
      'ASTRA_DB_API_ENDPOINT',
      'ASTRA_DB_APPLICATION_TOKEN',
      'ASTRA_DB_COLLECTION'
    ]
    
    const missingVars = requiredEnvVars.filter(varName => !process.env[varName])
    
    if (missingVars.length > 0) {
      
      return fallbackReply(input.questions,limited)
    }

    try {
      // Try to use full RAG service if available
      const { getF1RAGService } = await import('../../../lib/rag-service')
      const ragService = getF1RAGService()

      const prior = input.questions.at(-2)
      const query = prior && /\b(he|him|his|they|their|it|that|those|them)\b/i.test(userMessage)
        ? prior.slice(0,300) + ' ' + userMessage : userMessage
      const ragResponse = await ragService.query(query)
      if (ragResponse.retrievedDocs.length === 0) {
        console.log("Database not ready - using demo mode")
        return fallbackReply(input.questions,limited)
      }

      let formattedResponse = ragResponse.sources.length
        ? await synthesize(input.questions, ragResponse.answer) : ragResponse.answer

      if (ragResponse.sources.length > 0) {
        const links = ragResponse.sources.map((source, index) => `${index + 1}. <${source}>`)
        formattedResponse += `\n\n**Sources**\n\n${links.join('\n')}`
      }

      if (process.env.NODE_ENV === 'development') {
        formattedResponse += `\n\n*Retrieval score ${ragResponse.confidence.toFixed(2)}*`
      }

      return new Response(formattedResponse, {
        headers: { 'Content-Type': 'text/plain' },
      })

    } catch (ragError) {
      console.error('RAG service error, falling back to demo mode:', ragError)
      return fallbackReply(input.questions,limited)
    }

  } catch (error) {
    console.error('Chat API error:', error)
    return new Response(
      'Sorry, I encountered an unexpected error. Please try again.',
      { status: 500 }
    )
  }
}
