#!/usr/bin/env node
/**
 * Crawl a site with Anakin, embed the content, and upsert it into Pinecone.
 *
 * Usage:
 *   ANAKIN_API_KEY=ak-... OPENAI_API_KEY=sk-... \
 *   PINECONE_API_KEY=... PINECONE_INDEX_HOST=example-index-xxxx.svc.us-east1-gcp.pinecone.io \
 *   node pinecone.mjs https://docs.example.com
 *
 * Prerequisite: a Pinecone index must already exist with dimension 1536
 * (matching text-embedding-3-small) — create one first via
 *   POST https://api.pinecone.io/indexes
 * with header `Api-Key` and body:
 *   { "name": "...", "dimension": 1536, "metric": "cosine",
 *     "spec": { "serverless": { "cloud": "aws", "region": "us-east-1" } } }
 * The response's `host` field is PINECONE_INDEX_HOST below — Pinecone's
 * data-plane API is per-index, there's no single fixed base URL.
 */

import { crawlAndChunk } from './lib/prepare.mjs'
import { embedTexts } from './lib/embed.mjs'

const PINECONE_API_VERSION = '2025-10'
const BATCH_SIZE = 100 // Pinecone allows up to 1000/request; keep well under.

async function upsertBatch(indexHost, apiKey, vectors, namespace) {
  const res = await fetch(`https://${indexHost}/vectors/upsert`, {
    method: 'POST',
    headers: {
      'Api-Key': apiKey,
      'Content-Type': 'application/json',
      'X-Pinecone-Api-Version': PINECONE_API_VERSION,
    },
    body: JSON.stringify({ vectors, namespace }),
  })
  if (!res.ok) {
    throw new Error(`Pinecone upsert failed (${res.status}): ${await res.text()}`)
  }
}

async function main() {
  const url = process.argv[2]
  if (!url) {
    console.error('Usage: node pinecone.mjs <url>')
    process.exit(1)
  }

  const anakinApiKey = requireEnv('ANAKIN_API_KEY')
  const openaiApiKey = requireEnv('OPENAI_API_KEY')
  const pineconeApiKey = requireEnv('PINECONE_API_KEY')
  const indexHost = requireEnv('PINECONE_INDEX_HOST')
  const namespace = process.env.PINECONE_NAMESPACE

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
    const vectors = batch.map((record, j) => ({
      id: record.id,
      values: embeddings[j],
      metadata: { text: record.text, source_url: record.sourceUrl },
    }))
    await upsertBatch(indexHost, pineconeApiKey, vectors, namespace)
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
