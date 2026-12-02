import { DataAPIClient, Db, Collection } from "@datastax/astra-db-ts";
import type { FeatureExtractionPipeline } from "@xenova/transformers";
import "dotenv/config";

interface RetrievedDocument {
  id: string;
  text: string;
  source: string;
  similarity: number;
}

interface RAGResponse {
  answer: string;
  sources: string[];
  confidence: number;
  retrievedDocs: RetrievedDocument[];
}

const sentenceSegmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
const questionWords = new Set(['about', 'from', 'have', 'tell', 'that', 'the', 'this', 'was', 'were', 'what', 'when', 'where', 'which', 'who', 'with']);

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[a-z0-9]+/g) ?? []);
}

function wordOverlap(first: Set<string>, second: Set<string>): number {
  const common = [...first].filter(word => second.has(word)).length;
  const total = first.size + second.size - common;
  return total ? common / total : 0;
}

function sourceUrl(source: string): string | null {
  try {
    const url = new URL(source);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function answerHeading(query: string): string {
  const lower = query.toLowerCase();
  if (/\b(driver|pilot|racer|hamilton|verstappen|leclerc|russell|norris|alonso)s?\b/.test(lower)) return '**F1 Driver Information**';
  if (/\b(team|constructor|mercedes|ferrari|red bull|mclaren|aston martin|alpine)s?\b/.test(lower)) return '**F1 Team Information**';
  if (/\b(race|circuit|track|monaco|silverstone|spa|monza)s?\b/.test(lower)) return '**F1 Race Information**';
  if (/\b(statistic|record|fastest|pole|win|point|standing)s?\b/.test(lower)) return '**F1 Statistics**';
  if (/\b(history|past|legend|classic|old|vintage|historical)s?\b/.test(lower)) return '**F1 History**';
  if (/\b(rule|regulation|technical|drs|kers|ers|penalty)s?\b/.test(lower)) return '**F1 Rules & Regulations**';
  return '**F1 Information**';
}

async function loadEmbeddingModel(): Promise<FeatureExtractionPipeline> {
  const { pipeline } = await import('@xenova/transformers');
  return pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
}

export class F1RAGService {
  private client: DataAPIClient;
  private db: Db;
  private embeddingModel: Promise<FeatureExtractionPipeline> | null = null;
  private collection: Collection | null = null;

  constructor(private readonly loadModel = loadEmbeddingModel) {
    const {
      ASTRA_DB_NAMESPACE,
      ASTRA_DB_COLLECTION,
      ASTRA_DB_API_ENDPOINT,
      ASTRA_DB_APPLICATION_TOKEN
    } = process.env;

    if (!ASTRA_DB_APPLICATION_TOKEN || !ASTRA_DB_API_ENDPOINT || !ASTRA_DB_COLLECTION) {
      throw new Error("Missing required environment variables for Astra DB");
    }

    this.client = new DataAPIClient(ASTRA_DB_APPLICATION_TOKEN);
    this.db = this.client.db(ASTRA_DB_API_ENDPOINT, { keyspace: ASTRA_DB_NAMESPACE });
  }

  private initializeEmbeddingModel() {
    if (!this.embeddingModel) {
      this.embeddingModel = this.loadModel().catch(error => {
        this.embeddingModel = null;
        throw error;
      });
    }
    return this.embeddingModel;
  }

  private async getCollection() {
    if (!this.collection) {
      this.collection = await this.db.collection(process.env.ASTRA_DB_COLLECTION!);
    }
    return this.collection;
  }

  private async generateEmbedding(text: string): Promise<number[]> {
    const model = await this.initializeEmbeddingModel();
    const output = await model(text, { pooling: 'mean', normalize: true });
    return Array.from(output.data);
  }

  private async performSemanticSearch(
    queryEmbedding: number[], 
    limit: number = 5
  ): Promise<RetrievedDocument[]> {
    try {
      const collection = await this.getCollection();
      
      const result = await collection.find(
        {},
        {
          sort: { $vector: queryEmbedding },
          limit: limit,
          includeSimilarity: true
        }
      );

      const docs: RetrievedDocument[] = [];
      for await (const doc of result) {
        docs.push({
          id: String(doc._id ?? `doc_${docs.length}`),
          text: typeof doc.text === 'string' ? doc.text : '',
          source: typeof doc.source === 'string' ? doc.source : '',
          similarity: typeof doc.$similarity === 'number' && Number.isFinite(doc.$similarity) ? doc.$similarity : 0,
        });
      }

      return docs;
    } catch (error) {
      console.error("Error performing semantic search:", error);
      throw new Error("Failed to retrieve documents from vector database");
    }
  }

  private generateContextualResponse(query: string, retrievedDocs: RetrievedDocument[]) {
    const terms = [...words(query)].filter(word => word.length > 2 && !questionWords.has(word));
    const candidates = retrievedDocs.flatMap(doc => {
      const source = sourceUrl(doc.source);
      if (doc.similarity <= 0.3 || !source) return [];

      return [...sentenceSegmenter.segment(doc.text)].flatMap(({ segment }) => {
        const text = segment.replace(/\s+/g, ' ').trim();
        if (text.length <= 20) return [];
        const tokens = words(text);
        const matches = terms.filter(word => tokens.has(word)).length;
        return [{ text, tokens, matches, source, similarity: doc.similarity }];
      });
    });
    candidates.sort((a, b) => b.matches - a.matches || b.similarity - a.similarity);

    const selected: typeof candidates = [];
    for (const candidate of candidates) {
      if (selected.some(excerpt => wordOverlap(excerpt.tokens, candidate.tokens) > 0.8)) continue;
      selected.push(candidate);
      if (selected.length === 5) break;
    }

    if (!selected.length) {
      return {
        answer: "I don't have enough relevant information in my F1 database to answer that question. Could you try rephrasing or asking about a different F1 topic?",
        sources: [],
        confidence: 0,
      };
    }

    const answer = `${answerHeading(query)}\n\n${selected.map(excerpt => excerpt.text).join('\n\n')}`;
    const sources = [...new Set(selected.map(excerpt => excerpt.source))];
    const confidence = Math.min(selected.reduce((total, excerpt) => total + excerpt.similarity, 0) / selected.length, 1);
    return { answer, sources, confidence };
  }

  public async query(userQuery: string): Promise<RAGResponse> {
    try {
      // Step 1: Generate embedding for the user query
      const queryEmbedding = await this.generateEmbedding(userQuery);
      console.log("Generated query embedding");

      // Step 2: Perform semantic search
      const retrievedDocs = await this.performSemanticSearch(queryEmbedding, 8);
      console.log(`Retrieved ${retrievedDocs.length} relevant documents`);

      if (retrievedDocs.length === 0) {
        return {
          answer: "I couldn't find any relevant F1 information for your query. Please try asking about F1 drivers, teams, races, or regulations.",
          sources: [],
          confidence: 0,
          retrievedDocs: []
        };
      }

      const { answer, sources, confidence } = this.generateContextualResponse(userQuery, retrievedDocs);

      return {
        answer,
        sources,
        confidence,
        retrievedDocs: retrievedDocs.slice(0, 5) // Return top 5 for debugging
      };

    } catch (error) {
      console.error("Error in RAG query processing:", error);
      throw new Error("Failed to process F1 query. Please try again.");
    }
  }

  // Health check method
  public async healthCheck(): Promise<boolean> {
    try {
      await this.initializeEmbeddingModel();
      const collection = await this.getCollection();
      const testResult = await collection.findOne({});
      return testResult !== null;
    } catch (error) {
      console.error("RAG service health check failed:", error);
      return false;
    }
  }
}

// Singleton instance
let ragServiceInstance: F1RAGService | null = null;

export const getF1RAGService = (): F1RAGService => {
  if (!ragServiceInstance) {
    ragServiceInstance = new F1RAGService();
  }
  return ragServiceInstance;
};

export type { RAGResponse, RetrievedDocument };
