import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deterministicUuid, deterministicInt64 } from './deterministic-id.mjs'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/

test('produces a syntactically valid UUID', () => {
  assert.match(deterministicUuid('https://example.com/page#0'), UUID_PATTERN)
})

test('is deterministic for the same input', () => {
  const input = 'https://example.com/page#3'
  assert.equal(deterministicUuid(input), deterministicUuid(input))
})

test('differs for different input', () => {
  assert.notEqual(
    deterministicUuid('https://example.com/page#0'),
    deterministicUuid('https://example.com/page#1'),
  )
})

test('deterministicInt64 produces a positive integer string within int64 range', () => {
  const value = deterministicInt64('https://example.com/page#0')
  assert.match(value, /^\d+$/)
  const asBigInt = BigInt(value)
  assert.ok(asBigInt > 0n)
  assert.ok(asBigInt <= 0x7fffffffffffffffn)
})

test('deterministicInt64 is deterministic and differs across input', () => {
  const input = 'https://example.com/page#3'
  assert.equal(deterministicInt64(input), deterministicInt64(input))
  assert.notEqual(
    deterministicInt64('https://example.com/page#0'),
    deterministicInt64('https://example.com/page#1'),
  )
})
