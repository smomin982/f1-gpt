import type { RAGResponse } from '../lib/rag-service'

export function hasRetrievedAnswer(response: RAGResponse): boolean {
  return Boolean(response.answer.trim() && response.retrievedDocs.length && response.sources.length && response.confidence > 0.1)
}

export async function runDiagnostic(check: () => Promise<boolean>) {
  try {
    if (!await check()) process.exitCode = 1
  } catch (error) {
    console.error(error)
    process.exitCode = 1
  }
}
