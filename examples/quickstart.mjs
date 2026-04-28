/**
 * @anakin-io/sdk — quickstart.
 *
 * Five copy-paste-able recipes:
 * 1. Scrape a single page to markdown
 * 2. Discover all URLs on a site (map)
 * 3. Crawl a site and gather markdown
 * 4. AI-powered web search
 * 5. Run a pre-built Wire action
 *
 * Run:
 *   npm install @anakin-io/sdk
 *   ANAKIN_API_KEY=ak-... node examples/quickstart.mjs
 */

import { Anakin } from '@anakin-io/sdk'
// If running from inside this repo before publishing, use:
// import { Anakin } from '../dist/index.js'

async function exampleScrape(client) {
  // 1. Scrape a single page to markdown.
  const doc = await client.scrape('https://example.com', { formats: ['markdown'] })
  console.log(`\n--- ${doc.url} (${doc.durationMs} ms, cached=${doc.cached}) ---`)
  console.log((doc.markdown ?? '').slice(0, 300), '...')
}

async function exampleMap(client) {
  // 2. Discover all URLs on a site.
  const sitemap = await client.map('https://docs.python.org/3/', { limit: 50, depth: 2 })
  console.log(`\n--- ${sitemap.url} ---`)
  console.log(`Found ${sitemap.totalLinks} URLs. First 5:`)
  for (const link of sitemap.links.slice(0, 5)) console.log(`  ${link}`)
}

async function exampleCrawl(client) {
  // 3. Crawl a site and gather markdown for every page.
  const result = await client.crawl('https://example.com', { maxPages: 5, depth: 2 })
  console.log(`\n--- ${result.url} (${result.durationMs} ms) ---`)
  console.log(`Crawled ${result.completedPages}/${result.totalPages} pages`)
  for (const page of result.pages) {
    if (page.status === 'completed') {
      console.log(`  ✓ ${page.url}  (${(page.markdown ?? '').length} chars markdown)`)
    } else {
      console.log(`  ✗ ${page.url}  failed: ${page.error}`)
    }
  }
}

async function exampleSearch(client) {
  // 4. AI-powered web search (synchronous, 3 credits).
  const result = await client.search('best practices for typescript http clients', { limit: 3 })
  console.log(`\n--- search (${result.results.length} results) ---`)
  for (const r of result.results) {
    console.log(`  • ${r.title}`)
    console.log(`    ${r.url}`)
  }
}

async function exampleWire(client) {
  // 5. Run a Wire action.
  // Find action IDs in the Wire dashboard at https://anakin.io/holocron.
  // Replace actionId and params with real values from a connected account.
  //
  // const result = await client.wire('li_profile_scrape', {
  //   profile_url: 'https://www.linkedin.com/in/example',
  // })
  // console.log(`\n--- wire (status=${result.status}, credits=${result.creditsUsed}) ---`)
  // console.log(result.data)
  console.log('\n--- wire ---')
  console.log('(skipped — uncomment in source and provide a valid action_id)')
}

async function main() {
  if (!process.env.ANAKIN_API_KEY) {
    throw new Error('Set ANAKIN_API_KEY in your environment first.')
  }
  const client = new Anakin()
  await exampleScrape(client)
  await exampleMap(client)
  await exampleCrawl(client)
  await exampleSearch(client)
  await exampleWire(client)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
