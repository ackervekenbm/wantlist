// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isCovered, type Idea, type IdeaMode, type IdeaPatch, type NewIdea, type NewPurchase, type Pick, PickPatch, type ServerStatus } from '../../types'
import * as api from '../api'
import { shownTitle } from '../lib/triage'

/** Poll this often while research is queued or running... */
export const BUSY_POLL_MS = 5_000
/** ...and this often otherwise (a retry may come due, another device may add ideas). */
export const IDLE_POLL_MS = 60_000
/** How long a removed idea can be brought back. */
export const UNDO_MS = 6_000

/**
 * For buttons: the hook already shows a failed request in the app's error
 * banner, so the rejection is handled here instead of escaping unhandled.
 */
export function fire(p: Promise<void>): void {
  p.catch(() => {})
}

export interface IdeasState {
  ideas: Idea[]
  status: ServerStatus | null
  loaded: boolean
  /** The last failed action, until it is dismissed or something else is tried. */
  error: string | null
  /** Why the first load failed; null once there are ideas to show. */
  loadError: string | null
  /** The idea removed last, while it can still be undone. */
  removed: Idea | null
  /** The purchase saved last, while it can still be undone. Never shown together with `removed`. */
  bought: { ideaId: number; purchaseId: number; title: string; covered: boolean } | null
}

export interface IdeasActions {
  add(idea: NewIdea): Promise<void>
  patch(id: number, patch: IdeaPatch): Promise<void>
  rerun(id: number): Promise<void>
  /** Reacts to a pick: shown at once, rolled back if the server refuses. */
  react(pickId: number, patch: PickPatch): Promise<void>
  /** Researches another round from the reactions and preferences. */
  refine(id: number): Promise<void>
  /** Hides the idea now and deletes it once the undo window has passed. */
  remove(id: number): void
  undoRemove(): void
  switchMode(id: number, mode: IdeaMode): Promise<void>
  /** Switches to Hunt, drafting the target from this pick. */
  huntPick(id: number, pickId: number): Promise<void>
  buy(id: number, input: NewPurchase): Promise<void>
  /** Your own delivery cost on a hunt offer (0 = free), or null for what the shop page said; the server re-ranks. */
  setDelivery(pickId: number, cost: number | null): Promise<void>
  runningLow(id: number): Promise<void>
  /** A bought idea turns out to be a refill: it becomes a hunt in the Pantry. */
  toPantry(id: number): Promise<void>
  /** Marked bought by mistake: back on the wanted list, and the purchase that marking made is deleted. */
  unbuy(id: number): Promise<void>
  /** Takes back the purchase in the toast. */
  undoBuy(): Promise<void>
  /** The undo toast is hovered or focused: its time stands still, and starts over when it is let go. */
  holdUndo(held: boolean): void
  dismissError(): void
  /** Tries the first load again. */
  reload(): Promise<void>
}

function isBusy(ideas: Idea[], status: ServerStatus | null): boolean {
  if (status?.running) return true
  return ideas.some((i) => i.list === 'wanted' && (i.status === 'researching' || (i.status === 'queued' && !i.nextAttemptAt)))
}

export function useIdeas(): IdeasState & IdeasActions {
  const [ideas, setIdeas] = useState<Idea[]>([])
  const [status, setStatus] = useState<ServerStatus | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [removed, setRemoved] = useState<Idea | null>(null)
  const [bought, setBought] = useState<IdeasState['bought']>(null)
  const undoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const ideasRef = useRef<Idea[]>([])
  // Layout effect: a tap right after new data must see that data, or a failed save has nothing to roll back to.
  useLayoutEffect(() => {
    ideasRef.current = ideas
  }, [ideas])
  // Writes finished, writes under way, and whether a poll was thrown away because of one.
  const writeSeq = useRef(0)
  const writing = useRef(0)
  const missedPoll = useRef(false)
  const polls = useRef(0)
  const shownPoll = useRef(0)
  const pickSeq = useRef(new Map<number, number>())
  const pendingDelete = useRef<number | null>(null)

  const refresh = useCallback(async (): Promise<void> => {
    const seq = writeSeq.current
    const poll = ++polls.current
    try {
      const [nextIdeas, nextStatus] = await Promise.all([api.listIdeas(), api.getStatus()])
      // A newer answer is on screen already.
      if (poll < shownPoll.current) return
      // This answer may predate a write: ask again once no write is under way.
      if (writing.current > 0) {
        missedPoll.current = true
        return
      }
      if (seq !== writeSeq.current) return await refreshRef.current()
      shownPoll.current = poll
      const hidden = pendingDelete.current
      setIdeas(hidden ? nextIdeas.filter((i) => i.id !== hidden) : nextIdeas)
      setStatus(nextStatus)
      setLoaded(true)
      setLoadError(null)
    } catch (err) {
      setLoadError((err as Error).message)
    }
  }, [])
  const refreshRef = useRef(refresh)

  /** Every request that changes something: polls wait for it, and a failed one is followed by a fresh look. */
  const write = useCallback(
    async <T,>(send: () => Promise<T>): Promise<T> => {
      writing.current++
      try {
        return await send()
      } catch (err) {
        missedPoll.current = true
        throw err
      } finally {
        writing.current--
        writeSeq.current++
        if (missedPoll.current && writing.current === 0) {
          missedPoll.current = false
          void refresh()
        }
      }
    },
    [refresh],
  )

  // Initial load, then poll at a pace that follows the work in flight.
  const busy = isBusy(ideas, status)
  useEffect(() => {
    void refresh()
  }, [refresh])
  useEffect(() => {
    const timer = setInterval(() => void refresh(), busy ? BUSY_POLL_MS : IDLE_POLL_MS)
    return () => clearInterval(timer)
  }, [busy, refresh])

  // Coming back to the tab shows fresh results at once.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh])

  const flushDelete = useCallback((keepalive = false) => {
    const id = pendingDelete.current
    if (id === null) return
    clearTimeout(undoTimer.current)
    pendingDelete.current = null
    setRemoved(null)
    return write(() => api.deleteIdea(id, { keepalive })).catch((err: Error) => setError(err.message))
  }, [write])

  // One toast at a time, so one timer.
  const startUndoTimer = () => {
    clearTimeout(undoTimer.current)
    undoTimer.current = setTimeout(() => {
      flushDelete()
      setBought(null)
    }, UNDO_MS)
  }

  // Closing the tab inside the undo window still deletes.
  useEffect(() => {
    const onHide = () => flushDelete(true)
    window.addEventListener('pagehide', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
    }
  }, [flushDelete])

  const replace = (idea: Idea) => setIdeas((list) => list.map((i) => (i.id === idea.id ? idea : i)))

  const run = useCallback(async (fn: () => Promise<void>) => {
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError((err as Error).message)
      throw err
    }
  }, [])

  return {
    ideas,
    status,
    loaded,
    error,
    loadError,
    removed,
    bought,
    add: async (idea) => {
      // The capture box shows its own error, so this one stays quiet.
      setError(null)
      // A removal goes first: the server must not answer with the idea that is about to be deleted.
      await flushDelete()
      const created = await write(() => api.addIdea(idea))
      // Sent again after a lost answer, it may be on the list already.
      setIdeas((list) => [created, ...list.filter((i) => i.id !== created.id)])
      void refresh()
    },
    patch: (id, patch) =>
      run(async () => {
        replace(await write(() => api.patchIdea(id, patch)))
      }),
    rerun: (id) =>
      run(async () => {
        replace(await write(() => api.rerunIdea(id)))
        void refresh()
      }),
    refine: (id) =>
      run(async () => {
        replace(await write(() => api.refineIdea(id)))
        void refresh()
      }),
    react: (pickId, patch) =>
      run(async () => {
        const seq = (pickSeq.current.get(pickId) ?? 0) + 1
        pickSeq.current.set(pickId, seq)
        const before = ideasRef.current.flatMap((i) => i.picks).find((p) => p.id === pickId)
        const apply = (reaction: Pick['reaction'], reason: Pick['reason']) =>
          setIdeas((list) =>
            list.map((i) => ({ ...i, picks: i.picks.map((p) => (p.id === pickId ? { ...p, reaction, reason } : p)) })),
          )
        const reaction = patch.reaction !== undefined ? patch.reaction : before?.reaction ?? null
        const dropsReason = reaction === null || (patch.reaction !== undefined && reaction !== 'no' && patch.reason === undefined)
        apply(reaction, dropsReason ? null : patch.reason !== undefined ? patch.reason : before?.reason ?? null)
        try {
          const updated = await write(() => api.patchPick(pickId, patch))
          if (pickSeq.current.get(pickId) === seq) replace(updated)
        } catch (err) {
          if (pickSeq.current.get(pickId) === seq && before) apply(before.reaction, before.reason)
          throw err
        }
      }),
    switchMode: (id, mode) =>
      run(async () => {
        replace(await write(() => api.patchIdea(id, { mode })))
        void refresh()
      }),
    huntPick: (id, pickId) =>
      run(async () => {
        replace(await write(() => api.huntPick(id, pickId)))
        void refresh()
      }),
    buy: (id, input) =>
      run(async () => {
        const updated = await write(() => api.buy(id, input))
        replace(updated)
        flushDelete()
        startUndoTimer()
        setBought({ ideaId: id, purchaseId: updated.purchases[0].id, title: shownTitle(updated), covered: isCovered(updated) })
      }),
    setDelivery: (pickId, cost) =>
      run(async () => {
        replace(await write(() => api.patchPick(pickId, { delivery: cost })))
      }),
    runningLow: (id) =>
      run(async () => {
        replace(await write(() => api.runningLow(id)))
        void refresh()
      }),
    toPantry: (id) =>
      run(async () => {
        replace(await write(() => api.toPantry(id)))
      }),
    unbuy: (id) =>
      run(async () => {
        const idea = ideas.find((i) => i.id === id)
        const p = idea?.purchases[0]
        // The purchase written with the bought snapshot shares its time.
        // shortcut: a hunt "bought something else" has no snapshot, so its purchase stays; store the purchase id on the idea if that matters.
        replace(await write(() => (p && idea?.bought?.at === p.at ? api.undoPurchase(p.id) : api.patchIdea(id, { list: 'wanted' }))))
      }),
    undoBuy: () =>
      run(async () => {
        if (!bought) return
        clearTimeout(undoTimer.current)
        setBought(null)
        replace(await write(() => api.undoPurchase(bought.purchaseId)))
      }),
    remove: (id) => {
      setError(null)
      flushDelete()
      setBought(null)
      const idea = ideas.find((i) => i.id === id) ?? null
      setIdeas((list) => list.filter((i) => i.id !== id))
      setRemoved(idea)
      pendingDelete.current = id
      startUndoTimer()
    },
    undoRemove: () => {
      if (pendingDelete.current === null) return
      clearTimeout(undoTimer.current)
      pendingDelete.current = null
      if (removed) setIdeas((list) => [...list, removed].sort((a, b) => b.id - a.id))
      setRemoved(null)
    },
    holdUndo: (held) => (held ? clearTimeout(undoTimer.current) : startUndoTimer()),
    dismissError: () => setError(null),
    reload: refresh,
  }
}
