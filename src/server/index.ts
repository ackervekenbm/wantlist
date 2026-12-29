// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import path from 'node:path'
import { createApp } from './app'
import { openDb, recoverInterrupted } from './db'
import { env, envInt, loadEnv } from './env'
import { Partners } from './partners'
import { apiKeys, buildModelRouter } from './research/chain'
import { PipelineEngine } from './research/pipeline'
import { SerperProvider } from './research/search'
import { createWorker } from './worker'

loadEnv()

const db = openDb(env('DATA_DIR', path.join(process.cwd(), 'data')))
const partners = Partners.fromEnv(process.env.PARTNER_PROGRAMS, { log: (msg) => console.log(`[partners] ${msg}`) })

const serperKey = process.env.SERPER_API_KEY
const router = buildModelRouter(process.env, (msg) => console.log(`[llm] ${msg}`))
const missingKeys = [
  router ? null : 'GEMINI_API_KEY',
  serperKey ? null : 'SERPER_API_KEY',
].filter((k): k is string => k !== null)

const engine =
  router && serperKey
    ? new PipelineEngine({
        router,
        search: new SerperProvider(serperKey),
        onProgress: (msg) => console.log(`[research] ${msg}`),
        partnerSaving: (url, price) => partners.saving(url, price),
      })
    : null

const worker = createWorker({
  db,
  engine,
  intervalMs: envInt('WORKER_INTERVAL_MS', 15 * 60 * 1000),
})

const app = createApp({
  db,
  worker,
  missingKeys,
  keys: apiKeys(process.env),
  modelHealth: () => router?.health() ?? [],
  partners,
  clientDist: path.join(process.cwd(), 'dist'),
  allowedHosts: process.env.ALLOWED_HOSTS,
})

const host = env('HOST', '0.0.0.0')
const port = envInt('PORT', 3000)
const server = app.listen(port, host, (err?: Error) => {
  // Express calls this for a failed start too (port taken, no such address).
  if (err) throw err
  // Only now: when the port is taken, a running wantlist may own these ideas.
  const recovered = recoverInterrupted(db)
  if (recovered > 0) console.log(`[worker] requeued ${recovered} idea(s) interrupted by a restart`)
  console.log(`wantlist listening on http://${host}:${port}`)
  if (engine) {
    console.log(`[llm] chain: ${router?.ids.join(' -> ')}`)
  } else {
    console.log(`warning: ${missingKeys.join(' + ')} not set - research is disabled`)
  }
  worker.start()
  partners.start()
  // Clear anything left queued by a restart.
  worker.kick()
})

let shuttingDown = false

function shutdown(signal: string): void {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`${signal} received, shutting down`)
  worker.stop()
  partners.stop()
  server.close(() => {
    // An idea still mid-research stays `researching`; the next boot requeues it.
    db.close()
    process.exit(0)
  })
  // Polling clients hold keep-alive sockets open; drop the idle ones.
  server.closeIdleConnections()
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
