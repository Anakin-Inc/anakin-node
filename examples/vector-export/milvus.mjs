#!/usr/bin/env node
/**
 * Crawl a site with Anakin, embed the content, and upsert it into Milvus
 * (self-hosted with the v2 HTTP gateway, or Zilliz Cloud).
 *
 * Usage:
 *   ANAKIN_API_KEY=ak-... OPENAI_API_KEY=sk-... \
 *   MILVUS_URL=https://your-cluster.zillizcloud.com MILVUS_TOKEN=... \
 *   MILVUS_COLLECTION=chunks \
 *   node milvus.mjs https://docs.example.com
 *
 * Prerequisite: the collection must exist with dimension 1536 (matching
 * text-embedding-3-small), dynamic field enabled (default when created via
 * the shorthand below) so `text`/`source_url` don't need declaring upfront:
 *   POST {MILVUS_URL}/v2/vectordb/collections/create
 *   { "collectionName": "chunks", "dimension": 1536, "metricType": "COSINE" }
 *
 * MILVUS_TOKEN is a Zilliz Cloud API key (`Bearer <key>`) or, for
 * self-hosted Milvus with RBAC, `Bearer <username>:<password>` — check your
 * cluster's auth docs, the header shape differs between the two.
 */

import { crawlAndChunk } from './lib/prepare.mjs'
import { embedTexts } from './lib/embed.mjs'
import { deterministicInt64 } from './lib/deterministic-id.mjs'

const BATCH_SIZE = 100

async function upsertBatch(milvusUrl, token, collectionName, data) {
  const res = await fetch(`${milvusUrl}/v2/vectordb/entities/upsert`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ collectionName, data }),
  })
  if (!res.ok) {
    throw new Error(`Milvus upsert failed (${res.status}): ${await res.text()}`)
  }
}

async function main() {
  const url = process.argv[2]
  if (!url) {
    console.error('Usage: node milvus.mjs <url>')
    process.exit(1)
  }

  const anakinApiKey = requireEnv('ANAKIN_API_KEY')
  const openaiApiKey = requireEnv('OPENAI_API_KEY')
  const milvusUrl = requireEnv('MILVUS_URL').replace(/\/$/, '')
  const milvusToken = requireEnv('MILVUS_TOKEN')
  const collectionName = requireEnv('MILVUS_COLLECTION')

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
    const data = batch.map((record, j) => ({
      // Deterministic from the chunk's natural key, same reasoning as the
      // Qdrant adapter's deterministicUuid — re-running against the same
      // page overwrites the same rows instead of accumulating duplicates.
      id: deterministicInt64(record.id),
      vector: embeddings[j],
      text: record.text,
      source_url: record.sourceUrl,
    }))
    await upsertBatch(milvusUrl, milvusToken, collectionName, data)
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
