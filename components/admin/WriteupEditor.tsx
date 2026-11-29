'use client'

import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import { Markdown } from '@tiptap/markdown'
import { remark } from 'remark'
import remarkGfm from 'remark-gfm'
import { safeArchiveUrl } from '@/components/archive/ArchiveBody'
import AssetField from '@/components/admin/AssetField'

// Render private uploaded images through the authenticated endpoint, but keep their
// canonical public URL in the document and therefore in serialized Markdown.
const PreviewImage = Image.extend({
  renderHTML({ HTMLAttributes }) {
    const src = safeArchiveUrl(HTMLAttributes.src)
    return [
      'img',
      {
        ...HTMLAttributes,
        src: src?.replace('/api/archive/asset?path=', '/api/admin/asset?path=') || '',
      },
    ]
  },
})

// Refuse a visual conversion if it would discard Markdown constructs (such as
// tables or reference links). Source editing remains available for these drafts.
function comparable(markdown: string) {
  return JSON.stringify(remark().use(remarkGfm).parse(markdown), (key, value) =>
    key === 'position' ? undefined : value
  )
}

const button =
  'rounded border border-[#765541] px-3 py-1.5 text-sm font-bold text-[#573b2b] hover:bg-[#eadbca] disabled:opacity-50 aria-pressed:bg-[#dfc8b1]'

export default function WriteupEditor({
  value,
  onChange,
  uploadedImage,
  disabled = false,
  onPendingChange,
}: {
  value: string
  onChange: (value: string) => void
  uploadedImage?: string
  disabled?: boolean
  onPendingChange?: (pending: boolean) => void
}) {
  const [mode, setMode] = useState<'visual' | 'source'>('visual')
  const [warning, setWarning] = useState('')
  const latest = useRef(value)
  const change = useRef(onChange)
  const dialog = useRef<HTMLDialogElement>(null)
  const imageTrigger = useRef<HTMLButtonElement | null>(null)
  const selection = useRef<{ from: number; to: number } | null>(null)
  const [imageOpen, setImageOpen] = useState(false)
  const [imageUrl, setImageUrl] = useState('')
  const [imageAlt, setImageAlt] = useState('')
  const [imageError, setImageError] = useState('')
  const [uploading, setUploading] = useState(false)
  change.current = onChange
  useEffect(() => {
    if (imageOpen && dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [imageOpen])
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: false } }),
      PreviewImage,
      Markdown,
    ],
    content: value,
    contentType: 'markdown',
    editorProps: {
      attributes: {
        'aria-label': 'Writeup',
        class: 'prose prose-stone max-w-none min-h-72 p-4 focus:outline-none',
      },
    },
    onUpdate: ({ editor }) => {
      const markdown = editor.getMarkdown()
      latest.current = markdown
      change.current(markdown)
    },
  })

  useEffect(() => {
    if (!editor) return
    if (value !== latest.current) {
      latest.current = value
      editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false })
    }
    try {
      if (comparable(value) !== comparable(editor.getMarkdown())) {
        setMode('source')
        setWarning(
          'This writeup contains Markdown the visual editor cannot preserve. Edit it in Markdown source to avoid losing content.'
        )
      } else {
        setWarning('')
      }
    } catch {
      setMode('source')
      setWarning('This writeup could not be safely converted. Edit it in Markdown source.')
    }
  }, [editor, value])

  function visual() {
    if (!editor) return
    editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false })
    try {
      if (comparable(value) !== comparable(editor.getMarkdown()))
        throw new Error('Unsupported Markdown')
      setWarning('')
      setMode('visual')
    } catch {
      setWarning(
        'This writeup contains Markdown the visual editor cannot preserve. Edit it in Markdown source to avoid losing content.'
      )
    }
  }
  function link() {
    if (!editor) return
    const url = prompt('Link URL (leave blank to remove)', editor.getAttributes('link').href || '')
    if (url === null) return
    if (!url.trim()) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
      return
    }
    if (!safeArchiveUrl(url)) {
      setWarning('Use an https, http, mailto, root-relative, or # link.')
      return
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run()
    setWarning('')
  }
  function openImage(trigger: HTMLButtonElement, initial = '') {
    if (!editor) return
    imageTrigger.current = trigger
    selection.current = { from: editor.state.selection.from, to: editor.state.selection.to }
    setImageUrl(initial)
    setImageAlt('')
    setImageError('')
    setImageOpen(true)
  }
  function closeImage() {
    if (uploading) return
    dialog.current?.close()
    setImageOpen(false)
    imageTrigger.current?.focus()
  }
  function insertImage() {
    if (!editor) return
    const url = imageUrl.trim()
    if (!safeArchiveUrl(url) || !/^(https?:\/\/|\/(?!\/))/i.test(url)) {
      setImageError('Enter a valid http, https, or root-relative image link.')
      return
    }
    const saved = selection.current
    dialog.current?.close()
    const chain = editor.chain().focus()
    if (saved) chain.setTextSelection(saved)
    chain.setImage({ src: url, alt: imageAlt }).run()
    setImageOpen(false)
    setWarning('')
  }
  return (
    <section aria-label="Writeup editor" className="space-y-2">
      <h3 className="text-sm font-bold">Writeup</h3>
      <div className="flex flex-wrap gap-2" aria-label="Writeup editing mode">
        <button type="button" className={button} aria-pressed={mode === 'visual'} onClick={visual}>
          Visual editor
        </button>
        <button
          type="button"
          className={button}
          aria-pressed={mode === 'source'}
          onClick={() => setMode('source')}
        >
          Markdown source
        </button>
      </div>
      {warning && (
        <p role="alert" className="text-sm text-red-800">
          {warning}
        </p>
      )}
      {mode === 'visual' && editor ? (
        <>
          <div className="flex flex-wrap gap-2" role="toolbar" aria-label="Writeup formatting">
            <button
              type="button"
              className={button}
              aria-pressed={editor.isActive('bold')}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              Bold
            </button>
            <button
              type="button"
              className={button}
              aria-pressed={editor.isActive('italic')}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              Italic
            </button>
            <button
              type="button"
              className={button}
              aria-pressed={editor.isActive('heading', { level: 2 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            >
              Heading
            </button>
            <button
              type="button"
              className={button}
              aria-pressed={editor.isActive('bulletList')}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
            >
              Bulleted list
            </button>
            <button
              type="button"
              className={button}
              aria-pressed={editor.isActive('orderedList')}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
            >
              Numbered list
            </button>
            <button
              type="button"
              className={button}
              aria-pressed={editor.isActive('link')}
              onClick={link}
            >
              Link
            </button>
            <button
              type="button"
              className={button}
              aria-pressed={editor.isActive('code')}
              onClick={() => editor.chain().focus().toggleCode().run()}
            >
              Inline code
            </button>
            <button
              type="button"
              className={button}
              aria-pressed={editor.isActive('codeBlock')}
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            >
              Code block
            </button>
            <button
              type="button"
              className={button}
              disabled={disabled}
              onClick={(event) => openImage(event.currentTarget)}
            >
              Image
            </button>
            {uploadedImage && (
              <button
                type="button"
                className={button}
                disabled={disabled}
                onClick={(event) => openImage(event.currentTarget, uploadedImage)}
              >
                Insert cover image
              </button>
            )}
          </div>
          {imageOpen && (
            <dialog
              ref={dialog}
              aria-labelledby="writeup-image-title"
              onCancel={(event) => {
                event.preventDefault()
                closeImage()
              }}
              className="fixed inset-0 !m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded border border-[#c8b9a5] bg-[#fffaf4] p-5 text-[#38291f] shadow-xl backdrop:bg-black/50"
            >
              <h4 id="writeup-image-title" className="mb-3 font-serif text-xl font-bold">
                Insert image
              </h4>
              <AssetField
                label="Image"
                kind="image"
                linkButtonLabel="Paste image link"
                value={imageUrl}
                onChange={(url) => {
                  setImageUrl(url)
                  setImageError('')
                }}
                disabled={disabled && !uploading}
                onPendingChange={(pending) => {
                  setUploading(pending)
                  onPendingChange?.(pending)
                }}
              />
              <label className="mt-4 block text-sm font-bold">
                Image description (alt text)
                <input
                  className="mt-1 w-full rounded border border-[#c8b9a5] bg-white px-3 py-2"
                  value={imageAlt}
                  onChange={(event) => setImageAlt(event.target.value)}
                />
              </label>
              {imageError && (
                <p role="alert" className="mt-2 text-sm text-red-800">
                  {imageError}
                </p>
              )}
              <div className="mt-4 flex gap-2">
                <button type="button" className={button} disabled={uploading} onClick={insertImage}>
                  Insert image
                </button>
                <button type="button" className={button} disabled={uploading} onClick={closeImage}>
                  Cancel
                </button>
              </div>
            </dialog>
          )}
          <div className="rounded border border-[#c8b9a5] bg-white text-[#38291f]">
            <EditorContent editor={editor} />
          </div>
        </>
      ) : mode === 'source' ? (
        <textarea
          aria-label="Writeup Markdown"
          className="min-h-72 w-full rounded border border-[#c8b9a5] bg-white p-3 font-mono text-sm text-[#38291f]"
          value={value}
          onChange={(e) => {
            latest.current = e.target.value
            change.current(e.target.value)
          }}
        />
      ) : (
        <p>Loading editor…</p>
      )}
    </section>
  )
}
