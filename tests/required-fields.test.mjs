import test from 'node:test'
import assert from 'node:assert/strict'
import { validateRequired } from '../lib/archive/required.ts'

test('required event fields and real dates', () => {
  assert.deepEqual(
    Object.keys(validateRequired('event', { title: ' ', slug: '', date: '2025-02-29' })),
    ['title', 'slug', 'date']
  )
  assert.deepEqual(
    validateRequired('event', { title: 'Event', slug: 'Legacy Name-2', date: '2024-02-29' }),
    {}
  )
  assert.ok(
    validateRequired('event', { title: 'Event', slug: 'x'.repeat(201), date: '2024-13-01' }).slug
  )
})
test('title length matches database limit', () => {
  assert.equal(
    validateRequired('event', { title: 'x'.repeat(301), slug: 'valid', date: '2024-01-01' }).title,
    'Use 300 characters or fewer.'
  )
})

test('file requires a supported URL or canonical upload', () => {
  const base = { title: 'File', slug: 'file' }
  for (const url of [
    '',
    'javascript:alert(1)',
    'https://',
    '//evil',
    '/api/archive/asset?path=bad',
  ])
    assert.ok(validateRequired('file', { ...base, url }).url, url)
  for (const url of [
    'https://example.com/file',
    '/static/file.pdf',
    '/api/archive/asset?path=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa%2Ffile.pdf',
  ])
    assert.deepEqual(validateRequired('file', { ...base, url }), {}, url)
})
