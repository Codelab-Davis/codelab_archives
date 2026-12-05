/* global globalThis */
import assert from 'node:assert/strict'
import { writeFile, unlink } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { Window } from 'happy-dom'
import React, { act } from 'react'

const compiled = new URL('./.publish-flow-test.mjs', import.meta.url)
const { outputFiles } = await build({
  entryPoints: ['components/admin/Admin.tsx'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  jsx: 'automatic',
  packages: 'external',
  write: false,
  plugins: [
    {
      name: 'stub-presentation',
      setup(build) {
        build.onResolve(
          {
            filter:
              /^(next\/link|@\/components\/(FileCard|archive\/ArchiveEvent|admin\/WriteupEditor))$/,
          },
          ({ path }) => ({ path, namespace: 'presentation' })
        )
        build.onLoad({ filter: /.*/, namespace: 'presentation' }, () => ({
          contents: 'export default function Stub() { return null }',
        }))
      },
    },
  ],
})
await writeFile(compiled, outputFiles[0].contents)
const { default: Admin } = await import(compiled.href)
await unlink(compiled)

const window = new Window({ url: 'http://localhost/admin' })
Object.assign(globalThis, {
  window,
  document: window.document,
  HTMLElement: window.HTMLElement,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
})
const { createRoot } = await import('react-dom/client')

const draft = {
  title: 'Edit this event',
  slug: 'edit-this-event',
  date: '2026-05-10',
  quarter: '',
  tags: [],
  summary: '',
  coverImage: '',
  videoUrl: '',
  slidesUrl: '',
  body: '',
  description: '',
  type: '',
  url: '',
}
const fixture = {
  id: 'event-1',
  kind: 'event',
  version: 4,
  status: 'published',
  draft,
  published: draft,
  updated_at: '2026-05-10T00:00:00Z',
}

async function openStudio(
  t,
  { saveError, publishError, initialItem = fixture, revisions = [] } = {}
) {
  let current = initialItem
  const writes = []
  const reply = (body, ok = true) => ({ json: async () => body, ok })
  globalThis.fetch = async (url, options) => {
    const action = url.replace('/api/admin/', '')
    if (action === 'items') return reply(current ? [current] : [])
    if (action.startsWith('history?id=')) return reply(revisions)
    const data = JSON.parse(options.body)
    writes.push({ action, data })
    if (action === 'save') {
      if (saveError) return reply({ error: saveError }, false)
      current = {
        ...(current || { ...fixture, version: 0, published: null, status: 'draft' }),
        draft: data.content,
        version: (current?.version || 0) + 1,
      }
    } else if (action === 'publish') {
      if (publishError && writes.filter((write) => write.action === 'publish').length === 1)
        return reply({ error: publishError }, false)
      current = {
        ...current,
        published: current.draft,
        status: 'published',
        version: current.version + 1,
      }
    } else assert.fail(`Unexpected API action: ${action}`)
    return reply([current])
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  t.after(async () => {
    await act(async () => root.unmount())
    container.remove()
  })
  await act(async () => root.render(React.createElement(Admin)))
  const click = (label, scope = container) =>
    act(async () => {
      const target = [...scope.querySelectorAll('button')].find(
        (candidate) => candidate.textContent.trim() === label
      )
      assert.ok(target, `Expected button: ${label}`)
      target.click()
    })
  const confirm = async (label = 'Publish') => {
    await click('Publish')
    const dialog = container.querySelector('dialog')
    assert.ok(dialog.open)
    await click(label, dialog)
  }
  const setInput = (id, value) =>
    act(async () => {
      const input = container.querySelector('#' + id)
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(
        input,
        value
      )
      input.dispatchEvent(new window.Event('input', { bubbles: true }))
    })
  if (initialItem) {
    const item = [...container.querySelectorAll('button')].find((candidate) =>
      candidate.textContent.includes(draft.title)
    )
    await act(async () => item.click())
  } else await click('+ Event')
  return {
    container,
    confirm,
    setInput,
    writes,
    current: () => current,
    changeDate: () => setInput('archive-required-date', '2026-05-17'),
  }
}

test('slug help opens on focus and tap and dismisses with Escape or an outside tap', async (t) => {
  const { container } = await openStudio(t)
  const button = container.querySelector('[aria-label="About URL slug"]')
  assert.equal(
    container.querySelector('label[for="archive-required-slug"]').textContent,
    'URL slug *'
  )
  assert.equal(container.querySelector('[role="tooltip"]'), null)
  await act(async () => button.focus())
  assert.match(
    container.querySelector('[role="tooltip"]').textContent,
    /last part of the event’s link/
  )
  await act(async () =>
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  )
  assert.equal(container.querySelector('[role="tooltip"]'), null)
  await act(async () => button.click())
  assert.ok(container.querySelector('[role="tooltip"]'))
  await act(async () =>
    document.body.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true }))
  )
  assert.equal(container.querySelector('[role="tooltip"]'), null)
})

test('confirming Publish saves current edits and publishes the returned version', async (t) => {
  const form = await openStudio(t)
  await form.changeDate()
  await form.setInput('archive-tags', 'workshop')
  await form.confirm('Cancel')
  assert.equal(form.writes.length, 0)
  await form.confirm()
  assert.deepEqual(
    form.writes.map(({ action }) => action),
    ['save', 'publish']
  )
  assert.equal(form.writes[0].data.content.date, '2026-05-17')
  assert.deepEqual(form.writes[0].data.content.tags, ['workshop'])
  assert.deepEqual(form.writes[1].data, { id: fixture.id, version: fixture.version + 1 })
  assert.equal(form.current().published.date, '2026-05-17')
  assert.match(form.container.textContent, /Published successfully/)
})

test('a rejected save preserves edits and prevents publishing', async (t) => {
  const form = await openStudio(t, { saveError: 'Version conflict' })
  await form.changeDate()
  await form.confirm()
  assert.deepEqual(
    form.writes.map(({ action }) => action),
    ['save']
  )
  assert.equal(form.container.querySelector('#archive-required-date').value, '2026-05-17')
  assert.match(form.container.textContent, /Publishing did not start/)
})

test('a rejected publish keeps the saved draft, and retry does not save it twice', async (t) => {
  const form = await openStudio(t, { publishError: 'Try again' })
  await form.changeDate()
  await form.confirm()
  assert.match(form.container.textContent, /Draft saved\. Publishing failed/)
  assert.equal(form.current().draft.date, '2026-05-17')
  assert.equal(form.current().published.date, draft.date)
  await form.confirm()
  assert.deepEqual(
    form.writes.map(({ action }) => action),
    ['save', 'publish', 'publish']
  )
  assert.deepEqual(form.writes[2].data, { id: fixture.id, version: fixture.version + 1 })
  assert.equal(form.current().published.date, '2026-05-17')
})

test('a new event can be published from the editor before its first save', async (t) => {
  const form = await openStudio(t, { initialItem: null })
  await form.setInput('archive-required-title', 'New event')
  await form.changeDate()
  await form.confirm()
  assert.deepEqual(
    form.writes.map(({ action }) => action),
    ['save', 'publish']
  )
  assert.equal(form.writes[0].data.id, undefined)
  assert.deepEqual(form.writes[1].data, { id: fixture.id, version: 1 })
  assert.equal(form.current().published.title, 'New event')
})

test('Publish validates the current date before saving or publishing', async (t) => {
  const form = await openStudio(t)
  await form.setInput('archive-required-date', '')
  await form.confirm()
  assert.equal(form.writes.length, 0)
  assert.match(form.container.textContent, /Enter a valid event date/)
})

test('history compares a revision against the saved draft and confirms a restore', async (t) => {
  const revisions = [
    {
      id: 'revision-3',
      version: 3,
      action: 'save',
      actor_email: 'officer@example.org',
      created_at: fixture.updated_at,
      draft: { ...draft, title: 'Earlier title', body: 'Earlier writeup' },
    },
    {
      id: 'revision-2',
      version: 2,
      action: 'publish',
      actor_email: 'legacy-import',
      created_at: fixture.updated_at,
      draft,
    },
  ]
  const { container, setInput, writes } = await openStudio(t, { revisions })
  await setInput('archive-required-title', 'Unsaved title')
  const history = [...container.querySelectorAll('button')].find(
    (button) => button.textContent.trim() === 'History'
  )
  await act(async () => history.click())
  const section = [...container.querySelectorAll('section')].find(
    (el) => el.querySelector('h2')?.textContent === 'Version history'
  )
  const rows = section.querySelectorAll(':scope > details')
  assert.equal(rows.length, 2)
  assert.equal(rows[0].open, true)
  assert.match(rows[0].textContent, /Draft saved.*Earlier title.*Edit this event/)
  assert.doesNotMatch(rows[0].textContent, /Unsaved title|2026-05-10/)
  assert.equal(rows[0].querySelector('details').open, false)
  assert.match(
    rows[0].querySelector('details').querySelector('summary').textContent,
    /View writeup changes/
  )
  assert.match(
    rows[1].textContent,
    /Imported from the old archive.*Matches the current saved draft/
  )
  await act(async () => rows[0].querySelector('button').click())
  assert.match(
    container.querySelector('dialog').textContent,
    /Restore version 3 to draft\?.*The live page stays as it is until you publish/
  )
  assert.equal(writes.length, 0)
})
