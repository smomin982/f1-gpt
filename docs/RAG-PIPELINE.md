# F1GPT retrieval pipeline

## Request flow

1. The chat page posts the latest user question to `/api/chat`.
2. Xenova Transformers embeds the question locally using `all-MiniLM-L6-v2` with mean pooling and normalization.
3. Astra DB returns up to eight vector matches. The service filters weak matches, ranks sentences by keyword overlap and similarity, then selects up to five distinct excerpts.
4. The route returns a formatted reply as plain text with the full URLs for those excerpts. Missing credentials, an empty collection, or a dependency error trigger a clearly labeled historical demo response.

The embedding model runs locally after its model files become available. Ingestion and search use the same model and 384-dimensional vectors. The seeder creates new collections with dot-product similarity.

## Configure Astra DB

Add these values to a local `.env` file.

```dotenv
ASTRA_DB_API_ENDPOINT=https://your-database-endpoint
ASTRA_DB_APPLICATION_TOKEN=your-astra-token
ASTRA_DB_COLLECTION=f1_knowledge
ASTRA_DB_NAMESPACE=default_keyspace
```

The namespace is optional. Start the Next.js app after setting the variables.

## Seed or rebuild the collection

```sh
npm run seed
```

Puppeteer opens the 11 URLs in `scripts/loadDB.ts` and extracts the main page text with navigation, forms, and other boilerplate removed. LangChain makes chunks up to 512 characters with 100 characters of overlap. The seeder upserts chunks by source URL and position. Records from older seeders and surplus chunks from pages that have shrunk remain until a full rebuild.

```sh
npm run seed -- --rebuild f1_knowledge_v2
```

Choose a fresh collection name. The rebuild writes to the replacement and verifies a stored chunk from each source. After it reports success, set `ASTRA_DB_COLLECTION` to the replacement and restart the app. The old collection remains available for rollback. If a rebuild fails, keep the current collection configured and choose a fresh replacement name for the next attempt.

## Check retrieval

```sh
npm run validate-rag
npm run test-rag
```

The validator checks configuration, collection health, and a sample question. The test script runs several sample retrieval queries and prints their timings, sources, and excerpts. Both return a nonzero exit status for missing configuration, an unhealthy collection, or an unusable answer.

Use `npm test` for automated tests that run without Astra credentials. The browser tests force demo mode and start a local Next.js server.

## Chat API

```http
POST /api/chat
Content-Type: application/json

{"messages":[{"role":"user","content":"What is Formula 1?"}]}
```

The route uses the final message, which must have role `user` and nonblank text. Questions are limited to 2,000 characters and the whole request to 64 KiB. Invalid requests return HTTP 400, and oversized bodies return HTTP 413. Successful replies use `text/plain`.
