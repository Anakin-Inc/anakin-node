#!/usr/bin/env node
/**
 * Crawl a site with Anakin, embed the content, and upsert it into Qdrant.
 *
 * Usage:
 *   ANAKIN_API_KEY=ak-... OPENAI_API_KEY=sk-... \
 *   QDRANT_URL=https://xyz.cloud.qdrant.io:6333 QDRANT_API_KEY=... \
 *   QDRANT_COLLECTION=my-collection \
 *   node qdrant.mjs https://docs.example.com
 *
 * Prerequisite: the collection must exist with vector size 1536 (matching
 * text-embedding-3-small) — create one first:
 *   PUT {QDRANT_URL}/collections/{QDRANT_COLLECTION}
 *   { "vectors": { "size": 1536, "distance": "Cosine" } }
 */

import { crawlAndChunk } from './lib/prepare.mjs'
import { embedTexts } from './lib/embed.mjs'
import { deterministicUuid } from './lib/deterministic-id.mjs'

const BATCH_SIZE = 100

async function upsertBatch(qdrantUrl, apiKey, collection, points) {
  const res = await fetch(`${qdrantUrl}/collections/${collection}/points`, {
    method: 'PUT',
    headers: {
      ...(apiKey ? { 'api-key': apiKey } : {}),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ points }),
  })
  if (!res.ok) {
    throw new Error(`Qdrant upsert failed (${res.status}): ${await res.text()}`)
  }
}

async function main() {
  const url = process.argv[2]
  if (!url) {
    console.error('Usage: node qdrant.mjs <url>')
    process.exit(1)
  }

  const anakinApiKey = requireEnv('ANAKIN_API_KEY')
  const openaiApiKey = requireEnv('OPENAI_API_KEY')
  const qdrantUrl = requireEnv('QDRANT_URL').replace(/\/$/, '')
  const collection = requireEnv('QDRANT_COLLECTION')
  const qdrantApiKey = process.env.QDRANT_API_KEY // optional for self-hosted, open instances

  console.log(`Crawling ${url}...`)
  const records = await crawlAndChunk(url, { anakinApiKey })
  console.log(`${records.length} chunks to embed and upsert.`)
  if (records.length === 0) return

  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    const batch = records.slice(i, i + BATCH_SIZE)
    const embeddings = await embedTexts(
      batch.map((r) => r.text),
      { apiKey: openaiApiKey },
    )
    const points = batch.map((record, j) => ({
      // Deterministic from the chunk's natural key (url#index), not a
      // counter — re-running against the same page overwrites the same
      // points instead of accumulating duplicates on every run.
      id: deterministicUuid(record.id),
      vector: embeddings[j],
      payload: { text: record.text, source_url: record.sourceUrl },
    }))
    await upsertBatch(qdrantUrl, qdrantApiKey, collection, points)
    console.log(`Upserted ${Math.min(i + BATCH_SIZE, records.length)}/${records.length}`)
  }

  console.log('Done.')
}

function requireEnv(name) {
  const value = process.env[name]
  if (!value) {
    console.error(`Missing required env var: ${name}`)
    process.exit(1)
  }
  return value
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
