// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useIdeas } from './useIdeas'
import { fakeApi, idea, pick } from '../test/fakeApi'

afterEach(() => vi.unstubAllGlobals())

async function setup() {
  const fake = fakeApi([idea({ picks: [pick({ id: 1 })] })])
  const { result } = renderHook(() => useIdeas())
  await waitFor(() => expect(result.current.loaded).toBe(true))
  return { fake, result }
}

describe('useIdeas reactions', () => {
  it('saves a reaction and refines through the API', async () => {
    const { fake, result } = await setup()
    await act(() => result.current.react(1, { reaction: 'no', reason: 'too fluffy' }))
    expect(fake.writes()).toContainEqual({ method: 'PATCH', path: '/api/picks/1', body: { reaction: 'no', reason: 'too fluffy' } })
    await act(() => result.current.refine(1))
    expect(fake.writes()).toContainEqual({ method: 'POST', path: '/api/ideas/1/refine', body: undefined })
    expect(result.current.ideas[0].status).toBe('queued')
  })

  it('shows a reaction before the server answers and rolls it back on failure', async () => {
    const { fake, result } = await setup()
    fake.failNextPickPatch()
    let done!: Promise<void>
    act(() => {
      done = result.current.react(1, { reaction: 'no' })
      done.catch(() => undefined)
    })
    expect(result.current.ideas[0].picks[0].reaction).toBe('no')
    await act(() => done.catch(() => undefined))
    expect(result.current.ideas[0].picks[0].reaction).toBeNull()
    expect(result.current.error).toBeTruthy()
  })

  it('switching from no to yes clears the reason right away', async () => {
    const { result } = await setup()
    await act(() => result.current.react(1, { reaction: 'no', reason: 'too fluffy' }))
    let done!: Promise<void>
    act(() => {
      done = result.current.react(1, { reaction: 'yes' })
    })
    expect(result.current.ideas[0].picks[0]).toMatchObject({ reaction: 'yes', reason: null })
    await act(() => done)
  })

  it('a poll that started before a reaction does not undo it', async () => {
    const { fake, result } = await setup()
    const release = fake.holdNextList()
    act(() => {
      // a tab-focus poll, stuck at the server
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(() => result.current.react(1, { reaction: 'yes' }))
    await act(async () => {
      release()
    })
    expect(result.current.ideas[0].picks[0].reaction).toBe('yes')
  })
})

describe('useIdeas polls', () => {
  const poll = () => document.dispatchEvent(new Event('visibilitychange'))

  it('a poll answered while a save is under way does not undo it', async () => {
    const { fake, result } = await setup()
    const answer = fake.fetch.getMockImplementation()!
    let save!: () => void
    fake.fetch.mockImplementation(async (input, init) => {
      if (init?.method === 'PATCH') await new Promise<void>((r) => (save = r))
      return answer(input, init)
    })
    let done!: Promise<void>
    act(() => {
      done = result.current.react(1, { reaction: 'yes' })
    })
    await act(async () => poll())
    expect(result.current.ideas[0].picks[0].reaction).toBe('yes')
    await act(async () => {
      save()
      await done
    })
    expect(result.current.ideas[0].picks[0].reaction).toBe('yes')
  })

  it('an older poll does not replace a newer one', async () => {
    const { fake, result } = await setup()
    const release = fake.holdNextList()
    await act(async () => poll())
    await fetch('/api/ideas', { method: 'POST', body: JSON.stringify({ text: 'from another device' }) })
    await act(async () => poll())
    expect(result.current.ideas).toHaveLength(2)
    await act(async () => release())
    expect(result.current.ideas).toHaveLength(2)
  })
})

describe('useIdeas removal', () => {
  it('shows the idea again when the delete fails', async () => {
    const { fake, result } = await setup()
    const answer = fake.fetch.getMockImplementation()!
    fake.fetch.mockImplementation((input, init) =>
      init?.method === 'DELETE' ? Promise.reject(new TypeError('Failed to fetch')) : answer(input, init),
    )
    act(() => result.current.remove(1))
    await act(async () => void window.dispatchEvent(new Event('pagehide')))
    expect(result.current.error).toMatch(/reach the server/)
    expect(result.current.ideas).toHaveLength(1)
  })

  it('finishes a removal before it adds, so the same idea is not deleted afterwards', async () => {
    const { fake, result } = await setup()
    act(() => result.current.remove(1))
    await act(() => result.current.add({ text: 'the same again' }))
    expect(result.current.removed).toBeNull()
    act(() => void window.dispatchEvent(new Event('pagehide')))
    expect(result.current.ideas).toHaveLength(1)
    expect(fake.writes().map((w) => w.method)).toEqual(['DELETE', 'POST'])
  })

  it('a poll that started before the delete does not bring the idea back', async () => {
    const { fake, result } = await setup()
    act(() => result.current.remove(1))
    const release = fake.holdNextList()
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
      // Ends the undo window: the delete goes out now.
      window.dispatchEvent(new Event('pagehide'))
    })
    await act(async () => {
      release()
    })
    expect(fake.writes()).toEqual([{ method: 'DELETE', path: '/api/ideas/1', body: undefined }])
    expect(result.current.ideas).toEqual([])
  })
})
