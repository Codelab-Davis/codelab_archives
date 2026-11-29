/* global globalThis */
import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { writeFile, unlink } from 'node:fs/promises'
import { Window } from 'happy-dom'
import React, { act, useState } from 'react'
import path from 'node:path'

const window = new Window({ url: 'http://localhost' })
for (const key of [
  'window',
  'document',
  'navigator',
  'Node',
  'HTMLElement',
  'MutationObserver',
  'DOMParser',
  'getComputedStyle',
  'FormData',
])
  Object.defineProperty(globalThis, key, { value: window[key], configurable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window)
globalThis.cancelAnimationFrame = window.cancelAnimationFrame.bind(window)
const { createRoot } = await import('react-dom/client')
const { Simulate } = await import('react-dom/test-utils')
const compiled = new URL('./.writeup-image-test.mjs', import.meta.url)
const { outputFiles } = await build({
  entryPoints: ['components/admin/WriteupEditor.tsx'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  jsx: 'automatic',
  alias: { '@': path.resolve('.') },
  packages: 'external',
  write: false,
})
await writeFile(compiled, outputFiles[0].contents)
const { default: WriteupEditor } = await import(compiled.href)
await unlink(compiled)
const tick = () => new Promise((resolve) => setTimeout(resolve, 20))

test('image popup inserts links and uploads, and keeps upload failures visible', async () => {
  let value = ''
  function Form() {
    const [body, setBody] = useState('Hello world')
    value = body
    return React.createElement(WriteupEditor, {
      value: body,
      onChange: setBody,
      uploadedImage: '/api/archive/asset?path=example',
    })
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const click = async (label) => {
    const button = [...container.querySelectorAll('button')].find(
      (item) => item.textContent.trim() === label
    )
    assert.ok(button, `missing ${label}`)
    await act(async () => {
      Simulate.click(button)
      await tick()
    })
  }
  const input = async (element, text) => {
    await act(async () => {
      element.value = text
      Simulate.change(element)
      await tick()
    })
  }
  await act(async () => {
    root.render(React.createElement(Form))
    await tick()
  })
  await click('Insert cover image')
  await click('Cancel')
  assert.equal(document.activeElement.textContent.trim(), 'Insert cover image')
  await click('Image')
  await click('Paste image link')
  await input(
    container.querySelector('input[placeholder="https://"]'),
    'https://example.com/photo.png'
  )
  await input([...container.querySelectorAll('input')].at(-1), 'A photo')
  await click('Insert image')
  assert.match(value, /!\[A photo\]\(https:\/\/example.com\/photo.png\)/)
  globalThis.fetch = async () => ({ ok: false, json: async () => ({ error: 'Upload failed' }) })
  await click('Image')
  const choose = async () => {
    const file = container.querySelector('input[type=file]')
    Object.defineProperty(file, 'files', {
      value: [new window.File(['abc'], 'image.png', { type: 'image/png' })],
      configurable: true,
    })
    await act(async () => {
      file.dispatchEvent(new window.Event('change', { bubbles: true }))
      await tick()
    })
  }
  await choose()
  assert.match(container.querySelector('dialog').textContent, /Upload failed/)
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ path: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/image.png' }),
  })
  await choose()
  await input([...container.querySelectorAll('input')].at(-1), 'Uploaded photo')
  await click('Insert image')
  assert.match(value, /!\[Uploaded photo\]\(\/api\/archive\/asset\?path=/)
  await act(async () => root.unmount())
  container.remove()
})
