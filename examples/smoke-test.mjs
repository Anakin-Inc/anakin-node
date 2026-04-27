/**
 * Smoke test — runs the public methods against the real api.anakin.io.
 *
 * Usage:
 *   ANAKIN_API_KEY=ak-... node examples/smoke-test.mjs
 *
 * Imports the built dist/, so run `npm run build` first.
 */

import { Anakin } from '../dist/index.js'

function banner(msg) {
  console.log(`\n=== ${msg} ===`)
}

async function main() {
  if (!process.env.ANAKIN_API_KEY) {
    console.error('ANAKIN_API_KEY not set')
    process.exit(2)
  }

  const client = new Anakin()

  // 1. scrape
  banner('scrape https://example.com (markdown)')
  const t1 = Date.now()
  const doc = await client.scrape('https://example.com', { formats: ['markdown'] })
  console.log(
    `  status=${doc.status}  cached=${doc.cached}  duration_ms=${doc.durationMs}  wall=${
      Date.now() - t1
    }ms`,
  )
  console.log(`  markdown[:80]=${JSON.stringify((doc.markdown ?? '').slice(0, 80))}`)
  if (doc.status !== 'completed') throw new Error(`expected completed, got ${doc.status}`)

  // 2. map
  banner('map https://example.com (limit=10)')
  const t2 = Date.now()
  const sitemap = await client.map('https://example.com', { limit: 10, depth: 1 })
  console.log(
    `  total_links=${sitemap.totalLinks}  links=${sitemap.links.length}  wall=${
      Date.now() - t2
    }ms`,
  )

  // 3. crawl
  banner('crawl https://example.com (max_pages=2)')
  const t3 = Date.now()
  const crawl = await client.crawl('https://example.com', { maxPages: 2, depth: 1 })
  console.log(
    `  total_pages=${crawl.totalPages}  completed=${crawl.completedPages}  wall=${
      Date.now() - t3
    }ms`,
  )
  for (const [i, p] of crawl.pages.slice(0, 3).entries()) {
    console.log(`  page[${i}] status=${p.status} url=${p.url} markdown_len=${p.markdown?.length ?? 0}`)
  }

  // 4. countries (static)
  banner('countries() (static)')
  const countries = client.countries()
  console.log(
    `  total=${countries.length}  first 5=${JSON.stringify(countries.slice(0, 5).map((c) => c.code))}`,
  )

  // 5. sessions.list
  banner('sessions.list()')
  const sessions = await client.sessions.list()
  console.log(`  total_sessions=${sessions.length}`)

  // 6. search
  banner("search('python sdk best practices', limit=3)")
  const t6 = Date.now()
  const sResult = await client.search('python sdk best practices', { limit: 3 })
  console.log(
    `  id=${sResult.id}  results=${sResult.results.length}  wall=${Date.now() - t6}ms`,
  )
  for (const [i, r] of sResult.results.slice(0, 3).entries()) {
    console.log(`  [${i}] ${(r.title ?? '').slice(0, 50)}  ${r.url}`)
  }

  banner('ALL GOOD ✓')
}

main().catch((err) => {
  console.error('SMOKE FAILED:', err)
  process.exit(1)
})
