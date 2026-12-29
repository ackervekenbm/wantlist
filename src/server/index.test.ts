// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { spawn } from 'node:child_process'
import { once } from 'node:events'
import net, { type AddressInfo } from 'node:net'
import { expect, it } from 'vitest'
import { claimIdea, createIdea, getIdea, openDb } from './db'
import { tempDir } from './test/helpers'

it('exits with an error when its port is taken, and leaves the running research alone', async () => {
  const other = net.createServer().listen(0, '127.0.0.1')
  await once(other, 'listening')
  const dir = tempDir()
  const db = openDb(dir)
  const id = createIdea(db, 'being researched by the other wantlist')
  claimIdea(db, id)
  try {
    const child = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], {
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: String((other.address() as AddressInfo).port),
        DATA_DIR: dir,
        GEMINI_API_KEY: '',
        SERPER_API_KEY: '',
        PARTNER_PROGRAMS: '',
      },
    })
    let output = ''
    child.stdout.on('data', (chunk) => (output += chunk))
    child.stderr.on('data', (chunk) => (output += chunk))
    const [code] = await once(child, 'close')

    expect(code).not.toBe(0)
    expect(output).toContain('EADDRINUSE')
    expect(output).not.toContain('listening on')
    expect(getIdea(db, id)!.status).toBe('researching')
  } finally {
    db.close()
    other.close()
  }
}, 20_000)
