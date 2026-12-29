// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'

/** Instead of the ideas when the first load failed; the polls keep trying too. */
export function LoadFailed({ error, onRetry }: { error: string; onRetry: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const retry = async () => {
    if (busy) return
    setBusy(true)
    await onRetry()
    setBusy(false)
  }
  return (
    <div className="card welcome" role="alert">
      <p className="welcome-title">Your ideas didn't load</p>
      <p>{error}</p>
      <div className="acts">
        <button type="button" className="btn small" onClick={() => void retry()}>
          {busy ? 'Trying…' : 'Try again'}
        </button>
      </div>
    </div>
  )
}
