// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from './app'
import { createIdea, getIdea, claimIdea, completeIdea } from './db'
import { researchResult, tempDb } from './test/helpers'
import type { Worker } from './worker'

/** The status a request with this Host header gets. */
async function statusFor(host: string, allowedHosts?: string) {
  const app = createApp({ db: tempDb().db, worker: {} as Worker, missingKeys: [], allowedHosts })
  return (await request(app).get('/api/health').set('Host', host)).status
}

describe('host names', () => {
  it.each(['localhost', 'localhost:3000', '127.0.0.1:3000', '192.168.1.5:8080', '[::1]:3000', '[fd00::5]'])(
    'always answers to %s',
    async (host) => {
      expect(await statusFor(host)).toBe(200)
    },
  )

  it.each(['evil.example', 'evil.example:8080', 'nas.local', '192.168.1.5.evil.example', '[evil.example]'])(
    'refuses the unlisted name %s',
    async (host) => {
      expect(await statusFor(host)).toBe(421)
    },
  )

  it('answers to listed names, whatever the case, spaces or port', async () => {
    const listed = ' App.Example.com , nas.local,'
    expect(await statusFor('app.example.com', listed)).toBe(200)
    expect(await statusFor('NAS.local:8080', listed)).toBe(200)
    expect(await statusFor('x.nas.local', listed)).toBe(421)
    expect(await statusFor('evil.example', listed)).toBe(421)
  })

  it.each(['nas.local:8091', 'http://nas.local:8091', 'https://nas.local/', 'HTTPS://NAS.local'])(
    'takes a name listed as %s',
    async (listed) => {
      expect(await statusFor('nas.local:8091', listed)).toBe(200)
      expect(await statusFor('evil.example', listed)).toBe(421)
    },
  )

  it('refuses before a write, and says what to set', async () => {
    const app = createApp({ db: tempDb().db, worker: {} as Worker, missingKeys: [] })
    const res = await request(app).post('/api/health').set('Host', 'evil.example').type('json').send('{bad')
    expect(res.status).toBe(421)
    expect(res.text).toContain('ALLOWED_HOSTS')
  })
})

describe('changes from other websites', () => {
  it('refuses to be shown inside another page', async () => {
    const res = await request(createApp({ db: tempDb().db, worker: {} as Worker, missingKeys: [] })).get('/api/health')
    expect(res.headers['content-security-policy']).toBe("frame-ancestors 'none'")
  })

  /** A finished idea, and an app to change it through. */
  function setup() {
    const { db } = tempDb()
    const id = createIdea(db, 'fan')
    claimIdea(db, id)
    completeIdea(db, id, researchResult())
    const kick = vi.fn()
    const app = createApp({ db, worker: { kick } as unknown as Worker, missingKeys: [] })
    return { db, id, kick, api: request(app) }
  }

  // What a browser sends to another site without asking the server first.
  it.each([undefined, 'text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain; application/json'])(
    'refuses a POST with content type %s',
    async (type) => {
      const { db, id, kick, api } = setup()
      const post = api.post(`/api/ideas/${id}/rerun`)
      const res = await (type ? post.set('Content-Type', type) : post)
      expect(res.status).toBe(415)
      expect(getIdea(db, id)?.status).toBe('done')
      expect(kick).not.toHaveBeenCalled()
    },
  )

  it("never agrees to a browser's question whether another site may send JSON", async () => {
    const { id, api } = setup()
    const res = await api
      .options(`/api/ideas/${id}/rerun`)
      .set({ Origin: 'http://evil.example', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' })
    expect(res.headers).not.toHaveProperty('access-control-allow-origin')
  })

  it("takes the app's own POST without a body", async () => {
    const { id, kick, api } = setup()
    await api.post(`/api/ideas/${id}/rerun`).type('json').expect(202)
    expect(kick).toHaveBeenCalled()
  })
})
