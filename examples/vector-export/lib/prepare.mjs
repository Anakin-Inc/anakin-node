import { Anakin } from '@anakin-io/sdk'
import { chunkText } from './chunk.mjs'

/**
 * Crawl a site with the Anakin SDK and chunk every page's markdown.
 *
 * Shared by every adapter — only the upsert call differs per vector DB.
 *
 * @param {string} url
 * @param {{ anakinApiKey: string, maxPages?: number, maxChars?: number, overlapChars?: number }} options
 * @returns {Promise<{ id: string, text: string, sourceUrl: string }[]>}
 */
export async function crawlAndChunk(url, options) {
  const { anakinApiKey, maxPages = 20, maxChars, overlapChars } = options
  const client = new Anakin({ apiKey: anakinApiKey })

  const result = await client.crawl(url, {
    formats: ['markdown'],
    maxPages,
  })

  const records = []
  for (const page of result.pages) {
    if (page.status !== 'completed' || !page.markdown) continue
    const chunks = chunkText(page.markdown, { maxChars, overlapChars })
    chunks.forEach((text, i) => {
      records.push({
        id: `${page.url}#${i}`,
        text,
        sourceUrl: page.url,
      })
    })
  }
  return records
}
