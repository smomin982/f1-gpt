# F1GPT

F1GPT is a Formula 1 chat app built with Next.js, React, and TypeScript. It answers questions using excerpts from an Astra DB knowledge base. Demo mode uses bundled F1 replies and runs without database credentials.

## Get started

Use Node.js 22 LTS and npm.

```sh
npm ci --legacy-peer-deps
npm run dev
```

Open `http://localhost:3000`. The install flag works around a peer dependency conflict in the LangChain dependency tree.

For a production build, run `npm run build` followed by `npm start`. Archivo and Barlow Condensed are served locally from Fontsource packages.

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

## Season chat and optional synthesis

Race times and standings use the same OpenF1 feed and dated fallback as the dashboard. The browser sends its time zone and up to five recent user questions from the active chat. Questions are never included in OpenF1 requests.

For optional language-model summaries of sourced Astra results, set F1GPT_COMPLETIONS_URL to a full Chat Completions compatible endpoint (HTTPS or loopback HTTP) and F1GPT_MODEL to its model name. F1GPT_MODEL_KEY is an optional server-side bearer token. Configure a trusted endpoint only. Enabling this sends up to five user questions and the extracted evidence to that provider. If disabled or unavailable, chat returns the original excerpts. Standings and schedules use direct calculations.

## Race weekends and simulations

Open /season/weekend for the next event or choose a round on /season/races. Session times use the browser time zone. Schedule status uses planned start and end times, without timing telemetry. The saved OpenF1 schedules cover 2026 and 2027 as retrieved on 11 December 2026.

The map slider follows approximate distance along a projected polyline, not a measured car position. Track geometry is adapted from [Tomislav Bacinger’s f1-circuits](https://github.com/bacinger/f1-circuits) under the [MIT license](public/circuits-license.txt).

Open /season/simulator to replay the latest race, extend the standings, or start from zero. Scenarios last until the page is left or reset. The [full-distance race and sprint points](https://www.formula1.com/en/latest/article/the-beginners-guide-to-the-formula-1-weekend.5RFZzGXNhEi9AEuMXwo987) are applied without penalties or countback. All listed drivers are selectable, including substitutes. The simulator does not enforce real-world entry lists.

## Qwen research assistant

Create a [Groq key](https://console.groq.com/keys) and set F1GPT_GROQ_KEY in .env.local. Restart Next.js after changing it. The default model is qwen/qwen3.8-27b. F1GPT_GROQ_MODEL overrides the model. Keep the key server-side and restrict public usage to protect free-tier quotas.

When enabled, Groq receives the last three questions, up to 350 characters of the previous answer and requested tool results. For simplification requests, Groq receives up to 900 characters of the previous answer without a new lookup. For regular questions it selects from driver_results, standings, calendar and race_result. The server executes only these tools, with up to four tool calls per turn. Formula 1 results pages supply historical records. OpenF1 supplies recent classification, schedule and standings data. External race sources receive only lookups, not conversation text.

Driver comparisons support up to three drivers across ten consecutive seasons per call. Head-to-head counts races with numeric finishes for both drivers. Tables, totals, charts and source URLs come from the server's data. Generated commentary is filtered for unsupported numbers but can still misinterpret evidence. Results pages can change format. Missing data is marked, and the app can fall back to saved 2021–26 statistics and the dashboard during outages. Without a Groq key it uses local routing and optional Astra retrieval.
