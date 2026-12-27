// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { afterEach, expect, it, vi } from 'vitest'
import { addIdea, buy, huntPick, refineIdea, rerunIdea, runningLow, toPantry } from './api'

afterEach(() => vi.unstubAllGlobals())

// The server refuses any other POST (jsonPostsOnly in src/server/guard.ts).
it('labels every POST as JSON', async () => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => Response.json({}))
  vi.stubGlobal('fetch', fetch)
  await addIdea({ text: 'fan' })
  await huntPick(1, 2)
  await buy(1, { pickId: null, quantity: 1, paid: 5, refill: false })
  await rerunIdea(1)
  await refineIdea(1)
  await runningLow(1)
  await toPantry(1)
  expect(fetch).toHaveBeenCalledTimes(7)
  for (const [url, init] of fetch.mock.calls) {
    expect(init?.method, url).toBe('POST')
    expect(new Headers(init?.headers).get('content-type'), url).toBe('application/json')
  }
})
