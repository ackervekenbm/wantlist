// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState, type CSSProperties } from 'react'
import { applyTheme, readStyle, readTheme, STYLES, writeStyle } from '../lib/theme'
import { Section } from './Leader'

/** In Settings, and on the empty home screen so a new user finds the styles. */
export function StylePicker({ title = 'Style', note = 'on this device' }: { title?: string; note?: string }) {
  const [chosen, setChosen] = useState(readStyle)
  return (
    <Section title={title} note={note}>
      <fieldset className="card styles" aria-label="Colours">
        {STYLES.map((s) => (
          <label key={s.id}>
            <input
              type="radio"
              name="style"
              checked={chosen === s.id}
              onChange={() => {
                writeStyle(s.id)
                applyTheme(readTheme(), s.id)
                setChosen(s.id)
              }}
            />
            <span
              className="swatch"
              aria-hidden="true"
              style={{ '--light': s.ground[0], '--dark': s.ground[1], '--on-light': s.accent[0], '--on-dark': s.accent[1] } as CSSProperties}
            />
            <span>
              <b>{s.label}</b>
              <span className="n">{s.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </Section>
  )
}
