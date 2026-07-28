import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chunkText } from './chunk.mjs'

test('returns empty array for empty/whitespace input', () => {
  assert.deepEqual(chunkText(''), [])
  assert.deepEqual(chunkText('   \n  '), [])
})

test('returns a single chunk when text fits under maxChars', () => {
  const text = 'short paragraph'
  assert.deepEqual(chunkText(text, { maxChars: 2000 }), [text])
})

test('splits on paragraph boundaries when text exceeds maxChars', () => {
  const a = 'a'.repeat(50)
  const b = 'b'.repeat(50)
  const c = 'c'.repeat(50)
  const text = [a, b, c].join('\n\n')

  const chunks = chunkText(text, { maxChars: 110, overlapChars: 10 })
  assert.ok(chunks.length >= 2, 'should split into multiple chunks')
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 110, `chunk exceeds maxChars: ${chunk.length}`)
  }
  // every source paragraph's content must survive somewhere in the output
  for (const part of [a, b, c]) {
    assert.ok(
      chunks.some((chunk) => chunk.includes(part)),
      `lost content: ${part.slice(0, 10)}...`,
    )
  }
})

test('hard-splits a single paragraph longer than maxChars', () => {
  const longParagraph = 'x'.repeat(500)
  const chunks = chunkText(longParagraph, { maxChars: 100, overlapChars: 20 })
  assert.ok(chunks.length > 1)
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 100)
  }
})

test('rejects invalid options', () => {
  assert.throws(() => chunkText('hello world', { maxChars: 0 }))
  assert.throws(() => chunkText('hello world', { maxChars: 100, overlapChars: 100 }))
  assert.throws(() => chunkText('hello world', { maxChars: 100, overlapChars: -1 }))
})
