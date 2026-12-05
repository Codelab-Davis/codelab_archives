'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import ArchiveEvent from '@/components/archive/ArchiveEvent'
import WriteupEditor from '@/components/admin/WriteupEditor'
import ConfirmationDialog from '@/components/admin/ConfirmationDialog'
import AssetField from '@/components/admin/AssetField'
import TagInput, { addTags } from '@/components/admin/TagInput'
import FileCard from '@/components/FileCard'
import { validateRequired, type RequiredErrors } from '../../lib/archive/required'
import { safeArchiveUrl } from '@/components/archive/ArchiveBody'
import type { FileType } from '@/data/projectsData'
import { remark } from 'remark'
import { visit } from 'unist-util-visit'

type Content = {
  title: string
  slug: string
  date: string
  quarter: string
  tags: string[]
  summary: string
  coverImage: string
  videoUrl: string
  slidesUrl: string
  body: string
  description: string
  type: string
  url: string
}
type Item = {
  id: string
  kind: 'event' | 'file'
  slug: string
  draft: Content
  published: Content | null
  status: string
  version: number
  updated_at: string
}
type Revision = {
  id: string
  version: number
  action: string
  actor_email: string
  created_at: string
  draft: Content
}
const empty: Content = {
  title: '',
  slug: '',
  date: '',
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
const inputClass =
  'w-full rounded border border-[#c8b9a5] bg-white px-3 py-2 text-sm text-[#38291f] focus:outline-2 focus:outline-[#79533b]'
const button =
  'rounded border border-[#765541] px-4 py-2 text-sm font-bold text-[#573b2b] hover:bg-[#eadbca] disabled:opacity-50'
const viewButton =
  button + ' aria-pressed:bg-[#dfc8b1] aria-pressed:font-extrabold aria-pressed:text-[#38291f]'
const titleSlug = (title: string) =>
  title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
class ArchiveApiError extends Error {
  constructor(
    message: string,
    public fields?: RequiredErrors
  ) {
    super(message)
  }
}
function DateInput({
  value,
  error,
  onInput,
}: {
  value: string
  error?: string
  onInput: (value: string, incomplete: boolean) => void
}) {
  // Keep the initial value stable: assigning a date value during native segment entry clears partial input.
  const initial = useRef(value)
  return (
    <input
      className={inputClass + ' mt-1'}
      id="archive-required-date"
      aria-required="true"
      aria-invalid={!!error || undefined}
      aria-describedby={error ? 'archive-error-date' : undefined}
      type="date"
      defaultValue={initial.current}
      onInput={(event) => onInput(event.currentTarget.value, event.currentTarget.validity.badInput)}
    />
  )
}
function SlugHelp({ kind }: { kind: 'event' | 'file' }) {
  const [open, setOpen] = useState(false)
  const container = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const dismiss = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <span
      ref={container}
      className="relative ml-1 inline-block"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label="About URL slug"
        aria-expanded={open}
        aria-describedby={open ? 'archive-slug-help' : undefined}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#765541] text-xs font-bold text-[#573b2b] focus:outline-2 focus:outline-[#79533b]"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
      >
        i
      </button>
      {open && (
        <span
          id="archive-slug-help"
          role="tooltip"
          className="absolute left-0 top-full z-10 w-[min(16rem,calc(100vw-7rem))] rounded border border-[#c8b9a5] bg-white p-3 text-sm font-normal text-[#38291f] shadow-lg"
        >
          {kind === 'event'
            ? 'This is the last part of the event’s link, like /blog/fall-kickoff. It’s filled in from the title for new events, and you can edit it.'
            : 'This identifies the file in the archive. It’s filled in from the title for new files, and you can edit it.'}
        </span>
      )}
    </span>
  )
}
async function api(path: string, data?: unknown) {
  const response = await fetch(
    '/api/admin/' + path,
    data === undefined
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }
  )
  const result = await response.json()
  if (!response.ok) throw new ArchiveApiError(result.error || 'Request failed', result.fields)
  return result
}
export default function Admin() {
  const [items, setItems] = useState<Item[]>([]),
    [item, setItem] = useState<Item | null>(null)
  const [content, setContent] = useState<Content>(empty),
    [kind, setKind] = useState<'event' | 'file'>('event')
  const [tagInput, setTagInput] = useState('')
  const [view, setView] = useState<'list' | 'edit' | 'preview' | 'history'>('list')
  const [history, setHistory] = useState<Revision[]>([]),
    [query, setQuery] = useState(''),
    [filter, setFilter] = useState('all')
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [auth, setAuth] = useState<'loading' | 'ready' | 'login' | 'setup'>('loading'),
    [busy, setBusy] = useState(false)
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'progress' | 'success' | 'error'
    message: string
    href?: string
  } | null>(null)
  const feedbackVersion = useRef(0)
  const clearActionFeedback = () => {
    feedbackVersion.current++
    setActionFeedback((current) => (current?.type === 'progress' ? current : null))
  }
  const [confirmation, setConfirmation] = useState<{
    title: string
    description: string
    confirmLabel: string
    run: () => void
  } | null>(null)
  const [requiredErrors, setRequiredErrors] = useState<RequiredErrors>({})
  const [dateKey, setDateKey] = useState(0)
  const [dateIncomplete, setDateIncomplete] = useState(false)
  function resetDate() {
    setDateIncomplete(false)
    setDateKey((n) => n + 1)
  }
  const actionInProgress = actionFeedback?.type === 'progress'
  const lockEditor = useCallback(
    (node: HTMLDivElement | null) => {
      node?.toggleAttribute('inert', actionInProgress)
    },
    [actionInProgress]
  )
  function clearFieldFeedback() {
    clearActionFeedback()
    setRequiredErrors({})
  }
  const dirty =
    dateIncomplete ||
    Boolean(tagInput.trim()) ||
    JSON.stringify(content) !== JSON.stringify({ ...empty, ...(item?.draft || {}) })
  async function load() {
    try {
      setItems(await api('items'))
      setAuth('ready')
    } catch (e) {
      const message = (e as Error).message
      if (message !== 'Unauthorized') setError(message)
      setAuth(message === 'Unauthorized' || message === 'Forbidden' ? 'login' : 'setup')
    }
  }
  useEffect(() => {
    load()
    const e = new URLSearchParams(window.location.search).get('error')
    if (e) setError(e)
  }, [])
  useEffect(() => {
    if ((!dirty && !busy) || view === 'list') return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, busy, view])
  function edit(row?: Item, newKind: 'event' | 'file' = 'event') {
    clearActionFeedback()
    setRequiredErrors({})
    resetDate()
    setItem(row || null)
    setKind(row?.kind || newKind)
    setTagInput('')
    setContent({ ...empty, type: newKind === 'file' ? 'link' : '', ...(row?.draft || {}) })
    setNotice('')
    setError('')
    setView('edit')
  }
  function applySavedItem(saved: Item) {
    setItem(saved)
    setContent({ ...empty, ...saved.draft })
    resetDate()
  }
  async function mutate(action: string, extra: Record<string, unknown> = {}) {
    if (busy) return
    const saveBeforePublish = action === 'publish' && (!item || dirty)
    const savingEdits = action === 'save' || saveBeforePublish
    const footerAction = action !== 'restore'
    if (footerAction) clearActionFeedback()
    if (savingEdits) {
      let containsHtml = false
      visit(remark().parse(content.body), 'html', () => {
        containsHtml = true
      })
      if (containsHtml) {
        setActionFeedback({
          type: 'error',
          message: 'Remove raw HTML or JSX from the writeup before saving. Use Markdown instead.',
        })
        return
      }
    }
    if (dirty && (action === 'status' || action === 'restore')) {
      if (footerAction)
        setActionFeedback({
          type: 'error',
          message: 'You have unsaved edits. Save them or reload the item before continuing.',
        })
      else setError('You have unsaved edits. Save them or reload the item before continuing.')
      return
    }
    if (action === 'save' || action === 'publish') {
      const errors = validateRequired(kind, content)
      if (kind === 'event' && dateIncomplete) errors.date = 'Enter a valid event date (YYYY-MM-DD).'
      setRequiredErrors(errors)
      const first = (['title', 'slug', 'date', 'url'] as const).find((key) => errors[key])
      if (first) {
        setActionFeedback({ type: 'error', message: Object.values(errors).join(' ') })
        requestAnimationFrame(() => document.getElementById(`archive-required-${first}`)?.focus())
        return
      }
    }
    setBusy(true)
    setError('')
    setNotice('')
    const label =
      action === 'save'
        ? 'Saving draft'
        : action === 'delete'
          ? 'Deleting item'
          : action === 'publish'
            ? 'Publishing'
            : extra.status === 'archived'
              ? 'Archiving'
              : 'Unpublishing'
    const feedbackToken = feedbackVersion.current
    if (footerAction) setActionFeedback({ type: 'progress', message: `${label}…` })
    let savedForPublish = false
    try {
      if (action === 'delete' && item) {
        await api('delete', { id: item.id, version: item.version })
        setItems((current) => current.filter((row) => row.id !== item.id))
        setItem(null)
        setHistory([])
        setContent(empty)
        setTagInput('')
        setRequiredErrors({})
        setActionFeedback(null)
        setView('list')
        setNotice(`Deleted ${item.draft.title || `this ${item.kind}`}.`)
        requestAnimationFrame(() => document.getElementById('archive-notice')?.focus())
        return
      }
      let activeItem = item
      if (savingEdits) {
        const result = await api('save', {
          id: item?.id,
          version: item?.version,
          kind,
          content: { ...content, tags: addTags(content.tags, tagInput) },
        })
        const saved = Array.isArray(result) ? result[0] : result
        if (!saved?.id)
          throw new Error('The saved draft could not be confirmed. Refresh the dashboard.')
        activeItem = saved
        setTagInput('')
        applySavedItem(saved)
        setItems((current) => [saved, ...current.filter((entry) => entry.id !== saved.id)])
        savedForPublish = saveBeforePublish
      }
      let savedItem = activeItem
      if (action !== 'save' && activeItem) {
        const result = await api(action, {
          id: activeItem.id,
          version: activeItem.version,
          ...extra,
        })
        const updated = Array.isArray(result) ? result[0] : result
        savedItem = updated?.id
          ? updated
          : await api('items?id=' + encodeURIComponent(activeItem.id))
        if (savedItem) applySavedItem(savedItem)
      }
      await load()
      if (action === 'restore') {
        setNotice('Revision restored to draft. Publish separately to make it public.')
        setView('edit')
      } else {
        const message =
          action === 'save'
            ? item?.status === 'published'
              ? 'Draft saved. The public page is unchanged.'
              : 'Draft saved.'
            : action === 'publish'
              ? 'Published successfully.'
              : extra.status === 'archived'
                ? 'Item archived.'
                : 'Item unpublished.'
        const slug = savedItem?.published?.slug
        const href =
          action === 'publish' &&
          kind === 'event' &&
          typeof slug === 'string' &&
          slug &&
          !['.', '..'].includes(slug) &&
          !slug.includes('/') &&
          !slug.includes('\\')
            ? '/blog/' + encodeURIComponent(slug)
            : undefined
        if (feedbackVersion.current === feedbackToken)
          setActionFeedback({ type: 'success', message, href })
        else setActionFeedback(null)
      }
    } catch (e) {
      const detail = (e as Error).message
      if (e instanceof ArchiveApiError && e.fields && footerAction) {
        setRequiredErrors(e.fields)
        const first = (['title', 'slug', 'date', 'url'] as const).find((key) => e.fields?.[key])
        if (first)
          requestAnimationFrame(() => document.getElementById(`archive-required-${first}`)?.focus())
      }
      const message =
        /conflict|version/i.test(detail) && !/reload/i.test(detail)
          ? detail + ' Reload the item before retrying.'
          : detail
      if (footerAction) {
        const prefix = savedForPublish
          ? 'Draft saved. Publishing failed.'
          : saveBeforePublish
            ? 'Saving draft failed. Publishing did not start.'
            : `${label} failed.`
        setActionFeedback({ type: 'error', message: `${prefix} ${message}` })
      } else setError(detail + ' If another officer edited this item, reload it before retrying.')
    } finally {
      setBusy(false)
    }
  }
  async function openHistory() {
    if (!item) return
    try {
      setHistory(await api('history?id=' + encodeURIComponent(item.id)))
      setView('history')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const field = (key: keyof Content, label: string, multiline = false) => (
    <div className="block text-sm font-bold">
      <label htmlFor={`archive-required-${key}`}>
        {label}
        {['title', 'slug'].includes(key) || (kind === 'event' && key === 'date') ? ' *' : ''}
      </label>
      {key === 'slug' && <SlugHelp kind={kind} />}
      {multiline ? (
        <textarea
          id={`archive-required-${key}`}
          className={inputClass + ' mt-1 min-h-24'}
          value={content[key] as string}
          onChange={(e) => setContent({ ...content, [key]: e.target.value })}
        />
      ) : key === 'date' ? (
        <DateInput
          key={dateKey}
          value={content.date}
          error={requiredErrors.date}
          onInput={(value, incomplete) => {
            clearFieldFeedback()
            setDateIncomplete(incomplete)
            setContent((current) => ({ ...current, date: value }))
          }}
        />
      ) : (
        <input
          className={inputClass + ' mt-1'}
          id={`archive-required-${key}`}
          aria-required={['title', 'slug'].includes(key) || undefined}
          aria-invalid={!!requiredErrors[key as keyof RequiredErrors] || undefined}
          aria-describedby={
            requiredErrors[key as keyof RequiredErrors] ? `archive-error-${key}` : undefined
          }
          type="text"
          value={content[key] as string}
          onChange={(e) => {
            setContent((current) => ({
              ...current,
              [key]: e.target.value,
              ...(key === 'title' &&
              !item &&
              (!current.slug || current.slug === titleSlug(current.title))
                ? { slug: titleSlug(e.target.value) }
                : {}),
            }))
          }}
        />
      )}
      {requiredErrors[key as keyof RequiredErrors] && (
        <span id={`archive-error-${key}`} className="mt-1 block text-sm font-normal text-red-900">
          {requiredErrors[key as keyof RequiredErrors]}
        </span>
      )}
    </div>
  )
  // Preview only: canonical public URLs must not expose unpublished objects.
  const previewContent = Object.fromEntries(
    Object.entries(content).map(([key, value]) => [
      key,
      typeof value === 'string'
        ? value.replaceAll('/api/archive/asset?path=', '/api/admin/asset?path=')
        : value,
    ])
  ) as Content
  return (
    <div className="mx-auto max-w-6xl px-5 py-12 font-mono text-[#38291f]">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-widest">CodeLab Archives / Officers</p>
          <h1 className="mt-2 font-serif text-4xl font-bold">Archive studio</h1>
        </div>
        {auth === 'ready' && (
          <form method="post" action="/auth/logout">
            <button disabled={busy} className={button}>
              Sign out
            </button>
          </form>
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="mb-4 rounded border border-red-400 bg-red-50 p-3 text-sm text-red-900"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          id="archive-notice"
          tabIndex={-1}
          role="status"
          className="mb-4 rounded border border-green-500 bg-green-50 p-3 text-sm"
        >
          {notice}
        </p>
      )}
      {auth === 'loading' && <p>Loading…</p>}
      {auth === 'setup' && (
        <div className="rounded border border-[#c8b9a5] bg-[#f7eee3] p-6">
          <h2 className="font-serif text-2xl">Setup required</h2>
          <p className="my-4">
            Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, apply the archive
            migration, enable Google OAuth and add the callback URL /auth/callback in Supabase. Add
            officer emails to the allowlist.
          </p>
          <Link prefetch={false} className={button} href="/auth/login">
            Try sign in
          </Link>
        </div>
      )}
      {auth === 'login' && (
        <div className="rounded border border-[#c8b9a5] bg-[#f7eee3] p-6">
          <h2 className="font-serif text-2xl">Officer sign in</h2>
          <p className="my-4">Sign in with an allowlisted, verified UC Davis Google account.</p>
          <Link prefetch={false} className={button} href="/auth/login">
            Continue with Google
          </Link>
        </div>
      )}
      {auth === 'ready' && (
        <>
          {view === 'list' && (
            <>
              <div className="mb-5 flex flex-wrap gap-3">
                <input
                  aria-label="Search items"
                  placeholder="Search title, slug or tags"
                  className={inputClass + ' max-w-sm'}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <select
                  aria-label="Filter items"
                  className={inputClass + ' max-w-44'}
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="all">All items</option>
                  <option value="event">Events</option>
                  <option value="file">Files</option>
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  <option value="archived">Archived</option>
                </select>
                <button className={button} onClick={() => edit(undefined, 'event')}>
                  + Event
                </button>
                <button className={button} onClick={() => edit(undefined, 'file')}>
                  + File
                </button>
              </div>
              <div className="space-y-3">
                {items
                  .filter(
                    (i) =>
                      (filter === 'all' || i.kind === filter || i.status === filter) &&
                      `${i.draft?.title} ${i.slug} ${(i.draft?.tags || []).join(' ')}`
                        .toLowerCase()
                        .includes(query.toLowerCase())
                  )
                  .map((i) => (
                    <button
                      key={i.id}
                      onClick={() => edit(i)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 rounded border border-[#d2c1af] bg-[#faf5ee] p-4 text-left hover:bg-[#f0e3d3]"
                    >
                      <span>
                        <strong>{i.draft?.title || 'Untitled'}</strong>
                        <span className="ml-3 text-xs">/{i.slug}</span>
                      </span>
                      <span className="text-xs uppercase">
                        {i.kind} · {i.status} · v{i.version} ·{' '}
                        {new Date(i.updated_at).toLocaleDateString()}
                      </span>
                    </button>
                  ))}
                {!items.length && <p>No items yet. Create an event or file to get started.</p>}
              </div>
            </>
          )}
          {view !== 'list' && (
            <>
              <fieldset
                className="mb-6 flex flex-wrap gap-2"
                disabled={actionFeedback?.type === 'progress'}
                onClickCapture={clearActionFeedback}
              >
                <button
                  className={button}
                  disabled={busy}
                  onClick={() => {
                    const leave = () => {
                      setView('list')
                      load()
                    }
                    if (dirty)
                      setConfirmation({
                        title: 'Discard unsaved edits?',
                        description:
                          'Your unsaved changes will be lost. Saved drafts and published content will remain.',
                        confirmLabel: 'Discard edits',
                        run: leave,
                      })
                    else leave()
                  }}
                >
                  ← Dashboard
                </button>
                <button
                  disabled={busy}
                  className={viewButton}
                  aria-pressed={view === 'edit'}
                  onClick={() => setView('edit')}
                >
                  Edit
                </button>
                <button
                  disabled={busy}
                  className={viewButton}
                  aria-pressed={view === 'preview'}
                  onClick={() => setView('preview')}
                >
                  Preview
                </button>
                {item && (
                  <button
                    disabled={busy}
                    className={viewButton}
                    aria-pressed={view === 'history'}
                    onClick={openHistory}
                  >
                    History
                  </button>
                )}
              </fieldset>
              {view === 'edit' && (
                <div className="space-y-5" onChange={clearFieldFeedback}>
                  <div className="flex items-center justify-between">
                    <h2 className="font-serif text-2xl">{item ? `Edit ${kind}` : `New ${kind}`}</h2>
                    <span className="text-xs">
                      {item ? `${item.status} · version ${item.version}` : 'Unsaved draft'}
                    </span>
                  </div>
                  <p className="text-sm">* Required fields</p>
                  <div ref={lockEditor} className="grid gap-4 md:grid-cols-2">
                    {field('title', 'Title')}
                    {field('slug', 'URL slug')}
                    {kind === 'event' && field('date', 'Date (YYYY-MM-DD)')}
                    {kind === 'event' && field('quarter', 'Quarter')}
                    <TagInput
                      tags={content.tags}
                      input={tagInput}
                      disabled={busy}
                      onTagsChange={(tags) => {
                        clearActionFeedback()
                        setContent((current) => ({ ...current, tags }))
                      }}
                      onInputChange={setTagInput}
                    />
                    {kind === 'event' ? (
                      <>
                        {field('summary', 'Summary')}
                        <AssetField
                          disabled={busy}
                          onPendingChange={setBusy}
                          key={`cover-${item?.id || 'new'}`}
                          label="Cover image"
                          kind="image"
                          value={content.coverImage}
                          onChange={(value) => {
                            clearActionFeedback()
                            setContent((current) => ({ ...current, coverImage: value }))
                          }}
                        />
                        {field('videoUrl', 'Recording link')}
                        <AssetField
                          disabled={busy}
                          onPendingChange={setBusy}
                          key={`slides-${item?.id || 'new'}`}
                          label="Slides"
                          kind="pdf"
                          value={content.slidesUrl}
                          onChange={(value) => {
                            clearActionFeedback()
                            setContent((current) => ({ ...current, slidesUrl: value }))
                          }}
                        />
                      </>
                    ) : (
                      <>
                        {field('type', 'File type')}
                        {field('description', 'Description', true)}
                        <AssetField
                          disabled={busy}
                          onPendingChange={setBusy}
                          key={`file-${item?.id || 'new'}`}
                          label="File"
                          kind="file"
                          required
                          error={requiredErrors.url}
                          value={content.url}
                          onChange={(value) => {
                            clearActionFeedback()
                            setRequiredErrors({})
                            setContent((current) => ({ ...current, url: value }))
                          }}
                        />
                      </>
                    )}
                  </div>
                  {kind === 'event' && (
                    <div ref={lockEditor}>
                      <WriteupEditor
                        value={content.body}
                        onChange={(body) => {
                          clearActionFeedback()
                          setContent((current) => ({ ...current, body }))
                        }}
                        uploadedImage={content.coverImage}
                        disabled={busy}
                        onPendingChange={setBusy}
                      />
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {actionFeedback && (
                      <p
                        role={actionFeedback.type === 'error' ? 'alert' : 'status'}
                        className={
                          actionFeedback.type === 'error'
                            ? 'w-full rounded border border-red-400 bg-red-50 p-3 text-sm text-red-900'
                            : 'w-full rounded border border-green-500 bg-green-50 p-3 text-sm'
                        }
                      >
                        {actionFeedback.message}{' '}
                        {actionFeedback.href && (
                          <Link href={actionFeedback.href} className="underline">
                            View live
                          </Link>
                        )}
                      </p>
                    )}
                    <button disabled={busy} className={button} onClick={() => mutate('save')}>
                      Save draft
                    </button>
                    <button
                      disabled={busy}
                      className={button}
                      onClick={() =>
                        setConfirmation({
                          title: 'Publish this item?',
                          description: 'The current version will be saved and made public.',
                          confirmLabel: 'Publish',
                          run: () => mutate('publish'),
                        })
                      }
                    >
                      Publish
                    </button>
                    {item && (
                      <>
                        <button
                          disabled={busy}
                          className={button}
                          onClick={() => {
                            setConfirmation({
                              title: 'Unpublish this item?',
                              description:
                                'The item will no longer be public. Its draft and revision history will remain.',
                              confirmLabel: 'Unpublish',
                              run: () => mutate('status', { status: 'draft' }),
                            })
                          }}
                        >
                          Unpublish
                        </button>
                        <button
                          disabled={busy}
                          className={button}
                          onClick={() => {
                            setConfirmation({
                              title: 'Archive this item?',
                              description:
                                'The item will no longer be public. Its draft and revision history will remain available to officers.',
                              confirmLabel: 'Archive',
                              run: () => mutate('status', { status: 'archived' }),
                            })
                          }}
                        >
                          Archive
                        </button>
                        <button
                          disabled={busy}
                          className="ml-auto rounded border border-red-800 px-4 py-2 text-sm font-bold text-red-900 hover:bg-red-50 disabled:opacity-50"
                          onClick={() =>
                            setConfirmation({
                              title: `Delete ${item.draft.title ? `“${item.draft.title}”` : `this ${item.kind}`}?`,
                              description:
                                'This permanently deletes the item and its revision history.' +
                                (item.status === 'published'
                                  ? ' It will be removed from the public site.'
                                  : '') +
                                (dirty ? ' Unsaved edits will also be lost.' : ''),
                              confirmLabel: 'Delete',
                              run: () => mutate('delete'),
                            })
                          }
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
              {view === 'preview' && (
                <div>
                  <p className="rounded bg-[#f1e3d3] p-3 text-sm">Draft preview · not public</p>
                  {kind === 'event' ? (
                    <ArchiveEvent content={previewContent} />
                  ) : (
                    <div className="mt-6">
                      <FileCard
                        title={content.title}
                        type={content.type as FileType}
                        description={content.description}
                        url={safeArchiveUrl(previewContent.url) || '#'}
                        tags={content.tags}
                      />
                    </div>
                  )}
                </div>
              )}
              {view === 'history' && (
                <div>
                  <h2 className="mb-4 font-serif text-2xl">Revision history</h2>
                  <p className="mb-4 text-sm">
                    Compare each immutable revision with the current draft. Restoring changes only
                    the draft.
                  </p>
                  {history.map((r) => (
                    <details key={r.id} className="mb-3 rounded border border-[#d2c1af] p-4">
                      <summary className="cursor-pointer font-bold">
                        v{r.version} · {r.action} · {r.actor_email} ·{' '}
                        {new Date(r.created_at).toLocaleString()}
                      </summary>
                      <p className="mt-3 text-sm font-bold">
                        Changed fields:{' '}
                        {Object.keys(empty)
                          .filter(
                            (key) =>
                              JSON.stringify(r.draft?.[key as keyof Content]) !==
                              JSON.stringify(content[key as keyof Content])
                          )
                          .join(', ') || 'none'}
                      </p>
                      <div className="grid gap-3 py-4 md:grid-cols-2">
                        <div>
                          <h3>Revision</h3>
                          <pre className="overflow-auto whitespace-pre-wrap text-xs">
                            {JSON.stringify(r.draft, null, 2)}
                          </pre>
                        </div>
                        <div>
                          <h3>Current draft</h3>
                          <pre className="overflow-auto whitespace-pre-wrap text-xs">
                            {JSON.stringify(content, null, 2)}
                          </pre>
                        </div>
                      </div>
                      <button
                        disabled={busy}
                        className={button}
                        onClick={() => {
                          setConfirmation({
                            title: `Restore revision ${r.version} to draft?`,
                            description:
                              'This replaces the current saved draft with this revision. The public version remains unchanged until you publish.',
                            confirmLabel: 'Restore to draft',
                            run: () => mutate('restore', { revisionId: r.id }),
                          })
                        }}
                      >
                        Restore to draft
                      </button>
                    </details>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
      {confirmation && (
        <ConfirmationDialog
          title={confirmation.title}
          description={confirmation.description}
          confirmLabel={confirmation.confirmLabel}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => {
            const run = confirmation.run
            setConfirmation(null)
            run()
          }}
        />
      )}
    </div>
  )
}
