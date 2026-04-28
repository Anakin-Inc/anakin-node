/**
 * @anakin-io/sdk — agentic search with structured output.
 *
 * Demonstrates the full multi-stage AI pipeline: prompt → web search →
 * content extraction → structured JSON matching a user-supplied schema.
 *
 * Costs ~10 credits per call. Takes 1–5 minutes.
 *
 * Run:
 *   ANAKIN_API_KEY=ak-... node examples/agentic-extraction.mjs
 */

import { Anakin } from '@anakin-io/sdk'
// If running from inside this repo before publishing, use:
// import { Anakin } from '../dist/index.js'

const SCHEMA = {
  type: 'object',
  properties: {
    tools: {
      type: 'array',
      description: 'Popular open-source HTTP libraries for TypeScript / Node',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          stars: { type: 'number' },
          primary_use_case: { type: 'string' },
        },
        required: ['name', 'primary_use_case'],
      },
    },
  },
  required: ['tools'],
}

async function main() {
  if (!process.env.ANAKIN_API_KEY) {
    throw new Error('Set ANAKIN_API_KEY in your environment first.')
  }
  const client = new Anakin({ pollTimeoutMs: 600_000 })

  const result = await client.agenticSearch(
    'List the top open-source HTTP libraries for TypeScript / Node ' +
      'with their GitHub star counts and what each is best at.',
    { schema: SCHEMA },
  )

  console.log(`status=${result.status}  duration_ms=${result.durationMs}`)
  if (result.generatedJson) {
    if (result.generatedJson.summary) {
      console.log('\nSummary:')
      console.log(result.generatedJson.summary)
    }
    if (result.generatedJson.structured_data) {
      console.log('\nStructured data:')
      console.log(JSON.stringify(result.generatedJson.structured_data, null, 2))
    }
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
