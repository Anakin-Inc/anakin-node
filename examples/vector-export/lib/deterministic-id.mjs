import { createHash } from 'node:crypto'

/**
 * Derive a stable UUID (v4 format, but deterministic) from an arbitrary
 * string. Used for vector DBs (Qdrant) that require a UUID or integer point
 * ID rather than an arbitrary string — hashing the source chunk's natural
 * key (`${url}#${chunkIndex}`) means re-running an export against the same
 * page overwrites the same point instead of creating a duplicate.
 *
 * @param {string} input
 * @returns {string}
 */
export function deterministicUuid(input) {
  const hash = createHash('sha1').update(input).digest('hex')
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    // Force version nibble to '4' for a syntactically valid v4-shaped UUID —
    // this is a stable identifier, not a cryptographically random one.
    `4${hash.slice(13, 16)}`,
    hash.slice(16, 20),
    hash.slice(20, 32),
  ].join('-')
}

/**
 * Derive a stable positive int64-range integer from an arbitrary string —
 * for vector DBs (Milvus) whose default primary key type is Int64 rather
 * than a UUID.
 *
 * @param {string} input
 * @returns {string} decimal string, since JS numbers lose precision above
 *   2^53 and Milvus's Int64 range exceeds that — callers should send this
 *   as a string in the request body, which Milvus's REST API accepts for
 *   Int64 fields.
 */
export function deterministicInt64(input) {
  const hash = createHash('sha1').update(input).digest('hex')
  // Top bit must stay 0 to keep this a positive signed int64.
  const masked = BigInt('0x' + hash.slice(0, 16)) & 0x7fffffffffffffffn
  return masked.toString()
}
