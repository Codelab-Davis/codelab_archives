'use client'
import { useState } from 'react'

const inputClass =
  'w-full rounded border border-[#c8b9a5] bg-white px-3 py-2 text-sm text-[#38291f] focus:outline-2 focus:outline-[#79533b]'

// Keep existing records intact; only normalize and deduplicate newly entered tags.
export function addTags(tags: string[], input: string): string[] {
  const seen = new Set(tags.map((tag) => tag.trim().toLocaleLowerCase()))
  const next = [...tags]
  for (const part of input.split(',')) {
    const tag = part.trim()
    const key = tag.toLocaleLowerCase()
    if (tag && !seen.has(key)) {
      next.push(tag)
      seen.add(key)
    }
  }
  return next
}

type Props = {
  tags: string[]
  input: string
  disabled?: boolean
  onTagsChange: (tags: string[]) => void
  onInputChange: (input: string) => void
}

export default function TagInput({
  tags,
  input,
  disabled = false,
  onTagsChange,
  onInputChange,
}: Props) {
  const [feedback, setFeedback] = useState('')
  function add(value: string) {
    const next = addTags(tags, value)
    onTagsChange(next)
    onInputChange('')
    setFeedback(next.length > tags.length ? 'Tag added.' : value.trim() ? 'Tag already added.' : '')
  }
  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor="archive-tags" className="block text-sm font-bold">
        Tags
      </label>
      <div className="flex flex-wrap gap-2" aria-label="Added tags">
        {tags.map((tag, index) => (
          <span
            key={`${index}-${tag}`}
            className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#c8b9a5] bg-[#f1e3d3] px-3 py-1 text-sm"
          >
            <span className="break-all">{tag}</span>
            <button
              type="button"
              disabled={disabled}
              className="font-bold text-[#573b2b] disabled:opacity-50"
              aria-label={`Remove tag ${tag}`}
              onClick={() => {
                onTagsChange(tags.filter((_, i) => i !== index))
                setFeedback('Tag removed.')
              }}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <input
        id="archive-tags"
        className={inputClass}
        value={input}
        disabled={disabled}
        placeholder="Add a tag and press Enter"
        onChange={(event) => {
          onInputChange(event.target.value)
          setFeedback('')
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            add(input)
          }
        }}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData('text')
          if (pasted.includes(',')) {
            event.preventDefault()
            add(input + ',' + pasted)
          }
        }}
        aria-describedby="archive-tags-help"
      />
      <p id="archive-tags-help" className="text-xs">
        Press Enter to add a tag, or paste a comma-separated list.
      </p>
      <p role="status" className="text-xs">
        {feedback}
      </p>
    </div>
  )
}
