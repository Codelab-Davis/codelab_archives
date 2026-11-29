/* global globalThis */
import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { writeFile, unlink } from 'node:fs/promises'
import { Window } from 'happy-dom'
import React, { act, useState } from 'react'

const compiled = new URL('./.tag-input-test.mjs', import.meta.url)
const { outputFiles } = await build({
  entryPoints: ['components/admin/TagInput.tsx'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  jsx: 'automatic',
  external: ['react', 'react/jsx-runtime'],
  write: false,
})
await writeFile(compiled, outputFiles[0].contents)
const { default: TagInput, addTags } = await import(compiled.href)
await unlink(compiled)
const window = new Window({ url: 'http://localhost' })
globalThis.window = window
globalThis.document = window.document
globalThis.IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })
const { createRoot } = await import('react-dom/client')

test('pending text merges into existing tags without duplicating or changing them', () => {
  assert.deepEqual(addTags(['Design', 'legacy'], ' design,  New tag , new TAG, , Research '), [
    'Design',
    'legacy',
    'New tag',
    'Research',
  ])
  assert.deepEqual(addTags(['Existing'], '   '), ['Existing'])
})

test('Enter and comma-list paste add pills, and remove buttons update tags', async () => {
  let state
  function Form() {
    const [tags, setTags] = useState(['Existing'])
    const [input, setInput] = useState('')
    state = { tags, input }
    return React.createElement(TagInput, {
      tags,
      input,
      onTagsChange: setTags,
      onInputChange: setInput,
    })
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => root.render(React.createElement(Form)))
  const input = container.querySelector('input')
  const descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')
  await act(async () => {
    descriptor.set.call(input, 'Mobile')
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
  // Paste supplies text through the browser event and supports a whole list.
  const paste = new window.Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(paste, 'clipboardData', {
    value: { getData: () => ' Design, existing, UX, Design ' },
  })
  await act(async () => input.dispatchEvent(paste))
  assert.equal(paste.defaultPrevented, true)
  assert.deepEqual(state.tags, ['Existing', 'Mobile', 'Design', 'UX'])
  assert.equal(state.input, '')
  await act(async () => {
    descriptor.set.call(input, '  New  ')
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
  const enter = new window.KeyboardEvent('keydown', {
    key: 'Enter',
    bubbles: true,
    cancelable: true,
  })
  await act(async () => input.dispatchEvent(enter))
  assert.equal(enter.defaultPrevented, true)
  assert.deepEqual(state.tags, ['Existing', 'Mobile', 'Design', 'UX', 'New'])
  await act(async () => container.querySelector('[aria-label="Remove tag Design"]').click())
  assert.deepEqual(state.tags, ['Existing', 'Mobile', 'UX', 'New'])
  assert.equal(container.querySelector('[role="status"]'), null)
  assert.match(container.textContent, /Press Enter to add a tag/)
  await act(async () => root.unmount())
  container.remove()
})
