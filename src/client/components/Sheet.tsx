// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'

/** The app's error banner sits behind an open sheet, out of reach: the sheet shows the error itself. */
export const SheetError = createContext<string | null>(null)

interface Props {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}

/**
 * A modal native <dialog>: showModal() gives focus containment, Escape and an
 * inert page. A bottom sheet below 900 px, a centred dialog from 900 px.
 * Closing hands focus back to whatever had it when the sheet opened.
 */
export function Sheet({ open, onClose, title, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const pressedBackdrop = useRef(false)

  useEffect(() => {
    const dialog = ref.current
    if (!open || !dialog) return
    const back = document.activeElement as HTMLElement | null
    dialog.showModal()
    return () => {
      dialog.close()
      // The opener may be gone (an action re-rendered or left the screen); the h1 is the next best place.
      if (back?.isConnected) back.focus()
      else document.querySelector<HTMLElement>('.pane-right h1')?.focus()
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      // 'close' arrives a task after close(); by then another sheet may be open, so only Escape on an open sheet counts.
      onClose={() => {
        if (open) onClose()
      }}
      // A click on the dialog box itself, not its content, is a click on the backdrop, unless it began
      // inside: selecting text and letting go outside must not throw the form away.
      onPointerDown={(e) => {
        pressedBackdrop.current = e.target === ref.current
      }}
      onClick={(e) => {
        if (e.target === ref.current && pressedBackdrop.current) onClose()
      }}
    >
      {open && (
        <div className="sheet-in">
          <div className="grab" aria-hidden="true" />
          <h2 id={titleId}>{title}</h2>
          {children}
          <ErrorLine />
        </div>
      )}
    </dialog>
  )
}

// Outside the component, so it runs once per message and not again on every poll.
const showError = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: 'nearest' })

function ErrorLine() {
  const error = useContext(SheetError)
  // An error from before the sheet opened is not about this form.
  const [old, setOld] = useState(error)
  if (old !== null && error !== old) setOld(null)
  if (!error || error === old) return null
  return (
    <p className="form-error sheet-error" role="alert" ref={showError}>
      {error}
    </p>
  )
}
