# F1GPT

F1GPT is a Formula 1 chat app built with Next.js, React, and TypeScript. It answers questions using excerpts from an Astra DB knowledge base. Demo mode uses bundled F1 replies and runs without database credentials.

## Get started

Use Node.js 22 LTS and npm.

```sh
npm ci --legacy-peer-deps
npm run dev
```

Open `http://localhost:3000`. The install flag works around a peer dependency conflict in the LangChain dependency tree.

For a production build, run `npm run build` followed by `npm start`. The build fetches the Orbitron font through Next.js.

## Enable retrieval

Create a vector database in Astra DB and put its connection details in a local `.env` file.

```dotenv
ASTRA_DB_API_ENDPOINT=https://your-database-endpoint
ASTRA_DB_APPLICATION_TOKEN=your-astra-token
ASTRA_DB_COLLECTION=f1_knowledge
ASTRA_DB_NAMESPACE=default_keyspace
```

`ASTRA_DB_NAMESPACE` is optional. Run `npm run seed` to create or update the collection. The first embedding run may download the MiniLM model files. Puppeteer also needs Chrome or a compatible browser for ingestion.

The ingestion script opens a fixed list of F1 pages with Puppeteer, splits their text with LangChain, and stores 384-dimensional vectors. Chat retrieves similar chunks and assembles an extractive reply with source attribution. See the [pipeline guide](docs/RAG-PIPELINE.md) for collection rebuilds and diagnostics.

## Checks

```sh
npm run lint
npm test
npm run test:chat
```

`npm test` runs the automated suite, including the Puppeteer chat tests. If Chromium was unavailable during installation, set `PUPPETEER_EXECUTABLE_PATH` to a compatible browser executable. Set `F1GPT_TEST_PRODUCTION=1` after building to run the browser tests against `next start`.

`npm run validate-rag` and `npm run test-rag` are separate checks for a configured, seeded Astra collection. They report a failing process status if their checks fail.

## Repository layout

| Path | Purpose |
| --- | --- |
| `app/` | Chat page, global CSS, prompt suggestions, and `/api/chat` |
| `lib/` | Embedding, vector retrieval, and chat limits |
| `scripts/` | Database seeding and retrieval diagnostics |
| `tests/` | Automated unit and browser tests |

## Contributing

Open an issue for bugs or submit a pull request. Run the checks above with your changes.

F1GPT is an MIT-licensed project by [Saad Momin](https://github.com/smomin982).
