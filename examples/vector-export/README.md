# Vector DB export

Crawl a site with Anakin, embed the content, and upsert it into a vector
database — for building a RAG corpus from scraped web data. One shared
pipeline (`lib/`), three thin per-database adapters.

```
lib/chunk.mjs             paragraph-aware text chunking (pure function, tested)
lib/embed.mjs              OpenAI embeddings call (swap for any provider)
lib/deterministic-id.mjs   stable IDs so re-running an export upserts, not duplicates
lib/prepare.mjs            crawlAndChunk() — the Anakin SDK crawl + chunk step, shared by all three
pinecone.mjs               crawlAndChunk → embed → Pinecone upsert
qdrant.mjs                 crawlAndChunk → embed → Qdrant upsert
milvus.mjs                 crawlAndChunk → embed → Milvus / Zilliz Cloud upsert
```

Only the upsert call differs per database — the crawl, chunk, and embed
steps are written once in `lib/` and shared.

## Install

```
npm install @anakin-io/sdk
```

No vector-DB SDK dependency for any of the three — each adapter talks to
its database's REST API directly via `fetch`, so there's nothing extra to
install per backend.

## Run

```
ANAKIN_API_KEY=ak-... OPENAI_API_KEY=sk-... \
PINECONE_API_KEY=... PINECONE_INDEX_HOST=... \
node pinecone.mjs https://docs.example.com
```

See the header comment in `pinecone.mjs` / `qdrant.mjs` / `milvus.mjs` for
that database's required env vars and the one-time index/collection setup
call it expects to already exist.

## Why chunk IDs are deterministic, not random

Every adapter derives each chunk's vector-DB ID from its natural key
(`${page.url}#${chunkIndex}`) rather than a random UUID or incrementing
counter — `deterministic-id.mjs` hashes that key into a stable UUID (Qdrant)
or int64 (Milvus); Pinecone accepts the string key directly. Re-running an
export against a page that's already indexed overwrites the same rows
instead of accumulating duplicates every run.

## Tests

The chunking and ID logic are pure functions with real unit tests, run with
Node's built-in test runner (no extra dev dependency):

```
node --test examples/vector-export/lib/*.test.mjs
```

The embed/upsert HTTP calls aren't unit tested here — they need live
credentials for OpenAI and the target vector DB, so they're exercised
end-to-end by actually running an adapter script rather than mocked.

## Swapping the embedding provider

`lib/embed.mjs` is one function, `embedTexts(texts, options) -> number[][]`.
Replace its body with a call to any other embeddings API and every adapter
keeps working unchanged — they only depend on that return shape. Note the
dimension must then match what you created the index/collection with
(1536 for `text-embedding-3-small`, the default here).
