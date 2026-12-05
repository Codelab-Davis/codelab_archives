const historyFields = {
  title: 'Title',
  slug: 'URL slug',
  date: 'Date',
  quarter: 'Quarter',
  tags: 'Tags',
  summary: 'Summary',
  coverImage: 'Cover image',
  videoUrl: 'Recording link',
  slidesUrl: 'Slides',
  body: 'Writeup',
  description: 'Description',
  type: 'File type',
  url: 'File link',
} as const

type Field = keyof typeof historyFields
type Snapshot = Partial<Record<Field, string | string[]>>
type Revision = {
  id: string
  version: number
  action: string
  actor_email: string
  created_at: string
  draft: Snapshot
}

const actions: Record<string, string> = {
  save: 'Draft saved',
  publish: 'Published',
  unpublish: 'Unpublished',
  archive: 'Archived',
  restore: 'Restored to draft',
}
const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

function displayValue(value: Snapshot[Field]) {
  if (Array.isArray(value)) return value.join(', ') || 'Empty'
  return value || 'Empty'
}

export default function RevisionHistory({
  revisions,
  currentDraft,
  busy,
  onRestore,
}: {
  revisions: Revision[]
  currentDraft: Snapshot
  busy: boolean
  onRestore: (revision: Revision) => void
}) {
  if (!revisions.length)
    return (
      <section>
        <h2 className="mb-4 font-serif text-2xl">Version history</h2>
        <p className="text-sm">No saved versions yet.</p>
      </section>
    )

  return (
    <section className="space-y-3">
      <h2 className="mb-4 font-serif text-2xl">Version history</h2>
      {revisions.map((revision, index) => {
        const changed = (Object.keys(historyFields) as Field[]).filter(
          (key) =>
            JSON.stringify(revision.draft?.[key] ?? (key === 'tags' ? [] : '')) !==
            JSON.stringify(currentDraft[key] ?? (key === 'tags' ? [] : ''))
        )
        const imported = revision.actor_email === 'legacy-import'
        const date = new Date(revision.created_at)
        return (
          <details
            key={revision.id}
            open={index === 0}
            className="rounded border border-[#d2c1af] bg-[#faf5ee] px-4 py-3"
          >
            <summary className="cursor-pointer break-words text-sm">
              <span className="font-bold">
                {imported
                  ? 'Imported from the old archive'
                  : actions[revision.action] || 'Version saved'}
              </span>
              {' · '}
              <time dateTime={revision.created_at}>{dateFormat.format(date)}</time>
              <span className="ml-5 mt-1 block text-xs text-[#654b3b]">
                {[imported ? null : revision.actor_email, `Version ${revision.version}`]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </summary>
            <div className="mt-4 space-y-4 border-t border-[#d2c1af] pt-4">
              {changed.length ? (
                <>
                  <p className="text-sm text-[#654b3b]">Compared with the current saved draft</p>
                  {changed.map((key) => {
                    const values = (
                      <dl className="grid gap-2 text-sm sm:grid-cols-2">
                        {(
                          [
                            ['This version', revision.draft?.[key]],
                            ['Current saved draft', currentDraft[key]],
                          ] as const
                        ).map(([label, value]) => (
                          <div
                            key={label}
                            className="min-w-0 rounded border border-[#e2d3c3] bg-white px-3 py-2"
                          >
                            <dt className="text-xs font-bold text-[#654b3b]">{label}</dt>
                            <dd className="mt-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                              {displayValue(value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )
                    return key === 'body' ? (
                      <details key={key} className="rounded border border-[#d2c1af] px-3 py-2">
                        <summary className="cursor-pointer text-sm font-bold">
                          View writeup changes
                        </summary>
                        <div className="mt-2">{values}</div>
                      </details>
                    ) : (
                      <div key={key}>
                        <h3 className="mb-1 text-sm font-bold">{historyFields[key]}</h3>
                        {values}
                      </div>
                    )
                  })}
                </>
              ) : (
                <p className="text-sm text-[#654b3b]">Matches the current saved draft.</p>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => onRestore(revision)}
                className="rounded border border-[#765541] px-4 py-2 text-sm font-bold text-[#573b2b] hover:bg-[#eadbca] disabled:opacity-50"
              >
                Restore to draft
              </button>
            </div>
          </details>
        )
      })}
    </section>
  )
}
