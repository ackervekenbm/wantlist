// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Idea, IdeaPatch, NewIdea, NewPurchase, PickPatch, ServerStatus } from '../types'

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init).catch(() => {
    throw new Error("Can't reach the server. Check your connection and try again.")
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `request failed (${res.status})`)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

/** Every POST goes through this: the server refuses one that isn't labelled as JSON. */
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export function listIdeas(): Promise<Idea[]> {
  return req('/api/ideas')
}

export function addIdea(idea: NewIdea): Promise<Idea> {
  return req('/api/ideas', json('POST', idea))
}

export function patchIdea(id: number, patch: IdeaPatch): Promise<Idea> {
  return req(`/api/ideas/${id}`, json('PATCH', patch))
}

/**
 * `keepalive` lets a delete that was waiting out its undo window finish
 * while the tab closes.
 */
export function deleteIdea(id: number, opts: { keepalive?: boolean } = {}): Promise<void> {
  return req(`/api/ideas/${id}`, { method: 'DELETE', keepalive: opts.keepalive })
}

export function rerunIdea(id: number): Promise<Idea> {
  return req(`/api/ideas/${id}/rerun`, json('POST'))
}

export function refineIdea(id: number): Promise<Idea> {
  return req(`/api/ideas/${id}/refine`, json('POST'))
}

export function patchPick(id: number, patch: PickPatch): Promise<Idea> {
  return req(`/api/picks/${id}`, json('PATCH', patch))
}

export function getStatus(): Promise<ServerStatus> {
  return req('/api/status')
}

export function huntPick(id: number, pickId: number): Promise<Idea> {
  return req(`/api/ideas/${id}/hunt`, json('POST', { pickId }))
}

export function buy(id: number, input: NewPurchase): Promise<Idea> {
  return req(`/api/ideas/${id}/purchases`, json('POST', input))
}

export function runningLow(id: number): Promise<Idea> {
  return req(`/api/ideas/${id}/running-low`, json('POST'))
}

export function toPantry(id: number): Promise<Idea> {
  return req(`/api/ideas/${id}/pantry`, json('POST'))
}

export function undoPurchase(purchaseId: number): Promise<Idea> {
  return req(`/api/purchases/${purchaseId}`, { method: 'DELETE' })
}
