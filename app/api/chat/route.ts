import type { NextRequest } from 'next/server'
import { MAX_CHAT_BODY_BYTES, MAX_CHAT_QUESTION_LENGTH } from '../../../lib/chat-limits'
import { getF1DemoAnswer } from '../../../lib/demo-response'

function demoReply(question: string, reason: string): Response {
  const note = "**Demo mode** · " + reason + " Historical examples are shown below. Live standings and schedules are unavailable in demo mode.";
  return new Response(note + "\n\n" + getF1DemoAnswer(question), { headers: { "Content-Type": "text/plain" } });
}

async function readUserMessage(request: NextRequest): Promise<string | Response> {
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
  return message.content.trim()
}

export async function POST(request: NextRequest) {
  try {
    const userMessage = await readUserMessage(request)
    if (userMessage instanceof Response) return userMessage

    // Check if environment variables are configured
    const requiredEnvVars = [
      'ASTRA_DB_API_ENDPOINT',
      'ASTRA_DB_APPLICATION_TOKEN',
      'ASTRA_DB_COLLECTION'
    ]
    
    const missingVars = requiredEnvVars.filter(varName => !process.env[varName])
    
    if (missingVars.length > 0) {
      console.log(`Missing environment variables: ${missingVars.join(', ')} - Using demo mode`)
      
      return demoReply(userMessage, 'The F1 knowledge base is unconfigured.')
    }

    try {
      // Try to use full RAG service if available
      const { getF1RAGService } = await import('../../../lib/rag-service')
      const ragService = getF1RAGService()

      const ragResponse = await ragService.query(userMessage)
      if (ragResponse.retrievedDocs.length === 0) {
        console.log("Database not ready - using demo mode")
        return demoReply(userMessage, 'The F1 knowledge base has no indexed matches.')
      }

      let formattedResponse = ragResponse.answer

      if (ragResponse.sources.length > 0) {
        const links = ragResponse.sources.map((source, index) => `${index + 1}. ${source}`)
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
      return demoReply(userMessage, 'The F1 knowledge base is temporarily unavailable.')
    }

  } catch (error) {
    console.error('Chat API error:', error)
    return new Response(
      'Sorry, I encountered an unexpected error. Please try again.',
      { status: 500 }
    )
  }
}
