/**
 * Embed text chunks via OpenAI's embeddings API.
 *
 * Any embedding provider works here — this uses OpenAI because it's the
 * most universally available default, not because it's required. Swap this
 * file for a different provider's REST call and every adapter (Pinecone,
 * Qdrant, Milvus) keeps working unchanged, since they only depend on
 * `embedTexts`'s return shape (an array of number[] in the same order as
 * the input texts).
 *
 * @param {string[]} texts
 * @param {{ apiKey: string, model?: string }} options
 * @returns {Promise<number[][]>}
 */
export async function embedTexts(texts, options) {
  const { apiKey, model = 'text-embedding-3-small' } = options
  if (!apiKey) throw new Error('embedTexts: apiKey is required')
  if (texts.length === 0) return []

  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model, input: texts }),
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`OpenAI embeddings request failed (${res.status}): ${body}`)
  }

  const json = await res.json()
  // OpenAI returns embeddings in the same order as the input array, each
  // tagged with its `index` — sort defensively rather than trust order.
  return json.data
    .sort((a, b) => a.index - b.index)
    .map((item) => item.embedding)
}
