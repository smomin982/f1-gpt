import { getF1RAGService } from '../lib/rag-service'
import { hasRetrievedAnswer, runDiagnostic } from './rag-diagnostics'

const testQueries = [
  "What is Formula 1?",
  "Tell me about Lewis Hamilton's career",
  "What is the Formula 1 Constructors' Championship?"
]

async function testRAGService() {
  console.log("🏎️ Testing F1 RAG Service...\n")

  try {
    const ragService = getF1RAGService()

    // Health check first
    console.log("Performing health check...")
    const isHealthy = await ragService.healthCheck()
    console.log(`Health check: ${isHealthy ? '✅ PASSED' : '❌ FAILED'}\n`)

    if (!isHealthy) {
      console.log("RAG service is not healthy. Please check your database connection and run 'npm run seed' first.")
      return false
    }

    let passed = true
    for (const [i, query] of testQueries.entries()) {
      console.log(`\n🔍 Testing Query ${i + 1}: "${query}"`)
      console.log("=" + "=".repeat(50))

      try {
        const startTime = Date.now()
        const response = await ragService.query(query)
        const endTime = Date.now()

        console.log(`⏱️  Response time: ${endTime - startTime}ms`)
        console.log(`🎯 Confidence: ${(response.confidence * 100).toFixed(1)}%`)
        console.log(`📄 Retrieved docs: ${response.retrievedDocs.length}`)
        console.log(`🔗 Sources: ${response.sources.length}`)
        console.log("\n📝 **Answer:**")
        console.log(response.answer)

        if (!hasRetrievedAnswer(response)) {
          console.error('❌ Query did not return a usable retrieved answer.')
          passed = false
        }
        
        if (response.sources.length > 0) {
          console.log("\n📚 **Sources:**")
          response.sources.forEach((source, index) => {
            console.log(`${index + 1}. ${source}`)
          })
        }

        // Show top retrieved document snippets for debugging
        if (response.retrievedDocs.length > 0) {
          console.log("\n🔍 **Top Retrieved Snippets:**")
          response.retrievedDocs.slice(0, 2).forEach((doc, index) => {
            console.log(`${index + 1}. [${doc.similarity.toFixed(3)}] ${doc.text.substring(0, 150)}...`)
          })
        }

      } catch (error) {
        console.error(`❌ Error testing query "${query}":`, error)
        passed = false
      }

      console.log("\n" + "-".repeat(60))
    }

    console.log(passed ? '\n✅ All sample queries passed.' : '\n❌ One or more sample queries failed.')
    return passed

  } catch (error) {
    console.error("❌ Failed to test RAG service:", error)
    return false
  }
}

// Run the test
if (require.main === module) {
  void runDiagnostic(testRAGService)
}

export { testRAGService }
