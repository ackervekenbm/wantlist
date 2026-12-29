// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useRef } from 'react'

interface Props {
  text: string
  onUndo: () => void
  /** True while the pointer or the focus is on the toast: it must not vanish then. */
  onHold: (held: boolean) => void
}

/** What just happened, with Undo for a few seconds. */
export function UndoToast({ text, onUndo, onHold }: Props) {
  const on = useRef({ pointer: false, focus: false })
  const hold = (what: 'pointer' | 'focus', value: boolean) => {
    on.current[what] = value
    onHold(on.current.pointer || on.current.focus)
  }
  return (
    <div
      className="toast"
      role="status"
      onPointerEnter={() => hold('pointer', true)}
      onPointerLeave={() => hold('pointer', false)}
      onFocus={() => hold('focus', true)}
      onBlur={() => hold('focus', false)}
    >
      <span>{text}</span>
      <button type="button" onClick={onUndo}>
        Undo
      </button>
    </div>
  )
}
