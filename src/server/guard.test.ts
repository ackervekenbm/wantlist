// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// All rights reserved.

import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from './app'
import { tempDb } from './test/helpers'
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

  it('refuses before a write, and says what to set', async () => {
    const app = createApp({ db: tempDb().db, worker: {} as Worker, missingKeys: [] })
    const res = await request(app).post('/api/health').set('Host', 'evil.example').type('json').send('{bad')
    expect(res.status).toBe(421)
    expect(res.text).toContain('ALLOWED_HOSTS')
  })
})
