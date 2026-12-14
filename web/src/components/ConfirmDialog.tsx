import { useEffect, useRef } from 'react'

interface Props {
  open: boolean
  title: string // names the exact thing, e.g. "Mark the pothole on MG Road as fixed?"
  body: string
  confirmLabel: string // a verb, e.g. "Mark as fixed"
  tone?: 'danger' | 'primary'
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Native <dialog>: focus is trapped, Escape cancels, Cancel has focus by default. */
export default function ConfirmDialog({ open, title, body, confirmLabel, tone = 'primary', busy, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      cancelRef.current?.focus()
    } else if (!open && d.open) {
      d.close()
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
    >
      <h2 id="dialog-title">{title}</h2>
      <p>{body}</p>
      <div className="dialog-actions">
        <button ref={cancelRef} className="btn" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button className={`btn ${tone}`} onClick={onConfirm} disabled={busy}>
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
