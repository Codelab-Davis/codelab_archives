'use client'
import { useEffect, useRef, useState } from 'react'

const imageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const pdfType = 'application/pdf'
const button =
  'rounded border border-[#765541] px-3 py-2 text-sm font-bold text-[#573b2b] hover:bg-[#eadbca] disabled:opacity-50'
const inputClass =
  'w-full rounded border border-[#c8b9a5] bg-white px-3 py-2 text-sm text-[#38291f] focus:outline-2 focus:outline-[#79533b]'

export function uploadedFilename(value: string): string | null {
  if (!value.startsWith('/api/archive/asset?path=')) return null
  try {
    const path = new URL(value, 'http://localhost').searchParams.get('path')
    return path?.split('/').pop() || null
  } catch {
    return null
  }
}

type Props = {
  label: string
  kind: 'image' | 'pdf' | 'file'
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  onPendingChange?: (pending: boolean) => void
  required?: boolean
  error?: string
  linkButtonLabel?: string
}

export default function AssetField({
  label,
  kind,
  value,
  onChange,
  disabled = false,
  onPendingChange,
  required = false,
  error,
  linkButtonLabel = 'Paste link',
}: Props) {
  const [mode, setMode] = useState<'upload' | 'link'>(() =>
    value && !uploadedFilename(value) ? 'link' : 'upload'
  )
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const filename = uploadedFilename(value)
  const allowed =
    kind === 'image' ? imageTypes : kind === 'pdf' ? [pdfType] : [...imageTypes, pdfType]
  const help =
    kind === 'image'
      ? 'JPEG, PNG, WebP or GIF'
      : kind === 'pdf'
        ? 'PDF'
        : 'JPEG, PNG, WebP, GIF or PDF'
  async function upload(file?: File) {
    if (!file) return
    setMessage('')
    if (!allowed.includes(file.type) || !file.size || file.size > 10 * 1024 * 1024) {
      setMessage(`Choose ${help} up to 10 MiB.`)
      return
    }
    setBusy(true)
    onPendingChange?.(true)
    try {
      const data = new FormData()
      data.set('file', file)
      const response = await fetch('/api/admin/upload', { method: 'POST', body: data })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || typeof result.path !== 'string')
        throw new Error(result.error || 'Upload failed. Please try again.')
      if (active.current) {
        onChange('/api/archive/asset?path=' + encodeURIComponent(result.path))
        setMessage('Uploaded. Save the draft to keep this attachment.')
      }
    } catch (error) {
      if (active.current) setMessage((error as Error).message || 'Upload failed. Please try again.')
    } finally {
      if (active.current) {
        setBusy(false)
        onPendingChange?.(false)
      }
    }
  }
  return (
    <fieldset
      id={required ? 'archive-required-url' : undefined}
      tabIndex={required ? -1 : undefined}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? 'archive-error-url' : undefined}
      className="min-w-0 space-y-2 rounded border border-[#c8b9a5] p-3"
    >
      <legend className="px-1 text-sm font-bold">
        {label}
        {required ? ' *' : ''}
      </legend>
      <div className="flex flex-wrap gap-2">
        <label
          className={
            button +
            ' focus-within:outline-2 focus-within:outline-[#79533b]' +
            (disabled || busy ? ' cursor-not-allowed opacity-50' : ' cursor-pointer')
          }
        >
          {filename
            ? 'Replace'
            : `Upload ${kind === 'image' ? 'image' : kind === 'pdf' ? 'PDF' : 'file'}`}
          <input
            className="sr-only"
            type="file"
            aria-required={required || undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'archive-error-url' : undefined}
            accept={allowed.join(',')}
            disabled={disabled || busy}
            onClick={() => setMode('upload')}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              void upload(file)
            }}
          />
        </label>
        <button
          type="button"
          className={button}
          aria-pressed={mode === 'link'}
          disabled={disabled || busy}
          onClick={() => {
            setMode('link')
            setMessage('')
          }}
        >
          {linkButtonLabel}
        </button>
      </div>
      {mode === 'link' ? (
        <>
          {filename && (
            <p className="break-all text-sm">
              Current attachment: {filename}. Enter a link to replace it.
            </p>
          )}
          <label className="block text-sm font-bold">
            {label} link
            <input
              className={inputClass + ' mt-1'}
              disabled={disabled || busy}
              value={filename ? '' : value}
              onChange={(event) => onChange(event.target.value)}
              aria-required={required || undefined}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'archive-error-url' : undefined}
              placeholder="https://"
            />
          </label>
        </>
      ) : (
        <>
          {filename && <p className="break-all text-sm">Attached: {filename}</p>}
          {value && !filename && (
            <p className="text-sm">Current link remains attached until replaced or removed.</p>
          )}
          <p className="text-xs">{help}; maximum 10 MiB.</p>
        </>
      )}
      {value && (
        <button
          type="button"
          className={button}
          disabled={disabled || busy}
          onClick={() => {
            onChange('')
            setMessage('')
          }}
        >
          Remove
        </button>
      )}
      {error && (
        <p id="archive-error-url" className="text-sm text-red-900">
          {error}
        </p>
      )}
      {busy && (
        <p role="status" className="text-sm">
          Uploading…
        </p>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </fieldset>
  )
}
