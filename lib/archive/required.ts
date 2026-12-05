export type RequiredField = 'title' | 'slug' | 'date' | 'url'
export type RequiredErrors = Partial<Record<RequiredField, string>>

export function validateRequired(kind: unknown, input: unknown): RequiredErrors {
  const data = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const errors: RequiredErrors = {}
  if (typeof data.title !== 'string' || !data.title.trim()) errors.title = 'Enter a title.'
  else if (Array.from(data.title).length > 300) errors.title = 'Use 300 characters or fewer.'
  if (
    typeof data.slug !== 'string' ||
    data.slug.length > 200 ||
    !/^[A-Za-z0-9]+([ -][A-Za-z0-9]+)*$/.test(data.slug)
  )
    errors.slug = 'Enter a slug of up to 200 letters, numbers, spaces or hyphens.'
  if (kind === 'event') {
    const date = typeof data.date === 'string' ? data.date : ''
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
    const parsed = match ? new Date(`${date}T00:00:00Z`) : null
    if (
      !match ||
      !parsed ||
      !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== date ||
      match[1] === '0000'
    )
      errors.date = 'Enter a valid event date (YYYY-MM-DD).'
  }
  if (kind === 'file') {
    const url = typeof data.url === 'string' ? data.url : ''
    let valid =
      url.length > 0 &&
      url.length <= 2048 &&
      url === url.trim() &&
      !url.includes('\\') &&
      !Array.from(url).some((ch) => ch.charCodeAt(0) <= 32 || ch.charCodeAt(0) === 127)
    if (valid && url.startsWith('/api/archive/asset?path=')) {
      try {
        const path = decodeURIComponent(url.slice('/api/archive/asset?path='.length))
        valid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[a-zA-Z0-9._-]+$/.test(
            path
          ) && url === '/api/archive/asset?path=' + encodeURIComponent(path)
      } catch {
        valid = false
      }
    } else if (valid && /^https?:\/\//i.test(url)) {
      try {
        const parsed = new URL(url)
        valid =
          ['http:', 'https:'].includes(parsed.protocol) &&
          !!parsed.hostname &&
          !parsed.username &&
          !parsed.password
      } catch {
        valid = false
      }
    } else if (valid)
      valid = url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/api/archive/asset')
    if (/^\/api\/admin\/asset(?:[/?#]|$)|\/storage\/v1\/object\/sign\/|\/object\/sign\//i.test(url))
      valid = false
    if (!valid) errors.url = 'Add a valid file link or upload a file.'
  }
  return errors
}
