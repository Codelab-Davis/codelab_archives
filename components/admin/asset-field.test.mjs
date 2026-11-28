/* global globalThis */
import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { writeFile, unlink } from 'node:fs/promises'
import { Window } from 'happy-dom'
import React, { act, useState } from 'react'
import { createRoot } from 'react-dom/client'

const compiled = new URL('./.asset-field-test.mjs', import.meta.url)
const { outputFiles } = await build({
  entryPoints: ['components/admin/AssetField.tsx'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  jsx: 'automatic',
  external: ['react', 'react/jsx-runtime'],
  write: false,
})
await writeFile(compiled, outputFiles[0].contents)
const { default: AssetField } = await import(compiled.href)
await unlink(compiled)
const window = new Window({ url: 'http://localhost' })
globalThis.window = window
globalThis.document = window.document
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.FormData = window.FormData

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

test('each upload goes to its field, validates its type, and preserves other fields', async () => {
  let snapshot
  function Form() {
    const [values, setValues] = useState({ coverImage: '', slidesUrl: '', url: '' })
    snapshot = values
    return React.createElement(
      'div',
      null,
      ...[
        ['Cover image', 'image', 'coverImage'],
        ['Slides', 'pdf', 'slidesUrl'],
        ['File', 'file', 'url'],
      ].map(([label, kind, key]) =>
        React.createElement(AssetField, {
          key,
          label,
          kind,
          value: values[key],
          onChange: (value) => setValues((current) => ({ ...current, [key]: value })),
        })
      )
    )
  }
  let calls = 0
  globalThis.fetch = async (_path, options) => {
    calls++
    const file = options.body.get('file')
    return {
      ok: true,
      json: async () => ({ path: `aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/${file.name}` }),
    }
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(React.createElement(Form))
    await tick()
  })
  const fields = container.querySelectorAll('fieldset')
  async function choose(index, name, type) {
    const input = fields[index].querySelector('input[type=file]')
    Object.defineProperty(input, 'files', {
      value: [new window.File(['abc'], name, { type })],
      configurable: true,
    })
    await act(async () => {
      input.dispatchEvent(new window.Event('change', { bubbles: true }))
      await tick()
    })
  }
  await choose(0, 'cover.png', 'image/png')
  await choose(1, 'slides.pdf', 'application/pdf')
  await choose(2, 'diagram.png', 'image/png')
  assert.match(snapshot.coverImage, /cover.png/)
  assert.match(snapshot.slidesUrl, /slides.pdf/)
  assert.match(snapshot.url, /diagram.png/)
  assert.equal(calls, 3)
  await choose(1, 'wrong.png', 'image/png')
  assert.equal(calls, 3)
  assert.match(fields[1].textContent, /Choose PDF/)
  assert.match(snapshot.slidesUrl, /slides.pdf/)
  assert.match(fields[2].textContent, /diagram.png/)
  assert.doesNotMatch(fields[2].textContent, /api\/archive\/asset/)
  await act(async () => root.unmount())
  container.remove()
})

test('upload failure stays local and pending state clears for a non-JSON response', async () => {
  let release
  const changes = [],
    pending = []
  globalThis.fetch = () =>
    new Promise((resolve) => {
      release = resolve
    })
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () =>
    root.render(
      React.createElement(AssetField, {
        label: 'Slides',
        kind: 'pdf',
        value: '',
        onChange: (value) => changes.push(value),
        onPendingChange: (value) => pending.push(value),
      })
    )
  )
  const input = container.querySelector('input[type=file]')
  Object.defineProperty(input, 'files', {
    value: [new window.File(['pdf'], 'slides.pdf', { type: 'application/pdf' })],
    configurable: true,
  })
  await act(async () => {
    input.dispatchEvent(new window.Event('change', { bubbles: true }))
    await tick()
  })
  assert.deepEqual(pending, [true])
  assert.match(container.textContent, /Uploading/)
  await act(async () => {
    release({
      ok: false,
      json: async () => {
        throw new Error('not JSON')
      },
    })
    await tick()
  })
  assert.deepEqual(pending, [true, false])
  assert.deepEqual(changes, [])
  assert.match(container.textContent, /Upload failed/)
  await act(async () => root.unmount())
  container.remove()
})
