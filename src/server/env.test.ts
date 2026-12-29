// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { afterEach, expect, it, vi } from 'vitest'
import { envInt } from './env'

afterEach(() => vi.unstubAllEnvs())

it('reads whole numbers only, and falls back on anything else', () => {
  for (const [raw, value] of [['60000', 60000], ['0', 0], ['', 5], ['15m', 5], ['1.5', 5]] as const) {
    vi.stubEnv('WL_TEST', raw)
    expect(envInt('WL_TEST', 5), raw).toBe(value)
  }
})
