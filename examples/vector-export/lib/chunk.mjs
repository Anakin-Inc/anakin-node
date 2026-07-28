/**
 * Split text into overlapping chunks on paragraph boundaries where possible.
 *
 * Shared by every vector-export adapter (Pinecone, Qdrant, Milvus) — the
 * chunking and embedding steps are identical across all three; only the
 * upsert call differs per database.
 *
 * @param {string} text
 * @param {{ maxChars?: number, overlapChars?: number }} [options]
 * @returns {string[]}
 */
export function chunkText(text, options = {}) {
  const maxChars = options.maxChars ?? 2000
  const overlapChars = options.overlapChars ?? 200

  if (maxChars <= 0) throw new Error('maxChars must be positive')
  if (overlapChars < 0 || overlapChars >= maxChars) {
    throw new Error('overlapChars must be >= 0 and less than maxChars')
  }

  const trimmed = text.trim()
  if (trimmed.length === 0) return []
  if (trimmed.length <= maxChars) return [trimmed]

  const paragraphs = trimmed.split(/\n{2,}/).filter((p) => p.trim().length > 0)

  const chunks = []
  let current = ''

  const flush = () => {
    if (current.trim().length > 0) chunks.push(current.trim())
  }

  for (const paragraph of paragraphs) {
    // A single paragraph longer than maxChars gets hard-split on its own.
    if (paragraph.length > maxChars) {
      flush()
      current = ''
      for (let i = 0; i < paragraph.length; i += maxChars - overlapChars) {
        chunks.push(paragraph.slice(i, i + maxChars).trim())
      }
      continue
    }

    const candidate = current ? `${current}\n\n${paragraph}` : paragraph
    if (candidate.length > maxChars) {
      flush()
      const overlapTail = current.slice(-overlapChars)
      current = overlapTail ? `${overlapTail}\n\n${paragraph}` : paragraph
    } else {
      current = candidate
    }
  }
  flush()

  return chunks
}
