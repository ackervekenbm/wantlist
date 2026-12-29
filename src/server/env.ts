// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import fs from 'node:fs'
import path from 'node:path'

export function loadEnv(): void {
  const file = path.resolve('.env')
  if (!fs.existsSync(file)) return

  const lines = fs.readFileSync(file, 'utf8').split('\n')
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    const value = line.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2')
    if (process.env[key] === undefined && value !== '') {
      process.env[key] = value
    }
  }
}

export function env(name: string, fallback: string): string {
  return process.env[name] ?? fallback
}

export function envInt(name: string, fallback: number): number {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return fallback
  // '15m' is not 15: a number with anything behind it falls back too.
  const n = Number(raw)
  return Number.isInteger(n) ? n : fallback
}