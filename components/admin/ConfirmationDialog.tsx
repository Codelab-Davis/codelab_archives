'use client'
import { useEffect, useRef } from 'react'

type ConfirmationDialogProps = {
  title: string
  description: string
  confirmLabel: string
  onCancel: () => void
  onConfirm: () => void
}

export default function ConfirmationDialog({
  title,
  description,
  confirmLabel,
  onCancel,
  onConfirm,
}: ConfirmationDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const element = dialog.current
    element?.showModal()
    cancel.current?.focus()
    return () => {
      if (element?.open) element.close()
      if (previous?.isConnected) previous.focus()
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-labelledby="archive-confirm-title"
      aria-describedby="archive-confirm-description"
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded border border-[#c8b9a5] bg-[#faf5ee] p-6 font-mono text-[#38291f] shadow-xl backdrop:bg-black/50"
    >
      <h2 id="archive-confirm-title" className="font-serif text-2xl font-bold">
        {title}
      </h2>
      <p id="archive-confirm-description" className="mt-3 text-sm">
        {description}
      </p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button
          ref={cancel}
          type="button"
          onClick={onCancel}
          className="rounded border border-[#765541] px-4 py-2 text-sm font-bold text-[#573b2b] hover:bg-[#eadbca]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded border border-[#765541] bg-[#765541] px-4 py-2 text-sm font-bold text-white hover:bg-[#573b2b]"
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
